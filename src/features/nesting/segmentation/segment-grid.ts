// Automatic segmentation as equal rectangular cells, and the plan that "Apply" hands to the nest. Pure.
import { alignRegion } from "./convert";
import { splitRegionsRadial } from "./free-cut";
import { loopBBox, regionArea } from "./geometry";
import { sheetBox } from "./layout";
import type { Sheet } from "./layout";
import type { Plan } from "./planner";
import type { Region } from "./types";
import type { evaluateLayout } from "./layout";

/** Fewest columns × rows of the sheet (either way round) that cover the part. */
export function neededCells(part: Region, length: number, width: number) {
  const [x0, y0, x1, y1] = loopBBox(part.outer);
  const need = (l: number, w: number) => ({ length: l, width: w, columns: Math.max(1, Math.ceil((x1 - x0) / l - 1e-9)), rows: Math.max(1, Math.ceil((y1 - y0) / w - 1e-9)) });
  const a = need(length, width), b = need(width, length);
  return b.columns * b.rows < a.columns * a.rows ? b : a;
}

/**
 * Whole sheets from the top left, with what is left over in the last column and the bottom row. A count other than the
 * one the sheet needs splits that direction into equal pieces instead.
 */
export function gridSheets(part: Region, columns: number, rows: number, sheet: { length: number; width: number }): Sheet[] {
  const [x0, y0, x1, y1] = loopBBox(part.outer);
  const cuts = (total: number, count: number, full: number) => {
    const step = count === Math.max(1, Math.ceil(total / full - 1e-9)) ? full : total / count;
    return Array.from({ length: count }, (_, i) => ({ from: i * step, size: Math.min(step, total - i * step) }));
  };
  // top row first, so that the numbering reads like the drawing
  return cuts(y1 - y0, rows, sheet.width).flatMap((r, row) =>
    cuts(x1 - x0, columns, sheet.length).map((c, col) => ({ id: `S${row * columns + col + 1}`, x: x0 + c.from, y: y1 - r.from - r.size, length: c.size, width: r.size })),
  );
}

export const pieceId = (i: number) => `S${String(i + 1).padStart(2, "0")}`;

export function sheetPlan(result: ReturnType<typeof evaluateLayout>, sheets: Sheet[]): Plan {
  // no strip cuts in `input`, so the older planner does not try to re-open this as one of its own plans
  return { valid: true, issues: [], input: { tool: "sheets", sheets }, segments: result.segments.map((s, i) => ({ id: pieceId(i), cut: s.region })) } as unknown as Plan;
}

export interface SnapLine { at: number; label: string }

/** The lines a sheet edge can stick to: the part's edges and middle, its holes' edges and the other sheets' edges. */
export function snapLines(part: Region, others: readonly Sheet[], overlap = 0) {
  const x: SnapLine[] = [], y: SnapLine[] = [];
  const box = ([x0, y0, x1, y1]: number[], name: string) => {
    x.push({ at: x0, label: `${name} start` }, { at: x1, label: `${name} end` });
    y.push({ at: y0, label: `${name} bottom` }, { at: y1, label: `${name} top` });
  };
  const outer = loopBBox(part.outer);
  box(outer, "Part");
  x.push({ at: (outer[0] + outer[2]) / 2, label: "Part middle" });
  y.push({ at: (outer[1] + outer[3]) / 2, label: "Part middle" });
  part.holes.forEach((h, i) => box(loopBBox(h), `Hole ${i + 1}`));
  for (const s of others) {
    const b = sheetBox(s);
    box([b.x0, b.y0, b.x1, b.y1], s.id);
    if (overlap > 0) {
      x.push({ at: b.x0 + overlap, label: `${s.id} overlap` }, { at: b.x1 - overlap, label: `${s.id} overlap` });
      y.push({ at: b.y0 + overlap, label: `${s.id} overlap` }, { at: b.y1 - overlap, label: `${s.id} overlap` });
    }
  }
  return { x, y };
}

// either edge of the sheet may stick; the nearest line wins, and at equal distance the first one (the part's)
function nearest(start: number, size: number, lines: SnapLine[], tol: number) {
  let best: { move: number; line: SnapLine } | null = null;
  for (const line of lines) for (const edge of [start, start + size]) {
    const move = line.at - edge;
    if (Math.abs(move) <= tol && (!best || Math.abs(move) < Math.abs(best.move) - 1e-6)) best = { move, line };
  }
  return best;
}

