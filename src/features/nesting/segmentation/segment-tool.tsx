"use client";
// Segmenting Tool: Automatic (equal pieces) and Manual (sheets placed by hand). "Apply" creates the pieces in the nest.
import * as React from "react";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import type { Group } from "../nest-boost/engine";
import type { NestCtx } from "./form";
import { loopBBox } from "./geometry";
import { groupToRegion } from "./group-region";
import { evaluateLayout, sheetBox, type Sheet } from "./layout";
import type { Plan } from "./planner";
import { regionPath } from "./preview-path";
import { fewestSectors, neededCells, pieceId, radialLayout, roundCentre, sheetPlan, neighbours, overlapDepth, snapLines, snapSheet, weldPieces, weldSheets } from "./segment-grid";

const PANEL = "rounded-lg border border-slate-700 bg-slate-900 p-3";
const BTN = "rounded-md border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs text-slate-100 hover:bg-slate-700 disabled:opacity-40";
const ON = "rounded-md border border-blue-500 bg-blue-600 px-3 py-1.5 text-xs text-white";
const PRIMARY = "rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-500 disabled:opacity-40";
const FIELD = "w-full rounded-md border border-slate-700 bg-slate-950 px-2 py-1.5 text-sm text-slate-100";
const mm = (v: number) => Math.round(v);
const m2 = (v: number) => (v / 1e6).toFixed(2);

function Num({ label, value, onChange }: { label: string; value: number | string; onChange: (v: string) => void }) {
  return (
    <label className="block space-y-1 text-xs text-slate-300">
      {label}
      <input type="number" className={FIELD} value={value} onChange={(e) => onChange(e.target.value)} />
    </label>
  );
}

