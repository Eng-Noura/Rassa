import { z } from "zod";
import { prisma } from "@/server/db/client";
import { BillingError, billingRoute } from "@/server/billing/service";
import { normalizeCode } from "@/server/billing/rules";

const schema = z.object({
  code: z.string().transform(normalizeCode).pipe(z.string().regex(/^[A-Z0-9_-]{3,30}$/, "Code: 3–30 letters, numbers, - or _")),
  kind: z.enum(["PERCENT", "AMOUNT"]),
  value: z.number().int().positive(),
  maxUses: z.number().int().positive().nullable(),
  expiresAt: z.coerce.date().nullable(),
}).refine((c) => c.kind === "AMOUNT" || c.value <= 100, "A percentage can't be more than 100");

export async function GET() {
  return billingRoute(
    () => prisma.coupon.findMany({ orderBy: { createdAt: "desc" }, include: { _count: { select: { requests: { where: { status: { in: ["PENDING", "APPROVED"] } } } } } } }),
    { admin: true },
  );
}

export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  return billingRoute(async () => {
    const parsed = schema.safeParse(body);
    if (!parsed.success) throw new BillingError(parsed.error.issues[0]?.message ?? "Invalid coupon");
    if (await prisma.coupon.findUnique({ where: { code: parsed.data.code } })) throw new BillingError("This code already exists.", 409);
    return prisma.coupon.create({ data: parsed.data });
  }, { admin: true });
}
