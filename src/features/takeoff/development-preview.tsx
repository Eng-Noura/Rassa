// The flat pattern of the part, drawn to fit its box, with its overall sizes (mm).
type Loop = [number, number][];

const W = 320, H = 240, LEFT = 34, TOP = 28, PAD = 10;
const mm = (v: number) => String(Math.round(v * 10) / 10);

export function DevelopmentPreview({ geo }: { geo: { outer: Loop; holes: Loop[] } }) {
  const xs = geo.outer.map((p) => p[0]), ys = geo.outer.map((p) => p[1]);
  const minX = Math.min(...xs), minY = Math.min(...ys);
  const w = Math.max(...xs) - minX, h = Math.max(...ys) - minY;
  const sc = Math.min((W - LEFT - PAD) / Math.max(w, 1e-9), (H - TOP - PAD) / Math.max(h, 1e-9));
  const dw = w * sc, dh = h * sc;
  const x0 = LEFT + (W - LEFT - PAD - dw) / 2, y0 = TOP + (H - TOP - PAD - dh) / 2;
  const path = (pts: Loop) => pts.map((p, i) => `${i ? "L" : "M"}${(x0 + (p[0] - minX) * sc).toFixed(1)} ${(y0 + dh - (p[1] - minY) * sc).toFixed(1)}`).join(" ") + "Z";
  const top = y0 - 10, side = x0 - 10;
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label={`Flat pattern, ${mm(w)} by ${mm(h)} mm`}>
      <path d={[geo.outer, ...geo.holes].map(path).join(" ")} fillRule="evenodd" className="fill-primary/15 stroke-primary" strokeWidth="1.5" />
      <path d={`M${x0} ${top}h${dw}M${x0} ${top - 4}v8M${x0 + dw} ${top - 4}v8M${side} ${y0}v${dh}M${side - 4} ${y0}h8M${side - 4} ${y0 + dh}h8`} className="fill-none stroke-muted-foreground" strokeWidth="1" />
      <text x={x0 + dw / 2} y={top - 6} textAnchor="middle" fontSize="12" className="fill-foreground">{mm(w)} mm</text>
      <text transform={`translate(${side - 7} ${y0 + dh / 2}) rotate(-90)`} textAnchor="middle" fontSize="12" className="fill-foreground">{mm(h)} mm</text>
    </svg>
  );
}
