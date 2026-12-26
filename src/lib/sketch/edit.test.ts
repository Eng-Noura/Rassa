import { describe, expect, it } from "vitest";
import { make_gcs_wrapper } from "@salusoft89/planegcs";
import { derived } from "@/lib/geometry/exact-geometry";
import { addArc, addCircle, addConstraint, addLine, addRectangle, chamfer, fillet, mirror, move, remove, rotate, trim, type Edit } from "./edit";
import { ORIGIN, SketchSchema, emptySketch, type Sketch } from "./model";
import { sketchProfile } from "./profile";
import { solveSketch, type Gcs } from "./solve";

const done = (e: Edit): Sketch => {
  if (!e.ok) throw new Error(e.error);
  SketchSchema.parse(e.sketch);
  return e.sketch;
};
const shape = (s: Sketch) => {
  const r = sketchProfile(s);
  if (!r.ok) throw new Error(r.problems.join());
  return derived(r.region);
};
const rect = () => done(addRectangle(emptySketch(), [0, 0], [1000, 500]));
const corner = (s: Sketch, x: number, y: number) => s.points.find((p) => p.x === x && p.y === y)!.id;
const gcs = async () => (await make_gcs_wrapper()) as unknown as Gcs;

describe("drawing tools", () => {
  it("draws a closed rectangle anchored at the origin, with a hole", () => {
    const s = done(addCircle(rect(), [200, 200], [250, 200]));
    expect(shape(s).areaM2).toBeCloseTo(0.5 - Math.PI * 0.0025, 9);
    expect(s.constraints).toHaveLength(4);
    expect(s.points.map((p) => p.id)).not.toContain(ORIGIN);
  });
  it("fillets all four corners and still solves to the exact area", async () => {
    let s = rect();
    s = done(fillet(s, ORIGIN, 50));
    for (const [x, y] of [[1000, 0], [1000, 500], [0, 500]]) s = done(fillet(s, corner(s, x, y), 50));
    const area = 0.5 - ((4 - Math.PI) * 2500) / 1e6;
    expect(shape(s).areaM2).toBeCloseTo(area, 9);
    const solved = solveSketch(await gcs(), s);
    expect(solved.report).toMatchObject({ solved: true, conflicting: [], redundant: [] });
    expect(solved.profile.ok).toBe(true);
  });
  it("chamfers a corner and refuses one that does not fit", () => {
    const s = rect();
    expect(shape(done(chamfer(s, corner(s, 1000, 500), 100))).areaM2).toBeCloseTo(0.495, 9);
    expect(chamfer(s, corner(s, 1000, 500), 600).ok).toBe(false);
  });
  it("trims two crossing lines into a shared corner", () => {
    let s = done(addLine(emptySketch(), [-10, 100], [200, 100]));
    s = done(addLine(s, [100, -10], [100, 200]));
    const [h, v] = s.entities.map((e) => e.id);
    s = done(trim(s, h, [180, 100]));
    s = done(trim(s, v, [100, 180]));
    expect(s.entities).toHaveLength(2);
    expect(s.points).toHaveLength(3);
  });
  it("trims a circle into an arc: a half disc", () => {
    let s = done(addCircle(emptySketch(), [500, 0], [600, 0]));
    s = done(addLine(s, [400, 0], [600, 0]));
    s = done(trim(s, s.entities[0].id, [500, -100]));
    expect(shape(s).areaM2).toBeCloseTo((Math.PI * 10000) / 2 / 1e6, 9);
  });
  it("moves, turns and mirrors without breaking the outline", () => {
    const s = rect(), ids = s.entities.map((e) => e.id);
    expect(shape(done(move(s, ids, [0, 0], [30, 40]))).areaM2).toBeCloseTo(0.5, 9);
    const turned = shape(done(rotate(s, ids, [0, 0], 90)));
    expect([turned.extentXMm, turned.extentYMm]).toEqual([500, 1000]);
    const tilted = rotate(s, ids, [0, 0], 30);
    expect(tilted.ok && tilted.dropped).toBe(4);
    const half = done(addArc(emptySketch(), [0, 100], [0, 0], [0, 200], true));
    const both = done(mirror(half, [half.entities[0].id], [0, 0], [0, 200]));
    expect(shape(both).areaM2).toBeCloseTo((Math.PI * 10000) / 1e6, 9);
  });
  it("adds a constraint that the solver then applies", async () => {
    let s = done(addLine(emptySketch(), [0, 0], [100, 7]));
    s = done(addConstraint(s, "horizontal", [s.entities[0].id]));
    expect(addConstraint(s, "horizontal", [s.entities[0].id]).ok).toBe(false);
    expect(addConstraint(s, "parallel", [s.entities[0].id]).ok).toBe(false);
    const out = solveSketch(await gcs(), s).sketch;
    expect(out.points[0].y).toBeCloseTo(0, 9);
    expect(remove(out, [out.entities[0].id])).toEqual(emptySketch());
  });
});
