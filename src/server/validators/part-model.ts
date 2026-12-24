/**
 * Validation schemas for the Phase 1 part model (zod). They mirror the database CHECK constraints so that bad data is
 * rejected with a readable message BEFORE it reaches PostgreSQL, and the database still rejects it if a caller
 * bypasses this layer. All lengths are millimetres, see src/server/calc/units.ts.
 */
import { z } from "zod";
import { canonicalSizeOfExtents } from "../calc/plate-orientation";
import { hasAtMostDecimals, roundMm } from "../calc/units";

export const PART_TYPES = ["PLATE", "CONE", "PIPE", "HOT_ROLLED", "FLAT_BAR", "BAR", "ACCESSORY"] as const;
export const PartTypeSchema = z.enum(PART_TYPES);

/** Rolling direction against the canonical LENGTH axis. A missing value (null / undefined) means UNKNOWN — never "no grain". */
export const GrainDirectionSchema = z.enum(["ALONG_LENGTH", "ALONG_WIDTH"]);
export type PartTypeValue = z.infer<typeof PartTypeSchema>;

/** Part types handled by each nesting kind (same rule as the CHECK on nesting_items). */
export const TWO_D_PART_TYPES = ["PLATE", "CONE"] as const;
export const ONE_D_PART_TYPES = ["HOT_ROLLED", "FLAT_BAR", "BAR", "PIPE"] as const;

const MAX_MM = 1_000_000;

/** A strictly positive dimension in mm with at most 3 decimals (DECIMAL(12,3)). */
export const dimensionMm = z
  .number({ error: "must be a number (mm)" })
  .finite()
  .positive("must be greater than 0")
  .max(MAX_MM, "unreasonably large — is it in mm?")
  .refine((v) => hasAtMostDecimals(v, 3), "at most 3 decimals (mm)");

const nonNegativeMm = z.number().finite().min(0).max(MAX_MM).refine((v) => hasAtMostDecimals(v, 3), "at most 3 decimals (mm)");
const areaM2 = z.number().finite().positive().refine((v) => hasAtMostDecimals(v, 6), "at most 6 decimals (m²)");

// ---------------------------------------------------------------------------------------------------------------------
// Dimension conventions
// ---------------------------------------------------------------------------------------------------------------------

/**
 * THE plate size convention: Length is the longest side, Width the shorter one. These two numbers are the canonical SIZE
 * of the plate — not its orientation (orientation lives in the outline geometry and in grainDirection). Every source (DXF
 * bounding box, Excel row, manual entry, nesting) passes through this function, so the same plate always has the same size.
 */
export function normalizePlateDimensions(a: number, b: number): { lengthMm: number; widthMm: number } {
  return { lengthMm: roundMm(Math.max(a, b)), widthMm: roundMm(Math.min(a, b)) };
}

export type FlatBarParse =
  | { ok: true; widthMm: number; thicknessMm: number }
  | { ok: false; error: string };

/**
 * Parses "FB 60x6" / "FB60×6" / "60x6" as WIDTH x THICKNESS. The order is never guessed: a designation whose first
 * number is smaller than the second ("FB 6x60") is rejected with an explanation instead of being silently swapped.
 */
export function parseFlatBarDesignation(text: string): FlatBarParse {
  const m = /^\s*(?:FB\s*)?(\d+(?:[.,]\d+)?)\s*[x×*]\s*(\d+(?:[.,]\d+)?)\s*$/i.exec(text);
  if (!m) return { ok: false, error: `"${text}" is not a flat bar designation like "FB 60x6" (width x thickness)` };
  const widthMm = Number(m[1]!.replace(",", "."));
  const thicknessMm = Number(m[2]!.replace(",", "."));
  if (!(widthMm > 0 && thicknessMm > 0)) return { ok: false, error: "width and thickness must be greater than 0" };
  if (widthMm < thicknessMm) {
    return { ok: false, error: `"${text}": the first number is the WIDTH and must not be smaller than the thickness — write it as "FB ${thicknessMm}x${widthMm}" if that is what you meant` };
  }
  return { ok: true, widthMm, thicknessMm };
}

// ---------------------------------------------------------------------------------------------------------------------
// Linear sections (shared by parts and stock)
// ---------------------------------------------------------------------------------------------------------------------

