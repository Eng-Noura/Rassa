// Subscription rules. Pure (no database), so they are easy to test and to change.
export const FREE_USES = 20;
export const PRICE_EGP = 1500;
export const PERIOD_DAYS = 30;

/** Who manages coupons and confirms payments (never charged). BILLING_ADMIN_EMAILS overrides, comma separated. */
export function billingAdmins(env = process.env.BILLING_ADMIN_EMAILS): string[] {
  return (env || "nouranelsayed54@gmail.com").split(",").map((e) => e.trim().toLowerCase()).filter(Boolean);
}
export const isBillingAdmin = (email: string | null | undefined) => !!email && billingAdmins().includes(email.toLowerCase());

export const GRACE_RUNS = 2;
export const GRACE_HOURS = 24;

export function accessOf(u: { email: string; freeUsesUsed: number; paidUntil: Date | null; graceUntil?: Date | null; graceRuns?: number }, now = new Date()) {
  const admin = isBillingAdmin(u.email);
  const subscribed = !!u.paidUntil && u.paidUntil > now;
  const freeLeft = Math.max(0, FREE_USES - u.freeUsesUsed);
  // 2 runs or 24 hours, whichever ends first
  const graceRuns = u.graceUntil && u.graceUntil > now ? (u.graceRuns ?? 0) : 0;
  return { admin, subscribed, freeLeft, paidUntil: u.paidUntil, graceRuns, graceUntil: u.graceUntil ?? null, canUse: admin || subscribed || freeLeft > 0 || graceRuns > 0 };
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

const latinDigits = (s: string) => s.replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)));
const squash = (s: string) => latinDigits(s).toLowerCase().replace(/[\s,،٬-]/g, "");

/** Why the text read from a receipt is not enough to switch the subscription on by itself (null = it is). */
export function receiptProblem(text: string, want: { reference: string; amountEgp: number; account?: string }): string | null {
  const t = squash(text);
  if (!t.includes(squash(want.reference))) return "The reference number was not found on the receipt.";
  if (!new RegExp(`(^|[^0-9])${want.amountEgp}(\\.0+)?([^0-9]|$)`).test(latinDigits(text).replace(/[,،٬]/g, ""))) return "The amount was not found on the receipt.";
  if (want.account && !t.includes(squash(want.account))) return "Our account was not found on the receipt.";
  return null;
}
