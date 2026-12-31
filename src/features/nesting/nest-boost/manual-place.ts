// Adding copies by hand: Array, Fill and Copy / Paste. Every copy goes through the same overlap / spacing / margin
// check as a dragged part, and never more pieces are added than the part list still has left.
import { bbox, isBad, leftOf, mgOf, effS, othersOf, placedCounts, sides, snapV, type Group, type Item, type OptResult, type Pt, type Settings, type Sheet } from "./engine";
import { isRect } from "./exact-rect";

/** One part of a copied block: its rotation and offset from the block's lower-left corner (mm). */
export interface ClipPart { g: Group; rot: number; dx: number; dy: number }

export interface Added {
  items: Item[];
  /** Why it stopped before adding everything that was asked for. */
  stopped?: "qty" | "room";
}

const boxOf = (items: Item[]) => {
  const bs = items.map((it) => bbox(sides(it).o));
  return [Math.min(...bs.map((b) => b[0])), Math.min(...bs.map((b) => b[1])), Math.max(...bs.map((b) => b[2])), Math.max(...bs.map((b) => b[3]))];
};

export function toClip(items: Item[]): ClipPart[] {
  if (!items.length) return [];
  const [x0, y0] = boxOf(items);
  return items.map((it) => ({ g: it.g, rot: it.rot, dx: it.x - x0, dy: it.y - y0 }));
}

/** Pieces of this placed part still left in the part list. */
export function piecesLeft(res: OptResult, groups: Group[], g: Group): number {
  const src = groups.find((x) => x.id === (g.cid ?? g.id));
  return src ? leftOf(src, placedCounts(res)) : 0;
}

const hasPiece = (res: OptResult, groups: Group[], g: Group) => piecesLeft(res, groups, g) >= (g.n || 1);

/** Puts a copy with its origin at (x, y) if that spot is allowed. */
function tryAt(sh: Sheet, S0: Settings, g: Group, rot: number, x: number, y: number): Item | null {
  const S = effS(sh, S0);
  const up = (v: number) => {
    const s = snapV(S, v);
    return s < v - 1e-6 ? s + S.cell : s;
  };
  // rectangles sit to the millimetre; other shapes prefer the optimiser's grid
  const exact: Pt = [x, y];
  const grid: Pt = [up(x), up(y)];
  for (const [px, py] of isRect(g, rot) ? [exact, grid] : [grid, exact]) {
    const it: Item = { g, rot, x: px, y: py };
    if (!isBad({ sh, origSh: sh, idx: 0, it, oth: othersOf(sh, it), off: [0, 0], pm: [0, 0], orig: { x: px, y: py, rot } }, S)) {
      sh.items.push(it);
      return it;
    }
  }
  return null;
}

/** The free spot nearest to `near` (lower-left corner of the part's box), or null when the sheet has no room. */
function addNear(sh: Sheet, S0: Settings, g: Group, rot: number, near: Pt): Item | null {
  if (sh.solo) return null;
  const S = effS(sh, S0);
  const W = sh.W ?? S.W;
  const H = sh.H ?? S.H;
  const mg = mgOf(sh, S);
  const probe: Item = { g, rot, x: 0, y: 0 };
  const [ox, oy, ex, ey] = bbox(sides(probe).o);
  const w = ex - ox;
  const h = ey - oy;
  const maxX = W - mg - w;
  const maxY = H - mg - h;
  if (maxX < mg - 0.01 || maxY < mg - 0.01) return null;
  // likely spots: the margin, beside / above every part, and a coarse grid for the gaps in between
  const xs = new Set<number>([mg, maxX, near[0]]);
  const ys = new Set<number>([mg, maxY, near[1]]);
  for (const o of sh.items) {
    const b = bbox(sides(o).o);
    xs.add(b[0]).add(b[2] + S.gp).add(b[0] - S.gp - w);
    ys.add(b[1]).add(b[3] + S.gp).add(b[1] - S.gp - h);
  }
  for (let i = 1; i < 40; i++) xs.add(mg + ((maxX - mg) * i) / 40);
  for (let i = 1; i < 20; i++) ys.add(mg + ((maxY - mg) * i) / 20);
  const inX = [...xs].filter((v) => v >= mg - 0.01 && v <= maxX + 0.01);
  const inY = [...ys].filter((v) => v >= mg - 0.01 && v <= maxY + 0.01);
  const spots: Pt[] = [];
  for (const x of inX) for (const y of inY) spots.push([x, y]);
  spots.sort((a, b) => Math.hypot(a[0] - near[0], a[1] - near[1]) - Math.hypot(b[0] - near[0], b[1] - near[1]));
  for (const [x, y] of spots.slice(0, 8000)) {
    const it = tryAt(sh, S, g, rot, x - ox, y - oy);
    if (it) return it;
  }
  return null;
}

