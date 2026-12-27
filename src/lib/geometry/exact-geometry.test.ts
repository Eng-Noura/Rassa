import { describe, expect, it } from "vitest";
import { circleLoop, polygonLoop, reverseLoop } from "@/features/nesting/segmentation/geometry";
import type { Pt, Region } from "@/features/nesting/segmentation/types";
import { derived, readGeometry, regionFromShape, regionProblems, storeGeometry } from "./exact-geometry";
import { sourceSignature } from "@/server/calc/source-signature";

const box = (x: number, y: number, w: number, h: number) => polygonLoop([[x, y], [x + w, y], [x + w, y + h], [x, y + h]]);
const plate = (holes: Region["holes"] = []): Region => ({ outer: box(0, 0, 1000, 500), holes });
const loop = (pts: Pt[]) => ({ outer: polygonLoop(pts), holes: [] });

describe("validation", () => {
  it("accepts a plate with holes", () => {
    expect(regionProblems(plate([circleLoop(200, 200, 50), box(600, 100, 100, 100)]))).toEqual([]);
  });
  it("refuses a bow tie, an open outline and edges that run back", () => {
    expect(regionProblems(loop([[0, 0], [100, 100], [100, 0], [0, 100]])).join()).toContain("crosses");
    expect(regionProblems({ outer: box(0, 0, 10, 10).slice(0, 3), holes: [] }).join()).toContain("not closed");
    expect(regionProblems(loop([[0, 0], [100, 0], [50, 0], [50, 50]])).join()).toContain("along");
  });
  it("refuses holes that leave, touch or overlap", () => {
    expect(regionProblems(plate([circleLoop(2000, 200, 50)])).join()).toContain("outside");
    expect(regionProblems(plate([circleLoop(50, 200, 50)])).join()).toContain("touches");
    expect(regionProblems(plate([circleLoop(200, 200, 50), circleLoop(280, 200, 50)])).join()).toContain("overlap");
    expect(regionProblems(plate([circleLoop(200, 200, 100), circleLoop(200, 200, 20)])).join()).toContain("overlap");
  });
  it("sees a hole that sits in the bulge of an arc, and one just past it", () => {
    const half = regionFromShape({ kind: "arc", r: 0, w: 500, angle: 180 }); // half disc, 1000 x 500
    expect(regionProblems({ ...half, holes: [circleLoop(500, 440, 40)] })).toEqual([]);
    expect(regionProblems({ ...half, holes: [circleLoop(40, 440, 20)] }).join()).toContain("outside");
  });
});

describe("Part List shapes as exact regions", () => {
  it("keeps circles and arcs as true arcs, with exact area and size", () => {
    const c = derived(regionFromShape({ kind: "circle", d: 1000, hole: 200 }));
    expect([c.extentXMm, c.extentYMm]).toEqual([1000, 1000]);
    expect(c.areaM2).toBeCloseTo((Math.PI * (500 ** 2 - 100 ** 2)) / 1e6, 9);
    const a = derived(regionFromShape({ kind: "arc", r: 500, w: 100, angle: 90 }));
    expect(a.areaM2).toBeCloseTo((Math.PI * (600 ** 2 - 500 ** 2)) / 4 / 1e6, 9);
    expect(a.extentXMm).toBeCloseTo(848.528, 3);
    expect(derived(regionFromShape({ kind: "arc", r: 0, w: 500, angle: 270 })).extentXMm).toBe(1000);
  });
  it("builds triangles and trapezoids, obtuse ones too", () => {
    expect(derived(regionFromShape({ kind: "triangle", a: 800, b: 600, angle: 120 })).extentXMm).toBe(1100);
    expect(derived(regionFromShape({ kind: "trapezoid", a: 400, b: 800, h: 300, hole: 100 })).extentXMm).toBe(800);
  });
  it("refuses a hole that does not fit", () => {
    expect(() => regionFromShape({ kind: "triangle", a: 300, b: 300, angle: 90, hole: 290 })).toThrow("INVALID_GEOMETRY");
  });
  it("comes back the same after storing", () => {
    const r = regionFromShape({ kind: "arc", r: 500, w: 100, angle: 200 });
    expect(derived(readGeometry(JSON.parse(JSON.stringify(storeGeometry(r)))))).toEqual(derived(r));
    expect(() => readGeometry({ v: 2, outer: [], holes: [] })).toThrow("INVALID_GEOMETRY");
  });
});

describe("source signature", () => {
  const sig = (region: Region, thicknessMm = 10, materialGradeId: string | null = "s235") => sourceSignature({ region, thicknessMm, materialGradeId });
  it("changes with shape, thickness and material, not with how the loop is written", () => {
    const r = plate([circleLoop(200, 200, 50)]);
    const rewritten = { outer: reverseLoop([...r.outer.slice(2), ...r.outer.slice(0, 2)]), holes: r.holes };
    expect(sig(rewritten)).toBe(sig(r));
    expect(sig(plate([circleLoop(201, 200, 50)]))).not.toBe(sig(r));
    expect(sig(r, 12)).not.toBe(sig(r));
    expect(sig(r, 10, "s355")).not.toBe(sig(r));
  });
});