export const SectionInputSchema = z
  .discriminatedUnion("category", [
    z.object({ category: z.literal("PROFILE"), designation: z.string().trim().min(1), profileFamily: z.enum(["I_BEAM", "H_BEAM", "CHANNEL", "ANGLE", "TEE", "OTHER"]), weightPerMeterKg: z.number().finite().positive(), paintAreaPerMeterM2: z.number().positive().nullish() }),
    z.object({ category: z.literal("BAR"), barShape: z.enum(["ROUND", "SQUARE"]), sizeMm: dimensionMm }),
    z.object({ category: z.literal("FLAT_BAR"), widthMm: dimensionMm, thicknessMm: dimensionMm }),
    z.object({ category: z.literal("PIPE"), pipeShape: z.enum(["ROUND", "SQUARE", "RECTANGULAR"]), outerWidthMm: dimensionMm, outerHeightMm: dimensionMm.nullish(), wallThicknessMm: dimensionMm }),
  ])
  .superRefine((s, ctx) => {
    if (s.category === "FLAT_BAR" && s.widthMm < s.thicknessMm) {
      ctx.addIssue({ code: "custom", path: ["widthMm"], message: "flat bar width must be >= thickness (FB <width>x<thickness>)" });
    }
    if (s.category === "PIPE") {
      const h = s.outerHeightMm ?? undefined;
      if (s.pipeShape === "RECTANGULAR") {
        if (h === undefined) ctx.addIssue({ code: "custom", path: ["outerHeightMm"], message: "rectangular pipe needs outerHeightMm" });
        else if (s.outerWidthMm < h) ctx.addIssue({ code: "custom", path: ["outerWidthMm"], message: "outerWidthMm is the longer outer side (>= outerHeightMm)" });
      } else if (h !== undefined) {
        ctx.addIssue({ code: "custom", path: ["outerHeightMm"], message: "only rectangular pipes have outerHeightMm" });
      }
      const minSide = h === undefined ? s.outerWidthMm : Math.min(s.outerWidthMm, h);
      if (2 * s.wallThicknessMm >= minSide) ctx.addIssue({ code: "custom", path: ["wallThicknessMm"], message: "wall thickness leaves no hollow (2 x wall must be < the smallest outer dimension)" });
    }
  });
export type SectionInput = z.infer<typeof SectionInputSchema>;

// ---------------------------------------------------------------------------------------------------------------------
// Type-specific properties
// ---------------------------------------------------------------------------------------------------------------------

const plateShape = z.object({
  lengthMm: dimensionMm,
  widthMm: dimensionMm,
  thicknessMm: dimensionMm,
  shape: z.enum(["RECTANGLE", "CIRCLE", "TRIANGLE", "TRAPEZOID", "ARC", "CUSTOM"]).default("RECTANGLE"),
  grossAreaM2: areaM2.nullish(),
  cutoutAreaM2: z.number().finite().min(0).refine((v) => hasAtMostDecimals(v, 6), "at most 6 decimals (m²)").default(0),
  /** rolling direction against the canonical Length axis; omitted / null = unknown */
  grainDirection: GrainDirectionSchema.nullish(),
});

function refinePlate(p: Partial<z.infer<typeof plateShape>>, ctx: z.RefinementCtx) {
  if (p.lengthMm !== undefined && p.widthMm !== undefined && p.widthMm > p.lengthMm) {
    ctx.addIssue({ code: "custom", path: ["widthMm"], message: "Length is the longest side: lengthMm must be >= widthMm (use normalizePlateDimensions)" });
  }
  if (p.shape !== undefined) {
    const rect = p.shape === "RECTANGLE";
    if (rect && p.grossAreaM2 != null) ctx.addIssue({ code: "custom", path: ["grossAreaM2"], message: "a RECTANGLE has no gross area (it is length x width)" });
    if (!rect && p.grossAreaM2 == null) ctx.addIssue({ code: "custom", path: ["grossAreaM2"], message: `shape ${p.shape} needs grossAreaM2` });
  }
  if (p.lengthMm !== undefined && p.widthMm !== undefined && p.grossAreaM2 != null && p.grossAreaM2 > (p.lengthMm * p.widthMm) / 1e6 + 1e-6) {
    ctx.addIssue({ code: "custom", path: ["grossAreaM2"], message: "gross area is larger than the bounding box" });
  }
  if (p.cutoutAreaM2 !== undefined && p.lengthMm !== undefined && p.widthMm !== undefined) {
    const gross = p.grossAreaM2 ?? (p.lengthMm * p.widthMm) / 1e6;
    if (p.cutoutAreaM2 >= gross) ctx.addIssue({ code: "custom", path: ["cutoutAreaM2"], message: "cut-outs remove the whole plate" });
  }
}
export const PlatePropsSchema = plateShape.superRefine(refinePlate);
export const PlatePropsUpdateSchema = plateShape.partial().superRefine(refinePlate);

