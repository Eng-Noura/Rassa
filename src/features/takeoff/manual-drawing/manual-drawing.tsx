"use client";
// The Manual Drawing tab: sketch canvas, drawing tools, constraints and dimensions. All geometry work is in lib/sketch.
import * as React from "react";
import { Check, FlipHorizontal2, Circle as CircleIcon, Magnet, Maximize, Minus, MousePointer2, Move, Redo2, RotateCw, Ruler, Scissors, Spline, Square, Trash2, Undo2, Waypoints, X, ZoomIn, ZoomOut } from "lucide-react";
import { Input } from "@/components/ui/input";
import { loopBBox } from "@/features/nesting/segmentation/geometry";
import type { Edge, Pt } from "@/features/nesting/segmentation/types";
import { dimensionFor, labelAt, shownValue, withValue } from "@/lib/sketch/dimension";
import { dragSketch } from "@/lib/sketch/drag";
import { addDrawnCircle, addDrawnLine, addDrawnRectangle, readTyped, type Shape } from "@/lib/sketch/draw";
import { boxSelect, chainOf, pointsOfAll } from "@/lib/sketch/select";
import { freeStep, snapAt, type Snap } from "@/lib/sketch/snap";
import { addArc, addConstraint, chamfer, constraintFor, edgeOf, fillet, mirror, move, position, remove, rotate, trim, type ConstraintKind, type Edit } from "@/lib/sketch/edit";
import { ORIGIN, coincidentRoots, emptySketch, type Sketch, type SketchConstraint, type SketchDimension } from "@/lib/sketch/model";
import { solveSketch } from "@/lib/sketch/solve";
import { DimensionLayer } from "./dimension-layer";
import { SketchPanel } from "./sketch-panel";
import { useSolver } from "./use-solver";

type Tool = "select" | "line" | "polyline" | "rectangle" | "circle" | "arc" | "fillet" | "chamfer" | "trim" | "move" | "rotate" | "mirror" | "dimension";

const icon = "h-4 w-4";
const TOOLS: [Tool, string, React.ReactNode, string][] = [
  ["select", "Select", <MousePointer2 key="s" className={icon} />, "Click to select, or drag a box: to the right takes what is inside, to the left what it touches. Drag a point or line to move it; double-click takes the whole outline."],
  ["line", "Line", <Minus key="l" className={icon} />, "Click the start point, then the end point, or type a length (1200 or 1200<30) and press Enter."],
  ["polyline", "Polyline", <Waypoints key="p" className={icon} />, "Click or type a length, point after point. Click the first point to close, or right-click to stop."],
  ["rectangle", "Rectangle", <Square key="r" className={icon} />, "Click two opposite corners, or click one, type width,height and press Enter."],
  ["circle", "Circle", <CircleIcon key="c" className={icon} />, "Click the centre, then a point on the circle, or type the radius and press Enter."],
  ["arc", "Arc", <Spline key="a" className={icon} />, "Click the centre, the start, then move round to the end and click."],
  ["fillet", "Fillet", <span key="f" aria-hidden="true" className="text-base leading-none">◜</span>, "Set the radius, then click a corner where two lines meet."],
  ["chamfer", "Chamfer", <span key="h" aria-hidden="true" className="text-base leading-none">◸</span>, "Set the distance, then click a corner where two lines meet."],
  ["trim", "Trim", <Scissors key="t" className={icon} />, "Click the piece to remove. It is cut back to the nearest crossing."],
  ["move", "Move", <Move key="m" className={icon} />, "Select shapes first, then click a base point and a target point."],
  ["rotate", "Rotate", <RotateCw key="o" className={icon} />, "Select shapes first, set the angle, then click the centre of rotation."],
  ["mirror", "Mirror", <FlipHorizontal2 key="i" className={icon} />, "Select shapes first, then click two points of the mirror axis."],
  ["dimension", "Dimension", <Ruler key="d" className={icon} />, "Click a line, circle or arc (or two points, or two lines), then click where the number goes."],
];
const CONSTRAINTS: [ConstraintKind, string][] = [
  ["horizontal", "Horizontal"], ["vertical", "Vertical"], ["coincident", "Coincident"], ["parallel", "Parallel"], ["perpendicular", "Perpendicular"], ["equal", "Equal"],
];
const SHORTCUTS: Partial<Record<string, Tool>> = { l: "line", p: "polyline", r: "rectangle", c: "circle", a: "arc", d: "dimension", t: "trim", m: "move" };
const TYPED: Partial<Record<Tool, Shape>> = { line: "line", polyline: "line", rectangle: "rectangle", circle: "circle" };
/** A press that moves less than this (screen px) is a click, not a drag. */
const SLIP = 4;

/** What the left button is dragging with the Select tool. */
type Drag = { from: Pt; screen: Pt; moved: boolean; preview: Sketch | null } & (
  | { kind: "box"; to: Pt; add: boolean }
  | { kind: "shape"; id: string; note: string }
  | { kind: "label"; id: string }
);
const MARK: Record<SketchConstraint["type"], string> = { horizontal: "H", vertical: "V", coincident: "C", parallel: "∥", perpendicular: "⊥", equal: "=", tangent: "T" };

