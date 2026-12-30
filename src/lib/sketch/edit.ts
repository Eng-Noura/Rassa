// The drawing tools as pure functions: each takes a sketch and returns a new one (or a message why it cannot).
import { TOL, meet } from "@/lib/geometry/exact-geometry";
import type { Edge, Pt } from "@/features/nesting/segmentation/types";
import { measure } from "./solve";
import { ORIGIN, coincidentRoots, type Sketch, type SketchConstraint, type SketchDimension, type SketchEntity } from "./model";

export type Edit = { ok: true; sketch: Sketch; dropped?: number } | { ok: false; error: string };
export type ConstraintKind = "horizontal" | "vertical" | "coincident" | "parallel" | "perpendicular" | "equal"
  | "tangent" | "concentric" | "collinear" | "midpoint" | "pointon" | "symmetric" | "fix";

const TAU = Math.PI * 2;
/** Two drawn points closer than this are meant to be one (mm). */
const SAME = 1e-6;
const fail = (error: string): Edit => ({ ok: false, error });
const mod = (a: number) => ((a % TAU) + TAU) % TAU;

export function newId(s: Sketch, prefix: string): string {
  const used = new Set([...s.points, ...s.entities, ...s.constraints, ...s.dimensions].map((i) => i.id));
  let n = 1;
  while (used.has(prefix + n)) n++;
  return prefix + n;
}

export function position(s: Sketch, pointId: string): Pt {
  if (pointId === ORIGIN) return [0, 0];
  const p = s.points.find((q) => q.id === pointId)!;
  return [p.x, p.y];
}

/** The point already there, or a new one. */
export function pointAt(s: Sketch, at: Pt): { sketch: Sketch; id: string } {
  if (Math.hypot(at[0], at[1]) <= SAME) return { sketch: s, id: ORIGIN };
  const hit = s.points.find((p) => Math.hypot(p.x - at[0], p.y - at[1]) <= SAME);
  if (hit) return { sketch: s, id: hit.id };
  const id = newId(s, "p");
  return { sketch: { ...s, points: [...s.points, { id, x: at[0], y: at[1] }] }, id };
}

export const pointsOf = (e: SketchEntity): string[] => (e.type === "line" ? [e.a, e.b] : e.type === "circle" ? [e.c] : [e.c, e.a, e.b]);
const REFS = ["a", "b", "p", "on", "line", "arc", "first", "second", "entity"];
const refs = (c: SketchConstraint | SketchDimension): string[] => Object.entries(c).filter(([k]) => REFS.includes(k)).map(([, v]) => v as string);
/** The same rule pointing at other things. */
const mapRefs = <T extends SketchConstraint | SketchDimension>(c: T, map: (ref: string) => string): T =>
  Object.fromEntries(Object.entries(c).map(([k, v]) => [k, REFS.includes(k) ? map(v as string) : v])) as T;

/** Removes points nothing uses and rules that point at things that are gone. */
export function prune(s: Sketch): Sketch {
  const used = new Set(s.entities.flatMap(pointsOf));
  // the sharp corner of a fillet or chamfer: on a line that is still there, with a size measured to it
  const lines = new Set(s.entities.map((e) => e.id));
  for (const c of s.constraints) if (c.type === "pointon" && lines.has(c.on) && s.dimensions.some((d) => refs(d).includes(c.p))) used.add(c.p);
  const points = s.points.filter((p) => used.has(p.id));
  const alive = new Set([ORIGIN, ...points.map((p) => p.id), ...s.entities.map((e) => e.id)]);
  const keep = <T extends SketchConstraint | SketchDimension>(list: T[]) => list.filter((c) => refs(c).every((r) => alive.has(r)));
  return { ...s, points, constraints: keep(s.constraints), dimensions: keep(s.dimensions) };
}

export function addLine(s: Sketch, from: Pt, to: Pt): Edit {
  if (Math.hypot(to[0] - from[0], to[1] - from[1]) <= TOL) return fail("The line has no length.");
  const a = pointAt(s, from), b = pointAt(a.sketch, to);
  return { ok: true, sketch: { ...b.sketch, entities: [...b.sketch.entities, { id: newId(b.sketch, "l"), type: "line", a: a.id, b: b.id }] } };
}

export function addRectangle(s: Sketch, p: Pt, q: Pt): Edit {
  if (Math.abs(p[0] - q[0]) <= TOL || Math.abs(p[1] - q[1]) <= TOL) return fail("The rectangle has no area.");
  const corners: Pt[] = [p, [q[0], p[1]], q, [p[0], q[1]]];
  let out = s;
  const ids = corners.map((c) => { const r = pointAt(out, c); out = r.sketch; return r.id; });
  ids.forEach((a, i) => {
    const b = ids[(i + 1) % 4];
    out = { ...out, entities: [...out.entities, { id: newId(out, "l"), type: "line", a, b }] };
    out = { ...out, constraints: [...out.constraints, { id: newId(out, "k"), type: i % 2 ? "vertical" : "horizontal", a, b }] };
  });
  return { ok: true, sketch: out };
}

