// "Strong optimise": nests the thicknesses with non-rectangular parts again with sparrow (a WebAssembly build of an
// open-source irregular nesting heuristic) and keeps the new sheets only where they beat the ones on screen.
// sparrow fills one long strip, so sheets are filled one at a time: give it a mix of what is left and keep the largest
// mix that fits the sheet. It does not know about holes: parts keep theirs, but nothing is nested inside them.
// The solver is passed in, so this file does not load it.
import { bbox, rotList, sides, tp, type Group, type Item, type LotOverride, type OptResult, type Settings, type Sheet } from "./engine";
import { isRect, partsClear } from "./exact-rect";

type Pt = [number, number];

/** Takes a sparrow strip packing instance (JSON) and resolves with its solution (JSON). */
export type StripSolver = (instance: string, seconds: number) => Promise<string>;

export interface DeepOptions {
  S: Settings;
  /** the parts of the list, to split joined triangle pairs back into single parts */
  groups: Group[];
  lotSettings?: LotOverride[];
  solve: StripSolver;
  shouldStop: () => boolean;
  onStatus?: (text: string) => void;
  onProgress?: (fraction: number) => void;
  /** seconds for one attempt at one sheet */
  seconds?: number;
}

export interface DeepOutcome {
  result: OptResult;
  /** sheets before and after, over the thicknesses that were tried */
  before: number;
  after: number;
  improved: number;
  tried: number;
  /** set when the solver could not run for a thickness */
  error?: string;
}

interface Kind { g: Group; count: number }
interface Placed { g: Group; rot: number; shape: Pt[] }

const ringArea = (r: Pt[]) => Math.abs(r.reduce((s, p, i) => { const q = r[(i + 1) % r.length]!; return s + p[0] * q[1] - q[0] * p[1]; }, 0) / 2);
const lotKey = (th: number, material: string) => `${th}\u0000${material}`;
const rightEdge = (sh: Sheet) => Math.max(0, ...sh.items.map((it) => bbox(sides(it).o)[2]));

/** Sheets of the default size that this pass may replace. */
const replaceable = (sh: Sheet) => !sh.solo && sh.srcId === undefined && sh.items.length > 0;

async function fillSheets(o: DeepOptions, kinds: Kind[], mg: number, gp: number, rots: number[], maxSheets: number, seconds: number, H: number, W: number): Promise<Placed[][] | null> {
  const usableW = W - 2 * mg, usableH = H - 2 * mg;
  // curved outlines are polygons here: keep half a millimetre more so the true curves do not come closer than the spacing
  const gap = gp + (kinds.some((k) => k.g.outer.length > 12) ? 0.5 : 0);
  const area = kinds.map((k) => ringArea(k.g.outer));
  const left = kinds.map((k) => k.count);
  const total = left.reduce((s, n) => s + n, 0);
  const sheets: Placed[][] = [];

  const attempt = async (take: number[]) => {
    const used = take.map((n, i) => ({ n, i })).filter((x) => x.n > 0);
    const instance = {
      name: "lot",
      strip_height: usableH + 2 * gap,
      min_item_separation: gap,
      items: used.map((x, id) => ({ id, demand: x.n, orientation: { rotation: { mode: "discrete", angles: rots } }, shape: { type: "simple_polygon", data: kinds[x.i]!.g.outer } })),
    };
    const out = JSON.parse(await o.solve(JSON.stringify(instance), seconds)) as {
      layout: { placed_items: { item_id: number; transformation: { rotation: number; translation: Pt } }[] };
    };
    const placed = out.layout.placed_items.map((p) => {
      const g = kinds[used[p.item_id]!.i]!.g;
      const rot = ((Math.round(p.transformation.rotation) % 360) + 360) % 360;
      const t = (rot * Math.PI) / 180, c = Math.cos(t), s = Math.sin(t);
      const [dx, dy] = p.transformation.translation;
      return { g, rot, shape: g.outer.map(([x, y]): Pt => [x * c - y * s + dx, x * s + y * c + dy]) };
    });
    const xs = placed.flatMap((p) => p.shape.map((q) => q[0]));
    const minX = Math.min(...xs);
    // from strip coordinates to the sheet: the strip keeps `gap` from its own edges, the sheet keeps the margin
    for (const p of placed) p.shape = p.shape.map(([x, y]): Pt => [x - minX + mg, y - gap + mg]);
    return { placed, width: Math.max(...xs) - minX };
  };

  while (left.some((n) => n > 0)) {
    if (o.shouldStop() || sheets.length >= maxSheets) return null;
    const rest = left.reduce((s, n, i) => s + area[i]! * n, 0);
    let lo = 0, hi = 1, fill = 0.84;
    let best: { take: number[]; placed: Placed[]; area: number } | null = null;
    for (let tries = 0; tries < 6; tries++) {
      const target = fill * usableW * usableH;
      const take = left.map((n) => Math.min(n, Math.round(n * Math.min(1, target / rest))));
      while (take.reduce((s, n, i) => s + area[i]! * n, 0) > target && take.some((n) => n > 0)) take[take.indexOf(Math.max(...take))]!--;
      if (!take.some((n) => n > 0)) take[left.findIndex((n) => n > 0)] = 1;
      const sum = take.reduce((s, n, i) => s + area[i]! * n, 0);
      const r = await attempt(take);
      if (o.shouldStop()) return null;
      if (r.width <= usableW + 0.001) {
        if (!best || sum > best.area) best = { take, placed: r.placed, area: sum };
        lo = fill;
        if (take.every((n, i) => n === left[i])) break;
      } else hi = fill;
      fill = hi < 1 ? (lo + hi) / 2 : Math.min(0.99, fill + 0.06);
      if (best && hi - lo < 0.03) break;
    }
    if (!best) return null;
    best.take.forEach((n, i) => (left[i]! -= n));
    sheets.push(best.placed);
    o.onStatus?.(`Strong optimise: sheet ${sheets.length}, ${total - left.reduce((s, n) => s + n, 0)} of ${total} parts`);
  }
  return sheets;
}

