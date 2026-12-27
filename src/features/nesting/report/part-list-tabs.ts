import type { TakeoffDrawingRow, TakeoffPartRow } from "@/features/takeoff/types";
import { assemblyLabels, type Lists } from "@/features/takeoff/parts-export";
import { round } from "./excel-common";
import type { AccessoryPart, BarPart, PlatePart } from "./report-model";
import type { Piece1D } from "../nest-boost-1d/engine";
import { isBarPlate, partTo1DPiece } from "../part-routing";
import { areaPerMeterOf, normalizeBarKind, weightPerMeterOf } from "./profile-weight";

/** The project's Part List, as the report needs it: every drawing with its parts + the assembly / scope / work-order lists. */
export interface PartListInput {
  drawings: TakeoffDrawingRow[];
  lists: Lists | null;
}

const n = (v: unknown): number => {
  const x = typeof v === "number" ? v : Number(v);
  return Number.isFinite(x) ? x : 0;
};
const g = (p: TakeoffPartRow) => (p.geometry ?? {}) as Record<string, unknown>;
/** metres -> whole millimetres (null when the size is not filled in) */
const mm = (m: unknown): number | null => (n(m) > 0 ? Math.round(n(m) * 1000) : null);
const dash = (v: string | null | undefined) => (v && v.trim() ? v.trim() : "—");

interface Ctx {
  label: Map<string, string>;
  order: Map<string, number>;
  scope: (p: TakeoffPartRow) => string;
  wo: (p: TakeoffPartRow) => string;
  drawing: Map<string, string>;
}

function context(input: PartListInput): Ctx {
  const { label, order } = assemblyLabels(input.lists);
  const drawing = new Map<string, string>();
  for (const d of input.drawings) for (const p of d.parts) drawing.set(p.id, d.drawingNumber);
  return {
    label, order, drawing,
    scope: (p) => (p.scopeId ? dash(input.lists?.scopes.find((s) => s.id === p.scopeId)?.description) : "—"),
    wo: (p) => {
      const w = p.workOrderGroupId ? input.lists?.workOrders.find((x) => x.id === p.workOrderGroupId) : null;
      return w ? `${w.code}${w.name ? ` — ${w.name}` : ""}` : "—";
    },
  };
}

/** Parts of the given types, in assembly order, then POS, then item number. */
function select(input: PartListInput, ctx: Ctx, types: TakeoffPartRow["partType"][], bars: "only" | "none" | "any" = "any"): TakeoffPartRow[] {
  const all = input.drawings.flatMap((d) => d.parts).filter((p) => types.includes(p.partType) && (bars === "any" || (bars === "only") === isBarPlate(p)));
  const pos = (p: TakeoffPartRow) => p.posNo ?? "";
  return all.sort(
    (a, b) =>
      (ctx.order.get(a.groupId ?? "") ?? 1e9) - (ctx.order.get(b.groupId ?? "") ?? 1e9) ||
      pos(a).localeCompare(pos(b), undefined, { numeric: true }) ||
      a.itemNo - b.itemNo,
  );
}