export function addCircle(s: Sketch, centre: Pt, through: Pt): Edit {
  const r = Math.hypot(through[0] - centre[0], through[1] - centre[1]);
  if (r <= TOL) return fail("The circle has no radius.");
  const c = pointAt(s, centre);
  return { ok: true, sketch: { ...c.sketch, entities: [...c.sketch.entities, { id: newId(c.sketch, "c"), type: "circle", c: c.id, r }] } };
}

/** Centre, start, then a direction for the end; counter-clockwise when `ccw`. */
export function addArc(s: Sketch, centre: Pt, start: Pt, towards: Pt, ccw: boolean): Edit {
  const r = Math.hypot(start[0] - centre[0], start[1] - centre[1]);
  const angle = Math.atan2(towards[1] - centre[1], towards[0] - centre[0]);
  const end: Pt = [centre[0] + r * Math.cos(angle), centre[1] + r * Math.sin(angle)];
  if (r <= TOL || Math.hypot(end[0] - start[0], end[1] - start[1]) <= TOL) return fail("The arc has no length.");
  const c = pointAt(s, centre), a = pointAt(c.sketch, start), b = pointAt(a.sketch, end);
  return { ok: true, sketch: { ...b.sketch, entities: [...b.sketch.entities, { id: newId(b.sketch, "a"), type: "arc", c: c.id, a: a.id, b: b.id, ccw }] } };
}

export const remove = (s: Sketch, ids: readonly string[]): Sketch =>
  prune({ ...s, entities: s.entities.filter((e) => !ids.includes(e.id) && !pointsOf(e).some((p) => ids.includes(p))), constraints: s.constraints.filter((c) => !ids.includes(c.id)), dimensions: s.dimensions.filter((d) => !ids.includes(d.id)) });

/** The centre of the circle through three points, or null when they are on one line. */
export function circumcentre(a: Pt, b: Pt, c: Pt): Pt | null {
  const bx = b[0] - a[0], by = b[1] - a[1], cx = c[0] - a[0], cy = c[1] - a[1];
  const d = 2 * (bx * cy - by * cx);
  if (Math.abs(d) <= 1e-9 * Math.max(1, Math.hypot(bx, by) * Math.hypot(cx, cy))) return null;
  const b2 = bx * bx + by * by, c2 = cx * cx + cy * cy;
  return [a[0] + (cy * b2 - by * c2) / d, a[1] + (bx * c2 - cx * b2) / d];
}

export function addCircle3(s: Sketch, a: Pt, b: Pt, c: Pt): Edit {
  const centre = circumcentre(a, b, c);
  return centre ? addCircle(s, centre, a) : fail("The three points are on one line.");
}

/** Start, a point on the arc, end. */
export function addArc3(s: Sketch, start: Pt, through: Pt, end: Pt): Edit {
  const centre = circumcentre(start, through, end);
  if (!centre) return fail("The three points are on one line.");
  const ccw = (through[0] - start[0]) * (end[1] - start[1]) - (through[1] - start[1]) * (end[0] - start[0]) > 0;
  return addArc(s, centre, start, end, ccw);
}

/** The corners of a rectangle on the base p→q that reaches as far as r, at any slope. */
export function corners3(p: Pt, q: Pt, r: Pt): Pt[] {
  const len = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1;
  const n: Pt = [-(q[1] - p[1]) / len, (q[0] - p[0]) / len];
  const h = (r[0] - p[0]) * n[0] + (r[1] - p[1]) * n[1];
  return [p, q, [q[0] + n[0] * h, q[1] + n[1] * h], [p[0] + n[0] * h, p[1] + n[1] * h]];
}

/** Turns shapes into construction (dashed) geometry, or back into outline. */
export const setConstruction = (s: Sketch, ids: readonly string[], on: boolean): Sketch => ({
  ...s,
  entities: s.entities.map((x): SketchEntity => {
    if (!ids.includes(x.id)) return x;
    const { construction: _old, ...rest } = x;
    void _old;
    return on ? { ...rest, construction: true } : rest;
  }),
});

