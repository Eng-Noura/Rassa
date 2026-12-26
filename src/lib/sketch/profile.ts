// Sketch -> the exact region of the part: closed chains of lines and arcs, the largest is the outline and the others are
// holes. Every check (closed, no self-crossing, holes inside) is the shared geometry module's. Pure.
import { GeometryError, TOL, regionProblems } from "@/lib/geometry/exact-geometry";
import { circleLoop, loopArea, normalizeRegion, reverseLoop } from "@/features/nesting/segmentation/geometry";
import type { Edge, Loop, Pt, Region } from "@/features/nesting/segmentation/types";
import { ORIGIN, coincidentRoots, type Sketch } from "./model";

export type ProfileResult = { ok: true; region: Region } | { ok: false; problems: string[]; openPoints?: string[] };

const TAU = Math.PI * 2;

export function sketchProfile(s: Sketch): ProfileResult {
  const root = coincidentRoots(s);
  const coords = new Map<string, Pt>([[ORIGIN, [0, 0]], ...s.points.map((p): [string, Pt] => [p.id, [p.x, p.y]])]);
  const at = (id: string): Pt => coords.get(root(id))!;
  const problems: string[] = [];
  const loops: Loop[] = [];
  const open: { from: string; to: string; edge: Edge }[] = [];

  for (const e of s.entities) {
    if (e.construction) continue;
    if (e.type === "circle") {
      const [x, y] = at(e.c);
      loops.push(circleLoop(x, y, e.r));
      continue;
    }
    const a = at(e.a), b = at(e.b);
    let edge: Edge = { a, b };
    if (e.type === "arc") {
      const c = at(e.c);
      const r = Math.hypot(a[0] - c[0], a[1] - c[1]);
      if (Math.abs(Math.hypot(b[0] - c[0], b[1] - c[1]) - r) > TOL) problems.push(`${e.id}: the arc's ends are not the same distance from its centre`);
      const a0 = Math.atan2(a[1] - c[1], a[0] - c[0]);
      const turn = (((Math.atan2(b[1] - c[1], b[0] - c[0]) - a0) % TAU) + TAU) % TAU;
      edge = { a, b, arc: { c, r, a0, sweep: e.ccw ? turn : turn - TAU } };
    }
    open.push({ from: root(e.a), to: root(e.b), edge });
  }

  const ends = new Map<string, number[]>();
  open.forEach((o, i) => [o.from, o.to].forEach((p) => ends.set(p, [...(ends.get(p) ?? []), i])));
  const openPoints: string[] = [];
  for (const [p, used] of ends) {
    if (used.length !== 2) openPoints.push(p);
    if (used.length === 1) problems.push(`the profile is open at point ${p}`);
    else if (used.length > 2) problems.push(`more than two edges meet at point ${p}`);
  }
  // a tangent that turned back on itself is a cusp, not a smooth corner
  for (const c of s.constraints) {
    if (c.type !== "tangent") continue;
    const pair = [c.line, c.arc].map((ref) => s.entities.findIndex((e) => e.id === ref));
    const line = s.entities[pair[0]], arc = s.entities[pair[1]];
    if (line?.type !== "line" || arc?.type !== "arc" || line.construction || arc.construction) continue;
    const joint = [root(arc.a), root(arc.b)].find((p) => p === root(line.a) || p === root(line.b));
    if (joint === undefined) continue;
    const away = (from: string, to: Pt): Pt => {
      const p = at(from), len = Math.hypot(to[0] - p[0], to[1] - p[1]);
      return [(to[0] - p[0]) / len, (to[1] - p[1]) / len];
    };
    const u = away(joint, at(root(line.a) === joint ? line.b : line.a));
    const centre = at(arc.c), p = at(joint);
    // direction of travel along the arc, leaving the joint
    const turn = (root(arc.a) === joint) === arc.ccw ? 1 : -1;
    const v = away(joint, [p[0] - turn * (p[1] - centre[1]), p[1] + turn * (p[0] - centre[0])]);
    if (u[0] * v[0] + u[1] * v[1] > -0.999999) problems.push(`${c.id}: the line and the arc do not run smoothly into each other`);
  }
  if (problems.length) return { ok: false, problems, openPoints };

  const done = new Set<number>();
  for (let start = 0; start < open.length; start++) {
    if (done.has(start)) continue;
    const loop: Loop = [];
    let i = start, from = open[start].from;
    while (!done.has(i)) {
      done.add(i);
      const o = open[i];
      const forward = o.from === from;
      loop.push(forward ? o.edge : reverseLoop([o.edge])[0]);
      from = forward ? o.to : o.from;
      i = ends.get(from)!.find((k) => k !== i) ?? i;
    }
    loops.push(loop);
  }
  if (!loops.length) return { ok: false, problems: ["the sketch has no profile"] };

  loops.sort((p, q) => Math.abs(loopArea(q)) - Math.abs(loopArea(p)));
  const region: Region = { outer: loops[0], holes: loops.slice(1) };
  const invalid = regionProblems(region);
  return invalid.length ? { ok: false, problems: invalid } : { ok: true, region: normalizeRegion(region) };
}

/** For callers that want the region or an error (saving a part). */
export function requireProfile(s: Sketch): Region {
  const result = sketchProfile(s);
  if (!result.ok) throw new GeometryError(result.problems);
  return result.region;
}
