import ExcelJS from "exceljs";
import { notes1D, rawRows1D, type Report1DInput } from "./report-1d";
import { notes2D, rawRows2D, type Report2DInput } from "./report-2d";
import { workbookToBlob, stamp } from "./excel-common";
import { partListRows, profileMaps, type PartListInput } from "./part-list-tabs";
import type { RawRow } from "./raw-material";
import { buildModel, COST, OVERVIEW, PARTS, PRICES, type BarStock, type PlateStock, type Sheet } from "./report-model";

export interface CombinedInput {
  projectName?: string;
  /** The project's Part List (drawings + assemblies / scopes / work orders). */
  partList?: PartListInput | null;
  /** Plates (2D) — omit if nothing was nested in 2D. */
  d2?: Report2DInput | null;
  /** Bars / pipes / profiles (1D) — omit if nothing was nested in 1D. */
  d1?: Report1DInput | null;
}

/** The three tabs of the project report, in this order. */
export const REPORT_TABS = [PARTS, COST, OVERVIEW] as const;

const group = (rows: RawRow[], key: (r: RawRow) => string) => {
  const m = new Map<string, RawRow[]>();
  for (const r of rows) m.set(key(r), [...(m.get(key(r)) ?? []), r]);
  return [...m.values()];
};
const total = (rows: RawRow[], f: (r: RawRow) => number) => rows.reduce((s, r) => s + f(r), 0);
/** Share of the leftover that is worth keeping, weighted by how much was bought. */
const reuse = (rows: RawRow[]) => {
  const amount = (r: RawRow) => r.qty * (r.barLen ?? (r.sw ?? 0) * (r.sh ?? 0));
  const kept = total(rows, (r) => r.reusePct * amount(r)), lost = total(rows, (r) => r.scrapPct * amount(r));
  return kept + lost > 0 ? Math.round((kept / (kept + lost)) * 1000) / 1000 : 0;
};
/** LE per kg from the bar prices typed in the 1D tool (weighted by weight bought); null when none was typed. */
const price = (rows: RawRow[]) => {
  if (!rows.some((r) => r.costPerKg)) return null;
  return total(rows, (r) => (r.costPerKg ?? PRICES.sectionTon / 1000) * (r.buyKg ?? 0)) / total(rows, (r) => r.buyKg ?? 0);
};
const remain = (rows: RawRow[]) => rows.map((r) => r.remain).filter(Boolean).join("; ");

const plateStock = (rows: RawRow[]): PlateStock[] =>
  group(rows, (r) => `${r.th}|${r.material ?? ""}`).map((g) => ({
    thk: g[0].th ?? 0, material: g[0].material ?? "", sizes: g.map((r) => ({ w: r.sw ?? 0, h: r.sh ?? 0, qty: r.qty })),
    usedM2: total(g, (r) => r.usedArea ?? 0), reuseShare: reuse(g), costPerKg: price(g), remain: remain(g),
  }));

const barStock = (rows: RawRow[]): BarStock[] =>
  group(rows, (r) => `${r.profile}|${r.material ?? ""}`).map((g) => {
    const x = g[0], len = x.barLen ?? 0;
    const kgm = x.buyKg != null && x.qty && len ? Math.round((x.buyKg / ((x.qty * len) / 1000)) * 10000) / 10000 : null;
    return {
      profile: x.profile ?? x.source, material: x.material ?? "", lengths: g.map((r) => ({ mm: r.barLen ?? 0, qty: r.qty })),
      usedM: total(g, (r) => r.usedM ?? 0), kgm, reuseShare: reuse(g), costPerKg: price(g), remain: remain(g),
    };
  });

const FILL: Record<string, string> = { head: "FF1F3864", total: "FFFCE4D6", title: "FF333F4F", input: "FFFFFF99", band: "FFD9D9D9" };

function write(wb: ExcelJS.Workbook, sheet: Sheet, color: string) {
  const ws = wb.addWorksheet(sheet.name, { properties: { tabColor: { argb: color } } });
  sheet.widths.forEach((w, i) => (ws.getColumn(i + 1).width = w));
  const thin = { style: "thin" as const, color: { argb: "FFBFBFBF" } };
  for (const [ref, c] of Object.entries(sheet.cells)) {
    const cell = ws.getCell(ref);
    cell.value = c.f ? ({ formula: c.f, result: c.v ?? 0 } as ExcelJS.CellFormulaValue) : c.v;
    if (c.z) cell.numFmt = c.z;
    cell.font = { name: "Arial", size: c.s === "title" ? 16 : 10, bold: c.s === "title" || c.s === "head" || c.s === "total" || c.s === "band", italic: c.s === "note", color: { argb: c.s === "head" || c.s === "title" ? "FFFFFFFF" : c.s === "input" ? "FF0000FF" : "FF000000" } };
    if (c.s && FILL[c.s]) cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: FILL[c.s] } };
    if (c.s !== "title" && c.s !== "note" && c.s !== "band") cell.border = { top: thin, bottom: thin, left: thin, right: thin };
    if (c.s === "head") cell.alignment = { horizontal: "center", vertical: "middle", wrapText: true };
  }
  for (const m of sheet.merges) ws.mergeCells(m);
}

/** THE report of the project: Part list (plates, then bars) → Scrap & cost → Overview, calculated by formulas. */
export async function buildReportCombined(input: CombinedInput): Promise<Blob> {
  const wb = new ExcelJS.Workbook();
  wb.created = new Date();
  const maps = profileMaps(input.partList);
  const wpm = { ...maps.weightPerMeter, ...input.d1?.weightPerMeter };
  const apm = { ...maps.areaPerMeter, ...input.d1?.areaPerMeter };
  const list = partListRows(input.partList ?? { drawings: [], lists: null }, input.d1?.pieces ?? [], { weightPerMeter: wpm, areaPerMeter: apm });
  const raw2 = input.d2 ? rawRows2D(input.d2.result, input.d2.S) : [];
  const raw1 = input.d1 ? rawRows1D(input.d1.result, input.d1.S, wpm, input.d1.sources, apm) : [];
  const bars = barStock(raw1);
  const sheets = buildModel({
    projectName: input.projectName || input.d2?.projectName || "—",
    date: stamp(),
    ...list,
    plateStock: plateStock(raw2),
    barStock: bars,
    notes: [
      ...(input.d2 ? notes2D(input.d2.result) : []),
      ...(input.d1 ? notes1D(input.d1.result) : []),
      ...bars.filter((x) => x.kgm === null).map((x) => `${x.profile}: no kg / m is known, so its weight and cost count as 0.`),
    ],
  });
  const colors = ["FF2E75B6", "FFC00000", "FF333F4F"];
  sheets.forEach((s, i) => write(wb, s, colors[i]));
  return workbookToBlob(wb);
}