// ------------------------------------------------------------------------------------------------ constraints
export function constraintFor(s: Sketch, kind: ConstraintKind, selection: readonly string[]): SketchConstraint | null {
  const entities = selection.flatMap((id) => s.entities.find((e) => e.id === id) ?? []);
  const points = selection.filter((id) => id === ORIGIN || s.points.some((p) => p.id === id));
  if (entities.length + points.length !== selection.length) return null;
  const id = newId(s, "k");
  const lines = entities.filter((e) => e.type === "line");
  const twoPoints = points.length === 2 && !entities.length;
  const curves = entities.filter((e) => e.type !== "line");
  if (kind === "fix") return points.length === 1 && !entities.length && points[0] !== ORIGIN ? { id, type: kind, p: points[0] } : null;
  if (kind === "midpoint" || kind === "pointon") {
    if (points.length !== 1 || entities.length !== 1 || (kind === "midpoint" && !lines.length) || pointsOf(entities[0]).includes(points[0])) return null;
    return { id, type: kind, p: points[0], on: entities[0].id };
  }
  if (kind === "symmetric") return points.length === 2 && entities.length === 1 && lines.length === 1 ? { id, type: kind, a: points[0], b: points[1], line: lines[0].id } : null;
  if (kind === "horizontal" || kind === "vertical") {
    if (twoPoints) return { id, type: kind, a: points[0], b: points[1] };
    return lines.length === 1 && selection.length === 1 ? { id, type: kind, a: lines[0].a, b: lines[0].b } : null;
  }
  if (kind === "coincident") return twoPoints ? { id, type: kind, a: points[0], b: points[1] } : null;
  if (entities.length !== 2 || points.length) return null;
  const [first, second] = entities;
  if (kind === "concentric") return curves.length === 2 ? { id, type: kind, first: first.id, second: second.id } : null;
  if (kind === "tangent") {
    if (!curves.length) return null;
    const [a, b] = first.type === "line" || second.type !== "line" ? [first, second] : [second, first];
    const root = coincidentRoots(s);
    if (a.type === "line" && b.type === "arc" && [b.a, b.b].some((p) => [a.a, a.b].some((q) => root(p) === root(q)))) return { id, type: "tangent", line: a.id, arc: b.id };
    return { id, type: "touch", first: a.id, second: b.id };
  }
  const ok = kind === "equal" ? (first.type === "line") === (second.type === "line") : lines.length === 2;
  return ok ? { id, type: kind, first: first.id, second: second.id } : null;
}

/** Equal on any number of lines, or of circles and arcs: each one not yet tied to the first gets a rule with it. */
function addEqual(s: Sketch, selection: readonly string[]): Edit {
  const chosen = selection.flatMap((id) => s.entities.find((e) => e.id === id) ?? []);
  if (chosen.length !== selection.length || chosen.some((e) => (e.type === "line") !== (chosen[0].type === "line"))) return fail("Select only lines, or only circles and arcs.");
  const group = new Map<string, string>();
  const find = (x: string): string => (group.has(x) ? find(group.get(x)!) : x);
  const join = (a: string, b: string) => { const x = find(a), y = find(b); if (x === y) return false; group.set(y, x); return true; };
  for (const c of s.constraints) if (c.type === "equal") join(c.first, c.second);
  let out = s;
  for (const e of chosen.slice(1)) {
    if (join(chosen[0].id, e.id)) out = { ...out, constraints: [...out.constraints, { id: newId(out, "k"), type: "equal", first: chosen[0].id, second: e.id }] };
  }
  return out === s ? fail("This constraint is already there.") : { ok: true, sketch: out };
}

/** Is the button for this constraint open for what is selected? */
export const canConstrain = (s: Sketch, kind: ConstraintKind, selection: readonly string[]): boolean =>
  kind === "equal" && selection.length > 2 ? addEqual(s, selection).ok : !!constraintFor(s, kind, selection);

export function addConstraint(s: Sketch, kind: ConstraintKind, selection: readonly string[]): Edit {
  if (kind === "equal" && selection.length > 2) return addEqual(s, selection);
  const c = constraintFor(s, kind, selection);
  if (!c) return fail("The selection does not fit this constraint.");
  const same = s.constraints.some((o) => o.type === c.type && refs(o).slice().sort().join() === refs(c).slice().sort().join());
  return same ? fail("This constraint is already there.") : { ok: true, sketch: { ...s, constraints: [...s.constraints, c] } };
}

/** Does the drawing as it stands obey the rule? Used to drop what a transform has broken. */
function holds(s: Sketch, c: SketchConstraint | SketchDimension): boolean {
  const dir = (id: string): Pt => {
    const e = s.entities.find((x) => x.id === id) as Extract<SketchEntity, { type: "line" }>;
    const a = position(s, e.a), b = position(s, e.b);
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    return [(b[0] - a[0]) / len, (b[1] - a[1]) / len];
  };
  const near = (v: number) => Math.abs(v) < 1e-6;
  if ("value" in c) return near(measure(s, c) - c.value);
  switch (c.type) {
    case "horizontal": return near(position(s, c.a)[1] - position(s, c.b)[1]);
    case "vertical": return near(position(s, c.a)[0] - position(s, c.b)[0]);
    case "parallel": { const u = dir(c.first), v = dir(c.second); return near(u[0] * v[1] - u[1] * v[0]); }
    case "perpendicular": { const u = dir(c.first), v = dir(c.second); return near(u[0] * v[0] + u[1] * v[1]); }
    default: return true;
  }
}

