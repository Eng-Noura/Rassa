import { billingRoute, quote } from "@/server/billing/service";

export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  return billingRoute((userId) => quote(String(body?.code ?? ""), userId));
}
