// A 90° branch set on a main pipe, both axes crossing: the branch flat pattern and the hole in the main. Pure, mm.
// Patterns are on the mean diameter, with no weld, bevel or root gap allowance.
export interface BranchSpec {
  /** outside diameter and wall of the main pipe */
  od: number; thk: number;
  /** outside diameter and wall of the branch */
  branchOd: number; branchThk: number;
  /** from the outside of the main to the branch end, measured where the branch is shortest */
  length: number;
  /** length of main pipe to develop with its hole; 0 = branch only */
  mainLength: number;
}
export type Pt = [number, number];
export interface BranchPiece { name: "branch" | "main"; thk: number; outline: Pt[]; holes: Pt[][]; w: number; h: number; areaM2: number }

const N = 72; // points round the pipe: one every 5°

export function branchProblem(s: BranchSpec): string {
  if (![s.od, s.thk, s.branchOd, s.branchThk, s.length].every((v) => v > 0)) return "Enter both diameters, both wall thicknesses and the branch length.";
  if (s.thk * 2 >= s.od || s.branchThk * 2 >= s.branchOd) return "A wall must be thinner than half its diameter.";
  if (s.branchOd > s.od) return "The branch cannot be larger than the main pipe.";
  if (s.mainLength && !(s.mainLength > s.branchOd)) return "The main pipe length must be more than the branch diameter.";
  return "";
}

const area = (p: Pt[]) => Math.abs(p.reduce((sum, a, i) => { const b = p[(i + 1) % p.length]; return sum + a[0] * b[1] - b[0] * a[1]; }, 0)) / 2;

export function branchPieces(s: BranchSpec): BranchPiece[] {
  if (branchProblem(s)) return [];
  const R = s.od / 2, r = (s.branchOd - s.branchThk) / 2;
  const turn = (i: number) => (2 * Math.PI * i) / N;
  // the branch is unrolled from the seam on its shortest line; it gets longer towards the sides of the main
  const top: Pt[] = Array.from({ length: N + 1 }, (_, i) => [r * turn(i), s.length + R - Math.sqrt(R * R - (r * Math.sin(turn(i))) ** 2)]);
  const w = 2 * Math.PI * r, h = Math.max(...top.map((p) => p[1]));
  const outline: Pt[] = [[0, 0], [w, 0], ...top.reverse()];
  const pieces: BranchPiece[] = [{ name: "branch", thk: s.branchThk, outline, holes: [], w, h, areaM2: area(outline) / 1e6 }];
  if (s.mainLength > 0) {
    const L = s.mainLength, C = Math.PI * (s.od - s.thk), ri = s.branchOd / 2 - s.branchThk;
    // the hole is the bore of the branch, seen on the main and unrolled; the seam is opposite it
    const hole: Pt[] = Array.from({ length: N }, (_, i) => [L / 2 + ri * Math.cos(turn(i)), C / 2 + ((s.od - s.thk) / 2) * Math.asin((ri * Math.sin(turn(i))) / R)]);
    const sheet: Pt[] = [[0, 0], [L, 0], [L, C], [0, C]];
    pieces.push({ name: "main", thk: s.thk, outline: sheet, holes: [hole], w: L, h: C, areaM2: (area(sheet) - area(hole)) / 1e6 });
  }
  return pieces;
}