// ------------------------------------------------------------------------------------------------ fillet, chamfer
function corner(s: Sketch, pointId: string, setback: (halfAngle: number) => number) {
  const root = coincidentRoots(s);
  const meeting = s.entities.filter((e) => e.type !== "circle" && (root(e.a) === root(pointId) || root(e.b) === root(pointId)));
  // construction lines through a corner of the outline do not stop it being rounded
  const outline = meeting.filter((e) => !e.construction);
  const at = outline.length === 2 ? outline : meeting;
  if (at.length !== 2 || at.some((e) => e.type !== "line")) return { error: "Select a corner where exactly two lines meet." };
  const lines = at as Extract<SketchEntity, { type: "line" }>[];
  const p = position(s, pointId);
  const sides = lines.map((l) => {
    const atA = root(l.a) === root(pointId);
    const far = atA ? l.b : l.a, q = position(s, far);
    const len = Math.hypot(q[0] - p[0], q[1] - p[1]);
    return { line: l, atA, near: atA ? l.a : l.b, far, len, u: [(q[0] - p[0]) / len, (q[1] - p[1]) / len] as Pt };
  });
  const [u, v] = [sides[0].u, sides[1].u];
  const half = Math.acos(Math.max(-1, Math.min(1, u[0] * v[0] + u[1] * v[1]))) / 2;
  if (half < 1e-3 || half > Math.PI / 2 - 1e-3) return { error: "The two lines run in one direction: there is no corner." };
  const t = setback(half);
  if (t >= Math.min(sides[0].len, sides[1].len) - TOL) return { error: "Too large for these two lines." };
  return { p, sides, half, t };
}

/** Pulls both lines back from the corner and moves their rules onto the new ends. */
function cutCorner(s: Sketch, found: Exclude<ReturnType<typeof corner>, { error: string }>, keepSharp = false) {
  let out = s;
  const ends = found.sides.map((side) => {
    const r = pointAt(out, [found.p[0] + side.u[0] * found.t, found.p[1] + side.u[1] * found.t]);
    out = r.sketch;
    out = { ...out, entities: out.entities.map((e) => (e.id === side.line.id ? { ...side.line, ...(side.atA ? { a: r.id } : { b: r.id }) } : e)) };
    return r.id;
  });
  // a corner that sizes are measured to stays as a point where the two lines would still meet, so no size is lost
  const corners = new Set(found.sides.map((x) => x.near));
  const sharp = [...corners].filter((p) => keepSharp || s.dimensions.some((d) => ("a" in d && (d.a === p || d.b === p)) || ("p" in d && d.p === p)));
  const gone = (p: string) => corners.has(p) && !sharp.includes(p);
  const moved = <T extends SketchConstraint | SketchDimension>(list: T[]) =>
    list.flatMap((c): T[] => {
      if (!("a" in c)) return c.type === "equal" && found.sides.some((x) => x.line.id === c.first || x.line.id === c.second) ? [] : [c];
      const i = found.sides.findIndex((x) => (c.a === x.near && c.b === x.far) || (c.b === x.near && c.a === x.far));
      if (i >= 0 && !("value" in c)) return [{ ...c, a: c.a === found.sides[i].near ? ends[i] : c.a, b: c.b === found.sides[i].near ? ends[i] : c.b }];
      return gone(c.a) || gone(c.b) ? [] : [c];
    });
  const before = out.constraints.length + out.dimensions.length;
  out = { ...out, constraints: moved(out.constraints), dimensions: moved(out.dimensions) };
  const lost = before - out.constraints.length - out.dimensions.length;
  for (const p of sharp) for (const side of found.sides) out = { ...out, constraints: [...out.constraints, { id: newId(out, "k"), type: "pointon", p, on: side.line.id }] };
  return { sketch: out, ends, sharp, dropped: lost };
}

export function fillet(s: Sketch, pointId: string, radius: number): Edit {
  if (!(radius > TOL)) return fail("Enter a radius larger than 0.");
  const found = corner(s, pointId, (half) => radius / Math.tan(half));
  if ("error" in found) return fail(found.error!);
  const [u, v] = [found.sides[0].u, found.sides[1].u];
  const bis: Pt = [u[0] + v[0], u[1] + v[1]];
  const k = radius / Math.sin(found.half) / Math.hypot(bis[0], bis[1]);
  const cut = cutCorner(s, found);
  const centre = pointAt(cut.sketch, [found.p[0] + bis[0] * k, found.p[1] + bis[1] * k]);
  let out = centre.sketch;
  const arc = newId(out, "a");
  // arriving along line 1 (direction −u) and leaving along line 2 (direction v) turns this way
  out = { ...out, entities: [...out.entities, { id: arc, type: "arc", c: centre.id, a: cut.ends[0], b: cut.ends[1], ccw: -u[0] * v[1] + u[1] * v[0] > 0, ...(found.sides.every((x) => x.line.construction) ? { construction: true } : {}) }] };
  for (const side of found.sides) out = { ...out, constraints: [...out.constraints, { id: newId(out, "k"), type: "tangent", line: side.line.id, arc }] };
  out = { ...out, dimensions: [...out.dimensions, { id: newId(out, "d"), type: "radius", entity: arc, value: radius }] };
  return { ok: true, sketch: prune(out), dropped: cut.dropped };
}

