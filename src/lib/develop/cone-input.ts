// Right cone frustum: the ways its sizes can be given, and the step from inside / outside sizes to the mean surface
// that is unrolled. Checked against Plate 'n' Sheet DXF output (1000 / 700 / 200, t = 20: 820 outside, 846.667 inside).

export type ConeBy = "height" | "apex" | "angle" | "levels" | "truncated" | "truncated2" | "truncated3";
/** The cones whose top (or both ends) are cut by tilted planes. */
export const isCutCone = (by: string | undefined) => by === "truncated" || by === "truncated2" || by === "truncated3";
export type ConeBasis = "inside" | "mean" | "outside";

export interface ConeInput {
  by: ConeBy;
  d1: number;
  d2: number;
  /** vertical height, or the apex height (`by: "apex"`), or the included angle in degrees (`by: "angle"`) */
  v: number;
  basis: ConeBasis;
  t: number;
}

/** Mean-surface diameters and height, or null while something is missing or impossible. */
export function coneMeanSizes({ by, d1, d2, v, basis, t }: ConeInput): { d1: number; d2: number; h: number } | null {
  if (isCutCone(by)) return null; // its sizes are not two diameters: see cone-truncated.ts
  if (!(d1 > 0 && d2 >= 0 && d2 < d1 && v > 0)) return null;
  if (by === "angle" && !(v < 180)) return null;
  let h = by === "apex" ? (v * (d1 - d2)) / d1 : by === "angle" ? (d1 - d2) / 2 / Math.tan((v * Math.PI) / 360) : v;
  if (basis === "mean") return { d1, d2, h };
  if (!(t > 0)) return null;
  // the wall is square to the cone's side, so a diameter moves by t·cos(half angle), not by t
  const off = (basis === "inside" ? 1 : -1) * t * Math.cos(Math.atan((d1 - d2) / 2 / h));
  const D = d1 + off;
  // a pointed cone stays pointed: it keeps its angle, so the height follows the diameter
  if (d2 === 0) h *= D / d1;
  const d = d2 === 0 ? 0 : d2 + off;
  return D > 0 && d >= 0 ? { d1: D, d2: d, h } : null;
}
