import { describe, expect, it } from "vitest";
import { mapPartInput } from "@/server/calc/part-input-map";
import { collectPartListPlates } from "../nest-boost/part-list-plates";
import { expandRemoval, patchGroup } from "./commit";
import { confirmCone, coneUnconfirmed } from "./cone-segments";

const part = {
  id: "c1", itemNo: 1, description: "Cone", partType: "CONE", qty: 2, thicknessMm: 5, material: "S235JR", dxf: null,
  geometry: { d1: 2, d2: 1, height: 3, around: 4, along: 3 }, areaFormula: null,
};
const nest = () => collectPartListPlates([{ drawingNumber: "D", parts: [part] }] as never, { wanted: null, seen: new Set(), cnt: { id: 1, sn: 0 } as never, units: "1", groups: [] });
const input = (geometry: object) => ({ partType: "CONE", thicknessMm: 5, qty: 2, description: "Cone", drawingId: "d", itemNo: 1, side: "EXTERNAL", paintSides: 2, geometry }) as never;

describe("a split cone is one part with pieces", () => {
  it("keeps the split with the part, and nothing extra for a whole cone", () => {
    expect(mapPartInput(input(part.geometry))).toMatchObject({ partType: "CONE", geometry: { source: "SHAPE", shapeParams: { coneSplit: { around: 4, along: 3 } } } });
    expect("geometry" in mapPartInput(input({ d1: 2, d2: 1, height: 3 }))).toBe(false);
    expect("geometry" in mapPartInput(input({ d1: 2, d2: 1, height: 3, around: 1, along: 1 }))).toBe(false);
  });
  it("arrives in the nest as one row that is not nestable until confirmed", async () => {
    const { groups } = await nest();
    expect(groups).toHaveLength(1);
    expect(groups[0].partId).toBe("c1");
    expect(coneUnconfirmed(groups[0])).toBe(true);
  });
  it("adds one row per band, follows the cone's quantity and is removed with it", async () => {
    const { groups } = await nest();
    const counters = { id: 10, sn: 1 };
    const done = confirmCone(groups, groups[0].id, counters as never);
    expect(done.slice(1).map((c) => c.qty)).toEqual([8, 8, 8]);
    expect(confirmCone(done, groups[0].id, counters as never)).toBe(done);
    expect(patchGroup(done, groups[0].id, { qty: 5 }).slice(1).map((c) => c.qty)).toEqual([20, 20, 20]);
    expect(expandRemoval(done, [groups[0].id]).ids).toHaveLength(4);
  });
});
