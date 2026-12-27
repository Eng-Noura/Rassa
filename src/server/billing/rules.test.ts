import { describe, expect, it } from "vitest";
import { accessOf, couponProblem, extendedUntil, priceWith } from "./rules";

const now = new Date("2027-01-01T00:00:00Z");
const user = { email: "someone@example.com", freeUsesUsed: 0, paidUntil: null as Date | null };

describe("billing rules", () => {
  it("gives 20 free runs, then needs a subscription", () => {
    expect(accessOf({ ...user, freeUsesUsed: 19 }, now).canUse).toBe(true);
    expect(accessOf({ ...user, freeUsesUsed: 20 }, now).canUse).toBe(false);
    expect(accessOf({ ...user, freeUsesUsed: 20, paidUntil: new Date("2027-01-02") }, now).canUse).toBe(true);
    expect(accessOf({ ...user, freeUsesUsed: 20, paidUntil: new Date("2026-12-31") }, now).canUse).toBe(false);
  });
  it("never charges the billing manager", () => {
    expect(accessOf({ ...user, email: "NouranElsayed54@gmail.com", freeUsesUsed: 99 }, now).canUse).toBe(true);
  });
  it("applies discounts and never goes below zero", () => {
    expect(priceWith(null)).toBe(1500);
    expect(priceWith({ kind: "PERCENT", value: 20 })).toBe(1200);
    expect(priceWith({ kind: "AMOUNT", value: 2000 })).toBe(0);
  });
  it("refuses bad coupons", () => {
    const c = { active: true, expiresAt: null, maxUses: 2 };
    expect(couponProblem(c, 1, 0, now)).toBeNull();
    expect(couponProblem(c, 2, 0, now)).toMatch(/fully used/);
    expect(couponProblem(c, 1, 1, now)).toMatch(/already/);
    expect(couponProblem({ ...c, active: false }, 0, 0, now)).toMatch(/not valid/);
    expect(couponProblem({ ...c, expiresAt: now }, 0, 0, now)).toMatch(/expired/);
  });
  it("stacks a month on top of the time left", () => {
    expect(extendedUntil(null, now)).toEqual(new Date("2027-01-31T00:00:00Z"));
    expect(extendedUntil(new Date("2027-01-11T00:00:00Z"), now)).toEqual(new Date("2027-02-10T00:00:00Z"));
  });
});
