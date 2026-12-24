/**
 * Units and conversions — the single dimensional convention of the application.
 *
 *   Stored / API / calculation unit        Where
 *   -------------------------------------  ---------------------------------------------------------------
 *   length, width, thickness, diameter     MILLIMETRES (mm)       columns `...Mm`, API fields `...Mm`
 *   area                                   SQUARE METRES (m²)     columns `...M2` (mm² / 1 000 000)
 *   weight                                 KILOGRAMS (kg)         columns `...Kg`
 *   weight per metre                       kg/m                   `weightPerMeterKg`
 *   density                                kg/m³                  `densityKgM3` (steel: 7850)
 *   quantity                               DECIMAL(12,3)          whole numbers for piece-counted parts
 *
 * The database stores DECIMAL, the API and calculation functions use JavaScript numbers rounded to the precision below.
 * No function in the application may convert between metres and millimetres except through this module.
 */

export const MM_PER_M = 1000;
export const MM2_PER_M2 = 1_000_000;
export const STEEL_DENSITY_KG_M3 = 7850;

/** Decimal places kept per quantity kind (matches the DECIMAL scales in prisma/schema.prisma). */
export const PRECISION = {
  /** lengths, widths, thicknesses, diameters in mm — DECIMAL(12,3) */
  mm: 3,
  /** areas in m² — DECIMAL(14,6) */
  areaM2: 6,
  /** weights in kg — DECIMAL(14,3) / (12,4) */
  kg: 3,
  /** kg/m — DECIMAL(10,4) */
  kgPerM: 4,
  /** quantity — DECIMAL(12,3) */
  quantity: 3,
} as const;

export function roundTo(value: number, decimals: number): number {
  if (!Number.isFinite(value)) throw new RangeError(`not a finite number: ${value}`);
  const f = 10 ** decimals;
  return Math.round((value + Number.EPSILON) * f) / f;
}

export const roundMm = (v: number) => roundTo(v, PRECISION.mm);
export const roundAreaM2 = (v: number) => roundTo(v, PRECISION.areaM2);

/** True when `value` has at most `decimals` decimal places (tolerant of binary floating point noise). */
export function hasAtMostDecimals(value: number, decimals: number): boolean {
  if (!Number.isFinite(value)) return false;
  const f = 10 ** decimals;
  return Math.abs(value * f - Math.round(value * f)) < 1e-6;
}

export type LengthUnit = "mm" | "cm" | "m" | "in";

const MM_PER_UNIT: Record<LengthUnit, number> = { mm: 1, cm: 10, m: 1000, in: 25.4 };

/** Convert a length typed or read in `unit` to millimetres. Throws on unknown units or non-finite values. */
export function toMm(value: number, unit: LengthUnit): number {
  const factor = MM_PER_UNIT[unit];
  if (factor === undefined) throw new RangeError(`unknown length unit: ${String(unit)}`);
  return roundMm(value * factor);
}

export const mmToM = (mm: number) => mm / MM_PER_M;
export const mToMm = (m: number) => roundMm(m * MM_PER_M);
export const mm2ToM2 = (mm2: number) => mm2 / MM2_PER_M2;
export const m2ToMm2 = (m2: number) => m2 * MM2_PER_M2;

/** kg/m of a solid cross-section of `areaMm2` (mm²) made of material with `densityKgM3`. */
export function kgPerMeterFromArea(areaMm2: number, densityKgM3: number = STEEL_DENSITY_KG_M3): number {
  return (areaMm2 / MM2_PER_M2) * densityKgM3;
}

/** kg of a flat piece of `areaM2` and `thicknessMm`. Steel: 7.85 kg per m² per mm. */
export function kgFromSheet(areaM2: number, thicknessMm: number, densityKgM3: number = STEEL_DENSITY_KG_M3): number {
  return areaM2 * thicknessMm * (densityKgM3 / 1000);
}