/** The part's place on the sheet in the engine's own terms (rotation + offset of its rotated box). */
function toItem(p: Placed): Item {
  const q = tp(p.g, p.rot, p.g.outer[0]!);
  return { g: p.g, rot: p.rot, x: p.shape[0]![0] - q[0], y: p.shape[0]![1] - q[1] };
}

/** Every part inside the margins and the spacing apart, measured on the outlines. */
function legal(sheet: Sheet, W: number, H: number, mg: number, gp: number): boolean {
  const all = sheet.items.map(sides);
  return all.every((a, i) => {
    const b = bbox(a.o);
    return b[0] >= mg - 0.01 && b[1] >= mg - 0.01 && b[2] <= W - mg + 0.01 && b[3] <= H - mg + 0.01 && all.slice(i + 1).every((c) => partsClear(a, c, gp));
  });
}

export async function deepNest(res: OptResult, o: DeepOptions): Promise<DeepOutcome> {
  const { S } = o;
  const lots = new Map<string, Sheet[]>();
  for (const sh of res.sheets) if (replaceable(sh)) lots.set(lotKey(sh.th, sh.material), [...(lots.get(lotKey(sh.th, sh.material)) ?? []), sh]);

  let sheets = res.sheets;
  let before = 0, after = 0, improved = 0, tried = 0, done = 0;
  let error: string | undefined;
  for (const [key, old] of lots) {
    o.onProgress?.(done++ / lots.size);
    if (o.shouldStop()) break;
    const first = old[0]!;
    const mg = first.mg ?? S.mg, gp = first.gp ?? S.gp;
    // one sheet cannot become fewer, and parts that touch (spacing under 1 mm) are left to the normal engine
    if (old.length < 2 || gp < 1) continue;

    const kinds = new Map<number, Kind>();
    for (const sh of old)
      for (const it of sh.items) {
        // a joined triangle pair goes back to being two triangles
        const g = it.g.extra?.length ? o.groups.find((x) => x.id === it.g.cid) : it.g;
        if (!g) continue;
        const k = kinds.get(g.id) ?? { g, count: 0 };
        k.count += it.g.extra?.length ? (it.g.n ?? 2) : 1;
        kinds.set(g.id, k);
      }
    const list = [...kinds.values()];
    if (list.every((k) => isRect(k.g, 0))) continue;

    const own = o.lotSettings?.find((l) => lotKey(l.th || 0, l.material || "") === key);
    const W = first.stockW ?? S.W, H = first.stockH ?? S.H;
    tried++;
    before += old.length;
    let kept = old;
    try {
      const found = await fillSheets(o, list, mg, gp, rotList(own?.ro ?? S.ro), old.length, o.seconds ?? 3, H, W);
      if (found) {
        const made: Sheet[] = found.map((placed) => {
          const items = placed.map(toItem);
          const sh: Sheet = { items, th: first.th, material: first.material, used: 0, mg: first.mg, gp: first.gp };
          sh.used = Math.ceil((rightEdge(sh) - S.x0) / S.cell);
          return sh;
        });
        // fewer sheets, or as many with a clearly longer piece left over on one of them (200 mm or more)
        const better = made.length < old.length || (made.length === old.length && Math.min(...made.map(rightEdge)) < Math.min(...old.map(rightEdge)) - 200);
        if (better && made.every((sh) => legal(sh, W, H, mg, gp))) {
          kept = made;
          improved++;
          const at = sheets.indexOf(old[0]!);
          sheets = [...sheets.slice(0, at).filter((s) => !old.includes(s)), ...made, ...sheets.slice(at).filter((s) => !old.includes(s))];
        }
      }
    } catch (e) {
      // the solver could not load or refused an outline: this thickness keeps its sheets (Stop is not an error)
      if (!o.shouldStop()) error = e instanceof Error ? e.message : String(e);
    }
    after += kept.length;
  }
  o.onProgress?.(1);
  return { result: { ...res, sheets }, before, after, improved, tried, error };
}
