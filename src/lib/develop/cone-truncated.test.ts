import { describe, expect, it } from "vitest";
import { truncatedCone, type TruncatedCone } from "./cone-truncated";

const ref: TruncatedCone = { d: 1000, angle: 60, h: 200, cut: 10, basis: "outside", t: 20 };
const radius = ([x, y]: [number, number]) => Math.hypot(x, y);

describe("top truncated cone", () => {
  it("matches the Plate 'n' Sheet DXF", () => {
    const f = truncatedCone(ref)!;
    const n = f.outline.length / 2;
    const inner = f.outline.slice(n);
    expect(radius(f.outline[0])).toBeCloseTo(982.679, 3);
    expect(radius(inner[0])).toBeCloseTo(836.942, 3);
    expect(radius(inner[(n - 1) / 2])).toBeCloseTo(682.281, 3);
    const xs = f.outline.map((p) => p[0]);
    expect(Math.max(...xs) - Math.min(...xs)).toBeCloseTo(1965.359, 3);
  });
  it("is a plain frustum when the cut is level", () => {
    const f = truncatedCone({ ...ref, cut: 0, basis: "mean" })!;
    const R = 1000, r = R - 200 / Math.cos(Math.PI / 6);
    expect(f.areaMm2).toBeCloseTo((Math.PI * (R * R - r * r)) / 2, 3);
  });
  it("refuses a cut that runs into the base", () => {
    expect(truncatedCone({ ...ref, cut: 60 })).toBeNull();
  });
});
