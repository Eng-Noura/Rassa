import { describe, expect, it } from "vitest";
import { buildManualShape } from "@/features/nesting/nest-boost/engine";
import { loopsToDxf } from "@/server/calc/dxf-out";
import { foldLines } from "./fold-lines";

const made = (s: Parameters<typeof buildManualShape>[0]) => {
  const g = buildManualShape(s);
  if ("error" in g || !g.apex) throw new Error("no cone");
  return g;
};

describe("fold lines", () => {
  it("splits a frustum into equal sections, each line as long as the slant", () => {
    const g = made({ kind: "cone", d1: 1000, d2: 700, h: 200 });
    const lines = foldLines(g.outer, g.apex!, 24);
    expect(lines).toHaveLength(23);
    for (const [a, b] of lines) expect(Math.hypot(b[0] - a[0], b[1] - a[1])).toBeCloseTo(250, 0);
  });
  it("adds a line at each corner of the two-plane cone", () => {
    const g = made({ kind: "conetrunc", d: 983.04, angle: 64.01, h: 500, cut: 30, right: 30, off: 100 });
    expect(foldLines(g.outer, g.apex!, 24)).toHaveLength(25);
  });
  it("are written on their own layer, and nothing changes without them", () => {
    const square: [number, number][] = [[0, 0], [10, 0], [10, 10], [0, 10]];
    expect(loopsToDxf(square, [])).not.toContain("FOLD");
    expect(loopsToDxf(square, [], [[[5, 0], [5, 10]]])).toContain("LINE\n8\nFOLD");
  });
});
