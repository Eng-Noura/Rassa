/**
 * Maps the Part List form payload (lengths in METRES, thickness in mm) to the Phase 1 part model (all mm).
 * Pure: the caller resolves `materialName` to a MaterialGrade and `section` to a LinearSection row.
 */
import { conePieces, isSplit } from "@/lib/develop/cone";
import { elbowPlate } from "@/lib/develop/elbow";
import { branchPieces, branchSpec } from "@/lib/develop/branch";
import type { TakeoffPartInputData } from "../validators/takeoff";
import { normalizePlateDimensions, type SectionInput } from "../validators/part-model";
import { evalFormula } from "./formula";
import { plateShapeGeometry } from "./plate-shape";
import { mToMm, roundAreaM2 } from "./units";

type Family = "I_BEAM" | "H_BEAM" | "CHANNEL" | "ANGLE" | "TEE" | "OTHER";

function profileFamily(designation: string): Family {
  const d = designation.trim().toUpperCase();
  if (/^IP[EN]/.test(d)) return "I_BEAM";
  if (/^HE/.test(d)) return "H_BEAM";
  if (/^UP[NE]/.test(d)) return "CHANNEL";
  if (/^L\s*\d/.test(d)) return "ANGLE";
  if (/^T\s*\d/.test(d)) return "TEE";
  return "OTHER";
}

