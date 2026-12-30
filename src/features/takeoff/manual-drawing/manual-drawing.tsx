"use client";
// The Manual Drawing tab: sketch canvas, drawing tools, constraints and dimensions. All geometry work is in lib/sketch.
import { copyText, pasteClip, readClip } from "@/lib/sketch/clipboard";
import * as React from "react";
import { ArrowRightToLine, Check, Copy, FlipHorizontal2, Circle as CircleIcon, Magnet, Maximize, Minus, MousePointer2, Move, Redo2, RotateCw, PencilRuler, Ruler, Scissors, Spline, Square, Trash2, Undo2, Waypoints, X, ZoomIn, ZoomOut } from "lucide-react";
import { Input } from "@/components/ui/input";
import { loopBBox } from "@/features/nesting/segmentation/geometry";
import type { Edge, Pt } from "@/features/nesting/segmentation/types";
import { changeKind, dimensionFor, labelAt, shownValue, withValue, type DimensionKind } from "@/lib/sketch/dimension";
import { dragSketch } from "@/lib/sketch/drag";
import { addDrawnCircle, addDrawnLine, addDrawnRectangle, addDrawnRectangle3, readTyped, type Shape } from "@/lib/sketch/draw";
import { boxSelect, chainOf, pointsOfAll } from "@/lib/sketch/select";
import { freeStep, snapAt, type Snap } from "@/lib/sketch/snap";
import { addArc, addArc3, addCircle3, addConstraint, canConstrain, chamfer, copy, corners3, circumcentre, edgeOf, fillet, mirror, move, position, remove, rotate, setAsOrigin, setConstruction, fence, extend, onRules, trim, type ConstraintKind, type Edit } from "@/lib/sketch/edit";
import { ORIGIN, coincidentRoots, emptySketch, type Sketch, type SketchConstraint, type SketchDimension } from "@/lib/sketch/model";
import type { Solved } from "@/lib/sketch/solve";
import { measureText, nextPicks, type Picked } from "@/lib/sketch/measure";
import { solveSketch } from "@/lib/sketch/solve";
import { DimensionLayer } from "./dimension-layer";
import { SketchPanel } from "./sketch-panel";
import { useSolver } from "./use-solver";

type Tool = "select" | "line" | "polyline" | "rectangle" | "circle" | "arc" | "fillet" | "chamfer" | "trim" | "extend" | "move" | "copy" | "rotate" | "mirror" | "dimension" | "measure";

/** Tools that act on shapes: select them, press Enter, then give the points. */
const MODIFY: readonly Tool[] = ["move", "copy", "rotate", "mirror"];
/** The ways of drawing one shape, the first being the usual one. */
const VARIANTS = {
  rectangle: [["corner", "2 corners"], ["center", "Center"], ["three", "3 points (sloped)"]],
  circle: [["center", "Center, radius"], ["two", "2 points"], ["three", "3 points"]],
  arc: [["center", "Center"], ["three", "3 points"]],
} as const;
type Variants = { rectangle: "corner" | "center" | "three"; circle: "center" | "two" | "three"; arc: "center" | "three" };
const KINDS: [DimensionKind, string][] = [["smart", "Smart"], ["linear", "Linear"], ["aligned", "Aligned"], ["angle", "Angle"], ["diameter", "Diameter"], ["radius", "Radius"]];

const icon = "h-4 w-4";
const TOOLS: [Tool, string, React.ReactNode, string][] = [
  ["select", "Select", <MousePointer2 key="s" className={icon} />, "Click to select, or drag a box: to the right takes what is inside, to the left what it touches. Drag a point or line to move it; double-click takes the whole outline."],
  ["line", "Line", <Minus key="l" className={icon} />, "Click the start point, then the end point, or type a length (1200 or 1200<30) and press Enter."],
  ["polyline", "Polyline", <Waypoints key="p" className={icon} />, "Click or type a length, point after point. Click the first point to close, or right-click to stop."],
  ["rectangle", "Rectangle", <Square key="r" className={icon} />, "Pick the way to draw it above. Click the points, or click one, type width,height and press Enter."],
  ["circle", "Circle", <CircleIcon key="c" className={icon} />, "Pick the way to draw it above. Click the points, or with Center type the radius and press Enter."],
  ["arc", "Arc", <Spline key="a" className={icon} />, "Center: centre, start, end. 3 points: start, a point on the arc, end."],
  ["fillet", "Fillet", <span key="f" aria-hidden="true" className="text-base leading-none">◜</span>, "Set the radius, then click a corner where two lines meet."],
  ["chamfer", "Chamfer", <span key="h" aria-hidden="true" className="text-base leading-none">◸</span>, "Set the distance, then click a corner where two lines meet."],
  ["trim", "Trim", <Scissors key="t" className={icon} />, "Click a piece, or hold and drag across the pieces to remove. Each is cut back to the nearest crossing."],
  ["extend", "Extend", <ArrowRightToLine key="x" className={icon} />, "Click near the end of a line to lengthen it to the next shape. With Trim, Shift-click does the same."],
  ["move", "Move", <Move key="m" className={icon} />, "Select shapes, press Enter, click a base point, then the new place (or type a distance)."],
  ["copy", "Copy", <Copy key="y" className={icon} />, "Select shapes, press Enter, click a base point, then each place for a copy. Right-click to finish."],
  ["rotate", "Rotate", <RotateCw key="o" className={icon} />, "Select shapes, press Enter, click the centre, then turn with the mouse or type the angle."],
  ["mirror", "Mirror", <FlipHorizontal2 key="i" className={icon} />, "Select shapes, press Enter, then click two points of the mirror axis."],
  ["dimension", "Smart Dim", <Ruler key="d" className={icon} />, "Click a line, circle or arc, or two things (points, lines, circles), then click where the number goes. Right-click for the kind of dimension."],
  ["measure", "Measure", <PencilRuler key="q" className={icon} />, "Click a line, circle or arc, two lines (angle), two points (distance) or three points (angle at the second). Nothing is added to the drawing."],
];
const CONSTRAINTS: [ConstraintKind, string][] = [
  ["horizontal", "Horizontal"], ["vertical", "Vertical"], ["coincident", "Coincident"], ["parallel", "Parallel"], ["perpendicular", "Perpendicular"], ["equal", "Equal"],
  ["tangent", "Tangent"], ["concentric", "Concentric"], ["collinear", "Collinear"], ["midpoint", "Midpoint"], ["pointon", "Point on"], ["symmetric", "Symmetric"], ["fix", "Fix"],
];
const SHORTCUTS: Partial<Record<string, Tool>> = { l: "line", p: "polyline", r: "rectangle", c: "circle", a: "arc", d: "dimension", t: "trim", e: "extend", m: "move", k: "copy", i: "measure" };
/** A press that moves less than this (screen px) is a click, not a drag. */
const SLIP = 4;

