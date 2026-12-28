import { describe, expect, it } from "vitest";
import { conePieces, coneSplitProblem } from "./cone";

const spec = { d1: 2000, d2: 1000, h: 3000, around: 4, along: 3 };
const lateral = (Math.PI * ((2000 + 1000) / 2)) * Math.hypot(3000, 500);

describe("a cone cut both ways", () => {
  it("gives one piece per band, each needed once per cut around", () => {
    const pieces = conePieces(spec);
    expect(pieces.map((p) => [p.name, p.count])).toEqual([["B1", 4], ["B2", 4], ["B3", 4]]);
    expect(pieces[0].dBottom).toBe(2000);
    expect(pieces[2].dTop).toBeCloseTo(1000);
    expect(pieces[0].dTop).toBeCloseTo(pieces[1].dBottom);
  });
  it("loses no area: the pieces add up to the side of the cone", () => {
    const total = conePieces(spec).reduce((s, p) => s + p.areaMm2 * p.count, 0);
    expect(total / lateral).toBeCloseTo(1, 4);
  });
  it("keeps each piece's curved edges at the right length", () => {
    const [b1] = conePieces(spec);
    const n = b1.outline.length;
    const edges = b1.outline.map((p, i) => Math.hypot(b1.outline[(i + 1) % n][0] - p[0], b1.outline[(i + 1) % n][1] - p[1]));
    const straight = Math.hypot(3000, 500) / 3; // the two cut ends
    const curved = edges.reduce((s, e) => s + e, 0) - 2 * straight;
    expect(curved).toBeCloseTo((Math.PI * (b1.dBottom + b1.dTop)) / 4, 0);
  });
  it("cuts a pointed cone, the top band being a sector", () => {
    const pieces = conePieces({ ...spec, d2: 0 });
    expect(pieces).toHaveLength(3);
    expect(pieces[2].dTop).toBeCloseTo(0);
  });
  it("refuses what cannot be cut", () => {
    expect(coneSplitProblem({ ...spec, around: 0 })).not.toBe("");
    expect(coneSplitProblem({ ...spec, along: 2.5 })).not.toBe("");
    expect(coneSplitProblem({ ...spec, d2: 2000 })).not.toBe("");
    expect(conePieces({ ...spec, around: 99 })).toEqual([]);
  });
});
