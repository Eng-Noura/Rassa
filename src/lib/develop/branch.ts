// A branch set on a main pipe, square or inclined, on or off the centre of the main: the branch flat pattern and the hole in the main. Pure, mm.
// Patterns are on the mean diameter, with no weld, bevel or root gap allowance.
export interface BranchSpec {
  /** outside diameter and wall of the main pipe */
  od: number; thk: number;
  /** outside diameter and wall of the branch */
  branchOd: number; branchThk: number;
  /** between the two axes, degrees; 90 is a square branch */
  angle: number;
  /** distance between the two axes; 0 = on centre, positive towards the top of the hole pattern */
  offset: number;
  /** along the main, from its start to where the two axes cross; 0 or left out = hole centred */
  position?: number;
  /** branch passes through the wall and ends flush inside; otherwise it sits on the main */
  setIn?: boolean;
  /** shortest length of the branch, from the cut to its square end (the acute side when inclined) */
  length: number;
  /** length of main pipe to develop with its hole; 0 = branch only */
  mainLength: number;
}
export type Pt = [number, number];
export interface BranchPiece { name: "branch" | "main"; thk: number; outline: Pt[]; holes: Pt[][]; w: number; h: number; areaM2: number; /** branch only: where the seam is, degrees round from the line facing along the main */ seamDeg?: number }

const N = 72; // points round the pipe: one every 5°

/** The sizes as typed in the form -> numbers. Used by the screen and by the server, so both work out the same patterns. */
export function branchSpec(form: Record<string, string>): BranchSpec {
  const n = (k: string) => Number((form[k] ?? "").replace(",", "."));
  return { od: n("od"), thk: n("thk"), branchOd: n("branchOd"), branchThk: n("branchThk"), length: n("length"), mainLength: n("mainLength"), angle: n("angle"), offset: n("offset"), position: n("position"), setIn: form.connection === "in" };
}

export function branchProblem(s: BranchSpec): string {
  if (![s.od, s.thk, s.branchOd, s.branchThk, s.length].every((v) => v > 0)) return "Enter both diameters, both wall thicknesses and the branch length.";
  if (s.thk * 2 >= s.od || s.branchThk * 2 >= s.branchOd) return "A wall must be thinner than half its diameter.";
  if (s.branchOd > s.od) return "The branch cannot be larger than the main pipe.";
  if (Math.abs(s.offset) + s.branchOd / 2 > s.od / 2) return `The branch passes the side of the main pipe. The offset can be ${Math.floor((s.od - s.branchOd) / 2)} mm at most.`;
  if (s.setIn && Math.abs(s.offset) + s.branchOd / 2 > s.od / 2 - s.thk) return "A penetrating branch must fit inside the bore of the main pipe. Reduce the offset or the branch size, or use saddle.";
  if (!(s.angle >= 15 && s.angle <= 90)) return "The branch angle must be from 15° to 90°.";
  if (s.mainLength) {
    const need = span(holeAlong(s));
    const along = holeAlong(s), x = crossing(s, along);
    if (s.position && (x + Math.min(...along) <= 0 || x + Math.max(...along) >= s.mainLength)) return "The hole runs off the end of the main pipe. Change the branch position or the main length.";
    if (!(s.mainLength > need)) return `The main pipe length must be more than the hole, ${Math.ceil(need)} mm.`;
  }
  return "";
}

const area = (p: Pt[]) => Math.abs(p.reduce((sum, a, i) => { const b = p[(i + 1) % p.length]; return sum + a[0] * b[1] - b[0] * a[1]; }, 0)) / 2;

const turn = (i: number) => (2 * Math.PI * i) / N;
/** Distance along the branch axis, from the main axis, to the outside of the main: line `a` round a branch of radius r. */
const reach = (s: BranchSpec, r: number, a: number, R = s.od / 2) => {
  const b = (s.angle * Math.PI) / 180;
  return (Math.sqrt(R ** 2 - (s.offset + r * Math.sin(a)) ** 2) + r * Math.cos(a) * Math.cos(b)) / Math.sin(b);
};
/** Where each hole point lies along the main, from the point where the two axes cross. */
function holeAlong(s: BranchSpec): number[] {
  const b = (s.angle * Math.PI) / 180, ri = holeRadius(s);
  return Array.from({ length: N }, (_, i) => reach(s, ri, turn(i)) * Math.cos(b) + ri * Math.cos(turn(i)) * Math.sin(b));
}
const holeRadius = (s: BranchSpec) => s.branchOd / 2 - (s.setIn ? 0 : s.branchThk);
/** Where the two axes cross, measured from the start of the main. */
function crossing(s: BranchSpec, along = holeAlong(s)) {
  return s.position || s.mainLength / 2 - (Math.max(...along) + Math.min(...along)) / 2;
}
const span = (v: number[]) => Math.max(...v) - Math.min(...v);