/** What the left button is dragging with the Select tool. */
type Drag = { from: Pt; screen: Pt; moved: boolean; preview: Sketch | null } & (
  | { kind: "box"; to: Pt; add: boolean }
  | { kind: "shape"; id: string; note: string }
  | { kind: "label"; id: string }
);
const DRAWING: readonly Tool[] = ["line", "polyline", "rectangle", "circle", "arc"];
const MARK: Record<SketchConstraint["type"], string> = { horizontal: "H", vertical: "V", coincident: "C", parallel: "∥", perpendicular: "⊥", equal: "=", tangent: "T", touch: "T", concentric: "◎", collinear: "≡", midpoint: "M", pointon: "•", symmetric: "S", fix: "F" };

interface View { scale: number; x: number; y: number } // screen = (x + wx·scale, y − wy·scale)
/** The opening view: a saved drawing is centred and fits the canvas. */
function viewOf(s?: Sketch): View {
  if (!s?.points.length) return { scale: 0.4, x: 60, y: 300 };
  const reach = s.entities.flatMap((e) => {
    if (e.type !== "circle") return [];
    const c = position(s, e.c);
    return [[c[0] - e.r, c[1] - e.r], [c[0] + e.r, c[1] + e.r]];
  });
  const all = [...s.points.map((p) => [p.x, p.y]), ...reach];
  const xs = all.map((p) => p[0]), ys = all.map((p) => p[1]);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  const scale = Math.min(500 / Math.max(x1 - x0, 1), 280 / Math.max(y1 - y0, 1));
  return { scale, x: 300 - ((x0 + x1) / 2) * scale, y: 180 + ((y0 + y1) / 2) * scale };
}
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

