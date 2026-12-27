import { describe, expect, it } from "vitest";
import { circleLoop, polygonLoop } from "./geometry";
import { evaluateLayout, fillPart, type Sheet } from "./layout";

const rect = (l: number, w: number) => ({ outer: polygonLoop([[0, 0], [l, 0], [l, w], [0, w]]), holes: [] });
const sheet = (id: string, x: number, y = 0, more: Partial<Sheet> = {}): Sheet => ({ id, x, y, length: 6000, width: 1500, ...more });
const sizes = (r: ReturnType<typeof evaluateLayout>) => r.segments.map((s) => `${Math.round(s.length)}x${Math.round(s.width)}`);

describe("segmentation layout", () => {
  const part = rect(15000, 2000);

  it("matches the reference: three sheets side by side cover 75%", () => {
    const r = evaluateLayout(part, [sheet("A", 0), sheet("B", 6000), sheet("C", 12000)]);
    expect(sizes(r)).toEqual(["6000x1500", "6000x1500", "3000x1500"]);
    expect(r.coveredMm2 / 1e6).toBeCloseTo(22.5, 6);
    expect(r.coveredPercent).toBeCloseTo(75, 6);
    expect(r.needsConfirmation).toBe(true);
  });

  it("fills the whole part", () => {
    const r = evaluateLayout(part, fillPart(part, sheet("x", 0)));
    expect(sizes(r)).toEqual(["6000x1500", "6000x1500", "3000x1500", "6000x500", "6000x500", "3000x500"]);
    expect(r.coveredPercent).toBeCloseTo(100, 6);
  });

  it("blocks overlapping sheets and counts the shared area once", () => {
    const r = evaluateLayout(part, [sheet("A", 0), sheet("B", 3000)]);
    expect(r.canGenerate).toBe(false);
    expect(r.overlaps[0].areaMm2).toBeCloseTo(3000 * 1500, 3);
    expect(r.coveredMm2).toBeCloseTo(9000 * 1500, 3);
  });

  it("handles outside, turned, holes and arcs", () => {
    expect(evaluateLayout(part, [sheet("A", 20000)]).segments).toHaveLength(0);
    expect(sizes(evaluateLayout(part, [sheet("A", 0, 0, { turned: true })]))).toEqual(["2000x1500"]);
    const ring = { outer: circleLoop(0, 0, 1250), holes: [circleLoop(0, 0, 500)] };
    const r = evaluateLayout(ring, fillPart(ring, sheet("x", 0)));
    expect(r.coveredPercent).toBeCloseTo(100, 4);
    expect(r.segments.reduce((a, s) => a + s.areaMm2, 0)).toBeCloseTo(Math.PI * (1250 ** 2 - 500 ** 2), 0);
  });
});