/** Ctrl+V: the copied block with its lower-left corner at `at`, or as close to it as there is room. */
export function pasteClip(res: OptResult, groups: Group[], sh: Sheet, S: Settings, clip: ClipPart[], at: Pt | null): Added {
  const out: Added = { items: [] };
  const [x, y] = at ?? [mgOf(sh, S), mgOf(sh, S)];
  for (const c of clip) {
    if (!hasPiece(res, groups, c.g)) {
      out.stopped = "qty";
      continue;
    }
    const probe = bbox(sides({ g: c.g, rot: c.rot, x: c.dx, y: c.dy }).o);
    const it = addNear(sh, S, c.g, c.rot, [x + probe[0], y + probe[1]]);
    if (it) out.items.push(it);
    else out.stopped ??= "room";
  }
  return out;
}

/** Keeps adding copies of the selected parts wherever they fit, until the list or the room runs out. */
export function fillSheet(res: OptResult, groups: Group[], sh: Sheet, S: Settings, items: Item[]): Added {
  const out: Added = { items: [] };
  let active = toClip(items);
  const mg = mgOf(sh, S);
  while (active.length && out.items.length < 500) {
    active = active.filter((c) => {
      if (!hasPiece(res, groups, c.g)) {
        out.stopped ??= "qty";
        return false;
      }
      const it = addNear(sh, S, c.g, c.rot, [mg, mg]);
      if (it) out.items.push(it);
      else out.stopped = "room";
      return !!it;
    });
  }
  return out;
}

/** CAD-style rectangular array of the selection: `cols` to the right, `rows` upwards, the original counted as one. */
export function arraySelection(res: OptResult, groups: Group[], sh: Sheet, S0: Settings, items: Item[], cols: number, rows: number): Added {
  const out: Added = { items: [] };
  if (!items.length || sh.solo) return out;
  const S = effS(sh, S0);
  const [x0, y0, x1, y1] = boxOf(items);
  // smallest step that keeps a copy clear of the original (odd shapes can need a few grid cells more)
  const step = (size: number, axis: 0 | 1) => {
    for (let k = 0; k <= 6; k++) {
      const d = size + S.gp + k * S.cell;
      const tried = items.map((it) => tryAt(sh, S, it.g, it.rot, it.x + (axis ? 0 : d), it.y + (axis ? d : 0)));
      for (const it of tried) if (it) sh.items.splice(sh.items.indexOf(it), 1);
      if (tried.every(Boolean)) return d;
    }
    return size + S.gp;
  };
  const px = step(x1 - x0, 0);
  const py = step(y1 - y0, 1);
  const nx = Math.min(cols, Math.ceil(((sh.W ?? S.W) - x0) / Math.max(1, px)));
  const ny = Math.min(rows, Math.ceil(((sh.H ?? S.H) - y0) / Math.max(1, py)));
  if (nx < cols || ny < rows) out.stopped = "room";
  for (let r = 0; r < ny; r++)
    for (let c = 0; c < nx; c++) {
      if (!r && !c) continue;
      for (const it of items) {
        if (!hasPiece(res, groups, it.g)) {
          out.stopped = "qty";
          continue;
        }
        const made = tryAt(sh, S, it.g, it.rot, it.x + c * px, it.y + r * py);
        if (made) out.items.push(made);
        else out.stopped ??= "room";
      }
    }
  return out;
}