export function branchPieces(s: BranchSpec): BranchPiece[] {
  if (branchProblem(s)) return [];
  const R = s.od / 2, r = (s.branchOd - s.branchThk) / 2;
  // the shortest line of the branch is where its cut reaches furthest from the main axis; the seam goes there
  let seam = 0;
  for (let d = 1; d < 360; d++) if (reach(s, r, (d * Math.PI) / 180) > reach(s, r, (seam * Math.PI) / 180) + 1e-9) seam = d;
  const from = (seam * Math.PI) / 180;
  const cutR = s.setIn ? R - s.thk : R; // the surface of the main that the branch end follows
  // drawn as seen from outside the pipe, which matters once the branch is off centre
  const top: Pt[] = Array.from({ length: N + 1 }, (_, i) => [r * turn(i), s.length + reach(s, r, from) - reach(s, r, from - turn(i), cutR)]);
  const w = 2 * Math.PI * r, h = Math.max(...top.map((p) => p[1]));
  const outline: Pt[] = [[0, 0], [w, 0], ...top.reverse()];
  const pieces: BranchPiece[] = [{ name: "branch", thk: s.branchThk, outline, holes: [], w, h, areaM2: area(outline) / 1e6, seamDeg: seam }];
  if (s.mainLength > 0) {
    const L = s.mainLength, C = Math.PI * (s.od - s.thk), ri = holeRadius(s);
    // saddle: the hole is the bore of the branch; penetrating: its outside, seen on the main and unrolled; the seam is opposite it
    const along = holeAlong(s), shift = crossing(s, along);
    const hole: Pt[] = Array.from({ length: N }, (_, i) => [along[i] + shift, C / 2 + ((s.od - s.thk) / 2) * Math.asin((s.offset + ri * Math.sin(turn(i))) / R)]);
    const sheet: Pt[] = [[0, 0], [L, 0], [L, C], [0, C]];
    pieces.push({ name: "main", thk: s.thk, outline: sheet, holes: [hole], w: L, h: C, areaM2: (area(sheet) - area(hole)) / 1e6 });
  }
  return pieces;
}

export type P3 = [number, number, number];
export interface Dim { id: "od" | "branchOd" | "thk" | "branchThk" | "mainLength" | "length" | "angle" | "position"; label: string; line: P3[] }

/** The joint in 3D (x along the main, z up) with its dimension lines, from the same sizes as the flat patterns. */
export function branchModel(s: BranchSpec): { faces: P3[][]; dims: Dim[] } {
  if (branchProblem(s)) return { faces: [], dims: [] };
  const R = s.od / 2, r = s.branchOd / 2, b = (s.angle * Math.PI) / 180;
  const x0 = s.mainLength ? crossing(s) : 0;
  const L = s.mainLength || 3 * s.od, start = s.mainLength ? 0 : -L / 2;
  const end = s.length + Math.max(...Array.from({ length: N }, (_, i) => reach(s, r, turn(i))));
  const main = (x: number, a: number): P3 => [x, R * Math.cos(a), R * Math.sin(a)];
  const arm = (t: number, a: number, q = r): P3 => [x0 + t * Math.cos(b) + q * Math.cos(a) * Math.sin(b), s.offset + q * Math.sin(a), t * Math.sin(b) - q * Math.cos(a) * Math.cos(b)];
  const faces: P3[][] = [];
  const K = 36, at = (i: number) => (2 * Math.PI * i) / K;
  for (let i = 0; i < K; i++) {
    for (let j = 0; j < 12; j++) {
      const a = start + (L * j) / 12, c = start + (L * (j + 1)) / 12;
      faces.push([main(a, at(i)), main(c, at(i)), main(c, at(i + 1)), main(a, at(i + 1))]);
    }
    const t1 = reach(s, r, at(i)), t2 = reach(s, r, at(i + 1));
    for (let j = 0; j < 6; j++) {
      const p = (t: number, k: number) => t + ((end - t) * k) / 6;
      faces.push([arm(p(t1, j), at(i)), arm(p(t2, j), at(i + 1)), arm(p(t2, j + 1), at(i + 1)), arm(p(t1, j + 1), at(i))]);
    }
  }
  const g = R * 0.3, first = start - g;
  const dims: Dim[] = [
    { id: "od", label: "D1", line: [[first, 0, -R], [first, 0, R]] },
    { id: "thk", label: "T1", line: [[start, 0, R - s.thk], [start, 0, R]] },
    { id: "branchOd", label: "D2", line: [arm(end + g, 0), arm(end + g, Math.PI)] },
    { id: "branchThk", label: "T2", line: [arm(end, Math.PI / 2, r - s.branchThk), arm(end, Math.PI / 2)] },
    { id: "length", label: "L2", line: [arm(reach(s, r, 0), 0, r + g / 2), arm(end, 0, r + g / 2)] },
    { id: "angle", label: "θ", line: Array.from({ length: 13 }, (_, i): P3 => [x0 + (R + g) * Math.cos((b * i) / 12), s.offset, (R + g) * Math.sin((b * i) / 12)]) },
  ];
  if (s.mainLength) dims.push(
    { id: "mainLength", label: "L1", line: [[0, 0, -R - 2 * g], [L, 0, -R - 2 * g]] },
    { id: "position", label: "X", line: [[0, 0, -R - g], [x0, 0, -R - g]] },
  );
  return { faces, dims };
}
