// View-only 3D meshes for the library cards and the 3D Preview. Never a source of dimensions.
export type V = [number, number, number];
export type Face = V[];

const TAU = Math.PI * 2;
export const ring = (r: number, y: number, n = 32, sweep = TAU): V[] =>
  Array.from({ length: n + 1 }, (_, i) => [r * Math.cos((sweep * i) / n), y, r * Math.sin((sweep * i) / n)]);
/** `n` points round a rectangle, in step with ring() so the two can be joined. */
export const rect = (w: number, d: number, y: number, n = 32, dx = 0): V[] =>
  ring(1, y, n).map(([x, , z]) => { const k = Math.max(Math.abs(x), Math.abs(z)); return [dx + (x / k) * (w / 2), y, (z / k) * (d / 2)]; });
export const loft = (a: V[], b: V[]): Face[] => a.slice(1).map((p, i) => [a[i], p, b[i + 1], b[i]]);

/**
 * A cone with the cut lines of its pieces. The surface is built in small faces whose edges fall on the cuts, so that the
 * renderer can hide the lines on the far side. A "line" is a two-point face.
 */
export function cutCone(r1: number, r2: number, h: number, around: number, along: number): { faces: Face[]; lines: Face[] } {
  const n = around * Math.ceil(48 / around), perBand = Math.ceil(12 / along), rows = along * perBand;
  const rings = Array.from({ length: rows + 1 }, (_, j) => ring(r1 + ((r2 - r1) * j) / rows, (h * j) / rows, n));
  const faces = rings.slice(1).flatMap((b, j) => loft(rings[j], b));
  const lines: Face[] = [];
  for (let band = 1; band < along; band++) {
    const c = rings[band * perBand];
    for (let i = 0; i < n; i++) lines.push([c[i], c[i + 1]]);
  }
  if (around > 1) {
    for (let k = 0; k < around; k++) {
      const i = (k * n) / around;
      for (let j = 0; j < rows; j++) lines.push([rings[j][i], rings[j + 1][i]]);
    }
  }
  return { faces, lines };
}

/** A round pipe along a path lying in the x-y plane. */
export function tube(path: [number, number][], r: number, n = 24): Face[] {
  const rings = path.map((p, i) => {
    const a = path[Math.max(0, i - 1)], b = path[Math.min(path.length - 1, i + 1)];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const nx = -(b[1] - a[1]) / len, ny = (b[0] - a[0]) / len;
    return Array.from({ length: n + 1 }, (_, k): V => { const t = (TAU * k) / n; return [p[0] + nx * r * Math.cos(t), p[1] + ny * r * Math.cos(t), r * Math.sin(t)]; });
  });
  return rings.slice(1).flatMap((ringB, i) => loft(rings[i], ringB));
}
export const bend = (radius: number, angle: number, steps: number): [number, number][] =>
  Array.from({ length: steps + 1 }, (_, i) => { const t = ((angle * Math.PI) / 180) * (i / steps); return [radius * Math.sin(t), radius * Math.cos(t)]; });

export type Thumb = "cone" | "cylinder" | "branch" | "elbow" | "transition" | "bend" | "breeches" | "pipecut" | "cap" | "duct1" | "duct2" | "helical" | "chute" | "pyramid" | "other";

export function thumbMesh(kind: Thumb): Face[] {
  switch (kind) {
    case "cone": return loft(ring(10, 0), ring(3, 18));
    case "cylinder": return loft(ring(8, 0), ring(8, 18));
    case "branch": return [...tube([[0, -10], [0, 0]], 4), ...tube([[0, 0], [-8, 9]], 4), ...tube([[0, 0], [8, 9]], 4)];
    case "breeches": return [...tube([[-11, 0], [11, 0]], 4), ...tube([[0, -10], [0, 10]], 4)];
    case "elbow": return tube(bend(12, 90, 18), 5);
    case "bend": return tube(bend(13, 110, 5), 4);
    case "transition": return loft(rect(20, 20, 0), ring(5, 13));
    case "pipecut": return tube([[-13, -3], [13, 4]], 4.5);
    case "cap": return Array.from({ length: 6 }, (_, i) => { const a = (i * Math.PI) / 12, b = ((i + 1) * Math.PI) / 12; return loft(ring(11 * Math.cos(a), 8 * Math.sin(a)), ring(11 * Math.cos(b), 8 * Math.sin(b))); }).flat();
    case "duct1": return loft(rect(9, 9, -12), rect(9, 9, 12));
    case "duct2": return [...loft(rect(9, 9, -10), rect(9, 9, 2)), ...loft(rect(9, 9, 2), rect(9, 9, 10, 32, 12))];
    case "chute": return [...loft(rect(8, 8, -10), rect(8, 8, -1)), ...loft(rect(8, 8, -1), rect(19, 15, 10))];
    case "pyramid": return loft(rect(20, 20, 0), rect(0.01, 0.01, 15));
    case "helical": return [...tube([[-14, 0], [14, 0]], 1.5, 10), ...Array.from({ length: 60 }, (_, i): Face => {
      const p = (k: number, r: number): V => [-12 + k * 0.4, r * Math.cos(k * 0.32), r * Math.sin(k * 0.32)];
      return [p(i, 1.5), p(i, 7), p(i + 1, 7), p(i + 1, 1.5)];
    })];
    case "other": return [...tube([[-10, 0], [10, 0]], 4), ...tube([[-7, -8], [-7, 8]], 3), ...tube([[7, -8], [7, 8]], 3)];
  }
}
