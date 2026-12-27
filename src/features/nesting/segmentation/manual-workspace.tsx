"use client";
// Manual segmentation: place sheets on a part and see the segments. Nothing is saved yet.
import * as React from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { circleLoop, polygonLoop } from "./geometry";
import { evaluateLayout, fillPart, sheetBox, type Sheet } from "./layout";
import { regionPath, svgViewBox } from "./preview-path";
import type { Region } from "./types";

const COLOURS = ["#38bdf8", "#4ade80", "#facc15", "#c084fc", "#fb923c", "#2dd4bf"];
const m2 = (mm2: number) => (mm2 / 1e6).toFixed(3);
const num = (v: string) => (Number(v) > 0 ? Number(v) : 0);

export function ManualWorkspace() {
  const [size, setSize] = React.useState({ length: "", width: "", hole: "" });
  const [stock, setStock] = React.useState({ length: "", width: "" });
  const [history, setHistory] = React.useState<{ past: Sheet[][]; now: Sheet[]; future: Sheet[][] }>({ past: [], now: [], future: [] });
  const [selected, setSelected] = React.useState("");
  const [snap, setSnap] = React.useState(10);
  const [zoom, setZoom] = React.useState(1);
  const [drag, setDrag] = React.useState<{ id: string; dx: number; dy: number; x: number; y: number } | null>(null);
  const svg = React.useRef<SVGSVGElement>(null);

  const l = num(size.length), w = num(size.width), hole = num(size.hole);
  const part = React.useMemo<Region | null>(() => (l && w ? { outer: polygonLoop([[0, 0], [l, 0], [l, w], [0, w]]), holes: hole && hole < Math.min(l, w) ? [circleLoop(l / 2, w / 2, hole / 2)] : [] } : null), [l, w, hole]);
  const sheets = history.now;
  const result = React.useMemo(() => (part ? evaluateLayout(part, sheets) : null), [part, sheets]);
  const chosen = sheets.find((s) => s.id === selected);

  const commit = (next: Sheet[]) => setHistory((h) => ({ past: [...h.past, h.now], now: next, future: [] }));
  const change = (patch: Partial<Sheet>) => commit(sheets.map((s) => (s.id === selected ? { ...s, ...patch } : s)));
  const newId = () => { let n = 1; while (sheets.some((s) => s.id === `S${n}`)) n++; return `S${n}`; };
  const ready = !!(part && num(stock.length) && num(stock.width));
  const add = (from?: Sheet) => {
    const id = newId();
    commit([...sheets, from ? { ...from, id, x: sheetBox(from).x1 } : { id, x: 0, y: 0, length: num(stock.length), width: num(stock.width) }]);
    setSelected(id);
  };
  const fill = () => {
    try { commit(fillPart(part!, { id: "S1", x: 0, y: 0, length: num(stock.length), width: num(stock.width) })); setSelected(""); }
    catch (e) { window.alert((e as Error).message); }
  };

  /** pointer position in part coordinates (y up) */
  const at = (e: React.PointerEvent) => {
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(svg.current!.getScreenCTM()!.inverse());
    return [p.x, -p.y];
  };
  const round = (v: number) => (snap > 0 ? Math.round(v / snap) * snap : Math.round(v));
  const view = part ? svgViewBox(part, 0.25) : null;
  const viewBox = view ? view.box.split(" ").map(Number).map((v, i, all) => (i < 2 ? v + (all[i + 2] * (1 - 1 / zoom)) / 2 : v / zoom)).join(" ") : "";
  const font = view ? view.size / 55 / zoom : 0;

  const input = (label: string, value: string | number, set: (v: string) => void) => (
    <label className="space-y-1 text-xs">{label}<Input type="number" value={value} onChange={(e) => set(e.target.value)} /></label>
  );

  return (
    <div className="grid gap-4 lg:grid-cols-[18rem_1fr]">
      <aside className="space-y-4">
        <h1 className="text-lg font-semibold">Segmenting Tool — Manual</h1>
        <div className="grid grid-cols-3 gap-2">
          {input("Part length", size.length, (v) => setSize({ ...size, length: v }))}
          {input("Part width", size.width, (v) => setSize({ ...size, width: v }))}
          {input("Hole Ø", size.hole, (v) => setSize({ ...size, hole: v }))}
        </div>
        <div className="grid grid-cols-2 gap-2">
          {input("Sheet length", stock.length, (v) => setStock({ ...stock, length: v }))}
          {input("Sheet width", stock.width, (v) => setStock({ ...stock, width: v }))}
        </div>
        <div className="flex flex-wrap gap-1">
          <Button size="sm" disabled={!ready} onClick={() => add()}>Add sheet</Button>
          <Button size="sm" variant="outline" disabled={!ready} onClick={fill}>Fill part</Button>
          <Button size="sm" variant="outline" disabled={!chosen} onClick={() => change({ turned: !chosen!.turned })}>Rotate 90°</Button>
          <Button size="sm" variant="outline" disabled={!chosen} onClick={() => add(chosen)}>Duplicate</Button>
          <Button size="sm" variant="outline" disabled={!chosen} onClick={() => { commit(sheets.filter((s) => s.id !== selected)); setSelected(""); }}>Delete</Button>
          <Button size="sm" variant="outline" disabled={!history.past.length} onClick={() => setHistory((h) => ({ past: h.past.slice(0, -1), now: h.past[h.past.length - 1], future: [h.now, ...h.future] }))}>Undo</Button>
          <Button size="sm" variant="outline" disabled={!history.future.length} onClick={() => setHistory((h) => ({ past: [...h.past, h.now], now: h.future[0], future: h.future.slice(1) }))}>Redo</Button>
          <Button size="sm" variant="outline" disabled={!sheets.length} onClick={() => { commit([]); setSelected(""); }}>Reset</Button>
        </div>
        {input("Snap (mm, 0 = off)", snap, (v) => setSnap(Number(v) || 0))}
        {chosen && (
          <div className="grid grid-cols-2 gap-2">
            {(["x", "y", "length", "width"] as const).map((k) => (
              <React.Fragment key={k}>{input(`${chosen.id} ${k}`, chosen[k], (v) => { if (k === "x" || k === "y" || num(v)) change({ [k]: Number(v) }); })}</React.Fragment>
            ))}
          </div>
        )}
      </aside>

      <section className="min-w-0 space-y-3">
        <div className="flex gap-1">
          <Button size="sm" variant="outline" onClick={() => setZoom((z) => z * 1.25)}>Zoom in</Button>
          <Button size="sm" variant="outline" onClick={() => setZoom((z) => z / 1.25)}>Zoom out</Button>
          <Button size="sm" variant="outline" onClick={() => setZoom(1)}>Fit view</Button>
        </div>
        <div className="h-[60vh] rounded-lg bg-slate-950">
          {!part || !view || !result ? <p className="p-4 text-sm text-slate-300">Enter the part length and width (mm).</p> : (
            <svg ref={svg} viewBox={viewBox} className="h-full w-full touch-none select-none"
              onPointerMove={(e) => { if (drag) { const [x, y] = at(e); setDrag({ ...drag, x: round(x - drag.dx), y: round(y - drag.dy) }); } }}
              onPointerUp={() => { if (drag) { const s = sheets.find((x) => x.id === drag.id)!; if (s.x !== drag.x || s.y !== drag.y) change({ x: drag.x, y: drag.y }); setDrag(null); } }}>
              {/* red is what no sheet covers yet */}
              <path d={regionPath(part)} fill="#7f1d1d" fillRule="evenodd" stroke="#e2e8f0" strokeWidth={font / 8} />
              {result.segments.map((s, i) => <path key={s.id} d={regionPath(s.region)} fill={COLOURS[i % COLOURS.length]} fillOpacity={0.55} fillRule="evenodd" />)}
              {sheets.map((s) => {
                const moved = drag?.id === s.id ? { ...s, x: drag.x, y: drag.y } : s;
                const b = sheetBox(moved), on = s.id === selected;
                return (
                  <g key={s.id} className="cursor-move" onPointerDown={(e) => { const [x, y] = at(e); setSelected(s.id); setDrag({ id: s.id, dx: x - s.x, dy: y - s.y, x: s.x, y: s.y }); svg.current!.setPointerCapture(e.pointerId); }}>
                    <rect x={b.x0} y={-b.y1} width={b.x1 - b.x0} height={b.y1 - b.y0} fill="transparent" stroke={on ? "#fb923c" : "#60a5fa"} strokeWidth={font / (on ? 4 : 8)} />
                    <text x={(b.x0 + b.x1) / 2} y={-(b.y0 + b.y1) / 2} fontSize={font} fill="#fff" textAnchor="middle">{s.id} · {b.x1 - b.x0} × {b.y1 - b.y0}</text>
                  </g>
                );
              })}
              <text x={l / 2} y={font * 2} fontSize={font} fill="#cbd5e1" textAnchor="middle">{l} mm</text>
              <text x={-font} y={-w / 2} fontSize={font} fill="#cbd5e1" textAnchor="middle" transform={`rotate(-90 ${-font} ${-w / 2})`}>{w} mm</text>
            </svg>
          )}
        </div>
        {result && (
          <>
            <p className="text-sm">
              Covered {m2(result.coveredMm2)} m² ({result.coveredPercent.toFixed(1)}%) · Uncovered {m2(result.uncoveredMm2)} m² · Sheets used {new Set(result.segments.map((s) => s.sheetId)).size}
              {result.overlaps.map((o) => <span key={o.a + o.b} className="block text-destructive">{o.a} and {o.b} overlap by {m2(o.areaMm2)} m²</span>)}
            </p>
            <table className="w-full text-left text-sm">
              <thead><tr><th>Segment</th><th>Sheet</th><th>Length</th><th>Width</th><th>Area m²</th></tr></thead>
              <tbody>{result.segments.map((s, i) => <tr key={s.id} className="border-t border-border"><td>{i + 1}</td><td>{s.sheetId}</td><td>{Math.round(s.length)}</td><td>{Math.round(s.width)}</td><td>{m2(s.areaMm2)}</td></tr>)}</tbody>
            </table>
          </>
        )}
      </section>
    </div>
  );
}
