import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { auth } from "@/server/auth/config";
import { prisma } from "@/server/db/client";
import { FREE_USES, accessOf, couponProblem, extendedUntil, isBillingAdmin, normalizeCode, priceWith } from "./rules";

export class BillingError extends Error {
  constructor(message: string, public status = 400) { super(message); }
}

const userSelect = { email: true, freeUsesUsed: true, paidUntil: true } as const;

export async function getAccess(userId: string) {
  return accessOf(await prisma.user.findUniqueOrThrow({ where: { id: userId }, select: userSelect }));
}

export const paymentRequired = () =>
  NextResponse.json({ error: "Your free runs are used up. Subscribe to continue.", code: "SUBSCRIPTION_REQUIRED" }, { status: 402 });

/** For routes that start new work: 402 once the free runs are gone and there is no subscription. */
export async function requireAccess(userId: string) {
  return (await getAccess(userId)).canUse ? null : paymentRequired();
}

/** Counts one Optimize run. The conditional update stops two tabs from sharing the last free run. */
export async function consumeUse(userId: string) {
  const access = await getAccess(userId);
  if (access.admin || access.subscribed) return access;
  const { count } = await prisma.user.updateMany({ where: { id: userId, freeUsesUsed: { lt: FREE_USES } }, data: { freeUsesUsed: { increment: 1 } } });
  return count ? { ...(await getAccess(userId)), canUse: true } : null;
}

const live: Prisma.PaymentRequestWhereInput = { status: { in: ["PENDING", "APPROVED"] } };

async function checkCoupon(db: Prisma.TransactionClient, code: string, userId: string) {
  const coupon = await db.coupon.findUnique({ where: { code: normalizeCode(code) } });
  const uses = coupon ? await db.paymentRequest.count({ where: { ...live, couponId: coupon.id } }) : 0;
  const mine = coupon ? await db.paymentRequest.count({ where: { ...live, couponId: coupon.id, userId } }) : 0;
  const problem = couponProblem(coupon, uses, mine);
  if (problem) throw new BillingError(problem);
  return coupon!;
}

export async function quote(code: string, userId: string) {
  const coupon = await checkCoupon(prisma, code, userId);
  return { code: coupon.code, amountEgp: priceWith(coupon) };
}

export async function requestSubscription(userId: string, code: string | undefined, reference: string) {
  try {
    // Serializable: the last use of a limited coupon can't be taken twice.
    return await prisma.$transaction(async (tx) => {
      if (await tx.paymentRequest.count({ where: { userId, status: "PENDING" } })) throw new BillingError("You already have a payment waiting for confirmation.", 409);
      const coupon = code ? await checkCoupon(tx, code, userId) : null;
      const amountEgp = priceWith(coupon);
      if (amountEgp > 0 && reference.length < 4) throw new BillingError("Enter the transfer reference number.");
      const free = amountEgp === 0; // a 100% coupon needs no confirmation
      if (free) await addMonth(tx, userId);
      return tx.paymentRequest.create({
        data: { userId, couponId: coupon?.id, amountEgp, reference, status: free ? "APPROVED" : "PENDING", decidedAt: free ? new Date() : null },
      });
    }, { isolationLevel: "Serializable" });
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2034") throw new BillingError("Please try again.", 409);
    throw e;
  }
}

async function addMonth(tx: Prisma.TransactionClient, userId: string) {
  const u = await tx.user.findUniqueOrThrow({ where: { id: userId }, select: { paidUntil: true } });
  await tx.user.update({ where: { id: userId }, data: { paidUntil: extendedUntil(u.paidUntil) } });
}

export async function decidePayment(id: string, approve: boolean) {
  await prisma.$transaction(async (tx) => {
    // only a PENDING request can be decided, so a double click never adds two months
    const { count } = await tx.paymentRequest.updateMany({ where: { id, status: "PENDING" }, data: { status: approve ? "APPROVED" : "REJECTED", decidedAt: new Date() } });
    if (!count) throw new BillingError("This request was already decided.", 409);
    if (approve) await addMonth(tx, (await tx.paymentRequest.findUniqueOrThrow({ where: { id } })).userId);
  });
}

/** Route wrapper: signed in (and, for `admin`, the billing manager), with errors turned into JSON. */
export async function billingRoute(fn: (userId: string) => Promise<unknown>, { admin = false } = {}) {
  const user = (await auth())?.user;
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (admin && !isBillingAdmin(user.email)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  try {
    const result = await fn(user.id);
    return result instanceof Response ? result : NextResponse.json(result ?? { ok: true });
  } catch (e) {
    if (e instanceof BillingError) return NextResponse.json({ error: e.message }, { status: e.status });
    throw e;
  }
}
