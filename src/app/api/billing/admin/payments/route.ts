import { prisma } from "@/server/db/client";
import { billingRoute } from "@/server/billing/service";

export async function GET() {
  return billingRoute(
    () => prisma.paymentRequest.findMany({
      where: { status: "PENDING" },
      orderBy: { createdAt: "asc" },
      include: { user: { select: { name: true, email: true } }, coupon: { select: { code: true } } },
    }),
    { admin: true },
  );
}
