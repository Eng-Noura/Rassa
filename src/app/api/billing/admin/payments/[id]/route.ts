import { billingRoute, decidePayment } from "@/server/billing/service";

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const body = await req.json().catch(() => null);
  return billingRoute(async () => {
    if (typeof body?.approve !== "boolean") return Response.json({ error: "approve is required" }, { status: 400 });
    await decidePayment(id, body.approve, String(body.reason ?? "").slice(0, 300));
  }, { admin: true });
}
