import { beforeAll, describe, expect, it } from "vitest";
import { bbox, effS, isBad, makeSettings, setCellCanvasFactory, sides, startPick, tidyRectangles, type Group, type Pt, type Sheet } from "./engine";
import { boxesClear, isRect } from "./exact-rect";
import { fakeCanvasFactory } from "./fake-canvas";

const rect = (w: number, h: number): Pt[] => [[0, 0], [w, 0], [w, h], [0, h]];
const grp = (id: number, w: number, h: number): Group => ({
  id, sn: id, name: `p${id}`, qty: 1, th: 5, material: "st37", outer: rect(w, h), holes: [], w, h, area: w * h, per: 2 * (w + h),
});
const settings = (gp: number, cell = 5) => makeSettings({ W: 6000, H: 1500, mg: 5, gp, cell, ro: 2 });
const ROTS = [0, 90, 180, 270];

beforeAll(() => setCellCanvasFactory(fakeCanvasFactory));

/** Every pair is at least the spacing apart and every part is inside the margins, measured on the real outlines. */
function check(sheets: Sheet[], S: ReturnType<typeof settings>) {
  for (const sh of sheets) {
    const boxes = sh.items.map((it) => bbox(sides(it).o));
    boxes.forEach((a, i) => {
      expect(a[0]).toBeGreaterThanOrEqual(S.mg - 0.001);
      expect(a[1]).toBeGreaterThanOrEqual(S.mg - 0.001);
      expect(a[2]).toBeLessThanOrEqual(S.W - S.mg + 0.001);
      expect(a[3]).toBeLessThanOrEqual(S.H - S.mg + 0.001);
      boxes.slice(i + 1).forEach((b) => expect(boxesClear(a, b, S.gp)).toBe(true));
    });
    // manual editing agrees: nothing the optimiser placed is drawn red
    sh.items.forEach((it, i) => expect(isBad(startPick(sh, i, it, [it.x, it.y]), effS(sh, S))).toBe(false));
  }
}

describe("rectangles are placed to the millimetre", () => {
  it("fits 8 × 1492×742 on one 6000×1500 sheet (the 5 mm grid needed two)", () => {
    const S = settings(5);
    const sheets = tidyRectangles(S, Array.from({ length: 8 }, () => grp(1, 1492, 742)), ROTS)!;
    expect(sheets).toHaveLength(1);
    check(sheets, S);
  });
  it("uses the whole width when the sizes add up exactly, also with fractions of a millimetre", () => {
    const S = settings(2.5);
    const w = (5990 - 3 * 2.5) / 4;
    const sheets = tidyRectangles(S, Array.from({ length: 4 }, () => grp(1, w, 1490)), [0])!;
    expect(sheets).toHaveLength(1);
    check(sheets, S);
  });
  it("lets parts touch when the spacing is 0", () => {
    const S = settings(0);
    const sheets = tidyRectangles(S, Array.from({ length: 4 }, () => grp(1, 1497.5, 1490)), [0])!;
    expect(sheets).toHaveLength(1);
    check(sheets, S);
  });
  it("still refuses what does not fit", () => {
    expect(tidyRectangles(settings(5), [grp(1, 5991, 100)], [0])).toBeNull();
    expect(tidyRectangles(settings(5), Array.from({ length: 2 }, () => grp(1, 2994, 1490)), [0])).toHaveLength(2);
  });
  it("only treats a true rectangle at a quarter turn this way", () => {
    expect(isRect(grp(1, 100, 50), 90)).toBe(true);
    expect(isRect(grp(1, 100, 50), 45)).toBe(false);
    expect(isRect({ ...grp(1, 100, 50), holes: [rect(5, 5)] }, 0)).toBe(false);
  });
});