/** `sheet` with its corner moved onto any line within `tol`; `gx` / `gy` say what it stuck to. */
export function snapSheet(sheet: Sheet, lines: ReturnType<typeof snapLines>, tol: number) {
  const b = sheetBox(sheet);
  const sx = nearest(b.x0, b.x1 - b.x0, lines.x, tol), sy = nearest(b.y0, b.y1 - b.y0, lines.y, tol);
  return { x: sheet.x + (sx?.move ?? 0), y: sheet.y + (sy?.move ?? 0), gx: sx?.line, gy: sy?.line };
}

/** The centre of a part whose outline is one full circle (disc, flange, ring), else null. */
export function roundCentre(part: Region): [number, number] | null {
  const first = part.outer[0]?.arc;
  const round = !!first && part.outer.every((e) => e.arc && Math.hypot(e.arc.c[0] - first.c[0], e.arc.c[1] - first.c[1]) < 0.01 && Math.abs(e.arc.r - first.r) < 0.01);
  return round ? [first.c[0], first.c[1]] : null;
}

// turn the cuts so that they miss bolt holes; the central bore is crossed by every cut and does not count
function startAngle(part: Region, centre: [number, number], count: number) {
  const holes = part.holes.map((h) => {
    const [x0, y0, x1, y1] = loopBBox(h);
    const dx = (x0 + x1) / 2 - centre[0], dy = (y0 + y1) / 2 - centre[1];
    return { d: Math.hypot(dx, dy), r: Math.max(x1 - x0, y1 - y0) / 2, a: (Math.atan2(dy, dx) * 180) / Math.PI };
  }).filter((h) => h.d > h.r);
  const step = 360 / count;
  const hits = (start: number) => holes.filter((h) => {
    const off = (((h.a - start) % step) + step) % step;
    return Math.min(off, step - off) <= (Math.asin(h.r / h.d) * 180) / Math.PI;
  }).length;
  const tries = Array.from({ length: 24 }, (_, k) => 90 + (k * step) / 24);
  return tries.reduce((best, a) => (hits(a) < hits(best) ? a : best), tries[0]);
}

/** `count` equal sectors around the centre, in the same shape as `evaluateLayout` gives. */
export function radialLayout(part: Region, centre: [number, number], count: number): ReturnType<typeof evaluateLayout> {
  const [x0, y0, x1, y1] = loopBBox(part.outer);
  const split = splitRegionsRadial([part], { center: centre, count, startDeg: startAngle(part, centre, count) }, 2 * Math.hypot(x1 - x0, y1 - y0) + 10);
  const segments = split.parts[0].pieces.map((region, i) => {
    const [a, b, c, d] = loopBBox(alignRegion(region).outer);
    return { id: `S${i + 1}`, sheetId: `S${i + 1}`, region, length: Math.max(c - a, d - b), width: Math.min(c - a, d - b), areaMm2: regionArea(region) };
  });
  const partMm2 = regionArea(part), coveredMm2 = segments.reduce((sum, s) => sum + s.areaMm2, 0), uncoveredMm2 = Math.max(0, partMm2 - coveredMm2);
  return { segments, overlaps: [], partMm2, coveredMm2, uncoveredMm2, coveredPercent: (coveredMm2 / partMm2) * 100, canGenerate: segments.length > 0, needsConfirmation: uncoveredMm2 > 1 };
}

/** The fewest equal sectors that all fit a length × width sheet, or null when even 72 do not. */
export function fewestSectors(part: Region, centre: [number, number], length: number, width: number): number | null {
  const long = Math.max(length, width), short = Math.min(length, width);
  for (let n = 2; n <= 72; n++) if (radialLayout(part, centre, n).segments.every((s) => s.length <= long + 0.5 && s.width <= short + 0.5)) return n;
  return null;
}

export interface Weld { distance: number; gap: number; overlap: number }

// covering sizes along one direction; a piece after a seam leaves room for the overlap (less the gap) it also carries
function run(total: number, full: number, first: number, extra: number, distance: number) {
  const sizes = [Math.min(first, total)];
  for (let left = total - sizes[0]; left > 1e-6; left -= sizes[sizes.length - 1]) sizes.push(Math.min(full - extra, left));
  const n = sizes.length, short = distance - sizes[n - 1];
  if (n > 1 && short > 0) { sizes[n - 2] -= short; sizes[n - 1] = distance; }
  return sizes;
}

