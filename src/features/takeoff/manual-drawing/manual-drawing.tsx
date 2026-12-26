"use client";
// The Manual Drawing tab: sketch canvas, drawing tools and constraints. All geometry work is in lib/sketch.
import * as React from "react";
import { FlipHorizontal2, Circle as CircleIcon, Magnet, Maximize, Minus, MousePointer2, Move, Redo2, RotateCw, Scissors, Spline, Square, Trash2, Undo2, Waypoints, ZoomIn, ZoomOut } from "lucide-react";
import { Input } from "@/components/ui/input";
import { loopBBox } from "@/features/nesting/segmentation/geometry";
import type { Edge, Pt } from "@/features/nesting/segmentation/types";
import { addArc, addCircle, addConstraint, addLine, addRectangle, chamfer, constraintFor, edgeOf, fillet, mirror, move, position, remove, rotate, trim, type ConstraintKind, type Edit } from "@/lib/sketch/edit";
import { ORIGIN, emptySketch, type Sketch, type SketchConstraint } from "@/lib/sketch/model";
import { solveSketch } from "@/lib/sketch/solve";
import { useSolver } from "./use-solver";

type Tool = "select" | "line" | "polyline" | "rectangle" | "circle" | "arc" | "fillet" | "chamfer" | "trim" | "move" | "rotate" | "mirror";

const icon = "h-4 w-4";
const TOOLS: [Tool, string, React.ReactNode, string][] = [
  ["select", "Select", <MousePointer2 key="s" className={icon} />, "Click shapes, points or constraint marks to select them. Click empty space to clear."],
  ["line", "Line", <Minus key="l" className={icon} />, "Click the start point, then the end point."],
  ["polyline", "Polyline", <Waypoints key="p" className={icon} />, "Click point after point. Click the first point to close, or press Esc to stop."],
  ["rectangle", "Rectangle", <Square key="r" className={icon} />, "Click two opposite corners."],
  ["circle", "Circle", <CircleIcon key="c" className={icon} />, "Click the centre, then a point on the circle."],
  ["arc", "Arc", <Spline key="a" className={icon} />, "Click the centre, the start, then move round to the end and click."],
  ["fillet", "Fillet", <span key="f" aria-hidden="true" className="text-base leading-none">◜</span>, "Set the radius, then click a corner where two lines meet."],
  ["chamfer", "Chamfer", <span key="h" aria-hidden="true" className="text-base leading-none">◸</span>, "Set the distance, then click a corner where two lines meet."],
  ["trim", "Trim", <Scissors key="t" className={icon} />, "Click the piece to remove. It is cut back to the nearest crossing."],
  ["move", "Move", <Move key="m" className={icon} />, "Select shapes first, then click a base point and a target point."],
  ["rotate", "Rotate", <RotateCw key="o" className={icon} />, "Select shapes first, set the angle, then click the centre of rotation."],
  ["mirror", "Mirror", <FlipHorizontal2 key="i" className={icon} />, "Select shapes first, then click two points of the mirror axis."],
];
const CONSTRAINTS: [ConstraintKind, string][] = [
  ["horizontal", "Horizontal"], ["vertical", "Vertical"], ["coincident", "Coincident"], ["parallel", "Parallel"], ["perpendicular", "Perpendicular"], ["equal", "Equal"],
];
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

