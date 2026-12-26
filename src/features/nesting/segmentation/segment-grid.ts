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
  const need = (l: number, w: number) => ({ columns: Math.max(1, Math.ceil((x1 - x0) / l - 1e-9)), rows: Math.max(1, Math.ceil((y1 - y0) / w - 1e-9)) });
  const a = need(length, width), b = need(width, length);
  return b.columns * b.rows < a.columns * a.rows ? b : a;
}

export function gridSheets(part: Region, columns: number, rows: number): Sheet[] {
  const [x0, y0, x1, y1] = loopBBox(part.outer);
  const length = (x1 - x0) / columns, width = (y1 - y0) / rows;
  // top row first, so that the numbering reads like the drawing
  return Array.from({ length: columns * rows }, (_, i) => ({ id: `S${i + 1}`, x: x0 + (i % columns) * length, y: y0 + (rows - 1 - Math.floor(i / columns)) * width, length, width }));
}

export const pieceId = (i: number) => `S${String(i + 1).padStart(2, "0")}`;

export function sheetPlan(result: ReturnType<typeof evaluateLayout>, sheets: Sheet[]): Plan {
  // no strip cuts in `input`, so the older planner does not try to re-open this as one of its own plans
  return { valid: true, issues: [], input: { tool: "sheets", sheets }, segments: result.segments.map((s, i) => ({ id: pieceId(i), cut: s.region })) } as unknown as Plan;
}

export interface SnapLine { at: number; label: string }

/** The lines a sheet edge can stick to: the part's edges and middle, its holes' edges and the other sheets' edges. */
export function snapLines(part: Region, others: readonly Sheet[]) {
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
  for (const s of others) { const b = sheetBox(s); box([b.x0, b.y0, b.x1, b.y1], s.id); }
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
