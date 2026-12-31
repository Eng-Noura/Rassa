import { describe, expect, it } from "vitest";
import { makeSettings, newSheet, type Group, type Item, type OptResult, type Sheet } from "./engine";
import { arraySelection, fillSheet, pasteClip, toClip } from "./manual-place";

const S = makeSettings({ W: 1000, H: 500, mg: 10, gp: 5, cell: 5, ro: 1 });
const part = (qty: number): Group =>
  ({ id: 1, sn: 1, name: "p", qty, th: 6, material: "St", w: 100, h: 100, area: 10000, outer: [[0, 0], [100, 0], [100, 100], [0, 100]], holes: [] }) as unknown as Group;

function setup(qty: number) {
  const g = part(qty);
  const first: Item = { g, rot: 0, x: 10, y: 10 };
  const sh: Sheet = { ...newSheet(6, "St"), items: [first] };
  const res: OptResult = { sheets: [sh], un: [], skip: [], manual: true };
  return { g, first, sh, res };
}

describe("manual array / paste / fill", () => {
  it("array stops when the pieces run out", () => {
    const { g, first, sh, res } = setup(4);
    const r = arraySelection(res, [g], sh, S, [first], 5, 3);
    expect(sh.items).toHaveLength(4);
    expect(r.stopped).toBe("qty");
  });

  it("array stops at the sheet edge and never overlaps", () => {
    const { g, first, sh, res } = setup(100);
    const r = arraySelection(res, [g], sh, S, [first], 50, 1);
    expect(r.stopped).toBe("room");
    expect(sh.items).toHaveLength(9);
    const xs = sh.items.map((i) => i.x).sort((a, b) => a - b);
    xs.slice(1).forEach((x, i) => expect(x - xs[i]).toBeGreaterThanOrEqual(105));
  });

  it("paste adds nothing when no piece is left", () => {
    const { g, first, sh, res } = setup(1);
    const r = pasteClip(res, [g], sh, S, toClip([first]), [300, 300]);
    expect(r.items).toHaveLength(0);
    expect(r.stopped).toBe("qty");
  });

  it("paste on top of a part moves to a free spot", () => {
    const { g, first, sh, res } = setup(2);
    const r = pasteClip(res, [g], sh, S, toClip([first]), [10, 10]);
    expect(r.items).toHaveLength(1);
    const p = r.items[0];
    expect(Math.max(Math.abs(p.x - 10), Math.abs(p.y - 10))).toBeGreaterThanOrEqual(105);
  });

  it("fill uses every piece that fits", () => {
    const { g, first, sh, res } = setup(12);
    fillSheet(res, [g], sh, S, [first]);
    expect(sh.items).toHaveLength(12);
  });
});
