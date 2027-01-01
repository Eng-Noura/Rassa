import { beforeAll, describe, expect, it } from "vitest";
import { alignParts, bbox, canDrop, sheetStats, followPointer, rotate, isParked, makeSettings, minSheetSize, moveGroup, moveTo, newSheet, removeParked, setCellCanvasFactory, sides, startGroupDrag, startPick, type Group, type Item, type MultiSel, type Pt } from "./engine";
import { fakeCanvasFactory } from "./fake-canvas";

beforeAll(() => setCellCanvasFactory(fakeCanvasFactory));

const S = makeSettings({ W: 1000, H: 500, mg: 5, gp: 5, cell: 5, ro: 2 });
const rect: Pt[] = [[0, 0], [100, 0], [100, 50], [0, 50]];
const g: Group = { id: 0, sn: 1, name: "p", qty: 2, th: 10, material: "S235", outer: rect, holes: [], w: 100, h: 50, area: 5000, per: 300 };

describe("manual workspace drag", () => {
  const setup = () => {
    const sh = newSheet(10, "S235");
    const a: Item = { g, rot: 0, x: 100, y: 100 };
    const b: Item = { g, rot: 0, x: 400, y: 100 };
    sh.items.push(a, b);
    return { a, b, sel: { ...startPick(sh, 0, a, [100, 100]), free: true } };
  };

  it("stops at a placed part with the spacing kept", () => {
    const { a, b, sel } = setup();
    moveTo(sel, S, 420, 100);
    const gap = bbox(sides(b).o)[0] - bbox(sides(a).o)[2];
    expect(gap).toBeGreaterThanOrEqual(5 - 0.01);
    expect(gap).toBeLessThan(15);
    expect(sel.bad).toBe(false);
  });

  it("stops at the sheet edges, keeping the margin", () => {
    const { a, sel } = setup();
    for (const [x, y] of [[-500, 100], [100, -500], [100, 900]]) {
      moveTo(sel, S, x, y);
      const bb = bbox(sides(a).o);
      expect(bb[0]).toBeGreaterThanOrEqual(5 - 0.01);
      expect(bb[1]).toBeGreaterThanOrEqual(5 - 0.01);
      expect(bb[3]).toBeLessThanOrEqual(495 + 0.01);
      expect(sel.bad).toBe(false);
    }
  });

  it("can reach a clear spot beyond a part", () => {
    const { a, sel } = setup();
    moveTo(sel, S, 700, 100);
    expect(Math.abs(a.x - 700)).toBeLessThanOrEqual(5);
  });
});

describe("parking beside the sheet", () => {
  it("can be left off the sheet, isn't counted in the sheet size, and returns to the list", () => {
    const sh = newSheet(10, "S235");
    const a: Item = { g, rot: 0, x: 100, y: 100 };
    sh.items.push(a);
    const sel = { ...startPick(sh, 0, a, [100, 100]), free: true };
    sel.pm = [100, -100]; // the pointer is off the sheet
    moveTo(sel, S, 100, -100);
    expect(isParked(sh, S, a)).toBe(true);
    expect(sel.bad).toBe(true);
    expect(canDrop(sel, S)).toBe(true);
    expect(minSheetSize(sh, S).w).toBeLessThan(50);
    expect(removeParked({ sheets: [sh], un: [], skip: [] }, S)).toBe(true);
    expect(sh.items).toHaveLength(0);
  });

  it("moves a whole group off the sheet and back", () => {
    const sh = newSheet(10, "S235");
    const a: Item = { g, rot: 0, x: 100, y: 100 };
    const b: Item = { g, rot: 0, x: 220, y: 100 };
    sh.items.push(a, b);
    const ms = { sh, idx: 0, items: [a, b], free: true } as MultiSel;
    startGroupDrag(ms, S, [150, 120]);
    moveGroup(ms, S, 0, -250);
    expect(isParked(sh, S, a) && isParked(sh, S, b)).toBe(true);
    expect(ms.drag?.bad).toBe(false);
    ms.drag = undefined;
    startGroupDrag(ms, S, [150, -130]);
    moveGroup(ms, S, 0, 250);
    expect(isParked(sh, S, a) || isParked(sh, S, b)).toBe(false);
    expect(ms.drag!.bad).toBe(false);
  });
});

describe("turning a held part", () => {
  it("comes back centred on the pointer", () => {
    const sh = newSheet(10, "S235");
    const a: Item = { g, rot: 0, x: 300, y: 200 };
    sh.items.push(a);
    const sel = { ...startPick(sh, 0, a, [305, 205]), free: true }; // held by a corner
    rotate(sel, S, 90);
    sel.pm = [500, 250];
    followPointer(sel, S);
    const bb = bbox(sides(a).o);
    expect(Math.abs((bb[0] + bb[2]) / 2 - 500)).toBeLessThanOrEqual(5);
    expect(Math.abs((bb[1] + bb[3]) / 2 - 250)).toBeLessThanOrEqual(5);
  });
});

describe("sheet statistics", () => {
  it("leave out the parts parked beside the sheet", () => {
    const sh = newSheet(10, "S235");
    sh.items.push({ g, rot: 0, x: 100, y: 100 }, { g, rot: 0, x: 100, y: -200 });
    expect(sheetStats(sh, S)).toMatchObject({ parts: 1, utilization: 1 });
  });
});

describe("align", () => {
  const make = (x: number, y: number): Item => ({ g, rot: 0, x, y });
  it("lines the others up with the first part", () => {
    const sh = newSheet(10, "S235");
    const a = make(100, 100), b = make(400, 223);
    sh.items.push(a, b);
    expect(alignParts(sh, S, [a, b], "bottom")).toBe(0);
    expect(b.y).toBe(100);
    expect(b.x).toBe(400);
  });
  it("stops before covering another part", () => {
    const sh = newSheet(10, "S235");
    const a = make(100, 100), b = make(400, 100);
    sh.items.push(a, b);
    expect(alignParts(sh, S, [a, b], "left")).toBe(1);
    expect(b.x - (a.x + 100)).toBeGreaterThanOrEqual(5 - 0.01);
    expect(b.x - (a.x + 100)).toBeLessThan(11);
  });
});
