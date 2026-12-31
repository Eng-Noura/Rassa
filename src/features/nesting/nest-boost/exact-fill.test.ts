import { expect, it } from "vitest";
import { savedCut } from "./cut-length";
import { exactFill } from "./exact-fill";

const part = (w: number, h: number, n: number) => Array.from({ length: n }, () => ({ w, h, keep: true, turn: true }));
const rect = (x: number, y: number, w: number, h: number): [number, number][] => [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];

it.each([
  ["two halves", part(3000, 1500, 2), 1, 2],
  ["four quarters", part(3000, 750, 4), 1, 4],
  ["three thirds", part(2000, 1500, 3), 1, 3],
  ["too short to fill a sheet", part(2999, 1500, 2), 0, 0],
  ["one full sheet is left to the solo rule", part(6000, 1500, 1), 0, 0],
])("%s", (_, parts, sheets, placed) => {
  const found = exactFill(parts, 6000, 1500);
  expect(found.length).toBe(sheets);
  expect(found.flat().length).toBe(placed);
});

it("cuts a shared edge once and never the sheet border", () => {
  const halves = [rect(0, 0, 3000, 1500), rect(3000, 0, 3000, 1500)];
  expect(18000 - savedCut(halves, 6000, 1500)).toBeCloseTo(1500);
  // with a margin and a gap every outline is cut in full
  expect(savedCut([rect(5, 5, 100, 100), rect(110, 5, 100, 100)], 6000, 1500)).toBe(0);
});
