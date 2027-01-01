import { beforeAll, describe, expect, it } from "vitest";
import { bbox, makeSettings, moveTo, newSheet, setCellCanvasFactory, sides, startPick, type Group, type Item, type Pt } from "./engine";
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

  it("may leave the sheet (red) and can reach a clear spot beyond a part", () => {
    const { a, sel } = setup();
    moveTo(sel, S, 700, 100);
    expect(Math.abs(a.x - 700)).toBeLessThanOrEqual(5);
    moveTo(sel, S, -200, 100);
    expect(Math.abs(a.x + 200)).toBeLessThanOrEqual(5);
    expect(sel.bad).toBe(true);
  });
});
