// Point-to-line dimensions, the drawing variants, copy and Measure.
import { beforeAll, describe, expect, it } from "vitest";
import { make_gcs_wrapper } from "@salusoft89/planegcs";
import type { Pt } from "@/features/nesting/segmentation/types";
import { changeKind, dimensionFor, shownValue, withValue, type DimensionKind } from "./dimension";
import { addDrawnRectangle3 } from "./draw";
import { addArc3, addCircle, addCircle3, addLine, addRectangle, copy, fillet, position, rotate, setConstruction, type Edit } from "./edit";
import { measureText, nextPicks } from "./measure";
import { chainOf } from "./select";
import { SketchSchema, emptySketch, type Sketch } from "./model";
import { solveSketch, type Gcs } from "./solve";

let solver: Gcs;
beforeAll(async () => { solver = (await make_gcs_wrapper()) as unknown as Gcs; });
const ok = (e: Edit) => { if (!e.ok) throw new Error(e.error); return e.sketch; };
const rect = () => ok(addRectangle(emptySketch(), [0, 0], [1000, 500]));
const made = (s: Sketch, picks: string[], place: Pt, kind: DimensionKind = "smart") => {
  const d = dimensionFor(s, picks, place, kind);
  if (!d.ok) throw new Error(d.error);
  return d.dimension;
};

describe("point to line and centre dimensions", () => {
  it("measures and drives the distance from a hole centre to a side", () => {
    const s = ok(addCircle(rect(), [300, 200], [350, 200]));
    const centre = s.points.at(-1)!.id;
    const d = made(s, ["l4", centre], [150, 250]);
    expect(d).toMatchObject({ type: "pointline", value: 300 });
    const set = withValue(s, d, 420);
    if (!set.ok) throw new Error(set.error);
    const solved = solveSketch(solver, { ...s, dimensions: [set.dimension] });
    expect(SketchSchema.safeParse(solved.sketch).success).toBe(true);
    const p = position(solved.sketch, centre), corner = position(solved.sketch, "origin");
    expect(Math.abs(p[0] - corner[0])).toBeCloseTo(420, 3);
    expect(made(s, ["c1", "l1"], [0, 0])).toMatchObject({ type: "pointline", value: 200 });
  });
  it("takes the gap of parallel sides and the chosen kind", () => {
    expect(shownValue(rect(), made(rect(), ["l1", "l3"], [1100, 250]))).toBe(500);
    expect(made(rect(), ["origin", "p2"], [500, -100], "aligned")).toMatchObject({ type: "distance" });
    const s = ok(addCircle(emptySketch(), [0, 0], [50, 0]));
    expect(made(s, ["c1"], [100, 100], "radius")).toMatchObject({ type: "radius", value: 50 });
  });
});

describe("smart dimension", () => {
  const wedge = () => ok(addLine(ok(addLine(emptySketch(), [0, 0], [100, 0])), [0, 0], [100, 100]));
  it("gives the angle of the sector the number is put in, and drives it", () => {
    const s = wedge();
    expect(shownValue(s, made(s, ["l1", "l2"], [80, 30]))).toBe(45);
    expect(shownValue(s, made(s, ["l1", "l2"], [-80, -30]))).toBe(45);
    const beside = made(s, ["l1", "l2"], [-60, 30]);
    expect(shownValue(s, beside)).toBe(135);
    const set = withValue(s, beside, 120);
    if (!set.ok) throw new Error(set.error);
    const solved = solveSketch(solver, { ...s, dimensions: [set.dimension] }).sketch;
    expect(shownValue(solved, solved.dimensions[0])).toBeCloseTo(120, 3);
    expect(shownValue(solved, { ...set.dimension, type: "angle", first: "l1", second: "l2", supplement: false })).toBeCloseTo(60, 3);
  });
  it("keeps linear level or upright and changes the kind of a placed dimension", () => {
    const s = wedge();
    const aligned = made(s, ["l2"], [40, 60], "aligned");
    expect(aligned.type).toBe("distance");
    expect(made(s, ["l2"], [50, -40], "linear")).toMatchObject({ type: "horizontal", value: 100 });
    expect(made(s, ["l2"], [180, 50], "linear")).toMatchObject({ type: "vertical", value: 100 });
    const changed = changeKind({ ...s, dimensions: [aligned] }, aligned, "linear");
    expect(changed.ok && changed.dimension.id).toBe(aligned.id);
    expect(changeKind({ ...s, dimensions: [aligned] }, aligned, "radius").ok).toBe(false);
    const circle = ok(addCircle(emptySketch(), [0, 0], [50, 0]));
    const d = made(circle, ["c1"], [100, 100]);
    expect(changeKind({ ...circle, dimensions: [d] }, d, "radius")).toMatchObject({ dimension: { type: "radius", value: 50 } });
  });
});

