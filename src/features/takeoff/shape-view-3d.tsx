"use client";
// A small SVG renderer (painter's order, one light). Drag to turn. No 3D library.
import * as React from "react";
import type { Face, V } from "./shape-3d";

function project(faces: Face[], lines: Face[], yaw: number, pitch: number) {
  const cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch);
  const turn = ([x, y, z]: V): V => { const xx = x * cy + z * sy, zz = z * cy - x * sy; return [xx, y * cp - zz * sp, y * sp + zz * cp]; };
  const solid = faces.map((face) => {
    const p = face.map(turn);
    const u = [p[1][0] - p[0][0], p[1][1] - p[0][1], p[1][2] - p[0][2]];
    const last = p[p.length - 1];
    const v = [last[0] - p[0][0], last[1] - p[0][1], last[2] - p[0][2]];
    const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    const lit = Math.abs(n[0] * -0.4 + n[1] * 0.55 + n[2] * 0.73) / (Math.hypot(...n) || 1);
    return { p, depth: p.reduce((s, q) => s + q[2], 0) / p.length, shade: Math.round(38 + lit * 46), line: false };
  });
  // a line lies on the surface: it is drawn just in front of the faces it touches, and hidden by nearer ones
  const size = Math.max(1, ...solid.flatMap((f) => f.p.map((q) => Math.abs(q[0]) + Math.abs(q[1]))));
  const cuts = lines.map((line) => {
    const p = line.map(turn);
    return { p, depth: (p[0][2] + p[1][2]) / 2 + size * 0.03, shade: 0, line: true };
  });
  return [...solid, ...cuts].sort((a, b) => a.depth - b.depth);
}

const NO_LINES: Face[] = [];

export function ShapeView3D({ faces, lines = NO_LINES, className, spin = false, label }: { faces: Face[]; lines?: Face[]; className?: string; spin?: boolean; label: string }) {
  const [view, setView] = React.useState({ yaw: 0.6, pitch: 0.45 });
  const from = React.useRef<{ x: number; y: number } | null>(null);
  const drawn = React.useMemo(() => project(faces, lines, view.yaw, view.pitch), [faces, lines, view]);
  const xs = drawn.flatMap((f) => f.p.map((q) => q[0])), ys = drawn.flatMap((f) => f.p.map((q) => -q[1]));
  if (!xs.length) return null;
  const x = Math.min(...xs), y = Math.min(...ys), w = Math.max(...xs) - x, h = Math.max(...ys) - y, pad = Math.max(w, h) * 0.04;
  return (
    <svg
      viewBox={`${x - pad} ${y - pad} ${w + 2 * pad} ${h + 2 * pad}`} className={className} role="img" aria-label={label}
      style={spin ? { cursor: "grab", touchAction: "none" } : undefined}
      onPointerDown={spin ? (e) => { from.current = { x: e.clientX, y: e.clientY }; e.currentTarget.setPointerCapture(e.pointerId); } : undefined}
      onPointerUp={() => { from.current = null; }}
      onPointerMove={(e) => {
        const a = from.current;
        if (!a) return;
        const dx = e.clientX - a.x, dy = e.clientY - a.y;
        from.current = { x: e.clientX, y: e.clientY };
        setView((v) => ({ yaw: v.yaw + dx * 0.01, pitch: Math.max(-1.5, Math.min(1.5, v.pitch + dy * 0.01)) }));
      }}
    >
      {drawn.map((f, i) => {
        if (f.line) return <line key={i} x1={f.p[0][0]} y1={-f.p[0][1]} x2={f.p[1][0]} y2={-f.p[1][1]} stroke="#111827" strokeWidth={1.5} strokeLinecap="round" vectorEffect="non-scaling-stroke" />;
        const fill = `hsl(214 8% ${f.shade}%)`;
        return <polygon key={i} points={f.p.map((q) => `${q[0]},${-q[1]}`).join(" ")} fill={fill} stroke={fill} strokeWidth={0.6} vectorEffect="non-scaling-stroke" />;
      })}
    </svg>
  );
}
