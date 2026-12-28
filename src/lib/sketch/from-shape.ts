// A Part List plate as a Manual Drawing sketch, so that an existing part can be opened and worked on there.
// The sketch comes out Fully Defined: level / upright rules plus the sizes, measured from the bottom-left corner. Pure.
import { regionFromShape, TOL } from "@/lib/geometry/exact-geometry";
import { circleLoop, loopBBox, polygonLoop } from "@/features/nesting/segmentation/geometry";
import type { Loop, Pt, Region } from "@/features/nesting/segmentation/types";
import type { NestShape } from "@/features/takeoff/nest-shape";
import { loopAsCircle } from "@/server/calc/dxf-out";
import { ORIGIN, emptySketch, type Sketch } from "./model";

/** An outline with more sides than this is a curve drawn as short lines: too many sizes to work with by hand. */
export const MAX_DRAWN_EDGES = 100;

export function rectangleRegion(length: number, width: number, hole = 0): Region {
  return {
    outer: polygonLoop([[0, 0], [length, 0], [length, width], [0, width]]),
    holes: hole > 0 && hole < Math.min(length, width) ? [circleLoop(length / 2, width / 2, hole / 2)] : [],
  };
}

/** The diameter (mm) when the typed cut-outs are exactly one round hole, `PI()*(d/2)^2` in metres; else null. */
export function holeFromCutouts(formula: string): number | null {
  const found = /^PI\(\)\*\((\d*\.?\d+)\/2\)\^2$/i.exec(formula.replace(/\s+/g, ""));
  return found ? Number((Number(found[1]) * 1000).toFixed(6)) : null;
}

export const shapeRegion = (shape: NestShape): Region => regionFromShape(shape);

/** A stored outline (polygons, mm), such as a DXF's; a ring of points on one circle becomes a true circle. */
export function polygonRegion(outer: { x: number; y: number }[], holes: { x: number; y: number }[][]): Region {
  const loop = (ring: { x: number; y: number }[]): Loop => {
    const pts = ring.map((p): Pt => [p.x, p.y]);
    const [first, last] = [pts[0], pts[pts.length - 1]];
    if (pts.length > 1 && Math.hypot(first[0] - last[0], first[1] - last[1]) <= TOL) pts.pop();
    const circle = loopAsCircle(pts);
    return circle ? circleLoop(circle.cx, circle.cy, circle.r) : polygonLoop(pts);
  };
  return { outer: loop(outer), holes: holes.map(loop) };
}

/** The circle a loop goes once round, or null. */
function fullCircle(loop: Loop) {
  const first = loop[0].arc;
  if (!first) return null;
  const same = loop.every((e) => e.arc && Math.abs(e.arc.r - first.r) <= TOL && Math.hypot(e.arc.c[0] - first.c[0], e.arc.c[1] - first.c[1]) <= TOL);
  const turn = same ? loop.reduce((sum, e) => sum + e.arc!.sweep, 0) : 0;
  return Math.abs(Math.abs(turn) - 2 * Math.PI) <= 1e-6 ? first : null;
}

type Axis = 0 | 1;

export function sketchFromRegion(region: Region): { ok: true; sketch: Sketch } | { ok: false; error: string } {
  const loops = [region.outer, ...region.holes];
  if (loops.reduce((n, l) => n + (fullCircle(l) ? 1 : l.length), 0) > MAX_DRAWN_EDGES)
    return { ok: false, error: "This part's outline is a long curve, so it cannot be opened in Manual Drawing." };

  const [x0, y0] = loopBBox(region.outer);
  const sketch = emptySketch();
  const at = new Map<string, Pt>([[ORIGIN, [0, 0]]]);
  const round = (v: number) => Math.round(v * 1e6) / 1e6 || 0;
  const point = (p: Pt): string => {
    const xy: Pt = [round(p[0] - x0), round(p[1] - y0)];
    for (const [id, q] of at) if (Math.hypot(q[0] - xy[0], q[1] - xy[1]) <= 1e-4) return id;
    const id = `p${at.size}`;
    at.set(id, xy);
    sketch.points.push({ id, x: xy[0], y: xy[1] });
    return id;
  };

  // points that share an x (axis 0) or a y (axis 1) through an upright / level line
  const groups = [new Map<string, string>(), new Map<string, string>()];
  const root = (axis: Axis, id: string): string => {
    const up = groups[axis].get(id);
    return up === undefined ? id : root(axis, up);
  };
  const join = (axis: Axis, a: string, b: string) => {
    const [ra, rb] = [root(axis, a), root(axis, b)];
    if (ra !== rb) groups[axis].set(ra === ORIGIN ? rb : ra, ra === ORIGIN ? ra : rb);
  };
  let rules = 0;
  const level = (axis: Axis, a: string, b: string) => {
    sketch.constraints.push({ id: `k${++rules}`, type: axis === 0 ? "vertical" : "horizontal", a, b });
    join(axis, a, b);
  };

  let sizes = 0;
  /** coordinates that an arc already fixes: the other end of an arc needs one of its two only */
  const byArc = [new Set<string>(), new Set<string>()];
  for (const loop of loops) {
    const circle = fullCircle(loop);
    if (circle) {
      const id = `c${sketch.entities.length + 1}`;
      sketch.entities.push({ id, type: "circle", c: point(circle.c), r: circle.r });
      sketch.dimensions.push({ id: `d${++sizes}`, type: "diameter", entity: id, value: round(2 * circle.r) });
      continue;
    }
    for (const e of loop) {
      const a = point(e.a), b = point(e.b), id = `e${sketch.entities.length + 1}`;
      if (e.arc) {
        sketch.entities.push({ id, type: "arc", c: point(e.arc.c), a, b, ccw: e.arc.sweep > 0 });
        const angle = e.arc.a0 + e.arc.sweep;
        byArc[Math.abs(Math.sin(angle)) >= Math.abs(Math.cos(angle)) ? 1 : 0].add(b);
        continue;
      }
      sketch.entities.push({ id, type: "line", a, b });
      if (Math.abs(e.a[1] - e.b[1]) <= 1e-6) level(1, a, b);
      else if (Math.abs(e.a[0] - e.b[0]) <= 1e-6) level(0, a, b);
    }
  }

  // one size per group, from the corner at (0, 0)
  for (const axis of [0, 1] as const) {
    const done = new Set([root(axis, ORIGIN)]);
    for (const [id, xy] of at) {
      const group = root(axis, id);
      if (done.has(group) || byArc[axis].has(id)) continue;
      done.add(group);
      if (Math.abs(xy[axis]) <= 1e-6) level(axis, ORIGIN, id);
      else sketch.dimensions.push({ id: `d${++sizes}`, type: axis === 0 ? "horizontal" : "vertical", a: ORIGIN, b: id, value: xy[axis] });
    }
  }
  return { ok: true, sketch };
}
