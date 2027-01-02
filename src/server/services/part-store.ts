// Part List <-> Phase 1 tables. The screens still speak the old shape (metres, `qty`, `material`, `geometry`),
// so rows are written through mapPartInput and read back through toLegacyPart.
import type { Prisma } from "@prisma/client";
import { prisma } from "@/server/db/client";
import { mapPartInput } from "@/server/calc/part-input-map";
import type { SectionInput } from "@/server/validators/part-model";
import { geometryDxfInfo } from "@/server/calc/part-geometry";
import { canonicalDesignation } from "@/server/calc/part-metrics";
import { buildDefaultAreaFormula, computeTakeoffPart, type PartType } from "@/server/calc/takeoff";
import type { TakeoffPartInputData } from "@/server/validators/takeoff";

export const PART_INCLUDE = { plate: true, cone: true, accessory: true, linear: { include: { section: true } }, materialGrade: true, geometry: { include: { sourceFile: true } } } satisfies Prisma.TakeoffPartInclude;
export type PartRow = Prisma.TakeoffPartGetPayload<{ include: typeof PART_INCLUDE }>;

const num = (v: unknown) => (v === null || v === undefined ? 0 : Number(v));
const m = (mm: unknown) => num(mm) / 1000;

export function toLegacyPart(row: PartRow) {
  const { plate, cone, linear, accessory, materialGrade, quantity, partNumber, partType: stored, geometry: outlineRow, ...rest } = row;
  let partType: PartType = "ACCESSORY";
  let geometry: Record<string, unknown> = { unit: "pcs", unitWeightKg: accessory?.unitWeightKg == null ? null : Number(accessory.unitWeightKg) };
  let thicknessMm: number | null = null;
  // a circle / triangle / trapezoid / arc: the shape and the area formula it was saved with
  const shaped = plate ? (outlineRow?.shapeParams as { nestShape?: unknown; elbow?: unknown; branch?: unknown; areaFormula?: string } | null | undefined) : null;
  if (plate) {
    partType = "PLATE";
    thicknessMm = num(plate.thicknessMm);
    const cut = num(plate.cutoutAreaM2);
    geometry = shaped?.branch
      ? { width: m(plate.widthMm), length: m(plate.lengthMm), cutoffFormula: cut > 0 ? String(cut) : null, branch: shaped.branch }
      : shaped?.elbow
      ? { width: m(plate.widthMm), length: m(plate.lengthMm), cutoffFormula: null, elbow: shaped.elbow }
      : shaped?.nestShape
      ? { width: m(plate.widthMm), length: m(plate.lengthMm), cutoffFormula: null, nestShape: shaped.nestShape }
      : { width: m(plate.widthMm), length: m(plate.lengthMm), cutoffFormula: cut > 0 ? String(cut) : null };
  } else if (cone) {
    partType = "CONE";
    thicknessMm = num(cone.thicknessMm);
    const split = (outlineRow?.shapeParams as { coneSplit?: { around: number; along: number } } | null | undefined)?.coneSplit;
    geometry = { d1: m(cone.bottomDiameterMm), d2: m(cone.topDiameterMm), height: m(cone.heightMm), ...(cone.entryMethod && cone.entryBasis ? { entry: { by: cone.entryMethod, basis: cone.entryBasis.toLowerCase(), d1: num(cone.entryD1Mm), d2: num(cone.entryD2Mm), v: num(cone.entryValue), ...(cone.entryCut2Deg != null ? { cut2: num(cone.entryCut2Deg) } : {}), ...(cone.entryOffsetMm != null ? { off: num(cone.entryOffsetMm) } : {}) } } : {}), ...(split ? { around: split.around, along: split.along } : {}) };
  } else if (linear) {
    const s = linear.section;
    if (stored === "PIPE") {
      partType = "PIPE";
      thicknessMm = num(s.wallThicknessMm);
      geometry = { od: m(s.outerWidthMm), length: m(linear.lengthMm) };
    } else if (stored === "FLAT_BAR") {
      partType = "PLATE";
      thicknessMm = num(s.thicknessMm);
      geometry = { width: m(s.widthMm), length: m(linear.lengthMm), nestAs: "1D" };
    } else {
      partType = "HOT_ROLLED";
      geometry = { profile: s.designation, length: m(linear.lengthMm), weightPerMeter: num(s.weightPerMeterKg), paintAreaPerMeter: num(s.paintAreaPerMeterM2) };
    }
  }
  const qty = num(quantity);
  const buyWeightKg = rest.buyWeightKg == null ? null : Number(rest.buyWeightKg);
  const areaFormula = partType === "HOT_ROLLED" || partType === "ACCESSORY" ? null : (shaped?.areaFormula || buildDefaultAreaFormula(partType, geometry));
  const { formulaError: _e, unitArea: _u, ...computed } = computeTakeoffPart({ partType, geometry, qty, thicknessMm, paintSides: rest.paintSides, areaFormula, buyWeightKg });
  return {
    ...rest, partType, geometry, thicknessMm, areaFormula, qty, posNo: partNumber, material: materialGrade?.grade ?? null,
    ...computed, buyWeightKg, nestKind: null, nestPartId: null, dxf: geometryDxfInfo(outlineRow),
  };
}

export async function findLegacyParts(where: Prisma.TakeoffPartWhereInput) {
  const rows = await prisma.takeoffPart.findMany({ where, include: PART_INCLUDE, orderBy: { itemNo: "asc" } });
  return rows.map(toLegacyPart);
}

async function gradeId(name: string | null) {
  const grade = name?.trim();
  if (!grade) return null;
  const material = /^(AISI\s*)?3\d\d/i.test(grade) ? "Stainless steel" : "Carbon steel";
  const row = await prisma.materialGrade.upsert({ where: { material_grade: { material, grade } }, update: {}, create: { material, grade } });
  return row.id;
}

/** The nested props to create for one input, plus its plain columns. */
export async function partData(input: TakeoffPartInputData) {
  const mapped = mapPartInput(input);
  const { drawingId: _d, qtyPerAssembly: _q, ...common } = mapped.common;
  let props: Pick<Prisma.TakeoffPartUncheckedCreateInput, "plate" | "cone" | "linear" | "accessory" | "geometry">;
  if ("section" in mapped) {
    const s = mapped.section as SectionInput;
    const { category, ...spec } = s;
    const designation = canonicalDesignation((s.category === "PIPE" ? { ...s, shape: s.pipeShape } : s) as Parameters<typeof canonicalDesignation>[0]);
    const section = await prisma.linearSection.upsert({
      where: { category_designation: { category, designation } },
      update: {},
      create: { ...(spec as object), category, designation },
    });
    // the section relation also fixes sectionCategory; partType comes from the parent part
    props = { linear: { create: { sectionId: section.id, sectionCategory: category, lengthMm: (mapped.props as { lengthMm: number }).lengthMm } as never } };
  } else if (mapped.partType === "PLATE") {
    props = { plate: { create: mapped.props } };
    if ("geometry" in mapped && mapped.geometry) props.geometry = { create: mapped.geometry };
  }
  else if (mapped.partType === "CONE") {
    props = { cone: { create: mapped.props } };
    if ("geometry" in mapped && mapped.geometry) props.geometry = { create: mapped.geometry };
  }
  else props = { accessory: { create: mapped.props } };
  return { ...common, partType: mapped.partType, materialGradeId: await gradeId(mapped.materialName), props };
}
