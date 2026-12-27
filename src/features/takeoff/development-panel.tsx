"use client";
// Right side of Add Part: the flat pattern(s) with zoom and pan, and the view-only 3D.
import * as React from "react";
import { Circle, Maximize, Minus, MousePointer2, Redo2, Spline, Square, Trash2, Undo2, ZoomIn, ZoomOut } from "lucide-react";
import { cn } from "@/lib/utils";
import { DevelopmentPreview } from "./development-preview";
import { ShapeView3D } from "./shape-view-3d";
import type { Face } from "./shape-3d";

export interface Pattern { name: string; note: string; outer: [number, number][]; holes: [number, number][][] }

/** Columns and width that keep every pattern inside the 288 px (h-72) drawing box. */
function gridStyle(n: number): React.CSSProperties {
  const cols = n <= 1 ? 1 : Math.max(2, Math.ceil(Math.sqrt(n)));
  const rows = Math.ceil(n / cols);
  // a figure is 4:3 with a caption of about 30 px under it
  return { gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`, maxWidth: n <= 1 ? "18rem" : cols * ((288 / rows - 30) * (4 / 3)) };
}

export function DevelopmentPanel({ patterns, empty, mesh, lines, onDraw, onClear, onUndo, onRedo }: {
  patterns: Pattern[];
  /** what to say when there is nothing to show */
  empty: string;
  mesh: Face[];
  /** cut lines drawn on the 3D shape */
  lines?: Face[];
  onDraw?: () => void;
  onClear: () => void;
  onUndo?: () => void;
  onRedo?: () => void;
}) {
  const [tab, setTab] = React.useState<"2d" | "3d">("2d");
  const [side, setSide] = React.useState(true);
  const [view, setView] = React.useState({ z: 1, x: 0, y: 0 });
  const from = React.useRef<{ x: number; y: number } | null>(null);
  const zoom = (by: number) => setView((v) => ({ ...v, z: Math.max(0.25, Math.min(8, v.z * by)) }));

  const tool = (label: string, icon: React.ReactNode, onClick: (() => void) | undefined, active = false) => (
    <button type="button" title={label} aria-label={label} disabled={!onClick} onClick={onClick} className={cn("rounded-md p-1 hover:bg-muted disabled:opacity-30 [&_svg]:h-4 [&_svg]:w-4", active && "bg-primary/10 text-primary")}>{icon}</button>
  );
  const view3d = (cls: string) => mesh.length
    ? <ShapeView3D faces={mesh} lines={lines} spin label="3D preview, drag to turn" className={cls} />
    : <p className="px-3 text-center text-xs text-muted-foreground">Type the sizes to see the shape.</p>;

  return (
    <section className="overflow-hidden rounded-lg border border-border">
      <div className="flex gap-6 border-b border-border px-3" role="tablist">
        {(["2d", "3d"] as const).map((t) => (
          <button key={t} type="button" role="tab" aria-selected={tab === t} onClick={() => setTab(t)} className={cn("-mb-px border-b-2 py-2 text-sm font-semibold", tab === t ? "border-primary text-primary" : "border-transparent text-muted-foreground")}>
            {t === "2d" ? "2D Development" : "3D Preview"}
          </button>
        ))}
      </div>
      {tab === "3d" ? (
        <div className="flex h-80 items-center justify-center bg-secondary/40">{view3d("h-full w-full p-4")}</div>
      ) : (
        <div className={cn("grid", side && "sm:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]")}>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-0.5 border-b border-border p-1">
              {tool("Pan (drag the drawing)", <MousePointer2 />, () => {}, true)}
              {tool("Draw a line in Manual Drawing", <Minus className="-rotate-45" />, onDraw)}
              {tool("Draw a rectangle in Manual Drawing", <Square />, onDraw)}
              {tool("Draw a circle in Manual Drawing", <Circle />, onDraw)}
              {tool("Draw an arc in Manual Drawing", <Spline />, onDraw)}
              {tool("Zoom in", <ZoomIn />, () => zoom(1.25))}
              {tool("Zoom out", <ZoomOut />, () => zoom(0.8))}
              {tool("Fit", <Maximize />, () => setView({ z: 1, x: 0, y: 0 }))}
              {tool("Clear sizes", <Trash2 />, onClear)}
              <span className="mx-1 h-5 w-px bg-border" />
              {tool("Undo", <Undo2 />, onUndo)}
              {tool("Redo", <Redo2 />, onRedo)}
              <span className="ml-auto px-1 text-xs text-muted-foreground">mm</span>
              <label className="flex items-center gap-1 pr-1 text-xs font-medium">3D<input type="checkbox" checked={side} onChange={(e) => setSide(e.target.checked)} className="accent-[var(--primary)]" /></label>
            </div>
            <div
              className="relative h-72 cursor-grab touch-none overflow-hidden bg-[linear-gradient(var(--border)_1px,transparent_1px),linear-gradient(90deg,var(--border)_1px,transparent_1px)] bg-[size:20px_20px]"
              onPointerDown={(e) => { from.current = { x: e.clientX - view.x, y: e.clientY - view.y }; e.currentTarget.setPointerCapture(e.pointerId); }}
              onPointerUp={() => { from.current = null; }}
              onPointerMove={(e) => { const a = from.current; if (a) { const x = e.clientX - a.x, y = e.clientY - a.y; setView((v) => ({ ...v, x, y })); } }}
            >
              {patterns.length ? (
                <div className="flex h-full items-center justify-center" style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.z})` }}>
                  <div className="grid w-full" style={gridStyle(patterns.length)}>
                    {patterns.map((p) => (
                      <figure key={p.name}>
                        <DevelopmentPreview geo={p} />
                        <figcaption className="text-center text-[10px] text-muted-foreground">{p.note}</figcaption>
                      </figure>
                    ))}
                  </div>
                </div>
              ) : <p className="flex h-full items-center justify-center px-4 text-center text-xs text-muted-foreground">{empty}</p>}
            </div>
          </div>
          {side && <div className="flex min-h-48 items-center justify-center border-l border-border bg-secondary/40">{view3d("h-64 w-full p-2")}</div>}
        </div>
      )}
    </section>
  );
}
