import { describe, expect, it } from "vitest";
import { coneMeanSizes, type ConeInput } from "./cone-input";

const base: ConeInput = { by: "height", d1: 1000, d2: 700, v: 200, basis: "mean", t: 20 };
const radius = (i: ConeInput) => {
  const s = coneMeanSizes(i)!;
  return (Math.hypot(s.h, (s.d1 - s.d2) / 2) * s.d1) / (s.d1 - s.d2);
};

describe("cone input", () => {
  it("matches Plate 'n' Sheet for outside and inside sizes", () => {
    expect(radius({ ...base, basis: "outside" })).toBeCloseTo(820, 3);
    expect(radius({ ...base, basis: "inside" })).toBeCloseTo(846.667, 3);
    expect(radius({ ...base, d2: 500, t: 5 })).toBeCloseTo(640.312, 3);
  });
  it("gives the same cone from apex height and from the cone angle", () => {
    expect(coneMeanSizes({ ...base, by: "apex", v: (200 * 1000) / 300 })!.h).toBeCloseTo(200, 6);
    expect(coneMeanSizes({ ...base, by: "angle", v: (Math.atan(150 / 200) * 360) / Math.PI })!.h).toBeCloseTo(200, 6);
  });
  it("needs the thickness for inside or outside sizes", () => {
    expect(coneMeanSizes({ ...base, basis: "outside", t: 0 })).toBeNull();
  });
});
