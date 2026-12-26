// The Measure tool: reads sizes and angles off the drawing without adding anything to it. Pure.
import type { Pt } from "@/features/nesting/segmentation/types";
import { foot } from "./dimension";
import { edgeOf } from "./edit";
import type { Sketch } from "./model";

/** What was clicked: a shape, or (entity null) a place. */
export interface Picked { entity: string | null; at: Pt }

const n = (v: number) => String(Math.round(v * 1000) / 1000 || 0);
const deg = (rad: number) => (rad * 180) / Math.PI;
const dist = (p: Pt, q: Pt) => Math.hypot(q[0] - p[0], q[1] - p[1]);
/** 0 to 360, counter-clockwise from the X axis */
const heading = (p: Pt, q: Pt) => (deg(Math.atan2(q[1] - p[1], q[0] - p[0])) + 360) % 360;
/** the angle at `v` between the directions to p and q, 0 to 180 */
const between = (v: Pt, p: Pt, q: Pt) => {
  const a = Math.abs(heading(v, p) - heading(v, q));
  return a > 180 ? 360 - a : a;
};

/** Adds a click to what is being measured: two points can take a third (an angle), a shape can take a second one. */
export function nextPicks(picks: readonly Picked[], hit: Picked): Picked[] {
  const points = picks.every((p) => !p.entity);
  const room = points ? (hit.entity ? picks.length < 2 : picks.length < 3) : picks.length < 2;
  return room ? [...picks, hit] : [hit];
}

export function measureText(s: Sketch, picks: readonly Picked[]): string {
  const edge = (id: string) => edgeOf(s, s.entities.find((e) => e.id === id)!);
  const [a, b, c] = picks;
  if (!a) return "";
  if (!b) {
    if (!a.entity) return `X ${n(a.at[0])}, Y ${n(a.at[1])} mm`;
    const e = edge(a.entity);
    if (!e.arc) return `Length ${n(dist(e.a, e.b))} mm, ${n(heading(e.a, e.b) % 180)}° from horizontal`;
    const { r, sweep } = e.arc;
    if (Math.abs(sweep) >= 2 * Math.PI - 1e-9) return `Radius ${n(r)} mm, diameter ${n(2 * r)} mm, circumference ${n(2 * Math.PI * r)} mm`;
    return `Radius ${n(r)} mm, angle ${n(deg(Math.abs(sweep)))}°, arc length ${n(r * Math.abs(sweep))} mm`;
  }
  if (c) return `Angle at the second point ${n(between(b.at, a.at, c.at))}°`;
  if (a.entity && b.entity) {
    const p = edge(a.entity), q = edge(b.entity);
    if (p.arc || q.arc) return `Distance between centres ${n(dist(p.arc?.c ?? a.at, q.arc?.c ?? b.at))} mm`;
    const u = [p.b[0] - p.a[0], p.b[1] - p.a[1]], v = [q.b[0] - q.a[0], q.b[1] - q.a[1]];
    const det = u[0] * v[1] - u[1] * v[0];
    if (Math.abs(det) <= 1e-9 * Math.hypot(u[0], u[1]) * Math.hypot(v[0], v[1])) return `Parallel lines, ${n(dist(q.a, foot(s, a.entity, q.a)))} mm apart`;
    // the angle seen at the corner: from the crossing towards the far end of each line
    const t = ((q.a[0] - p.a[0]) * v[1] - (q.a[1] - p.a[1]) * v[0]) / det;
    const x: Pt = [p.a[0] + u[0] * t, p.a[1] + u[1] * t];
    const far = (l: { a: Pt; b: Pt }) => (dist(x, l.a) > dist(x, l.b) ? l.a : l.b);
    const angle = between(x, far(p), far(q));
    return `Angle ${n(angle)}° (supplement ${n(180 - angle)}°)`;
  }
  if (a.entity || b.entity) {
    const line = a.entity ? a : b, point = a.entity ? b : a;
    const e = edge(line.entity!);
    if (e.arc) return `Distance to the centre ${n(dist(point.at, e.arc.c))} mm`;
    return `Perpendicular distance ${n(dist(point.at, foot(s, line.entity!, point.at)))} mm`;
  }
  return `Distance ${n(dist(a.at, b.at))} mm, ΔX ${n(b.at[0] - a.at[0])}, ΔY ${n(b.at[1] - a.at[1])}, angle ${n(heading(a.at, b.at))}°`;
}
