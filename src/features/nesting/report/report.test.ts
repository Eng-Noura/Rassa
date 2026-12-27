import { describe, expect, it } from "vitest";
import ExcelJS from "exceljs";
import { buildReport1D } from "./report-1d";
import { buildReport2D, rawRows2D } from "./report-2d";
import { round } from "./excel-common";
import { runOptimize1D, addPiece, addSource, type Counters1D, type Piece1D, type Source1D, type Settings1D } from "../nest-boost-1d/engine";
import type { Group, OptResult, Settings } from "../nest-boost/engine";

// 1x1 transparent PNG
const PNG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==";

function rowByFirstCell(ws: ExcelJS.Worksheet, v: string): ExcelJS.Row {
  let found: ExcelJS.Row | undefined;
  ws.eachRow((row) => { if (row.getCell(1).value === v && !found) found = row; });
  if (!found) throw new Error(`no row starting with ${v}`);
  return found;
}

async function load(blob: Blob) {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load((await blob.arrayBuffer()) as unknown as Parameters<typeof wb.xlsx.load>[0]);
  return wb;
}

describe("1D report", () => {
  const S: Settings1D = { kerf: 3, leftTrim: 10, rightTrim: 10, gripping: 0, minimizeLayoutCount: false, maxPartsInLayout: 0, maxDistinctLengthsInLayout: 0, minLengthDiffInLayout: 0, remnantMinLength: 300, restrictedRestFrom: 0, restrictedRestTo: 0 };
  it("builds all sheets with consistent totals", async () => {
    const pc: Counters1D = { id: 0, sn: 0 };
    const sc: Counters1D = { id: 100, sn: 0 };
    let pieces: Piece1D[] = [];
    pieces = addPiece(pieces, { name: "A", profile: "IPE120", material: "S235", length: 2450, qty: 4 }, pc);
    pieces = addPiece(pieces, { name: "B", profile: "IPE120", material: "S235", length: 1000, qty: 3 }, pc);
    let sources: Source1D[] = [];
    sources = addSource(sources, { profile: "IPE120", material: "S235", length: 6000, qty: null, cost: 100, description: "" }, sc);
    const result = runOptimize1D(pieces, sources, S);
    const blob = await buildReport1D({ projectName: "P1", result, S, pieces, sources, renderBar: () => ({ dataUrl: PNG, width: 1200, height: 44 }) });
    const wb = await load(blob);
    expect(wb.worksheets.map((w) => w.name)).toEqual(["Raw material", "Layouts", "Remnants", "Cut list", "Parts", "Layout images"]);
    const parts = wb.getWorksheet("Parts")!;
    // required 4+3, all cut
    expect(parts.getRow(2).getCell(6).value).toBe(4);
    expect(parts.getRow(2).getCell(8).value).toBe(0);
    expect(wb.getWorksheet("Layout images")!.getImages().length).toBe(result.layouts.length);
  });
});

