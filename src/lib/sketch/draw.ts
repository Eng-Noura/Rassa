// Drawing as in a CAD program: a line drawn level or upright gets that relation by itself, and a size typed while
// drawing becomes a driving dimension. Anything that would repeat or contradict what is there is left out. Pure apart
// from the solver object.
import type { Pt } from "@/features/nesting/segmentation/types";
import { dimensionFor, withValue } from "./dimension";
import { addCircle, addLine, addRectangle, corners3, newId, pointAt, type Edit } from "./edit";
import type { Sketch, SketchConstraint, SketchDimension } from "./model";
import { solveSketch, type Gcs } from "./solve";

export type Shape = "line" | "rectangle" | "circle";

/** `next` if the solver accepts it without a repeated or contradicting rule, else `before`. */
function ifClean(solver: Gcs, before: Sketch, next: Sketch): Sketch {
  const { report, sketch } = solveSketch(solver, next);
  return report.solved && !report.conflicting.length && !report.redundant.length ? sketch : before;
}

/** A dimension between the picked items with the given (or drawn) value, `gap` mm away from them. */
function dimensioned(solver: Gcs, s: Sketch, picks: string[], place: Pt, typed: number): Sketch {
  const made = dimensionFor(s, picks, place);
  if (!made.ok) return s;
  const set = withValue(s, made.dimension, typed);
  return set.ok ? ifClean(solver, s, { ...s, dimensions: [...s.dimensions, set.dimension as SketchDimension] }) : s;
}

export function addDrawnLine(solver: Gcs, s: Sketch, from: Pt, to: Pt, typed?: number, gap = 50): Edit {
  const made = addLine(s, from, to);
  if (!made.ok) return made;
  let out = made.sketch;
  const line = out.entities.at(-1)!;
  if (line.type !== "line") return made;
  const level = Math.abs(to[1] - from[1]) <= 1e-9, upright = Math.abs(to[0] - from[0]) <= 1e-9;
  if (level || upright) {
    const rule: SketchConstraint = { id: newId(out, "k"), type: level ? "horizontal" : "vertical", a: line.a, b: line.b };
    out = ifClean(solver, out, { ...out, constraints: [...out.constraints, rule] });
  }
  if (typed) {
    const len = Math.hypot(to[0] - from[0], to[1] - from[1]);
    const middle: Pt = [(from[0] + to[0]) / 2 - ((to[1] - from[1]) / len) * gap, (from[1] + to[1]) / 2 + ((to[0] - from[0]) / len) * gap];
    out = dimensioned(solver, out, [line.id], level || upright ? middle : [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2], typed);
  }
  return { ok: true, sketch: out };
}

export function addDrawnRectangle(solver: Gcs, s: Sketch, from: Pt, to: Pt, typed?: [number, number], gap = 50): Edit {
  const made = addRectangle(s, from, to);
  if (!made.ok || !typed) return made;
  const [bottom, , , side] = made.sketch.entities.slice(-4);
  const outX = from[0] + (to[0] > from[0] ? -gap : gap), outY = from[1] + (to[1] > from[1] ? -gap : gap);
  let out = dimensioned(solver, made.sketch, [bottom.id], [(from[0] + to[0]) / 2, outY], typed[0]);
  out = dimensioned(solver, out, [side.id], [outX, (from[1] + to[1]) / 2], typed[1]);
  return { ok: true, sketch: out };
}

/** A rectangle at any slope: it stays a rectangle through perpendicular and parallel rules. */
export function addDrawnRectangle3(solver: Gcs, s: Sketch, p: Pt, q: Pt, r: Pt): Edit {
  const corners = corners3(p, q, r);
  const side = (i: number) => Math.hypot(corners[i + 1][0] - corners[i][0], corners[i + 1][1] - corners[i][1]);
  if (side(0) <= 1e-3 || side(1) <= 1e-3) return { ok: false, error: "The rectangle has no area." };
  let out = s;
  const ids = corners.map((c) => { const made = pointAt(out, c); out = made.sketch; return made.id; });
  const lines = ids.map((a, i) => {
    const id = newId(out, "l");
    out = { ...out, entities: [...out.entities, { id, type: "line", a, b: ids[(i + 1) % 4] }] };
    return id;
  });
  const rules = [["perpendicular", 0, 1], ["parallel", 0, 2], ["parallel", 1, 3]] as const;
  for (const [type, i, j] of rules) out = ifClean(solver, out, { ...out, constraints: [...out.constraints, { id: newId(out, "k"), type, first: lines[i], second: lines[j] }] });
  return { ok: true, sketch: out };
}

export function addDrawnCircle(solver: Gcs, s: Sketch, centre: Pt, through: Pt, typed?: number): Edit {
  const made = addCircle(s, centre, through);
  if (!made.ok || !typed) return made;
  const circle = made.sketch.entities.at(-1)!;
  const r = Math.hypot(through[0] - centre[0], through[1] - centre[1]);
  // the typed number is a radius; holes are read as diameters
  return { ok: true, sketch: dimensioned(solver, made.sketch, [circle.id], [centre[0] + r, centre[1] + r], 2 * typed) };
}

/** What was typed at the cursor: "1200" or "1200<30" (line), "1200,600" (rectangle), "75" (circle radius). */
export function readTyped(shape: Shape, text: string, from: Pt, cursor: Pt): { to: Pt; values: number[] } | { error: string } {
  const n = (v: string) => (v.trim() === "" ? NaN : Number(v));
  const sign = (i: 0 | 1) => (cursor[i] < from[i] ? -1 : 1);
  const clean = (v: number) => Number(v.toFixed(6));
  if (shape === "rectangle") {
    const [w, h, extra] = text.split(/[,x*]/).map(n);
    if (!(w > 0 && h > 0) || extra !== undefined) return { error: "Type width,height — for example 1200,600." };
    return { to: [from[0] + sign(0) * w, from[1] + sign(1) * h], values: [w, h] };
  }
  if (shape === "circle") {
    const r = n(text);
    return r > 0 ? { to: [from[0] + r, from[1]], values: [r] } : { error: "Type the radius." };
  }
  const [len, angle, extra] = text.split("<").map(n);
  if (!(len > 0) || Number.isNaN(angle) || extra !== undefined) return { error: "Type a length, or length<angle — for example 1200<30." };
  const a = angle === undefined ? Math.atan2(cursor[1] - from[1], cursor[0] - from[0]) : (angle * Math.PI) / 180;
  return { to: [clean(from[0] + len * Math.cos(a)), clean(from[1] + len * Math.sin(a))], values: [len] };
}
