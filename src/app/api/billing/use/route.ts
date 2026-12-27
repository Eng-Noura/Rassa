import { billingRoute, consumeUse, paymentRequired } from "@/server/billing/service";

export async function POST() {
  return billingRoute(async (userId) => (await consumeUse(userId)) ?? paymentRequired());
}