const coneShape = z.object({ bottomDiameterMm: dimensionMm, topDiameterMm: nonNegativeMm.default(0), heightMm: dimensionMm, thicknessMm: dimensionMm });
function refineCone(c: Partial<z.infer<typeof coneShape>>, ctx: z.RefinementCtx) {
  if (c.bottomDiameterMm !== undefined && c.topDiameterMm !== undefined && c.topDiameterMm >= c.bottomDiameterMm) {
    ctx.addIssue({ code: "custom", path: ["topDiameterMm"], message: "top diameter must be smaller than the bottom diameter (0 = pointed cone)" });
  }
}
export const ConePropsSchema = coneShape.superRefine(refineCone);

export const LinearPropsSchema = z.object({ sectionId: z.string().min(1), sectionCategory: z.enum(["PROFILE", "BAR", "FLAT_BAR", "PIPE"]), lengthMm: dimensionMm });
export const AccessoryPropsSchema = z.object({ standard: z.string().trim().min(1).nullish(), size: z.string().trim().min(1).nullish(), unitWeightKg: z.number().finite().min(0).nullish() });

/** Optional outline geometry. Unknown source data is carried in `extras`, never dropped; shape parameters keep extra keys too. */
const point = z.object({ x: z.number().finite(), y: z.number().finite() });
const ring = z.array(point).min(3);
export const PartGeometrySchema = z
  .object({
    source: z.enum(["SHAPE", "MANUAL", "DXF"]),
    outline: ring,
    holes: z.array(ring).nullish(),
    shapeParams: z.looseObject({ kind: z.enum(["RECTANGLE", "CIRCLE", "TRIANGLE", "TRAPEZOID", "ARC", "CUSTOM"]) }).nullish(),
    extras: z.unknown().nullish(),
    /** bounding-box extents along the outline's OWN axes — source orientation is preserved, so no ordering between them */
    extentXMm: dimensionMm,
    extentYMm: dimensionMm,
    sourceFileId: z.string().nullish(),
    sourceEntityKey: z.string().nullish(),
  })
  .superRefine((g, ctx) => {
    if (g.source === "SHAPE" && !g.shapeParams) ctx.addIssue({ code: "custom", path: ["shapeParams"], message: "source SHAPE needs shapeParams" });
    if (g.source !== "DXF" && g.sourceFileId) ctx.addIssue({ code: "custom", path: ["sourceFileId"], message: "only DXF geometry references a source file" });
  });

// ---------------------------------------------------------------------------------------------------------------------
// Master part
// ---------------------------------------------------------------------------------------------------------------------

const qty = z.number().finite().positive().refine((v) => hasAtMostDecimals(v, 3), "at most 3 decimals");

/**
 * Fields shared by every part. NO defaults live here: this object is also the source of the update schema, and a
 * default on a field the caller did not mention would silently overwrite the stored value.
 */
const baseFields = z.object({
  drawingId: z.string().min(1),
  itemNo: z.number().int().min(1),
  partNumber: z.string().trim().min(1).nullish(),
  description: z.string().trim().min(1, "description is required"),
  quantity: qty,
  unit: z.enum(["PCS", "M", "SET", "KG"]),
  side: z.enum(["INTERNAL", "EXTERNAL", "BOTH"]),
  paintSides: z.union([z.literal(1), z.literal(2)]),
  materialGradeId: z.string().min(1).nullish(),
  buyWeightKg: z.number().finite().min(0).nullish(),
  remark: z.string().nullish(),
  qtyPerAssembly: z.number().int().min(1),
  sourceType: z.enum(["MANUAL", "EXCEL", "CSV", "DXF"]),
  importBatchId: z.string().nullish(),
  sourceKey: z.string().nullish(),
  /** optional outline geometry (PLATE / CONE only) */
  geometry: PartGeometrySchema.nullish(),
});

