import type { TakeoffPartRow } from "@/features/takeoff/types";

type Source = Pick<TakeoffPartRow, "description" | "material" | "thicknessMm" | "qty" | "partType" | "geometry" | "areaFormula" | "dxf">;

/**
 * Stamp of everything a nest row copies from its Part List part. A row whose stamp differs from the part's current
 * one is out of date, and the server never hands it out or stores it (see dropStaleRows).
 */
export const partRev = (p: Source): string =>
  JSON.stringify([p.description, p.material, p.thicknessMm, p.qty, p.partType, p.geometry, p.areaFormula, p.dxf]);
