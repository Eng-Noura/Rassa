import { describe, expect, it } from "vitest";
import { bbox, columnSheets, makeSettings, rotList, sides, type Group, type Sheet } from "./engine";
import { partsClear } from "./exact-rect";

// a plate with one end cut at a slant, like the ones that were nested in drifting zigzags
const part: Group = { id: 1, sn: 1, name: "p", qty: 780, th: 15, material: "", outer: [[0, 0], [100, 0], [100, 30], [30, 30]], holes: [], w: 100, h: 30, area: 2550, per: 250 };
const S = makeSettings({ W: 6000, H: 1500, mg: 5, gp: 8, cell: 5, ro: 1 });
const count = (list: Sheet[]) => list.reduce((s, x) => s + x.items.length, 0);
const length = (sh: Sheet) => bbox(sh.items.flatMap((it) => sides(it).o))[2];

describe("columnSheets", () => {
  const out = columnSheets(S, Array<Group>(780).fill(part), rotList(1))!;
  it("places every part, inside the margins and the spacing apart", () => {
    expect(count(out)).toBe(780);
    for (const sh of out) {
      const all = sh.items.map(sides);
      all.forEach((a, i) => {
        const b = bbox(a.o);
        expect(Math.min(b[0], b[1])).toBeGreaterThanOrEqual(S.mg - 0.01);
        expect(b[2]).toBeLessThanOrEqual(S.W - S.mg + 0.01);
        expect(b[3]).toBeLessThanOrEqual(S.H - S.mg + 0.01);
        expect(all.slice(i + 1).every((c) => partsClear(a, c, S.gp))).toBe(true);
      });
    }
  });
  it("fits the slanted ends into each other, so it is shorter than boxes side by side", () => {
    const boxes = Math.ceil(780 / Math.floor((1490 + 8) / 38)) * 108;
    expect(out).toHaveLength(1);
    expect(length(out[0]!)).toBeLessThan(boxes);
    console.log("columns:", Math.round(length(out[0]!)), "mm, boxes:", boxes, "mm");
  });
  it("leaves mixed parts and rectangles to the normal engine", () => {
    expect(columnSheets(S, [part, { ...part, id: 2 }], [0])).toBeNull();
  });
});