interface View { scale: number; x: number; y: number } // screen = (x + wx·scale, y − wy·scale)
interface History { past: Sketch[]; now: Sketch; future: Sketch[] }

function distanceTo(e: Edge, p: Pt): number {
  const ends = Math.min(Math.hypot(p[0] - e.a[0], p[1] - e.a[1]), Math.hypot(p[0] - e.b[0], p[1] - e.b[1]));
  if (!e.arc) {
    const ux = e.b[0] - e.a[0], uy = e.b[1] - e.a[1];
    const t = ((p[0] - e.a[0]) * ux + (p[1] - e.a[1]) * uy) / (ux * ux + uy * uy || 1);
    return t > 0 && t < 1 ? Math.hypot(p[0] - e.a[0] - ux * t, p[1] - e.a[1] - uy * t) : ends;
  }
  const { c, r, a0, sweep } = e.arc;
  const turn = ((((Math.atan2(p[1] - c[1], p[0] - c[0]) - a0) * Math.sign(sweep)) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
  return turn <= Math.abs(sweep) ? Math.abs(Math.hypot(p[0] - c[0], p[1] - c[1]) - r) : ends;
}

const marker = (kind: Snap["kind"], [x, y]: Pt): string => {
  if (kind === "point") return `M${x - 6} ${y - 6}h12v12h-12z`;
  if (kind === "midpoint") return `M${x} ${y - 7}l7 12h-14z`;
  if (kind === "intersection") return `M${x - 6} ${y - 6}l12 12M${x + 6} ${y - 6}l-12 12`;
  if (kind === "quadrant") return `M${x} ${y - 7}l7 7l-7 7l-7 -7z`;
  return `M${x - 3} ${y}a3 3 0 1 0 6 0a3 3 0 1 0 -6 0`;
};

export function ManualDrawing({ active, fullScreen }: { active: boolean; fullScreen: boolean }) {
  const { solver, failed } = useSolver();
  const [history, setHistory] = React.useState<History>({ past: [], now: emptySketch(), future: [] });
  const [tool, setTool] = React.useState<Tool>("select");
  const [clicks, setClicks] = React.useState<Pt[]>([]);
  const [snapped, setSnapped] = React.useState<Snap | null>(null);
  const cursor = snapped?.at ?? null;
  const [selection, setSelection] = React.useState<string[]>([]);
  const [message, setMessage] = React.useState("");
  const [snapGrid, setSnapGrid] = React.useState(false);
  const [drag, setDrag] = React.useState<Drag | null>(null);
  const [typed, setTyped] = React.useState<string | null>(null);
  const [radius, setRadius] = React.useState("50");
  const [angle, setAngle] = React.useState("90");
  const [view, setView] = React.useState<View>({ scale: 0.4, x: 60, y: 300 });
  const [size, setSize] = React.useState({ w: 600, h: 360 });
  const box = React.useRef<HTMLDivElement>(null);
  const lastSize = React.useRef({ w: 600, h: 360 });
  const pan = React.useRef<{ x: number; y: number; button: number; moved: number } | null>(null);
  // how far the cursor has gone round since the arc's start: its sign is the arc's direction
  const [turn, setTurn] = React.useState({ last: 0, total: 0 });
  // Dimension tool: what has been picked, and the number being typed
  const [picks, setPicks] = React.useState<string[]>([]);
  const [editor, setEditor] = React.useState<{ dimension: SketchDimension; isNew: boolean; text: string } | null>(null);
  // while something is being dragged, everything on screen shows where it would end up
  const sketch = drag?.preview ?? history.now;
  const solved = React.useMemo(() => (solver ? solveSketch(solver, sketch) : null), [solver, sketch]);
  const bad = new Set(solved ? [...solved.report.conflicting, ...solved.report.redundant] : []);
  const openPoints = solved && !solved.profile.ok ? (solved.profile.openPoints ?? []) : [];

  const reset = () => { setClicks([]); setPicks([]); setEditor(null); setTyped(null); setDrag(null); setMessage(""); };
  /** Esc and right-click: stop what is half done, else go back to Select, else clear the selection. */
  const cancel = () => {
    if (clicks.length || picks.length || editor || typed !== null) return reset();
    if (tool !== "select") setTool("select");
    else setSelection([]);
    setMessage("");
  };
  const pick = (t: Tool) => { setTool(t); reset(); };

  /** Solves, records one undo step and says what is wrong, if anything. */
  const commit = (next: Sketch, note = "", keep: string[] = []) => {
    let out = next;
    let text = note;
    if (solver) {
      const solved = solveSketch(solver, next);
      out = solved.sketch;
      if (solved.report.conflicting.length) text = "Some constraints or dimensions contradict each other. Undo, or delete one of the red ones.";
      else if (solved.report.redundant.length) text = "A constraint or dimension repeats what is already fixed. Undo, or delete the red one.";
      else if (!solved.report.solved) text = "The solver could not satisfy the constraints. Undo the last change.";
    }
    setHistory((h) => ({ past: [...h.past.slice(-99), h.now], now: out, future: [] }));
    setMessage(text);
    setSelection(keep);
    setPicks([]);
    setEditor(null);
    setTyped(null);
  };
  const apply = (edit: Edit) => {
    if (!edit.ok) { setMessage(edit.error); return false; }
    commit(edit.sketch, edit.dropped ? `${edit.dropped} constraint(s) or dimension(s) no longer fit and were removed.` : "");
    return true;
  };
  const undo = () => { reset(); setSelection([]); setHistory((h) => (h.past.length ? { past: h.past.slice(0, -1), now: h.past[h.past.length - 1], future: [h.now, ...h.future] } : h)); };
  const redo = () => { reset(); setSelection([]); setHistory((h) => (h.future.length ? { past: [...h.past, h.now], now: h.future[0], future: h.future.slice(1) } : h)); };
  const erase = () => { if (selection.length) commit(remove(sketch, selection)); };

  // ---------------------------------------------------------------- dimensions
  const openEditor = (d: SketchDimension, isNew = false) => {
    setMessage("");
    setPicks([]);
    setEditor({ dimension: d, isNew, text: String(shownValue(sketch, d)) });
  };
  const acceptValue = () => {
    if (!editor) return;
    const set = withValue(sketch, editor.dimension, Number(editor.text));
    if (!set.ok) return setMessage(set.error);
    const d = set.dimension;
    commit({ ...sketch, dimensions: editor.isNew ? [...sketch.dimensions, d] : sketch.dimensions.map((o) => (o.id === d.id ? d : o)) });
  };
  /** One click of the Dimension tool: pick what is measured, then where its number goes. */
  const dimensionClick = (p: Pt) => {
    const point = nearPoint(p), hit = point ?? nearEntity(p);
    const kind = (id: string) => sketch.entities.find((e) => e.id === id)?.type ?? "point";
    setMessage("");
    if (!picks.length) return hit ? setPicks([hit]) : setMessage("Click a line, circle, arc or point.");
    if (picks.length === 1) {
      if (kind(picks[0]) === "point") {
        return point && point !== picks[0] ? setPicks([picks[0], point]) : setMessage("Click the second point.");
      }
      if (kind(picks[0]) === "line" && hit && hit !== picks[0] && kind(hit) === "line") return setPicks([picks[0], hit]);
    }
    const made = dimensionFor(sketch, picks, p);
    if (!made.ok) { setPicks([]); return setMessage(made.error); }
    openEditor(made.dimension, true);
  };
  const pressDimension = (e: React.PointerEvent, d: SketchDimension) => {
    // while something is picked, the click places the new number, even on top of another one
    if (e.button !== 0 || picks.length || (tool !== "select" && tool !== "dimension")) return;
    e.stopPropagation();
    e.preventDefault();
    if (tool === "dimension") return openEditor(d);
    const r = (e.currentTarget as SVGElement).ownerSVGElement!.getBoundingClientRect();
    const screen: Pt = [e.clientX - r.left, e.clientY - r.top];
    setDrag({ kind: "label", id: d.id, from: toWorld(...screen), screen, moved: false, preview: null });
  };

  // ---------------------------------------------------------------- view
  const toScreen = (p: Pt): Pt => [view.x + p[0] * view.scale, view.y - p[1] * view.scale];
  const toWorld = (x: number, y: number): Pt => [(x - view.x) / view.scale, (view.y - y) / view.scale];
  const zoomAt = (factor: number, x: number, y: number) =>
    setView((v) => {
      const scale = Math.min(200, Math.max(0.002, v.scale * factor)), k = scale / v.scale;
      return { scale, x: x - (x - v.x) * k, y: y - (y - v.y) * k };
    });
  const fit = () => {
    const boxes = [
      ...sketch.entities.map((e) => loopBBox([edgeOf(sketch, e)])),
      ...sketch.dimensions.map((d) => { const [x, y] = labelAt(sketch, d); return [x, y, x, y]; }),
    ];
    const [x0, y0, x1, y1] = boxes.length
      ? [Math.min(...boxes.map((b) => b[0])), Math.min(...boxes.map((b) => b[1])), Math.max(...boxes.map((b) => b[2])), Math.max(...boxes.map((b) => b[3]))]
      : [0, 0, 1000, 500];
    const scale = Math.min((size.w - 60) / Math.max(x1 - x0, 1), (size.h - 60) / Math.max(y1 - y0, 1));
    setView({ scale, x: size.w / 2 - ((x0 + x1) / 2) * scale, y: size.h / 2 + ((y0 + y1) / 2) * scale });
  };

  React.useEffect(() => {
    const el = box.current;
    if (!el) return;
    // a bigger or smaller canvas keeps the same spot of the drawing in its middle
    const watch = new ResizeObserver(() => {
      const w = el.clientWidth, h = el.clientHeight, before = lastSize.current;
      if (!w) return;
      lastSize.current = { w, h };
      setSize({ w, h });
      setView((v) => ({ ...v, x: v.x + (w - before.w) / 2, y: v.y + (h - before.h) / 2 }));
    });
    watch.observe(el);
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      const r = el.getBoundingClientRect();
      zoomAt(Math.exp(-e.deltaY * 0.0015), e.clientX - r.left, e.clientY - r.top);
    };
    el.addEventListener("wheel", wheel, { passive: false });
    return () => { watch.disconnect(); el.removeEventListener("wheel", wheel); };
  }, []);

  React.useEffect(() => {
    if (!active) return;
    const key = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement) return;
      const ctrl = e.ctrlKey || e.metaKey;
      const key = e.key.toLowerCase();
      if (e.key === "Escape") cancel();
      else if (ctrl && key === "a") { pick("select"); setSelection([...sketch.entities, ...sketch.dimensions].map((i) => i.id)); }
      else if (!ctrl && TYPED[tool] && clicks.length && /^[0-9.]$/.test(e.key)) setTyped(e.key);
      else if (!ctrl && !e.altKey && SHORTCUTS[key]) pick(SHORTCUTS[key]);
      else if (e.key === "Delete" || e.key === "Backspace") erase();
      else if (ctrl && e.key.toLowerCase() === "z") { if (e.shiftKey) redo(); else undo(); }
      else if (ctrl && e.key.toLowerCase() === "y") redo();
      else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  });

  // ---------------------------------------------------------------- pointer
  const step = 10 ** Math.ceil(Math.log10(12 / view.scale)); // grid spacing in mm, at least 12 px apart
  const reach = 9 / view.scale;
  const allPoints = [ORIGIN, ...sketch.points.map((p) => p.id)];
  const nearPoint = (p: Pt) => {
    let best: string | null = null, d = reach;
    for (const id of allPoints) {
      const q = position(sketch, id), dist = Math.hypot(p[0] - q[0], p[1] - q[1]);
      if (dist <= d) { best = id; d = dist; }
    }
    return best;
  };
  const nearEntity = (p: Pt) => {
    let best: string | null = null, d = 7 / view.scale;
    for (const e of sketch.entities) {
      const dist = distanceTo(edgeOf(sketch, e), p);
      if (dist <= d) { best = e.id; d = dist; }
    }
    return best;
  };
  const snap = (p: Pt, ortho: boolean, skip?: ReadonlySet<string>) =>
    snapAt(history.now, p, { reach, grid: snapGrid ? step : undefined, from: clicks.at(-1), ortho, skip });
  const at = (e: React.MouseEvent<Element>): { screen: Pt; world: Pt } => {
    const r = e.currentTarget.getBoundingClientRect();
    const screen: Pt = [e.clientX - r.left, e.clientY - r.top];
    return { screen, world: toWorld(...screen) };
  };
  const toggle = (id: string) => setSelection((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));

  /** The second click (or a typed size) of a line, rectangle or circle. */
  const finish = (to: Pt, values?: number[]) => {
    if (!solver) return;
    const from = clicks.at(-1)!, gap = 30 / view.scale;
    if (tool === "polyline") {
      // clicks holds [first point, last point] while a chain is open
      const first = clicks[0], closes = clicks.length > 1 && Math.hypot(to[0] - first[0], to[1] - first[1]) < 1e-6;
      if (apply(addDrawnLine(solver, sketch, from, to, values?.[0], gap))) setClicks(closes ? [] : [first, to]);
      return;
    }
    if (tool === "line") apply(addDrawnLine(solver, sketch, from, to, values?.[0], gap));
    else if (tool === "rectangle") apply(addDrawnRectangle(solver, sketch, from, to, values && [values[0], values[1]], gap));
    else if (tool === "circle") apply(addDrawnCircle(solver, sketch, from, to, values?.[0]));
    setClicks([]);
  };
  const acceptTyped = () => {
    const shape = TYPED[tool], from = clicks.at(-1);
    if (typed === null || !shape || !from) return;
    const read = readTyped(shape, typed, from, cursor ?? [from[0] + 1, from[1] + 1]);
    if ("error" in read) return setMessage(read.error);
    finish(read.to, read.values);
  };

  const down = (e: React.PointerEvent<SVGSVGElement>) => {
    // the canvas must not take the focus away from a value box that this click opens
    e.preventDefault();
    if (e.button !== 0) { pan.current = { x: e.clientX, y: e.clientY, button: e.button, moved: 0 }; e.currentTarget.setPointerCapture(e.pointerId); return; }
    const { screen, world: raw } = at(e);
    if (!solver) return;
    if (editor) return reset();
    setTyped(null);
    if (tool === "dimension") return dimensionClick(raw);
    if (tool === "select") {
      setMessage("");
      const hit = nearPoint(raw) ?? nearEntity(raw);
      const start = { from: raw, screen, moved: false, preview: null };
      return setDrag(hit ? { ...start, kind: "shape", id: hit, note: "" } : { ...start, kind: "box", to: raw, add: e.shiftKey || e.ctrlKey || e.metaKey });
    }
    if (tool === "fillet" || tool === "chamfer") {
      const hit = nearPoint(raw);
      if (!hit) return setMessage("Click on a corner point.");
      return void apply((tool === "fillet" ? fillet : chamfer)(sketch, hit, Number(radius)));
    }
    if (tool === "trim") {
      const hit = nearEntity(raw);
      if (hit) apply(trim(sketch, hit, raw));
      return;
    }
    const p = snap(raw, e.shiftKey).at;
    if (tool === "move" || tool === "rotate" || tool === "mirror") {
      if (!selection.some((id) => sketch.entities.some((x) => x.id === id))) return setMessage("Select shapes first: press Esc, then click them or drag a box around them.");
      if (tool === "rotate") return void apply(rotate(sketch, selection, p, Number(angle) || 0));
    }
    if (tool === "arc" && clicks.length === 1) setTurn({ last: Math.atan2(p[1] - clicks[0][1], p[0] - clicks[0][0]), total: 0 });
    const next = [...clicks, p];
    setMessage("");
    if (next.length < (tool === "arc" ? 3 : 2)) return setClicks(next);
    const [a, b, c] = next;
    if (TYPED[tool]) return finish(p);
    if (tool === "arc") apply(addArc(sketch, a, b, c, turn.total >= 0));
    else if (tool === "move") apply(move(sketch, selection, a, b));
    else if (tool === "mirror") apply(mirror(sketch, selection, a, b));
    setClicks([]);
  };

  /** Where the dragged thing would be with the mouse here. */
  const dragged = (d: Drag, to: Pt): Drag => {
    const base = history.now;
    if (d.kind === "box") return { ...d, to, moved: true };
    const delta: Pt = [to[0] - d.from[0], to[1] - d.from[1]];
    if (d.kind === "label") {
      const dimensions = base.dimensions.map((o) => (o.id === d.id ? { ...o, at: [(o.at?.[0] ?? 0) + delta[0], (o.at?.[1] ?? 0) + delta[1]] as Pt } : o));
      return { ...d, moved: true, preview: { ...base, dimensions } };
    }
    if (!solver) return d;
    const grain = snapGrid ? step : freeStep(reach);
    const round = (v: number) => Number((Math.round(v / grain) * grain).toFixed(3));
    const by = (p: Pt): Pt => [p[0] + round(delta[0]), p[1] + round(delta[1])];
    const entity = base.entities.find((x) => x.id === d.id);
    let preview: Sketch | null;
    let note = "";
    if (!entity) {
      preview = dragSketch(solver, base, { points: new Map([[d.id, snap(to, false, new Set([d.id])).at]]) });
    } else if (selection.includes(d.id) && selection.filter((id) => base.entities.some((x) => x.id === id)).length > 1) {
      // several selected shapes travel together, unchanged
      const made = move(base, selection, d.from, by(d.from));
      preview = made.ok ? made.sketch : null;
      if (made.ok && made.dropped) note = `${made.dropped} constraint(s) or dimension(s) no longer fit and were removed.`;
    } else if (entity.type === "circle") {
      const c = position(base, entity.c);
      preview = dragSketch(solver, base, { radius: { circle: entity.id, value: Math.max(round(Math.hypot(to[0] - c[0], to[1] - c[1])), grain) } });
    } else {
      preview = dragSketch(solver, base, { points: new Map(pointsOfAll(base, [entity.id]).map((id) => [id, by(position(base, id))])) });
    }
    return { ...d, moved: true, preview: preview ?? d.preview, note };
  };

  const moveTo = (e: React.PointerEvent<SVGSVGElement>) => {
    if (pan.current) {
      const { x, y, button, moved } = pan.current;
      const dx = e.clientX - x, dy = e.clientY - y;
      pan.current = { x: e.clientX, y: e.clientY, button, moved: moved + Math.abs(dx) + Math.abs(dy) };
      return setView((v) => ({ ...v, x: v.x + dx, y: v.y + dy }));
    }
    const { screen, world } = at(e);
    if (drag) {
      if (!drag.moved && Math.hypot(screen[0] - drag.screen[0], screen[1] - drag.screen[1]) < SLIP) return;
      // only once it is a drag: capturing on the press would take double-clicks away from what was pressed
      if (!drag.moved) e.currentTarget.setPointerCapture(e.pointerId);
      setSnapped(null);
      return setDrag(dragged(drag, world));
    }
    const hit = snap(world, e.shiftKey);
    const p = hit.at;
    if (tool === "arc" && clicks.length === 2) {
      const a = Math.atan2(p[1] - clicks[0][1], p[0] - clicks[0][0]);
      setTurn((t) => ({ last: a, total: t.total + a - t.last - 2 * Math.PI * Math.round((a - t.last) / (2 * Math.PI)) }));
    }
    setSnapped(hit);
  };

  const up = () => {
    if (pan.current) {
      const { button, moved } = pan.current;
      pan.current = null;
      if (button === 2 && moved < SLIP) cancel();
      return;
    }
    if (!drag || !solver) return;
    setDrag(null);
    if (drag.kind === "box") {
      if (!drag.moved) { if (!drag.add) setSelection([]); return; }
      const found = boxSelect(history.now, drag.from, drag.to);
      return setSelection((s) => (drag.add ? [...new Set([...s, ...found])] : found));
    }
    if (!drag.moved) return toggle(drag.id);
    let next = drag.preview;
    if (!next || JSON.stringify(next) === JSON.stringify(history.now)) return setMessage("This is held by its dimensions or constraints: delete or change one to move it.");
    if (drag.kind === "shape" && history.now.points.some((p) => p.id === drag.id)) {
      // a point dropped on another one joins it, if that contradicts nothing
      const here = position(next, drag.id), root = coincidentRoots(next);
      const other = [ORIGIN, ...next.points.map((p) => p.id)].find((id) => root(id) !== root(drag.id) && Math.hypot(position(next!, id)[0] - here[0], position(next!, id)[1] - here[1]) < 1e-6);
      if (other) {
        const join = addConstraint(next, "coincident", [drag.id, other]);
        if (join.ok) {
          const { report } = solveSketch(solver, join.sketch);
          if (report.solved && !report.conflicting.length && !report.redundant.length) next = join.sketch;
        }
      }
    }
    commit(next, drag.kind === "shape" ? drag.note : "", selection);
  };

  // ---------------------------------------------------------------- drawing
  const pathOf = (edge: Edge) => {
    const a = toScreen(edge.a), b = toScreen(edge.b);
    if (!edge.arc) return `M${a[0]} ${a[1]}L${b[0]} ${b[1]}`;
    const r = edge.arc.r * view.scale;
    if (Math.abs(edge.arc.sweep) >= 2 * Math.PI - 1e-9) {
      const c = toScreen(edge.arc.c);
      return `M${c[0] - r} ${c[1]}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0`;
    }
    return `M${a[0]} ${a[1]}A${r} ${r} 0 ${Math.abs(edge.arc.sweep) > Math.PI ? 1 : 0} ${edge.arc.sweep > 0 ? 0 : 1} ${b[0]} ${b[1]}`;
  };
  const preview = (): string => {
    if (!cursor || !clicks.length) return "";
    const a = clicks[clicks.length - 1];
    if (tool === "rectangle") {
      const [p, q] = [toScreen(a), toScreen(cursor)];
      return `M${p[0]} ${p[1]}H${q[0]}V${q[1]}H${p[0]}Z`;
    }
    if (tool === "circle") return pathOf({ a: cursor, b: cursor, arc: { c: a, r: Math.hypot(cursor[0] - a[0], cursor[1] - a[1]), a0: 0, sweep: 2 * Math.PI } });
    if (tool === "arc" && clicks.length === 2) {
      const made = addArc(emptySketch(), clicks[0], clicks[1], cursor, turn.total >= 0);
      return made.ok ? pathOf(edgeOf(made.sketch, made.sketch.entities[0])) : "";
    }
    return pathOf({ a, b: cursor });
  };

  /** Where a constraint's mark is drawn. */
  const markAt = (c: SketchConstraint): Pt => {
    const mid = (edge: Edge): Pt => {
      if (!edge.arc) return [(edge.a[0] + edge.b[0]) / 2, (edge.a[1] + edge.b[1]) / 2];
      const t = edge.arc.a0 + edge.arc.sweep / 2;
      return [edge.arc.c[0] + edge.arc.r * Math.cos(t), edge.arc.c[1] + edge.arc.r * Math.sin(t)];
    };
    const of = (id: string) => mid(edgeOf(sketch, sketch.entities.find((e) => e.id === id)!));
    if (c.type === "coincident") return position(sketch, c.a);
    if (c.type === "horizontal" || c.type === "vertical") return mid({ a: position(sketch, c.a), b: position(sketch, c.b) });
    if (c.type === "tangent") {
      const line = sketch.entities.find((e) => e.id === c.line)!, arc = sketch.entities.find((e) => e.id === c.arc)!;
      const joint = line.type === "line" && arc.type === "arc" ? [line.a, line.b].find((p) => p === arc.a || p === arc.b) : undefined;
      return joint ? position(sketch, joint) : of(c.arc);
    }
    return of(c.first);
  };

  const origin = toScreen([0, 0]);
  const gridPx = step * view.scale;
  const stacked = new Map<string, number>();
  const editorAt = editor ? toScreen(labelAt(sketch, editor.dimension)) : null;
  const marked = [...selection, ...picks];
  const box2 = drag?.kind === "box" && drag.moved ? { a: toScreen(drag.from), b: toScreen(drag.to) } : null;
  const cursorAt = cursor ? toScreen(cursor) : null;
  const hint = TOOLS.find((t) => t[0] === tool)![3];
  const btn = "flex items-center gap-1.5 rounded-md border border-border px-2 py-1 text-xs hover:bg-muted disabled:opacity-40 disabled:hover:bg-transparent";
  const on = "border-primary bg-primary text-primary-foreground hover:bg-primary";

  // wide screens: tools on the left, canvas in the middle, status on the right (the design); narrow ones stack them
  const tile = "flex flex-col items-center justify-center gap-1 rounded-md border border-border px-1 py-2 text-[11px] hover:bg-muted disabled:opacity-40 disabled:hover:bg-transparent";
  const heading = "text-xs font-semibold";

  return (
    <div className="grid min-w-0 gap-3 lg:grid-cols-[13rem_minmax(0,1fr)_15rem]">
      <div className="space-y-2">
        <h3 className={heading}>Sketch Tools</h3>
        <div className="grid grid-cols-4 gap-1 sm:grid-cols-7 lg:grid-cols-3" role="toolbar" aria-label="Sketch tools">
          {TOOLS.map(([k, label, ic]) => (
            <button key={k} type="button" className={`${tile} ${tool === k ? on : ""}`} aria-pressed={tool === k} onClick={() => pick(k)}>{ic}{label}</button>
          ))}
        </div>
        <h3 className={heading}>Constraints</h3>
        <div className="flex flex-wrap gap-1 lg:grid lg:grid-cols-2" role="toolbar" aria-label="Constraints">
          {CONSTRAINTS.map(([k, label]) => (
            <button key={k} type="button" className={btn} disabled={!constraintFor(sketch, k, selection)} onClick={() => apply(addConstraint(sketch, k, selection))}>{label}</button>
          ))}
          <button type="button" className={btn} disabled={!selection.length} onClick={erase}><Trash2 className={icon} />Delete</button>
        </div>
      </div>

      <div className="min-w-0 space-y-2">
      <div className="flex flex-wrap items-center gap-1">
        <button type="button" className={btn} disabled={!history.past.length} onClick={undo} aria-label="Undo" title="Undo (Ctrl+Z)"><Undo2 className={icon} /></button>
        <button type="button" className={btn} disabled={!history.future.length} onClick={redo} aria-label="Redo" title="Redo (Ctrl+Y)"><Redo2 className={icon} /></button>
        <button type="button" className={btn} onClick={() => zoomAt(1.25, size.w / 2, size.h / 2)} aria-label="Zoom in"><ZoomIn className={icon} /></button>
        <button type="button" className={btn} onClick={() => zoomAt(0.8, size.w / 2, size.h / 2)} aria-label="Zoom out"><ZoomOut className={icon} /></button>
        <button type="button" className={btn} onClick={fit} aria-label="Fit view" title="Fit view"><Maximize className={icon} /></button>
        <button type="button" className={`${btn} ${snapGrid ? on : ""}`} aria-pressed={snapGrid} onClick={() => setSnapGrid((v) => !v)}><Magnet className={icon} />Grid snap {step} mm</button>
        <button type="button" className={btn} disabled={!sketch.entities.length} onClick={() => commit(emptySketch())}>Clear</button>
        {(tool === "fillet" || tool === "chamfer") && (
          <label className="flex items-center gap-1 text-xs">{tool === "fillet" ? "Radius (mm)" : "Distance (mm)"}<Input className="h-7 w-24" type="number" min={0} step="any" value={radius} onChange={(e) => setRadius(e.target.value)} /></label>
        )}
        {tool === "rotate" && (
          <label className="flex items-center gap-1 text-xs">Angle (°)<Input className="h-7 w-24" type="number" step="any" value={angle} onChange={(e) => setAngle(e.target.value)} /></label>
        )}
      </div>

      <div ref={box} className={`relative min-h-[22rem] touch-none select-none overflow-hidden rounded-lg border border-[#2f6fd0] bg-[#0b1a33] ${fullScreen ? "h-[calc(100dvh-17rem)]" : "h-[min(54vh,40rem)]"}`}>
        <svg
          width="100%" height="100%" role="application" aria-label="Sketch canvas" className="cursor-crosshair"
          onPointerDown={down} onPointerMove={moveTo} onPointerUp={up} onPointerCancel={() => { pan.current = null; setDrag(null); }} onPointerLeave={() => setSnapped(null)} onContextMenu={(e) => e.preventDefault()}
          onDoubleClick={(e) => { const hit = tool === "select" ? nearEntity(at(e).world) : null; if (hit) setSelection(chainOf(sketch, hit)); }}
        >
          <defs>
            <pattern id="sketch-grid" width={gridPx} height={gridPx} patternUnits="userSpaceOnUse" x={origin[0]} y={origin[1]}>
              <path d={`M${gridPx} 0H0V${gridPx}`} fill="none" stroke="#1b3157" strokeWidth="1" />
            </pattern>
          </defs>
          <rect width="100%" height="100%" fill="url(#sketch-grid)" />
          <line x1="0" x2="100%" y1={origin[1]} y2={origin[1]} stroke="#7f3b4a" />
          <line y1="0" y2="100%" x1={origin[0]} x2={origin[0]} stroke="#3d7a52" />
          {sketch.entities.map((e) => (
            <path key={e.id} d={pathOf(edgeOf(sketch, e))} fill="none" stroke={marked.includes(e.id) ? "#ff9f1c" : "#4ea1ff"} strokeWidth="2.5" />
          ))}
          {allPoints.map((id) => {
            const [x, y] = toScreen(position(sketch, id));
            const open = openPoints.includes(id);
            return <rect key={id} x={x - 3.5} y={y - 3.5} width="7" height="7" fill={marked.includes(id) ? "#ff9f1c" : open ? "#f87171" : id === ORIGIN ? "#fff" : "#0b1a33"} stroke={marked.includes(id) ? "#ff9f1c" : open ? "#f87171" : "#9cc8ff"} />;
          })}
          {sketch.constraints.map((c) => {
            const [x, y] = toScreen(markAt(c));
            const key = `${Math.round(x)},${Math.round(y)}`, n = stacked.get(key) ?? 0;
            stacked.set(key, n + 1);
            return (
              <g key={c.id} transform={`translate(${x + 7 + n * 14} ${y - 17})`} className="cursor-pointer" onPointerDown={(e) => { if (tool === "select" && e.button === 0) { e.stopPropagation(); toggle(c.id); } }}>
                <rect width="12" height="12" rx="2" fill={selection.includes(c.id) ? "#ff9f1c" : bad.has(c.id) ? "#b91c1c" : "#14532d"} />
                <text x="6" y="9.5" textAnchor="middle" fontSize="9" fill="#dcfce7">{MARK[c.type]}</text>
              </g>
            );
          })}
          <DimensionLayer sketch={sketch} toScreen={toScreen} selected={selection} bad={bad} onPress={pressDimension} onEdit={(d) => { if (tool === "select") openEditor(d); }} />
          <path d={preview()} fill="none" stroke="#ff9f1c" strokeDasharray="5 4" />
          {box2 && drag?.kind === "box" && (
            <rect
              x={Math.min(box2.a[0], box2.b[0])} y={Math.min(box2.a[1], box2.b[1])} width={Math.abs(box2.b[0] - box2.a[0])} height={Math.abs(box2.b[1] - box2.a[1])}
              data-box={drag.to[0] >= drag.from[0] ? "window" : "crossing"} className="pointer-events-none"
              {...(drag.to[0] >= drag.from[0] ? { fill: "#4ea1ff26", stroke: "#4ea1ff" } : { fill: "#4ade8026", stroke: "#4ade80", strokeDasharray: "6 4" })}
            />
          )}
          {cursorAt && !drag && (
            <g className="pointer-events-none">
              <path d={`M0 ${cursorAt[1]}H${size.w}M${cursorAt[0]} 0V${size.h}`} stroke="#9cc8ff" strokeWidth="0.5" opacity="0.35" />
              {tool !== "select" && tool !== "trim" && tool !== "dimension" && (
                <>
                  {snapped!.guides.map((g, i) => <path key={i} d={`M${toScreen(g)[0]} ${toScreen(g)[1]}L${cursorAt[0]} ${cursorAt[1]}`} stroke="#ff9f1c" strokeDasharray="2 4" opacity="0.8" />)}
                  <path d={marker(snapped!.kind, cursorAt)} fill="none" stroke="#ff9f1c" strokeWidth="1.5" data-snap={snapped!.kind} />
                </>
              )}
            </g>
          )}
        </svg>
        <div className="pointer-events-none absolute bottom-1 right-2 text-[11px] tabular-nums text-[#9cc8ff]">
          {cursor ? `X ${Math.round(cursor[0] * 1000) / 1000}   Y ${Math.round(cursor[1] * 1000) / 1000} mm` : ""}
        </div>
        {editor && editorAt && (
          <div
            className="absolute flex items-center gap-1 rounded-md border border-[#2f6fd0] bg-card p-1 shadow-lg"
            style={{ left: Math.min(Math.max(editorAt[0] - 70, 4), size.w - 172), top: Math.min(Math.max(editorAt[1] - 18, 4), size.h - 40) }}
          >
            <Input
              autoFocus aria-label="Dimension value" className="h-7 w-24" type="number" min={0} step="any" value={editor.text}
              onFocus={(e) => e.target.select()}
              onChange={(e) => setEditor({ ...editor, text: e.target.value })}
              onKeyDown={(e) => {
                if (e.key === "Enter") { e.preventDefault(); acceptValue(); }
                else if (e.key === "Escape") reset();
              }}
            />
            <button type="button" className={btn} onClick={acceptValue} aria-label="Accept value"><Check className={icon} /></button>
            <button type="button" className={btn} onClick={reset} aria-label="Cancel value"><X className={icon} /></button>
          </div>
        )}
        {typed !== null && cursorAt && (
          <div
            className="absolute flex items-center gap-1 rounded-md border border-[#2f6fd0] bg-card p-1 shadow-lg"
            style={{ left: Math.min(Math.max(cursorAt[0] + 14, 4), size.w - 150), top: Math.min(Math.max(cursorAt[1] + 14, 4), size.h - 40) }}
          >
            <Input
              autoFocus aria-label="Typed size" className="h-7 w-32" inputMode="decimal" value={typed}
              onChange={(e) => setTyped(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") { e.preventDefault(); acceptTyped(); }
                else if (e.key === "Escape") setTyped(null);
              }}
            />
          </div>
        )}
        {!solver && (
          <div className="absolute left-2 top-2 rounded bg-black/60 px-2 py-1 text-xs text-white" role="status">
            {failed ? "The constraint solver could not be loaded. Close the window and open it again." : "Loading the constraint solver…"}
          </div>
        )}
      </div>
      {/* one fixed-height line: the window is centred, so a line that appears would move the canvas under the cursor */}
      <p className={`min-h-8 text-xs ${message ? "font-medium text-amber-700 dark:text-amber-300" : "text-muted-foreground"}`} role={message ? "alert" : undefined}>
        {message || (selection.length ? `${selection.length} selected. Drag to move, Delete to remove, Esc to clear.` : `${hint} Scroll to zoom; middle or right drag to pan.`)}
      </p>
      </div>
      <SketchPanel sketch={sketch} solved={solved} />
    </div>
  );
}
