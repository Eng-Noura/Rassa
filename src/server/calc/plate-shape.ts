// Non-rectangular plates (circle, triangle, trapezoid, arc): the typed shape is kept in PartGeometry (source = SHAPE) with
// its outline, so the Part List can read it back and 2D Nesting can draw it. Pure: no database. Lengths in mm.
import { meanDiameter } from "@/lib/develop/miter";
import { buildManualShape } from "@/features/nesting/nest-boost/engine";
import { cleanNestShape, type NestShape } from "@/features/takeoff/nest-shape";

const KIND = { circle: "CIRCLE", triangle: "TRIANGLE", trapezoid: "TRAPEZOID", arc: "ARC", cylpart: "CUSTOM", cylinder: "CUSTOM", miter: "CUSTOM" } as const;
const round = (v: number, dp: number) => Math.round(v * 10 ** dp) / 10 ** dp;
const rad = (deg: number) => (deg * Math.PI) / 180;

/** Exact area of the outline without its hole, m². */
function grossAreaM2(s: NestShape): number {
  const mm2 =
    s.kind === "circle" ? (Math.PI * s.d ** 2) / 4
    : s.kind === "triangle" ? 0.5 * s.a * s.b * Math.sin(rad(s.angle))
    : s.kind === "trapezoid" ? ((s.a + s.b) / 2) * s.h
    : s.kind === "cylinder" ? Math.PI * s.d * s.h
    : s.kind === "miter" ? Math.PI * meanDiameter(s) * s.len
    : s.kind === "cylpart" ? ((s.h + (s.h2 ?? s.h)) / 2) * s.v // the curve adds on one side of the middle what it takes on the other
    : (s.angle / 360) * Math.PI * ((s.r + s.w) ** 2 - s.r ** 2);
  return mm2 / 1e6;
}

export function plateShapeGeometry(raw: unknown) {
  const shape = cleanNestShape(raw);
  const built = shape && buildManualShape(shape);
  if (!shape || !built || "error" in built) throw new Error("SHAPE_INVALID");
  const points = (ring: [number, number][]) => ring.map(([x, y]) => ({ x: round(x, 3), y: round(y, 3) }));
  const outline = points(built.outer);
  const extent = (k: "x" | "y") => round(Math.max(...outline.map((p) => p[k])) - Math.min(...outline.map((p) => p[k])), 3);
  return {
    nestShape: shape,
    kind: KIND[shape.kind],
    outline,
    holes: built.holes.map(points),
    extentXMm: extent("x"),
    extentYMm: extent("y"),
    grossAreaM2: grossAreaM2(shape),
    holeAreaM2: shape.hole ? (Math.PI * shape.hole ** 2) / 4 / 1e6 : 0,
  };
}

interface PlateInput { width: number; length: number; cutoffFormula?: string | null; nestShape?: unknown; nestAs?: string | null }

/**
 * What an edit does to the stored shape. The same size, area formula and no new cut-out keep it (even when the form did
 * not send it back). Changing one of them by hand turns the plate into a plain one. A different shape replaces it.
 * `nestShape: null` (not just missing) means the person picked Rectangle: the old outline goes even at the same size.
 */
export function shapeAfterEdit(
  next: { geometry: PlateInput; areaFormula?: string | null },
  stored: { geometry: PlateInput; areaFormula: string | null },
): unknown {
  const old = cleanNestShape(stored.geometry.nestShape);
  if (next.geometry.nestShape === null) return null;
  const sent = cleanNestShape(next.geometry.nestShape);
  if (!old || (sent && JSON.stringify(sent) !== JSON.stringify(old))) return next.geometry.nestShape ?? null;
  const text = (f?: string | null) => (f ?? "").replace(/\s+/g, "");
  const near = (a: number, b: number) => Math.abs(a - b) <= 0.0005; // m
  const unchanged =
    near(next.geometry.width, stored.geometry.width) && near(next.geometry.length, stored.geometry.length) &&
    (!text(next.areaFormula) || text(next.areaFormula) === text(stored.areaFormula)) && !next.geometry.cutoffFormula?.trim();
  return unchanged ? old : null;
}
