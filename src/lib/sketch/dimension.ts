// Dimensions: what a pick turns into, what its label says, and what a typed number means. Pure.
import type { Pt } from "@/features/nesting/segmentation/types";
import { newId, position } from "./edit";
import { ORIGIN, type Sketch, type SketchDimension, type SketchEntity } from "./model";
import { measure } from "./solve";

type Line = Extract<SketchEntity, { type: "line" }>;
export type NewDimension = { ok: true; dimension: SketchDimension } | { ok: false; error: string };
const fail = (error: string): NewDimension => ({ ok: false, error });
const round3 = (v: number) => Math.round(v * 1000) / 1000 || 0;
const wrap = (deg: number) => deg - 360 * Math.ceil((deg - 180) / 360);
const mid = (p: Pt, q: Pt): Pt => [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
const entity = (s: Sketch, id: string) => s.entities.find((e) => e.id === id);
const ends = (s: Sketch, l: Line): [Pt, Pt] => [position(s, l.a), position(s, l.b)];

/** Where the two infinite lines cross, or null when they are parallel. */
function crossing(s: Sketch, first: Line, second: Line): Pt | null {
  const [a, b] = ends(s, first), [c, d] = ends(s, second);
  const u = [b[0] - a[0], b[1] - a[1]], v = [d[0] - c[0], d[1] - c[1]];
  const det = u[0] * v[1] - u[1] * v[0];
  if (Math.abs(det) <= 1e-9 * Math.hypot(u[0], u[1]) * Math.hypot(v[0], v[1])) return null;
  const t = ((c[0] - a[0]) * v[1] - (c[1] - a[1]) * v[0]) / det;
  return [a[0] + u[0] * t, a[1] + u[1] * t];
}

const flipped = (d: SketchDimension) => (d.type === "angle" && d.supplement ? 180 : 0);

/** The stored angle runs from a→b of one line to a→b of the other; the angle people read opens from their crossing. */
function halfTurns(s: Sketch, first: Line, second: Line): number {
  const x = crossing(s, first, second);
  if (!x) return 0;
  const backwards = (l: Line) => {
    const [a, b] = ends(s, l);
    return Math.hypot(b[0] - x[0], b[1] - x[1]) < Math.hypot(a[0] - x[0], a[1] - x[1]) ? 1 : 0;
  };
  return 180 * ((backwards(first) + backwards(second)) % 2);
}

/** The point of the line (extended if need be) that is nearest to p. */
export function foot(s: Sketch, lineId: string, p: Pt): Pt {
  const [a, b] = ends(s, entity(s, lineId) as Line);
  const u = [b[0] - a[0], b[1] - a[1]];
  const t = ((p[0] - a[0]) * u[0] + (p[1] - a[1]) * u[1]) / (u[0] * u[0] + u[1] * u[1]);
  return [a[0] + u[0] * t, a[1] + u[1] * t];
}

/** "smart" takes its kind from what is picked and where the number goes. */
export type DimensionKind = "smart" | "linear" | "aligned" | "angle" | "diameter" | "radius";

/** Unit directions from the crossing of two lines towards their far ends. */
function arms(s: Sketch, first: Line, second: Line, x: Pt): [Pt, Pt] {
  return [first, second].map((l): Pt => {
    const [a, b] = ends(s, l);
    const far = Math.hypot(a[0] - x[0], a[1] - x[1]) > Math.hypot(b[0] - x[0], b[1] - x[1]) ? a : b;
    const len = Math.hypot(far[0] - x[0], far[1] - x[1]) || 1;
    return [(far[0] - x[0]) / len, (far[1] - x[1]) / len];
  }) as [Pt, Pt];
}

/** How much of each arm makes up the way from the crossing to p. */
function inArms([u, v]: [Pt, Pt], from: Pt): [number, number] {
  const det = u[0] * v[1] - u[1] * v[0];
  return [(from[0] * v[1] - from[1] * v[0]) / det, (u[0] * from[1] - u[1] * from[0]) / det];
}

/** The two sides of an angle dimension as they are drawn: the pair that encloses the number. */
export function angleSides(s: Sketch, d: Extract<SketchDimension, { type: "angle" }>): [Pt, Pt] {
  const first = entity(s, d.first) as Line, second = entity(s, d.second) as Line;
  const x = anchor(s, d), [u, v] = arms(s, first, second, x);
  if (!crossing(s, first, second)) return [u, v];
  const p = labelAt(s, d);
  const i = inArms([u, v], [p[0] - x[0], p[1] - x[1]])[0] < 0 ? -1 : 1;
  const j = d.supplement ? -i : i;
  return [[u[0] * i, u[1] * i], [v[0] * j, v[1] * j]];
}

const has = (s: Sketch, type: "horizontal" | "vertical", a: string, b: string) =>
  s.constraints.some((c) => c.type === type && ((c.a === a && c.b === b) || (c.a === b && c.b === a)));

/** Placed above or below two points: horizontal. Beside them: vertical. Anywhere else: the straight distance. */
function linearType(s: Sketch, a: string, b: string, place: Pt): "horizontal" | "vertical" | "distance" {
  if (has(s, "horizontal", a, b)) return "horizontal";
  if (has(s, "vertical", a, b)) return "vertical";
  const p = position(s, a), q = position(s, b);
  const within = (i: 0 | 1) => place[i] >= Math.min(p[i], q[i]) && place[i] <= Math.max(p[i], q[i]);
  if (within(0) && !within(1) && Math.abs(q[0] - p[0]) > 1e-6) return "horizontal";
  if (within(1) && !within(0) && Math.abs(q[1] - p[1]) > 1e-6) return "vertical";
  return "distance";
}

/** A linear dimension is level or upright, whichever way the number was pulled further. */
function levelOrUpright(s: Sketch, a: string, b: string, place: Pt): "horizontal" | "vertical" {
  if (has(s, "horizontal", a, b)) return "horizontal";
  if (has(s, "vertical", a, b)) return "vertical";
  const p = position(s, a), q = position(s, b);
  if (Math.abs(q[0] - p[0]) <= 1e-6) return "vertical";
  if (Math.abs(q[1] - p[1]) <= 1e-6) return "horizontal";
  const outside = (i: 0 | 1) => Math.max(Math.min(p[i], q[i]) - place[i], place[i] - Math.max(p[i], q[i]), 0);
  return outside(1) >= outside(0) ? "horizontal" : "vertical";
}

/** The point a dimension's label is placed from; it follows the geometry. */
export function anchor(s: Sketch, d: SketchDimension): Pt {
  if (d.type === "radius" || d.type === "diameter") return position(s, (entity(s, d.entity) as Exclude<SketchEntity, Line>).c);
  if (d.type === "pointline") { const p = position(s, d.p); return mid(p, foot(s, d.line, p)); }
  if (d.type === "angle") {
    const first = entity(s, d.first) as Line, second = entity(s, d.second) as Line;
    return crossing(s, first, second) ?? mid(mid(...ends(s, first)), mid(...ends(s, second)));
  }
  return mid(position(s, d.a), position(s, d.b));
}

export function labelAt(s: Sketch, d: SketchDimension): Pt {
  const from = anchor(s, d);
  return [from[0] + (d.at?.[0] ?? 0), from[1] + (d.at?.[1] ?? 0)];
}

/**
 * The dimension that one or two picked items (points, lines, arcs, circles) stand for, with the value drawn now and its
 * label at `place`.
 */
export function dimensionFor(s: Sketch, picks: readonly string[], place: Pt, kind: DimensionKind = "smart"): NewDimension {
  const id = newId(s, "d");
  const found = picks.map((p) => entity(s, p));
  const isPoint = (p: string) => p === ORIGIN || s.points.some((q) => q.id === p);
  const linear = (a: string, b: string, type?: "horizontal" | "vertical"): SketchDimension => ({
    id, a, b, value: 0,
    type: type ?? (kind === "aligned" ? "distance" : kind === "linear" ? levelOrUpright(s, a, b, place) : linearType(s, a, b, place)),
  });
  const toLine = (p: string, line: Line): SketchDimension => ({ id, type: "pointline", p, line: line.id, value: 0 });
  /** the point that stands for a pick: itself, or the centre of a circle or arc */
  const centre = (i: number) => { const e = found[i]; return isPoint(picks[i]) ? picks[i] : e && e.type !== "line" ? e.c : null; };
  const [first, second] = found;
  let d: SketchDimension;
  if (kind === "radius" || kind === "diameter") {
    if (picks.length !== 1 || !first || first.type === "line") return fail("Pick a circle or an arc.");
    d = { id, type: kind, entity: first.id, value: 0 };
  } else if (kind === "angle" && !(picks.length === 2 && first?.type === "line" && second?.type === "line" && first !== second && crossing(s, first, second))) {
    return fail("Pick two lines that are not parallel.");
  } else if (picks.length === 1 && first) {
    if (first.type === "line") d = linear(first.a, first.b);
    else if (kind !== "smart") return fail("Pick a second point, line or circle.");
    else d = { id, type: first.type === "circle" ? "diameter" : "radius", entity: first.id, value: 0 };
  } else if (picks.length === 2 && centre(0) && centre(1) && centre(0) !== centre(1)) {
    d = linear(centre(0)!, centre(1)!);
  } else if (picks.length === 2 && first?.type === "line" && centre(1)) {
    d = toLine(centre(1)!, first);
  } else if (picks.length === 2 && second?.type === "line" && centre(0)) {
    d = toLine(centre(0)!, second);
  } else if (first?.type === "line" && second?.type === "line" && first !== second) {
    const x = crossing(s, first, second);
    if (x && kind !== "smart" && kind !== "angle") return fail("These lines meet at an angle: use Smart or Angle.");
    if (x) {
      // the sector the number is put in decides between the angle and the one beside it
      const [i, j] = inArms(arms(s, first, second, x), [place[0] - x[0], place[1] - x[1]]);
      d = { id, type: "angle", first: first.id, second: second.id, value: 0, ...(i * j < 0 ? { supplement: true } : {}) };
    }
    // two parallel lines that are both held level or upright: the gap between them is an end-to-end dimension
    else if (has(s, "horizontal", first.a, first.b) && has(s, "horizontal", second.a, second.b)) d = linear(first.a, second.a, "vertical");
    else if (has(s, "vertical", first.a, first.b) && has(s, "vertical", second.a, second.b)) d = linear(first.a, second.a, "horizontal");
    else d = toLine(second.a, first);
  } else return fail("Pick a line, a circle, an arc, two points or two lines.");

  const value = measure(s, d);
  if (d.type !== "angle" && Math.abs(value) <= 1e-6) return fail("There is no length to dimension there.");
  const same = (o: SketchDimension) => JSON.stringify({ ...o, id: 0, value: 0, at: 0, supplement: 0 }) === JSON.stringify({ ...d, id: 0, value: 0, at: 0, supplement: 0 });
  if (s.dimensions.some(same)) return fail("This is already dimensioned. Click its number to change it.");
  const from = anchor(s, d);
  return { ok: true, dimension: { ...d, value, at: [place[0] - from[0], place[1] - from[1]] } };
}

/** The positive number shown for a dimension (mm, or degrees for an angle). */
export function shownValue(s: Sketch, d: SketchDimension): number {
  if (d.type !== "angle") return round3(Math.abs(d.value));
  return round3(Math.abs(wrap(d.value + halfTurns(s, entity(s, d.first) as Line, entity(s, d.second) as Line) + flipped(d))));
}

export function labelText(s: Sketch, d: SketchDimension): string {
  const v = shownValue(s, d);
  return d.type === "diameter" ? `Ø${v}` : d.type === "radius" ? `R${v}` : d.type === "angle" ? `${v}°` : String(v);
}

/** A typed number as the dimension's stored value: the side of the drawing it was on is kept. */
export function withValue(s: Sketch, d: SketchDimension, typed: number): NewDimension {
  if (!Number.isFinite(typed) || typed <= 0 || typed > 1_000_000) return fail("Enter a number larger than 0.");
  if (d.type === "angle") {
    if (typed >= 180) return fail("Enter an angle between 0 and 180°.");
    const turns = halfTurns(s, entity(s, d.first) as Line, entity(s, d.second) as Line) + flipped(d);
    const sign = wrap(d.value + turns) < 0 ? -1 : 1;
    return { ok: true, dimension: { ...d, value: wrap(sign * typed - turns) } };
  }
  return { ok: true, dimension: { ...d, value: d.value < 0 ? -typed : typed } };
}

/** What a placed dimension measures, as the picks that made it. */
export const picksOf = (d: SketchDimension): string[] =>
  d.type === "angle" ? [d.first, d.second] : d.type === "radius" || d.type === "diameter" ? [d.entity] : d.type === "pointline" ? [d.p, d.line] : [d.a, d.b];

/** The same measurement as another kind, keeping the drawing as it is and the number where it sits. */
export function changeKind(s: Sketch, d: SketchDimension, kind: DimensionKind): NewDimension {
  const rest = { ...s, dimensions: s.dimensions.filter((o) => o.id !== d.id) };
  const made = dimensionFor(rest, picksOf(d), labelAt(s, d), kind);
  return made.ok ? { ok: true, dimension: { ...made.dimension, id: d.id } } : made;
}
