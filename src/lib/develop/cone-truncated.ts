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
  /** "Top by Two Planes": `cut` is the left plane, `right` the right one; they meet `off` mm right of the axis at height `h` */
  right?: number;
  off?: number;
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

export interface TruncatedProblem { field: "h" | "cut" | "base" | "off"; message: string }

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
  if (p.right !== undefined) {
    const off = p.off ?? 0, Q = Math.tan((p.right * Math.PI) / 180);
    if (!(p.right >= 0) || !Number.isFinite(off)) return null;
    if (p.right >= 90 || m * Q >= 1) return { field: "base", message: `Right cut angle must be less than ${steep}°.` };
    const inside = (H - h) * m; // cone radius at the height of the meeting point
    if (Math.abs(off) >= inside) return { field: "off", message: `Offset must be less than ${down(inside)} mm each side of the axis.` };
    const low = Math.max(T * (r + off), Q * (r - off));
    return h > low ? null : { field: "h", message: `The cuts reach the base: height must be more than ${up(low)} mm, or make the cut angles smaller.` };
  }
  const zb = (2 * r * B) / (1 + m * B); // height of the base cut on its high side
  const min = r * T + (1 - m * T) * zb;
  if (h > min) return null;
  return { field: "h", message: base > 0
    ? `The two cuts cross: height must be more than ${up(min)} mm, or make the cut angles smaller.`
    : `The cut reaches the base: height must be more than ${up(min)} mm, or make the cut angle smaller.` };
}

export function truncatedCone(p: TruncatedCone, segments = 180): TruncatedFlat | null {
  const { d, angle, h, cut, base = 0, right, off = 0, basis, t } = p;
  if (!(d > 0 && angle > 0 && angle < 180 && h > 0 && cut >= 0 && cut < 90)) return null;
  if (basis !== "mean" && !(t > 0)) return null;
  if (right !== undefined && !(right >= 0 && Number.isFinite(off))) return null;
  const a = (angle * Math.PI) / 360;
  if (truncatedProblem(p)) return null;
  const D = meanBase(p, a);
  const R = D / 2 / Math.sin(a); // slant from the apex to the base
  const H = R * Math.cos(a), sin = Math.sin(a), cos = Math.cos(a);
  const T = Math.tan((cut * Math.PI) / 180), B = Math.tan((base * Math.PI) / 180);
  const Q = right === undefined ? 0 : Math.tan((right * Math.PI) / 180);
  // slant from the apex to the top cut, `phi` round the cone from the middle of the pattern (the left side)
  const top = (phi: number) => {
    const c = Math.cos(phi);
    if (right === undefined) return (H - h) / (cos + sin * T * c);
    return Math.max((H - h + T * off) / (cos - T * sin * c), (H - h - Q * off) / (cos + Q * sin * c));
  };
  const bottom = (phi: number) => (H - (D / 2) * B) / (cos - sin * B * Math.cos(phi));

  const phis = Array.from({ length: segments + 1 }, (_, i) => -Math.PI + (2 * Math.PI * i) / segments);
  if (right !== undefined) {
    // the two planes meet in a sharp corner: keep that exact point in the outline
    const cl = H - h + T * off, cr = H - h - Q * off;
    const c = (cos * (cr - cl)) / (sin * (cl * Q + cr * T));
    if (Math.abs(c) < 1) phis.push(Math.acos(c), -Math.acos(c));
    phis.sort((x, y) => x - y);
  }

  const outer: [number, number][] = [];
  const inner: [number, number][] = [];
  let area = 0, last = 0;
  for (let i = 0; i < phis.length; i++) {
    const phi = phis[i], s = top(phi), S = bottom(phi);
    if (!(s > 0 && s < S)) return null;
    const u = phi * sin - Math.PI / 2;
    outer.push([S * Math.cos(u), S * Math.sin(u)]);
    inner.push([s * Math.cos(u), s * Math.sin(u)]);
    const ring = (S * S - s * s) / 2;
    if (i) area += ((ring + last) / 2) * (phi - phis[i - 1]) * sin;
    last = ring;
  }
  return { outline: [...outer, ...inner.reverse()], d: D, areaMm2: area };
}
