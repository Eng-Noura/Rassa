// Excel import for the Part List. The workbook is the Rassa template (public/templates/Rassa_Part_List_Template.xlsx):
//   "2D Parts"    plates and flat patterns; the Shape column (Rectangle, Triangle, Trapezoid, Circle, Cone, Cylinder, Cylinder part, Arc)
//                 decides which size columns count
//   "1D Parts"    Hot Rolled sections, Pipes, Rods, Flat Bars and Square Bars
//   "Accessories" bought-out items
// This file is pure (no exceljs, no React): the dialog turns the workbook into plain `ExcelSheetData`, and everything below
// works on that. All sizes in the sheet are mm (angles in degrees); the app stores metres, so they are converted here.

import { computeTakeoffPart } from "@/server/calc/takeoff";
import { nestShapeFromInput, type Given, type NestShape } from "./nest-shape";
import { developMiter, meanDiameter } from "@/lib/develop/miter";
import { buildManualShape } from "@/features/nesting/nest-boost/engine";

export type ExcelCell = string | number | null;
export interface ExcelSheetData {
  name: string;
  /** every row of the sheet, column A first; a formula cell is given as its stored result, a missing result as "#NOVALUE" */
  rows: ExcelCell[][];
}

export type ExcelPartType = "PLATE" | "CONE" | "PIPE" | "HOT_ROLLED" | "ACCESSORY";
/** What the part needs from the server on top of the row's own fields (the dialog adds drawingId, itemNo, qty, groups). */
export interface ExcelPartBody {
  partType: ExcelPartType;
  thicknessMm: number | null;
  geometry: Record<string, unknown>;
  areaFormula: string | null;
  side: "INTERNAL" | "EXTERNAL" | "BOTH";
  paintSides: 1 | 2;
  material: string | null;
}

export interface ExcelRow {
  /** sheet name and the row number in it, for messages */
  sheet: string;
  row: number;
  kind: "2D" | "1D" | "ACC";
  /** the shape (2D) or type (1D) as shown to the person */
  label: string;
  description: string;
  pos: string;
  assembly: string;
  sets: number | null;
  qtyPerSet: number;
  scope: string;
  workOrder: string;
  remark: string;
  /** weight per piece on the person's drawing, for their own comparison (not saved) */
  wtDwgPerPc: number | null;
  body: ExcelPartBody | null;
  problem: string | null;
}

export interface ExcelParseResult {
  rows: ExcelRow[];
  /** things worth knowing that do not stop a row (assembly with two different Sets, unknown sheet...) */
  warnings: string[];
  sheetsRead: string[];
}

// ------------------------------------------------------------------------------------------------ small helpers
const key = (s: unknown) => String(s ?? "").split("\n")[0].toLowerCase().replace(/[^a-z0-9]/g, "");
const text = (v: ExcelCell | undefined) => (v === null || v === undefined ? "" : String(v).trim());
const fmt = (n: number) => String(Number(n.toPrecision(10)));
const rad = (deg: number) => (deg * Math.PI) / 180;