function Tool({ group, nest, onClose, onApprove }: { group: Group; nest: NestCtx; onClose: () => void; onApprove?: (plan: Plan) => void }) {
  const part = React.useMemo(() => groupToRegion(group).region, [group]);
  const [x0, y0, x1, y1] = loopBBox(part.outer);
  const L = x1 - x0, W = y1 - y0;
  const saved = (group.seg?.plan as { sheets?: Sheet[] } | undefined)?.sheets;

  const [tab, setTab] = React.useState<"auto" | "manual">(saved?.length ? "manual" : "auto");
  const [stock, setStock] = React.useState({ length: String(Math.max(nest.W, nest.H) || 6000), width: String(Math.min(nest.W, nest.H) || 1500) });
  const sl = Math.max(0, Number(stock.length) || 0), sw = Math.max(0, Number(stock.width) || 0);
  const [cells, setCells] = React.useState<ReturnType<typeof neededCells> | null>(null);
  const [history, setHistory] = React.useState<{ past: Sheet[][]; now: Sheet[]; future: Sheet[][] }>({ past: [], now: saved ?? [], future: [] });
  const [selected, setSelected] = React.useState("");
  const [pan, setPan] = React.useState(false);
  const [snap, setSnap] = React.useState(true);
  const [view, setView] = React.useState({ zoom: 1, dx: 0, dy: 0 });
  const [drag, setDrag] = React.useState<{ id: string; sx: number; sy: number; x: number; y: number } | null>(null);
  const svg = React.useRef<SVGSVGElement>(null);

  const needed = sl && sw ? neededCells(part, sl, sw) : null;
  const grid = cells ?? needed;
  const tooMany = !!grid && grid.columns * grid.rows > 200;
  const [welds, setWelds] = React.useState({ distance: "0", gap: "0", overlap: "0" });
  const weld = React.useMemo(() => ({ distance: Math.max(0, Number(welds.distance) || 0), gap: Math.max(0, Number(welds.gap) || 0), overlap: Math.max(0, Number(welds.overlap) || 0) }), [welds]);
  const auto = React.useMemo(() => (grid && !tooMany ? weldSheets(part, grid, weld, cells ?? undefined) : { sheets: [], failed: false }), [part, grid?.length, grid?.width, cells, weld, tooMany]); // eslint-disable-line react-hooks/exhaustive-deps
  // round parts are cut from the centre; rectangles stay available as the other choice
  const centre = React.useMemo(() => roundCentre(part), [part]);
  const sectors = React.useMemo(() => (centre && sl && sw ? (fewestSectors(part, centre, sl - 2 * nest.mg, sw - 2 * nest.mg) ?? fewestSectors(part, centre, sl, sw)) : null), [part, centre, sl, sw, nest.mg]);
  const [method, setMethod] = React.useState<"radial" | "grid">("radial");
  const [count, setCount] = React.useState<number | null>(null);
  const radial = tab === "auto" && method === "radial" && !!centre && !!(count ?? sectors);
  const sheets = tab === "auto" ? auto.sheets : history.now;
  const result = React.useMemo(() => {
    if (radial) return radialLayout(part, centre!, count ?? sectors!);
    const nominal = evaluateLayout(part, sheets);
    return tab === "auto" ? { ...nominal, segments: weldPieces(part, sheets, weld, evaluateLayout) } : nominal;
  }, [part, sheets, radial, centre, count, sectors, tab, weld]);

  const commit = (next: Sheet[]) => setHistory((h) => ({ past: [...h.past, h.now], now: next, future: [] }));
  const chosen = history.now.find((s) => s.id === selected);
  const newId = () => { let n = 1; while (history.now.some((s) => s.id === `S${n}`)) n++; return `S${n}`; };
  const add = (from?: Sheet) => {
    const id = newId();
    commit([...history.now, from ? { ...from, id, x: sheetBox(from).x1 } : { id, x: x0, y: y0, length: sl, width: sw }]);
    setSelected(id);
  };

  // a piece must fit the sheet either way round
  const long = Math.max(sl, sw), short = Math.min(sl, sw);
  const tooBig = result.segments.filter((s) => s.length > long + 0.5 || s.width > short + 0.5).length;
  const inMargin = result.segments.filter((s) => s.length > long - 2 * nest.mg + 0.5 || s.width > short - 2 * nest.mg + 0.5).length - tooBig;
  const uncovered = result.uncoveredMm2 > 100;
  const bad = (tab === "manual" ? result.overlaps : []).map((o) => ({ ...o, depth: overlapDepth(history.now.find((s) => s.id === o.a)!, history.now.find((s) => s.id === o.b)!) })).filter((o) => o.depth > weld.overlap + 0.5);
  const ok = (radial || !tooMany) && result.segments.length > 0 && !bad.length && !uncovered && !tooBig;

  const size = Math.max(L, W);
  const vw = (L + size * 0.2) / view.zoom, vh = (W + size * 0.2) / view.zoom;
  const viewBox = `${(x0 + x1) / 2 - vw / 2 + view.dx} ${-(y0 + y1) / 2 - vh / 2 + view.dy} ${vw} ${vh}`;
  const font = Math.max(vw, vh) / 60;
  const at = (e: React.PointerEvent) => new DOMPoint(e.clientX, e.clientY).matrixTransform(svg.current!.getScreenCTM()!.inverse());
  const round = (v: number, origin: number) => origin + Math.round((v - origin) / 10) * 10;

  const linesFor = (id: string) => snapLines(part, history.now.filter((s) => s.id !== id), weld.overlap);
  // the sheet being dragged, or else the selected one: what its edges are sitting on
  const active = tab === "manual" ? history.now.find((s) => s.id === (drag?.id || selected)) : undefined;
  const guides = active ? snapSheet(drag?.id === active.id ? { ...active, x: drag.x, y: drag.y } : active, linesFor(active.id), 0.5) : null;

  const down = (e: React.PointerEvent, sheet?: Sheet) => {
    if (!pan && !(sheet && tab === "manual")) return;
    e.stopPropagation();
    const p = at(e);
    if (!pan) setSelected(sheet!.id);
    setDrag({ id: pan ? "" : sheet!.id, sx: p.x, sy: p.y, x: sheet?.x ?? 0, y: sheet?.y ?? 0 });
    svg.current!.setPointerCapture(e.pointerId);
  };
  const move = (e: React.PointerEvent) => {
    if (!drag) return;
    const p = at(e);
    if (!drag.id) { setView((v) => ({ ...v, dx: v.dx - (p.x - drag.sx), dy: v.dy - (p.y - drag.sy) })); return; }
    const s = history.now.find((i) => i.id === drag.id)!;
    const free = { ...s, x: s.x + p.x - drag.sx, y: s.y - (p.y - drag.sy) };
    const stuck = snap ? snapSheet(free, linesFor(s.id), vw / 80) : null;
    setDrag({ ...drag, x: stuck?.gx ? stuck.x : round(free.x, x0), y: stuck?.gy ? stuck.y : round(free.y, y0) });
  };
  const up = () => {
    const s = drag && history.now.find((i) => i.id === drag.id);
    if (s && drag && (s.x !== drag.x || s.y !== drag.y)) commit(history.now.map((i) => (i.id === s.id ? { ...i, x: drag.x, y: drag.y } : i)));
    setDrag(null);
  };

  const tabButton = (key: "auto" | "manual", label: string) => (
    <button type="button" className={tab === key ? ON : BTN} onClick={() => { setTab(key); setSelected(""); }}>{label}</button>
  );

  return (
    <div className="space-y-3 text-slate-100">
      <div className="flex flex-wrap items-center gap-2">
        <DialogTitle className="mr-4 text-base text-white">Segmenting Tool</DialogTitle>
        {tabButton("auto", "Automatic Segmentation")}
        {tabButton("manual", "Manual Segmentation")}
      </div>

      <div className="grid gap-3 lg:grid-cols-[18rem_1fr]">
        <aside className="space-y-3">
          <div className={PANEL}>
            <p className="text-xs text-slate-400">Part Information</p>
            <p className="font-semibold">{group.name}</p>
            <p className="text-sm">{mm(L)} × {mm(W)} mm · {group.th || "?"} mm · qty {group.qty}</p>
          </div>
          <div className={`${PANEL} grid grid-cols-2 gap-2`}>
            <Num label="Sheet length (mm)" value={stock.length} onChange={(v) => { setStock({ ...stock, length: v }); setCells(null); setCount(null); }} />
            <Num label="Sheet width (mm)" value={stock.width} onChange={(v) => { setStock({ ...stock, width: v }); setCells(null); setCount(null); }} />
          </div>
          {tab === "auto" ? (
            <div className={`${PANEL} space-y-2`}>
              {centre && (
                <div className="flex flex-wrap gap-1">
                  <button type="button" className={radial ? ON : BTN} disabled={!sectors} onClick={() => setMethod("radial")}>From centre{sectors ? ` (${sectors})` : ""}</button>
                  <button type="button" className={radial ? BTN : ON} onClick={() => setMethod("grid")}>Rectangular</button>
                </div>
              )}
              {radial ? (
                <Num label="Number of equal segments" value={count ?? sectors ?? ""} onChange={(v) => setCount(Math.min(72, Math.max(2, Math.round(Number(v)) || 2)))} />
              ) : (
                <div className="grid grid-cols-2 gap-2">
                  <Num label="Segments along length" value={grid?.columns ?? ""} onChange={(v) => grid && setCells({ ...grid, columns: Math.max(1, Math.round(Number(v)) || 1) })} />
                  <Num label="Segments along width" value={grid?.rows ?? ""} onChange={(v) => grid && setCells({ ...grid, rows: Math.max(1, Math.round(Number(v)) || 1) })} />
                </div>
              )}
              {!radial && (
                <div className="grid grid-cols-2 gap-2 border-t border-slate-700 pt-2">
                  <p className="col-span-2 text-xs font-semibold">Weld settings (mm)</p>
                  <div className="col-span-2"><Num label="Min distance between weld lines" value={welds.distance} onChange={(v) => setWelds({ ...welds, distance: v })} /></div>
                  <Num label="Gap" value={welds.gap} onChange={(v) => setWelds({ ...welds, gap: v })} />
                  <Num label="Overlap" value={welds.overlap} onChange={(v) => setWelds({ ...welds, overlap: v })} />
                </div>
              )}
              <button type="button" className={`${BTN} w-full`} onClick={() => { setCells(null); setCount(null); setMethod("radial"); }}>Auto - best</button>
            </div>
          ) : (
            <div className={`${PANEL} space-y-2`}>
              <div className="flex flex-wrap gap-1">
                <button type="button" className={ON} disabled={!sl || !sw} onClick={() => add()}>+ Add Sheet</button>
                <button type="button" className={BTN} disabled={!chosen} onClick={() => commit(history.now.map((s) => (s.id === selected ? { ...s, turned: !s.turned } : s)))}>Rotate 90°</button>
                <button type="button" className={BTN} disabled={!chosen} onClick={() => add(chosen)}>Duplicate</button>
                <button type="button" className={BTN} disabled={!chosen} onClick={() => { commit(history.now.filter((s) => s.id !== selected)); setSelected(""); }}>Delete</button>
                <button type="button" className={BTN} disabled={!history.past.length} onClick={() => setHistory((h) => ({ past: h.past.slice(0, -1), now: h.past[h.past.length - 1], future: [h.now, ...h.future] }))}>Undo</button>
                <button type="button" className={BTN} disabled={!history.future.length} onClick={() => setHistory((h) => ({ past: [...h.past, h.now], now: h.future[0], future: h.future.slice(1) }))}>Redo</button>
              </div>
              <p className="text-xs text-slate-400">Drag a sheet to move it (it sticks to part, hole and sheet edges). Sheets may reach outside the part; only the overlap with the part counts.</p>
              <Num label="Allowed overlap (mm)" value={welds.overlap} onChange={(v) => setWelds({ ...welds, overlap: v })} />
              {chosen && neighbours(chosen, history.now.filter((s) => s.id !== chosen.id)).map((n) => (
                <Num key={`${n.id}-${n.axis}`} label={`${chosen.id} ↔ ${n.id} (${n.axis === "x" ? "sideways" : "up/down"}): + overlap, − gap`} value={mm(n.value)} onChange={(v) => { if (v !== "" && Number.isFinite(Number(v))) commit(history.now.map((s) => (s.id === chosen.id ? { ...s, ...n.move(Number(v)) } : s))); }} />
              ))}
              {chosen && (
                <div className="grid grid-cols-2 gap-2">
                  {(["x", "y", "length", "width"] as const).map((k) => {
                    const origin = k === "x" ? x0 : k === "y" ? y0 : 0;
                    return <Num key={k} label={`${chosen.id} ${k}`} value={mm(chosen[k] - origin)} onChange={(v) => { if (k === "x" || k === "y" || Number(v) > 0) commit(history.now.map((s) => (s.id === selected ? { ...s, [k]: Number(v) + origin } : s))); }} />;
                  })}
                </div>
              )}
            </div>
          )}
        </aside>

        <section className="min-w-0 space-y-3">
          <div className={`${PANEL} space-y-2`}>
            <div className="flex flex-wrap gap-1">
              <button type="button" className={pan ? ON : BTN} onClick={() => setPan(!pan)}>Pan</button>
              <button type="button" className={snap ? ON : BTN} onClick={() => setSnap(!snap)}>Snap</button>
              <button type="button" className={BTN} onClick={() => setView((v) => ({ ...v, zoom: v.zoom * 1.25 }))}>Zoom +</button>
              <button type="button" className={BTN} onClick={() => setView((v) => ({ ...v, zoom: v.zoom / 1.25 }))}>Zoom −</button>
              <button type="button" className={BTN} onClick={() => setView({ zoom: 1, dx: 0, dy: 0 })}>Fit View</button>
            </div>
            <svg ref={svg} viewBox={viewBox} className={`h-[58vh] w-full touch-none select-none rounded-md bg-slate-950 ${pan ? "cursor-grab" : ""}`} onPointerDown={(e) => down(e)} onPointerMove={move} onPointerUp={up}>
              <defs>
                <pattern id="seg-grid" width={size / 40} height={size / 40} patternUnits="userSpaceOnUse">
                  <path d={`M${size / 40} 0H0V${size / 40}`} fill="none" stroke="#1e293b" strokeWidth={font / 20} />
                </pattern>
              </defs>
              <rect x={x0 - size * 5} y={-y1 - size * 5} width={size * 11} height={size * 11} fill="url(#seg-grid)" />
              <g transform="scale(1,-1)">
                <path d={regionPath(part)} fill="#7f1d1d" fillRule="evenodd" stroke="#3b82f6" strokeWidth={font / 4} />
                {result.segments.map((s) => <path key={s.id} d={regionPath(s.region)} fill="#1e4e6e" fillRule="evenodd" stroke="#f59e0b" strokeWidth={font / 6} />)}
              </g>
              {tab === "manual" && history.now.map((s) => {
                const b = sheetBox(drag?.id === s.id ? { ...s, x: drag.x, y: drag.y } : s);
                return <rect key={s.id} x={b.x0} y={-b.y1} width={b.x1 - b.x0} height={b.y1 - b.y0} fill="transparent" className="cursor-move" stroke={s.id === selected ? "#fff" : "#f59e0b"} strokeDasharray={`${font / 2}`} strokeWidth={font / 8} onPointerDown={(e) => down(e, s)} />;
              })}
              {tab === "manual" && result.overlaps.map((o) => {
                const one = history.now.find((s) => s.id === o.a), two = history.now.find((s) => s.id === o.b);
                if (!one || !two) return null;
                const a = sheetBox(one), b = sheetBox(two);
                const l = Math.max(a.x0, b.x0), r = Math.min(a.x1, b.x1), lo = Math.max(a.y0, b.y0), hi = Math.min(a.y1, b.y1);
                return (
                  <g key={`${o.a}-${o.b}`} pointerEvents="none">
                    <rect x={l} y={-hi} width={r - l} height={hi - lo} fill="#f59e0b" fillOpacity={0.35} />
                    <text x={l + (r - l) / 4} y={-(lo + hi) / 2 + font / 3} fontSize={font} fill="#fde68a" textAnchor="middle">↔ {mm(overlapDepth(one, two))}</text>
                  </g>
                );
              })}
              {result.segments.map((s, i) => {
                const [a, b, c, d] = loopBBox(s.region.outer);
                return (
                  <text key={s.id} x={(a + c) / 2} y={-(d - font * 1.5)} fontSize={font} fill="#fff" textAnchor="middle" pointerEvents="none">
                    {pieceId(i)} {mm(s.length)} × {mm(s.width)}
                  </text>
                );
              })}
              {guides?.gx && (
                <g pointerEvents="none">
                  <line x1={guides.gx.at} x2={guides.gx.at} y1={-y1 - size} y2={-y0 + size} stroke="#4ade80" strokeWidth={font / 6} />
                  <text x={guides.gx.at + font / 3} y={-y1 - font / 2} fontSize={font} fill="#4ade80">{guides.gx.label}</text>
                </g>
              )}
              {guides?.gy && (
                <g pointerEvents="none">
                  <line x1={x0 - size} x2={x1 + size} y1={-guides.gy.at} y2={-guides.gy.at} stroke="#4ade80" strokeWidth={font / 6} />
                  <text x={x1 + font} y={-guides.gy.at - font / 3} fontSize={font} fill="#4ade80">{guides.gy.label}</text>
                </g>
              )}
              <text x={(x0 + x1) / 2} y={-y0 + font * 1.6} fontSize={font} fill="#cbd5e1" textAnchor="middle">{mm(L)}</text>
              <text x={x0 - font} y={-(y0 + y1) / 2} fontSize={font} fill="#cbd5e1" textAnchor="middle" transform={`rotate(-90 ${x0 - font} ${-(y0 + y1) / 2})`}>{mm(W)}</text>
            </svg>
          </div>

          <div className="grid gap-3 md:grid-cols-[1.4fr_1fr]">
            <div className={`${PANEL} max-h-56 overflow-auto`}>
              <p className="mb-1 text-sm font-semibold">Segments Result</p>
              <table className="w-full text-left text-xs">
                <thead className="text-slate-400"><tr><th>#</th><th>Length (mm)</th><th>Width (mm)</th><th>Area (m²)</th><th>Source sheet</th></tr></thead>
                <tbody>
                  {result.segments.map((s, i) => <tr key={s.id} className="border-t border-slate-700"><td>{i + 1}</td><td>{mm(s.length)}</td><td>{mm(s.width)}</td><td>{m2(s.areaMm2)}</td><td>{s.sheetId.replace("S", "Sheet ")}</td></tr>)}
                </tbody>
              </table>
            </div>
            <div className={`${PANEL} space-y-1 text-sm`}>
              <p className="font-semibold">Summary</p>
              <p>Covered Area <b className="text-green-400">{result.coveredPercent.toFixed(2)} %</b> ({m2(result.coveredMm2)} m²)</p>
              <p>Uncovered Area {(100 - result.coveredPercent).toFixed(2)} % ({m2(result.uncoveredMm2)} m²)</p>
              <p>Total Sheets Used {new Set(result.segments.map((s) => s.sheetId)).size}</p>
              {bad.length > 0 && (
                <p className="text-red-400">
                  {bad.map((o) => `${o.a} & ${o.b}: ${mm(o.depth)} mm`).join(", ")} overlap, more than allowed.{" "}
                  <button type="button" className={BTN} onClick={() => setWelds({ ...welds, overlap: String(Math.ceil(Math.max(...bad.map((o) => o.depth)))) })}>Allow it</button>
                </p>
              )}
              {tooBig > 0 && <p className="text-red-400">{tooBig} segment(s) are larger than the sheet.</p>}
              {tab === "auto" && !radial && auto.failed && <p className="text-amber-400">The weld lines cannot be kept that far apart on this part.</p>}
              {tooMany && <p className="text-red-400">More than 200 segments. Use a larger sheet.</p>}
              {inMargin > 0 && <p className="text-amber-400">{inMargin} segment(s) need the {nest.mg} mm edge margin set to 0 to be nested.</p>}
              {ok && <p className="text-green-400">{result.overlaps.length ? `Overlap within ${weld.overlap} mm` : "No Overlap Detected"}</p>}
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" className={BTN} onClick={() => { if (tab === "auto") { setCells(null); setCount(null); setMethod("radial"); } else commit([]); setSelected(""); }}>Reset</button>
                <button type="button" className={BTN} onClick={onClose}>Close</button>
                <button type="button" className={PRIMARY} disabled={!ok || !onApprove} onClick={() => onApprove?.(sheetPlan(result, radial ? [] : sheets))}>Apply Segments</button>
              </div>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}

export function SegmentTool({ open, onOpenChange, group, nest, onApprove }: { open: boolean; onOpenChange: (open: boolean) => void; group: Group | null; nest: NestCtx; onApprove?: (group: Group, plan: Plan) => void }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="block h-[100dvh] max-h-[100dvh] w-screen max-w-none overflow-y-auto rounded-none border-0 bg-slate-950 p-3 text-slate-100 sm:max-w-none sm:rounded-none">
        {group && <Tool key={group.id} group={group} nest={nest} onClose={() => onOpenChange(false)} onApprove={onApprove ? (plan) => onApprove(group, plan) : undefined} />}
      </DialogContent>
    </Dialog>
  );
}
