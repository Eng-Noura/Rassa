// Where the cursor really is while drawing: on a point of the sketch, a midpoint, a crossing, in line with another
// point, or free. Pure.
import { meet } from "@/lib/geometry/exact-geometry";
import type { Pt } from "@/features/nesting/segmentation/types";
import { edgeOf, position } from "./edit";
import { ORIGIN, type Sketch } from "./model";

export type SnapKind = "point" | "intersection" | "midpoint" | "quadrant" | "grid" | "free";
export interface Snap {
  at: Pt;
  kind: SnapKind;
  /** points the cursor is lined up with, for the dashed guide lines */
  guides: Pt[];
}

export interface SnapOptions {
  /** how near counts, in mm (the screen tolerance divided by the zoom) */
  reach: number;
  /** the grid step when snapping to the grid is on */
  grid?: number;
  /** the start of the shape being drawn: the cursor also lines up with it */
  from?: Pt;
  /** hold the cursor level or upright with `from` */
  ortho?: boolean;
  /** points and shapes to leave out (the ones being dragged) */
  skip?: ReadonlySet<string>;
}

/** A free position is rounded to a readable step that is finer than the eye can place it. */
export const freeStep = (reach: number) => Math.max(0.001, 10 ** Math.floor(Math.log10(reach / 4)));
const roundTo = (v: number, step: number) => Number((Math.round(v / step) * step).toFixed(3)) || 0;

export function snapAt(s: Sketch, cursor: Pt, o: SnapOptions): Snap {
  const skip = o.skip ?? new Set<string>();
  const step = o.grid ?? freeStep(o.reach);
  let p: Pt = cursor;
  const lock = o.ortho && o.from ? (Math.abs(cursor[0] - o.from[0]) >= Math.abs(cursor[1] - o.from[1]) ? 1 : 0) : null;
  if (lock !== null) p = lock === 1 ? [cursor[0], o.from![1]] : [o.from![0], cursor[1]];

  const nearest = (candidates: Pt[]): Pt | null => {
    let best: Pt | null = null, d = o.reach;
    for (const q of candidates) {
      if (lock !== null && Math.abs(q[lock] - o.from![lock]) > 1e-9) continue;
      const dist = Math.hypot(p[0] - q[0], p[1] - q[1]);
      if (dist <= d) { best = q; d = dist; }
    }
    return best;
  };
  const points = [ORIGIN, ...s.points.map((q) => q.id)].filter((id) => !skip.has(id)).map((id) => position(s, id));
  const edges = s.entities.filter((e) => !skip.has(e.id) && !(e.type === "line" ? [e.a, e.b] : [e.c]).some((id) => skip.has(id))).map((e) => edgeOf(s, e));

  const point = nearest(points);
  if (point) return { at: point, kind: "point", guides: [] };
  const crossings = edges.flatMap((a, i) => edges.slice(i + 1).flatMap((b) => { const hit = meet(a, b); return hit === "overlap" ? [] : hit; }));
  const crossing = nearest(crossings);
  if (crossing) return { at: crossing, kind: "intersection", guides: [] };
  const middles = edges.flatMap((e): Pt[] => {
    if (!e.arc) return [[(e.a[0] + e.b[0]) / 2, (e.a[1] + e.b[1]) / 2]];
    if (Math.abs(e.arc.sweep) >= 2 * Math.PI - 1e-9) return [];
    const t = e.arc.a0 + e.arc.sweep / 2;
    return [[e.arc.c[0] + e.arc.r * Math.cos(t), e.arc.c[1] + e.arc.r * Math.sin(t)]];
  });
  const middle = nearest(middles);
  if (middle) return { at: middle, kind: "midpoint", guides: [] };
  const quadrant = nearest(edges.flatMap((e): Pt[] => {
    if (!e.arc || Math.abs(e.arc.sweep) < 2 * Math.PI - 1e-9) return [];
    const { c, r } = e.arc;
    return [[c[0] + r, c[1]], [c[0], c[1] + r], [c[0] - r, c[1]], [c[0], c[1] - r]];
  }));
  if (quadrant) return { at: quadrant, kind: "quadrant", guides: [] };

  // line up with the start of the shape first, then with any point
  const guides: Pt[] = [];
  const out: Pt = [roundTo(p[0], step), roundTo(p[1], step)];
  const anchors = o.from ? [o.from, ...points] : points;
  for (const axis of [0, 1] as const) {
    if (lock !== null && lock === axis) { out[axis] = o.from![axis]; continue; }
    const hit = anchors.find((q) => Math.abs(p[axis] - q[axis]) <= o.reach / 2);
    if (hit) { out[axis] = hit[axis]; guides.push(hit); }
  }
  return { at: out, kind: o.grid ? "grid" : "free", guides };
}
