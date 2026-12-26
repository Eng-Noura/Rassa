import { describe, expect, it } from "vitest";
import { derived } from "@/lib/geometry/exact-geometry";
import { ORIGIN, SketchSchema, emptySketch, type Sketch } from "./model";
import { sketchProfile } from "./profile";
import { toSolverPrimitives } from "./solver-input";
import { canAddPart, sketchStatus } from "./status";

const points = (list: [string, number, number][]) => list.map(([id, x, y]) => ({ id, x, y }));
const line = (id: string, a: string, b: string) => ({ id, type: "line" as const, a, b });
const rectangle = (): Sketch => ({
  ...emptySketch(),
  points: points([["b", 1000, 0], ["c", 1000, 500], ["d", 0, 500]]),
  entities: [line("l1", ORIGIN, "b"), line("l2", "b", "c"), line("l3", "c", "d"), line("l4", "d", ORIGIN)],
});
const problems = (s: Sketch) => { const r = sketchProfile(s); return r.ok ? "" : r.problems.join(); };

describe("sketch model", () => {
  it("accepts a rectangle and refuses broken references", () => {
    expect(SketchSchema.safeParse(rectangle()).success).toBe(true);
    const bad = (s: Partial<Sketch>) => SketchSchema.safeParse({ ...rectangle(), ...s }).success;
    expect(bad({ entities: [line("l1", "b", "nope")] })).toBe(false);
    expect(bad({ points: points([["b", 1, 1], ["b", 2, 2]]) })).toBe(false);
    expect(bad({ dimensions: [{ id: "r", type: "radius", entity: "l1", value: 5 }] })).toBe(false);
    expect(bad({ constraints: [{ id: "p", type: "parallel", first: "l1", second: "b" }] })).toBe(false);
  });
});

describe("profile", () => {
  it("gives exact extents and area, with a round hole", () => {
    const s = rectangle();
    s.points.push({ id: "o", x: 200, y: 200 });
    s.entities.push({ id: "h", type: "circle", c: "o", r: 50 });
    const r = sketchProfile(s);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const d = derived(r.region);
    expect([d.extentXMm, d.extentYMm]).toEqual([1000, 500]);
    expect(d.areaM2).toBeCloseTo((1000 * 500 - Math.PI * 2500) / 1e6, 9);
  });
  it("keeps a clockwise-drawn arc as a true arc (rounded corner)", () => {
    const s: Sketch = {
      ...emptySketch(),
      points: points([["b", 950, 0], ["o", 950, 50], ["c", 1000, 50], ["d", 1000, 500], ["e", 0, 500]]),
      // the arc is stored from c to b (clockwise), against the walking direction of the chain
      entities: [line("l1", ORIGIN, "b"), { id: "f", type: "arc", c: "o", a: "c", b: "b", ccw: false }, line("l2", "c", "d"), line("l3", "d", "e"), line("l4", "e", ORIGIN)],
    };
    const r = sketchProfile(s);
    expect(r.ok).toBe(true);
    if (r.ok) expect(derived(r.region).areaM2).toBeCloseTo((500000 - (2500 - (Math.PI * 2500) / 4)) / 1e6, 9);
  });
  it("refuses open, branching, crossing, empty and two separate profiles", () => {
    const open = rectangle();
    open.entities.pop();
    expect(problems(open)).toContain("open");
    const branch = rectangle();
    branch.entities.push(line("x", ORIGIN, "c"));
    expect(problems(branch)).toContain("more than two");
    const bow = rectangle();
    bow.entities = [line("l1", ORIGIN, "c"), line("l2", "c", "b"), line("l3", "b", "d"), line("l4", "d", ORIGIN)];
    expect(problems(bow)).toContain("crosses");
    expect(problems(emptySketch())).toContain("no profile");
    const two = rectangle();
    two.points.push({ id: "far", x: 5000, y: 0 });
    two.entities.push({ id: "h", type: "circle", c: "far", r: 10 });
    expect(problems(two)).toContain("outside");
  });
  it("joins ends tied by a coincident constraint", () => {
    const s = rectangle();
    s.points.push({ id: "b2", x: 1000, y: 0 });
    s.entities[1] = line("l2", "b2", "c");
    expect(problems(s)).toContain("open");
    s.constraints.push({ id: "k", type: "coincident", a: "b", b: "b2" });
    expect(problems(s)).toBe("");
  });
});

describe("solver input and status", () => {
  it("fixes only the origin and keeps the sign of H/V dimensions", () => {
    const s = rectangle();
    s.dimensions.push({ id: "w", type: "horizontal", a: "b", b: ORIGIN, value: -1000 });
    const out = toSolverPrimitives(s);
    expect(out.filter((p) => p.fixed).map((p) => p.id)).toEqual([ORIGIN]);
    expect(out.find((p) => p.id === "w")).toMatchObject({ type: "difference", difference: -1000 });
  });
  it("refuses a tangent without a shared end", () => {
    const s = rectangle();
    s.points.push(...points([["o", 500, 800], ["p", 600, 800], ["q", 400, 800]]));
    s.entities.push({ id: "f", type: "arc", c: "o", a: "p", b: "q", ccw: true });
    s.constraints.push({ id: "t", type: "tangent", line: "l1", arc: "f" });
    expect(() => toSolverPrimitives(s)).toThrow("share an end point");
  });
  it("lets only a fully defined sketch be added", () => {
    const ok = { solved: true, degreesOfFreedom: 0, conflicting: [], redundant: [] };
    expect(sketchStatus(ok, true)).toBe("FULLY_DEFINED");
    expect(sketchStatus({ ...ok, degreesOfFreedom: 2 }, true)).toBe("UNDER_DEFINED");
    expect(sketchStatus({ ...ok, redundant: ["w"] }, true)).toBe("OVER_DEFINED");
    expect(sketchStatus({ ...ok, solved: false, conflicting: ["w"] }, false)).toBe("OVER_DEFINED");
    expect(sketchStatus(ok, false)).toBe("INVALID");
    expect(["UNDER_DEFINED", "OVER_DEFINED", "INVALID"].some((s) => canAddPart(s as "INVALID"))).toBe(false);
  });
});

describe("tangent direction", () => {
  const corner = (cx: number): Sketch => ({
    ...emptySketch(),
    points: points([["b", cx, 0], ["o", cx, 50], ["c", 1000, 50], ["d", 1000, 500], ["e", 0, 500]]),
    entities: [line("l1", ORIGIN, "b"), { id: "f", type: "arc", c: "o", a: "b", b: "c", ccw: true }, line("l2", "c", "d"), line("l3", "d", "e"), line("l4", "e", ORIGIN)],
    constraints: [{ id: "t1", type: "tangent", line: "l1", arc: "f" }, { id: "t2", type: "tangent", line: "l2", arc: "f" }],
  });
  it("accepts a smooth corner and refuses one that turned back", () => {
    expect(problems(corner(950))).toBe("");
    expect(problems(corner(1050))).toContain("smoothly");
  });
  it("asks the solver for the direction that is drawn", () => {
    expect(toSolverPrimitives(corner(950)).find((p) => p.id === "t1")).toMatchObject({ type: "angle_via_point", angle: 0 });
  });
});
