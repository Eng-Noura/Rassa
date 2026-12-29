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
  /** shortest length of the branch, from the cut to its square end (the acute side when inclined) */
  length: number;
  /** length of main pipe to develop with its hole; 0 = branch only */
  mainLength: number;
}
export type Pt = [number, number];
export interface BranchPiece { name: "branch" | "main"; thk: number; outline: Pt[]; holes: Pt[][]; w: number; h: number; areaM2: number; /** branch only: where the seam is, degrees round from the line facing along the main */ seamDeg?: number }

const N = 72; // points round the pipe: one every 5°

export function branchProblem(s: BranchSpec): string {
  if (![s.od, s.thk, s.branchOd, s.branchThk, s.length].every((v) => v > 0)) return "Enter both diameters, both wall thicknesses and the branch length.";
  if (s.thk * 2 >= s.od || s.branchThk * 2 >= s.branchOd) return "A wall must be thinner than half its diameter.";
  if (s.branchOd > s.od) return "The branch cannot be larger than the main pipe.";
  if (Math.abs(s.offset) + s.branchOd / 2 > s.od / 2) return `The branch passes the side of the main pipe. The offset can be ${Math.floor((s.od - s.branchOd) / 2)} mm at most.`;
  if (!(s.angle >= 15 && s.angle <= 90)) return "The branch angle must be from 15° to 90°.";
  if (s.mainLength) {
    const need = span(holeAlong(s));
    if (!(s.mainLength > need)) return `The main pipe length must be more than the hole, ${Math.ceil(need)} mm.`;
  }
  return "";
}

const area = (p: Pt[]) => Math.abs(p.reduce((sum, a, i) => { const b = p[(i + 1) % p.length]; return sum + a[0] * b[1] - b[0] * a[1]; }, 0)) / 2;

const turn = (i: number) => (2 * Math.PI * i) / N;
/** Distance along the branch axis, from the main axis, to the outside of the main: line `a` round a branch of radius r. */
const reach = (s: BranchSpec, r: number, a: number) => {
  const b = (s.angle * Math.PI) / 180;
  return (Math.sqrt((s.od / 2) ** 2 - (s.offset + r * Math.sin(a)) ** 2) + r * Math.cos(a) * Math.cos(b)) / Math.sin(b);
};
/** Where each hole point lies along the main, from the point where the two axes cross. */
function holeAlong(s: BranchSpec): number[] {
  const b = (s.angle * Math.PI) / 180, ri = s.branchOd / 2 - s.branchThk;
  return Array.from({ length: N }, (_, i) => reach(s, ri, turn(i)) * Math.cos(b) + ri * Math.cos(turn(i)) * Math.sin(b));
}
const span = (v: number[]) => Math.max(...v) - Math.min(...v);

export function branchPieces(s: BranchSpec): BranchPiece[] {
  if (branchProblem(s)) return [];
  const R = s.od / 2, r = (s.branchOd - s.branchThk) / 2;
  // the shortest line of the branch is where its cut reaches furthest from the main axis; the seam goes there
  let seam = 0;
  for (let d = 1; d < 360; d++) if (reach(s, r, (d * Math.PI) / 180) > reach(s, r, (seam * Math.PI) / 180) + 1e-9) seam = d;
  const from = (seam * Math.PI) / 180;
  // drawn as seen from outside the pipe, which matters once the branch is off centre
  const top: Pt[] = Array.from({ length: N + 1 }, (_, i) => [r * turn(i), s.length + reach(s, r, from) - reach(s, r, from - turn(i))]);
  const w = 2 * Math.PI * r, h = Math.max(...top.map((p) => p[1]));
  const outline: Pt[] = [[0, 0], [w, 0], ...top.reverse()];
  const pieces: BranchPiece[] = [{ name: "branch", thk: s.branchThk, outline, holes: [], w, h, areaM2: area(outline) / 1e6, seamDeg: seam }];
  if (s.mainLength > 0) {
    const L = s.mainLength, C = Math.PI * (s.od - s.thk), ri = s.branchOd / 2 - s.branchThk;
    // the hole is the bore of the branch, seen on the main and unrolled; the seam is opposite it
    const along = holeAlong(s), shift = L / 2 - (Math.max(...along) + Math.min(...along)) / 2;
    const hole: Pt[] = Array.from({ length: N }, (_, i) => [along[i] + shift, C / 2 + ((s.od - s.thk) / 2) * Math.asin((s.offset + ri * Math.sin(turn(i))) / R)]);
    const sheet: Pt[] = [[0, 0], [L, 0], [L, C], [0, C]];
    pieces.push({ name: "main", thk: s.thk, outline: sheet, holes: [hole], w: L, h: C, areaM2: (area(sheet) - area(hole)) / 1e6 });
  }
  return pieces;
}
