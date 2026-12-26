// Dimensions against the real PlaneGCS solver: status, updated geometry and the sign / direction of what is typed.
import { beforeAll, describe, expect, it } from "vitest";
import { make_gcs_wrapper } from "@salusoft89/planegcs";
import { derived } from "@/lib/geometry/exact-geometry";
import { dimensionFor, labelText, shownValue, withValue } from "./dimension";
import { addArc, addCircle, addConstraint, addLine, addRectangle, fillet, mirror, position, remove, rotate, trim, type Edit } from "./edit";
import { ORIGIN, SketchSchema, emptySketch, type Sketch } from "./model";
import type { Pt } from "@/features/nesting/segmentation/types";
import { solveSketch, type Gcs } from "./solve";

let solver: Gcs;
beforeAll(async () => { solver = (await make_gcs_wrapper()) as unknown as Gcs; });

const ok = (e: Edit) => { if (!e.ok) throw new Error(e.error); return e.sketch; };
/** Dimension what was picked, label at `place`, then type `typed` (or keep what is drawn). */
function add(s: Sketch, picks: string[], place: Pt, typed?: number): Sketch {
  const made = dimensionFor(s, picks, place);
  if (!made.ok) throw new Error(made.error);
  const set = withValue(s, made.dimension, typed ?? shownValue(s, made.dimension));
  if (!set.ok) throw new Error(set.error);
  return solveSketch(solver, { ...s, dimensions: [...s.dimensions, set.dimension] }).sketch;
}
const run = (s: Sketch) => solveSketch(solver, s);
const size = (s: Sketch) => {
  const r = run(s).profile;
  if (!r.ok) throw new Error(r.problems.join());
  const d = derived(r.region);
  return [d.extentXMm, d.extentYMm, d.areaM2] as const;
};
// lines l1 bottom, l2 right, l3 top, l4 left; points origin, p1, p2, p3
const rectangle = () => ok(addRectangle(emptySketch(), [0, 0], [1000, 500]));
const sized = () => add(add(rectangle(), ["l1"], [500, -100], 1200), ["l4"], [-100, 250], 600);

