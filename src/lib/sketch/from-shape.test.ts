import { beforeAll, describe, expect, it } from "vitest";
import { derived } from "@/lib/geometry/exact-geometry";
import type { Region } from "@/features/nesting/segmentation/types";
import { chamfer, fillet } from "./edit";
import { SketchSchema, type Sketch } from "./model";
import { holeFromCutouts, polygonRegion, rectangleRegion, shapeRegion, sketchFromRegion } from "./from-shape";
import { solveSketch, type Gcs } from "./solve";

let solver: Gcs;
beforeAll(async () => {
  const { make_gcs_wrapper } = await import("@salusoft89/planegcs");
  solver = await make_gcs_wrapper();
});

const made = (region: Region): Sketch => {
  const out = sketchFromRegion(region);
  if (!out.ok) throw new Error(out.error);
  return out.sketch;
};
const check = (region: Region) => {
  const sketch = made(region);
  expect(SketchSchema.safeParse(sketch).success).toBe(true);
  const solved = solveSketch(solver, sketch);
  expect(solved.status).toBe("FULLY_DEFINED");
  if (!solved.profile.ok) throw new Error(solved.profile.problems.join());
  expect(derived(solved.profile.region).areaM2).toBeCloseTo(derived(region).areaM2, 6);
  return sketch;
};

describe("sketch from a Part List shape", () => {
  it("a rectangle has just its length and width", () => {
    expect(check(rectangleRegion(1000, 778.4)).dimensions.map((d) => d.value)).toEqual([1000, 778.4]);
  });
  it("rectangle with a hole", () => void check(rectangleRegion(1000, 500, 200)));
  it("triangles", () => {
    check(shapeRegion({ kind: "triangle", a: 576.6, b: 276.6, angle: 90 }));
    check(shapeRegion({ kind: "triangle", a: 500, b: 300, angle: 60, hole: 50 }));
    check(shapeRegion({ kind: "triangle", a: 500, b: 300, angle: 120 }));
  });
  it("trapezoid and circle", () => {
    check(shapeRegion({ kind: "trapezoid", a: 800, b: 400, h: 300 }));
    check(shapeRegion({ kind: "circle", d: 600, hole: 100 }));
  });
  it("arcs", () => {
    check(shapeRegion({ kind: "arc", r: 500, w: 100, angle: 90 }));
    check(shapeRegion({ kind: "arc", r: 500, w: 100, angle: 250 }));
    check(shapeRegion({ kind: "arc", r: 0, w: 300, angle: 70 }));
  });
  it("a stored (DXF) outline", () => {
    const ring = [[10, 10], [410, 10], [410, 210], [10, 210]].map(([x, y]) => ({ x, y }));
    check(polygonRegion(ring, []));
  });
  it("refuses a long curve", () => {
    const ring = Array.from({ length: 300 }, (_, i) => ({ x: i, y: Math.sin(i / 20) * 40 }));
    expect(sketchFromRegion(polygonRegion([...ring, { x: 299, y: 300 }, { x: 0, y: 300 }], [])).ok).toBe(false);
  });
  it("stays Fully Defined after a fillet on any corner", () => {
    const sketch = made(rectangleRegion(1000, 500));
    const line = sketch.entities.flatMap((e) => (e.type === "line" ? [e.a] : []));
    for (const corner of line) {
      const out = fillet(sketch, corner, 50);
      if (!out.ok) throw new Error(`${corner}: ${out.error}`);
      expect([corner, solveSketch(solver, out.sketch).status]).toEqual([corner, "FULLY_DEFINED"]);
    }
  });
  it("reads a single round hole from the cut-outs", () => {
    expect(holeFromCutouts("PI()*(0.2/2)^2")).toBe(200);
    expect(holeFromCutouts("0.208061")).toBeNull();
  });
});

describe("fillet and chamfer keep the sizes", () => {
  it("every corner of a rectangle, one after another, with the plate still its full size", () => {
    let sketch = made(rectangleRegion(1000, 500));
    for (const corner of ["origin", "p1", "p2", "p3"]) {
      const out = fillet(sketch, corner, 50);
      if (!out.ok) throw new Error(out.error);
      sketch = solveSketch(solver, out.sketch).sketch;
    }
    const solved = solveSketch(solver, sketch);
    expect(solved.status).toBe("FULLY_DEFINED");
    if (!solved.profile.ok) throw new Error(solved.profile.problems.join());
    const shape = derived(solved.profile.region);
    expect([shape.extentXMm, shape.extentYMm]).toEqual([1000, 500]);
    expect(shape.areaM2).toBeCloseTo(0.5 - (4 - Math.PI) * 0.0025, 6);
  });
  it("chamfer", () => {
    const out = chamfer(made(rectangleRegion(1000, 500)), "p2", 40);
    if (!out.ok) throw new Error(out.error);
    expect(solveSketch(solver, out.sketch).status).toBe("FULLY_DEFINED");
  });
});

it("chamfers every corner and stays Fully Defined", () => {
  let sketch = made(rectangleRegion(1000, 500));
  for (const corner of ["origin", "p1", "p2", "p3"]) {
    const out = chamfer(sketch, corner, 40);
    if (!out.ok) throw new Error(out.error);
    sketch = solveSketch(solver, out.sketch).sketch;
    expect([corner, solveSketch(solver, sketch).status]).toEqual([corner, "FULLY_DEFINED"]);
  }
});
