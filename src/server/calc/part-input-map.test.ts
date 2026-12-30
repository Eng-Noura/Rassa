import { describe, it, expect } from "vitest";
import { mapPartInput } from "./part-input-map";
import { takeoffPartSchema } from "../validators/takeoff";
import { PartCreateSchema, SectionInputSchema } from "../validators/part-model";

const base = { drawingId: "d", itemNo: 1, description: "x", qty: 2 };
const map = (o: object) => mapPartInput(takeoffPartSchema.parse({ ...base, ...o }));

function check(m: ReturnType<typeof map>) {
  const props = "section" in m ? { ...m.props, sectionId: "s", sectionCategory: SectionInputSchema.parse(m.section).category } : m.props;
  return PartCreateSchema.safeParse({ ...m.common, partType: m.partType, props }).success;
}

describe("mapPartInput", () => {
  it("plate: metres to mm, long side first, cut-out kept", () => {
    const m = map({ partType: "PLATE", thicknessMm: 10, geometry: { width: 2, length: 1, cutoffFormula: "0.5*0.2" } });
    expect(m.props).toMatchObject({ lengthMm: 2000, widthMm: 1000, cutoutAreaM2: 0.1 });
    expect(check(m)).toBe(true);
  });
  it("every other type passes the new schema", () => {
    const all = [
      map({ partType: "PLATE", thicknessMm: 6, geometry: { width: 0.06, length: 3, nestAs: "1D" } }),
      map({ partType: "CONE", thicknessMm: 8, geometry: { d1: 1, d2: 0.5, height: 1 } }),
      map({ partType: "PIPE", thicknessMm: 3, geometry: { od: 0.0603, length: 2 } }),
      map({ partType: "HOT_ROLLED", geometry: { profile: "IPE 120", length: 6, weightPerMeter: 10.4 } }),
      map({ partType: "ACCESSORY", geometry: { unit: "pcs" } }),
    ];
    expect(all.map(check)).toEqual([true, true, true, true, true]);
  });
  it("refuses what it cannot store yet", () => {
    expect(map({ partType: "PLATE", thicknessMm: 5, geometry: { width: 1, length: 1, nestShape: { kind: "circle", d: 1000 } } })).toMatchObject({ props: { shape: "CIRCLE" }, geometry: { source: "SHAPE" } });
    expect(() => map({ partType: "PLATE", thicknessMm: 5, geometry: { width: 1, length: 1 }, areaFormula: "2" })).toThrow("PLATE_AREA_OUTSIDE");
  });
  it("keeps a typed plate area as a cut-out", () => {
    expect(map({ partType: "PLATE", thicknessMm: 5, geometry: { width: 0.5, length: 1 }, areaFormula: "0.4" }).props).toMatchObject({ cutoutAreaM2: 0.1 });
  });
});

it("works out a branch plate from the typed sizes", async () => {
  const { mapPartInput } = await import("./part-input-map");
  const form = { od: "508", thk: "8", branchOd: "219.1", branchThk: "8.18", length: "300", mainLength: "1000", angle: "90", offset: "0", connection: "saddle" };
  const out = mapPartInput({ drawingId: "d", itemNo: 1, description: "b", qty: 1, side: "EXTERNAL", paintSides: 2, partType: "PLATE", thicknessMm: 8, geometry: { length: 1, width: 1, branch: { form, piece: "main" } } } as never);
  expect("geometry" in out && out.geometry && "holes" in out.geometry && out.geometry.holes).toHaveLength(1);
});