export function ManualDrawing({ active }: { active: boolean }) {
  const { solver, failed } = useSolver();
  const [history, setHistory] = React.useState<History>({ past: [], now: emptySketch(), future: [] });
  const [tool, setTool] = React.useState<Tool>("rectangle");
  const [clicks, setClicks] = React.useState<Pt[]>([]);
  const [cursor, setCursor] = React.useState<Pt | null>(null);
  const [selection, setSelection] = React.useState<string[]>([]);
  const [message, setMessage] = React.useState("");
  const [snapGrid, setSnapGrid] = React.useState(true);
  const [radius, setRadius] = React.useState("50");
  const [angle, setAngle] = React.useState("90");
  const [view, setView] = React.useState<View>({ scale: 0.4, x: 60, y: 300 });
  const [size, setSize] = React.useState({ w: 600, h: 360 });
  const box = React.useRef<HTMLDivElement>(null);
  const pan = React.useRef<{ x: number; y: number } | null>(null);
  // how far the cursor has gone round since the arc's start: its sign is the arc's direction
  const [turn, setTurn] = React.useState({ last: 0, total: 0 });
  const sketch = history.now;

  const reset = () => { setClicks([]); setMessage(""); };
  const pick = (t: Tool) => { setTool(t); reset(); };

  /** Solves, records one undo step and says what is wrong, if anything. */
  const commit = (next: Sketch, note = "") => {
    let out = next;
    let text = note;
    if (solver) {
      const solved = solveSketch(solver, next);
      out = solved.sketch;
      if (solved.report.conflicting.length) text = "These constraints contradict each other. Undo, or delete one of them.";
      else if (solved.report.redundant.length) text = "A constraint repeats what is already fixed. Undo, or delete it.";
      else if (!solved.report.solved) text = "The solver could not satisfy the constraints. Undo the last change.";
    }
    setHistory((h) => ({ past: [...h.past.slice(-99), h.now], now: out, future: [] }));
    setMessage(text);
    setSelection([]);
  };
  const apply = (edit: Edit) => {
    if (!edit.ok) { setMessage(edit.error); return false; }
    commit(edit.sketch, edit.dropped ? `${edit.dropped} constraint(s) no longer fit and were removed.` : "");
    return true;
  };
  const undo = () => { reset(); setSelection([]); setHistory((h) => (h.past.length ? { past: h.past.slice(0, -1), now: h.past[h.past.length - 1], future: [h.now, ...h.future] } : h)); };
  const redo = () => { reset(); setSelection([]); setHistory((h) => (h.future.length ? { past: [...h.past, h.now], now: h.future[0], future: h.future.slice(1) } : h)); };
  const erase = () => { if (selection.length) commit(remove(sketch, selection)); };

  // ---------------------------------------------------------------- view
  const toScreen = (p: Pt): Pt => [view.x + p[0] * view.scale, view.y - p[1] * view.scale];
  const toWorld = (x: number, y: number): Pt => [(x - view.x) / view.scale, (view.y - y) / view.scale];
  const zoomAt = (factor: number, x: number, y: number) =>
    setView((v) => {
      const scale = Math.min(200, Math.max(0.002, v.scale * factor)), k = scale / v.scale;
      return { scale, x: x - (x - v.x) * k, y: y - (y - v.y) * k };
    });
  const fit = () => {
    const boxes = sketch.entities.map((e) => loopBBox([edgeOf(sketch, e)]));
    const [x0, y0, x1, y1] = boxes.length
      ? [Math.min(...boxes.map((b) => b[0])), Math.min(...boxes.map((b) => b[1])), Math.max(...boxes.map((b) => b[2])), Math.max(...boxes.map((b) => b[3]))]
      : [0, 0, 1000, 500];
    const scale = Math.min((size.w - 60) / Math.max(x1 - x0, 1), (size.h - 60) / Math.max(y1 - y0, 1));
    setView({ scale, x: size.w / 2 - ((x0 + x1) / 2) * scale, y: size.h / 2 + ((y0 + y1) / 2) * scale });
  };

  React.useEffect(() => {
    const el = box.current;
    if (!el) return;
    const watch = new ResizeObserver(() => el.clientWidth && setSize({ w: el.clientWidth, h: el.clientHeight }));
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
      if (e.key === "Escape") { reset(); setSelection([]); }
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
  const allPoints = [ORIGIN, ...sketch.points.map((p) => p.id)];
  const nearPoint = (p: Pt) => {
    let best: string | null = null, d = 9 / view.scale;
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
  const snap = (p: Pt): Pt => {
    const hit = nearPoint(p);
    if (hit) return position(sketch, hit);
    return snapGrid ? [Math.round(p[0] / step) * step, Math.round(p[1] / step) * step] : [Math.round(p[0] * 1000) / 1000, Math.round(p[1] * 1000) / 1000];
  };
  const local = (e: React.PointerEvent): Pt => {
    const r = e.currentTarget.getBoundingClientRect();
    return toWorld(e.clientX - r.left, e.clientY - r.top);
  };
  const toggle = (id: string | null) => setSelection((s) => (id === null ? [] : s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));

  const down = (e: React.PointerEvent<SVGSVGElement>) => {
    if (e.button !== 0) { pan.current = { x: e.clientX, y: e.clientY }; e.currentTarget.setPointerCapture(e.pointerId); return; }
    const raw = local(e);
    if (!solver) return;
    if (tool === "select") return toggle(nearPoint(raw) ?? nearEntity(raw));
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
    const p = snap(raw);
    if (tool === "move" || tool === "rotate" || tool === "mirror") {
      if (!selection.some((id) => sketch.entities.some((x) => x.id === id))) return setMessage("Choose Select and pick the shapes first.");
      if (tool === "rotate") return void apply(rotate(sketch, selection, p, Number(angle) || 0));
    }
    if (tool === "arc" && clicks.length === 1) setTurn({ last: Math.atan2(p[1] - clicks[0][1], p[0] - clicks[0][0]), total: 0 });
    const next = [...clicks, p];
    setMessage("");
    if (next.length < (tool === "arc" ? 3 : 2)) return setClicks(next);
    const [a, b, c] = next;
    if (tool === "polyline") {
      // clicks holds [first point, last point] while a chain is open
      const first = clicks[0], closes = clicks.length > 1 && Math.hypot(p[0] - first[0], p[1] - first[1]) < 1e-6;
      if (apply(addLine(sketch, clicks[clicks.length - 1], p))) setClicks(closes ? [] : [first, p]);
      return;
    }
    if (tool === "line") apply(addLine(sketch, a, b));
    else if (tool === "rectangle") apply(addRectangle(sketch, a, b));
    else if (tool === "circle") apply(addCircle(sketch, a, b));
    else if (tool === "arc") apply(addArc(sketch, a, b, c, turn.total >= 0));
    else if (tool === "move") apply(move(sketch, selection, a, b));
    else if (tool === "mirror") apply(mirror(sketch, selection, a, b));
    setClicks([]);
  };

  const moveTo = (e: React.PointerEvent<SVGSVGElement>) => {
    if (pan.current) {
      const dx = e.clientX - pan.current.x, dy = e.clientY - pan.current.y;
      pan.current = { x: e.clientX, y: e.clientY };
      return setView((v) => ({ ...v, x: v.x + dx, y: v.y + dy }));
    }
    const p = snap(local(e));
    if (tool === "arc" && clicks.length === 2) {
      const a = Math.atan2(p[1] - clicks[0][1], p[0] - clicks[0][0]);
      setTurn((t) => ({ last: a, total: t.total + a - t.last - 2 * Math.PI * Math.round((a - t.last) / (2 * Math.PI)) }));
    }
    setCursor(p);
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
  const hint = TOOLS.find((t) => t[0] === tool)![3];
  const btn = "flex items-center gap-1.5 rounded-md border border-border px-2 py-1 text-xs hover:bg-muted disabled:opacity-40 disabled:hover:bg-transparent";
  const on = "border-primary bg-primary text-primary-foreground hover:bg-primary";

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-1" role="toolbar" aria-label="Sketch tools">
        {TOOLS.map(([k, label, ic]) => (
          <button key={k} type="button" className={`${btn} ${tool === k ? on : ""}`} aria-pressed={tool === k} onClick={() => pick(k)}>{ic}{label}</button>
        ))}
      </div>
      <div className="flex flex-wrap gap-1" role="toolbar" aria-label="Constraints">
        {CONSTRAINTS.map(([k, label]) => (
          <button key={k} type="button" className={btn} disabled={!constraintFor(sketch, k, selection)} onClick={() => apply(addConstraint(sketch, k, selection))}>{label}</button>
        ))}
        <button type="button" className={btn} disabled={!selection.length} onClick={erase}><Trash2 className={icon} />Delete</button>
      </div>
      <div className="flex flex-wrap items-center gap-1">
        <button type="button" className={btn} disabled={!history.past.length} onClick={undo} aria-label="Undo" title="Undo (Ctrl+Z)"><Undo2 className={icon} /></button>
        <button type="button" className={btn} disabled={!history.future.length} onClick={redo} aria-label="Redo" title="Redo (Ctrl+Y)"><Redo2 className={icon} /></button>
        <button type="button" className={btn} onClick={() => zoomAt(1.25, size.w / 2, size.h / 2)} aria-label="Zoom in"><ZoomIn className={icon} /></button>
        <button type="button" className={btn} onClick={() => zoomAt(0.8, size.w / 2, size.h / 2)} aria-label="Zoom out"><ZoomOut className={icon} /></button>
        <button type="button" className={btn} onClick={fit} aria-label="Fit view" title="Fit view"><Maximize className={icon} /></button>
        <button type="button" className={`${btn} ${snapGrid ? on : ""}`} aria-pressed={snapGrid} onClick={() => setSnapGrid((v) => !v)}><Magnet className={icon} />Grid {step} mm</button>
        <button type="button" className={btn} disabled={!sketch.entities.length} onClick={() => commit(emptySketch())}>Clear</button>
        {(tool === "fillet" || tool === "chamfer") && (
          <label className="flex items-center gap-1 text-xs">{tool === "fillet" ? "Radius (mm)" : "Distance (mm)"}<Input className="h-7 w-24" type="number" min={0} step="any" value={radius} onChange={(e) => setRadius(e.target.value)} /></label>
        )}
        {tool === "rotate" && (
          <label className="flex items-center gap-1 text-xs">Angle (°)<Input className="h-7 w-24" type="number" step="any" value={angle} onChange={(e) => setAngle(e.target.value)} /></label>
        )}
      </div>

      <div ref={box} className="relative h-[22rem] touch-none select-none overflow-hidden rounded-lg border border-[#2f6fd0] bg-[#0b1a33]">
        <svg
          width="100%" height="100%" role="application" aria-label="Sketch canvas" className="cursor-crosshair"
          onPointerDown={down} onPointerMove={moveTo} onPointerUp={() => { pan.current = null; }} onPointerLeave={() => setCursor(null)} onContextMenu={(e) => e.preventDefault()}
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
            <path key={e.id} d={pathOf(edgeOf(sketch, e))} fill="none" stroke={selection.includes(e.id) ? "#ff9f1c" : "#4ea1ff"} strokeWidth="2.5" />
          ))}
          {allPoints.map((id) => {
            const [x, y] = toScreen(position(sketch, id));
            return <rect key={id} x={x - 3.5} y={y - 3.5} width="7" height="7" fill={selection.includes(id) ? "#ff9f1c" : id === ORIGIN ? "#fff" : "#0b1a33"} stroke={selection.includes(id) ? "#ff9f1c" : "#9cc8ff"} />;
          })}
          {sketch.constraints.map((c) => {
            const [x, y] = toScreen(markAt(c));
            const key = `${Math.round(x)},${Math.round(y)}`, n = stacked.get(key) ?? 0;
            stacked.set(key, n + 1);
            return (
              <g key={c.id} transform={`translate(${x + 7 + n * 14} ${y - 17})`} className="cursor-pointer" onPointerDown={(e) => { if (tool === "select" && e.button === 0) { e.stopPropagation(); toggle(c.id); } }}>
                <rect width="12" height="12" rx="2" fill={selection.includes(c.id) ? "#ff9f1c" : "#14532d"} />
                <text x="6" y="9.5" textAnchor="middle" fontSize="9" fill="#dcfce7">{MARK[c.type]}</text>
              </g>
            );
          })}
          <path d={preview()} fill="none" stroke="#ff9f1c" strokeDasharray="5 4" />
          {cursor && tool !== "select" && tool !== "trim" && <circle cx={toScreen(cursor)[0]} cy={toScreen(cursor)[1]} r="3" fill="#ff9f1c" />}
        </svg>
        <div className="pointer-events-none absolute bottom-1 right-2 text-[11px] tabular-nums text-[#9cc8ff]">
          {cursor ? `X ${Math.round(cursor[0] * 1000) / 1000}   Y ${Math.round(cursor[1] * 1000) / 1000} mm` : ""}
        </div>
        {!solver && (
          <div className="absolute left-2 top-2 rounded bg-black/60 px-2 py-1 text-xs text-white" role="status">
            {failed ? "The constraint solver could not be loaded. Close the window and open it again." : "Loading the constraint solver…"}
          </div>
        )}
      </div>
      {/* one fixed-height line: the window is centred, so a line that appears would move the canvas under the cursor */}
      <p className={`min-h-8 text-xs ${message ? "font-medium text-amber-700 dark:text-amber-300" : "text-muted-foreground"}`} role={message ? "alert" : undefined}>
        {message || `${hint} Drag with the right or middle button to pan; scroll to zoom.`}
      </p>
    </div>
  );
}
