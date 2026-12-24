import { describe, expect, it } from "vitest";
import { NestingItemCreateSchema, PartCreateSchema, PartGeometrySchema, PartUpdateSchema, SectionInputSchema, normalizePlateDimensions, parseFlatBarDesignation } from "./part-model";

const common = { drawingId: "d1", itemNo: 1, description: "Base plate", quantity: 2 };
const plate = { ...common, partType: "PLATE" as const, props: { lengthMm: 500, widthMm: 300, thicknessMm: 10 } };
const issues = (r: { success: boolean; error?: { issues: { message: string; path: PropertyKey[] }[] } }) => (r.error?.issues ?? []).map((i) => `${i.path.join(".")}: ${i.message}`);

describe("dimension conventions", () => {
  it("every source normalises a plate to Length >= Width", () => {
    expect(normalizePlateDimensions(300, 500)).toEqual({ lengthMm: 500, widthMm: 300 });
    expect(normalizePlateDimensions(500, 300)).toEqual({ lengthMm: 500, widthMm: 300 });
    expect(normalizePlateDimensions(250.12345, 250.12345)).toEqual({ lengthMm: 250.123, widthMm: 250.123 });
  });
  it("flat bar designation is WIDTH x THICKNESS and is never silently swapped", () => {
    expect(parseFlatBarDesignation("FB 60x6")).toEqual({ ok: true, widthMm: 60, thicknessMm: 6 });
    expect(parseFlatBarDesignation("fb100×10")).toEqual({ ok: true, widthMm: 100, thicknessMm: 10 });
    expect(parseFlatBarDesignation("FB 12,5x5")).toEqual({ ok: true, widthMm: 12.5, thicknessMm: 5 });
    const bad = parseFlatBarDesignation("FB 6x60");
    expect(bad.ok).toBe(false);
    if (!bad.ok) expect(bad.error).toMatch(/WIDTH/);
    expect(parseFlatBarDesignation("plate 10").ok).toBe(false);
  });
});

describe("PartCreateSchema", () => {
  it("accepts a plate with defaults", () => {
    const r = PartCreateSchema.safeParse(plate);
    expect(r.success).toBe(true);
    if (r.success) { expect(r.data.unit).toBe("PCS"); expect(r.data.sourceType).toBe("MANUAL"); expect(r.data.paintSides).toBe(2); }
  });
  it("represents every part type", () => {
    const linear = (partType: "HOT_ROLLED" | "FLAT_BAR" | "BAR" | "PIPE", cat: "PROFILE" | "FLAT_BAR" | "BAR" | "PIPE") => ({ ...common, partType, props: { sectionId: "s1", sectionCategory: cat, lengthMm: 6000 } });
    for (const p of [
      plate,
      { ...common, partType: "CONE" as const, props: { bottomDiameterMm: 1000, topDiameterMm: 500, heightMm: 800, thicknessMm: 8 } },
      linear("HOT_ROLLED", "PROFILE"), linear("FLAT_BAR", "FLAT_BAR"), linear("BAR", "BAR"), linear("PIPE", "PIPE"),
      { ...common, partType: "ACCESSORY" as const, quantity: 12.5, unit: "M" as const, props: { standard: "ISO 4017", size: "M16x60", unitWeightKg: 0.1 } },
    ]) expect(PartCreateSchema.safeParse(p).success, JSON.stringify(p)).toBe(true);
  });
  it("rejects invalid dimensions and units", () => {
    expect(issues(PartCreateSchema.safeParse({ ...plate, props: { ...plate.props, lengthMm: -5 } }))).toContain("props.lengthMm: must be greater than 0");
    expect(issues(PartCreateSchema.safeParse({ ...plate, props: { ...plate.props, lengthMm: 0.5 } })).join()).toMatch(/Length is the longest side/);
    expect(issues(PartCreateSchema.safeParse({ ...plate, props: { ...plate.props, lengthMm: 5_000_000 } }))[0]).toMatch(/unreasonably large/);
    expect(issues(PartCreateSchema.safeParse({ ...plate, props: { ...plate.props, widthMm: 100.12345 } }))[0]).toMatch(/3 decimals/);
    expect(PartCreateSchema.safeParse({ ...plate, quantity: 0 }).success).toBe(false);
    expect(PartCreateSchema.safeParse({ ...plate, quantity: 2.5 }).success).toBe(false); // plates are whole pieces
    expect(PartCreateSchema.safeParse({ ...plate, unit: "M" }).success).toBe(false);
    expect(PartCreateSchema.safeParse({ ...plate, paintSides: 3 }).success).toBe(false);
    expect(PartCreateSchema.safeParse({ ...plate, description: "   " }).success).toBe(false);
  });
  it("non-rectangular plates need a gross area, rectangles must not have one", () => {
    expect(PartCreateSchema.safeParse({ ...plate, props: { ...plate.props, shape: "CIRCLE" } }).success).toBe(false);
    expect(PartCreateSchema.safeParse({ ...plate, props: { ...plate.props, shape: "RECTANGLE", grossAreaM2: 0.1 } }).success).toBe(false);
    expect(PartCreateSchema.safeParse({ ...plate, props: { lengthMm: 300, widthMm: 300, thicknessMm: 10, shape: "CIRCLE", grossAreaM2: 0.0707 } }).success).toBe(true);
    expect(PartCreateSchema.safeParse({ ...plate, props: { ...plate.props, cutoutAreaM2: 5 } }).success).toBe(false);
  });
  it("cone: top must be smaller than bottom (0 = pointed)", () => {
    const cone = (top: number) => ({ ...common, partType: "CONE" as const, props: { bottomDiameterMm: 1000, topDiameterMm: top, heightMm: 800, thicknessMm: 8 } });
    expect(PartCreateSchema.safeParse(cone(0)).success).toBe(true);
    expect(PartCreateSchema.safeParse(cone(1000)).success).toBe(false);
  });
  it("a part type and its section category must agree", () => {
    const r = PartCreateSchema.safeParse({ ...common, partType: "HOT_ROLLED", props: { sectionId: "s", sectionCategory: "FLAT_BAR", lengthMm: 6000 } });
    expect(r.success).toBe(false);
  });
  it("geometry is optional and only for PLATE / CONE", () => {
    const g = { source: "MANUAL", outline: [{ x: 0, y: 0 }, { x: 500, y: 0 }, { x: 500, y: 300 }], extentXMm: 500, extentYMm: 300 };
    expect(PartCreateSchema.safeParse({ ...plate, geometry: g }).success).toBe(true);
    expect(PartCreateSchema.safeParse({ ...common, partType: "BAR", props: { sectionId: "s", sectionCategory: "BAR", lengthMm: 1000 }, geometry: g }).success).toBe(false);
  });
});

