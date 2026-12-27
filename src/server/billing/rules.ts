// Subscription rules. Pure (no database), so they are easy to test and to change.
export const FREE_USES = 20;
export const PRICE_EGP = 1500;
export const PERIOD_DAYS = 30;

/** Who manages coupons and confirms payments (never charged). BILLING_ADMIN_EMAILS overrides, comma separated. */
export function billingAdmins(env = process.env.BILLING_ADMIN_EMAILS): string[] {
  return (env || "nouranelsayed54@gmail.com").split(",").map((e) => e.trim().toLowerCase()).filter(Boolean);
}
export const isBillingAdmin = (email: string | null | undefined) => !!email && billingAdmins().includes(email.toLowerCase());

export function accessOf(u: { email: string; freeUsesUsed: number; paidUntil: Date | null }, now = new Date()) {
  const admin = isBillingAdmin(u.email);
  const subscribed = !!u.paidUntil && u.paidUntil > now;
  const freeLeft = Math.max(0, FREE_USES - u.freeUsesUsed);
  return { admin, subscribed, freeLeft, paidUntil: u.paidUntil, canUse: admin || subscribed || freeLeft > 0 };
}

export type CouponKind = "PERCENT" | "AMOUNT";
export const normalizeCode = (code: string) => code.trim().toUpperCase();

export function priceWith(coupon: { kind: CouponKind; value: number } | null): number {
  if (!coupon) return PRICE_EGP;
  const off = coupon.kind === "PERCENT" ? Math.round((PRICE_EGP * coupon.value) / 100) : coupon.value;
  return Math.max(0, PRICE_EGP - off);
}

/** Why a coupon can't be used (null = it can). `uses` / `mine` count requests that are pending or approved. */
export function couponProblem(c: { active: boolean; expiresAt: Date | null; maxUses: number | null } | null, uses: number, mine: number, now = new Date()): string | null {
  if (!c || !c.active) return "This coupon code is not valid.";
  if (c.expiresAt && c.expiresAt <= now) return "This coupon has expired.";
  if (c.maxUses !== null && uses >= c.maxUses) return "This coupon has been fully used.";
  if (mine > 0) return "You have already used this coupon.";
  return null;
}

/** A new month starts when the current one ends, so paying early loses nothing. */
export function extendedUntil(paidUntil: Date | null, now = new Date()): Date {
  const from = paidUntil && paidUntil > now ? paidUntil : now;
  return new Date(from.getTime() + PERIOD_DAYS * 86_400_000);
}
