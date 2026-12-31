// Parts that divide a sheet exactly (two 3000×1500 on 6000×1500) need no margin and no spacing: the sheet is simply
// split. Only full-width or full-length strips that add up to the sheet to the millimetre are taken here. Pure.

export interface Strip { i: number; turned: boolean; x: number; y: number }
interface Size { w: number; h: number; keep: boolean; turn: boolean }

const UNIT = 1000;
const um = (v: number) => Math.round(v * UNIT);

interface Cell { i: number; turned: boolean; off: number }
/** A full-height (or full-length) strip: one part, or several of one width that together span it. */
type Block = Cell[];

/** Sheets filled completely by two or more of the parts; `parts` not listed in any of them are nested as usual. */
export function exactFill(parts: Size[], W: number, H: number): Strip[][] {
  const used = new Set<number>();
  const sheets: Strip[][] = [];
  // strips standing side by side (full sheet height), then strips on top of each other (full sheet length)
  for (const across of [true, false]) {
    const full = um(across ? H : W), target = um(across ? W : H);
    for (;;) {
      const blocks = blocksOf(parts, used, across, full, target);
      const picked = pick([...blocks].sort((a, b) => b[0] - a[0]), target);
      // one part filling a sheet by itself is already handled as a part-sized sheet
      if (!picked || picked.reduce((n, p) => n + p.item.length, 0) < 2) break;
      let at = 0;
      sheets.push(picked.flatMap(({ len, item }) => {
        const strips = item.map((c) => {
          used.add(c.i);
          return { i: c.i, turned: c.turned, x: (across ? at : c.off) / UNIT, y: (across ? c.off : at) / UNIT };
        });
        at += len;
        return strips;
      }));
    }
  }
  return sheets;
}

/** The free parts as strips, listed by the length each takes along the sheet. */
function blocksOf(parts: Size[], used: Set<number>, across: boolean, full: number, target: number) {
  const blocks = new Map<number, Block[]>();
  const add = (len: number, block: Block) => blocks.set(len, [...(blocks.get(len) ?? []), block]);
  const pieces = new Map<number, [number, { i: number; turned: boolean }[]][]>(); // by strip width, then by height
  parts.forEach((p, i) => {
    if (used.has(i)) return;
    const ways = [false, true]
      .filter((turned) => (turned ? p.turn : p.keep))
      .map((turned) => {
        const w = um(turned ? p.h : p.w), h = um(turned ? p.w : p.h);
        return { turned, len: across ? w : h, span: across ? h : w };
      })
      .filter((o) => o.len <= target && o.span <= full);
    // as it spans the sheet if it can, else lying the longer way along the strip
    const o = ways.find((x) => x.span === full) ?? ways.sort((a, b) => b.len - a.len)[0];
    if (!o) return;
    if (o.span === full) return add(o.len, [{ i, turned: o.turned, off: 0 }]);
    const list = pieces.get(o.len) ?? [];
    const same = list.find((x) => x[0] === o.span);
    if (same) same[1].push({ i, turned: o.turned });
    else list.push([o.span, [{ i, turned: o.turned }]]);
    pieces.set(o.len, list);
  });
  for (const [len, list] of pieces) {
    list.sort((a, b) => b[0] - a[0]);
    for (let found = pick(list, full); found; found = pick(list, full)) {
      let off = 0;
      add(len, found.map(({ len: span, item }) => {
        const cell = { ...item, off };
        off += span;
        return cell;
      }));
      for (const [span, free] of list) {
        const gone = new Set(found.filter((f) => f.len === span).map((f) => f.item));
        free.splice(0, free.length, ...free.filter((x) => !gone.has(x)));
      }
    }
  }
  return blocks;
}

/** Items whose lengths add up to `target` exactly, longest first; null when there is no such set. */
function pick<T>(lengths: [number, T[]][], target: number) {
  const failed = new Set<string>();
  let tries = 0;
  const go = (k: number, rest: number): { len: number; item: T }[] | null => {
    if (!rest) return [];
    if (k >= lengths.length || failed.has(`${k}:${rest}`) || ++tries > 20000) return null;
    const [len, list] = lengths[k]!;
    for (let n = Math.min(list.length, Math.floor(rest / len)); n >= 0; n--) {
      const tail = go(k + 1, rest - n * len);
      if (tail) return [...list.slice(0, n).map((item) => ({ len, item })), ...tail];
    }
    failed.add(`${k}:${rest}`);
    return null;
  };
  return go(0, target);
}