export function chamfer(s: Sketch, pointId: string, distance: number): Edit {
  if (!(distance > TOL)) return fail("Enter a distance larger than 0.");
  const found = corner(s, pointId, () => distance);
  if ("error" in found) return fail(found.error!);
  // on a dimensioned drawing the two chamfer lengths become sizes too, measured from the sharp corner
  const cut = cutCorner(s, found, s.dimensions.length > 0);
  const line: SketchEntity = { id: newId(cut.sketch, "l"), type: "line", a: cut.ends[0], b: cut.ends[1], ...(found.sides.every((x) => x.line.construction) ? { construction: true } : {}) };
  let out: Sketch = { ...cut.sketch, entities: [...cut.sketch.entities, line] };
  if (cut.sharp.length) found.sides.forEach((side, i) => { out = { ...out, dimensions: [...out.dimensions, { id: newId(out, "d"), type: "distance", a: side.near, b: cut.ends[i], value: distance }] }; });
  return { ok: true, sketch: prune(out), dropped: cut.dropped };
}

// ------------------------------------------------------------------------------------------------ trim
export function edgeOf(s: Sketch, e: SketchEntity): Edge {
  if (e.type === "line") return { a: position(s, e.a), b: position(s, e.b) };
  const c = position(s, e.c);
  if (e.type === "circle") {
    const a: Pt = [c[0] + e.r, c[1]];
    return { a, b: a, arc: { c, r: e.r, a0: 0, sweep: TAU } };
  }
  const a = position(s, e.a), b = position(s, e.b);
  const a0 = Math.atan2(a[1] - c[1], a[0] - c[0]);
  const turn = mod(Math.atan2(b[1] - c[1], b[0] - c[0]) - a0);
  return { a, b, arc: { c, r: Math.hypot(a[0] - c[0], a[1] - c[1]), a0, sweep: e.ccw ? turn : turn - TAU } };
}

/** 0 at the start of the edge, 1 at its end. */
function along(edge: Edge, p: Pt): number {
  if (!edge.arc) {
    const u = [edge.b[0] - edge.a[0], edge.b[1] - edge.a[1]];
    return ((p[0] - edge.a[0]) * u[0] + (p[1] - edge.a[1]) * u[1]) / (u[0] * u[0] + u[1] * u[1]);
  }
  const { c, a0, sweep } = edge.arc;
  const d = mod((Math.atan2(p[1] - c[1], p[0] - c[0]) - a0) * Math.sign(sweep));
  return d / Math.abs(sweep);
}

/** Removes the piece under the click, between the nearest crossings with other shapes. */
export function trim(s: Sketch, entityId: string, click: Pt): Edit {
  const e = s.entities.find((x) => x.id === entityId);
  if (!e) return fail("Click on a line, arc or circle.");
  const edge = edgeOf(s, e);
  const crossings: { t: number; p: Pt }[] = [];
  for (const other of s.entities) {
    if (other.id === e.id) continue;
    const hit = meet(edge, edgeOf(s, other));
    if (hit === "overlap") continue;
    for (const p of hit) crossings.push({ t: along(edge, p), p });
  }
  const closed = e.type === "circle";
  const inner = crossings.filter((x) => closed || (x.t > 1e-9 && x.t < 1 - 1e-9)).sort((a, b) => a.t - b.t).filter((x, i, all) => i === 0 || x.t - all[i - 1].t > 1e-9);
  if (!inner.length || (closed && inner.length < 2)) return { ok: true, sketch: remove(s, [e.id]) };

  const t = Math.max(0, Math.min(1, along(edge, click)));
  const after = inner.findIndex((x) => x.t > t);
  let pieces: [Pt, Pt][];
  if (closed) {
    const hi = after < 0 ? 0 : after;
    const lo = (hi + inner.length - 1) % inner.length;
    pieces = [[inner[hi].p, inner[lo].p]];
  } else {
    const hi = after < 0 ? inner.length : after;
    pieces = [];
    if (hi > 0) pieces.push([edge.a, inner[hi - 1].p]);
    if (hi < inner.length) pieces.push([inner[hi].p, edge.b]);
  }

  let out: Sketch = { ...s, entities: s.entities.filter((x) => x.id !== e.id) };
  // its own H/V rules follow the pieces; rules about its length or the removed ends go
  const own = e.type === "line" ? s.constraints.filter((c) => (c.type === "horizontal" || c.type === "vertical") && [c.a, c.b].includes(e.a) && [c.a, c.b].includes(e.b)) : [];
  out = { ...out, constraints: out.constraints.filter((c) => !own.includes(c) && !(c.type === "equal" && [c.first, c.second].includes(e.id))) };
  pieces.forEach(([p, q], i) => {
    const a = pointAt(out, p), b = pointAt(a.sketch, q);
    out = b.sketch;
    const id = i === 0 ? e.id : newId({ ...out, entities: s.entities }, e.type === "line" ? "l" : "a");
    const piece: SketchEntity = e.type === "line" ? { id, type: "line", a: a.id, b: b.id } : { id, type: "arc", c: e.c, a: a.id, b: b.id, ccw: e.type === "arc" ? e.ccw : true };
    out = { ...out, entities: [...out.entities, e.construction ? { ...piece, construction: true } : piece] };
    for (const c of own) out = { ...out, constraints: [...out.constraints, { id: newId(out, "k"), type: c.type as "horizontal" | "vertical", a: a.id, b: b.id }] };
  });
  const root = coincidentRoots(out);
  const joined = (c: SketchConstraint) => {
    if (c.type !== "tangent") return true;
    const line = out.entities.find((x) => x.id === c.line), arc = out.entities.find((x) => x.id === c.arc);
    return line?.type === "line" && arc?.type === "arc" && [arc.a, arc.b].some((p) => root(p) === root(line.a) || root(p) === root(line.b));
  };
  out = prune({ ...out, constraints: out.constraints.filter(joined) });
  // H/V rules that moved onto the pieces are not losses
  const lost = (before: { id: string }[], after: { id: string }[]) => before.filter((c) => !own.includes(c as SketchConstraint) && !after.some((x) => x.id === c.id)).length;
  return { ok: true, sketch: out, dropped: lost(s.constraints, out.constraints) + lost(s.dimensions, out.dimensions) };
}

