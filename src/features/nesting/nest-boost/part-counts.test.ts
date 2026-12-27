import { describe, it, expect } from "vitest";
import { partCounts, type Group } from "./engine";

describe("partCounts", () => {
  const g = (qty: number, role?: "parent" | "child") => ({ qty, seg: role ? ({ role } as Group["seg"]) : undefined });
  it("a segmented part is one part; its pieces only count after splitting", () => {
    const c = partCounts([g(60), g(3, "parent"), g(3, "child"), g(3, "child"), g(3, "child"), g(3, "child")]);
    expect(c.parts).toEqual({ rows: 2, qty: 63 });
    expect(c.split).toEqual({ rows: 5, qty: 72 });
    expect(c.segmented).toBe(true);
  });
});
