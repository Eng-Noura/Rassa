"use client";
// Live 3D view of the branch joint: drag to turn, wheel to zoom, press a dimension to go to its input.
import * as React from "react";
import { Button } from "@/components/ui/button";
import type { Dim, P3 } from "@/lib/develop/branch";

const HOME = { yaw: -0.6, pitch: 0.35, zoom: 1 };

export function BranchView({ faces, dims, onDim }: { faces: P3[][]; dims: Dim[]; onDim: (id: Dim["id"]) => void }) {
  const [view, setView] = React.useState(HOME);
  const [labels, setLabels] = React.useState(true);
  const last = React.useRef<[number, number] | null>(null);
  const all = [...faces.flat(), ...dims.flatMap((d) => d.line)];
  const mid = [0, 1, 2].map((k) => (Math.min(...all.map((p) => p[k])) + Math.max(...all.map((p) => p[k]))) / 2);
  const size = Math.max(...all.map((p) => Math.hypot(p[0] - mid[0], p[1] - mid[1], p[2] - mid[2])));
  const k = (150 / size) * view.zoom;
  /** screen x, screen y, depth (towards the eye) */
  const project = (p: P3): P3 => {
    const x = p[0] - mid[0], y = p[1] - mid[1], z = p[2] - mid[2];
    const u = x * Math.cos(view.yaw) - y * Math.sin(view.yaw), v = x * Math.sin(view.yaw) + y * Math.cos(view.yaw);
    return [200 + u * k, 160 - (z * Math.cos(view.pitch) + v * Math.sin(view.pitch)) * k, z * Math.sin(view.pitch) - v * Math.cos(view.pitch)];
  };
  const drawn = faces.map((f) => {
    const p = f.map(project);
    const [a, b, c] = f;
    const e = [0, 1, 2].map((i) => b[i] - a[i]), g = [0, 1, 2].map((i) => c[i] - a[i]);
    const n = [e[1] * g[2] - e[2] * g[1], e[2] * g[0] - e[0] * g[2], e[0] * g[1] - e[1] * g[0]];
    const light = Math.abs(n[0] * 0.3 - n[1] * 0.5 + n[2] * 0.8) / (Math.hypot(...n) || 1);
    return { points: p.map((q) => `${q[0]},${q[1]}`).join(" "), depth: p.reduce((t, q) => t + q[2], 0) / p.length, fill: `hsl(215 10% ${38 + 36 * Math.min(1, light)}%)` };
  }).sort((a, b) => a.depth - b.depth);

  return (
    <div className="rounded-lg border border-border bg-secondary/30 p-2">
      <div className="flex justify-end gap-1">
        <Button type="button" size="sm" variant="outline" aria-label="Zoom out" onClick={() => setView((v) => ({ ...v, zoom: v.zoom / 1.25 }))}>−</Button>
        <Button type="button" size="sm" variant="outline" aria-label="Zoom in" onClick={() => setView((v) => ({ ...v, zoom: v.zoom * 1.25 }))}>+</Button>
        <Button type="button" size="sm" variant="outline" onClick={() => setView(HOME)}>Fit</Button>
        <Button type="button" size="sm" variant={labels ? "default" : "outline"} aria-pressed={labels} onClick={() => setLabels((v) => !v)}>Dimensions</Button>
      </div>
      <svg viewBox="0 0 400 320" className="w-full cursor-grab touch-none select-none" role="img" aria-label="3D branch joint, drag to turn"
        onPointerDown={(e) => { last.current = [e.clientX, e.clientY]; }}
        onPointerUp={() => { last.current = null; }} onPointerLeave={() => { last.current = null; }}
        onPointerMove={(e) => {
          if (!last.current) return;
          const dx = e.clientX - last.current[0], dy = e.clientY - last.current[1];
          last.current = [e.clientX, e.clientY];
          setView((v) => ({ ...v, yaw: v.yaw + dx * 0.01, pitch: Math.max(-1.4, Math.min(1.4, v.pitch + dy * 0.01)) }));
        }}
        onWheel={(e) => setView((v) => ({ ...v, zoom: v.zoom * (e.deltaY < 0 ? 1.1 : 0.9) }))}>
        {drawn.map((f, i) => <polygon key={i} points={f.points} fill={f.fill} stroke={f.fill} strokeWidth="0.6" />)}
        {labels && dims.map((d) => {
          const p = d.line.map(project), m = p.length > 2 ? p[6] : [(p[0][0] + p[1][0]) / 2, (p[0][1] + p[1][1]) / 2];
          return (
            <g key={d.id} className="cursor-pointer" onClick={() => onDim(d.id)}>
              <defs><marker id={`tip-${d.id}`} viewBox="0 0 8 8" refX="8" refY="4" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M0 0L8 4L0 8z" className="fill-primary" /></marker></defs>
              <polyline points={p.map((q) => `${q[0]},${q[1]}`).join(" ")} fill="none" className="stroke-primary" strokeWidth="1.2" markerStart={`url(#tip-${d.id})`} markerEnd={`url(#tip-${d.id})`} />
              <circle cx={m[0]} cy={m[1]} r="9" className="fill-primary" />
              <text x={m[0]} y={m[1] + 3} textAnchor="middle" fontSize="9" className="fill-primary-foreground">{d.label}</text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}
