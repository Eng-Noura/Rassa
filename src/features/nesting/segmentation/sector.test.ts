import { describe, expect, it } from "vitest";
import { buildManualShape, type Group, type ManualShape } from "../nest-boost/engine";
import { groupToRegion } from "./group-region";
import { fewestSectors, radialLayout, roundCentre, sectorSpan } from "./segment-grid";

const regionOf = (shape: ManualShape) => {
  const g = buildManualShape(shape);
  if ("error" in g) throw new Error(g.error);
  return groupToRegion({ id: 1, sn: 1, name: "p", qty: 1, th: 6, material: "", ...g } as Group).region;
};

describe("round parts are divided by count, from the centre", () => {
  it.each<[string, ManualShape]>([
    ["truncated cone", { kind: "cone", d1: 4000, d2: 3000, h: 500 }],
    ["pointed cone", { kind: "cone", d1: 3000, d2: 0, h: 2000 }],
    ["curved plate", { kind: "arc", r: 2000, w: 300, angle: 120 }],
    ["ring", { kind: "circle", d: 4000, hole: 3400 }],
  ])("%s: equal pieces that add up to the part", (_name, shape) => {
    const part = regionOf(shape);
    const centre = roundCentre(part)!;
    expect(centre).not.toBeNull();
    for (const n of [2, 3, 4, 7]) {
      const res = radialLayout(part, centre, n);
      expect(res.segments).toHaveLength(n);
      for (const s of res.segments) expect(s.areaMm2 / (res.partMm2 / n)).toBeCloseTo(1, 3);
      expect(res.coveredPercent).toBeCloseTo(100, 3);
    }
  });

  it("finds the opening of a cone pattern and a count that fits the sheet", () => {
    const part = regionOf({ kind: "cone", d1: 4000, d2: 3000, h: 500 });
    const centre = roundCentre(part)!;
    const f = (180 * 4000) / ((Math.hypot(500, 500) * 4000) / 1000);
    expect(sectorSpan(part, centre)!.sweep).toBeCloseTo(f, 1);
    const n = fewestSectors(part, centre, 6000, 1500)!;
    for (const s of radialLayout(part, centre, n).segments) expect(s.width).toBeLessThanOrEqual(1500.5);
  });

  it("leaves a rectangle to the length / width cuts", () => {
    expect(roundCentre(regionOf({ kind: "rect", w: 3000, h: 1000 }))).toBeNull();
  });
});
