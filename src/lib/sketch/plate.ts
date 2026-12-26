// The Part List plate for a drawn shape. Takeoff sizes are in metres and Length is the longer side. Pure.
import type { derived } from "@/lib/geometry/exact-geometry";
import { loopAsCircle } from "@/server/calc/dxf-out";

type Shape = Pick<ReturnType<typeof derived>, "outline" | "holes" | "extentXMm" | "extentYMm" | "areaM2">;

/**
 * A drawn circle (with or without one hole at its centre) is also kept as a typed circle, so that 2D Nesting draws it
 * round even when the part has no DXF. The area test rules out polygons whose corners all lie on one circle.
 */
function drawnCircle(shape: Shape) {
  const circle = (loop: Shape["outline"]) => loopAsCircle(loop.map((p): [number, number] => [p.x, p.y]));
  const outer = circle(shape.outline);
  if (!outer || shape.holes.length > 1) return null;
  const inner = shape.holes.length ? circle(shape.holes[0]) : null;
  if (shape.holes.length && (!inner || Math.hypot(inner.cx - outer.cx, inner.cy - outer.cy) > 0.01)) return null;
  const d = shape.extentXMm;
  const hole = inner ? Math.round(inner.r * 2000) / 1000 : 0;
  const exactM2 = (Math.PI * (d * d - hole * hole)) / 4 / 1e6;
  if (Math.abs(exactM2 - shape.areaM2) > exactM2 * 0.001) return null;
  return { kind: "circle" as const, d, ...(hole ? { hole } : {}) };
}

export function drawnPlate(shape: Shape) {
  const length = Math.max(shape.extentXMm, shape.extentYMm) / 1000;
  const width = Math.min(shape.extentXMm, shape.extentYMm) / 1000;
  const nestShape = drawnCircle(shape);
  const cut = nestShape ? 0 : Math.max(0, length * width - shape.areaM2);
  // nestShape: null takes an old circle off a part that was redrawn as something else
  return { length, width, cutoffFormula: cut > 1e-9 ? cut.toFixed(6) : null, nestShape };
}
