import { prisma } from "@/server/db/client";
import { billingRoute } from "@/server/billing/service";

// Stop or re-start a coupon. Coupons are never deleted: past payments point to them.
export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const body = await req.json().catch(() => null);
  return billingRoute(async () => { await prisma.coupon.updateMany({ where: { id }, data: { active: body?.active === true } }); }, { admin: true });
}