describe("2D report", () => {
  it("computes used/scrap area and weight per sheet", async () => {
    const S: Settings = { W: 2000, H: 1000, mg: 5, gp: 5, cell: 5, ro: 2, x0: 0, GW: 0, GH: 0 };
    const g: Group = { id: 1, sn: 1, name: "Plate A", qty: 3, th: 10, material: "S235", outer: [], holes: [], w: 500, h: 400, area: 200000, per: 0 };
    const item = (x: number) => ({ g, rot: 0, x, y: 0 });
    const result: OptResult = { sheets: [{ items: [item(0), item(600), item(1200)], th: 10, material: "S235", used: 0 }], un: [], skip: [] };
    const blob = await buildReport2D({ result, S, groups: [g], renderSheet: () => ({ dataUrl: PNG, width: 1000, height: 500 }) });
    const wb = await load(blob);
    expect(wb.worksheets.map((w) => w.name)).toEqual(["Raw material", "Sheets", "Parts", "Layouts"]);
    const sh = wb.getWorksheet("Sheets")!.getRow(2);
    expect(sh.getCell(6).value).toBe(0.6); // used m2 = 3 x 0.2
    expect(sh.getCell(7).value).toBe(1.4); // scrap m2
    expect(sh.getCell(9).value).toBe(109.9); // scrap kg = 1.4 * 10 * 7.85
    expect(wb.getWorksheet("Parts")!.getRow(2).getCell(5).value).toBe(3);
    expect(wb.getWorksheet("Layouts")!.getImages().length).toBe(1);

    // the short table of the Raw material sheet: what to buy, how it is used, what can be reused
    const raw = wb.getWorksheet("Raw material")!;
    const at = rowByFirstCell(raw, "sheet 2000x1000x10 · S235");
    expect(at.getCell(2).value).toBe(1); // qty
    expect(at.getCell(3).value).toBe(30); // utilization %
    expect(at.getCell(4).value).toBe(70); // scrap %
    expect(at.getCell(5).value).toBe("—"); // sheet is not trimmed: nothing to reuse
    // the cost table (same columns as the scrap-management sheet) with live formulas
    const head = rowByFirstCell(raw, "Item");
    expect(head.getCell(21).value).toBe("Actual Scrap");
    const c = raw.getRow(Number(head.number) + 1);
    expect(c.getCell(2).value).toBe(0.6); // used area
    expect(c.getCell(3).value).toBe(47.1); // used kg = 0.6 * 10 * 7.85
    expect(c.getCell(7).value).toBe(157); // buy kg = 2 * 10 * 7.85
    expect((c.getCell(4).value as { formula: string }).formula).toMatch(/\/1000$/); // cost per ton / 1000 -> LE per kg
    expect((c.getCell(9).value as { formula: string }).formula).toBe(`C${c.number}*D${c.number}`);
    expect((c.getCell(4).value as { result: number }).result).toBe(50);
  });

  it("buys a trimmed sheet at its cut size (not the full stock sheet with a leftover strip)", async () => {
    const S: Settings = { W: 6000, H: 1500, mg: 5, gp: 5, cell: 5, ro: 2, x0: 0, GW: 0, GH: 0 };
    const g: Group = { id: 1, sn: 1, name: "Plate A", qty: 1, th: 6, material: "S235", outer: [], holes: [], w: 500, h: 400, area: 200000, per: 0 };
    const trimmed = { items: [{ g, rot: 0, x: 0, y: 0 }], th: 6, material: "S235", used: 0, W: 4533, H: 1500, stockW: 6000, stockH: 1500 };
    const full = { ...trimmed, W: 6000 };
    const raw = rawRows2D({ sheets: [trimmed, { ...trimmed }, full], un: [], skip: [] }, S);
    expect(raw).toHaveLength(2);
    const a = raw.find((r) => r.source.startsWith("sheet 6000"))!, b = raw.find((r) => r.source.startsWith("sheet 4533"))!;
    expect(a.source).toBe("sheet 6000x1500x6 · S235");
    expect(a.qty).toBe(1);
    expect(b.source).toBe("sheet 4533x1500x6 · S235");
    expect(b.qty).toBe(2);
    expect(b.remain).toBe("");
    expect(b.utilPct + b.reusePct + b.scrapPct).toBeCloseTo(100, 1);
    expect(b.buyKg).toBe(round(2 * 4.5 * 1.5 * 6 * 7.85 * 1.0 * (4533 / 4500), 2));
  });

  it("weight and area follow the piece's TYPE, not its name", () => {
    expect(weightPerMeterOf("FLAT_BAR", "50*125")).toBeCloseTo(50 * 125 * 0.00785, 5);
    expect(areaPerMeterOf("FLAT_BAR", "50*125")).toBeCloseTo((2 * 175) / 1000, 5);
    expect(weightPerMeterOf("BAR", "25x25")).toBeCloseTo(25 * 25 * 0.00785, 5);
    expect(weightPerMeterOf("BAR", "Ø20")).toBeCloseTo(Math.PI * 100 * 0.00785, 4);
    expect(weightPerMeterOf("PIPE", "PIPE OD60x3")).toBeCloseTo(Math.PI * 57 * 3 * 0.00785, 4);
    expect(weightPerMeterOf("HOT_ROLLED", "50*125")).toBeNull(); // hot rolled is looked up, never guessed from a size
  });

});

import { buildReportCombined, REPORT_TABS } from "./report-combined";
import { areaPerMeterOf, profileAreaPerMeter, profileWeightPerMeter, weightPerMeterOf } from "./profile-weight";
import type { PartListInput } from "./part-list-tabs";
import type { TakeoffPartRow } from "@/features/takeoff/types";

