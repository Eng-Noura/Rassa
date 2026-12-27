// Free drawing, snapping, box selection and dragging, with the real PlaneGCS solver.
import { beforeAll, describe, expect, it } from "vitest";
import { make_gcs_wrapper } from "@salusoft89/planegcs";
import type { Pt } from "@/features/nesting/segmentation/types";
import { dragSketch } from "./drag";
import { addDrawnCircle, addDrawnLine, addDrawnRectangle, readTyped } from "./draw";
import { addCircle, addRectangle, position, type Edit } from "./edit";
import { emptySketch, type Sketch } from "./model";
import { boxSelect, chainOf } from "./select";
import { snapAt } from "./snap";
import { solveSketch, type Gcs } from "./solve";

let solver: Gcs;
beforeAll(async () => { solver = (await make_gcs_wrapper()) as unknown as Gcs; });
const ok = (e: Edit) => { if (!e.ok) throw new Error(e.error); return e.sketch; };
const rect = () => ok(addRectangle(emptySketch(), [0, 0], [1000, 500]));
const holed = () => ok(addCircle(rect(), [300, 250], [350, 250]));
const close = (p: Pt, q: Pt, digits = 3) => { expect(p[0]).toBeCloseTo(q[0], digits); expect(p[1]).toBeCloseTo(q[1], digits); };

describe("box and chain selection", () => {
  it("takes only what is inside a window, and what is touched by a crossing box", () => {
    expect(boxSelect(holed(), [-10, -10], [1010, 510])).toEqual(["l1", "l2", "l3", "l4", "c1"]);
    expect(boxSelect(holed(), [200, 150], [400, 350])).toEqual(["c1"]);
    expect(boxSelect(holed(), [900, 100], [1100, 200])).toEqual([]); // window: l2 is not wholly inside
    expect(boxSelect(holed(), [1100, 200], [900, 100])).toEqual(["l2"]); // crossing
  });
  it("takes a whole outline from one of its sides", () => {
    expect(chainOf(holed(), "l1").sort()).toEqual(["l1", "l2", "l3", "l4"]);
    expect(chainOf(holed(), "c1")).toEqual(["c1"]);
  });
});

describe("snapping", () => {
  const snap = (p: Pt, more = {}) => snapAt(rect(), p, { reach: 25, ...more });
  it("moves freely in 1 mm steps and catches points and midpoints", () => {
    expect(snap([437.4, 213.8])).toMatchObject({ at: [437, 214], kind: "free", guides: [] });
    expect(snap([990, 512])).toMatchObject({ at: [1000, 500], kind: "point" });
    expect(snap([510, 8])).toMatchObject({ at: [500, 0], kind: "midpoint" });
  });
  it("lines up with a point, and holds level with ortho", () => {
    expect(snap([1008, 731])).toMatchObject({ at: [1000, 731] });
    expect(snap([700, 741], { from: [100, 700], ortho: true })).toMatchObject({ at: [700, 700] });
  });
});

describe("drawing with typed sizes", () => {
  it("reads the sizes in the direction of the cursor", () => {
    expect(readTyped("rectangle", "1200,600", [0, 0], [-1, 5])).toEqual({ to: [-1200, 600], values: [1200, 600] });
    expect(readTyped("line", "100<90", [0, 0], [5, 0])).toEqual({ to: [0, 100], values: [100] });
    expect(readTyped("line", "abc", [0, 0], [5, 0])).toHaveProperty("error");
    expect(readTyped("rectangle", "12", [0, 0], [5, 5])).toHaveProperty("error");
  });
  it("makes a typed rectangle from the origin fully defined at once", () => {
    const s = ok(addDrawnRectangle(solver, emptySketch(), [0, 0], [1200, 600], [1200, 600]));
    expect(s.dimensions).toHaveLength(2);
    expect(solveSketch(solver, s).status).toBe("FULLY_DEFINED");
    const hole = ok(addDrawnCircle(solver, s, [300, 300], [375, 300], 75));
    expect(hole.dimensions.at(-1)).toMatchObject({ type: "diameter", value: 150 });
  });
  it("relates level and upright lines, and never over defines the closing one", () => {
    const corners: Pt[] = [[0, 0], [800, 0], [800, 400], [0, 400], [0, 0]];
    let s: Sketch = emptySketch();
    for (let i = 0; i < 4; i++) s = ok(addDrawnLine(solver, s, corners[i], corners[i + 1], i % 2 ? 400 : 800));
    expect(s.constraints.map((c) => c.type)).toEqual(["horizontal", "vertical", "horizontal"]); // the last side is upright by then
    expect(s.dimensions).toHaveLength(3); // and its typed length would only repeat the height
    expect(solveSketch(solver, s).status).toBe("FULLY_DEFINED");
  });
});

describe("dragging", () => {
  it("stretches a rectangle by a corner and keeps it square", () => {
    const s = dragSketch(solver, rect(), { points: new Map([["p2", [1300, 700] as Pt]]) })!;
    close(position(s, "p2"), [1300, 700]);
    close(position(s, "p1"), [1300, 0]);
    close(position(s, "p3"), [0, 700]);
  });
  it("moves a hole by its centre and resizes it by its edge", () => {
    const centre = holed().points.at(-1)!.id;
    close(position(dragSketch(solver, holed(), { points: new Map([[centre, [600, 100] as Pt]]) })!, centre), [600, 100]);
    const bigger = dragSketch(solver, holed(), { radius: { circle: "c1", value: 90 } })!;
    expect(bigger.entities.at(-1)).toMatchObject({ r: expect.closeTo(90, 3) });
  });
  it("does not move what the dimensions have fixed", () => {
    const fixed = ok(addDrawnRectangle(solver, emptySketch(), [0, 0], [1200, 600], [1200, 600]));
    const s = dragSketch(solver, fixed, { points: new Map([["p2", [2000, 900] as Pt]]) })!;
    close(position(s, "p2"), [1200, 600]);
  });
});
