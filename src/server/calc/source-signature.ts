// One stamp of everything a segmentation or nest result was computed from: exact shape, thickness and material.
// Quantity is deliberately left out (it does not change any cut). A different stamp means "outdated".
import { createHash } from "node:crypto";
import { normalizeRegion } from "@/features/nesting/segmentation/geometry";
import type { Loop, Region } from "@/features/nesting/segmentation/types";

const fix = (v: number) => (Math.round(v * 1e4) / 1e4 || 0).toFixed(4);

/** The same loop written from another starting edge gives the same text. */
function loopKey(loop: Loop): string {
  const edges = loop.map((e) => [...e.a, ...e.b, ...(e.arc ? [...e.arc.c, e.arc.r, e.arc.sweep] : [])].map(fix).join(","));
  return edges.map((_, i) => [...edges.slice(i), ...edges.slice(0, i)].join(";")).sort()[0];
}

export function sourceSignature(input: { region: Region; thicknessMm: number; materialGradeId: string | null }): string {
  const region = normalizeRegion(input.region);
  const text = [loopKey(region.outer), ...region.holes.map(loopKey).sort(), fix(input.thicknessMm), input.materialGradeId ?? ""].join("|");
  return createHash("sha256").update(text).digest("hex");
}
