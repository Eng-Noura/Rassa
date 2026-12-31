// What the Add Part window lists, in the order of the approved design. An item without `shapes` / `open` is not built yet:
// it is shown disabled and can never add a part.
import type { LibraryKey } from "./shape-catalog";
import type { Thumb } from "./shape-3d";

export type OneD = "profile" | "rod" | "flatbar" | "bar" | "pipe";
export interface MenuItem { id: string; label: string; thumb?: Thumb; shapes?: LibraryKey[]; /** built, but switched off for now */ soon?: boolean; open?: OneD }

export const BASIC: LibraryKey[] = ["Rectangle", "Triangle", "Trapezoid", "Circle", "Arc", "Cone", "Cylinder"];

export const LINEAR: MenuItem[] = [
  { id: "profile", label: "Profiles", open: "profile" }, { id: "rod", label: "Rods", open: "rod" }, { id: "flatbar", label: "Flat Bars", open: "flatbar" },
  { id: "bar", label: "Bars", open: "bar" }, { id: "pipe", label: "Pipes", open: "pipe" },
];

export const SHEET_METAL: (MenuItem & { thumb: Thumb; card: string })[] = [
  { id: "cones", label: "Cones", card: "Cone", thumb: "cone", shapes: ["Cone"] },
  { id: "cylinders", label: "Cylinders", card: "Cylinder", thumb: "cylinder", shapes: ["Cylinder", "Cylinder part"] },
  { id: "branches", label: "Branches", card: "Branch", thumb: "branch", shapes: ["Branch"], soon: true },
  { id: "elbows", label: "Elbows", card: "Elbow", thumb: "elbow", shapes: ["Elbow"], soon: true },
  { id: "transitions", label: "Transitions", card: "Transition", thumb: "transition" },
  { id: "bends", label: "Segmented Bends", card: "Segmented Bend", thumb: "bend" },
  { id: "breeches", label: "Breeches", card: "Breeches", thumb: "breeches" },
  { id: "pipecut", label: "Pipes Cut by a Plate", card: "Pipe Cut by a Plate", thumb: "pipecut" },
  { id: "caps", label: "Vessel End Caps", card: "Vessel End Caps", thumb: "cap", shapes: ["Circle", "Cone"] },
  { id: "duct1", label: "Rectangular Ducting 1", card: "Rectangular Ducting 1", thumb: "duct1" },
  { id: "duct2", label: "Rectangular Ducting 2", card: "Rectangular Ducting 2", thumb: "duct2" },
  { id: "helicals", label: "Helicals and Augers", card: "Helicals & Augers", thumb: "helical" },
  { id: "prisms", label: "Prisms and Pyramids", card: "Prisms & Pyramids", thumb: "pyramid" },
  { id: "chutes", label: "Rectangular Chutes", card: "Rectangular Chutes", thumb: "chute" },
  { id: "other", label: "Other Shapes and Tools", card: "Other Shapes & Tools", thumb: "other" },
];

/** not to be picked for a new part, wherever it is listed */
export const SOON_SHAPES: LibraryKey[] = SHEET_METAL.flatMap((i) => (i.soon ? i.shapes ?? [] : []));

export interface Stored { name: string; shape: LibraryKey; values: Record<string, unknown> }
