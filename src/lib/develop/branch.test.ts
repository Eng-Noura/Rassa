import { describe, expect, it } from "vitest";
import { branchPieces, branchProblem } from "./branch";

const spec = { od: 508, thk: 8, branchOd: 219.1, branchThk: 8.18, length: 300, mainLength: 1000, angle: 90, offset: 0 };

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
  it("leans an inclined branch: longer on the obtuse side, longer hole", () => {
    const r = (219.1 - 8.18) / 2;
    const [b, m] = branchPieces({ ...spec, angle: 45 });
    const cut = b.outline.slice(2).map((p) => p[1]);
    expect(Math.min(...cut)).toBeCloseTo(300, 6); // the acute side, on the seam
    expect(cut[36]).toBeCloseTo(300 + 2 * r, 6); // opposite: 2r / tan 45°
    const xs = m.holes[0].map((p) => p[0]);
    expect(Math.max(...xs) - Math.min(...xs)).toBeCloseTo((219.1 - 2 * 8.18) * Math.SQRT2, 0);
  });
  it("refuses an angle out of range and a main shorter than the hole", () => {
    expect(branchProblem({ ...spec, angle: 10 })).toMatch(/angle/);
    expect(branchProblem({ ...spec, angle: 30, mainLength: 300 })).toMatch(/hole/);
  });
  it("moves the hole and mirrors the branch when off centre", () => {
    const [b, m] = branchPieces({ ...spec, offset: 100 }), [b2, m2] = branchPieces({ ...spec, offset: -100 });
    const mid = (p: [number, number][]) => (Math.max(...p.map((q) => q[1])) + Math.min(...p.map((q) => q[1]))) / 2;
    expect(mid(m.holes[0])).toBeGreaterThan(m.h / 2);
    expect(mid(m.holes[0]) + mid(m2.holes[0])).toBeCloseTo(m.h, 6);
    expect(b.areaM2).toBeCloseTo(b2.areaM2, 4);
    expect(Math.min(...b.outline.slice(2).map((p) => p[1]))).toBeCloseTo(300, 1);
    // the longest line reaches the point of the cut furthest round the main
    const R = 254, r = (219.1 - 8.18) / 2;
    expect(b.h).toBeCloseTo(300 + R - Math.sqrt(R ** 2 - (100 + r) ** 2), 1);
  });
  it("refuses an offset that passes the side of the main", () => {
    expect(branchProblem({ ...spec, offset: 150 })).toMatch(/offset/);
  });
  it("puts the hole at the branch position and supports a penetrating branch", () => {
    const [, m] = branchPieces({ ...spec, position: 300 });
    const xs = m.holes[0].map((p) => p[0]);
    expect((Math.min(...xs) + Math.max(...xs)) / 2).toBeCloseTo(300, 6);
    expect(branchProblem({ ...spec, position: 50 })).toMatch(/end of the main/);
    const [on] = branchPieces(spec), [through, hole] = branchPieces({ ...spec, setIn: true });
    expect(through.areaM2).toBeGreaterThan(on.areaM2);
    const hx = hole.holes[0].map((p) => p[0]);
    expect(Math.max(...hx) - Math.min(...hx)).toBeCloseTo(219.1, 1);
  });
  it("refuses a branch larger than the main", () => {
    expect(branchProblem({ ...spec, branchOd: 600 })).toMatch(/larger/);
  });
});