// ------------------------------------------------------------------------------------------------ move, rotate, mirror
function transform(s: Sketch, ids: readonly string[], map: (p: Pt) => Pt, copy: boolean, flips: boolean): Edit {
  const chosen = s.entities.filter((e) => ids.includes(e.id));
  if (!chosen.length) return fail("Select the lines, arcs or circles first.");
  let out = s;
  const renamed = new Map<string, string>();
  for (const old of new Set(chosen.flatMap(pointsOf))) {
    const from = position(s, old), to = map(from);
    const stays = Math.hypot(to[0] - from[0], to[1] - from[1]) <= SAME;
    if (stays) renamed.set(old, old);
    else if (copy || old === ORIGIN) {
      const r = pointAt(out, to);
      out = r.sketch;
      renamed.set(old, r.id);
    } else {
      renamed.set(old, old);
      out = { ...out, points: out.points.map((p) => (p.id === old ? { ...p, x: to[0], y: to[1] } : p)) };
    }
  }
  const at = (p: string) => renamed.get(p) ?? p;
  const entityNames = new Map<string, string>();
  const changed = chosen.map((e): SketchEntity => {
    const id = copy ? newId({ ...out, entities: [...out.entities, ...[...entityNames.values()].map((i) => ({ ...e, id: i }))] }, e.type[0]) : e.id;
    entityNames.set(e.id, id);
    if (e.type === "line") return { ...e, id, a: at(e.a), b: at(e.b) };
    if (e.type === "circle") return { ...e, id, c: at(e.c) };
    return { ...e, id, c: at(e.c), a: at(e.a), b: at(e.b), ccw: flips ? !e.ccw : e.ccw };
  });
  out = { ...out, entities: copy ? [...out.entities, ...changed] : out.entities.map((e) => changed.find((c) => c.id === e.id) ?? e) };

  const mine = new Set([...chosen.map((e) => e.id), ...chosen.flatMap(pointsOf)]);
  const inside = (c: SketchConstraint | SketchDimension) => refs(c).every((r) => mine.has(r));
  if (copy) {
    for (const c of s.constraints.filter(inside)) {
      const id = newId(out, "k");
      const twin: SketchConstraint = mapRefs<SketchConstraint>({ ...c, id }, (r) => entityNames.get(r) ?? at(r));
      if (holds(out, twin)) out = { ...out, constraints: [...out.constraints, twin] };
    }
    for (const d of s.dimensions) {
      if ((d.type !== "radius" && d.type !== "diameter") || !entityNames.has(d.entity)) continue;
      out = { ...out, dimensions: [...out.dimensions, { ...d, id: newId(out, "d"), entity: entityNames.get(d.entity)!, at: undefined }] };
    }
    return { ok: true, sketch: out };
  }
  const follow = <T extends SketchConstraint | SketchDimension>(c: T): T => ("a" in c && inside(c) ? { ...c, a: at(c.a), b: at(c.b) } : c);
  const before = out.constraints.length + out.dimensions.length;
  const turned = out.constraints.map((c) => follow<SketchConstraint>(c)).map((c): SketchConstraint => (!holds(out, c) && (c.type === "horizontal" || c.type === "vertical") && inside(c) ? { ...c, type: c.type === "horizontal" ? ("vertical" as const) : ("horizontal" as const) } : c));
  // a quarter turn makes a width a height: the dimension keeps its number and changes its kind
  const swapped = out.dimensions.map(follow).map((d): SketchDimension => {
    if ((d.type !== "horizontal" && d.type !== "vertical") || holds(out, d) || !inside(d)) return d;
    const other = { ...d, type: d.type === "horizontal" ? ("vertical" as const) : ("horizontal" as const), at: undefined };
    const value = measure(out, other);
    return Math.abs(Math.abs(value) - Math.abs(d.value)) < 1e-6 ? { ...other, value } : d;
  });
  out = { ...out, constraints: turned.filter((c) => holds(out, c)), dimensions: swapped.filter((d) => holds(out, d)) };
  return { ok: true, sketch: prune(out), dropped: before - out.constraints.length - out.dimensions.length };
}

