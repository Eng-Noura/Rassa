// Flat patterns of a truncated (or pointed) cone cut into pieces. All sizes in mm. Pure.
// `around` cuts run from the apex (along the side), `along` cuts run round the cone, at equal steps of its height.

export interface ConeSplit { around: number; along: number }
export interface ConeSpec extends ConeSplit { d1: number; d2: number; h: number }

export const CONE_MAX_AROUND = 36;
export const CONE_MAX_ALONG = 20;
/** Largest distance (mm) between a true arc and the polyline drawn for it. */
const TOLERANCE_MM = 0.05;

/** One band of the cone: `around` identical pieces. B1 is at the bottom. */
export interface ConePiece {
  name: string;
  /** how many of this piece one cone needs */
  count: number;
  outline: [number, number][];
  w: number; h: number; areaMm2: number;
  /** diameters of the band's bottom and top edges, and its vertical height */
  dBottom: number; dTop: number; height: number;
}

export const isSplit = (s: Partial<ConeSplit> | null | undefined): boolean => (s?.around ?? 1) > 1 || (s?.along ?? 1) > 1;

/** What is wrong with the sizes, or "" when the cone can be cut. */
export function coneSplitProblem({ d1, d2, h, around, along }: ConeSpec): string {
  if (!(d1 > 0 && h > 0 && d2 >= 0)) return "Enter the diameters and the height.";
  if (!(d2 < d1)) return "The top diameter must be smaller than the bottom diameter.";
  if (!(Number.isInteger(around) && around >= 1 && around <= CONE_MAX_AROUND)) return `Pieces around: 1 to ${CONE_MAX_AROUND}.`;
  if (!(Number.isInteger(along) && along >= 1 && along <= CONE_MAX_ALONG)) return `Pieces along the height: 1 to ${CONE_MAX_ALONG}.`;
  return "";
}

/** Points on an arc of radius `r` round 0,0 from `a0` to `a1` (radians, both ends included). */
function arc(r: number, a0: number, a1: number): [number, number][] {
  const step = 2 * Math.acos(Math.max(-1, 1 - TOLERANCE_MM / Math.max(r, TOLERANCE_MM)));
  const n = Math.min(2000, Math.max(8, Math.ceil(Math.abs(a1 - a0) / Math.max(step, 1e-4))));
  return Array.from({ length: n + 1 }, (_, i): [number, number] => {
    const a = a0 + ((a1 - a0) * i) / n;
    return [r * Math.cos(a), r * Math.sin(a)];
  });
}

/** One piece per band, bottom first. Empty when the sizes are not valid. */
export function conePieces(spec: ConeSpec): ConePiece[] {
  if (coneSplitProblem(spec)) return [];
  const { d1, d2, h, around, along } = spec;
  const slant = Math.hypot(h, (d1 - d2) / 2);
  const outer = (slant * d1) / (d1 - d2); // from the apex to the bottom edge
  const half = (Math.PI * d1) / outer / 2 / around; // half the opening of one piece
  return Array.from({ length: along }, (_, i) => {
    const rOut = outer - (slant * i) / along;
    const rIn = outer - (slant * (i + 1)) / along;
    const pointed = rIn <= 1e-6;
    const raw = [...arc(rOut, -half, half), ...(pointed ? [[0, 0] as [number, number]] : arc(rIn, half, -half))];
    const x0 = Math.min(...raw.map((p) => p[0])), y0 = Math.min(...raw.map((p) => p[1]));
    const outline = raw.map(([x, y]): [number, number] => [x - x0, y - y0]);
    const areaMm2 = Math.abs(outline.reduce((s, p, k) => { const q = outline[(k + 1) % outline.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0)) / 2;
    return {
      name: `B${i + 1}`, count: around, outline,
      w: Math.max(...outline.map((p) => p[0])), h: Math.max(...outline.map((p) => p[1])), areaMm2,
      dBottom: d1 - ((d1 - d2) * i) / along, dTop: d1 - ((d1 - d2) * (i + 1)) / along, height: h / along,
    };
  });
}
