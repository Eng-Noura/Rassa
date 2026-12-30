// Copy and paste of Manual Drawing: between parts (our own text), and from CAD (DXF text or the RCOPY command). Pure.
import { addArc3, addCircle, addLine, newId, pointAt, pointsOf, position, type Edit } from "./edit";
import { ORIGIN, SketchSchema, emptySketch, type Sketch, type SketchConstraint, type SketchDimension } from "./model";
import { loopBBox } from "@/features/nesting/segmentation/geometry";
import { sketchProfile } from "./profile";

type Pt = [number, number];
export interface Clip { sketch: Sketch; cad: boolean; skipped: number }

const REFS = ["a", "b", "p", "on", "line", "arc", "first", "second", "entity"];
const refs = (c: object) => Object.entries(c).filter(([k]) => REFS.includes(k)).map(([, v]) => v as string);
const mapRefs = <T extends object>(c: T, map: (r: string) => string): T =>
  Object.fromEntries(Object.entries(c).map(([k, v]) => [k, REFS.includes(k) ? map(v as string) : v])) as T;

/** The chosen shapes (all when none is chosen) with the rules that only concern them. null = nothing to copy. */
export function copyText(s: Sketch, ids: readonly string[]): string | null {
  const chosen = s.entities.filter((e) => ids.includes(e.id));
  const entities = chosen.length ? chosen : s.entities;
  if (!entities.length) return null;
  const used = new Set(entities.flatMap(pointsOf));
  const alive = new Set([ORIGIN, ...used, ...entities.map((e) => e.id)]);
  const inside = (c: object) => refs(c).every((r) => alive.has(r));
  return JSON.stringify({ rassaSketch: 1, sketch: { ...s, entities, points: s.points.filter((p) => used.has(p.id)), constraints: s.constraints.filter(inside), dimensions: s.dimensions.filter(inside) } });
}

/** LINE, CIRCLE, ARC and polylines of a DXF, arcs kept as arcs. */
function fromDxf(text: string): Clip {
  const rows = text.split(/\r?\n/).map((r) => r.trim());
  const pairs: [number, string][] = [];
  for (let i = 0; i + 1 < rows.length; i += 2) pairs.push([Number(rows[i]), rows[i + 1]!]);
  const unit = pairs.findIndex(([c, v]) => c === 9 && v === "$INSUNITS");
  const k = unit >= 0 && Number(pairs[unit + 1]?.[1]) === 1 ? 25.4 : 1;
  const items: { type: string; get: [number, string][] }[] = [];
  let inside = false;
  for (const [code, value] of pairs) {
    if (code === 2 && value === "ENTITIES") inside = true;
    else if (!inside) continue;
    else if (code === 0 && value === "ENDSEC") break;
    else if (code === 0) items.push({ type: value, get: [] });
    else items[items.length - 1]?.get.push([code, value]);
  }
  let s = emptySketch(), skipped = 0;
  const put = (e: Edit) => { if (e.ok) s = e.sketch; };
  const n = (get: [number, string][], code: number) => Number(get.find(([c]) => c === code)?.[1] ?? 0);
  /** a polyline segment; `bulge` = tan(a quarter of the arc's angle) */
  const segment = (a: Pt, b: Pt, bulge: number) => {
    if (!bulge) return put(addLine(s, a, b));
    const mid: Pt = [(a[0] + b[0]) / 2 + (bulge * (b[1] - a[1])) / 2, (a[1] + b[1]) / 2 - (bulge * (b[0] - a[0])) / 2];
    put(addArc3(s, a, mid, b));
  };
  const chain = (list: { at: Pt; bulge: number }[], closed: boolean) =>
    list.forEach((v, i) => { const next = list[i + 1] ?? (closed ? list[0] : undefined); if (next) segment(v.at, next.at, v.bulge); });
  let poly: { list: { at: Pt; bulge: number }[]; closed: boolean } | null = null;
  for (const { type, get } of items) {
    // a mirrored entity is stored with its X axis turned over
    const side = n(get, 230) < 0 ? -1 : 1;
    const p = (x: number, y: number): Pt => [side * n(get, x) * k, n(get, y) * k];
    if (type === "LINE") put(addLine(s, [n(get, 10) * k, n(get, 20) * k], [n(get, 11) * k, n(get, 21) * k]));
    else if (type === "CIRCLE") { const c = p(10, 20); put(addCircle(s, c, [c[0] + n(get, 40) * k, c[1]])); }
    else if (type === "ARC") {
      const c = p(10, 20), r = n(get, 40) * k, a0 = n(get, 50), sweep = (((n(get, 51) - a0) % 360) + 360) % 360;
      const on = (deg: number): Pt => [c[0] + side * r * Math.cos((deg * Math.PI) / 180), c[1] + r * Math.sin((deg * Math.PI) / 180)];
      put(addArc3(s, on(a0), on(a0 + sweep / 2), on(a0 + sweep)));
    } else if (type === "LWPOLYLINE") {
      const list: { at: Pt; bulge: number }[] = [];
      for (const [c, v] of get) {
        if (c === 10) list.push({ at: [side * Number(v) * k, 0], bulge: 0 });
        else if (c === 20 && list.length) list[list.length - 1]!.at[1] = Number(v) * k;
        else if (c === 42 && list.length) list[list.length - 1]!.bulge = side * Number(v);
      }
      chain(list, (n(get, 70) & 1) === 1);
    } else if (type === "POLYLINE") poly = { list: [], closed: (n(get, 70) & 1) === 1 };
    else if (type === "VERTEX" && poly) poly.list.push({ at: p(10, 20), bulge: side * n(get, 42) });
    else if (type === "SEQEND" && poly) { chain(poly.list, poly.closed); poly = null; }
    else skipped++;
  }
  return { sketch: s, cad: true, skipped };
}

