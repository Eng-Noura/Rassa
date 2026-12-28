// Plain rectangles are placed and checked in real millimetres, not in grid cells: a cell that a part only touches counts
// as taken, which made parts "bigger" and left out ones that do fit. Pure.

/** Rounding noise allowed when sizes are compared (mm). */
export const EPS = 0.001;
/** Positions are worked out in whole micrometres, so the arithmetic is exact. */
export const UNIT = 1000;

export type Box = [number, number, number, number]; // x0, y0, x1, y1

interface Shape { outer: unknown[]; holes: unknown[]; extra?: unknown[]; w: number; h: number; area: number }

/** A rectangle with no holes at a quarter turn: its bounding box is the part itself. */
export const isRect = (g: Shape, rot: number): boolean =>
  rot % 90 === 0 && g.outer.length === 4 && !g.holes.length && !g.extra?.length && Math.abs(g.area - g.w * g.h) <= Math.max(1e-6, g.w * g.h * 1e-9);

/** True when two rectangles are at least `gap` apart and do not overlap (touching is allowed when the gap is 0). */
export function boxesClear(a: Box, b: Box, gap: number): boolean {
  const dx = Math.max(b[0] - a[2], a[0] - b[2]);
  const dy = Math.max(b[1] - a[3], a[1] - b[3]);
  if (dx < -EPS && dy < -EPS) return false;
  return Math.hypot(Math.max(dx, 0), Math.max(dy, 0)) >= gap - EPS;
}

/** The grid cells a rectangle and half of the gap round it reach into: [first column, first row, columns, rows]. */
export function cellSpan(b: Box, gap: number, x0: number, cell: number): [number, number, number, number] {
  const first = (v: number) => Math.floor((v - gap / 2 - x0) / cell + 1e-6);
  const end = (v: number) => Math.ceil((v + gap / 2 - x0) / cell - 1e-6);
  const gx = first(b[0]), gy = first(b[1]);
  return [gx, gy, end(b[2]) - gx, end(b[3]) - gy];
}

type Ring = [number, number][];

function inside(p: [number, number], r: Ring): boolean {
  let odd = false;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const [xi, yi] = r[i]!, [xj, yj] = r[j]!;
    if (yi > p[1] !== yj > p[1] && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi) odd = !odd;
  }
  return odd;
}

function toSegment(p: [number, number], a: [number, number], b: [number, number]): number {
  const ux = b[0] - a[0], uy = b[1] - a[1];
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * ux + (p[1] - a[1]) * uy) / (ux * ux + uy * uy || 1)));
  return Math.hypot(p[0] - a[0] - t * ux, p[1] - a[1] - t * uy);
}

const crosses = (a: [number, number], b: [number, number], c: [number, number], d: [number, number]) => {
  const side = (p: [number, number], q: [number, number], r: [number, number]) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
  return side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0;
};

/**
 * True when two parts (outline rings and hole rings) are at least `gap` apart, measured on their real outlines. A part may
 * sit inside a hole of the other. `gap` must be positive: touching and overlapping cannot be told apart at 0.
 */
export function partsClear(a: { o: Ring[]; h: Ring[] }, b: { o: Ring[]; h: Ring[] }, gap: number): boolean {
  if (!(gap > EPS)) return false;
  // rounding of polygon corners (the nesting engine works in single precision)
  const need = gap - 0.005;
  const ra = [...a.o, ...a.h], rb = [...b.o, ...b.h];
  for (const p of ra)
    for (const q of rb)
      for (let i = 0; i < p.length; i++) {
        const p1 = p[i]!, p2 = p[(i + 1) % p.length]!;
        for (let k = 0; k < q.length; k++) {
          const q1 = q[k]!, q2 = q[(k + 1) % q.length]!;
          if (Math.min(p1[0], p2[0]) - Math.max(q1[0], q2[0]) >= need || Math.min(q1[0], q2[0]) - Math.max(p1[0], p2[0]) >= need) continue;
          if (Math.min(p1[1], p2[1]) - Math.max(q1[1], q2[1]) >= need || Math.min(q1[1], q2[1]) - Math.max(p1[1], p2[1]) >= need) continue;
          if (crosses(p1, p2, q1, q2) || toSegment(p1, q1, q2) < need || toSegment(q1, p1, p2) < need) return false;
        }
      }
  // no edges near each other: what is left is one part lying wholly in the material of the other
  const within = (p: Ring, s: { o: Ring[]; h: Ring[] }) => s.o.some((o) => inside(p[0]!, o)) && !s.h.some((h) => inside(p[0]!, h));
  return !a.o.some((o) => within(o, b)) && !b.o.some((o) => within(o, a));
}
