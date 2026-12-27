// The shapes the Add Part library offers. Only shapes that can really be added are listed: no placeholder cards.
import type { ShapeName } from "./parts-excel";

export type CategoryId = "basic" | "cylinders" | "cones";

export const CATEGORIES: { id: CategoryId; label: string }[] = [
  { id: "basic", label: "Basic shapes" },
  { id: "cylinders", label: "Cylinders" },
  { id: "cones", label: "Cones" },
];

export interface LibraryShape { shape: ShapeName; label: string; category: CategoryId; keywords: string }

export const LIBRARY: LibraryShape[] = [
  { shape: "Rectangle", label: "Rectangle", category: "basic", keywords: "plate square flat bar" },
  { shape: "Triangle", label: "Triangle", category: "basic", keywords: "gusset" },
  { shape: "Trapezoid", label: "Trapezoid", category: "basic", keywords: "taper" },
  { shape: "Circle", label: "Circle", category: "basic", keywords: "disc round flange flat end cap" },
  { shape: "Arc", label: "Arc", category: "basic", keywords: "ring sector curved strip" },
  { shape: "Cylinder", label: "Cylinder", category: "cylinders", keywords: "shell tube rolled" },
  { shape: "Cylinder part", label: "Cylinder part", category: "cylinders", keywords: "curved half segment rolled" },
  { shape: "Cone", label: "Cone", category: "cones", keywords: "frustum truncated reducer conical end" },
];

/** A search looks in every category; without one, only the chosen category is listed. */
export function libraryShapes(category: CategoryId, query: string): LibraryShape[] {
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return LIBRARY.filter((s) => s.category === category);
  return LIBRARY.filter((s) => words.every((w) => `${s.label} ${s.keywords}`.toLowerCase().includes(w)));
}

export const categoryOf = (shape: string): CategoryId => LIBRARY.find((s) => s.shape === shape)?.category ?? "basic";
