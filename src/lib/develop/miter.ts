// A cylinder or pipe whose ends are cut by flat planes, unrolled on its neutral (mean) surface. Pure; mm and degrees.

export type DiameterBasis = "inside" | "outside" | "mean";
export type MiterShape = {
  kind: "miter";
  d: number; basis: DiameterBasis; t: number;
  /** along the axis, between the centres of the two cut faces */
  len: number;
  /** cut angle of each end, measured from a square cut */
  a1: number; a2: number;
  /** how far the cut of end B is turned around the axis from that of end A; 0 = both short sides on one line */
  turn: number;
  /** where the seam is, measured from the short side of end A */
  seam: number;
  hole?: undefined;
};

export const MITER_TOLERANCE_MM = 0.1;
export const MITER_MAX_ANGLE = 80;
const rad = (d: number) => (d * Math.PI) / 180;

export const meanDiameter = (s: Pick<MiterShape, "d" | "basis" | "t">) => (s.basis === "inside" ? s.d + s.t : s.basis === "outside" ? s.d - s.t : s.d);

/** Heights of the two cut edges of the flat pattern at distance `x` from the seam. */
export function miterEdges(s: MiterShape, x: number): { bottom: number; top: number } {
  const r = meanDiameter(s) / 2, k1 = r * Math.tan(rad(s.a1)), k2 = r * Math.tan(rad(s.a2));
  const q = rad(s.seam) + x / r;
  return { bottom: k1 * (1 + Math.cos(q)), top: s.len + k1 - k2 * Math.cos(q - rad(s.turn)) };
}

export function developMiter(s: MiterShape): { outline: [number, number][]; width: number; height: number; area: number } | { error: string } {
  if (!["inside", "outside", "mean"].includes(s.basis)) return { error: "Choose whether the diameter is inside, outside or mean." };
  const dm = meanDiameter(s), r = dm / 2;
  if (![s.d, s.t, s.len, dm].every((v) => v > 0)) return { error: "Enter the diameter, thickness and length." };
  if (![s.a1, s.a2].every((v) => v >= 0 && v <= MITER_MAX_ANGLE)) return { error: `Cut angles must be from 0 to ${MITER_MAX_ANGLE}°.` };
  if (!(s.a1 > 0 || s.a2 > 0)) return { error: "Both ends are square: use Cylinder instead." };
  if (!Number.isFinite(s.turn) || !Number.isFinite(s.seam)) return { error: "Enter the turn and seam angles." };
  const k1 = r * Math.tan(rad(s.a1)), k2 = r * Math.tan(rad(s.a2));
  // the shortest length anywhere around the pipe
  if (!(s.len - Math.hypot(k1 + k2 * Math.cos(rad(s.turn)), k2 * Math.sin(rad(s.turn))) > 0)) return { error: "The two cuts cross each other: make the length longer or the angles smaller." };

  const width = Math.PI * dm;
  const step = r * Math.sqrt((8 * MITER_TOLERANCE_MM) / Math.max(k1, k2));
  const n = Math.max(16, Math.ceil(width / step));
  const xs = Array.from({ length: n + 1 }, (_, i) => (width * i) / n);
  // the highest and lowest points of both curves, exactly
  for (const q of [0, 180, s.turn, s.turn + 180]) {
    const x = ((((q - s.seam) % 360) + 360) % 360) / 360 * width;
    if (x > 1e-6 && x < width - 1e-6) xs.push(x);
  }
  xs.sort((a, b) => a - b);
  const bottom = xs.map((x): [number, number] => [x, miterEdges(s, x).bottom]);
  const top = xs.map((x): [number, number] => [x, miterEdges(s, x).top]);
  const low = Math.min(...bottom.map((p) => p[1]));
  const outline = [...bottom, ...top.reverse()].map(([x, y]): [number, number] => [x, y - low]);
  return { outline, width, height: Math.max(...outline.map((p) => p[1])), area: width * s.len };
}
