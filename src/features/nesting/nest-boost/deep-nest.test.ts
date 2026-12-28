import { beforeAll, describe, expect, it } from "vitest";
import { deepNest, type StripSolver } from "./deep-nest";
import { bbox, makeSettings, setCellCanvasFactory, sides, type Group, type OptResult, type Pt, type Sheet } from "./engine";
import { partsClear } from "./exact-rect";
import { fakeCanvasFactory } from "./fake-canvas";

beforeAll(() => setCellCanvasFactory(fakeCanvasFactory));

const S = makeSettings({ W: 1000, H: 500, mg: 5, gp: 5, cell: 5, ro: 2 });
const tri: Pt[] = [[0, 0], [200, 0], [0, 200]];
const g: Group = { id: 1, sn: 1, name: "t", qty: 4, th: 5, material: "st37", outer: tri, holes: [], w: 200, h: 200, area: 20000, per: 0 };
const sheet = (xs: number[]): Sheet => ({ items: xs.map((x) => ({ g, rot: 0, x, y: 5 })), th: 5, material: "st37", used: 0 });
const nest = (): OptResult => ({ sheets: [sheet([5, 400]), sheet([5, 400])], un: [], skip: [] });
const run = (res: OptResult, solve: StripSolver, shouldStop = () => false) => deepNest(res, { S, groups: [g], solve, shouldStop });

/** Lays the asked parts side by side `pitch` apart, in the strip's coordinates (which keep the gap from their edges). */
const row = (pitch: number): StripSolver => async (json) => {
  const { items, min_item_separation: gap } = JSON.parse(json) as { items: { id: number; demand: number }[]; min_item_separation: number };
  let n = 0;
  const placed_items = items.flatMap((it) => Array.from({ length: it.demand }, () => ({ item_id: it.id, transformation: { rotation: 0, translation: [gap + pitch * n++, gap] } })));
  return JSON.stringify({ layout: { placed_items } });
};

describe("strong optimise", () => {
  it("takes the new sheets when there are fewer, placed inside the margins and apart", async () => {
    const out = await run(nest(), row(205));
    expect([out.before, out.after, out.improved]).toEqual([2, 1, 1]);
    const [only] = out.result.sheets;
    expect(only!.items).toHaveLength(4);
    expect(bbox(sides(only!.items[0]!).o)).toEqual([5, 5, 205, 205]);
    expect(only!.items.every((a, i) => only!.items.slice(i + 1).every((b) => partsClear(sides(a), sides(b), 5)))).toBe(true);
  });
  it("keeps the nest when the solver's parts come closer than the spacing", async () => {
    const res = nest();
    const out = await run(res, row(202));
    expect(out.improved).toBe(0);
    expect(out.result.sheets).toEqual(res.sheets);
  });
  it("keeps the nest when the solver fails or Stop is pressed", async () => {
    const res = nest();
    const failed = await run(res, async () => Promise.reject(new Error("bad outline")));
    expect([failed.error, failed.result.sheets]).toEqual(["bad outline", res.sheets]);
    expect((await run(res, row(205), () => true)).result.sheets).toEqual(res.sheets);
  });
});

describe("true clearance", () => {
  const sq = (x: number, y: number, s: number): [number, number][] => [[x, y], [x + s, y], [x + s, y + s], [x, y + s]];
  const part = (o: [number, number][], h: [number, number][][] = []) => ({ o: [o], h });
  it("measures the gap, sees overlap and containment, and allows a part inside a hole", () => {
    expect(partsClear(part(sq(0, 0, 10)), part(sq(15, 0, 10)), 5)).toBe(true);
    expect(partsClear(part(sq(0, 0, 10)), part(sq(14, 0, 10)), 5)).toBe(false);
    expect(partsClear(part(sq(0, 0, 10)), part(sq(0, 0, 10)), 5)).toBe(false);
    expect(partsClear(part(sq(0, 0, 100)), part(sq(40, 40, 10)), 5)).toBe(false);
    expect(partsClear(part(sq(0, 0, 100), [sq(20, 20, 60)]), part(sq(40, 40, 10)), 5)).toBe(true);
  });
});
