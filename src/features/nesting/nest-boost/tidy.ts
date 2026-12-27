// Orderly packing of rectangles (MaxRects), in whole grid cells. Deterministic: the same parts give the same layout. Pure.
export interface TidyPiece { w: number; h: number; turn: boolean; keep: boolean }
export interface TidySpot { i: number; turned: boolean; col: number; row: number }
interface Free { x: number; y: number; w: number; h: number }

type Rule = (f: Free, w: number, h: number) => [number, number];
const RULES: Rule[] = [
  (f, _w, h) => [f.y + h, f.x], // rows from the bottom
  (f, w) => [f.x + w, f.y], // columns from the left
  (f, w, h) => [Math.min(f.w - w, f.h - h), Math.max(f.w - w, f.h - h)], // tightest hole first
];
const ORDERS: ((p: TidyPiece) => [number, number])[] = [
  (p) => [p.w * p.h, Math.max(p.w, p.h)],
  (p) => [Math.max(p.w, p.h), Math.min(p.w, p.h)],
  (p) => [p.h, p.w],
  (p) => [p.w, p.h],
];
const less = (a: [number, number], b: [number, number]) => a[0] < b[0] || (a[0] === b[0] && a[1] < b[1]);

/** Removes the used rectangle from the free ones. */
function split(free: Free[], x: number, y: number, w: number, h: number): Free[] {
  const out: Free[] = [];
  for (const f of free) {
    if (x >= f.x + f.w || x + w <= f.x || y >= f.y + f.h || y + h <= f.y) { out.push(f); continue; }
    if (x > f.x) out.push({ ...f, w: x - f.x });
    if (x + w < f.x + f.w) out.push({ ...f, x: x + w, w: f.x + f.w - x - w });
    if (y > f.y) out.push({ ...f, h: y - f.y });
    if (y + h < f.y + f.h) out.push({ ...f, y: y + h, h: f.y + f.h - y - h });
  }
  const inside = (a: Free, b: Free) => a.x >= b.x && a.y >= b.y && a.x + a.w <= b.x + b.w && a.y + a.h <= b.y + b.h;
  return out.filter((a, i) => !out.some((b, j) => i !== j && inside(a, b) && (!inside(b, a) || j < i)));
}

function run(pieces: TidyPiece[], order: number[], rule: Rule, W: number, H: number): TidySpot[][] | null {
  const sheets: { free: Free[]; spots: TidySpot[] }[] = [];
  for (const i of order) {
    const p = pieces[i];
    const ways = [p.keep ? [p.w, p.h, false] : null, p.turn ? [p.h, p.w, true] : null].filter(Boolean) as [number, number, boolean][];
    if (!ways.some(([w, h]) => w <= W && h <= H)) return null;
    let placed = false;
    for (let s = 0; !placed; s++) {
      if (s === sheets.length) sheets.push({ free: [{ x: 0, y: 0, w: W, h: H }], spots: [] });
      let best: { score: [number, number]; f: Free; w: number; h: number; turned: boolean } | null = null;
      for (const f of sheets[s].free) for (const [w, h, turned] of ways) {
        if (w > f.w || h > f.h) continue;
        const score = rule(f, w, h);
        if (!best || less(score, best.score)) best = { score, f, w, h, turned };
      }
      if (!best) continue;
      sheets[s].spots.push({ i, turned: best.turned, col: best.f.x, row: best.f.y });
      sheets[s].free = split(sheets[s].free, best.f.x, best.f.y, best.w, best.h);
      placed = true;
    }
  }
  return sheets.map((s) => s.spots);
}

/** The layout with the fewest sheets; among those, the one that leaves the last sheet's parts in the shortest strip. */
export function tidyPack(pieces: TidyPiece[], W: number, H: number): TidySpot[][] | null {
  let best: { sheets: TidySpot[][]; reach: number } | null = null;
  for (const key of ORDERS) {
    const order = pieces.map((_, i) => i).sort((a, b) => (less(key(pieces[b]), key(pieces[a])) ? -1 : less(key(pieces[a]), key(pieces[b])) ? 1 : a - b));
    for (const rule of RULES) {
      const sheets = run(pieces, order, rule, W, H);
      if (!sheets) return null;
      const reach = Math.max(0, ...(sheets[sheets.length - 1] ?? []).map((s) => s.col + (s.turned ? pieces[s.i].h : pieces[s.i].w)));
      if (!best || sheets.length < best.sheets.length || (sheets.length === best.sheets.length && reach < best.reach)) best = { sheets, reach };
    }
  }
  return best?.sheets ?? null;
}