export function ManualDrawing({ active, fullScreen, onChange, initial }: { initial?: Sketch; active: boolean; fullScreen: boolean; onChange?: (sketch: Sketch, solved: Solved | null) => void }) {
  const { solver, failed } = useSolver();
  const [history, setHistory] = React.useState<History>({ past: [], now: initial ?? emptySketch(), future: [] });
  const [tool, setTool] = React.useState<Tool>("select");
  const [clicks, setClicks] = React.useState<Pt[]>([]);
  const [snapped, setSnapped] = React.useState<Snap | null>(null);
  const cursor = snapped?.at ?? null;
  const [selection, setSelection] = React.useState<string[]>([]);
  /** a Trim drag in progress: what is left so far, and the path of the pointer */
  type Sweep = { sketch: Sketch; path: [number, number][]; trimmed: number; dropped: number };
  const [sweep, setSweep] = React.useState<Sweep | null>(null);
  const sweeping = React.useRef<Sweep | null>(null);
  /** where the pointer is on the drawing (mm), for Paste */
  const pointer = React.useRef<[number, number] | null>(null);
  const [message, setMessage] = React.useState("");
  const [snapGrid, setSnapGrid] = React.useState(false);
  const [drag, setDrag] = React.useState<Drag | null>(null);
  const [typed, setTyped] = React.useState<string | null>(null);
  const [radius, setRadius] = React.useState("50");
  const [view, setView] = React.useState<View>(() => viewOf(initial));
  const [size, setSize] = React.useState({ w: 600, h: 360 });
  const box = React.useRef<HTMLDivElement>(null);
  const lastSize = React.useRef({ w: 600, h: 360 });
  const pan = React.useRef<{ x: number; y: number; button: number; moved: number } | null>(null);
  // how far the cursor has gone round since the arc's start: its sign is the arc's direction
  const [turn, setTurn] = React.useState({ last: 0, total: 0 });
  const [variants, setVariants] = React.useState<Variants>({ rectangle: "corner", circle: "center", arc: "center" });
  const [kind, setKind] = React.useState<DimensionKind>("smart");
  /** the right-click list of dimension kinds; for a placed dimension it changes that one */
  const [menu, setMenu] = React.useState<{ x: number; y: number; id?: string } | null>(null);
  const root = React.useRef<HTMLDivElement>(null);
  /** new shapes are drawn as construction geometry */
  const [construction, setConstructionMode] = React.useState(false);
  const [ortho, setOrtho] = React.useState(false);
  /** Move, Copy, Rotate, Mirror: the shapes are chosen (Enter) and the points come next */
  const [armed, setArmed] = React.useState(false);
  /** where the mouse is, before any snapping */
  const [mouse, setMouse] = React.useState<Pt | null>(null);
  const [measured, setMeasured] = React.useState<Picked[]>([]);
  // Dimension tool: what has been picked, and the number being typed
  const [picks, setPicks] = React.useState<string[]>([]);
  const [editor, setEditor] = React.useState<{ dimension: SketchDimension; isNew: boolean; text: string } | null>(null);
  // while something is being dragged, everything on screen shows where it would end up
  const sketch = sweep?.sketch ?? (drag?.preview ?? history.now);
  const solved = React.useMemo(() => (solver ? solveSketch(solver, sketch) : null), [solver, sketch]);
  React.useEffect(() => { onChange?.(sketch, solved); }, [sketch, solved, onChange]);
  const bad = new Set(solved ? [...solved.report.conflicting, ...solved.report.redundant] : []);
  const openPoints = solved && !solved.profile.ok ? (solved.profile.openPoints ?? []) : [];

  const reset = () => { setClicks([]); setPicks([]); setEditor(null); setTyped(null); setDrag(null); setMeasured([]); setMenu(null); setMessage(""); };
  /** Esc and right-click: stop what is half done, else go back to Select, else clear the selection. */
  const cancel = () => {
    if (menu) return setMenu(null);
    if (clicks.length || picks.length || measured.length || editor || typed !== null) {
      reset();
      // finishing the copies ends the command
      if (tool === "copy" && clicks.length) setTool("select");
      return;
    }
    if (tool !== "select") setTool("select");
    else setSelection([]);
    setMessage("");
  };
  const hasShapes = selection.some((id) => history.now.entities.some((x) => x.id === id));
  const pick = (t: Tool) => { setTool(t); reset(); setArmed(MODIFY.includes(t) && hasShapes); };
  /** Enter, Space or right-click while choosing what Move and its kin act on. */
  const confirmSelection = () => {
    if (!hasShapes) return setMessage("Select at least one line, arc or circle first.");
    setArmed(true);
    setMessage("");
  };
  const choosing = MODIFY.includes(tool) && !armed;
  const typedShape: Shape | undefined =
    tool === "line" || tool === "polyline" ? "line"
      : tool === "rectangle" && variants.rectangle !== "three" ? "rectangle"
      : tool === "circle" && variants.circle === "center" ? "circle"
      : tool === "move" || tool === "copy" || tool === "rotate" ? "line" : undefined;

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
    const old = new Set(history.now.entities.map((e) => e.id));
    const next = construction && DRAWING.includes(tool) ? setConstruction(edit.sketch, edit.sketch.entities.filter((e) => !old.has(e.id)).map((e) => e.id), true) : edit.sketch;
    let tied = next;
    if (solver && DRAWING.includes(tool)) {
      for (const rule of onRules(next, next.entities.filter((e) => !old.has(e.id)).map((e) => e.id))) {
        const trial = { ...tied, constraints: [...tied.constraints, rule] };
        const report = solveSketch(solver, trial).report;
        if (report.solved && !report.conflicting.length && !report.redundant.length) tied = trial;
      }
    }
    commit(tied, edit.dropped ? `${edit.dropped} constraint(s) or dimension(s) no longer fit and were removed.` : "");
    return true;
  };
  const undo = () => { reset(); setSelection([]); setHistory((h) => (h.past.length ? { past: h.past.slice(0, -1), now: h.past[h.past.length - 1], future: [h.now, ...h.future] } : h)); };
  /** Pasted or opened text: our own copy, the RCOPY command, or a DXF. */
  const insert = (text: string) => {
    const clip = readClip(text);
    if (!clip) return setMessage("No drawing to paste. In AutoCAD use RCOPY, or insert a DXF file.");
    const made = pasteClip(history.now, clip, pointer.current);
    pick("select");
    commit(made.sketch, clip.skipped ? `Pasted. ${clip.skipped} item(s) of a kind that is not supported (spline, ellipse, text …) were left out.` : "", made.ids);
  };
  const redo = () => { reset(); setSelection([]); setHistory((h) => (h.future.length ? { past: [...h.past, h.now], now: h.future[0], future: h.future.slice(1) } : h)); };
  // the check box speaks for the selected shapes, or for what is drawn next when none is selected
  const chosen = sketch.entities.filter((e) => selection.includes(e.id));
  const dashed = chosen.length ? chosen.every((e) => e.construction) : construction;
  const toggleConstruction = () => {
    if (chosen.length) commit(setConstruction(sketch, chosen.map((e) => e.id), !dashed), "", selection);
    else setConstructionMode(!construction);
  };
  const erase = () => { if (selection.length) commit(remove(sketch, selection)); };

  const originPoint = selection.length === 1 && sketch.points.some((p) => p.id === selection[0]) ? selection[0] : null;
  const makeOrigin = () => { if (originPoint && apply(setAsOrigin(sketch, originPoint))) setSelection([ORIGIN]); };

  // ---------------------------------------------------------------- dimensions
  const openMenu = (clientX: number, clientY: number, id?: string) => {
    const r = root.current!.getBoundingClientRect();
    setMenu({ x: Math.max(0, Math.min(clientX - r.left, r.width - 180)), y: clientY - r.top, id });
  };
  const chooseKind = (k: DimensionKind) => {
    const target = history.now.dimensions.find((d) => d.id === menu?.id);
    setMenu(null);
    if (!target) {
      // for the next dimension; what is already picked stays picked
      if (tool !== "dimension") pick("dimension");
      setKind(k);
      return setMessage("");
    }
    const made = changeKind(history.now, target, k);
    if (!made.ok) return setMessage(made.error);
    const next = { ...history.now, dimensions: history.now.dimensions.map((o) => (o.id === target.id ? made.dimension : o)) };
    if (solver) {
      const { report } = solveSketch(solver, next);
      if (report.redundant.length || report.conflicting.length) return setMessage("That size is already fixed by other rules, so the dimension was left as it was.");
    }
    commit(next);
  };
  const openEditor = (d: SketchDimension, isNew = false) => {
    setMessage("");
    setPicks([]);
    setEditor({ dimension: d, isNew, text: String(shownValue(sketch, d)) });
  };
  const acceptValue = () => {
    if (!editor) return;
    // Enter on the number as shown keeps the exact size drawn, not its rounding
    const set = Number(editor.text) === shownValue(sketch, editor.dimension)
      ? { ok: true as const, dimension: editor.dimension }
      : withValue(sketch, editor.dimension, Number(editor.text));
    if (!set.ok) return setMessage(set.error);
    const d = set.dimension;
    if (editor.isNew && solver) {
      // a size that is already fixed would only over define the sketch
      const { report } = solveSketch(solver, { ...sketch, dimensions: [...sketch.dimensions, d] });
      if (report.redundant.length || report.conflicting.length) {
        setEditor(null);
        return setMessage("That size is already fixed by other rules, so it was not added. Use Measure to read it.");
      }
    }
    commit({ ...sketch, dimensions: editor.isNew ? [...sketch.dimensions, d] : sketch.dimensions.map((o) => (o.id === d.id ? d : o)) });
  };
  /** One click of the Dimension tool: pick what is measured, then where its number goes. */
  const dimensionClick = (p: Pt) => {
    const point = nearPoint(p), hit = point ?? nearEntity(p);
    setMessage("");
    if (!picks.length) return hit ? setPicks([hit]) : setMessage("Click a line, circle, arc or point.");
    if (picks.length === 1 && hit && hit !== picks[0]) {
      const first = sketch.entities.find((e) => e.id === picks[0]);
      // the end points of a picked line are where its length gets placed, not a second pick
      const own = first && first.type !== "circle" && point !== null && (point === first.a || point === first.b);
      if (!own) return setPicks([picks[0], hit]);
    }
    const made = dimensionFor(sketch, picks, p, kind);
    if (!made.ok) {
      // a first pick that still needs a second one is kept
      if (picks.length > 1 || kind === "radius" || kind === "diameter") setPicks([]);
      return setMessage(made.error);
    }
    openEditor(made.dimension, true);
  };
  const pressDimension = (e: React.PointerEvent, d: SketchDimension) => {
    if (e.button === 2 && (tool === "select" || tool === "dimension")) {
      e.stopPropagation();
      e.preventDefault();
      return openMenu(e.clientX, e.clientY, d.id);
    }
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
      else if ((e.key === "Enter" || e.key === " ") && MODIFY.includes(tool)) { if (choosing) confirmSelection(); else if (tool === "copy") cancel(); }
      else if (e.key === "F8") setOrtho((v) => !v);
      else if (ctrl && key === "a") { pick("select"); setSelection([...sketch.entities, ...sketch.dimensions].map((i) => i.id)); }
      else if (!ctrl && typedShape && clicks.length && /^[0-9.-]$/.test(e.key)) setTyped(e.key);
      else if (!ctrl && !e.altKey && key === "x") toggleConstruction();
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

  React.useEffect(() => {
    if (!active) return;
    const typing = (e: Event) => e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement;
    const copyOut = (e: ClipboardEvent) => {
      // text marked on the page is copied as usual
      const text = typing(e) || window.getSelection()?.toString() ? null : copyText(sketch, selection);
      if (!text) return;
      e.clipboardData?.setData("text/plain", text);
      e.preventDefault();
      setMessage("Copied. Press Ctrl+V here or in another part's drawing.");
    };
    const pasteIn = (e: ClipboardEvent) => {
      if (typing(e) || !e.clipboardData) return;
      const file = e.clipboardData.files[0];
      const text = e.clipboardData.getData("text/plain");
      e.preventDefault();
      if (file) void file.text().then(insert);
      else insert(text);
    };
    window.addEventListener("copy", copyOut);
    window.addEventListener("paste", pasteIn);
    return () => { window.removeEventListener("copy", copyOut); window.removeEventListener("paste", pasteIn); };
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
  const snap = (p: Pt, shift: boolean, skip?: ReadonlySet<string>) =>
    snapAt(history.now, p, { reach, grid: snapGrid ? step : undefined, from: clicks.at(-1), ortho: ortho || shift, skip });
  const at = (e: React.MouseEvent<Element>): { screen: Pt; world: Pt } => {
    const r = e.currentTarget.getBoundingClientRect();
    const screen: Pt = [e.clientX - r.left, e.clientY - r.top];
    return { screen, world: toWorld(...screen) };
  };
  const toggle = (id: string) => setSelection((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));

  const variant = tool === "rectangle" ? variants.rectangle : tool === "circle" ? variants.circle : tool === "arc" ? variants.arc : null;
  const needed = variant === "three" || tool === "arc" ? 3 : 2;
  /** The angle the mouse shows for Rotate, to a whole degree. */
  const turnTo = (base: Pt, p: Pt) => Math.round((Math.atan2(p[1] - base[1], p[0] - base[0]) * 180) / Math.PI);
  const afterModify = (edit: Edit) => {
    if (!edit.ok) return setMessage(edit.error);
    commit(edit.sketch, edit.dropped ? `${edit.dropped} constraint(s) or dimension(s) no longer fit and were removed.` : "", selection);
    if (tool === "copy") return; // the next click places another copy
    setClicks([]);
    setArmed(false);
    setTool("select");
  };

  /** The last click (or a typed size) of a drawing or modify command. */
  const finish = (to: Pt, values?: number[]) => {
    if (!solver) return;
    const from = clicks.at(-1)!, gap = 30 / view.scale;
    if (tool === "move") return afterModify(move(sketch, selection, from, to));
    if (tool === "copy") return afterModify(copy(sketch, selection, from, to));
    if (tool === "mirror") return afterModify(mirror(sketch, selection, from, to));
    if (tool === "rotate") return afterModify(rotate(sketch, selection, from, turnTo(from, to)));
    if (tool === "polyline") {
      // clicks holds [first point, last point] while a chain is open
      const first = clicks[0], closes = clicks.length > 1 && Math.hypot(to[0] - first[0], to[1] - first[1]) < 1e-6;
      if (apply(addDrawnLine(solver, sketch, from, to, values?.[0], gap))) setClicks(closes ? [] : [first, to]);
      return;
    }
    const [a, b] = clicks;
    if (tool === "line") apply(addDrawnLine(solver, sketch, from, to, values?.[0], gap));
    else if (tool === "rectangle") {
      if (variant === "three") apply(addDrawnRectangle3(solver, sketch, a, b, to));
      else {
        const corner: Pt = variant === "center" ? [2 * a[0] - to[0], 2 * a[1] - to[1]] : a;
        apply(addDrawnRectangle(solver, sketch, corner, to, values && [values[0], values[1]], gap));
      }
    } else if (tool === "circle") {
      if (variant === "three") apply(addCircle3(sketch, a, b, to));
      else if (variant === "two") apply(addDrawnCircle(solver, sketch, [(a[0] + to[0]) / 2, (a[1] + to[1]) / 2], to));
      else apply(addDrawnCircle(solver, sketch, a, to, values?.[0]));
    } else if (tool === "arc") apply(variant === "three" ? addArc3(sketch, a, b, to) : addArc(sketch, a, b, to, turn.total >= 0));
    setClicks([]);
  };
  const acceptTyped = () => {
    const from = clicks.at(-1);
    if (typed === null || !typedShape || !from) return;
    if (tool === "rotate") {
      const degrees = Number(typed);
      return typed.trim() && Number.isFinite(degrees) ? afterModify(rotate(sketch, selection, from, degrees)) : setMessage("Type the angle in degrees.");
    }
    const read = readTyped(typedShape, typed, from, cursor ?? [from[0] + 1, from[1] + 1]);
    if ("error" in read) return setMessage(read.error);
    // typed width,height of a centred rectangle is its whole size
    if (tool === "rectangle" && variant === "center") return finish([from[0] + (read.to[0] - from[0]) / 2, from[1] + (read.to[1] - from[1]) / 2], read.values);
    finish(read.to, read.values);
  };

  /** A press on empty canvas or a shape while picking things: a box, or (without moving) a click. */
  const measureClick = (raw: Pt) => {
    const hit = snap(raw, false);
    // the middle of a line still picks the line; only real points and crossings win over a shape
    const shape = hit.kind === "point" || hit.kind === "intersection" ? null : nearEntity(raw);
    setMeasured((m) => nextPicks(m, shape ? { entity: shape, at: raw } : { entity: null, at: hit.at }));
  };

  const down = (e: React.PointerEvent<SVGSVGElement>) => {
    // the canvas must not take the focus away from a value box that this click opens
    e.preventDefault();
    if (menu) setMenu(null);
    if (e.button !== 0) { pan.current = { x: e.clientX, y: e.clientY, button: e.button, moved: 0 }; e.currentTarget.setPointerCapture(e.pointerId); return; }
    const { screen, world: raw } = at(e);
    if (!solver) return;
    if (editor) return reset();
    setTyped(null);
    if (tool === "dimension") return dimensionClick(raw);
    if (tool === "measure") return measureClick(raw);
    if (choosing) {
      setMessage("");
      return setDrag({ kind: "box", from: raw, to: raw, screen, moved: false, preview: null, add: true });
    }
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
    if (tool === "extend" || (tool === "trim" && e.shiftKey)) {
      const hit = nearEntity(raw);
      if (hit) apply(extend(sketch, hit, raw));
      return;
    }
    if (tool === "trim") {
      const hit = nearEntity(raw);
      const cut = hit ? trim(sketch, hit, raw) : null;
      if (cut && !cut.ok) setMessage(cut.error);
      else setMessage("");
      sweeping.current = { sketch: cut?.ok ? cut.sketch : history.now, path: [raw], trimmed: cut?.ok ? 1 : 0, dropped: cut?.ok ? cut.dropped ?? 0 : 0 };
      setSweep(sweeping.current);
      e.currentTarget.setPointerCapture(e.pointerId);
      return;
    }
    const p = snap(raw, e.shiftKey).at;
    if (tool === "arc" && clicks.length === 1) setTurn({ last: Math.atan2(p[1] - clicks[0][1], p[0] - clicks[0][0]), total: 0 });
    setMessage("");
    if (clicks.length + 1 < needed) return setClicks([...clicks, p]);
    finish(p);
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
    const s = sweeping.current;
    if (s) {
      const to = at(e).world;
      const cut = fence(s.sketch, s.path[s.path.length - 1]!, to);
      sweeping.current = { sketch: cut.sketch, path: [...s.path, to], trimmed: s.trimmed + cut.trimmed, dropped: s.dropped + cut.dropped };
      return setSweep(sweeping.current);
    }
    if (pan.current) {
      const { x, y, button, moved } = pan.current;
      const dx = e.clientX - x, dy = e.clientY - y;
      pan.current = { x: e.clientX, y: e.clientY, button, moved: moved + Math.abs(dx) + Math.abs(dy) };
      return setView((v) => ({ ...v, x: v.x + dx, y: v.y + dy }));
    }
    const { screen, world } = at(e);
    setMouse(world);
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

  /** The whole drag is one change, so one Undo brings it all back. */
  const endSweep = () => {
    const done = sweeping.current;
    if (!done) return;
    sweeping.current = null;
    setSweep(null);
    if (done.trimmed) commit(done.sketch, done.dropped ? `${done.dropped} constraint(s) or dimension(s) no longer fit and were removed.` : "");
  };

  const up = (e: React.PointerEvent<SVGSVGElement>) => {
    if (sweeping.current) return endSweep();
    if (pan.current) {
      const { button, moved } = pan.current;
      pan.current = null;
      if (button === 2 && moved < SLIP) {
        if (tool === "dimension") openMenu(e.clientX, e.clientY);
        else if (choosing && hasShapes) confirmSelection();
        else cancel();
      }
      return;
    }
    if (!drag || !solver) return;
    setDrag(null);
    if (drag.kind === "box") {
      if (!drag.moved) {
        const hit = choosing ? nearEntity(drag.from) : null;
        if (hit) toggle(hit);
        else if (!drag.add) setSelection([]);
        return;
      }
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
  const lineTo = (a: Pt, b: Pt) => pathOf({ a, b });
  const polygon = (corners: Pt[]) => corners.map((c, i) => `${i ? "L" : "M"}${toScreen(c).join(" ")}`).join("") + "Z";
  const circlePath = (c: Pt, r: number) => pathOf({ a: c, b: c, arc: { c, r, a0: 0, sweep: 2 * Math.PI } });
  const preview = (): string => {
    if (!cursor || !clicks.length || MODIFY.includes(tool)) return "";
    const [a, b] = clicks, last = clicks[clicks.length - 1];
    if (tool === "rectangle") {
      if (variant === "three") return b ? polygon(corners3(a, b, cursor)) : lineTo(a, cursor);
      const from: Pt = variant === "center" ? [2 * a[0] - cursor[0], 2 * a[1] - cursor[1]] : a;
      return polygon([from, [cursor[0], from[1]], cursor, [from[0], cursor[1]]]);
    }
    if (tool === "circle") {
      if (variant === "two") return circlePath([(a[0] + cursor[0]) / 2, (a[1] + cursor[1]) / 2], Math.hypot(cursor[0] - a[0], cursor[1] - a[1]) / 2);
      if (variant === "three") {
        const c = b ? circumcentre(a, b, cursor) : null;
        return c ? circlePath(c, Math.hypot(a[0] - c[0], a[1] - c[1])) : lineTo(a, cursor);
      }
      return circlePath(a, Math.hypot(cursor[0] - a[0], cursor[1] - a[1]));
    }
    if (tool === "arc" && b) {
      const made = variant === "three" ? addArc3(emptySketch(), a, b, cursor) : addArc(emptySketch(), a, b, cursor, turn.total >= 0);
      return made.ok ? pathOf(edgeOf(made.sketch, made.sketch.entities[0])) : "";
    }
    return lineTo(last, cursor);
  };

  /** Where the chosen shapes would end up with the mouse here (Move, Copy, Rotate, Mirror). */
  const ghost = (): { sketch: Sketch; ids: string[]; text: string } | null => {
    const base = clicks[0];
    if (!cursor || !base || !armed || !MODIFY.includes(tool)) return null;
    const made =
      tool === "rotate" ? rotate(history.now, selection, base, turnTo(base, cursor))
        : tool === "mirror" ? mirror(history.now, selection, base, cursor)
        : (tool === "copy" ? copy : move)(history.now, selection, base, cursor);
    if (!made.ok) return null;
    const old = new Set(history.now.entities.map((e) => e.id));
    const ids = made.sketch.entities.filter((e) => (tool === "copy" || tool === "mirror" ? !old.has(e.id) : selection.includes(e.id))).map((e) => e.id);
    const length = Math.round(Math.hypot(cursor[0] - base[0], cursor[1] - base[1]) * 1000) / 1000;
    return { sketch: made.sketch, ids, text: tool === "rotate" ? `${turnTo(base, cursor)}°` : tool === "mirror" ? "" : `${length} mm` };
  };

  /** Where a constraint's mark is drawn. */
  const markAt = (c: SketchConstraint): Pt => {
    const mid = (edge: Edge): Pt => {
      if (!edge.arc) return [(edge.a[0] + edge.b[0]) / 2, (edge.a[1] + edge.b[1]) / 2];
      const t = edge.arc.a0 + edge.arc.sweep / 2;
      return [edge.arc.c[0] + edge.arc.r * Math.cos(t), edge.arc.c[1] + edge.arc.r * Math.sin(t)];
    };
    const of = (id: string) => mid(edgeOf(sketch, sketch.entities.find((e) => e.id === id)!));
    if (c.type === "coincident" || c.type === "symmetric") return position(sketch, c.a);
    if (c.type === "midpoint" || c.type === "pointon" || c.type === "fix") return position(sketch, c.p);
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
  const under = mouse && !drag && (tool === "dimension" || tool === "measure" || choosing) ? ((choosing ? null : nearPoint(mouse)) ?? nearEntity(mouse)) : null;
  const marked = [...selection, ...picks, ...measured.flatMap((m) => m.entity ?? [])];
  const moving = ghost();
  // the dimension that a click here would place
  const pending = tool === "dimension" && !editor && picks.length && mouse ? dimensionFor(sketch, picks, mouse, kind) : null;
  const box2 = drag?.kind === "box" && drag.moved ? { a: toScreen(drag.from), b: toScreen(drag.to) } : null;
  const cursorAt = cursor ? toScreen(cursor) : null;
  const hint = choosing ? "Select the shapes (click or drag a box), then press Enter or right-click."
    : armed && MODIFY.includes(tool) ? (clicks.length ? (tool === "rotate" ? "Click the new direction, or type the angle and press Enter." : tool === "mirror" ? "Click the second point of the axis." : "Click the new place, or type a distance and press Enter.") : tool === "rotate" ? "Click the centre of rotation." : tool === "mirror" ? "Click the first point of the axis." : "Click the base point to move from.")
    : TOOLS.find((t) => t[0] === tool)![3];
  const reading = tool === "measure" ? measureText(sketch, measured) : "";
  const btn = "flex items-center gap-1.5 rounded-md border border-border px-2 py-1 text-xs hover:bg-muted disabled:opacity-40 disabled:hover:bg-transparent";
  const on = "border-primary bg-primary text-primary-foreground hover:bg-primary";

  // wide screens: tools on the left, canvas in the middle, status on the right (the design); narrow ones stack them
  const tile = "flex flex-col items-center justify-center gap-1 rounded-md border border-border px-1 py-2 text-[11px] hover:bg-muted disabled:opacity-40 disabled:hover:bg-transparent";
  const heading = "text-xs font-semibold";

  return (
    <div ref={root} className="relative grid min-w-0 gap-3 lg:grid-cols-[13rem_minmax(0,1fr)_15rem]">
      <div className="space-y-2">
        <h3 className={heading}>Sketch Tools</h3>
        <div className="grid grid-cols-4 gap-1 sm:grid-cols-7 lg:grid-cols-3" role="toolbar" aria-label="Sketch tools">
          {TOOLS.map(([k, label, ic]) => (
            <button key={k} type="button" className={`${tile} ${tool === k ? on : ""}`} aria-pressed={tool === k} onClick={() => pick(k)}
              {...(k === "dimension" ? { title: "Right-click for the kind of dimension", onContextMenu: (e: React.MouseEvent) => { e.preventDefault(); openMenu(e.clientX, e.clientY); } } : {})}
            >{ic}{k === "dimension" && kind !== "smart" ? KINDS.find((x) => x[0] === kind)![1] : label}</button>
          ))}
        </div>
        <h3 className={heading}>Constraints</h3>
        <div className="flex flex-wrap gap-1 lg:grid lg:grid-cols-2" role="toolbar" aria-label="Constraints">
          {CONSTRAINTS.map(([k, label]) => (
            <button key={k} type="button" className={btn} disabled={!canConstrain(sketch, k, selection)} onClick={() => apply(addConstraint(sketch, k, selection))}>{label}</button>
          ))}
          <button type="button" className={btn} disabled={!originPoint} onClick={makeOrigin} title="Select one point: the whole drawing moves so that it sits on the origin">Set as origin</button>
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
        <button type="button" className={`${btn} ${ortho ? on : ""}`} aria-pressed={ortho} onClick={() => setOrtho((v) => !v)} title="Hold the cursor level or upright (F8, or Shift)">Ortho</button>
        <button type="button" className={btn} disabled={!sketch.entities.length} onClick={() => commit(emptySketch())}>Clear</button>
        <label className={`${btn} cursor-pointer`} title="Add the shapes of a DXF file (AutoCAD, SolidWorks). Ctrl+C / Ctrl+V copies between parts.">
          Insert DXF
          <input type="file" accept=".dxf" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void f.text().then(insert); }} />
        </label>
        <a className={btn} href="/cad/rassa-copy.lsp" download title="AutoCAD command: load it with APPLOAD, type RCOPY, then press Ctrl+V here">Copy from AutoCAD</a>
        <label className={`${btn} cursor-pointer`} title="Dashed guide geometry, not part of the outline (X)">
          {/* it gives the focus back so that Enter and the letter keys keep working on the drawing */}
          <input type="checkbox" checked={dashed} onChange={(e) => { e.target.blur(); toggleConstruction(); }} />
          Construction{chosen.length ? ` (${chosen.length} selected)` : ""}
        </label>
        {(tool === "fillet" || tool === "chamfer") && (
          <label className="flex items-center gap-1 text-xs">{tool === "fillet" ? "Radius (mm)" : "Distance (mm)"}<Input className="h-7 w-24" type="number" min={0} step="any" value={radius} onChange={(e) => setRadius(e.target.value)} /></label>
        )}
        {variant && VARIANTS[tool as keyof Variants].map(([k, label]) => (
          <button key={k} type="button" className={`${btn} ${variant === k ? on : ""}`} aria-pressed={variant === k} onClick={() => { reset(); setVariants((v) => ({ ...v, [tool]: k })); }}>{label}</button>
        ))}
        {tool === "dimension" && KINDS.map(([k, label]) => <button key={k} type="button" className={`${btn} ${kind === k ? on : ""}`} aria-pressed={kind === k} onClick={() => chooseKind(k)}>{label}</button>)}
        {choosing && <button type="button" className={`${btn} ${on}`} disabled={!hasShapes} onClick={confirmSelection}><Check className={icon} />Done selecting (Enter)</button>}
      </div>

      <div ref={box} className={`relative min-h-[22rem] touch-none select-none overflow-hidden rounded-lg border border-[#2f6fd0] bg-[#0b1a33] ${fullScreen ? "h-[calc(100dvh-17rem)]" : "h-[min(54vh,40rem)]"}`}>
        <svg
          width="100%" height="100%" role="application" aria-label="Sketch canvas" className="cursor-crosshair"
          onPointerDown={down} onPointerMove={(e) => { pointer.current = at(e).world; moveTo(e); }} onPointerUp={up} onPointerCancel={() => { pan.current = null; setDrag(null); endSweep(); }} onPointerLeave={() => { pointer.current = null; setSnapped(null); }} onContextMenu={(e) => e.preventDefault()}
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
            <path key={e.id} d={pathOf(edgeOf(sketch, e))} fill="none" stroke={marked.includes(e.id) ? "#ff9f1c" : under === e.id ? "#fde047" : "#4ea1ff"} strokeWidth={under === e.id ? "4" : e.construction ? "1.5" : "2.5"} strokeDasharray={e.construction ? "9 5" : undefined} data-construction={e.construction || undefined} />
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
          {sweep && <polyline points={sweep.path.map((p) => toScreen(p).join(",")).join(" ")} fill="none" stroke="#ef4444" strokeWidth="1.5" strokeDasharray="5 4" pointerEvents="none" />}
          <DimensionLayer sketch={sketch} toScreen={toScreen} selected={selection} bad={bad} onPress={pressDimension} onEdit={(d) => { if (tool === "select") openEditor(d); }} />
          <path d={preview()} fill="none" stroke="#ff9f1c" strokeDasharray="5 4" />
          {moving && moving.ids.map((id) => <path key={id} data-ghost d={pathOf(edgeOf(moving.sketch, moving.sketch.entities.find((e) => e.id === id)!))} fill="none" stroke="#ff9f1c" strokeWidth="2" className="pointer-events-none" />)}
          {moving && cursorAt && clicks[0] && (
            <g className="pointer-events-none">
              <path d={lineTo(clicks[0], cursor!)} stroke="#ff9f1c" strokeDasharray="3 4" />
              <text x={cursorAt[0] + 12} y={cursorAt[1] - 10} fontSize="12" fill="#ffd08a">{moving.text}</text>
            </g>
          )}
          {pending?.ok && (
            <g className="pointer-events-none" opacity="0.7">
              <DimensionLayer sketch={{ ...sketch, dimensions: [pending.dimension] }} toScreen={toScreen} selected={[pending.dimension.id]} bad={bad} onPress={() => {}} onEdit={() => {}} />
            </g>
          )}
          {under && allPoints.includes(under) && <circle cx={toScreen(position(sketch, under))[0]} cy={toScreen(position(sketch, under))[1]} r="7" fill="none" stroke="#fde047" strokeWidth="2" />}
          {measured.map((m, i) => (m.entity ? null : <circle key={i} cx={toScreen(m.at)[0]} cy={toScreen(m.at)[1]} r="4" fill="#ff9f1c" />))}
          {measured.length > 1 && measured.every((m) => !m.entity) && <path d={measured.map((m, i) => `${i ? "L" : "M"}${toScreen(m.at).join(" ")}`).join("")} fill="none" stroke="#ff9f1c" strokeDasharray="4 3" />}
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
              {tool !== "select" && tool !== "trim" && tool !== "dimension" && !choosing && (
                <>
                  {snapped!.guides.map((g, i) => <path key={i} d={`M${toScreen(g)[0]} ${toScreen(g)[1]}L${cursorAt[0]} ${cursorAt[1]}`} stroke="#ff9f1c" strokeDasharray="2 4" opacity="0.8" />)}
                  <path d={marker(snapped!.kind, cursorAt)} fill="none" stroke="#ff9f1c" strokeWidth="1.5" data-snap={snapped!.kind} />
                </>
              )}
            </g>
          )}
        </svg>
        <div className="pointer-events-none absolute bottom-1 right-2 text-[11px] tabular-nums text-[#9cc8ff]">
          {cursor && !choosing ? `X ${Math.round(cursor[0] * 1000) / 1000}   Y ${Math.round(cursor[1] * 1000) / 1000} mm` : ""}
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
        {reading && <div className="absolute left-2 top-2 rounded-md border border-[#ff9f1c] bg-[#0b1a33] px-2 py-1 text-sm font-semibold text-[#ffd08a]" role="status" data-reading>{reading}</div>}
        {!solver && (
          <div className="absolute left-2 top-2 rounded bg-black/60 px-2 py-1 text-xs text-white" role="status">
            {failed ? "The constraint solver could not be loaded. Close the window and open it again." : "Loading the constraint solver…"}
          </div>
        )}
      </div>
      {/* one fixed-height line: the window is centred, so a line that appears would move the canvas under the cursor */}
      <p className={`min-h-8 text-xs ${message ? "font-medium text-amber-700 dark:text-amber-300" : "text-muted-foreground"}`} role={message ? "alert" : undefined}>
        {message || (selection.length && tool === "select" ? `${selection.length} selected. Drag to move, Delete to remove, Esc to clear.` : `${hint} Scroll to zoom; middle or right drag to pan.`)}
      </p>
      </div>
      <SketchPanel sketch={sketch} solved={solved} />
      {menu && (() => {
        const target = history.now.dimensions.find((d) => d.id === menu.id);
        const item = "block w-full rounded px-2 py-1 text-left text-xs hover:bg-muted disabled:opacity-40 disabled:hover:bg-transparent";
        return (
          <div role="menu" aria-label="Dimension kind" className="absolute z-20 w-44 rounded-md border border-border bg-card p-1 text-foreground shadow-lg" style={{ left: menu.x, top: menu.y }} onContextMenu={(e) => e.preventDefault()}>
            {KINDS.map(([k, label]) => (
              <button key={k} type="button" role="menuitem" className={`${item} ${!target && kind === k ? "font-semibold text-primary" : ""}`} disabled={!!target && !changeKind(history.now, target, k).ok} onClick={() => chooseKind(k)}>
                {label} dimension
              </button>
            ))}
            {target && <button type="button" role="menuitem" className={`${item} border-t border-border`} onClick={() => { setMenu(null); commit(remove(history.now, [target.id])); }}>Delete</button>}
          </div>
        );
      })()}
    </div>
  );
}
