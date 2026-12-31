// What the machine really cuts on one sheet: an edge shared by two parts is cut once, and an edge that lies on the
// border of the stock sheet is not cut at all. Returns how much to take off the sum of the outlines. Pure.
type Pt = [number, number];

export function savedCut(rings: Pt[][], W: number, H: number, tol = 0.01): number {
  const lines = new Map<string, [number, number][]>();
  let saved = 0;
  for (const ring of rings) {
    for (let k = 0; k < ring.length; k++) {
      const a = ring[k]!, b = ring[(k + 1) % ring.length]!;
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (len < tol) continue;
      const onBorder = (axis: 0 | 1, at: number) => Math.abs(a[axis] - at) < tol && Math.abs(b[axis] - at) < tol;
      if (onBorder(0, 0) || onBorder(0, W) || onBorder(1, 0) || onBorder(1, H)) {
        saved += len;
        continue;
      }
      // the straight line the edge lies on, and where along it
      let ux = (b[0] - a[0]) / len, uy = (b[1] - a[1]) / len;
      if (ux < -1e-9 || (Math.abs(ux) <= 1e-9 && uy < 0)) { ux = -ux; uy = -uy; }
      const key = `${Math.round(Math.atan2(uy, ux) * 1e4)}:${Math.round((a[1] * ux - a[0] * uy) * 10)}`;
      const s = a[0] * ux + a[1] * uy, e = b[0] * ux + b[1] * uy;
      const list = lines.get(key) ?? [];
      list.push([Math.min(s, e), Math.max(s, e)]);
      lines.set(key, list);
    }
  }
  for (const list of lines.values()) {
    list.sort((p, q) => p[0] - q[0]);
    let end = -Infinity;
    for (const [s, e] of list) {
      saved += Math.max(0, Math.min(e, end) - s);
      end = Math.max(end, e);
    }
  }
  return saved;
}
