// Right cone, top truncated by a plane through the axis at height `h`, tilted `cut` degrees; the base is square.
// Inside / outside sizes move the base diameter only (as in the frustum); height and cut angle stay as typed.
// Checked against Plate 'n' Sheet DXF output (1000, 60°, h 200, cut 10°, outside, t 20).
import type { ConeBasis } from "./cone-input";

export interface TruncatedCone {
  d: number;
  /** included cone angle, degrees */
  angle: number;
  h: number;
  cut: number;
  /** base cut, degrees: given for "Top and Base Truncated" only (the plane through the lowest rim point) */
  base?: number;
  basis: ConeBasis;
  t: number;
}

export interface TruncatedFlat {
  /** flat pattern in mm, apex at 0,0, opening centred on the downward axis */
  outline: [number, number][];
  /** mean base diameter */
  d: number;
  areaMm2: number;
}

/** Included cone angle (degrees) from a base diameter and the apex height over it. */
export const coneAngleOf = (d: number, apex: number) => (Math.atan(d / 2 / apex) * 360) / Math.PI;

// Plate 'n' Sheet takes t·cos(half angle) off an outside diameter on the top-truncated cone, but the whole t
// on the top-and-base one (checked on its DXF: 1000, apex 800, h 400, 20°/15°, outside, t 20).
const meanBase = (p: TruncatedCone, a: number) =>
  p.d + (p.basis === "mean" ? 0 : p.basis === "inside" ? 1 : -1) * p.t * (p.base === undefined ? Math.cos(a) : 1);

export interface TruncatedProblem { field: "h" | "cut" | "base"; message: string }

/** Why these cuts cannot be made, and which typed size to change. Null when fine or not all typed yet. */
export function truncatedProblem(p: TruncatedCone): TruncatedProblem | null {
  const { d, angle, h, cut, base = 0, basis, t } = p;
  if (!(d > 0 && angle > 0 && angle < 180 && h > 0 && cut >= 0 && base >= 0) || (basis !== "mean" && !(t > 0))) return null;
  const a = (angle * Math.PI) / 360, m = Math.tan(a), r = meanBase(p, a) / 2, H = r / m;
  if (!(r > 0)) return null;
  const T = Math.tan((cut * Math.PI) / 180), B = Math.tan((base * Math.PI) / 180);
  const down = (v: number) => Math.floor(v * 10) / 10, up = (v: number) => Math.ceil(v * 10 + 1e-6) / 10;
  const steep = down((Math.atan(1 / m) * 180) / Math.PI);
  if (cut >= 90 || m * T >= 1) return { field: "cut", message: `Top cut angle must be less than ${steep}°.` };
  if (base >= 90 || m * B >= 1) return { field: "base", message: `Base cut angle must be less than ${steep}°.` };
  if (h >= H) return { field: "h", message: `Height must be less than ${down(H)} mm (the apex).` };
  const zb = (2 * r * B) / (1 + m * B); // height of the base cut on its high side
  const min = r * T + (1 - m * T) * zb;
  if (h > min) return null;
  return { field: "h", message: base > 0
    ? `The two cuts cross: height must be more than ${up(min)} mm, or make the cut angles smaller.`
    : `The cut reaches the base: height must be more than ${up(min)} mm, or make the cut angle smaller.` };
}

export function truncatedCone(p: TruncatedCone, segments = 180): TruncatedFlat | null {
  const { d, angle, h, cut, base = 0, basis, t } = p;
  if (!(d > 0 && angle > 0 && angle < 180 && h > 0 && cut >= 0 && cut < 90)) return null;
  if (basis !== "mean" && !(t > 0)) return null;
  const a = (angle * Math.PI) / 360;
  if (truncatedProblem(p)) return null;
  const D = meanBase(p, a);
  const R = D / 2 / Math.sin(a); // slant from the apex to the base
  const below = R * Math.cos(a) - h; // apex down to the cut, along the axis
  const k = Math.sin(a) * Math.tan((cut * Math.PI) / 180);
  const B = Math.tan((base * Math.PI) / 180);
  const baseAt = R * Math.cos(a) - (D / 2) * B; // apex down to the base cut, along the axis
  const kb = Math.sin(a) * B;
  if (!(D > 0 && below > 0 && baseAt > 0 && Math.cos(a) > k && Math.cos(a) > kb)) return null;

  const outer: [number, number][] = [];
  const inner: [number, number][] = [];
  let area = 0;
  const step = (2 * Math.PI * Math.sin(a)) / segments; // unrolled angle of one step
  for (let i = 0; i <= segments; i++) {
    const phi = -Math.PI + (2 * Math.PI * i) / segments; // round the cone, 0 = middle of the pattern
    const s = below / (Math.cos(a) + k * Math.cos(phi));
    const S = baseAt / (Math.cos(a) - kb * Math.cos(phi));
    if (s >= S) return null; // the cuts would cross
    const u = phi * Math.sin(a) - Math.PI / 2;
    outer.push([S * Math.cos(u), S * Math.sin(u)]);
    inner.push([s * Math.cos(u), s * Math.sin(u)]);
    area += ((S * S - s * s) / 2) * step * (i === 0 || i === segments ? 0.5 : 1);
  }
  return { outline: [...outer, ...inner.reverse()], d: D, areaMm2: area };
}
