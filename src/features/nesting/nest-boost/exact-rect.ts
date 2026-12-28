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
