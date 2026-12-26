// Box and chain selection, as CAD programs do it. Pure.
import { meet } from "@/lib/geometry/exact-geometry";
import { loopBBox } from "@/features/nesting/segmentation/geometry";
import type { Edge, Pt } from "@/features/nesting/segmentation/types";
import { labelAt } from "./dimension";
import { edgeOf, pointsOf } from "./edit";
import { coincidentRoots, type Sketch } from "./model";

/**
 * What a dragged box picks up. A window (dragged to the right) takes what lies wholly inside it; a crossing box
 * (dragged to the left) also takes what it only touches.
 */
export function boxSelect(s: Sketch, from: Pt, to: Pt): string[] {
  const x0 = Math.min(from[0], to[0]), x1 = Math.max(from[0], to[0]), y0 = Math.min(from[1], to[1]), y1 = Math.max(from[1], to[1]);
  const window = to[0] >= from[0];
  const inside = ([x, y]: Pt) => x >= x0 && x <= x1 && y >= y0 && y <= y1;
  const sides: Edge[] = [
    { a: [x0, y0], b: [x1, y0] }, { a: [x1, y0], b: [x1, y1] }, { a: [x1, y1], b: [x0, y1] }, { a: [x0, y1], b: [x0, y0] },
  ];
  const taken = (edge: Edge) => {
    const [a, b, c, d] = loopBBox([edge]);
    if (inside([a, b]) && inside([c, d])) return true;
    if (window) return false;
    return inside(edge.a) || inside(edge.b) || sides.some((side) => { const hit = meet(edge, side); return hit === "overlap" || hit.length > 0; });
  };
  return [
    ...s.entities.filter((e) => taken(edgeOf(s, e))).map((e) => e.id),
    ...s.dimensions.filter((d) => inside(labelAt(s, d))).map((d) => d.id),
  ];
}

/** Everything joined end to end with one shape (a double click takes the whole outline). */
export function chainOf(s: Sketch, entityId: string): string[] {
  const root = coincidentRoots(s);
  const ends = (id: string) => {
    const e = s.entities.find((x) => x.id === id)!;
    return e.type === "line" ? [root(e.a), root(e.b)] : e.type === "arc" ? [root(e.a), root(e.b)] : [];
  };
  const dashed = (id: string) => !!s.entities.find((x) => x.id === id)!.construction;
  const found = new Set([entityId]);
  for (const id of found) {
    const mine = ends(id);
    for (const e of s.entities) if (!found.has(e.id) && dashed(e.id) === dashed(entityId) && ends(e.id).some((p) => mine.includes(p))) found.add(e.id);
  }
  return [...found];
}

/** The points that move when these shapes are dragged. */
export const pointsOfAll = (s: Sketch, ids: readonly string[]) => [...new Set(s.entities.filter((e) => ids.includes(e.id)).flatMap(pointsOf))];
