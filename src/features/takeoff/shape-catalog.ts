// The shapes the Add Part library offers. Only shapes that can really be added are listed: no placeholder cards.
import type { ShapeName } from "./parts-excel";

export type CategoryId = "basic" | "cylinders" | "cones" | "branches" | "elbows";

/** An elbow is several plates, so it is not one of the By Dimensions shapes. */
export type LibraryKey = ShapeName | "Elbow" | "Branch";

export const CATEGORIES: { id: CategoryId; label: string }[] = [
  { id: "basic", label: "Basic shapes" },
  { id: "cylinders", label: "Cylinders" },
  { id: "cones", label: "Cones" },
  { id: "branches", label: "Branches" },
  { id: "elbows", label: "Elbows" },
];

export interface LibraryShape { shape: LibraryKey; label: string; category: CategoryId; keywords: string }

export const LIBRARY: LibraryShape[] = [
  { shape: "Rectangle", label: "Rectangle", category: "basic", keywords: "plate square flat bar" },
  { shape: "Triangle", label: "Triangle", category: "basic", keywords: "gusset" },
  { shape: "Trapezoid", label: "Trapezoid", category: "basic", keywords: "taper" },
  { shape: "Circle", label: "Circle", category: "basic", keywords: "disc round flange flat end cap" },
  { shape: "Arc", label: "Arc", category: "basic", keywords: "ring sector curved strip" },
  { shape: "Cylinder", label: "Cylinder", category: "cylinders", keywords: "shell tube rolled" },
  { shape: "Cylinder part", label: "Cylinder part", category: "cylinders", keywords: "curved half segment rolled" },
  { shape: "Mitred cylinder", label: "Cylinder / pipe, cut ends", category: "cylinders", keywords: "mitre miter mitred pipe slope cut end" },
  { shape: "Cone", label: "Cone", category: "cones", keywords: "frustum truncated reducer conical end" },
  { shape: "Branch", label: "Branch", category: "branches", keywords: "tee wye lateral inclined nozzle saddle pipe intersection" },
  { shape: "Elbow", label: "Elbow", category: "elbows", keywords: "segmented bend gore lobster back duct pipe" },
];

/** A search looks in every category; without one, only the chosen category is listed. */
export function libraryShapes(category: CategoryId, query: string): LibraryShape[] {
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return LIBRARY.filter((s) => s.category === category);
  return LIBRARY.filter((s) => words.every((w) => `${s.label} ${s.keywords}`.toLowerCase().includes(w)));
}

export const categoryOf = (shape: string): CategoryId => LIBRARY.find((s) => s.shape === shape)?.category ?? "basic";