/** The Part List as report rows: what is cut from sheet, and what is cut from bars. */
export function partListRows(input: PartListInput, nestPieces: Piece1D[] = [], maps?: { weightPerMeter: Record<string, number>; areaPerMeter: Record<string, number> }): { plates: PlatePart[]; bars: BarPart[]; accessories: AccessoryPart[] } {
  const ctx = context(input);
  const common = (p: TakeoffPartRow) => ({
    assembly: p.groupId ? ctx.label.get(p.groupId) ?? "—" : "—", pos: dash(p.posNo), description: dash(p.description),
    material: dash(p.material), qtyPerAsm: n(p.qtyPerAssembly), qty: n(p.qty), scope: ctx.scope(p), workOrder: ctx.wo(p), remark: dash(p.remark),
  });
  const plates: PlatePart[] = select(input, ctx, ["PLATE", "CONE"], "none").map((p) => {
    const geo = g(p);
    const cone = p.partType === "CONE";
    return {
      ...common(p), shape: cone ? "Cone" : geo.cutoffFormula ? "Plate (cut-out)" : "Plate", thk: n(p.thicknessMm),
      length: cone ? null : mm(geo.length), width: cone ? null : mm(geo.width), areaEach: n(p.qty) > 0 ? n(p.totalArea) / n(p.qty) : 0,
      paintSides: n(p.totalArea) > 0 && n(p.paintAreaSqm) > 0 ? round(n(p.paintAreaSqm) / n(p.totalArea), 3) : n(p.paintSides),
    };
  });
  const parts = [...select(input, ctx, ["HOT_ROLLED", "PIPE"]), ...select(input, ctx, ["PLATE"], "only")];
  const bars: BarPart[] = parts.map((p) => {
    const geo = g(p);
    // the same profile name the 1D nest uses, so the cost sheet can add the lengths up with SUMIFS
    const res = partTo1DPiece(p);
    const piece = "piece" in res ? res.piece : null;
    const totalLen = n(geo.length) * n(p.qty);
    const area = p.partType === "PIPE" ? n(p.totalArea) : n(p.paintAreaSqm);
    return {
      ...common(p), type: p.partType === "PIPE" ? "Pipe" : { FLAT_BAR: "Flat bar", BAR: "Bar", PIPE: "Pipe", HOT_ROLLED: "Hot rolled" }[piece?.partType ?? "HOT_ROLLED"],
      profile: dash(piece?.profile), length: Math.round(n(geo.length) * 1000),
      kgm: totalLen > 0 ? round(n(p.weightKg) / totalLen, 4) : null, paintPerM: totalLen > 0 ? round(area / totalLen, 4) : null,
    };
  });
  // pieces typed straight into the 1D nest (not sent from the Part List) would otherwise be missing from the report
  const inList = new Set(parts.map((p) => p.id));
  for (const x of nestPieces) {
    if ((x.partId && inList.has(x.partId)) || !(x.length > 0 && x.qty > 0)) continue;
    const kind = normalizeBarKind(x.partType);
    bars.push({
      assembly: "— (1D nest only)", pos: "—", description: dash(x.name), type: { FLAT_BAR: "Flat bar", BAR: "Bar", PIPE: "Pipe", HOT_ROLLED: "Hot rolled" }[kind],
      material: dash(x.material), profile: dash(x.profile), length: Math.round(x.length), qtyPerAsm: 0, qty: x.qty,
      kgm: weightPerMeterOf(kind, x.profile, maps?.weightPerMeter), paintPerM: areaPerMeterOf(kind, x.profile, maps?.areaPerMeter),
      scope: "—", workOrder: "—", remark: "Typed in the 1D nest, not in the Part List",
    });
  }
  const accessories: AccessoryPart[] = select(input, ctx, ["ACCESSORY"]).map((p) => {
    const geo = g(p);
    return { ...common(p), unit: typeof geo.unit === "string" && geo.unit.trim() ? geo.unit.trim() : "pcs", unitKg: n(geo.unitWeightKg) > 0 ? n(geo.unitWeightKg) : null };
  });
  return { plates, bars, accessories };
}

/**
 * kg/m and surface m²/m of the sections in the Part List, by profile name — so the nest reports can weigh and measure
 * the bars even for profiles that are not in the built-in table.
 */
export function profileMaps(input: PartListInput | null | undefined): { weightPerMeter: Record<string, number>; areaPerMeter: Record<string, number> } {
  const weightPerMeter: Record<string, number> = {};
  const areaPerMeter: Record<string, number> = {};
  for (const d of input?.drawings ?? []) {
    for (const p of d.parts) {
      if (p.partType !== "HOT_ROLLED") continue;
      const geo = g(p);
      const profile = typeof geo.profile === "string" ? geo.profile.trim() : "";
      if (!profile) continue;
      if (n(geo.weightPerMeter) > 0 && !(profile in weightPerMeter)) weightPerMeter[profile] = n(geo.weightPerMeter);
      if (n(geo.paintAreaPerMeter) > 0 && !(profile in areaPerMeter)) areaPerMeter[profile] = n(geo.paintAreaPerMeter);
    }
  }
  return { weightPerMeter, areaPerMeter };
}

