import { describe, expect, it } from "vitest";
import { canonicalDesignation, computePartMetrics, coneLateralAreaM2, plateNetAreaM2, sectionWeightPerMeterKg } from "./part-metrics";

describe("part metrics (single implementation of every calculated value)", () => {
  it("plate: rectangle 1000x500x10 = 0.5 m², 39.25 kg", () => {
    const m = computePartMetrics({ partType: "PLATE", lengthMm: 1000, widthMm: 500, thicknessMm: 10, shape: "RECTANGLE" }, 4);
    expect(m.unitAreaM2).toBe(0.5);
    expect(m.unitWeightKg).toBe(39.25);
    expect(m.totalWeightKg).toBe(157);
  });
  it("plate: cut-outs reduce area and weight; non-rectangular uses its gross area", () => {
    expect(plateNetAreaM2({ lengthMm: 1000, widthMm: 500, cutoutAreaM2: 0.05 })).toBe(0.45);
    const circle = computePartMetrics({ partType: "PLATE", lengthMm: 300, widthMm: 300, thicknessMm: 10, shape: "CIRCLE", grossAreaM2: 0.070686 }, 1);
    expect(circle.unitAreaM2).toBe(0.070686);
    expect(circle.unitWeightKg).toBeCloseTo(5.549, 3);
  });
  it("cone: lateral area of a frustum", () => {
    // R=500, r=250, h=1000 -> slant = sqrt(1000² + 250²), area = π (R+r) slant
    const a = coneLateralAreaM2({ bottomDiameterMm: 1000, topDiameterMm: 500, heightMm: 1000 });
    expect(a).toBeCloseTo((Math.PI * 750 * Math.hypot(1000, 250)) / 1e6, 5);
    expect(coneLateralAreaM2({ bottomDiameterMm: 600, topDiameterMm: 0, heightMm: 400 })).toBeGreaterThan(0); // pointed
  });
  it("flat bar FB 60x6: 2.826 kg/m; weight of a 6 m bar", () => {
    const s = { category: "FLAT_BAR", widthMm: 60, thicknessMm: 6 } as const;
    expect(sectionWeightPerMeterKg(s)).toBeCloseTo(2.826, 3);
    const m = computePartMetrics({ partType: "FLAT_BAR", lengthMm: 6000, section: s }, 2);
    expect(m.unitWeightKg).toBeCloseTo(16.956, 3);
    expect(m.totalWeightKg).toBeCloseTo(33.912, 3);
  });
  it("bars and pipes are calculated from their dimensions", () => {
    expect(sectionWeightPerMeterKg({ category: "BAR", shape: "ROUND", sizeMm: 20 })).toBeCloseTo(2.4661, 3);
    expect(sectionWeightPerMeterKg({ category: "BAR", shape: "SQUARE", sizeMm: 20 })).toBeCloseTo(3.14, 3);
    // CHS 60.3 x 3.2 -> 4.51 kg/m (catalogue 4.51)
    expect(sectionWeightPerMeterKg({ category: "PIPE", shape: "ROUND", outerWidthMm: 60.3, wallThicknessMm: 3.2 })).toBeCloseTo(4.5, 1);
    expect(sectionWeightPerMeterKg({ category: "PIPE", shape: "SQUARE", outerWidthMm: 80, wallThicknessMm: 4 })).toBeCloseTo(9.5, 0);
    expect(() => sectionWeightPerMeterKg({ category: "PIPE", shape: "RECTANGULAR", outerWidthMm: 100, wallThicknessMm: 4 })).toThrow(/outerHeightMm/);
  });
  it("hot rolled uses the stored catalogue weight per metre", () => {
    const m = computePartMetrics({ partType: "HOT_ROLLED", lengthMm: 6000, section: { category: "PROFILE", designation: "IPE 120", weightPerMeterKg: 10.4 } }, 3);
    expect(m.unitWeightKg).toBe(62.4);
    expect(m.totalWeightKg).toBe(187.2);
  });
  it("accessory: unit weight x quantity, unknown stays null", () => {
    expect(computePartMetrics({ partType: "ACCESSORY", unitWeightKg: 0.12 }, 50).totalWeightKg).toBe(6);
    expect(computePartMetrics({ partType: "ACCESSORY" }, 50).totalWeightKg).toBeNull();
    expect(computePartMetrics({ partType: "ACCESSORY" }, 12.5, { unit: "KG" }).totalWeightKg).toBe(12.5);
  });
  it("density of the grade is honoured (stainless 7900)", () => {
    const m = computePartMetrics({ partType: "PLATE", lengthMm: 1000, widthMm: 1000, thicknessMm: 10, shape: "RECTANGLE" }, 1, { densityKgM3: 7900 });
    expect(m.unitWeightKg).toBe(79);
  });
  it("canonical designations are identical whatever the source typed", () => {
    expect(canonicalDesignation({ category: "FLAT_BAR", widthMm: 60, thicknessMm: 6 })).toBe("FB 60x6");
    expect(canonicalDesignation({ category: "FLAT_BAR", widthMm: 60.0, thicknessMm: 6.0 })).toBe("FB 60x6");
    expect(canonicalDesignation({ category: "BAR", shape: "ROUND", sizeMm: 20 })).toBe("Ø20");
    expect(canonicalDesignation({ category: "BAR", shape: "SQUARE", sizeMm: 25 })).toBe("SQ 25");
    expect(canonicalDesignation({ category: "PIPE", shape: "ROUND", outerWidthMm: 60.3, wallThicknessMm: 3.2 })).toBe("CHS 60.3x3.2");
    expect(canonicalDesignation({ category: "PIPE", shape: "SQUARE", outerWidthMm: 80, wallThicknessMm: 4 })).toBe("SHS 80x80x4");
    expect(canonicalDesignation({ category: "PIPE", shape: "RECTANGULAR", outerWidthMm: 100, outerHeightMm: 50, wallThicknessMm: 4 })).toBe("RHS 100x50x4");
    expect(canonicalDesignation({ category: "PROFILE", designation: "  ipe   120 ", weightPerMeterKg: 10.4 })).toBe("IPE 120");
  });
});
