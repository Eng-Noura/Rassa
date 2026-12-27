// Part List DXF on the Phase 1 model: the outline lives in part_geometries, the file in source_files. Pure.
import type { PartDxfInfo } from "./part-dxf";

/** How far a DXF may be from the typed plate size (rounding in CAD files). */
const TOLERANCE_MM = 1;
const r3 = (v: number) => Math.round(v * 1000) / 1000;

/**
 * The extents to store for a plate, or null when the outline is not the size of the plate. The database requires the
 * longer / shorter extent to equal the plate's length / width exactly, so the plate's own numbers are returned,
 * in the outline's orientation.
 */
export function plateExtents(bboxX: number, bboxY: number, lengthMm: number, widthMm: number) {
  const fits = Math.abs(Math.max(bboxX, bboxY) - lengthMm) <= TOLERANCE_MM && Math.abs(Math.min(bboxX, bboxY) - widthMm) <= TOLERANCE_MM;
  if (!fits) return null;
  return bboxX >= bboxY ? { extentXMm: lengthMm, extentYMm: widthMm } : { extentXMm: widthMm, extentYMm: lengthMm };
}

/** Does a stored outline still belong to a plate of this size? (after an edit) */
export function sameSize(extentX: number, extentY: number, lengthMm: number, widthMm: number): boolean {
  return r3(Math.max(extentX, extentY)) === r3(lengthMm) && r3(Math.min(extentX, extentY)) === r3(widthMm);
}

interface GeometryRow {
  extentXMm: unknown;
  extentYMm: unknown;
  holes: unknown;
  sourceFile: { fileName: string; storagePath: string; parseReport: unknown } | null;
}

/** The `dxf` object the screens expect; null when the part has no DXF file. */
export function geometryDxfInfo(g: GeometryRow | null | undefined): PartDxfInfo | null {
  if (!g?.sourceFile) return null;
  const report = (g.sourceFile.parseReport ?? {}) as { unitsDetected?: string; unitsWarning?: string | null; areaSqm?: number | null };
  return {
    fileName: g.sourceFile.fileName,
    filePath: g.sourceFile.storagePath,
    valid: true, // an invalid file is refused at upload
    errorMessage: null,
    unitsDetected: report.unitsDetected ?? null,
    unitsWarning: report.unitsWarning ?? null,
    areaSqm: report.areaSqm ?? null,
    bboxWidthMm: Number(g.extentXMm),
    bboxHeightMm: Number(g.extentYMm),
    outerContourCount: 1,
    holeCount: Array.isArray(g.holes) ? g.holes.length : 0,
  };
}
