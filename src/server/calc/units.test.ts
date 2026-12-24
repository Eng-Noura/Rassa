import { describe, expect, it } from "vitest";
import { hasAtMostDecimals, kgFromSheet, kgPerMeterFromArea, mToMm, mm2ToM2, mmToM, roundTo, toMm } from "./units";

describe("units", () => {
  it("converts lengths to millimetres", () => {
    expect(toMm(1.5, "m")).toBe(1500);
    expect(toMm(12, "cm")).toBe(120);
    expect(toMm(2, "in")).toBe(50.8);
    expect(toMm(250, "mm")).toBe(250);
  });
  it("rejects unknown units and non-finite numbers", () => {
    expect(() => toMm(1, "ft" as never)).toThrow(/unknown length unit/);
    expect(() => toMm(Number.NaN, "mm")).toThrow(/not a finite number/);
    expect(() => roundTo(Infinity, 2)).toThrow();
  });
  it("round-trips m <-> mm without drift", () => {
    expect(mToMm(mmToM(1234.567))).toBe(1234.567);
    expect(mm2ToM2(1_000_000)).toBe(1);
  });
  it("checks decimal precision tolerant of binary floating point", () => {
    expect(hasAtMostDecimals(0.1 + 0.2, 3)).toBe(true);
    expect(hasAtMostDecimals(12.3456, 3)).toBe(false);
    expect(hasAtMostDecimals(Number.NaN, 3)).toBe(false);
  });
  it("steel: 7.85 kg per m² per mm and kg/m from a cross-section", () => {
    expect(kgFromSheet(1, 1)).toBeCloseTo(7.85, 10);
    expect(kgPerMeterFromArea(1000)).toBeCloseTo(7.85, 10); // 1000 mm² bar
  });
});
