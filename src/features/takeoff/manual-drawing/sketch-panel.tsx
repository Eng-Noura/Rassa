"use client";
// Status, preview and measured size of the sketch.
import { derived } from "@/lib/geometry/exact-geometry";
import { ORIGIN, type Sketch } from "@/lib/sketch/model";
import type { Solved } from "@/lib/sketch/solve";
import type { SketchStatus } from "@/lib/sketch/status";

const STATUS: Record<SketchStatus, [string, string]> = {
  UNDER_DEFINED: ["Under Defined", "text-blue-600 dark:text-blue-300"],
  FULLY_DEFINED: ["Fully Defined", "text-green-700 dark:text-green-400"],
  OVER_DEFINED: ["Over Defined", "text-red-600 dark:text-red-400"],
  INVALID: ["Invalid", "text-red-600 dark:text-red-400"],
};

/** The profile check's message without the sketch's internal ids. */
const plain = (problem: string) => {
  const text = problem.replace(/^[a-z]+\d+: /, "").replace(/ at point \S+$/, "");
  return text.charAt(0).toUpperCase() + text.slice(1) + ".";
};

function explain(sketch: Sketch, solved: Solved): string {
  const { status, report, profile } = solved;
  if (status === "OVER_DEFINED") return "Delete one of the red dimensions or constraint marks, or undo.";
  if (status === "INVALID") return profile.ok ? "The constraints cannot be satisfied. Undo the last change." : plain(profile.problems[0]);
  if (status === "FULLY_DEFINED") return "Every size and position is fixed.";
  const tied = sketch.entities.some((e) => (e.type === "line" ? [e.a, e.b] : e.type === "circle" ? [e.c] : [e.c, e.a, e.b]).includes(ORIGIN))
    || sketch.constraints.some((c) => "a" in c && (c.a === ORIGIN || c.b === ORIGIN))
    || sketch.dimensions.some((d) => "a" in d && (d.a === ORIGIN || d.b === ORIGIN));
  const n = report.degreesOfFreedom;
  return `${n} ${n === 1 ? "degree" : "degrees"} of freedom left. ${tied ? "Add dimensions or constraints." : "Nothing is tied to the origin (white square) yet."}`;
}

const card = "overflow-hidden rounded-lg border border-border p-2";
const title = "mb-1 text-xs font-semibold";

export function SketchPanel({ sketch, solved }: { sketch: Sketch; solved: Solved | null }) {
  const drawn = sketch.entities.length > 0 && solved;
  const shape = drawn && solved.profile.ok ? derived(solved.profile.region) : null;
  const length = shape?.extentXMm ?? 0, height = shape?.extentYMm ?? 0;
  const pad = Math.max(length, height) * 0.04;
  const left = shape ? Math.min(...shape.outline.map((p) => p.x)) : 0;
  const top = shape ? Math.max(...shape.outline.map((p) => p.y)) : 0;
  const path = shape ? [shape.outline, ...shape.holes].map((ring) => "M" + ring.map((p) => `${p.x - left} ${top - p.y}`).join("L") + "Z").join("") : "";
  const sizes: [string, string][] = [
    ["Length (X)", shape ? `${length} mm` : "—"],
    ["Height (Y)", shape ? `${height} mm` : "—"],
    ["Net area", shape ? `${Number((shape.areaM2 * 1e6).toFixed(2))} mm²` : "—"],
  ];
  return (
    <div className="grid content-start gap-2 sm:grid-cols-3 lg:grid-cols-1">
      <section className={`${card} h-32`} aria-label="Sketch status" aria-live="polite">
        <h3 className={title}>Sketch Status</h3>
        {drawn ? (
          <>
            <p className={`text-sm font-bold ${STATUS[solved.status][1]}`}>{STATUS[solved.status][0]}</p>
            <p className="mt-1 text-xs text-muted-foreground">{explain(sketch, solved)}</p>
          </>
        ) : <p className="text-xs text-muted-foreground">Nothing drawn yet.</p>}
      </section>
      <section className={`${card} h-32 lg:h-48`} aria-label="Preview">
        <h3 className={title}>Preview</h3>
        {shape ? (
          <svg className="h-20 w-full lg:h-36" viewBox={`${-pad} ${-pad} ${length + 2 * pad} ${height + 2 * pad}`} role="img" aria-label="Part preview">
            <path d={path} fillRule="evenodd" className="fill-slate-400/60 stroke-slate-600 dark:stroke-slate-300" vectorEffect="non-scaling-stroke" />
          </svg>
        ) : <p className="text-xs text-muted-foreground">Shown once the outline is closed.</p>}
      </section>
      <section className={`${card} h-32`} aria-label="Measured size">
        <h3 className={title}>Dimensions</h3>
        <dl className="space-y-1 text-xs">
          {sizes.map(([k, v]) => (
            <div key={k} className="flex justify-between gap-2"><dt className="text-muted-foreground">{k}</dt><dd className="font-medium tabular-nums">{v}</dd></div>
          ))}
        </dl>
      </section>
    </div>
  );
}
