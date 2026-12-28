// The one exact geometry model (lines + true arcs, with holes), mm. Built on the segmentation kernel, which owns the
// area, bounds and polygon functions. This file adds: the stored form (versioned), validation, the typed Part List
// shapes as exact regions, and the polygons / extents the database and the Nesting Engine need. Pure.
import { buildManualShape } from "@/features/nesting/nest-boost/engine";
import { z } from "zod";
import { circleLoop, flattenLoop, loopArea, loopBBox, normalizeRegion, polygonLoop, regionArea } from "@/features/nesting/segmentation/geometry";
import type { Edge, Loop, Pt, Region } from "@/features/nesting/segmentation/types";
import type { NestShape } from "@/features/takeoff/nest-shape";

export const GEOMETRY_VERSION = 1;
/** Points closer than this are the same point (mm). */
export const TOL = 1e-6;
/** Largest distance between an arc and the polygon drawn for it (mm). */
export const POLYGON_TOL = 0.1;
const TAU = Math.PI * 2;

const num = z.number().finite();
const pt = z.tuple([num, num]);
const edge = z.object({ a: pt, b: pt, arc: z.object({ c: pt, r: num.positive(), a0: num, sweep: num }).optional() });
const loop = z.array(edge).min(1).max(5000);
export const ExactGeometrySchema = z.object({ v: z.literal(GEOMETRY_VERSION), outer: loop, holes: z.array(loop).max(1000) });

// ------------------------------------------------------------------------------------------------ small vector helpers
const dist = (p: Pt, q: Pt) => Math.hypot(p[0] - q[0], p[1] - q[1]);
const sub = (p: Pt, q: Pt): Pt => [p[0] - q[0], p[1] - q[1]];
const cross = (u: Pt, v: Pt) => u[0] * v[1] - u[1] * v[0];
const dot = (u: Pt, v: Pt) => u[0] * v[0] + u[1] * v[1];
const at = (c: Pt, r: number, ang: number): Pt => [c[0] + r * Math.cos(ang), c[1] + r * Math.sin(ang)];
const mod = (v: number) => ((v % TAU) + TAU) % TAU;

/** Is the direction `ang` covered by the arc (ends included)? */
function onArc(e: Edge, p: Pt): boolean {
  const { c, r, a0, sweep } = e.arc!;
  const ang = Math.atan2(p[1] - c[1], p[0] - c[0]);
  const d = mod(sweep > 0 ? ang - a0 : a0 - ang);
  const slack = TOL / r;
  return d <= Math.abs(sweep) + slack || d >= TAU - slack;
}

function onSegment(e: Edge, p: Pt): boolean {
  const u = sub(e.b, e.a), len = Math.hypot(u[0], u[1]);
  const t = dot(sub(p, e.a), u) / len;
  return t >= -TOL && t <= len + TOL && Math.abs(cross(u, sub(p, e.a))) / len <= TOL;
}