describe("drawing variants", () => {
  it("draws a sloped rectangle that stays square", () => {
    const s = ok(addDrawnRectangle3(solver, emptySketch(), [0, 0], [400, 300], [-60, 80]));
    expect(s.constraints.map((c) => c.type)).toEqual(["perpendicular", "parallel", "parallel"]);
    expect(solveSketch(solver, s).profile.ok).toBe(true);
  });
  it("draws through three points and copies", () => {
    expect(ok(addCircle3(emptySketch(), [100, 0], [0, 100], [-100, 0])).entities[0]).toMatchObject({ r: 100 });
    expect(ok(addArc3(emptySketch(), [100, 0], [0, 100], [-100, 0])).entities[0]).toMatchObject({ type: "arc", ccw: true });
    expect(addCircle3(emptySketch(), [0, 0], [1, 1], [2, 2]).ok).toBe(false);
    expect(ok(copy(rect(), ["l1", "l2", "l3", "l4"], [0, 0], [2000, 0])).entities).toHaveLength(8);
  });
});

describe("rotate", () => {
  it("turns a width into a height on a quarter turn", () => {
    const s = rect();
    const d = made(s, ["l1"], [500, -100]);
    const turned = rotate({ ...s, dimensions: [d] }, ["l1", "l2", "l3", "l4"], [0, 0], 90);
    expect(turned.ok && turned.sketch.dimensions[0]).toMatchObject({ type: "vertical", value: 1000 });
  });
});

describe("construction geometry", () => {
  it("stays out of the outline but can still be used", () => {
    const s = ok(addLine(rect(), [0, 0], [1000, 500]));
    expect(solveSketch(solver, s).profile.ok).toBe(false);
    const guided = setConstruction(s, ["l5"], true);
    expect(SketchSchema.parse(guided).entities.at(-1)).toMatchObject({ construction: true });
    expect(solveSketch(solver, guided).profile.ok).toBe(true);
    expect(chainOf(guided, "l1").sort()).toEqual(["l1", "l2", "l3", "l4"]);
    expect(fillet(guided, "p2", 50).ok).toBe(true);
    expect(setConstruction(guided, ["l5"], false).entities.at(-1)).not.toHaveProperty("construction");
  });
});

describe("measure", () => {
  it("reads distances and angles", () => {
    const s = ok(addLine(ok(addLine(emptySketch(), [0, 0], [100, 0])), [0, 0], [100, 100]));
    const at = (x: number, y: number) => ({ entity: null, at: [x, y] as Pt });
    expect(measureText(s, [at(0, 0), at(300, 400)])).toContain("Distance 500 mm, ΔX 300, ΔY 400");
    expect(measureText(s, [at(10, 0), at(0, 0), at(0, 10)])).toContain("90°");
    expect(measureText(s, [{ entity: "l1", at: [50, 0] }, { entity: "l2", at: [50, 50] }])).toContain("Angle 45°");
    expect(nextPicks([at(0, 0), at(1, 1), at(2, 2)], at(3, 3))).toHaveLength(1);
  });
});