const isBad = (v: ExcelCell | undefined) => typeof v === "string" && /^#(VALUE|REF|DIV\/0|NAME|N\/A|NUM|NULL|NOVALUE|SPILL|CALC)/i.test(v);
function num(v: ExcelCell | undefined): number | null {
  if (v === null || v === undefined || v === "") return null;
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  const s = v.trim().replace(",", ".");
  if (s === "" || s.startsWith("#")) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

/** Column aliases per field: the first line of the template's header, reduced to letters and digits. */
const COLS = {
  assembly: ["assembly"], sets: ["sets"], pos: ["pos"],
  description: ["partnodescription", "description", "partno"],
  type: ["shape", "type"], material: ["material", "standardmaterial", "materialstandard"],
  qtyPerSet: ["qtyset", "qtyperset", "qty"], side: ["side"], paint: ["paintsides"], scope: ["scope"], workOrder: ["workorder"],
  thk: ["thkmm"], length: ["lengthmm"], width: ["widthmm"], d1: ["d1bottommm"], d2: ["d2topmm"],
  a: ["amm"], b: ["bmm"], height: ["heightmm"], height2: ["height2mm"], radius: ["radiusmm"], angle: ["angle"],
  definedBy: ["definedby"], value: ["value"], rightTrap: ["righttrapezoid"], hole: ["holemm"], cutouts: ["othercutoutspcm"],
  areaOverride: ["areaoverridepcm"],
  profile: ["profile"], kgPerM: ["kgm"], paintArea: ["paintareamm"], od: ["odmm"], wall: ["wallthkmm"],
  unit: ["unit"], unitWeight: ["unitweightkg"], wtDwg: ["wtfromdwgpckg"], remark: ["remark"],
} as const;
type Field = keyof typeof COLS;

/** Finds the header row (the first one that has both an Assembly and a description column) and maps the fields to columns. */
function mapHeader(rows: ExcelCell[][]): { headerRow: number; col: Partial<Record<Field, number>> } | null {
  for (let r = 0; r < Math.min(rows.length, 15); r++) {
    const keys = rows[r].map(key);
    const col: Partial<Record<Field, number>> = {};
    (Object.keys(COLS) as Field[]).forEach((f) => {
      const i = keys.findIndex((k) => (COLS[f] as readonly string[]).includes(k));
      if (i >= 0) col[f] = i;
    });
    if (col.assembly !== undefined && col.description !== undefined) return { headerRow: r, col };
  }
  return null;
}

const SIDE: Record<string, ExcelPartBody["side"]> = { external: "EXTERNAL", internal: "INTERNAL", both: "BOTH" };

// ------------------------------------------------------------------------------------------------ 2D shapes
export const SHAPES = ["Rectangle", "Triangle", "Trapezoid", "Circle", "Cone", "Cylinder", "Cylinder part", "Mitred cylinder", "Arc"] as const;
export type ShapeName = (typeof SHAPES)[number];

interface ShapeInput {
  length: number | null; width: number | null; d1: number | null; d2: number | null; a: number | null; b: number | null;
  height: number | null; height2: number | null; radius: number | null; angle: number | null;
  definedBy: string; value: number | null; rightTrap: boolean; hole: number | null; cutouts: number | null; areaOverride: number | null;
  basis?: string; cutA?: number | null; cutB?: number | null; turn?: number | null; seam?: number | null;
}

/**
 * A cylinder's sizes moved to the mean surface, where it is unrolled. A chord or arc length is read on the same surface as
 * the radius, so it scales with it. Without a basis (Excel rows) the numbers are taken as typed.
 */
export function onMeanSurface(shape: ShapeName | "Custom", t: number, s: Pick<ShapeInput, "basis" | "d1" | "radius" | "definedBy" | "value">) {
  const same = { d1: s.d1, radius: s.radius, value: s.value };
  if (!(s.basis === "inside" || s.basis === "outside") || !(t > 0)) return same;
  const side = s.basis === "inside" ? 1 : -1;
  if (shape === "Cylinder") return { ...same, d1: s.d1 === null ? null : s.d1 + side * t };
  if (shape !== "Cylinder part" || s.radius === null || !(s.radius > 0)) return same;
  const radius = s.radius + (side * t) / 2;
  const length = ["chord", "arc"].includes(s.definedBy.toLowerCase());
  return { ...same, radius, value: length && s.value !== null ? (s.value * radius) / s.radius : s.value };
}

/** Length of the flat pattern of a piece of a cylinder, from the way the person described it (mm); null when it cannot be worked out. */
export function cylPartArcMm(s: Pick<ShapeInput, "radius" | "height" | "height2" | "definedBy" | "value">): number | null {
  const r = s.radius, v = s.value;
  if (v === null || !(v > 0)) return null;
  switch (s.definedBy.toLowerCase()) {
    case "angle": return r !== null && r > 0 && v < 360 ? (r * v * Math.PI) / 180 : null;
    case "arc": return r !== null && r > 0 && v < 2 * Math.PI * r ? v : null;
    case "chord": return r !== null && r > 0 && v <= 2 * r ? 2 * r * Math.asin(v / (2 * r)) : null;
    case "slope": return s.height !== null && s.height2 !== null && s.height !== s.height2 && v < 90 ? Math.abs(s.height2 - s.height) / Math.tan(rad(v)) : null;
    default: return null;
  }
}

type ShapeResult = { body: Omit<ExcelPartBody, "side" | "paintSides" | "material">; problem?: undefined } | { problem: string; body?: undefined };

/** The part a 2D row stands for. Sizes in mm; the formulas it writes are in metres, with the numbers filled in so they can be read and edited. */
export function shapeToPart(shape: ShapeName, thkMm: number | null, input: ShapeInput): ShapeResult {
  if (!(thkMm !== null && thkMm > 0)) return { problem: "Thk missing" };
  const s = { ...input, ...onMeanSurface(shape, thkMm, input) };
  const size = shape === "Cylinder" ? input.d1 : input.radius;
  // "mean" adds nothing to the numbers, so only inside / outside are kept (and an older part saves unchanged)
  const basis = input.basis === "inside" || input.basis === "outside" ? input.basis : null;
  const given: { given?: Given } = basis && size !== null && size > 0 ? { given: { v: size, basis, t: thkMm } } : {};
  if ((shape === "Cylinder" && s.d1 !== null && input.d1! > 0 && !(s.d1 > 0)) || (shape === "Cylinder part" && s.radius !== null && input.radius! > 0 && !(s.radius > 0))) return { problem: "The thickness is too large for this diameter" };
  const m = (mm: number) => mm / 1000;
  const need = (...vals: (number | null)[]) => vals.every((x) => x !== null && x > 0);
  const holeM = s.hole && s.hole > 0 ? m(s.hole) : 0;
  const cut = s.cutouts && s.cutouts > 0 ? s.cutouts : 0;
  // terms that take area away from the shape: the round hole and any other cut-outs
  const holeTerm = holeM ? `PI()*(${fmt(holeM)}/2)^2` : "";
  const cutTerm = cut ? fmt(cut) : "";
  const minus = [holeTerm, cutTerm].filter(Boolean);
  const withCuts = (area: string) => (minus.length ? `${area}-(${minus.join("+")})` : area);

  let area = ""; // formula in metres
  let length = 0, width = 0; // bounding size in metres (what the part list shows; nesting uses the DXF / the formula area)
  let plain: ShapeResult | null = null;
  let typedOutline: NestShape | null = null;

  switch (shape) {
    case "Rectangle": {
      if (!need(s.length, s.width)) return { problem: "Rectangle needs Length and Width" };
      if (s.length! < 5 || s.width! < 5) return { problem: "Length or Width is under 5 mm - is it in metres? Use mm" };
      plain = { body: { partType: "PLATE", thicknessMm: thkMm, geometry: { width: m(s.width!), length: m(s.length!), cutoffFormula: minus.length ? minus.join("+") : null }, areaFormula: null } };
      length = m(s.length!); width = m(s.width!);
      break;
    }
    case "Triangle": {
      if (!need(s.a, s.b, s.angle)) return { problem: "Triangle needs a, b and Angle" };
      if (s.angle! >= 180) return { problem: "Angle must be between 0 and 180" };
      const sin = Math.sin(rad(s.angle!));
      area = withCuts(`0.5*${fmt(m(s.a!))}*${fmt(m(s.b!))}*${fmt(sin)}`);
      length = m(s.a!); width = m(s.b!) * sin;
      break;
    }
    case "Trapezoid": {
      if (!need(s.a, s.b, s.height)) return { problem: "Trapezoid needs a (bottom), b (top) and Height" };
      area = withCuts(`(${fmt(m(s.a!))}+${fmt(m(s.b!))})/2*${fmt(m(s.height!))}`);
      length = m(Math.max(s.a!, s.b!)); width = m(s.height!);
      break;
    }
    case "Circle": {
      if (!need(s.d1)) return { problem: "Circle needs Ø" };
      area = withCuts(`PI()*(${fmt(m(s.d1!))}/2)^2`);
      length = width = m(s.d1!);
      break;
    }
    case "Cylinder": {
      if (!need(s.d1, s.height)) return { problem: "Cylinder needs Ø and Height" };
      area = withCuts(`PI()*${fmt(m(s.d1!))}*${fmt(m(s.height!))}`);
      length = Math.PI * m(s.d1!); width = m(s.height!);
      if (!cut && !holeM) typedOutline = { kind: "cylinder", d: s.d1!, h: s.height!, ...given };
      break;
    }
    case "Cone": {
      if (!need(s.d1, s.height)) return { problem: "Cone needs D1 and Height (D2 must be smaller than D1)" };
      const d2 = s.d2 && s.d2 > 0 ? s.d2 : 0;
      if (d2 >= s.d1!) return { problem: "Cone needs D1 and Height (D2 must be smaller than D1)" };
      if (d2 > 0) {
        // a truncated cone is the app's own CONE type: its default formula is the flat pattern (lateral area of the frustum)
        const base = "PI()*((d1+d2)/2)*sqrt(height^2+((d1-d2)/2)^2)";
        const r = Math.hypot(s.height!, (s.d1! - d2) / 2);
        plain = {
          body: {
            partType: "CONE", thicknessMm: thkMm, geometry: { d1: m(s.d1!), d2: m(d2), height: m(s.height!) },
            areaFormula: minus.length ? `${base}-(${minus.join("+")})` : null,
          },
        };
        length = width = m((r * s.d1!) / (s.d1! - d2));
      } else {
        const slant = Math.hypot(s.height!, s.d1! / 2); // pointed cone: the flat pattern is a pie slice, area = PI x slant x radius
        area = withCuts(`PI()*${fmt(m(slant))}*${fmt(m(s.d1!))}/2`);
        length = width = m(slant);
      }
      break;
    }
    case "Cylinder part": {
      if (!need(s.radius, s.height) || s.value === null || !s.definedBy) return { problem: "Cylinder part needs Radius, Height, Defined by and a valid Value (Slope also needs Height 2)" };
      const arc = cylPartArcMm(s);
      if (arc === null || !(arc > 0)) return { problem: "Cylinder part needs Radius, Height, Defined by and a valid Value (Slope also needs Height 2)" };
      const h2 = s.height2 !== null && s.height2 > 0 ? s.height2 : null;
      area = withCuts(h2 === null ? `${fmt(m(arc))}*${fmt(m(s.height!))}` : `(${fmt(m(s.height!))}+${fmt(m(h2))})/2*${fmt(m(arc))}`);
      length = m(arc); width = m(Math.max(s.height!, h2 ?? 0));
      const by = (["Chord", "Angle", "Slope"] as const).find((x) => x.toLowerCase() === s.definedBy.toLowerCase());
      const outline: NestShape = { kind: "cylpart", r: s.radius!, h: s.height!, ...(h2 === null ? {} : { h2 }), by: "arc", v: arc, ...(by ? { typed: { by, v: input.value! } } : {}), ...given };
      const built = buildManualShape(outline);
      if ("error" in built) return { problem: built.error };
      width = m(built.h); // past 180° a cut edge rises above both ends
      if (!cut && !holeM) typedOutline = outline;
      break;
    }
    case "Mitred cylinder": {
      if (!need(s.d1, s.height)) return { problem: "Cut cylinder needs a diameter and a length" };
      if (cut || holeM) return { problem: "Holes and cut-outs are not supported on a cut cylinder yet" };
      const outline: NestShape = { kind: "miter", d: s.d1!, basis: (s.basis ?? "") as "mean", t: thkMm, len: s.height!, a1: s.cutA ?? 0, a2: s.cutB ?? 0, turn: s.turn ?? 0, seam: s.seam ?? 0 };
      const made = developMiter(outline);
      if ("error" in made) return { problem: made.error };
      area = `PI()*${fmt(m(meanDiameter(outline)))}*${fmt(m(outline.len))}`;
      length = m(made.width); width = m(made.height);
      typedOutline = outline;
      break;
    }
    case "Arc": {
      if (!(s.width !== null && s.width > 0) || s.radius === null || s.radius < 0 || !(s.angle !== null && s.angle > 0)) return { problem: "Arc needs Width, inner Radius (0 = pie slice) and Angle" };
      if (s.angle! > 360) return { problem: "Arc angle cannot be more than 360" };
      const R = m(s.radius + s.width);
      area = withCuts(`${fmt(s.angle!)}/360*PI()*((${fmt(m(s.radius))}+${fmt(m(s.width))})^2-${fmt(m(s.radius))}^2)`);
      width = R; length = 2 * R * Math.sin(rad(Math.min(s.angle!, 180) / 2));
      break;
    }
  }

  if (s.areaOverride !== null && s.areaOverride > 0) {
    // the person typed the area: it replaces the shape's own formula (the size columns still give the bounding size)
    const w = width > 0 ? width : Math.sqrt(s.areaOverride), l = length > 0 ? length : Math.sqrt(s.areaOverride);
    return { body: { partType: "PLATE", thicknessMm: thkMm, geometry: { width: w, length: l }, areaFormula: fmt(s.areaOverride) } };
  }
  if (plain) return plain;
  const outline = typedOutline ?? nestShapeFromInput(shape, s);
  return { body: { partType: "PLATE", thicknessMm: thkMm, geometry: { width: Math.max(width, 0.001), length: Math.max(length, 0.001), ...(outline ? { nestShape: outline } : {}) }, areaFormula: area } };
}

// ------------------------------------------------------------------------------------------------ reading a workbook
export function parseExcelParts(
  sheets: ExcelSheetData[],
  /** the section library: a Hot Rolled row with no kg / m (or paint area) takes it from here by its profile name */
  lookup?: (profile: string) => { weightPerMeter: number; paintAreaPerMeter?: number | null } | null,
): ExcelParseResult {
  const out: ExcelRow[] = [];
  const warnings: string[] = [];
  const sheetsRead: string[] = [];

  for (const sh of sheets) {
    const kind: ExcelRow["kind"] | null = /^\s*2d/i.test(sh.name) ? "2D" : /^\s*1d/i.test(sh.name) ? "1D" : /^\s*acc/i.test(sh.name) ? "ACC" : null;
    if (!kind) continue;
    const head = mapHeader(sh.rows);
    if (!head) { warnings.push(`Sheet "${sh.name}": the header row was not found (it needs Assembly and Part No. / Description columns). Use the Rassa template.`); continue; }
    sheetsRead.push(sh.name);
    const { col, headerRow } = head;
    // kg / m and paint area are formulas in the template (they come from its Sections sheet): a formula that came out empty is stored by Excel
    // as an empty string, which reads back as "no stored value" - for these two columns that simply means "not found", so they count as empty
    // and the section library of the app is asked instead.
    const lookupCols = new Set([col.kgPerM, col.paintArea].filter((x): x is number => x !== undefined));
    const cell = (r: ExcelCell[], f: Field) => {
      const v = col[f] === undefined ? null : r[col[f]!] ?? null;
      return v === "#NOVALUE" && (f === "kgPerM" || f === "paintArea") ? null : v;
    };
    const bad: string[] = [];

    for (let i = headerRow + 1; i < sh.rows.length; i++) {
      const r = sh.rows[i];
      const description = text(cell(r, "description"));
      const label = text(cell(r, "type"));
      const hasData = (f: Field) => text(cell(r, f)) !== "";
      // an empty template row (only formulas in the calculated columns) is not a part
      if (!description && !label && !(["thk", "length", "width", "d1", "a", "height", "radius", "profile", "od", "unit", "unitWeight"] as Field[]).some(hasData)) continue;

      const rowNo = i + 1;
      const base = {
        sheet: sh.name, row: rowNo, kind, label, description,
        pos: text(cell(r, "pos")), assembly: text(cell(r, "assembly")), sets: num(cell(r, "sets")),
        qtyPerSet: 0, scope: text(cell(r, "scope")), workOrder: text(cell(r, "workOrder")), remark: text(cell(r, "remark")),
        wtDwgPerPc: num(cell(r, "wtDwg")), body: null as ExcelPartBody | null,
      };
      const fail = (problem: string) => out.push({ ...base, body: null, problem });

      // an Excel error or an unsaved formula in any input the row uses
      const errorCell = r.findIndex((v, ci) => isBad(v) && !(String(v) === "#NOVALUE" && lookupCols.has(ci)) && (Object.entries(col) as [Field, number][]).some(([f, idx]) => idx === ci && !["wtDwg", "remark"].includes(f)));
      if (errorCell >= 0) { fail(String(r[errorCell]) === "#NOVALUE" ? `A formula in column ${errorCell + 1} has no stored value - open the file in Excel, save it, and upload again` : `Excel shows ${String(r[errorCell])} in column ${errorCell + 1}`); bad.push(String(rowNo)); continue; }

      const qty = num(cell(r, "qtyPerSet"));
      const sets = num(cell(r, "sets"));
      if (!description) { fail("Description missing"); continue; }
      if (!label && kind !== "ACC") { fail(kind === "2D" ? "Shape missing" : "Type missing"); continue; }
      if (!(qty !== null && Number.isInteger(qty) && qty >= 1)) { fail("Qty / set missing"); continue; }
      if (sets !== null && !(Number.isInteger(sets) && sets >= 1)) { fail("Sets must be a whole number of 1 or more"); continue; }
      base.qtyPerSet = qty;

      const side = SIDE[text(cell(r, "side")).toLowerCase()] ?? "EXTERNAL";
      const paintSides: 1 | 2 = text(cell(r, "paint")) === "1" ? 1 : 2;
      const material = text(cell(r, "material")) || null;
      const common = { side, paintSides, material };

      if (kind === "2D") {
        const shape = SHAPES.find((s) => s.toLowerCase() === label.toLowerCase());
        if (!shape) { fail(`Unknown shape "${label}"`); continue; }
        const res = shapeToPart(shape, num(cell(r, "thk")), {
          length: num(cell(r, "length")), width: num(cell(r, "width")), d1: num(cell(r, "d1")), d2: num(cell(r, "d2")),
          a: num(cell(r, "a")), b: num(cell(r, "b")), height: num(cell(r, "height")), height2: num(cell(r, "height2")),
          radius: num(cell(r, "radius")), angle: num(cell(r, "angle")), definedBy: text(cell(r, "definedBy")), value: num(cell(r, "value")),
          rightTrap: text(cell(r, "rightTrap")).toLowerCase() === "yes", hole: num(cell(r, "hole")), cutouts: num(cell(r, "cutouts")),
          areaOverride: num(cell(r, "areaOverride")),
        });
        if (!res.body) { fail(res.problem ?? "Could not read this row"); continue; }
        out.push({ ...base, body: { ...res.body, ...common }, problem: null });
      } else if (kind === "1D") {
        const type = label.toLowerCase().replace(/\s+/g, "");
        const length = num(cell(r, "length"));
        if (type === "hotrolled") {
          const profile = text(cell(r, "profile"));
          const lib = lookup?.(profile) ?? null;
          const kg = num(cell(r, "kgPerM")) ?? lib?.weightPerMeter ?? null;
          if (!profile || length === null || kg === null || !(kg > 0) || !(length > 0)) { fail("Hot Rolled needs Profile, Length and kg / m (or a profile that is in the section library)"); continue; }
          if (length < 20) { fail("Length is under 20 mm - is it in metres? Use mm"); continue; }
          const paintArea = num(cell(r, "paintArea")) ?? lib?.paintAreaPerMeter ?? null;
          out.push({ ...base, body: { partType: "HOT_ROLLED", thicknessMm: null, areaFormula: null, geometry: { profile, length: length / 1000, weightPerMeter: kg, paintAreaPerMeter: paintArea !== null && paintArea > 0 ? paintArea : null }, ...common }, problem: null });
        } else if (type === "pipe") {
          const od = num(cell(r, "od")), wall = num(cell(r, "wall")), override = num(cell(r, "areaOverride"));
          if (!(wall !== null && wall > 0) || !(length !== null && length > 0) || !((od !== null && od > 0) || (override !== null && override > 0))) { fail("Pipe needs OD, Wall Thk and Length"); continue; }
          if (length < 20) { fail("Length is under 20 mm - is it in metres? Use mm"); continue; }
          out.push({ ...base, body: { partType: "PIPE", thicknessMm: wall, areaFormula: override !== null && override > 0 ? fmt(override) : null, geometry: { od: (od ?? 1) / 1000, length: length / 1000 }, ...common }, problem: null });
        } else if (type === "rod" || type === "flatbar" || type === "squarebar") {
          // the "OD / Ø" column is the diameter, width or side; "Wall Thk" is the flat bar thickness
          const size = num(cell(r, "od")), thk = num(cell(r, "wall"));
          const need = type === "rod" ? "Rod needs Diameter and Length" : type === "flatbar" ? "Flat Bar needs Width, Thk and Length" : "Square Bar needs Side and Length";
          if (!(size !== null && size > 0) || !(length !== null && length > 0) || (type === "flatbar" && !(thk !== null && thk > 0))) { fail(need); continue; }
          if (length < 20) { fail("Length is under 20 mm - is it in metres? Use mm"); continue; }
          if (type === "flatbar") {
            // a flat bar is the app's plate that is cut to length in 1D Nesting
            out.push({ ...base, body: { partType: "PLATE", thicknessMm: thk, areaFormula: null, geometry: { width: size / 1000, length: length / 1000, nestAs: "1D" }, ...common }, problem: null });
          } else {
            // solid bars, named so that 1D Nesting reads them as "Bar" ("Ø20", "20x20"); 7850 kg/m³
            const rod = type === "rod";
            const profile = rod ? `Ø${fmt(size)}` : `${fmt(size)}x${fmt(size)}`;
            const weightPerMeter = Number(((rod ? Math.PI / 4 : 1) * size * size * 0.00785).toFixed(4));
            const paintAreaPerMeter = ((rod ? Math.PI : 4) * size) / 1000;
            out.push({ ...base, body: { partType: "HOT_ROLLED", thicknessMm: null, areaFormula: null, geometry: { profile, length: length / 1000, weightPerMeter, paintAreaPerMeter }, ...common }, problem: null });
          }
        } else fail(`Unknown type "${label}" (use Hot Rolled, Pipe, Rod, Flat Bar or Square Bar)`);
      } else {
        // Accessories: the "type" column is the Unit
        const unit = text(cell(r, "unit"));
        if (!unit) { fail("Unit missing"); continue; }
        const uw = num(cell(r, "unitWeight"));
        out.push({ ...base, label: unit, body: { partType: "ACCESSORY", thicknessMm: null, areaFormula: null, geometry: { unit, unitWeightKg: uw !== null && uw >= 0 ? uw : null }, side: "EXTERNAL", paintSides: 2, material }, problem: null });
      }
    }
  }

  // an assembly has one number of sets: say so when the sheet gives two
  const setsOf = new Map<string, Set<number>>();
  for (const r of out) if (r.assembly && r.sets !== null) setsOf.set(r.assembly.toLowerCase(), (setsOf.get(r.assembly.toLowerCase()) ?? new Set()).add(r.sets));
  for (const [code, set] of setsOf) if (set.size > 1) warnings.push(`Assembly "${code}" has different Sets in different rows (${[...set].join(", ")}). The first one is used.`);
  if (!sheetsRead.length) warnings.push('No "2D Parts", "1D Parts" or "Accessories" sheet was found. Use the Rassa template.');
  return { rows: out, warnings, sheetsRead };
}

/** Number of sets the sheet gives for an assembly (the first row that has one), else 1. */
export function setsForAssembly(rows: ExcelRow[], code: string): number {
  return rows.find((r) => r.assembly.toLowerCase() === code.toLowerCase() && r.sets !== null)?.sets ?? 1;
}

/** Weight of one row for the preview (kg), using the same calculation as the Part List. `qty` = the total quantity. */
export function previewWeightKg(r: ExcelRow, qty: number): number {
  if (!r.body) return 0;
  return computeTakeoffPart({
    partType: r.body.partType, geometry: r.body.geometry, qty, thicknessMm: r.body.thicknessMm, paintSides: r.body.paintSides, areaFormula: r.body.areaFormula,
  }).weightKg;
}