// ------------------------------------------------------------------------------------------------ intersections
/** Points two edges share, or "overlap" when they run along each other. */
export function meet(p: Edge, q: Edge): Pt[] | "overlap" {
  if (p.arc && !q.arc) return meet(q, p);
  if (!p.arc && !q.arc) {
    const u = sub(p.b, p.a), v = sub(q.b, q.a), len = Math.hypot(u[0], u[1]);
    const den = cross(u, v);
    if (Math.abs(den) <= 1e-12 * len * Math.hypot(v[0], v[1])) {
      if (Math.abs(cross(u, sub(q.a, p.a))) / len > TOL) return [];
      const ts = [q.a, q.b].map((s) => dot(sub(s, p.a), u) / len).sort((a, b) => a - b);
      const lo = Math.max(0, ts[0]), hi = Math.min(len, ts[1]);
      if (hi - lo > TOL) return "overlap";
      return hi - lo >= -TOL ? [[p.a[0] + (u[0] * lo) / len, p.a[1] + (u[1] * lo) / len]] : [];
    }
    const t = cross(sub(q.a, p.a), v) / den;
    const x: Pt = [p.a[0] + u[0] * t, p.a[1] + u[1] * t];
    return onSegment(p, x) && onSegment(q, x) ? [x] : [];
  }
  if (!p.arc) {
    const { c, r } = q.arc!;
    const u = sub(p.b, p.a), len = Math.hypot(u[0], u[1]);
    const dir: Pt = [u[0] / len, u[1] / len];
    const t0 = dot(sub(c, p.a), dir);
    const foot: Pt = [p.a[0] + dir[0] * t0, p.a[1] + dir[1] * t0];
    const d = dist(c, foot);
    if (d > r + TOL) return [];
    const h = Math.abs(d - r) <= 1e-9 * Math.max(1, r) ? 0 : Math.sqrt(Math.max(0, r * r - d * d));
    const found: Pt[] = h === 0 ? [foot] : [-h, h].map((s) => [foot[0] + dir[0] * s, foot[1] + dir[1] * s]);
    return found.filter((x) => onSegment(p, x) && onArc(q, x));
  }
  const A = p.arc, B = q.arc!;
  const D = dist(A.c, B.c);
  if (D <= TOL && Math.abs(A.r - B.r) <= TOL) {
    // same circle: overlapping when a piece of one (its middle or an end inside the other) is shared
    const inside = (e: Edge, o: Edge) => {
      const s = e.arc!;
      return [0.001, 0.25, 0.5, 0.75, 0.999].some((k) => onArc(o, at(s.c, s.r, s.a0 + s.sweep * k)));
    };
    if (inside(p, q) || inside(q, p)) return "overlap";
    return [p.a, p.b].filter((x) => onArc(q, x));
  }
  if (D <= TOL || D > A.r + B.r + TOL || D < Math.abs(A.r - B.r) - TOL) return [];
  const along = (A.r * A.r - B.r * B.r + D * D) / (2 * D);
  const off = Math.sqrt(Math.max(0, A.r * A.r - along * along));
  const k: Pt = [(B.c[0] - A.c[0]) / D, (B.c[1] - A.c[1]) / D];
  const m: Pt = [A.c[0] + k[0] * along, A.c[1] + k[1] * along];
  const found: Pt[] = off <= TOL ? [m] : [[m[0] - k[1] * off, m[1] + k[0] * off], [m[0] + k[1] * off, m[1] - k[0] * off]];
  return found.filter((x) => onArc(p, x) && onArc(q, x));
}

// ------------------------------------------------------------------------------------------------ validation
function loopProblem(l: Loop, name: string): string | null {
  for (let i = 0; i < l.length; i++) {
    const e = l[i];
    if (dist(e.b, l[(i + 1) % l.length].a) > TOL) return `${name}: not closed`;
    if (!e.arc) {
      if (dist(e.a, e.b) <= TOL) return `${name}: an edge has no length`;
      continue;
    }
    const { c, r, a0, sweep } = e.arc;
    if (!(r > TOL) || !(Math.abs(sweep) > TOL / r) || Math.abs(sweep) > TAU + 1e-9) return `${name}: invalid arc`;
    if (dist(e.a, at(c, r, a0)) > TOL || dist(e.b, at(c, r, a0 + sweep)) > TOL) return `${name}: an arc does not reach its end points`;
  }
  for (let i = 0; i < l.length; i++) {
    for (let j = i + 1; j < l.length; j++) {
      const hit = meet(l[i], l[j]);
      if (hit === "overlap") return `${name}: edges run along each other`;
      const shared: Pt[] = [];
      if (j === i + 1) shared.push(l[i].b);
      if (i === 0 && j === l.length - 1) shared.push(l[j].b);
      // neighbours may only touch at their joint (a tangent joint is less sharp numerically, hence the arc allowance)
      const r = Math.max(l[i].arc?.r ?? 0, l[j].arc?.r ?? 0);
      const near = Math.sqrt(2 * r * TOL) + 10 * TOL;
      if (hit.some((x) => !shared.some((s) => dist(x, s) <= near))) return `${name}: the outline crosses or touches itself`;
    }
  }
  return Math.abs(loopArea(l)) > TOL ? null : `${name}: encloses no area`;
}

