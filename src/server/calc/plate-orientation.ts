/**
 * Plate orientation — how the canonical size, the outline geometry and the grain direction relate.
 * (Design decision: docs/architecture/phase1-grain-direction.md.)
 *
 *   • plate_props.lengthMm / widthMm are the CANONICAL SIZE: longest and shortest side. They carry no orientation.
 *   • part_geometries.outline keeps the orientation of its source; extentXMm / extentYMm are its bounding box along its own axes.
 *   • grainDirection (ALONG_LENGTH | ALONG_WIDTH | null = UNKNOWN) is relative to the canonical LENGTH axis.
 *
 * The canonical length axis of an outline is its X axis when extentX >= extentY (a square: X), otherwise its Y axis.
 * With these three facts, "which way does the grain run in the drawing" is a pure function — and unknown stays unknown.
 */
import { roundMm } from "./units";

export type Axis = "X" | "Y";
export type GrainDirectionValue = "ALONG_LENGTH" | "ALONG_WIDTH";

/** Axis of the outline that carries the canonical Length (the long side). A square has no long side: X by convention. */
export function canonicalLengthAxis(extentXMm: number, extentYMm: number): Axis {
  return roundMm(extentXMm) >= roundMm(extentYMm) ? "X" : "Y";
}

/** The canonical size (longest, shortest) of an outline's bounding box — what plate_props must say when it has geometry. */
export function canonicalSizeOfExtents(extentXMm: number, extentYMm: number): { lengthMm: number; widthMm: number } {
  const x = roundMm(extentXMm);
  const y = roundMm(extentYMm);
  return { lengthMm: Math.max(x, y), widthMm: Math.min(x, y) };
}

/**
 * The outline axis the fibres run along, or null when that cannot be said: unknown grain stays unknown, and a plate
 * whose canonical size is square (length = width) has no distinguishable long axis, so a grain given against "length" is
 * ambiguous there and also yields null — nothing is assumed.
 */
export function grainAxisOfOutline(grain: GrainDirectionValue | null | undefined, extentXMm: number, extentYMm: number): Axis | null {
  if (!grain) return null;
  if (roundMm(extentXMm) === roundMm(extentYMm)) return null;
  const lengthAxis = canonicalLengthAxis(extentXMm, extentYMm);
  if (grain === "ALONG_LENGTH") return lengthAxis;
  return lengthAxis === "X" ? "Y" : "X";
}