/** The lines RCOPY puts on the clipboard: L x1 y1 x2 y2 · C x y r · A start mid end. */
function fromCommand(text: string): Clip {
  let s = emptySketch(), skipped = 0;
  for (const row of text.split(/\r?\n/).slice(1)) {
    const [kind, ...rest] = row.trim().split(/\s+/);
    const v = rest.map(Number) as number[];
    const need = kind === "L" ? 4 : kind === "C" ? 3 : kind === "A" ? 6 : 0;
    if (!need || v.length !== need || v.some((x) => !Number.isFinite(x))) { if (kind) skipped++; continue; }
    const [a, b, c, d, e, f] = v as [number, number, number, number, number, number];
    const made = kind === "L" ? addLine(s, [a, b], [c, d]) : kind === "C" ? addCircle(s, [a, b], [a + c, b]) : addArc3(s, [a, b], [c, d], [e, f]);
    if (made.ok) s = made.sketch;
  }
  return { sketch: s, cad: true, skipped };
}

/** null when the text is not a drawing. */
export function readClip(text: string): Clip | null {
  const t = text.trim();
  let clip: Clip | null = null;
  if (t.startsWith('{"rassaSketch"')) {
    try {
      const parsed = SketchSchema.safeParse((JSON.parse(t) as { sketch: unknown }).sketch);
      clip = parsed.success ? { sketch: parsed.data, cad: false, skipped: 0 } : null;
    } catch { clip = null; }
  } else if (t.startsWith("RASSA-CAD")) clip = fromCommand(t);
  else if (/(^|\n)\s*ENTITIES\s*\r?\n/.test(t)) clip = fromDxf(t);
  return clip && clip.sketch.entities.length ? clip : null;
}

const corner = (s: Sketch) => {
  const all: Pt[] = [...s.points.map((p): Pt => [p.x, p.y]), ...s.entities.flatMap((e): Pt[] => (e.type === "circle" ? [[position(s, e.c)[0] - e.r, position(s, e.c)[1] - e.r], [position(s, e.c)[0] + e.r, position(s, e.c)[1] + e.r]] : []))];
  return { x: Math.min(...all.map((p) => p[0])), y: Math.min(...all.map((p) => p[1])), right: Math.max(...all.map((p) => p[0])) };
};

/**
 * Adds the copied shapes. Into an empty drawing: where they were (a closed CAD outline comes in fully dimensioned).
 * Otherwise their lower-left corner goes to `at` (the pointer), or beside what is there.
 */
