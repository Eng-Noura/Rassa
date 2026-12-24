/**
 * Part metrics — the ONE implementation of every calculated value of a part (area, weight per metre, weights).
 * Nothing calculated is stored in the database (see docs/architecture/phase1-data-architecture.md, §6): call this.
 * Inputs are the typed properties of the database, all lengths in mm (see ./units.ts).
 */
import { PRECISION, STEEL_DENSITY_KG_M3, kgFromSheet, kgPerMeterFromArea, mm2ToM2, roundTo } from "./units";

export type SectionSpec =
  | { category: "PROFILE"; designation: string; weightPerMeterKg: number }
  | { category: "BAR"; shape: "ROUND" | "SQUARE"; sizeMm: number }
  | { category: "FLAT_BAR"; widthMm: number; thicknessMm: number }
  | { category: "PIPE"; shape: "ROUND" | "SQUARE" | "RECTANGULAR"; outerWidthMm: number; outerHeightMm?: number | null; wallThicknessMm: number };

export type PartProps =
  | { partType: "PLATE"; lengthMm: number; widthMm: number; thicknessMm: number; shape: string; grossAreaM2?: number | null; cutoutAreaM2?: number }
  | { partType: "CONE"; bottomDiameterMm: number; topDiameterMm: number; heightMm: number; thicknessMm: number }
  | { partType: "HOT_ROLLED" | "FLAT_BAR" | "BAR" | "PIPE"; lengthMm: number; section: SectionSpec }
  | { partType: "ACCESSORY"; unitWeightKg?: number | null };

export interface PartMetrics {
  /** single-face net area in m² (plates and cones), otherwise null */
  unitAreaM2: number | null;
  /** weight of ONE piece (one unit for accessories) in kg; null when unknown (accessory without unit weight) */
  unitWeightKg: number | null;
  /** unitWeightKg x quantity (an accessory in unit KG is its quantity); null when unknown */
  totalWeightKg: number | null;
}

/** Cross-section area in mm² of a section whose weight is calculated from its dimensions. */
export function sectionCrossSectionAreaMm2(s: Exclude<SectionSpec, { category: "PROFILE" }>): number {
  switch (s.category) {
    case "BAR":
      return s.shape === "ROUND" ? (Math.PI / 4) * s.sizeMm ** 2 : s.sizeMm ** 2;
    case "FLAT_BAR":
      return s.widthMm * s.thicknessMm;
    case "PIPE": {
      const t = s.wallThicknessMm;
      const w = s.outerWidthMm;
      if (s.shape === "ROUND") return (Math.PI / 4) * (w ** 2 - (w - 2 * t) ** 2);
      const h = s.shape === "SQUARE" ? w : (s.outerHeightMm ?? NaN);
      if (!Number.isFinite(h)) throw new RangeError("rectangular pipe needs outerHeightMm");
      // sharp-cornered hollow section (corner radii ignored — documented simplification)
      return w * h - (w - 2 * t) * (h - 2 * t);
    }
  }
}

/** kg per metre of a section. PROFILEs use their catalogue value, all others are calculated from the dimensions. */
export function sectionWeightPerMeterKg(s: SectionSpec, densityKgM3: number = STEEL_DENSITY_KG_M3): number {
  if (s.category === "PROFILE") return s.weightPerMeterKg;
  return roundTo(kgPerMeterFromArea(sectionCrossSectionAreaMm2(s), densityKgM3), PRECISION.kgPerM);
}

const fmt = (n: number) => String(roundTo(n, PRECISION.mm));

/**
 * The canonical designation stored in linear_sections.designation. Every source (manual, Excel, CSV, nesting stock)
 * must produce the SAME string for the same section, so "find or create" by (category, designation) never duplicates.
 *   FLAT_BAR  "FB 60x6"        width x thickness   (width is the wide face — never inferred from the order typed)
 *   BAR       "Ø20" / "SQ 25"
 *   PIPE      "CHS 60.3x3.2" / "SHS 80x80x4" / "RHS 100x50x4"
 *   PROFILE   upper case, single spaces ("IPE 120")
 */
