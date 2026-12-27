import { prisma } from "@/server/db/client";
import { billingRoute, getAccess } from "@/server/billing/service";
import { PRICE_EGP } from "@/server/billing/rules";

export async function GET() {
  return billingRoute(async (userId) => ({
    ...(await getAccess(userId)),
    price: PRICE_EGP,
    paymentInstructions: process.env.PAYMENT_INSTRUCTIONS ?? "",
    requests: await prisma.paymentRequest.findMany({ where: { userId }, orderBy: { createdAt: "desc" }, take: 12, include: { coupon: { select: { code: true } } } }),
  }));
}
