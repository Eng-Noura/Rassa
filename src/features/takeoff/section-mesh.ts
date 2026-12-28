// View-only 3D of the steel section families, for the Profiles cards and the preview. Never a source of dimensions.
import { ring, loft, type Face, type V } from "./shape-3d";

type P = [number, number];

/** The families offered under Profiles, in the order shown. `id` is the family name in the section library. */
export const PROFILE_FAMILIES: { id: string; label: string }[] = [
  { id: "IPE", label: "IPE" }, { id: "IPN", label: "IPN" }, { id: "HEA", label: "HEA" }, { id: "HEB", label: "HEB" }, { id: "HEM", label: "HEM" },
  { id: "UPN", label: "UPN channel" }, { id: "Equal angles", label: "Equal angle" }, { id: "Unequal angles", label: "Unequal angle" },
  { id: "T sections", label: "T section" }, { id: "SHS", label: "Square hollow" }, { id: "RHS", label: "Rectangular hollow" }, { id: "CHS", label: "Round hollow" },
  { id: "Custom", label: "My sections" },
];

/** An I section: width b, height h, web tw, flange tf; `slope` thickens the flange towards the web (IPN). */
const iShape = (b: number, h: number, tw: number, tf: number, slope = 0): P[] => {
  const x = b / 2, y = h / 2, w = tw / 2;
  return [[-x, -y], [x, -y], [x, -y + tf - slope], [w, -y + tf + slope], [w, y - tf - slope], [x, y - tf + slope], [x, y], [-x, y], [-x, y - tf + slope], [-w, y - tf - slope], [-w, -y + tf + slope], [-x, -y + tf - slope]];
};

const OPEN: Record<string, P[]> = {
  IPE: iShape(10, 18, 1.6, 2),
  IPN: iShape(9, 18, 1.8, 2.4, 0.9),
  HEA: iShape(16, 15, 1.6, 2),
  HEB: iShape(16, 16, 2.2, 2.7),
  HEM: iShape(16, 17, 3.4, 4.2),
  UPN: [[-5, -9], [5, -9], [5, -6.4], [-2.6, -6], [-2.6, 6], [5, 6.4], [5, 9], [-5, 9]],
  "Equal angles": [[-8, -8], [8, -8], [8, -5], [-5, -5], [-5, 8], [-8, 8]],
  "Unequal angles": [[-6, -9], [6, -9], [6, -6], [-3, -6], [-3, 9], [-6, 9]],
  "T sections": [[-1.5, -9], [1.5, -9], [1.5, 6], [8, 6], [8, 9], [-8, 9], [-8, 6], [-1.5, 6]],
};

const rectLoop = (w: number, h: number): P[] => [[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2], [-w / 2, -h / 2]];
const roundLoop = (r: number): P[] => ring(r, 0, 24).map(([x, , z]): P => [x, z]);

/** The wall of a closed loop pulled along z, cut into short faces so that the painter's order stays right. */
function extrude(loop: P[], length: number, steps = 8): Face[] {
  const at = (j: number): V[] => loop.map(([x, y]) => [x, y, length * (j / steps - 0.5)]);
  return Array.from({ length: steps }, (_, j) => loft(at(j), at(j + 1))).flat();
}

export function sectionMesh(family: string, length = 34): Face[] {
  const hollow: [P[], P[]] | null =
    family === "SHS" ? [rectLoop(14, 14), rectLoop(10, 10)]
    : family === "RHS" ? [rectLoop(10, 17), rectLoop(6.5, 13.5)]
    : family === "CHS" ? [roundLoop(8), roundLoop(6)]
    : null;
  if (hollow) {
    const [outer, inner] = hollow;
    const end = (z: number) => loft(outer.map(([x, y]): V => [x, y, z]), inner.map(([x, y]): V => [x, y, z]));
    return [...extrude(outer, length), ...extrude(inner, length), ...end(length / 2), ...end(-length / 2)];
  }
  const shape = OPEN[family] ?? OPEN.IPE;
  const end = (z: number): Face => shape.map(([x, y]): V => [x, y, z]);
  return [...extrude([...shape, shape[0]], length), end(length / 2), end(-length / 2)];
}
