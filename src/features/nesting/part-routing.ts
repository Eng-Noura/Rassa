import type { TakeoffPartRow } from "@/features/takeoff/types";
import { coneAngleOf } from "@/lib/develop/cone-truncated";
import { parseBarSize } from "@/features/nesting/report/profile-weight";
import { cleanNestShape, nestShapeFromFormula, type NestShape } from "@/features/takeoff/nest-shape";

/**
 * Which nesting tool a Part List part belongs to.
 *   PLATE                       -> 2D (sheet nesting, needs a DXF)
 *   HOT_ROLLED / PIPE (anything else linear) -> 1D (cut from stock bars)
 *   ACCESSORY                   -> not nested at all
 */
export type NestKind = "1D" | "2D" | "NONE";

/** Accessories are bought-out items: they are never nested ("NONE"). */
export function nestKindOf(partType: string, geometry?: Record<string, unknown> | null): NestKind {
  if (partType === "ACCESSORY") return "NONE";
  // a plate typed as "cut as bar" is a flat bar: it is cut to length from stock bars (1D), not nested on a sheet
  if (partType === "PLATE" && isBarGeometry(geometry)) return "1D";
  // a cone is cut from sheet (its flat pattern is a plate outline), so it nests in 2D like a plate
  return partType === "PLATE" || partType === "CONE" ? "2D" : "1D";
}

/** A rectangle plate marked "cut as bar" (geometry.nestAs = "1D"): its length is the bar length, its width x thickness the profile. */
export const isBarGeometry = (g: Record<string, unknown> | null | undefined): boolean => !!g && g.nestAs === "1D";
export const isBarPlate = (part: { partType: string; geometry: Record<string, unknown> | null }): boolean => part.partType === "PLATE" && isBarGeometry(part.geometry);

export interface Piece1DInput {
  name: string;
  profile: string;
  material: string;
  /** Cut length in mm. */
  length: number;
  qty: number;
  /** Flat bar / bar / hot rolled / pipe. Optional: missing = hot rolled. */
  partType?: "FLAT_BAR" | "BAR" | "HOT_ROLLED" | "PIPE";
}

const num = (v: unknown): number => {
  const x = Number(v);
  return Number.isFinite(x) ? x : 0;
};

/**
 * A Hot rolled part whose profile is a solid bar — a rod: round ("Ø20", "D20", "R10" = radius, "BAR 20", "RB20") or square /
 * rectangular ("25x25"). A bare number is NOT taken for a rod. Flat bars ("FB 60x6") are decided before this is asked.
 */
export function isRodProfile(profile: string): boolean {
  if (/^\s*(?:FB|FLAT|PL)/i.test(profile)) return false; // a flat bar / plate size is not a rod
  if (!parseBarSize(profile)) return false;
  return /^\s*(?:BAR|ROUND|RB|[ØøDdRr⌀])/i.test(profile) || /[x×*]/i.test(profile);
}

/** Trims float noise: 0.1+0.2 m -> 300 mm, not 300.00000000000006. */
const mm = (metres: number) => Math.round(metres * 1000 * 100) / 100;

const fmt = (x: number) => String(Math.round(x * 100) / 100);

/**
 * Converts a non-plate takeoff part into a 1D piece (geometry lengths are
 * stored in metres in Part List, the 1D tool works in mm).
 * Returns { error } when the part cannot be cut from a bar.
 */
export function partTo1DPiece(part: TakeoffPartRow): { piece: Piece1DInput } | { error: string } {
  if (part.qty <= 0) return { error: "qty is 0" };
  const g = (part.geometry ?? {}) as Record<string, unknown>;
  const material = part.material ?? "";

  switch (part.partType) {
    case "HOT_ROLLED": {
      const length = mm(num(g.length));
      const profile = String(g.profile ?? "").trim();
      if (length <= 0) return { error: "no length" };
      // a flat bar typed in the Part List as a profile ("FB60x6") is a flat bar for the 1D tool too; a rod ("Ø20", "25x25") is a Bar
      const kind = /^\s*(FB|FLAT\s*BAR)\b/i.test(profile) ? "FLAT_BAR" : isRodProfile(profile) ? "BAR" : "HOT_ROLLED";
      return { piece: { name: part.description, profile, material, length, qty: part.qty, partType: kind } };
    }
    case "PIPE": {
      const length = mm(num(g.length));
      const od = mm(num(g.od));
      if (length <= 0) return { error: "no length" };
      const thk = part.thicknessMm ? `x${fmt(part.thicknessMm)}` : "";
      const profile = od > 0 ? `PIPE OD${fmt(od)}${thk}` : "PIPE";
      return { piece: { name: part.description, profile, material, length, qty: part.qty, partType: "PIPE" } };
    }
    case "PLATE": {
      if (!isBarGeometry(g)) return { error: "PLATE has no bar length" };
      const length = mm(num(g.length));
      const width = mm(num(g.width));
      if (length <= 0) return { error: "no length" };
      if (width <= 0) return { error: "no width" };
      const profile = `FB ${fmt(width)}${part.thicknessMm ? `x${fmt(part.thicknessMm)}` : ""}`;
      return { piece: { name: part.description, profile, material, length, qty: part.qty, partType: "FLAT_BAR" } };
    }
    default:
      return { error: `${part.partType} has no bar length` };
  }
}

