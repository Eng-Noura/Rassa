// Flat patterns of a round segmented (gore / lobster-back) elbow. All sizes in mm. Pure.
export interface ElbowSpec { od: number; thk: number; radius: number; angle: number; gores: number }
export interface Gore { name: string; kind: "end" | "middle"; seam: "throat" | "back"; outline: [number, number][] }

/** What is wrong with the sizes, or "" when the elbow can be developed. */
export function elbowProblem({ od, thk, radius, angle, gores }: ElbowSpec): string {
  if (!(od > 0) || !(thk > 0) || !(thk < od / 2)) return "Enter the outside diameter and a thickness smaller than the radius of the pipe.";
  if (!(radius > od / 2)) return "The bend radius must be larger than half the outside diameter.";
  if (!(angle > 0 && angle <= 180)) return "The bend angle must be between 0 and 180°.";
  if (!(Number.isInteger(gores) && gores >= 2 && gores <= 30)) return "Use 2 to 30 segments.";
  if (angle / (2 * (gores - 1)) >= 80) return "Use more segments for this angle.";
  return "";
}

/**
 * N segments make N − 1 mitre joints, so each half joint cuts at angle / (2(N − 1)). The two end segments have one
 * mitred edge, the others two. Developed on the mean diameter (OD − t). Seams alternate between throat and back, so
 * that the longitudinal welds of neighbouring segments do not meet.
 */
export function elbowGores(spec: ElbowSpec, points = 180): Gore[] {
  const r = (spec.od - spec.thk) / 2;
  const slope = Math.tan((spec.angle / (2 * (spec.gores - 1))) * (Math.PI / 180));
  return Array.from({ length: spec.gores }, (_, i) => {
    const end = i === 0 || i === spec.gores - 1;
    const seam = i % 2 ? "back" as const : "throat" as const;
    // length from the segment's mid plane (or square end) to a mitre, at x along the developed circumference
    const rise = (x: number) => slope * (spec.radius - (seam === "throat" ? r : -r) * Math.cos(x / r));
    const xs = Array.from({ length: points + 1 }, (_, k) => (2 * Math.PI * r * k) / points);
    const top = xs.map((x): [number, number] => [x, rise(x)]).reverse();
    const bottom = xs.map((x): [number, number] => [x, end ? 0 : -rise(x)]);
    const low = Math.min(...bottom.map((p) => p[1]));
    const outline = [...(end ? [bottom[0], bottom[points]] : bottom), ...top].map(([x, y]): [number, number] => [x, y - low]);
    return { name: `G${i + 1}`, kind: end ? "end" : "middle", seam, outline };
  });
}
