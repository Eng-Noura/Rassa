import { describe, expect, it } from "vitest";
import { developMiter, meanDiameter, miterEdges, type MiterShape } from "./miter";

const base: MiterShape = { kind: "miter", d: 500, basis: "mean", t: 10, len: 1000, a1: 45, a2: 0, turn: 0, seam: 0 };
const made = (p: Partial<MiterShape>) => {
  const r = developMiter({ ...base, ...p });
  if ("error" in r) throw new Error(r.error);
  return r;
};
const length = (s: MiterShape, x: number) => miterEdges(s, x).top - miterEdges(s, x).bottom;

describe("cylinder with cut ends", () => {
  it("works on the mean diameter from any basis", () => {
    expect(meanDiameter({ d: 500, t: 10, basis: "inside" })).toBe(510);
    expect(meanDiameter({ d: 500, t: 10, basis: "outside" })).toBe(490);
  });
  it("one 45° end: the short and long sides differ from the centre length by the radius", () => {
    const c = Math.PI * 500;
    expect(length(base, 0)).toBeCloseTo(750, 9);
    expect(length(base, c / 2)).toBeCloseTo(1250, 9);
    expect(made({}).width).toBeCloseTo(c, 9);
    expect(made({}).height).toBeCloseTo(1250, 9);
  });
  it("two equal cuts turned 180° are parallel, so the length is the same all round", () => {
    for (const x of [0, 123, 700, 1500]) expect(length({ ...base, a2: 45, turn: 180 }, x)).toBeCloseTo(1000, 9);
  });
  it("the seam only moves where the pattern starts", () => {
    expect(length({ ...base, seam: 180 }, 0)).toBeCloseTo(1250, 9);
  });
  it("is refused when the cuts cross, both ends are square, or no basis is chosen", () => {
    expect(developMiter({ ...base, len: 400, a2: 45 })).toHaveProperty("error");
    expect(developMiter({ ...base, a1: 0 })).toHaveProperty("error");
    expect(developMiter({ ...base, basis: "" as never })).toHaveProperty("error");
  });
});