/** Create: the same fields with their creation defaults. */
const base = baseFields.extend({
  unit: baseFields.shape.unit.default("PCS"),
  side: baseFields.shape.side.default("EXTERNAL"),
  paintSides: baseFields.shape.paintSides.default(2),
  qtyPerAssembly: baseFields.shape.qtyPerAssembly.default(1),
  sourceType: baseFields.shape.sourceType.default("MANUAL"),
});

export const PartCreateSchema = z
  .discriminatedUnion("partType", [
    base.extend({ partType: z.literal("PLATE"), props: PlatePropsSchema }),
    base.extend({ partType: z.literal("CONE"), props: ConePropsSchema }),
    base.extend({ partType: z.literal("HOT_ROLLED"), props: LinearPropsSchema }),
    base.extend({ partType: z.literal("FLAT_BAR"), props: LinearPropsSchema }),
    base.extend({ partType: z.literal("BAR"), props: LinearPropsSchema }),
    base.extend({ partType: z.literal("PIPE"), props: LinearPropsSchema }),
    base.extend({ partType: z.literal("ACCESSORY"), props: AccessoryPropsSchema }),
  ])
  .superRefine((p, ctx) => {
    if (p.partType !== "ACCESSORY" && (p.unit !== "PCS" || !Number.isInteger(p.quantity))) {
      ctx.addIssue({ code: "custom", path: ["quantity"], message: "only accessories may use a unit other than PCS or a fractional quantity" });
    }
    const wanted = { HOT_ROLLED: "PROFILE", FLAT_BAR: "FLAT_BAR", BAR: "BAR", PIPE: "PIPE" } as const;
    if (p.partType in wanted && "sectionCategory" in p.props && p.props.sectionCategory !== wanted[p.partType as keyof typeof wanted]) {
      ctx.addIssue({ code: "custom", path: ["props", "sectionCategory"], message: `${p.partType} parts need a ${wanted[p.partType as keyof typeof wanted]} section` });
    }
    if (p.partType === "PLATE" && p.geometry) {
      const size = canonicalSizeOfExtents(p.geometry.extentXMm, p.geometry.extentYMm);
      if (size.lengthMm !== roundMm(p.props.lengthMm) || size.widthMm !== roundMm(p.props.widthMm)) {
        ctx.addIssue({ code: "custom", path: ["geometry"], message: `the outline's extents (${p.geometry.extentXMm} x ${p.geometry.extentYMm}) give the canonical size ${size.lengthMm} x ${size.widthMm}, but the plate says ${p.props.lengthMm} x ${p.props.widthMm}` });
      }
    }
    if (p.geometry && p.partType !== "PLATE" && p.partType !== "CONE") {
      ctx.addIssue({ code: "custom", path: ["geometry"], message: "only PLATE and CONE parts can carry outline geometry" });
    }
  });
export type PartCreate = z.infer<typeof PartCreateSchema>;

/**
 * Field-level update: the caller names the part's version and sends ONLY the fields that changed. A stale `version`
 * is rejected by the service (UPDATE … WHERE id = ? AND version = ?), see the architecture document §9.
 */
export const PartUpdateSchema = z.object({
  id: z.string().min(1),
  expectedVersion: z.number().int().min(1),
  changes: baseFields
    .omit({ drawingId: true, sourceType: true, importBatchId: true, sourceKey: true, geometry: true })
    .partial()
    .refine((c) => Object.keys(c).length > 0, "no changes given"),
  plate: PlatePropsUpdateSchema.optional(),
});
export type PartUpdate = z.infer<typeof PartUpdateSchema>;

// ---------------------------------------------------------------------------------------------------------------------
// Nesting item
// ---------------------------------------------------------------------------------------------------------------------

export const NestingItemCreateSchema = z
  .object({
    kind: z.enum(["TWO_D", "ONE_D"]),
    workspaceId: z.string().min(1),
    partId: z.string().min(1),
    partType: PartTypeSchema,
    quantity: z.number().int().min(1),
    allowRotation: z.boolean().default(true),
    priority: z.number().int().default(0),
  })
  .superRefine((i, ctx) => {
    const ok = i.kind === "TWO_D" ? (TWO_D_PART_TYPES as readonly string[]).includes(i.partType) : (ONE_D_PART_TYPES as readonly string[]).includes(i.partType);
    if (!ok) ctx.addIssue({ code: "custom", path: ["partType"], message: `${i.partType} parts cannot be nested in a ${i.kind === "TWO_D" ? "2D" : "1D"} workspace` });
  });