export function pasteClip(current: Sketch, clip: Clip, at: Pt | null): { sketch: Sketch; ids: string[] } {
  const empty = current.entities.length === 0;
  const profile = empty && clip.cad ? sketchProfile(clip.sketch) : null;
  // a CAD outline comes in with its lower-left corner on (0, 0), wherever it was drawn
  const box = profile?.ok ? loopBBox(profile.region.outer) : null;
  const from = box ? { x: box[0], y: box[1], right: 0 } : corner(clip.sketch);
  let dx = 0, dy = 0;
  if (empty && clip.cad) { dx = -from.x; dy = -from.y; }
  else if (!empty) {
    const here = corner(current);
    const to: Pt = at ?? [here.right + 50, here.y];
    dx = to[0] - from.x;
    dy = to[1] - from.y;
  }
  const moved = dx !== 0 || dy !== 0;
  let s = current;
  const names = new Map<string, string>([[ORIGIN, ORIGIN]]);
  const added = new Set<string>();
  const uses0 = moved && clip.sketch.entities.some((e) => pointsOf(e).includes(ORIGIN));
  for (const p of [...clip.sketch.points, ...(uses0 ? [{ id: ORIGIN, x: 0, y: 0 }] : [])]) {
    const before = s.points.length;
    const made = pointAt(s, [p.x + dx, p.y + dy]);
    s = made.sketch;
    names.set(p.id, made.id);
    if (s.points.length > before) added.add(made.id);
  }
  const ids: string[] = [];
  const name = (r: string) => names.get(r) ?? r;
  for (const e of clip.sketch.entities) {
    const id = newId(s, e.type[0]!);
    names.set(e.id, id);
    ids.push(id);
    const copy = e.type === "line" ? { ...e, id, a: name(e.a), b: name(e.b) } : e.type === "circle" ? { ...e, id, c: name(e.c) } : { ...e, id, c: name(e.c), a: name(e.a), b: name(e.b) };
    s = { ...s, entities: [...s.entities, copy] };
  }
  // rules tied to (0, 0) stay true only where the shapes did not move
  const keeps = (c: object) => !moved || !refs(c).includes(ORIGIN);
  for (const c of clip.sketch.constraints) if (keeps(c)) s = { ...s, constraints: [...s.constraints, { ...mapRefs(c, name), id: newId(s, "k") } as SketchConstraint] };
  for (const d of clip.sketch.dimensions) if (keeps(d)) s = { ...s, dimensions: [...s.dimensions, { ...mapRefs(d, name), id: newId(s, "d") } as SketchDimension] };
  // CAD shapes have no rules of their own: line and arc ends are held where they land, circles keep their size.
  // An arc's centre is then fixed by one more value across its chord (a radius would fail on a half circle).
  if (clip.cad) {
    const pasted = s.entities.filter((e) => ids.includes(e.id));
    const held = new Set(pasted.flatMap((e) => (e.type === "line" ? [e.a, e.b] : e.type === "circle" ? [e.c] : [e.a, e.b])).filter((p) => added.has(p)));
    for (const p of held) s = { ...s, constraints: [...s.constraints, { id: newId(s, "k"), type: "fix", p }] };
    const centred = new Set<string>(held);
    for (const e of pasted) {
      if (e.type === "circle") s = { ...s, dimensions: [...s.dimensions, { id: newId(s, "d"), type: "diameter", entity: e.id, value: 2 * e.r }] };
      if (e.type !== "arc" || !added.has(e.c) || centred.has(e.c)) continue;
      centred.add(e.c);
      const [a, b, c] = [position(s, e.a), position(s, e.b), position(s, e.c)];
      const axis = Math.abs(b[0] - a[0]) >= Math.abs(b[1] - a[1]) ? 1 : 0;
      const value = c[axis] - a[axis];
      const type = axis ? "vertical" : "horizontal";
      // "vertical" as a dimension is a height; as a rule it means the two points are above each other
      if (Math.abs(value) <= 1e-6) s = { ...s, constraints: [...s.constraints, { id: newId(s, "k"), type: axis ? "horizontal" : "vertical", a: e.a, b: e.c }] };
      else s = { ...s, dimensions: [...s.dimensions, { id: newId(s, "d"), type, a: e.a, b: e.c, value }] };
    }
  }
  return { sketch: s, ids };
}