describe("dimensions", () => {
  it("goes from under to fully defined and moves the geometry", () => {
    expect(run(rectangle()).status).toBe("UNDER_DEFINED");
    const s = sized();
    expect(run(s).status).toBe("FULLY_DEFINED");
    const [x, y, area] = size(s);
    expect([x, y]).toEqual([1200, 600]);
    expect(area).toBeCloseTo(0.72, 9);
    expect(SketchSchema.safeParse(s).success).toBe(true);
  });
  it("keeps the side of the drawing when a signed value is edited", () => {
    const s = sized();
    const d = s.dimensions[1]; // left side, measured from p3 down to the origin
    expect(d.value).toBeLessThan(0);
    const set = withValue(s, d, 800);
    expect(set.ok && set.dimension.value).toBe(-800);
    if (set.ok) expect(size({ ...s, dimensions: [s.dimensions[0], set.dimension] })[1]).toBe(800);
    expect(labelText(s, d)).toBe("600");
  });
  it("calls a repeated or contradicting dimension over defined and names it", () => {
    for (const typed of [1200, 900]) {
      const s = add(sized(), ["l3"], [500, 700], typed);
      const solved = run(s);
      expect(solved.status).toBe("OVER_DEFINED");
      expect([...solved.report.conflicting, ...solved.report.redundant]).toContain(s.dimensions[2].id);
      expect(run(remove(s, [s.dimensions[2].id])).status).toBe("FULLY_DEFINED");
    }
  });
  it("refuses the same dimension twice and a value that is not positive", () => {
    const s = sized();
    expect(dimensionFor(s, ["l1"], [500, -200])).toMatchObject({ ok: false });
    for (const bad of [0, -5, Number.NaN]) expect(withValue(s, s.dimensions[0], bad)).toMatchObject({ ok: false });
  });
  it("places a circle hole and takes its area off", () => {
    let s = ok(addCircle(sized(), [300, 300], [350, 300]));
    const centre = s.points.at(-1)!.id;
    s = add(s, [ORIGIN, centre], [150, 800], 300); // above both: horizontal
    s = add(s, [ORIGIN, centre], [-300, 150], 200); // beside both: vertical
    s = add(s, [s.entities.at(-1)!.id], [500, 500], 150);
    expect(s.dimensions.map((d) => d.type).slice(2)).toEqual(["horizontal", "vertical", "diameter"]);
    expect(run(s).status).toBe("FULLY_DEFINED");
    expect(size(s)[2]).toBeCloseTo((1200 * 600 - Math.PI * 75 ** 2) / 1e6, 8);
    expect(position(s, centre)[0]).toBeCloseTo(300, 6);
    expect(position(s, centre)[1]).toBeCloseTo(200, 6);
  });
  it("reads an angle from the corner and drives it the same way round", () => {
    for (const [b, c] of [[[1000, 0], [500, 500]], [[1000, 0], [500, -500]]] as [Pt, Pt][]) {
      // second line is drawn towards the shared corner, so its own direction is backwards
      let s = ok(addLine(ok(addLine(emptySketch(), [0, 0], b)), c, [0, 0]));
      s = add(s, ["l1", "l2"], [300, c[1] > 0 ? 100 : -100], 30); // the number sits inside the angle
      expect(shownValue(s, s.dimensions[0])).toBe(30);
      const [p, q] = [position(s, "p1"), position(s, "p2")];
      const between = (Math.atan2(p[0] * q[1] - p[1] * q[0], p[0] * q[0] + p[1] * q[1]) * 180) / Math.PI;
      expect(between).toBeCloseTo(c[1] > 0 ? 30 : -30, 6);
    }
  });
  it("takes the gap between two level lines as a vertical dimension", () => {
    const made = dimensionFor(rectangle(), ["l1", "l3"], [1100, 250]);
    expect(made.ok && [made.dimension.type, Math.abs(made.dimension.value as number)]).toEqual(["vertical", 500]);
  });
  it("gives a slanted pair of points the dimension its label position asks for", () => {
    const s = ok(addLine(emptySketch(), [0, 0], [300, 400]));
    const type = (place: Pt) => { const m = dimensionFor(s, ["l1"], place); return m.ok && m.dimension.type; };
    expect([type([150, 600]), type([500, 200]), type([400, 500])]).toEqual(["horizontal", "vertical", "distance"]);
  });
  it("holds a fillet's radius, and keeps the sketch solvable when a trim removes its joint", () => {
    const s = ok(fillet(rectangle(), "p2", 50));
    expect(s.dimensions).toMatchObject([{ type: "radius", value: 50 }]);
    expect(run(s).report.degreesOfFreedom).toBe(2);
    const bottomFillet = ok(fillet(rectangle(), "p1", 50)); // the arc now ends on l1
    const crossed = ok(addLine(bottomFillet, [600, -100], [600, 100]));
    const cut = trim(crossed, "l1", [800, 0]);
    expect(cut.ok && cut.dropped).toBe(1);
    expect(() => run(ok(cut))).not.toThrow();
  });
  it("drops an angle or length that a turn broke, and copies sizes when mirroring", () => {
    let s = ok(addLine(ok(addLine(emptySketch(), [0, 0], [1000, 0])), [0, 0], [500, 500]));
    s = add(s, ["l1", "l2"], [300, 100]);
    expect(ok(rotate(s, ["l2"], [0, 0], 10)).dimensions).toHaveLength(0);
    expect(ok(rotate(s, ["l1", "l2"], [0, 0], 10)).dimensions).toHaveLength(1);
    let c = ok(addCircle(emptySketch(), [100, 100], [150, 100]));
    c = add(c, ["c1"], [300, 300], 100);
    expect(ok(mirror(c, ["c1"], [500, 0], [500, 100])).dimensions.map((d) => d.value)).toEqual([100, 100]);
  });
  it("keeps an arc's radius", () => {
    let s = ok(addArc(emptySketch(), [0, 0], [100, 0], [0, 100], true));
    s = add(s, ["a1"], [120, 120], 250);
    expect(run(s).report).toMatchObject({ solved: true, degreesOfFreedom: 2 });
    expect(Math.hypot(...position(s, "p1"))).toBeCloseTo(250, 6);
  });
  it("accepts Equal with one dimension instead of two", () => {
    let s = rectangle();
    s = ok(addConstraint(s, "equal", ["l1", "l4"]));
    s = add(run(s).sketch, ["l1"], [300, -100], 700);
    expect(run(s).status).toBe("FULLY_DEFINED");
    expect(size(s).slice(0, 2)).toEqual([700, 700]);
  });
});
