// Fold (press) lines of an unrolled cone: rays from the apex that split the opening into equal sections,
// as Plate 'n' Sheet draws them, plus one at every sharp corner of a cut edge.
type P = [number, number];

export function foldLines(outline: P[], apex: P, sections: number): [P, P][] {
  if (!(sections >= 2) || outline.length < 3) return [];
  const pts = outline.map(([x, y]) => [x - apex[0], y - apex[1]] as P);
  const turn = 2 * Math.PI, wrap = (v: number) => ((v % turn) + turn) % turn;
  const angles = pts.filter((q) => Math.hypot(...q) > 1e-6).map((q) => wrap(Math.atan2(q[1], q[0]))).sort((a, b) => a - b);
  // the widest gap between the points' directions is the opening of the pattern
  let from = angles[0], gap = angles[0] + turn - angles[angles.length - 1];
  for (let i = 1; i < angles.length; i++) if (angles[i] - angles[i - 1] > gap) { gap = angles[i] - angles[i - 1]; from = angles[i]; }
  const sweep = turn - gap;

  const at = Array.from({ length: sections - 1 }, (_, i) => from + (sweep * (i + 1)) / sections);
  pts.forEach((q, i) => {
    const prev = pts[(i + pts.length - 1) % pts.length], next = pts[(i + 1) % pts.length];
    const bend = Math.abs(Math.atan2(next[1] - q[1], next[0] - q[0]) - Math.atan2(q[1] - prev[1], q[0] - prev[0]));
    const along = wrap(Math.atan2(q[1], q[0]) - from);
    if (Math.min(bend, turn - bend) > Math.PI / 12 && along > 0.01 && along < sweep - 0.01 && Math.hypot(...q) > 1e-6) at.push(from + along);
  });

  const out: [P, P][] = [];
  for (const th of at) {
    const dx = Math.cos(th), dy = Math.sin(th);
    const hits: number[] = [];
    pts.forEach((a, i) => {
      const b = pts[(i + 1) % pts.length], ex = b[0] - a[0], ey = b[1] - a[1];
      const den = dx * ey - dy * ex;
      if (Math.abs(den) < 1e-9) return;
      const s = (a[0] * ey - a[1] * ex) / den, u = (a[0] * dy - a[1] * dx) / den;
      if (s >= -1e-6 && u >= -1e-9 && u <= 1 + 1e-9) hits.push(Math.max(0, s));
    });
    if (!hits.length) continue;
    const far = Math.max(...hits);
    const near = Math.min(...hits) < far - 1e-6 ? Math.min(...hits) : 0; // a pointed cone starts at its apex
    const pt = (s: number): P => [apex[0] + s * dx, apex[1] + s * dy];
    out.push([pt(near), pt(far)]);
  }
  return out;
}