const joints = (sizes: number[]) => sizes.slice(0, -1).map((_, i) => sizes.slice(0, i + 1).reduce((a, b) => a + b, 0));

/**
 * Whole sheets first, with the cross seams of neighbouring rows at least `distance` apart and no piece narrower than
 * that. `counts` (typed by the user) splits into equal pieces instead. `failed`: the seams could not be kept apart.
 */
export function weldSheets(part: Region, sheet: { length: number; width: number }, weld: Weld, counts?: { columns: number; rows: number }) {
  const [x0, y0, x1, y1] = loopBBox(part.outer);
  const L = x1 - x0, W = y1 - y0, extra = weld.overlap - weld.gap;
  if (sheet.length - extra <= 0 || sheet.width - extra <= 0) return { sheets: [] as Sheet[], failed: false };
  const equal = (total: number, n: number) => Array.from({ length: n }, () => total / n);
  const heights = counts ? equal(W, counts.rows) : run(W, sheet.width, sheet.width, extra, weld.distance);
  const base = counts ? equal(L, counts.columns) : run(L, sheet.length, sheet.length, extra, weld.distance);

  let shifted = base, failed = false;
  if (!counts && weld.distance > 0 && heights.length > 1 && base.length > 1) {
    const taken = joints(base);
    let best: number[] | null = null;
    for (let first = sheet.length; first >= Math.max(weld.distance, 1); first -= 10) {
      const sizes = run(L, sheet.length, first, extra, weld.distance);
      if (sizes.every((v) => v >= weld.distance - 0.5) && joints(sizes).every((j) => taken.every((t) => Math.abs(j - t) >= weld.distance - 0.5)) && (!best || sizes.length < best.length)) best = sizes;
    }
    if (best) shifted = best;
    else failed = true;
  }

  const sheets: Sheet[] = [];
  let top = y1;
  heights.forEach((width, row) => {
    let x = x0;
    for (const length of row % 2 ? shifted : base) {
      sheets.push({ id: `S${sheets.length + 1}`, x, y: top - width, length, width });
      x += length;
    }
    top -= width;
  });
  return { sheets, failed };
}

/** The pieces as they are cut: each reaches back over the seam on its left and above by the overlap, less the gap. */
export function weldPieces(part: Region, sheets: Sheet[], weld: Weld, layout: typeof evaluateLayout) {
  const [x0, , , y1] = loopBBox(part.outer);
  const extra = weld.overlap - weld.gap;
  return sheets.flatMap((s) => {
    const left = s.x > x0 + 0.5 ? extra : 0, up = s.y + s.width < y1 - 0.5 ? extra : 0;
    return layout(part, [{ ...s, x: s.x - left, length: s.length + left, width: s.width + up }]).segments;
  });
}

/**
 * The dimensions between `sheet` and each neighbour: positive is an overlap, negative a gap. `move` gives the sheet's
 * new position for a typed value.
 */
export function neighbours(sheet: Sheet, others: readonly Sheet[]) {
  const a = sheetBox(sheet);
  return others.flatMap((other) => {
    const b = sheetBox(other);
    return (["x", "y"] as const).flatMap((axis) => {
      const [a0, a1, b0, b1] = axis === "x" ? [a.x0, a.x1, b.x0, b.x1] : [a.y0, a.y1, b.y0, b.y1];
      const across = axis === "x" ? Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0) : Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0);
      const after = a0 + a1 >= b0 + b1;
      const value = after ? b1 - a0 : a1 - b0;
      if (across <= 0 || Math.abs(value) > Math.min(a1 - a0, b1 - b0) / 2) return [];
      const move = (next: number) => ({ [axis]: after ? b1 - next : b0 + next - (a1 - a0) });
      return [{ id: other.id, axis, value, move }];
    });
  });
}

/** How deep two sheets ride over each other: the smaller side of their intersection, 0 when they only touch. */
export function overlapDepth(one: Sheet, two: Sheet) {
  const a = sheetBox(one), b = sheetBox(two);
  return Math.max(0, Math.min(Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0), Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0)));
}