/**
 * A plate that is exactly Length x Width (no typed area, no cut-outs): a rectangle describes it fully, so it needs no DXF.
 * Returns the size in mm, or null when the shape is not a plain rectangle.
 */
export function plainRectangleMm(part: { partType: string; geometry: Record<string, unknown> | null; areaFormula: string | null }): { l: number; w: number } | null {
  if (part.partType !== "PLATE" || isBarGeometry(part.geometry)) return null;
  // The server stores "width*length" on every plain plate, so only a DIFFERENT typed area (e.g. a triangle) rules a rectangle out.
  const af = (part.areaFormula ?? "").replace(/\s+/g, "").toLowerCase();
  if (af && af !== "width*length" && af !== "length*width") return null;
  const g = (part.geometry ?? {}) as Record<string, unknown>;
  if (typeof g.cutoffFormula === "string" && g.cutoffFormula.trim()) return null;
  const l = Math.round(num(g.length) * 1e6) / 1e3; // m -> mm, trimmed of float noise
  const w = Math.round(num(g.width) * 1e6) / 1e3;
  return l > 0 && w > 0 ? { l, w } : null;
}

/**
 * The outer Length x Width of any plate, in mm. A plate with cut-outs or a typed area and no DXF is nested as this
 * rectangle: it reserves more sheet than the real shape and is not a cutting outline. The Part List keeps the real area.
 */
export function plateBoxMm(part: { partType: string; geometry: Record<string, unknown> | null }): { l: number; w: number } | null {
  return plainRectangleMm({ partType: part.partType, geometry: { ...(part.geometry ?? {}), cutoffFormula: null }, areaFormula: null });
}

/** The typed-in outline (mm) of a plate that is not a plain rectangle (circle, triangle, trapezoid, arc), or null. Lets a plate without a DXF be nested with its real shape. */
export function nestShapeOf(part: { partType: string; geometry: Record<string, unknown> | null; areaFormula?: string | null }): NestShape | ConeShape | null {
  if (part.partType === "CONE") return coneShapeOf(part.geometry);
  if (part.partType !== "PLATE" || isBarGeometry(part.geometry)) return null;
  const g = part.geometry ?? {};
  const kept = cleanNestShape(g.nestShape);
  if (kept) return kept;
  // saved before the outline was kept: a plain circle / arc can still be read back from its area formula
  return nestShapeFromFormula(part.areaFormula ?? null, num(g.width), num(g.length));
}

export type ConeShape = { kind: "cone"; d1: number; d2: number; h: number } | { kind: "cylinder"; d: number; h: number } | { kind: "conetrunc"; d: number; angle: number; h: number; cut: number; base?: number; right?: number; off?: number };

/** A cone is nested as its flat pattern, from the two diameters and the height as typed (no thickness correction). */
function coneShapeOf(geometry: Record<string, unknown> | null): ConeShape | null {
  const g = geometry ?? {};
  const a = mm(num(g.d1)), b = mm(num(g.d2)), h = mm(num(g.height));
  const d1 = Math.max(a, b), d2 = Math.min(a, b);
  const entry = g.entry as { by?: string; v?: number; d1?: number; d2?: number; cut2?: number; off?: number } | undefined;
  if (entry?.by === "truncated3") return d1 > 0 && h > 0 ? { kind: "conetrunc", d: d1, angle: coneAngleOf(num(entry.d1), num(entry.v)), h, cut: num(entry.d2), right: num(entry.cut2), off: num(entry.off) } : null;
  if (entry?.by === "truncated2") return d1 > 0 && h > 0 ? { kind: "conetrunc", d: d1, angle: coneAngleOf(num(entry.d1), num(entry.v)), h, cut: num(entry.d2), base: num(entry.cut2) } : null;
  if (entry?.by === "truncated") return d1 > 0 && h > 0 ? { kind: "conetrunc", d: d1, angle: num(entry.v), h, cut: num(entry.d2) } : null;
  if (!(d1 > 0 && d2 >= 0 && h > 0)) return null;
  return d1 === d2 ? { kind: "cylinder", d: d1, h } : { kind: "cone", d1, d2, h };
}

/** True when the part can be sent to a nesting tool: a plate with a valid DXF or an outer size, or a part with a bar length. */
export function isNestable(part: TakeoffPartRow): boolean {
  if (part.qty <= 0) return false;
  if (isBarPlate(part)) return !("error" in partTo1DPiece(part));
  if (part.partType === "PLATE" || part.partType === "CONE") return !!part.dxf?.valid || !!plateBoxMm(part) || !!nestShapeOf(part);
  return !("error" in partTo1DPiece(part));
}
