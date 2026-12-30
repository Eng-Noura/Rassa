import { snapAt } from "./snap";
import { describe, expect, it } from "vitest";
import { make_gcs_wrapper } from "@salusoft89/planegcs";
import { derived } from "@/lib/geometry/exact-geometry";
import { addArc, addCircle, addConstraint, addLine, addRectangle, chamfer, fillet, mirror, move, remove, rotate, setAsOrigin, trim, type Edit, fence, extend, onRules } from "./edit";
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
  it("sets a point as the origin and keeps the shape", () => {
    const s = done(addRectangle(emptySketch(), [0, 0], [1000, 500]));
    const corner = s.points.find((p) => p.x === 1000 && p.y === 500)!;
    const out = done(setAsOrigin(s, corner.id));
    expect(shape(out).areaM2).toBeCloseTo(0.5, 9);
    expect(out.points.map((p) => [p.x, p.y]).sort()).toEqual([[-1000, -500], [-1000, 0], [0, -500]]);
    expect(out.entities.some((x) => x.type === "line" && (x.a === ORIGIN || x.b === ORIGIN))).toBe(true);
    expect(out.constraints).toHaveLength(4);
    expect(setAsOrigin(out, ORIGIN).ok).toBe(false);
  });
  it("applies the extra constraints", async () => {
    const solver = await gcs();
    const run = (s: Sketch, kind: Parameters<typeof addConstraint>[1], ids: string[]) => solveSketch(solver, done(addConstraint(s, kind, ids))).sketch;
    const lines = done(addLine(done(addLine(emptySketch(), [10, 10], [110, 10])), [200, 30], [300, 50]));
    const [l1, l2] = lines.entities.map((e) => e.id);
    const straight = run(lines, "collinear", [l1, l2]).points;
    const [p, q] = straight;
    for (const r of straight.slice(2)) expect((q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x)).toBeCloseTo(0, 4);
    const circles = done(addCircle(done(addCircle(emptySketch(), [10, 10], [60, 10])), [200, 20], [230, 20]));
    const [c1, c2] = circles.entities.map((e) => e.id);
    const same = run(circles, "concentric", [c1, c2]).points;
    expect(same[0].x).toBeCloseTo(same[1].x, 6);
    const apart = run(circles, "tangent", [c1, c2]);
    const [m, n] = apart.points, [r1, r2] = apart.entities.map((e) => (e.type === "circle" ? e.r : 0));
    const d = Math.hypot(m.x - n.x, m.y - n.y);
    expect(Math.min(Math.abs(d - r1 - r2), Math.abs(d - Math.abs(r1 - r2)))).toBeCloseTo(0, 4);
    const one = done(addLine(done(addLine(emptySketch(), [0, 10], [100, 10])), [30, 40], [70, 60]));
    const mid = run(one, "midpoint", [one.points[2].id, one.entities[0].id]).points;
    expect(mid[2].x).toBeCloseTo((mid[0].x + mid[1].x) / 2, 4);
    expect(mid[2].y).toBeCloseTo((mid[0].y + mid[1].y) / 2, 4);
  });
  it("makes any number of lines equal", async () => {
    let s = emptySketch();
    for (const [y, length] of [[10, 100], [30, 150], [50, 220], [70, 90]]) s = done(addLine(s, [10, y], [10 + length, y]));
    const ids = s.entities.map((e) => e.id);
    const tied = done(addConstraint(s, "equal", ids));
    expect(tied.constraints).toHaveLength(3);
    expect(addConstraint(tied, "equal", ids).ok).toBe(false);
    const out = solveSketch(await gcs(), tied).sketch;
    const lengths = [0, 2, 4, 6].map((i) => Math.hypot(out.points[i + 1].x - out.points[i].x, out.points[i + 1].y - out.points[i].y));
    for (const l of lengths) expect(l).toBeCloseTo(lengths[0], 4);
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

describe("fence trim", () => {
  it("trims every line the pointer is dragged across", () => {
    let s = emptySketch();
    for (const [a, b] of [[[0, 0], [0, 100]], [[100, 0], [100, 100]], [[-20, 50], [120, 50]], [[-20, 20], [120, 20]]] as [[number, number], [number, number]][]) {
      const made = addLine(s, a, b);
      if (made.ok) s = made.sketch;
    }
    // down the right-hand side: cuts off the two overhanging ends
    const cut = fence(s, [110, 90], [110, 0]);
    expect(cut.trimmed).toBe(2);
    expect(cut.sketch.points.some((p) => p.x === 120)).toBe(false);
    expect(cut.sketch.entities).toHaveLength(4);
    expect(fence(s, [300, 0], [400, 100]).trimmed).toBe(0);
  });
});

describe("ends on a shape", () => {
  const draw = (...lines: [[number, number], [number, number]][]) =>
    lines.reduce((s, [a, b]) => { const made = addLine(s, a, b); return made.ok ? made.sketch : s; }, emptySketch());

  it("snaps onto a line, ties the end to it, and trim sees it", () => {
    const base = draw([[0, 100], [300, 100]]);
    const snap = snapAt(base, [123.4, 102], { reach: 5, grid: 10 });
    expect(snap).toMatchObject({ kind: "on", at: [123.4, 100] });
    const s = draw([[0, 100], [300, 100]], [[50, 0], snap.at]);
    expect(onRules(s, [s.entities[1]!.id])).toHaveLength(1);
    const cut = trim(s, s.entities[0]!.id, [250, 100]);
    expect(cut.ok && cut.sketch.entities).toHaveLength(2);
    expect(cut.ok && cut.sketch.points.some((p) => p.x === 300)).toBe(false);
  });
  it("extends a line to the next shape", () => {
    const s = draw([[0, 0], [50, 0]], [[200, -50], [200, 50]]);
    const made = extend(s, s.entities[0]!.id, [48, 0]);
    expect(made.ok && made.sketch.points.map((p) => p.x)).toContain(200);
    expect(made.ok && made.sketch.points.map((p) => p.x)).not.toContain(50);
    expect(extend(s, s.entities[0]!.id, [1, 0]).ok).toBe(false);
  });
});