/** The edge cut into pieces that only go up or only go down (arcs are split at their top and bottom). */
function monotone(e: Edge): { a: Pt; b: Pt; side: number }[] {
  if (!e.arc) return [{ a: e.a, b: e.b, side: 0 }];
  const { c, r, a0, sweep } = e.arc;
  const cuts = [Math.PI / 2, -Math.PI / 2]
    .map((phi) => mod(sweep > 0 ? phi - a0 : a0 - phi))
    .filter((d) => d > 1e-9 && d < Math.abs(sweep) - 1e-9)
    .sort((x, y) => x - y)
    .map((d) => a0 + Math.sign(sweep) * d);
  const angles = [a0, ...cuts, a0 + sweep];
  return angles.slice(1).map((end, i) => ({
    a: i === 0 ? e.a : at(c, r, angles[i]),
    b: i === angles.length - 2 ? e.b : at(c, r, end),
    side: Math.cos((angles[i] + end) / 2) >= 0 ? 1 : -1,
  }));
}

/** Exact point-in-loop: count how often a ray to the right of the point crosses the boundary. */
function inside(l: Loop, p: Pt): boolean {
  let odd = false;
  for (const e of l) {
    for (const piece of monotone(e)) {
      if ((piece.a[1] > p[1]) === (piece.b[1] > p[1])) continue;
      const x = piece.side
        ? e.arc!.c[0] + piece.side * Math.sqrt(Math.max(0, e.arc!.r ** 2 - (p[1] - e.arc!.c[1]) ** 2))
        : piece.a[0] + ((p[1] - piece.a[1]) / (piece.b[1] - piece.a[1])) * (piece.b[0] - piece.a[0]);
      if (p[0] < x) odd = !odd;
    }
  }
  return odd;
}

const loopsMeet = (a: Loop, b: Loop) => a.some((e) => b.some((f) => { const hit = meet(e, f); return hit === "overlap" || hit.length > 0; }));

/** Everything wrong with a region; an empty list means it can be cut. */
export function regionProblems(region: Region): string[] {
  const loops = [region.outer, ...region.holes];
  const name = (i: number) => (i === 0 ? "outline" : `hole ${i}`);
  const own = loops.flatMap((l, i) => loopProblem(l, name(i)) ?? []);
  if (own.length) return own;
  const problems: string[] = [];
  region.holes.forEach((h, i) => {
    if (loopsMeet(region.outer, h)) problems.push(`hole ${i + 1}: touches or crosses the outline`);
    else if (!inside(region.outer, h[0].a)) problems.push(`hole ${i + 1}: outside the part`);
    region.holes.slice(i + 1).forEach((g, k) => {
      if (loopsMeet(h, g) || inside(h, g[0].a) || inside(g, h[0].a)) problems.push(`holes ${i + 1} and ${i + k + 2}: overlap or touch`);
    });
  });
  return problems;
}

export class GeometryError extends Error {
  constructor(public problems: string[]) { super(`INVALID_GEOMETRY: ${problems.join("; ")}`); }
}

/** Stored JSON -> checked region (outer counter-clockwise, holes clockwise). Throws GeometryError. */
export function readGeometry(raw: unknown): Region {
  const parsed = ExactGeometrySchema.safeParse(raw);
  if (!parsed.success) throw new GeometryError(["not a version 1 geometry"]);
  const region: Region = { outer: parsed.data.outer as Loop, holes: parsed.data.holes as Loop[] };
  const problems = regionProblems(region);
  if (problems.length) throw new GeometryError(problems);
  return normalizeRegion(region);
}

export const storeGeometry = (region: Region) => ({ v: GEOMETRY_VERSION, outer: region.outer, holes: region.holes });

// ------------------------------------------------------------------------------------------------ Part List shapes
const rad = (deg: number) => (deg * Math.PI) / 180;
const arcEdge = (c: Pt, r: number, a0: number, sweep: number): Edge => ({ a: at(c, r, a0), b: at(c, r, a0 + sweep), arc: { c, r, a0, sweep } });