export function canonicalDesignation(s: SectionSpec): string {
  switch (s.category) {
    case "PROFILE":
      return s.designation.trim().replace(/\s+/g, " ").toUpperCase();
    case "BAR":
      return s.shape === "ROUND" ? `Ø${fmt(s.sizeMm)}` : `SQ ${fmt(s.sizeMm)}`;
    case "FLAT_BAR":
      return `FB ${fmt(s.widthMm)}x${fmt(s.thicknessMm)}`;
    case "PIPE":
      if (s.shape === "ROUND") return `CHS ${fmt(s.outerWidthMm)}x${fmt(s.wallThicknessMm)}`;
      if (s.shape === "SQUARE") return `SHS ${fmt(s.outerWidthMm)}x${fmt(s.outerWidthMm)}x${fmt(s.wallThicknessMm)}`;
      return `RHS ${fmt(s.outerWidthMm)}x${fmt(s.outerHeightMm ?? NaN)}x${fmt(s.wallThicknessMm)}`;
  }
}

/** Net single-face area of a plate in m²: (gross outline area, or length x width for a rectangle) − cut-outs. */
export function plateNetAreaM2(p: { lengthMm: number; widthMm: number; grossAreaM2?: number | null; cutoutAreaM2?: number }): number {
  const gross = p.grossAreaM2 ?? mm2ToM2(p.lengthMm * p.widthMm);
  return roundTo(gross - (p.cutoutAreaM2 ?? 0), PRECISION.areaM2);
}

/** Lateral (flat-pattern) area of a truncated or pointed cone in m². */
export function coneLateralAreaM2(c: { bottomDiameterMm: number; topDiameterMm: number; heightMm: number }): number {
  const R = c.bottomDiameterMm / 2;
  const r = c.topDiameterMm / 2;
  const slant = Math.hypot(c.heightMm, R - r);
  return roundTo(mm2ToM2(Math.PI * (R + r) * slant), PRECISION.areaM2);
}

export function computePartMetrics(
  part: PartProps,
  quantity: number,
  opts: { densityKgM3?: number; unit?: "PCS" | "M" | "SET" | "KG" } = {},
): PartMetrics {
  const density = opts.densityKgM3 ?? STEEL_DENSITY_KG_M3;
  switch (part.partType) {
    case "PLATE": {
      const area = plateNetAreaM2(part);
      const w = roundTo(kgFromSheet(area, part.thicknessMm, density), PRECISION.kg);
      return { unitAreaM2: area, unitWeightKg: w, totalWeightKg: roundTo(w * quantity, PRECISION.kg) };
    }
    case "CONE": {
      const area = coneLateralAreaM2(part);
      const w = roundTo(kgFromSheet(area, part.thicknessMm, density), PRECISION.kg);
      return { unitAreaM2: area, unitWeightKg: w, totalWeightKg: roundTo(w * quantity, PRECISION.kg) };
    }
    case "HOT_ROLLED":
    case "FLAT_BAR":
    case "BAR":
    case "PIPE": {
      const w = roundTo(sectionWeightPerMeterKg(part.section, density) * (part.lengthMm / 1000), PRECISION.kg);
      return { unitAreaM2: null, unitWeightKg: w, totalWeightKg: roundTo(w * quantity, PRECISION.kg) };
    }
    case "ACCESSORY": {
      if (opts.unit === "KG") return { unitAreaM2: null, unitWeightKg: 1, totalWeightKg: roundTo(quantity, PRECISION.kg) };
      const u = part.unitWeightKg ?? null;
      return { unitAreaM2: null, unitWeightKg: u, totalWeightKg: u === null ? null : roundTo(u * quantity, PRECISION.kg) };
    }
  }
}