describe("grain direction and outline orientation", () => {
  const outline = (w: number, h: number) => [{ x: 0, y: 0 }, { x: w, y: 0 }, { x: w, y: h }, { x: 0, y: h }];
  const geom = (x: number, y: number) => ({ source: "DXF" as const, outline: outline(x, y), extentXMm: x, extentYMm: y });

  it("grain is optional: omitted and null both mean unknown; the two known values are accepted; anything else is rejected", () => {
    expect(PartCreateSchema.safeParse(plate).success).toBe(true);
    expect(PartCreateSchema.safeParse({ ...plate, props: { ...plate.props, grainDirection: null } }).success).toBe(true);
    expect(PartCreateSchema.safeParse({ ...plate, props: { ...plate.props, grainDirection: "ALONG_LENGTH" } }).success).toBe(true);
    expect(PartCreateSchema.safeParse({ ...plate, props: { ...plate.props, grainDirection: "ALONG_WIDTH" } }).success).toBe(true);
    expect(PartCreateSchema.safeParse({ ...plate, props: { ...plate.props, grainDirection: "NONE" } }).success).toBe(false);
    expect(PartCreateSchema.safeParse({ ...plate, props: { ...plate.props, grainDirection: "X" } }).success).toBe(false);
    const r = PartCreateSchema.safeParse(plate);
    if (r.success && r.data.partType === "PLATE") expect(r.data.props.grainDirection).toBeUndefined(); // never defaulted to a direction
  });
  it("the same 500 x 300 plate may come with its outline drawn landscape OR portrait (orientation preserved)", () => {
    expect(PartCreateSchema.safeParse({ ...plate, geometry: geom(500, 300) }).success).toBe(true);
    const portrait = PartCreateSchema.safeParse({ ...plate, geometry: geom(300, 500) });
    expect(portrait.success).toBe(true);
    if (portrait.success) expect(portrait.data.geometry?.extentXMm).toBe(300); // not rotated to "X = length"
  });
  it("an outline that does not describe the plate's size is rejected", () => {
    const bad = PartCreateSchema.safeParse({ ...plate, geometry: geom(800, 300) });
    expect(bad.success).toBe(false);
    expect(issues(bad).join()).toMatch(/canonical size 800 x 300, but the plate says 500 x 300/);
  });
  it("grain does not influence the dimensions: the same size is valid with any grain", () => {
    for (const grainDirection of [undefined, null, "ALONG_LENGTH", "ALONG_WIDTH"] as const) {
      expect(PartCreateSchema.safeParse({ ...plate, props: { ...plate.props, grainDirection }, geometry: geom(300, 500) }).success).toBe(true);
    }
  });
});

