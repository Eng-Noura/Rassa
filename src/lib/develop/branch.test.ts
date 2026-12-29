import { describe, expect, it } from "vitest";
import { branchPieces, branchProblem } from "./branch";

const spec = { od: 508, thk: 8, branchOd: 219.1, branchThk: 8.18, length: 300, mainLength: 1000 };

describe("90° branch", () => {
  it("is shortest on the seam and longest at the sides of the main", () => {
    const [b] = branchPieces(spec);
    const r = (219.1 - 8.18) / 2;
    expect(b.w).toBeCloseTo(2 * Math.PI * r, 6);
    expect(b.outline[2][1]).toBeCloseTo(300, 6); // end of the cut, back on the seam
    expect(b.h).toBeCloseTo(300 + 254 - Math.sqrt(254 ** 2 - r ** 2), 6);
  });
  it("cuts a centred hole out of the main", () => {
    const [, m] = branchPieces(spec);
    expect(m.h).toBeCloseTo(Math.PI * 500, 6);
    expect(m.areaM2).toBeLessThan((1000 * Math.PI * 500) / 1e6);
    const xs = m.holes[0].map((p) => p[0]);
    expect((Math.min(...xs) + Math.max(...xs)) / 2).toBeCloseTo(500, 6);
  });
  it("leaves the main out without a length, and takes an equal tee", () => {
    expect(branchPieces({ ...spec, mainLength: 0 })).toHaveLength(1);
    expect(branchPieces({ ...spec, branchOd: 508, branchThk: 8 })).toHaveLength(2);
  });
  it("refuses a branch larger than the main", () => {
    expect(branchProblem({ ...spec, branchOd: 600 })).toMatch(/larger/);
  });
});