export const move = (s: Sketch, ids: readonly string[], from: Pt, to: Pt): Edit =>
  transform(s, ids, (p) => [p[0] + to[0] - from[0], p[1] + to[1] - from[1]], false, false);

export function rotate(s: Sketch, ids: readonly string[], centre: Pt, degrees: number): Edit {
  const k = ((degrees % 360) + 360) % 360;
  // quarter turns are exact
  const [cos, sin] = k === 0 ? [1, 0] : k === 90 ? [0, 1] : k === 180 ? [-1, 0] : k === 270 ? [0, -1] : [Math.cos((k * Math.PI) / 180), Math.sin((k * Math.PI) / 180)];
  return transform(s, ids, ([x, y]) => [centre[0] + (x - centre[0]) * cos - (y - centre[1]) * sin, centre[1] + (x - centre[0]) * sin + (y - centre[1]) * cos], false, false);
}

/**
 * Moves the whole drawing so that `pointId` lands on (0, 0), and ties that point to the origin.
 * What was attached to the old origin moves with the shape. Rules that only measured from the old origin are dropped.
 */
export function setAsOrigin(s: Sketch, pointId: string): Edit {
  const chosen = s.points.find((p) => p.id === pointId);
  if (!chosen) return fail("Select one point that is not already the origin.");
  const dx = chosen.x, dy = chosen.y;
  const moved = Math.hypot(dx, dy) > SAME;
  let points = s.points.filter((p) => p.id !== pointId).map((p) => ({ ...p, x: p.x - dx, y: p.y - dy }));

  // geometry drawn on the old origin needs a real point there, so that it travels with the rest
  let old: string | undefined = ORIGIN;
  if (moved) {
    old = undefined;
    if (s.entities.some((x) => pointsOf(x).includes(ORIGIN))) {
      old = newId(s, "p");
      points = [...points, { id: old, x: -dx, y: -dy }];
    }
  }
  const at = (p: string) => (p === pointId ? ORIGIN : p === ORIGIN ? old ?? p : p);
  const entities = s.entities.map((x): SketchEntity =>
    x.type === "line" ? { ...x, a: at(x.a), b: at(x.b) } : x.type === "circle" ? { ...x, c: at(x.c) } : { ...x, c: at(x.c), a: at(x.a), b: at(x.b) });
  const follow = <T extends SketchConstraint | SketchDimension>(list: T[]): T[] =>
    list.flatMap((c): T[] => {
      if (old === undefined && refs(c).includes(ORIGIN)) return [];
      const next = mapRefs(c, at);
      return ("a" in next && next.a === next.b) || (next.type === "fix" && next.p === ORIGIN) ? [] : [next];
    });
  const constraints = follow<SketchConstraint>(s.constraints), dimensions = follow<SketchDimension>(s.dimensions);
  const dropped = s.constraints.length + s.dimensions.length - constraints.length - dimensions.length;
  return { ok: true, sketch: { ...s, points, entities, constraints, dimensions }, dropped };
}

/** A copy moved from `from` to `to`; the originals stay. */
export const copy = (s: Sketch, ids: readonly string[], from: Pt, to: Pt): Edit =>
  transform(s, ids, (p) => [p[0] + to[0] - from[0], p[1] + to[1] - from[1]], true, false);

/** A mirrored copy about the line through p and q. */
export function mirror(s: Sketch, ids: readonly string[], p: Pt, q: Pt): Edit {
  const len = Math.hypot(q[0] - p[0], q[1] - p[1]);
  if (len <= TOL) return fail("The mirror axis needs two different points.");
  const ux = (q[0] - p[0]) / len, uy = (q[1] - p[1]) / len;
  return transform(s, ids, ([x, y]) => {
    const t = (x - p[0]) * ux + (y - p[1]) * uy;
    return [2 * (p[0] + ux * t) - x, 2 * (p[1] + uy * t) - y];
  }, true, true);
}

