import { describe, expect, it } from "vitest";
import { plateShapeGeometry, shapeAfterEdit } from "./plate-shape";

const circle = { kind: "circle", d: 1000 } as const;

describe("shaped plates", () => {
  it("builds an outline whose size and area match the typed shape", () => {
    const c = plateShapeGeometry(circle);
    expect([c.kind, c.extentXMm, c.extentYMm]).toEqual(["CIRCLE", 1000, 1000]);
    expect(c.grossAreaM2).toBeCloseTo(Math.PI / 4, 6);
    expect(plateShapeGeometry({ kind: "trapezoid", a: 800, b: 400, h: 300 }).grossAreaM2).toBeCloseTo(0.18, 6);
    expect(() => plateShapeGeometry({ kind: "arc", r: 100, w: 50, angle: 360 })).toThrow("SHAPE_INVALID");
  });

  it("keeps the shape on an edit that leaves size and area alone, and drops it when they change", () => {
    const stored = { geometry: { width: 1, length: 1, nestShape: circle }, areaFormula: "PI()*(1/2)^2" };
    expect(shapeAfterEdit({ geometry: { width: 1, length: 1 }, areaFormula: "PI()*(1/2)^2" }, stored)).toEqual(circle);
    expect(shapeAfterEdit({ geometry: { width: 2, length: 1 }, areaFormula: "PI()*(1/2)^2" }, stored)).toBeNull();
    expect(shapeAfterEdit({ geometry: { width: 1, length: 1, cutoffFormula: "0.1" } }, stored)).toBeNull();
    const other = { kind: "circle", d: 900 } as const;
    expect(shapeAfterEdit({ geometry: { width: 0.9, length: 0.9, nestShape: other } }, stored)).toEqual(other);
  });
});

describe("circle changed to a rectangle of the same size", () => {
  it("drops the circle outline", () => {
    const stored = { geometry: { width: 0.75, length: 0.75, nestShape: { kind: "circle", d: 750, hole: 200 } }, areaFormula: "PI()*(0.75/2)^2-(PI()*(0.2/2)^2)" };
    expect(shapeAfterEdit({ geometry: { width: 0.75, length: 0.75, nestShape: null }, areaFormula: null }, stored)).toBeNull();
  });
});
