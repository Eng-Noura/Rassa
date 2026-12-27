import { billingRoute, requestSubscription } from "@/server/billing/service";

export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  const code = String(body?.code ?? "").trim();
  const reference = String(body?.reference ?? "").trim().slice(0, 100);
  return billingRoute((userId) => requestSubscription(userId, code || undefined, reference));
}
