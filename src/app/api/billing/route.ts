import { billingRoute, getAccess } from "@/server/billing/service";
import { PRICE_EGP } from "@/server/billing/rules";
import { prisma } from "@/server/db/client";

// GET: the signed-in user's plan and their latest payment requests (the Subscription page).
export async function GET() {
  return billingRoute(async (userId) => {
    const [access, notice, requests] = await Promise.all([
      getAccess(userId),
      prisma.user.findUnique({ where: { id: userId }, select: { billingNotice: true } }),
      prisma.paymentRequest.findMany({
        where: { userId },
        orderBy: { createdAt: "desc" },
        take: 20,
        select: { id: true, amountEgp: true, status: true, createdAt: true, activatedAt: true, rejectReason: true, coupon: { select: { code: true } } },
      }),
    ]);
    return { ...access, notice: notice?.billingNotice ?? null, price: PRICE_EGP, paymentInstructions: process.env.PAYMENT_INSTRUCTIONS ?? "", requests };
  });
}
