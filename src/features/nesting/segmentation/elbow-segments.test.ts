import { describe, expect, it } from "vitest";
import { elbowPlate } from "@/lib/develop/elbow";
import { mapPartInput } from "@/server/calc/part-input-map";
import { collectPartListPlates } from "../nest-boost/part-list-plates";
import { expandRemoval } from "./commit";
import { confirmElbow, elbowUnconfirmed } from "./elbow-segments";

const elbow = { od: 500, radius: 750, angle: 90, gores: 5 };
const spec = { ...elbow, thk: 5 };
const plate = elbowPlate(spec);
const part = {
  id: "p1", itemNo: 1, description: "Elbow", partType: "PLATE", qty: 2, thicknessMm: 5, material: "S235JR", dxf: null,
  geometry: { length: plate.lengthMm / 1000, width: plate.widthMm / 1000, cutoffFormula: null, elbow }, areaFormula: String(plate.netAreaM2),
};
const nest = () => collectPartListPlates([{ drawingNumber: "D", parts: [part] }] as never, { wanted: null, seen: new Set(), cnt: { id: 1, sn: 0 } as never, units: "1", groups: [] });

describe("an elbow is one part with segments", () => {
  it("is stored as one plate with the true area of its segments", () => {
    const r = mapPartInput({ partType: "PLATE", thicknessMm: 5, qty: 2, description: "Elbow", drawingId: "d", itemNo: 1, side: "EXTERNAL", paintSides: 2, geometry: { width: 1, length: 1, elbow } } as never);
    expect(r).toMatchObject({ partType: "PLATE", props: { lengthMm: plate.lengthMm, widthMm: plate.widthMm, shape: "CUSTOM" }, geometry: { shapeParams: { elbow } } });
  });
  it("arrives in the nest as one row that is not nestable until confirmed", async () => {
    const { groups } = await nest();
    expect(groups).toHaveLength(1);
    expect(groups[0].partId).toBe("p1");
    expect(groups[0].seg?.role).toBe("parent");
    expect(elbowUnconfirmed(groups[0])).toBe(true);
  });
  it("adds its segments once, with curved outlines, and removes them with it", async () => {
    const { groups } = await nest();
    const counters = { id: 10, sn: 1 };
    const done = confirmElbow(groups, groups[0].id, counters as never);
    const children = done.slice(1);
    expect(children).toHaveLength(5);
    expect(children.every((c) => c.qty === 2 && c.th === 5 && c.area < c.w * c.h - 1)).toBe(true);
    expect(children.reduce((s, c) => s + c.area, 0) / 1e6).toBeCloseTo(plate.netAreaM2, 5);
    expect(confirmElbow(done, groups[0].id, counters as never)).toBe(done);
    expect(expandRemoval(done, [groups[0].id]).ids).toHaveLength(6);
  });
});
