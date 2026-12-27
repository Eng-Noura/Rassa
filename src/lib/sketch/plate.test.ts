import { describe, expect, it } from "vitest";
import { derived, readGeometry, storeGeometry } from "@/lib/geometry/exact-geometry";
import { groupToRegion } from "@/features/nesting/segmentation/group-region";
import { regionArea } from "@/features/nesting/segmentation/geometry";
import { parseDxf } from "@/server/calc/dxf";
import { loopsToDxf } from "@/server/calc/dxf-out";
import { plateExtents } from "@/server/calc/part-geometry";
import { takeoffPartSchema } from "@/server/validators/takeoff";
import { addCircle, addRectangle, type Edit } from "./edit";
import { emptySketch, type Sketch } from "./model";
import { drawnPlate } from "./plate";
import { sketchProfile } from "./profile";

const done = (e: Edit): Sketch => {
  if (!e.ok) throw new Error(e.error);
  return e.sketch;
};

describe("a drawn plate as a part", () => {
  // taller than wide, with a hole
  const profile = sketchProfile(done(addCircle(done(addRectangle(emptySketch(), [0, 0], [500, 1200])), [250, 600], [350, 600])));
  if (!profile.ok) throw new Error(profile.problems.join());
  const shape = derived(profile.region);
  const plate = drawnPlate(shape);
  const tuple = (p: { x: number; y: number }): [number, number] => [p.x, p.y];

  it("is a valid plate with the net area", () => {
    expect([plate.length, plate.width]).toEqual([1.2, 0.5]);
    expect(plate.length * plate.width - Number(plate.cutoffFormula)).toBeCloseTo(shape.areaM2, 6);
    const body = { drawingId: "d", itemNo: 1, description: "Base", qty: 2, partType: "PLATE", thicknessMm: 10, geometry: plate, areaFormula: null };
    expect(takeoffPartSchema.safeParse(body).success).toBe(true);
  });

  it("writes a DXF that the importer accepts and segmentation can read", () => {
    const dxf = parseDxf(loopsToDxf(shape.outline.map(tuple), shape.holes.map((h) => h.map(tuple))));
    expect(dxf.valid).toBe(true);
    expect(plateExtents(dxf.bboxWidthMm!, dxf.bboxHeightMm!, plate.length * 1000, plate.width * 1000)).not.toBeNull();
    const { region } = groupToRegion({ outer: dxf.geometry!.outer.map(tuple), holes: dxf.geometry!.holes.map((h) => h.map(tuple)) });
    expect(regionArea(region) / 1e6).toBeCloseTo(shape.areaM2, 3);
  });

  it("keeps the exact shape through storing", () => {
    expect(regionArea(readGeometry(storeGeometry(profile.region)))).toBeCloseTo(regionArea(profile.region), 6);
  });
});

describe("a drawn circle", () => {
  const profile = sketchProfile(done(addCircle(emptySketch(), [0, 0], [1000, 0])));
  if (!profile.ok) throw new Error(profile.problems.join());

  it("is kept as a circle, so that it nests round without a DXF", () => {
    expect(drawnPlate(derived(profile.region))).toEqual({ length: 2, width: 2, cutoffFormula: null, nestShape: { kind: "circle", d: 2000 } });
  });
});
