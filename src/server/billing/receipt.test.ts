import { describe, expect, it } from "vitest";
import { accessOf, receiptProblem } from "./rules";

describe("receipt check", () => {
  const want = { reference: "123456789", amountEgp: 1500, account: "rassa@instapay" };
  it("accepts a receipt that shows the reference, amount and account", () => {
    expect(receiptProblem("To rassa@instapay\nAmount 1,500.00 EGP\nRef 1234 56789", want)).toBeNull();
  });
  it("refuses another amount", () => {
    expect(receiptProblem("rassa@instapay 11500 EGP ref 123456789", want)).toContain("amount");
  });
});

describe("grace after a rejected payment", () => {
  const u = { email: "x@y.z", freeUsesUsed: 99, paidUntil: null, graceRuns: 2 };
  const now = new Date("2027-01-02T10:00:00Z");
  it("ends at 24 hours or after the runs, whichever is first", () => {
    expect(accessOf({ ...u, graceUntil: new Date("2027-01-03T10:00:00Z") }, now).canUse).toBe(true);
    expect(accessOf({ ...u, graceUntil: new Date("2027-01-02T09:00:00Z") }, now).canUse).toBe(false);
    expect(accessOf({ ...u, graceRuns: 0, graceUntil: new Date("2027-01-03T10:00:00Z") }, now).canUse).toBe(false);
  });
});