/** A typed Part List shape as an exact region at (0, 0), with its hole at the centre of gravity. */
export function regionFromShape(s: NestShape): Region {
  let outer: Loop;
  let centre: Pt = [0, 0];
  if (s.kind === "circle") {
    centre = [s.d / 2, s.d / 2];
    outer = circleLoop(centre[0], centre[1], s.d / 2);
  } else if (s.kind === "arc") {
    if (s.hole) throw new GeometryError(["an arc has no hole option"]);
    if (!(s.angle > 0 && s.angle < 360 && s.w > 0 && s.r >= 0)) throw new GeometryError(["invalid arc sizes"]);
    const sweep = rad(s.angle), a0 = Math.PI / 2 - sweep / 2, R = s.r + s.w;
    const out = arcEdge([0, 0], R, a0, sweep);
    if (s.r > TOL) {
      const inner = arcEdge([0, 0], s.r, a0 + sweep, -sweep);
      outer = [out, { a: out.b, b: inner.a }, inner, { a: inner.b, b: out.a }];
    } else outer = [out, { a: out.b, b: [0, 0] }, { a: [0, 0], b: out.a }];
    const [x0, y0] = loopBBox(outer);
    const move = (p: Pt): Pt => [p[0] - x0, p[1] - y0];
    outer = outer.map((e) => ({ a: move(e.a), b: move(e.b), ...(e.arc ? { arc: { ...e.arc, c: move(e.arc.c) } } : {}) }));
  } else if (s.kind === "cylpart" || s.kind === "cylinder" || s.kind === "miter") {
    // the cut edge is a sine curve, which a Region cannot hold exactly: it is the same polyline that nesting cuts
    const built = buildManualShape(s);
    if ("error" in built) throw new GeometryError([built.error]);
    outer = polygonLoop(built.outer);
  } else {
    let pts: Pt[];
    if (s.kind === "trapezoid") {
      const off = s.right ? 0 : (s.a - s.b) / 2;
      pts = [[0, 0], [s.a, 0], [off + s.b, s.h], [off, s.h]];
    } else {
      pts = [[0, 0], [s.a, 0], [s.b * Math.cos(rad(s.angle)), s.b * Math.sin(rad(s.angle))]];
    }
    const x0 = Math.min(...pts.map((p) => p[0]));
    pts = pts.map((p) => [p[0] - x0, p[1]]);
    if (s.kind === "triangle") {
      // incentre: where the widest round hole fits
      const sides = pts.map((_, i) => dist(pts[(i + 1) % 3], pts[(i + 2) % 3]));
      const sum = sides.reduce((a, b) => a + b, 0);
      centre = [pts.reduce((v, p, i) => v + p[0] * sides[i], 0) / sum, pts.reduce((v, p, i) => v + p[1] * sides[i], 0) / sum];
    } else {
      let a2 = 0, cx = 0, cy = 0;
      pts.forEach((p, i) => {
        const q = pts[(i + 1) % pts.length], c = cross(p, q);
        a2 += c; cx += (p[0] + q[0]) * c; cy += (p[1] + q[1]) * c;
      });
      centre = [cx / (3 * a2), cy / (3 * a2)];
    }
    outer = polygonLoop(pts);
  }
  const region = normalizeRegion({ outer, holes: s.hole ? [circleLoop(centre[0], centre[1], s.hole / 2)] : [] });
  const problems = regionProblems(region);
  if (problems.length) throw new GeometryError(problems);
  return region;
}

// ------------------------------------------------------------------------------------------------ derived values
const round3 = (v: number) => Math.round(v * 1000) / 1000;

/** The polygons, extents and areas the database columns and the Nesting Engine use. */
export function derived(region: Region, tol = POLYGON_TOL) {
  const ring = (l: Loop) => flattenLoop(l, tol, { extremes: true }).map(([x, y]) => ({ x: round3(x), y: round3(y) }));
  const [x0, y0, x1, y1] = loopBBox(region.outer);
  const grossAreaM2 = Math.abs(loopArea(region.outer)) / 1e6;
  const areaM2 = regionArea(region) / 1e6;
  return {
    outline: ring(region.outer),
    holes: region.holes.map(ring),
    extentXMm: round3(x1 - x0),
    extentYMm: round3(y1 - y0),
    grossAreaM2,
    cutoutAreaM2: grossAreaM2 - areaM2,
    areaM2,
  };
}
