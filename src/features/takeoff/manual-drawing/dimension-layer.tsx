"use client";
// The dimensions drawn on the sketch: extension lines, dimension lines and their numbers.
import * as React from "react";
import type { Pt } from "@/features/nesting/segmentation/types";
import { anchor, angleSides, foot, labelAt, labelText } from "@/lib/sketch/dimension";
import { edgeOf, position } from "@/lib/sketch/edit";
import type { Sketch, SketchDimension } from "@/lib/sketch/model";

const unit = (x: number, y: number): Pt => {
  const len = Math.hypot(x, y) || 1;
  return [x / len, y / len];
};
/** An arrow head at `tip`, pointing along `towards` (screen pixels). */
const arrow = (tip: Pt, towards: Pt) => {
  const [x, y] = unit(towards[0], towards[1]);
  return `M${tip[0] - x * 8 - y * 3} ${tip[1] - y * 8 + x * 3}L${tip[0]} ${tip[1]}L${tip[0] - x * 8 + y * 3} ${tip[1] - y * 8 - x * 3}`;
};
const seg = (a: Pt, b: Pt) => `M${a[0]} ${a[1]}L${b[0]} ${b[1]}`;

function lines(s: Sketch, d: SketchDimension, toScreen: (p: Pt) => Pt): string {
  const label = toScreen(labelAt(s, d));
  if (d.type === "radius" || d.type === "diameter") {
    const edge = edgeOf(s, s.entities.find((e) => e.id === d.entity)!);
    const c = toScreen(edge.arc!.c);
    const rim = toScreen([edge.arc!.c[0] + edge.arc!.r, edge.arc!.c[1]]);
    const r = rim[0] - c[0];
    const [x, y] = unit(label[0] - c[0], label[1] - c[1]);
    const tip: Pt = [c[0] + x * r, c[1] + y * r];
    return seg(c, label) + arrow(tip, [x, y]);
  }
  if (d.type === "angle") {
    const x = toScreen(anchor(s, d));
    const radius = Math.hypot(label[0] - x[0], label[1] - x[1]);
    // screen y grows downwards
    const [u, v] = angleSides(s, d).map(([i, j]): Pt => [i, -j]);
    const p: Pt = [x[0] + u[0] * radius, x[1] + u[1] * radius], q: Pt = [x[0] + v[0] * radius, x[1] + v[1] * radius];
    const clockwise = u[0] * v[1] - u[1] * v[0] > 0;
    return `${seg(x, p)}${seg(x, q)}M${p[0]} ${p[1]}A${radius} ${radius} 0 0 ${clockwise ? 1 : 0} ${q[0]} ${q[1]}`;
  }
  if (d.type === "pointline") {
    const from = position(s, d.p), to = foot(s, d.line, from);
    const a = toScreen(from), b = toScreen(to);
    // the dimension line slides along the measured line to where the number is
    const [x, y] = unit(-(b[1] - a[1]), b[0] - a[0]);
    const slide = (label[0] - a[0]) * x + (label[1] - a[1]) * y;
    const p: Pt = [a[0] + x * slide, a[1] + y * slide], q: Pt = [b[0] + x * slide, b[1] + y * slide];
    const along: Pt = [q[0] - p[0], q[1] - p[1]];
    return seg(a, p) + seg(b, q) + seg(p, q) + arrow(p, [-along[0], -along[1]]) + arrow(q, along) + seg([(p[0] + q[0]) / 2, (p[1] + q[1]) / 2], label);
  }
  const a = toScreen(position(s, d.a)), b = toScreen(position(s, d.b));
  // the two ends of the dimension line
  let p: Pt, q: Pt;
  if (d.type === "horizontal") { p = [a[0], label[1]]; q = [b[0], label[1]]; }
  else if (d.type === "vertical") { p = [label[0], a[1]]; q = [label[0], b[1]]; }
  else {
    const [x, y] = unit(b[0] - a[0], b[1] - a[1]);
    const off = (label[0] - a[0]) * -y + (label[1] - a[1]) * x;
    p = [a[0] - y * off, a[1] + x * off];
    q = [b[0] - y * off, b[1] + x * off];
  }
  const along: Pt = [q[0] - p[0], q[1] - p[1]];
  return seg(a, p) + seg(b, q) + seg(p, q) + arrow(p, [-along[0], -along[1]]) + arrow(q, along) + seg([(p[0] + q[0]) / 2, (p[1] + q[1]) / 2], label);
}

export function DimensionLayer({ sketch, toScreen, selected, bad, onPress, onEdit }: {
  sketch: Sketch;
  toScreen: (p: Pt) => Pt;
  selected: readonly string[];
  /** ids the solver reports as contradicting or repeated */
  bad: ReadonlySet<string>;
  onPress: (e: React.PointerEvent, d: SketchDimension) => void;
  onEdit: (d: SketchDimension) => void;
}) {
  return (
    <>
      {sketch.dimensions.map((d) => {
        const color = selected.includes(d.id) ? "#ff9f1c" : bad.has(d.id) ? "#f87171" : "#4ade80";
        const [x, y] = toScreen(labelAt(sketch, d));
        const text = labelText(sketch, d);
        const w = text.length * 7 + 8;
        return (
          <g key={d.id}>
            <path d={lines(sketch, d, toScreen)} fill="none" stroke={color} strokeWidth="1" opacity="0.85" className="pointer-events-none" />
            <g className="cursor-pointer" data-dimension={d.type} onPointerDown={(e) => onPress(e, d)} onDoubleClick={() => onEdit(d)}>
              <rect x={x - w / 2} y={y - 9} width={w} height="18" rx="3" fill="#0b1a33" stroke={color} />
              <text x={x} y={y + 4} textAnchor="middle" fontSize="12" fontWeight="600" fill={color}>{text}</text>
            </g>
          </g>
        );
      })}
    </>
  );
}
