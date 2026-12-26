// Automatic segmentation as equal rectangular cells, and the plan that "Apply" hands to the nest. Pure.
import { loopBBox } from "./geometry";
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