/** Fence trim: every piece the pointer passes over between `from` and `to` is trimmed, in the order it is crossed. */
export function fence(s: Sketch, from: Pt, to: Pt): { sketch: Sketch; trimmed: number; dropped: number } {
  let out = s, trimmed = 0, dropped = 0, done = 0;
  const length = Math.hypot(to[0] - from[0], to[1] - from[1]);
  while (length > TOL && trimmed < 500) {
    const path: Sketch = { ...out, points: [...out.points, { id: "fence_a", x: from[0], y: from[1] }, { id: "fence_b", x: to[0], y: to[1] }] };
    const sweep = edgeOf(path, { id: "fence", type: "line", a: "fence_a", b: "fence_b" });
    let first: { id: string; t: number; p: Pt } | null = null;
    for (const e of out.entities) {
      const hit = meet(sweep, edgeOf(out, e));
      if (hit === "overlap") continue;
      for (const p of hit) {
        const t = along(sweep, p);
        if (t > done + 1e-9 && t <= 1 + 1e-9 && (!first || t < first.t)) first = { id: e.id, t, p };
      }
    }
    if (!first) break;
    done = first.t;
    const cut = trim(out, first.id, first.p);
    if (cut.ok) { out = cut.sketch; trimmed++; dropped += cut.dropped ?? 0; }
  }
  return { sketch: out, trimmed, dropped };
}

/** The point-on rules that new shapes ask for: an end of theirs lying on another line, arc or circle. */
export function onRules(s: Sketch, entityIds: readonly string[]): SketchConstraint[] {
  const rules: SketchConstraint[] = [];
  let out = s;
  const done = new Set<string>();
  for (const e of s.entities.filter((x) => entityIds.includes(x.id) && x.type !== "circle")) {
    for (const p of e.type === "circle" ? [] : [e.a, e.b]) {
      // only a free end: a joint is already held by the shapes that share it
      if (p === ORIGIN || done.has(p) || s.entities.filter((x) => pointsOf(x).includes(p)).length > 1) continue;
      done.add(p);
      const at = position(s, p);
      for (const other of s.entities) {
        if (other.id === e.id) continue;
        const edge = edgeOf(s, other);
        const t = along(edge, at);
        const gap = edge.arc ? Math.abs(Math.hypot(at[0] - edge.arc.c[0], at[1] - edge.arc.c[1]) - edge.arc.r)
          : Math.hypot(edge.a[0] + t * (edge.b[0] - edge.a[0]) - at[0], edge.a[1] + t * (edge.b[1] - edge.a[1]) - at[1]);
        if (gap > 1e-6 || t < -1e-9 || t > 1 + 1e-9) continue;
        const rule: SketchConstraint = { id: newId(out, "k"), type: "pointon", p, on: other.id };
        out = { ...out, constraints: [...out.constraints, rule] };
        rules.push(rule);
        break;
      }
    }
  }
  return rules;
}

/** Lengthens the end of a line nearer to the click until it meets the next shape. */
export function extend(s: Sketch, entityId: string, click: Pt): Edit {
  const e = s.entities.find((x) => x.id === entityId);
  if (!e || e.type !== "line") return fail("Extend works on a line: click near the end to lengthen.");
  const [a, b] = [position(s, e.a), position(s, e.b)];
  const atA = Math.hypot(click[0] - a[0], click[1] - a[1]) < Math.hypot(click[0] - b[0], click[1] - b[1]);
  const [end, other] = atA ? [a, b] : [b, a];
  const length = Math.hypot(end[0] - other[0], end[1] - other[1]);
  if (length <= TOL) return fail("The line has no length.");
  const far: Pt = [end[0] + ((end[0] - other[0]) / length) * 1e6, end[1] + ((end[1] - other[1]) / length) * 1e6];
  const ray: Sketch = { ...s, points: [...s.points, { id: "ray_a", x: end[0], y: end[1] }, { id: "ray_b", x: far[0], y: far[1] }] };
  const path = edgeOf(ray, { id: "ray", type: "line", a: "ray_a", b: "ray_b" });
  let best: { p: Pt; d: number } | null = null;
  for (const target of s.entities) {
    if (target.id === e.id) continue;
    const hit = meet(path, edgeOf(s, target));
    if (hit === "overlap") continue;
    for (const p of hit) {
      const d = Math.hypot(p[0] - end[0], p[1] - end[1]);
      if (d > 1e-6 && (!best || d < best.d)) best = { p, d };
    }
  }
  if (!best) return fail("There is nothing ahead of this end to extend to.");
  const moved = pointAt(s, best.p);
  // the line alone moves: what else used the old end keeps it
  const next = prune({ ...moved.sketch, entities: moved.sketch.entities.map((x) => (x.id === e.id ? { ...e, [atA ? "a" : "b"]: moved.id } : x)) });
  const dropped = s.constraints.length + s.dimensions.length - next.constraints.length - next.dimensions.length;
  const rules = onRules(next, [e.id]);
  return { ok: true, sketch: { ...next, constraints: [...next.constraints, ...rules] }, dropped };
}