describe("project report (three tabs)", () => {
  const S2: Settings = { W: 2000, H: 1000, mg: 5, gp: 5, cell: 5, ro: 2, x0: 0, GW: 0, GH: 0 };
  const g: Group = { id: 1, sn: 1, name: "Plate A", qty: 1, th: 10, material: "S235", outer: [], holes: [], w: 500, h: 400, area: 200000, per: 0 };
  const d2 = { result: { sheets: [{ items: [{ g, rot: 0, x: 0, y: 0 }], th: 10, material: "S235", used: 0 }], un: [], skip: [] } as OptResult, S: S2, groups: [g] };
  const S1: Settings1D = { kerf: 3, leftTrim: 10, rightTrim: 10, gripping: 0, minimizeLayoutCount: false, maxPartsInLayout: 0, maxDistinctLengthsInLayout: 0, minLengthDiffInLayout: 0, remnantMinLength: 300, restrictedRestFrom: 0, restrictedRestTo: 0 };
  const pieces = addPiece([], { name: "A", profile: "FB50x10", material: "S235", length: 1000, qty: 5 }, { id: 0, sn: 0 });
  const sources = addSource([], { profile: "FB50x10", material: "S235", length: 6000, qty: null, cost: 0, description: "" }, { id: 100, sn: 0 });
  const d1 = { result: runOptimize1D(pieces, sources, S1), S: S1, pieces, sources };

  const part = (o: Partial<TakeoffPartRow>): TakeoffPartRow => ({
    id: `p${Math.random()}`, itemNo: 1, description: "", material: "S235", partType: "PLATE", side: "EXTERNAL", groupId: null, posNo: null,
    qtyPerAssembly: 1, remark: null, scopeId: null, workOrderGroupId: null, nestKind: null, nestPartId: null, qty: 1, thicknessMm: 10,
    geometry: {}, areaFormula: null, paintSides: 2, totalArea: 0, volume: 0, weightKg: 0, paintAreaSqm: 0, buyWeightKg: null, scrapKg: null, scrapPct: null, dxf: null, ...o,
  });
  const partList: PartListInput = {
    lists: { assemblies: [{ id: "a1", code: "A", name: "Conveyor", qty: 2, parentId: null }], scopes: [], workOrders: [] },
    drawings: [{
      id: "d", drawingNumber: "DWG-1", title: "", weightFromDwg: null,
      parts: [
        part({ itemNo: 1, description: "PL 260x260", groupId: "a1", posNo: "1", qty: 28, qtyPerAssembly: 14, geometry: { width: 0.26, length: 0.26 }, totalArea: 1.8928, weightKg: 148.585 }),
        part({ itemNo: 2, description: "Hopper cone", partType: "CONE", thicknessMm: 6, qty: 1, geometry: { d1: 0.5, d2: 0.3, height: 0.4 }, totalArea: 0.2, weightKg: 9.42 }),
        part({ itemNo: 3, description: "Column HEB 160", partType: "HOT_ROLLED", thicknessMm: null, qty: 28, geometry: { profile: "HEB 160", length: 1, weightPerMeter: 42.6, paintAreaPerMeter: 0.918 }, weightKg: 1192.8, paintAreaSqm: 25.704 }),
        part({ itemNo: 4, description: "Stiffener", partType: "HOT_ROLLED", thicknessMm: null, qty: 4, geometry: { profile: "FB 50x10", length: 0.5, weightPerMeter: 3.925, paintAreaPerMeter: 0.12 }, weightKg: 7.85, paintAreaSqm: 0.24 }),
        part({ itemNo: 5, description: "Pipe rail", partType: "PIPE", thicknessMm: 3.2, qty: 2, geometry: { od: 0.0603, length: 2 }, totalArea: 0.7578, weightKg: 22.5 }),
        part({ itemNo: 6, description: "Bolt M16", partType: "ACCESSORY", thicknessMm: null, qty: 100, geometry: { unit: "pcs", unitWeightKg: 0.12 }, weightKg: 12 }),
      ],
    }],
  };
  it("has exactly the three tabs, in order, even with nothing at all", async () => {
    for (const input of [{ projectName: "P", partList, d2, d1 }, {}]) {
      const wb = await load(await buildReportCombined(input));
      expect(wb.worksheets.map((w) => w.name)).toEqual([...REPORT_TABS]);
    }
  });

  it("calculates with formulas: part list, scrap & cost, overview", async () => {
    const wb = await load(await buildReportCombined({ projectName: "P", partList, d2, d1 }));
    const formula = (sheet: string, ref: string) => (wb.getWorksheet(sheet)!.getCell(ref).value as ExcelJS.CellFormulaValue).formula;
    expect(formula("Part list - Plates (2D)", "M6")).toBe("K6*L6");
    expect(formula("Part list - Plates (2D)", "Q6")).toBe("P6*M6");
    expect(formula("Scrap & cost", "K6")).toBe("IF(J6=0,0,1-F6/J6)");
    expect(formula("Overview", "D7")).toBe("'Scrap & cost'!J6");
    const ws = wb.getWorksheet("Part list - Plates (2D)")!;
    let bolt = 0, title = 0, bars = 0;
    ws.eachRow((row, i) => {
      if (row.getCell(3).value === "Bolt M16") bolt = i;
      if (row.getCell(1).value === "Part list — Accessories") title = i;
      if (row.getCell(1).value === "Part list — Bars (1D)") bars = i;
    });
    expect(title).toBeGreaterThan(bars);
    expect(bolt).toBeGreaterThan(title);
    expect(formula("Part list - Plates (2D)", `J${bolt}`)).toBe(`H${bolt}*I${bolt}`);
  });
});
