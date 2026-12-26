// The Part List plate for a drawn shape. Takeoff sizes are in metres and Length is the longer side. Pure.
import type { derived } from "@/lib/geometry/exact-geometry";

export function drawnPlate(shape: Pick<ReturnType<typeof derived>, "extentXMm" | "extentYMm" | "areaM2">) {
  const length = Math.max(shape.extentXMm, shape.extentYMm) / 1000;
  const width = Math.min(shape.extentXMm, shape.extentYMm) / 1000;
  const cut = Math.max(0, length * width - shape.areaM2);
  return { length, width, cutoffFormula: cut > 1e-9 ? cut.toFixed(6) : null };
}
