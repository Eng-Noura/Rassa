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

export function truncatedCone({ d, angle, h, cut, basis, t }: TruncatedCone, segments = 180): TruncatedFlat | null {
  if (!(d > 0 && angle > 0 && angle < 180 && h > 0 && cut >= 0 && cut < 90)) return null;
  if (basis !== "mean" && !(t > 0)) return null;
  const a = (angle * Math.PI) / 360;
  const D = d + (basis === "mean" ? 0 : basis === "inside" ? 1 : -1) * t * Math.cos(a);
  const R = D / 2 / Math.sin(a); // slant from the apex to the base
  const below = R * Math.cos(a) - h; // apex down to the cut, along the axis
  const k = Math.sin(a) * Math.tan((cut * Math.PI) / 180);
  if (!(D > 0 && below > 0 && Math.cos(a) > k)) return null;

  const outer: [number, number][] = [];
  const inner: [number, number][] = [];
  let area = 0;
  const step = (2 * Math.PI * Math.sin(a)) / segments; // unrolled angle of one step
  for (let i = 0; i <= segments; i++) {
    const phi = -Math.PI + (2 * Math.PI * i) / segments; // round the cone, 0 = middle of the pattern
    const s = below / (Math.cos(a) + k * Math.cos(phi));
    if (s >= R) return null; // the cut would run into the base
    const u = phi * Math.sin(a) - Math.PI / 2;
    outer.push([R * Math.cos(u), R * Math.sin(u)]);
    inner.push([s * Math.cos(u), s * Math.sin(u)]);
    area += ((R * R - s * s) / 2) * step * (i === 0 || i === segments ? 0.5 : 1);
  }
  return { outline: [...outer, ...inner.reverse()], d: D, areaMm2: area };
}