export function mapPartInput(input: TakeoffPartInputData) {
  const common = {
    drawingId: input.drawingId,
    itemNo: input.itemNo,
    description: input.description,
    partNumber: input.posNo?.trim() || null,
    quantity: input.qty,
    unit: "PCS" as "PCS" | "M" | "SET" | "KG",
    side: input.side,
    paintSides: input.paintSides,
    buyWeightKg: input.buyWeightKg ?? null,
    remark: input.remark?.trim() || null,
    qtyPerAssembly: input.qtyPerAssembly ?? 1,
  };
  const materialName = input.material ?? null;

  // Only plates keep a typed area (as a cut-out from the L x W rectangle). Elsewhere refuse it rather than change the area.
  if (input.partType !== "PLATE" && "areaFormula" in input && input.areaFormula?.trim()) {
    const f = input.areaFormula.replace(/\s/g, "");
    const defaults: Record<string, string> = { CONE: "PI()*((d1+d2)/2)*sqrt(height^2+((d1-d2)/2)^2)", PIPE: "PI()*od*length" };
    if (defaults[input.partType] && f !== defaults[input.partType]) throw new Error("CUSTOM_AREA_FORMULA_NOT_SUPPORTED");
  }

  switch (input.partType) {
    case "PLATE": {
      const g = input.geometry;
      if (g.nestAs === "1D") {
        const section: SectionInput = { category: "FLAT_BAR", widthMm: mToMm(g.width), thicknessMm: input.thicknessMm };
        return { partType: "FLAT_BAR" as const, common, materialName, section, props: { lengthMm: mToMm(g.length) } };
      }
      const vars = { width: g.width, length: g.length, thk: input.thicknessMm, qty: input.qty };
      if (g.branch) {
        const piece = branchPieces(branchSpec(g.branch.form)).find((p) => p.name === g.branch!.piece);
        if (!piece) throw new Error("SHAPE_INVALID");
        const size = normalizePlateDimensions(piece.w, piece.h);
        const gross = roundAreaM2((size.lengthMm * size.widthMm) / 1e6);
        const net = Math.min(gross, roundAreaM2(piece.areaM2));
        const props = { ...size, thicknessMm: input.thicknessMm, shape: "CUSTOM" as const, grossAreaM2: gross, cutoutAreaM2: Math.max(0, roundAreaM2(gross - net)) };
        const loop = (l: [number, number][]) => l.map(([x, y]) => ({ x, y }));
        const geometry = {
          source: "SHAPE" as const, outline: loop(piece.outline), holes: piece.holes.map(loop), extentXMm: piece.w, extentYMm: piece.h,
          shapeParams: { kind: "CUSTOM" as const, branch: g.branch, areaFormula: String(net) },
        };
        return { partType: "PLATE" as const, common, materialName, props, geometry };
      }
      if (g.elbow) {
        const e = elbowPlate({ ...g.elbow, thk: input.thicknessMm });
        const gross = roundAreaM2((e.lengthMm * e.widthMm) / 1e6);
        const size = { lengthMm: e.lengthMm, widthMm: e.widthMm };
        const props = { ...size, thicknessMm: input.thicknessMm, shape: "CUSTOM" as const, grossAreaM2: gross, cutoutAreaM2: Math.max(0, roundAreaM2(gross - e.netAreaM2)) };
        const outline = [{ x: 0, y: 0 }, { x: e.lengthMm, y: 0 }, { x: e.lengthMm, y: e.widthMm }, { x: 0, y: e.widthMm }];
        const geometry = {
          source: "SHAPE" as const, outline, holes: [], extentXMm: e.lengthMm, extentYMm: e.widthMm,
          shapeParams: { kind: "CUSTOM" as const, elbow: g.elbow, areaFormula: String(e.netAreaM2) },
        };
        return { partType: "PLATE" as const, common, materialName, props, geometry };
      }
      if (g.nestShape) {
        const outline = plateShapeGeometry(g.nestShape);
        const size = normalizePlateDimensions(outline.extentXMm, outline.extentYMm);
        const gross = Math.min(roundAreaM2(outline.grossAreaM2), roundAreaM2((size.lengthMm * size.widthMm) / 1e6));
        const formula = input.areaFormula?.trim() || String(roundAreaM2(gross - outline.holeAreaM2));
        const net = evalFormula(formula, vars);
        if (!(net > 0)) throw new Error("SHAPE_INVALID");
        const cutoutAreaM2 = Math.max(0, roundAreaM2(gross - net));
        const props = { ...size, thicknessMm: input.thicknessMm, shape: outline.kind, grossAreaM2: gross, cutoutAreaM2 };
        const geometry = {
          source: "SHAPE" as const, outline: outline.outline, holes: outline.holes, extentXMm: outline.extentXMm, extentYMm: outline.extentYMm,
          shapeParams: { kind: outline.kind, nestShape: outline.nestShape, areaFormula: formula },
        };
        return { partType: "PLATE" as const, common, materialName, props, geometry };
      }
      const cut = g.cutoffFormula?.trim();
      const typed = input.areaFormula?.trim();
      const rectangle = g.width * g.length;
      const net = typed ? evalFormula(typed, vars) : rectangle - (cut ? evalFormula(cut, vars) : 0);
      if (!(net > 0) || net > rectangle + 1e-6) throw new Error("PLATE_AREA_OUTSIDE_RECTANGLE");
      const cutoutAreaM2 = Math.max(0, roundAreaM2(rectangle - net));
      const props = { ...normalizePlateDimensions(mToMm(g.width), mToMm(g.length)), thicknessMm: input.thicknessMm, shape: "RECTANGLE" as const, cutoutAreaM2 };
      return { partType: "PLATE" as const, common, materialName, props };
    }
    case "CONE": {
      const { d1, d2, height } = input.geometry;
      const props = { bottomDiameterMm: mToMm(Math.max(d1, d2)), topDiameterMm: mToMm(Math.min(d1, d2)), heightMm: mToMm(height), thicknessMm: input.thicknessMm, ...(input.geometry.entry ? {
        entryMethod: input.geometry.entry.by, entryBasis: input.geometry.entry.basis.toUpperCase() as "INSIDE" | "OUTSIDE" | "MEAN",
        entryD1Mm: input.geometry.entry.d1, entryD2Mm: input.geometry.entry.d2, entryValue: input.geometry.entry.v, entryCut2Deg: input.geometry.entry.cut2 ?? null, entryOffsetMm: input.geometry.entry.off ?? null,
      } : {}) };
      const { around = 1, along = 1 } = input.geometry;
      if (!isSplit({ around, along })) return { partType: "CONE" as const, common, materialName, props };
      // the outline kept for a split cone is its whole flat pattern; the pieces follow from the sizes and the split
      const [whole] = conePieces({ d1: props.bottomDiameterMm, d2: props.topDiameterMm, h: props.heightMm, around: 1, along: 1 });
      if (!whole) throw new Error("SHAPE_INVALID");
      const geometry = {
        source: "SHAPE" as const, outline: whole.outline.map(([x, y]) => ({ x, y })), holes: [],
        extentXMm: Math.round(whole.w * 1000) / 1000, extentYMm: Math.round(whole.h * 1000) / 1000,
        shapeParams: { kind: "CUSTOM" as const, coneSplit: { around, along } },
      };
      return { partType: "CONE" as const, common, materialName, props, geometry };
    }
    case "PIPE": {
      const section: SectionInput = { category: "PIPE", pipeShape: "ROUND", outerWidthMm: mToMm(input.geometry.od), wallThicknessMm: input.thicknessMm };
      return { partType: "PIPE" as const, common, materialName, section, props: { lengthMm: mToMm(input.geometry.length) } };
    }
    case "HOT_ROLLED": {
      const g = input.geometry;
      const section: SectionInput = { category: "PROFILE", designation: g.profile.trim(), profileFamily: profileFamily(g.profile), weightPerMeterKg: g.weightPerMeter, paintAreaPerMeterM2: g.paintAreaPerMeter || null };
      return { partType: "HOT_ROLLED" as const, common, materialName, section, props: { lengthMm: mToMm(g.length) } };
    }
    case "ACCESSORY":
      return { partType: "ACCESSORY" as const, common, materialName, props: { unitWeightKg: input.geometry.unitWeightKg ?? null } };
  }
}
