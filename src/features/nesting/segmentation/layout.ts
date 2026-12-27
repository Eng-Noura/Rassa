// Segmentation core (Stage 3A): Segment = Part ∩ Sheet, exact lines and arcs. Sheets are placed by hand or by
// "fill part". A sheet may reach beyond the part. Pure; joint allowances are not applied here yet.
import { clipRegionToBox, loopBBox, regionArea } from "./geometry";
import type { Region } from "./types";

/** Lower-left corner and size in mm; `turned` swaps length and width (90°). */
export interface Sheet { id: string; x: number; y: number; length: number; width: number; turned?: boolean }
export interface Segment { id: string; sheetId: string; region: Region; length: number; width: number; areaMm2: number }

/** mm²: anything smaller is rounding noise */
const NOISE = 1;

export const sheetBox = (s: Sheet) => ({ x0: s.x, y0: s.y, x1: s.x + (s.turned ? s.width : s.length), y1: s.y + (s.turned ? s.length : s.width) });

// a sheet edge at or beyond the part's own edge cuts nothing, so it is left out: cutting on an outline edge would shift it
function inside(region: Region, x0: number, y0: number, x1: number, y1: number): Region[] {
  const [px0, py0, px1, py1] = loopBBox(region.outer);
  if (x1 <= px0 || x0 >= px1 || y1 <= py0 || y0 >= py1) return [];
  return clipRegionToBox(region, { x0: x0 > px0 ? x0 : undefined, y0: y0 > py0 ? y0 : undefined, x1: x1 < px1 ? x1 : undefined, y1: y1 < py1 ? y1 : undefined }).pieces;
}
const total = (pieces: Region[]) => pieces.reduce((a, r) => a + regionArea(r), 0);

export function evaluateLayout(part: Region, sheets: readonly Sheet[]) {
  // disconnected pieces of one sheet are separate segments
  const segments: Segment[] = sheets.flatMap((s) => {
    const b = sheetBox(s);
    return inside(part, b.x0, b.y0, b.x1, b.y1).filter((r) => regionArea(r) > NOISE).map((region, i) => {
      const [x0, y0, x1, y1] = loopBBox(region.outer);
      return { id: `${s.id}-${i + 1}`, sheetId: s.id, region, length: Math.max(x1 - x0, y1 - y0), width: Math.min(x1 - x0, y1 - y0), areaMm2: regionArea(region) };
    });
  });

  const overlaps: { a: string; b: string; areaMm2: number }[] = [];
  sheets.forEach((s, i) => {
    for (const t of sheets.slice(i + 1)) {
      const p = sheetBox(s), q = sheetBox(t);
      const x0 = Math.max(p.x0, q.x0), y0 = Math.max(p.y0, q.y0), x1 = Math.min(p.x1, q.x1), y1 = Math.min(p.y1, q.y1);
      if (x1 <= x0 || y1 <= y0) continue;
      const areaMm2 = total(inside(part, x0, y0, x1, y1));
      if (areaMm2 > NOISE) overlaps.push({ a: s.id, b: t.id, areaMm2 });
    }
  });

  // covered area counts a place once: walk the cells cut out by all sheet edges
  const boxes = sheets.map(sheetBox);
  const edges = (v: number[]) => [...new Set(v)].sort((a, b) => a - b);
  const xs = edges(boxes.flatMap((b) => [b.x0, b.x1])), ys = edges(boxes.flatMap((b) => [b.y0, b.y1]));
  let coveredMm2 = 0;
  for (let i = 0; i + 1 < xs.length; i++) {
    for (let j = 0; j + 1 < ys.length; j++) {
      const cx = (xs[i] + xs[i + 1]) / 2, cy = (ys[j] + ys[j + 1]) / 2;
      if (boxes.some((b) => cx > b.x0 && cx < b.x1 && cy > b.y0 && cy < b.y1)) coveredMm2 += total(inside(part, xs[i], ys[j], xs[i + 1], ys[j + 1]));
    }
  }
  const partMm2 = regionArea(part);
  const uncoveredMm2 = Math.max(0, partMm2 - coveredMm2);
  return { segments, overlaps, partMm2, coveredMm2, uncoveredMm2, coveredPercent: (coveredMm2 / partMm2) * 100, canGenerate: segments.length > 0 && !overlaps.length, needsConfirmation: uncoveredMm2 > NOISE };
}

/** Independent copies of `sheet` side by side from the part's lower-left corner; cells that miss the part are skipped. */
export function fillPart(part: Region, sheet: Sheet): Sheet[] {
  const [x0, y0, x1, y1] = loopBBox(part.outer);
  const b = sheetBox(sheet), w = b.x1 - b.x0, h = b.y1 - b.y0;
  if (!(w > 0 && h > 0)) return [];
  const columns = Math.ceil((x1 - x0) / w - 1e-9), rows = Math.ceil((y1 - y0) / h - 1e-9);
  if (columns * rows > 500) throw new Error("The sheet is too small for this part: more than 500 sheets.");
  const out: Sheet[] = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < columns; c++) {
      const next = { ...sheet, id: `S${out.length + 1}`, x: x0 + c * w, y: y0 + r * h };
      if (total(inside(part, next.x, next.y, next.x + w, next.y + h)) > NOISE) out.push(next);
    }
  }
  return out;
}