describe("sections", () => {
  it("flat bar width >= thickness; pipe wall; rectangular pipe order", () => {
    expect(SectionInputSchema.safeParse({ category: "FLAT_BAR", widthMm: 60, thicknessMm: 6 }).success).toBe(true);
    expect(SectionInputSchema.safeParse({ category: "FLAT_BAR", widthMm: 6, thicknessMm: 60 }).success).toBe(false);
    expect(SectionInputSchema.safeParse({ category: "PIPE", pipeShape: "ROUND", outerWidthMm: 60.3, wallThicknessMm: 3.2 }).success).toBe(true);
    expect(SectionInputSchema.safeParse({ category: "PIPE", pipeShape: "ROUND", outerWidthMm: 10, wallThicknessMm: 5 }).success).toBe(false);
    expect(SectionInputSchema.safeParse({ category: "PIPE", pipeShape: "RECTANGULAR", outerWidthMm: 50, outerHeightMm: 100, wallThicknessMm: 4 }).success).toBe(false);
    expect(SectionInputSchema.safeParse({ category: "PIPE", pipeShape: "ROUND", outerWidthMm: 60, outerHeightMm: 60, wallThicknessMm: 3 }).success).toBe(false);
    expect(SectionInputSchema.safeParse({ category: "PROFILE", designation: "IPE 120", profileFamily: "I_BEAM", weightPerMeterKg: 10.4 }).success).toBe(true);
  });
});

describe("geometry keeps what it does not understand", () => {
  it("carries extras and unknown shape parameters instead of dropping them", () => {
    const r = PartGeometrySchema.safeParse({
      source: "SHAPE", outline: [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 0, y: 1 }], extentXMm: 1, extentYMm: 1,
      shapeParams: { kind: "TRIANGLE", sideAMm: 400, futureParameter: 7 }, extras: { splines: [1, 2, 3] },
    });
    expect(r.success).toBe(true);
    if (r.success) { expect(r.data.shapeParams).toMatchObject({ futureParameter: 7 }); expect(r.data.extras).toEqual({ splines: [1, 2, 3] }); }
  });
  it("source SHAPE needs parameters; only DXF geometry references a file", () => {
    const base = { outline: [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 0, y: 1 }], extentXMm: 1, extentYMm: 1 };
    expect(PartGeometrySchema.safeParse({ ...base, source: "SHAPE" }).success).toBe(false);
    expect(PartGeometrySchema.safeParse({ ...base, source: "MANUAL", sourceFileId: "f" }).success).toBe(false);
    expect(PartGeometrySchema.safeParse({ ...base, source: "DXF", sourceFileId: "f", sourceEntityKey: "contour:3" }).success).toBe(true);
  });
});

describe("updates are field-level and versioned", () => {
  it("requires the expected version and at least one change; carries only what changed", () => {
    expect(PartUpdateSchema.safeParse({ id: "p", expectedVersion: 3, changes: { quantity: 5 } }).success).toBe(true);
    expect(PartUpdateSchema.safeParse({ id: "p", changes: { quantity: 5 } }).success).toBe(false);
    expect(PartUpdateSchema.safeParse({ id: "p", expectedVersion: 3, changes: {} }).success).toBe(false);
    const r = PartUpdateSchema.safeParse({ id: "p", expectedVersion: 3, changes: { description: "x" }, plate: { lengthMm: 800 } });
    expect(r.success).toBe(true);
    if (r.success) expect(Object.keys(r.data.changes)).toEqual(["description"]); // no defaults injected for untouched fields
  });
});

describe("NestingItemCreateSchema", () => {
  const item = { workspaceId: "w", partId: "p", quantity: 3 };
  it("2D takes sheet parts, 1D takes linear parts", () => {
    expect(NestingItemCreateSchema.safeParse({ ...item, kind: "TWO_D", partType: "PLATE" }).success).toBe(true);
    expect(NestingItemCreateSchema.safeParse({ ...item, kind: "TWO_D", partType: "PIPE" }).success).toBe(false);
    expect(NestingItemCreateSchema.safeParse({ ...item, kind: "ONE_D", partType: "FLAT_BAR" }).success).toBe(true);
    expect(NestingItemCreateSchema.safeParse({ ...item, kind: "ONE_D", partType: "ACCESSORY" }).success).toBe(false);
    expect(NestingItemCreateSchema.safeParse({ ...item, quantity: 0, kind: "ONE_D", partType: "PIPE" }).success).toBe(false);
  });
});
