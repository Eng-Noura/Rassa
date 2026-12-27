// The project report as plain cells (no exceljs): three tabs; calculated numbers are formulas with their result cached.

export interface Cell { v: string | number | null; f?: string; /** number format */ z?: string; /** head | total | title | input | band | note */ s?: string }
export interface Sheet { name: string; widths: number[]; cells: Record<string, Cell>; merges: string[] }

export interface PlatePart { assembly: string; pos: string; description: string; shape: string; material: string; thk: number; length: number | null; width: number | null; qtyPerAsm: number; qty: number; areaEach: number; paintSides: number; scope: string; workOrder: string; remark: string }
export interface BarPart { assembly: string; pos: string; description: string; type: string; material: string; profile: string; length: number; qtyPerAsm: number; qty: number; kgm: number | null; paintPerM: number | null; scope: string; workOrder: string; remark: string }
export interface AccessoryPart { assembly: string; pos: string; description: string; material: string; qtyPerAsm: number; qty: number; unit: string; unitKg: number | null; scope: string; workOrder: string; remark: string }
/** Plate sheets bought for one thickness + material. */
export interface PlateStock { thk: number; material: string; sizes: { w: number; h: number; qty: number }[]; usedM2: number; reuseShare: number; costPerKg: number | null; remain: string }
/** Stock bars bought for one profile + material. */
export interface BarStock { profile: string; material: string; lengths: { mm: number; qty: number }[]; usedM: number; kgm: number | null; reuseShare: number; costPerKg: number | null; remain: string }
export interface ReportData { projectName: string; date: string; plates: PlatePart[]; bars: BarPart[]; accessories: AccessoryPart[]; plateStock: PlateStock[]; barStock: BarStock[]; notes: string[] }

export const PARTS = "Part list - Plates (2D)";
export const COST = "Scrap & cost";
export const OVERVIEW = "Overview";
export const PRICES = { plateTon: 50000, sectionTon: 55000, sellKg: 15 };

const P = `'${PARTS}'`, C = `'${COST}'`;
const MONEY = "#,##0", KG = "#,##0.00", M2 = "#,##0.000", PCT = "0.0%";
const COLS = "ABCDEFGHIJKLMNOPQRSTUVWX";

function maker(name: string, widths: number[]) {
  const sheet: Sheet = { name, widths, cells: {}, merges: [] };
  const set = (ref: string, v: Cell["v"], extra: Partial<Cell> = {}) => { sheet.cells[ref] = { v, ...extra }; };
  const head = (row: number, names: string[]) => names.forEach((h, i) => set(`${COLS[i]}${row}`, h, { s: "head" }));
  return { sheet, set, head };
}
const sum = (a: number[]) => a.reduce((s, x) => s + x, 0);
const div = (a: number, b: number) => (b ? a / b : 0);
const norm = (s: string) => s.toLowerCase().replace(/\s+/g, "");
/** The part list explains the nest only if the two totals agree (1 %). */
const agrees = (a: number, b: number) => b > 0 && Math.abs(a - b) <= b * 0.01;
/** A text criterion for SUMIFS: quotes doubled, wildcards taken literally. */
const crit = (t: string) => `"${t.replace(/"/g, '""').replace(/[~*?]/g, "~$&")}"`;

export function buildModel(d: ReportData): Sheet[] {
  const nStock = d.plateStock.length + d.barStock.length;
  const first = 6, last = first + Math.max(nStock, 1) - 1, total = last + 1;
  // the assumption cells of "Scrap & cost"
  const A = { plate: total + 4, section: total + 5, sell: total + 6, density: total + 7 };
  const density = `${C}!$B$${A.density}`;

  // ------------------------------------------------------------ part list
  const pl = maker(PARTS, [24, 10, 36, 15, 16, 14, 13, 13, 16, 13, 13, 12, 13, 15, 15, 15, 17, 16, 16, 18, 24]);
  pl.set("A1", "Part list — Plates (2D)", { s: "title" });
  pl.set("A2", "Project"); pl.set("B2", d.projectName);
  pl.set("A3", "Date"); pl.set("B3", d.date);
  pl.head(5, ["Assembly", "POS", "Part No. / Description", "Shape", "Material", "Thk (mm)", "Length (mm)", "Width (mm)", "Size (mm)", "Shape factor", "Qty / asm", "Sets", "Total qty", "Area each (m²)", "Area total (m²)", "Weight each (kg)", "Weight total (kg)", "Paint area (m²)", "Scope", "Work order", "Remark"]);
  const totals = (row: number, from: number, list: [string, number, string][]) => {
    pl.set(`A${row}`, "TOTAL", { s: "total" });
    for (const [col, value, z] of list) pl.set(`${col}${row}`, value, row > from ? { f: `SUM(${col}${from}:${col}${row - 1})`, z, s: "total" } : { z, s: "total" });
  };
  /** Qty / asm × Sets = Total qty, falling back to 1 set when the total does not divide. */
  const split = (qtyPerAsm: number, qty: number) => (qtyPerAsm > 0 && qty % qtyPerAsm === 0 ? [qtyPerAsm, qty / qtyPerAsm] : [qty, 1]);

  const plateRows: { material: string; thk: number; area: number }[] = [];
  const t = { qty: 0, area: 0, kg: 0, paint: 0 };
  let r = 6;
  for (const p of d.plates) {
    const [perAsm, sets] = split(p.qtyPerAsm, p.qty);
    const rect = !!(p.length && p.width);
    const area = p.areaEach * p.qty, each = (p.areaEach * p.thk * 7850) / 1000;
    for (const [col, v] of [["A", p.assembly], ["B", p.pos], ["C", p.description], ["D", p.shape], ["E", p.material], ["S", p.scope], ["T", p.workOrder], ["U", p.remark]] as const) pl.set(`${col}${r}`, v);
    pl.set(`F${r}`, p.thk, { s: "input" });
    pl.set(`G${r}`, p.length, { s: "input" });
    pl.set(`H${r}`, p.width, { s: "input" });
    pl.set(`I${r}`, rect ? `${p.length} × ${p.width}` : "—", rect ? { f: `G${r}&" × "&H${r}` } : {});
    // net area / (length x width): 1 for a rectangle, smaller for a triangle, circle, cut-out…
    pl.set(`J${r}`, rect ? p.areaEach / ((p.length! * p.width!) / 1e6) : null, { s: "input", z: "0.000" });
    pl.set(`K${r}`, perAsm, { s: "input" });
    pl.set(`L${r}`, sets, { s: "input" });
    pl.set(`M${r}`, p.qty, { f: `K${r}*L${r}` });
    pl.set(`N${r}`, p.areaEach, rect ? { f: `G${r}*H${r}/1000000*J${r}`, z: "#,##0.0000" } : { s: "input", z: "#,##0.0000" });
    pl.set(`O${r}`, area, { f: `N${r}*M${r}`, z: M2 });
    pl.set(`P${r}`, each, { f: `N${r}*F${r}/1000*${density}`, z: KG });
    pl.set(`Q${r}`, each * p.qty, { f: `P${r}*M${r}`, z: KG });
    pl.set(`R${r}`, area * p.paintSides, { f: `O${r}*${p.paintSides}`, z: M2 });
    plateRows.push({ material: p.material, thk: p.thk, area });
    t.qty += p.qty; t.area += area; t.kg += each * p.qty; t.paint += area * p.paintSides;
    r++;
  }
  totals(r, 6, [["M", t.qty, "0"], ["O", t.area, M2], ["Q", t.kg, KG], ["R", t.paint, M2]]);
  const plateEnd = Math.max(r - 1, 6);

  r += 2;
  pl.set(`A${r}`, "Part list — Bars (1D)", { s: "title" });
  r += 2;
  pl.head(r, ["Assembly", "POS", "Part No. / Description", "Type", "Material", "Profile / size", "Length (mm)", "Qty / asm", "Sets", "Total qty", "kg / m", "Total length (m)", "Weight each (kg)", "Weight total (kg)", "Paint m² per m", "Paint area (m²)", "Scope", "Work order", "Remark"]);
  r++;
  const barFirst = r;
  const barRows: { profile: string; material: string; m: number }[] = [];
  const b = { qty: 0, m: 0, kg: 0, paint: 0 };
  for (const p of d.bars) {
    const [perAsm, sets] = split(p.qtyPerAsm, p.qty);
    const len = (p.length * p.qty) / 1000, each = (p.length * (p.kgm ?? 0)) / 1000, paint = len * (p.paintPerM ?? 0);
    for (const [col, v] of [["A", p.assembly], ["B", p.pos], ["C", p.description], ["D", p.type], ["E", p.material], ["F", p.profile], ["Q", p.scope], ["R", p.workOrder], ["S", p.remark]] as const) pl.set(`${col}${r}`, v);
    pl.set(`G${r}`, p.length, { s: "input" });
    pl.set(`H${r}`, perAsm, { s: "input" });
    pl.set(`I${r}`, sets, { s: "input" });
    pl.set(`J${r}`, p.qty, { f: `H${r}*I${r}` });
    pl.set(`K${r}`, p.kgm, { s: "input", z: M2 });
    pl.set(`L${r}`, len, { f: `G${r}*J${r}/1000`, z: M2 });
    pl.set(`M${r}`, each, { f: `G${r}*K${r}/1000`, z: KG });
    pl.set(`N${r}`, each * p.qty, { f: `M${r}*J${r}`, z: KG });
    pl.set(`O${r}`, p.paintPerM, { s: "input", z: M2 });
    pl.set(`P${r}`, paint, { f: `L${r}*O${r}`, z: M2 });
    barRows.push({ profile: p.profile, material: p.material, m: len });
    b.qty += p.qty; b.m += len; b.kg += each * p.qty; b.paint += paint;
    r++;
  }
  totals(r, barFirst, [["J", b.qty, "0"], ["L", b.m, M2], ["N", b.kg, KG], ["P", b.paint, M2]]);
  const barEnd = Math.max(r - 1, barFirst);

  // accessories: bought, never nested, so they are not part of scrap and cost
  r += 2;
  pl.set(`A${r}`, "Part list — Accessories", { s: "title" });
  r += 2;
  pl.head(r, ["Assembly", "POS", "Description", "Standard / Material", "Unit", "Qty / asm", "Sets", "Total qty", "Unit weight (kg)", "Total weight (kg)", "Scope", "Work order", "Remark"]);
  r++;
  const accFirst = r;
  const a = { qty: 0, kg: 0 };
  for (const p of d.accessories) {
    const [perAsm, sets] = split(p.qtyPerAsm, p.qty);
    const kg = (p.unitKg ?? 0) * p.qty;
    for (const [col, v] of [["A", p.assembly], ["B", p.pos], ["C", p.description], ["D", p.material], ["E", p.unit], ["K", p.scope], ["L", p.workOrder], ["M", p.remark]] as const) pl.set(`${col}${r}`, v);
    pl.set(`F${r}`, perAsm, { s: "input" });
    pl.set(`G${r}`, sets, { s: "input" });
    pl.set(`H${r}`, p.qty, { f: `F${r}*G${r}` });
    pl.set(`I${r}`, p.unitKg, { s: "input", z: M2 });
    pl.set(`J${r}`, kg, { f: `H${r}*I${r}`, z: KG });
    a.qty += p.qty; a.kg += kg;
    r++;
  }
  totals(r, accFirst, [["H", a.qty, "0"], ["J", a.kg, KG]]);

  // ------------------------------------------------------------ scrap & cost
  const sc = maker(COST, [42, 9, 11, 11, 14, 12, 10, 9, 14, 12, 11, 13, 10, 13, 11, 13, 13, 12, 13, 13, 13, 13, 24, 11]);
  sc.set("A1", "Scrap & Cost analysis", { s: "title" }); sc.sheet.merges.push("A1:X2");
  sc.set("A3", "Yellow cells are inputs you can change; everything else is a formula. Prices in LE.", { s: "note" });
  for (const [ref, to, text] of [["A4", "E4", "1 · What was used and bought"], ["F4", "O4", "2 · Primary scrap and what can be reused"], ["P4", "X4", "3 · Scrap sale and final result"]]) { sc.set(ref, text, { s: "band" }); sc.sheet.merges.push(`${ref}:${to}`); }
  sc.head(5, ["Item", "Thk (mm)", "Sheet L (mm)", "Sheet W (mm)", "Used Area m2 (bars: m)", "Used Weight", "Cost /kg", "Buy QTY", "Buy Area m2 (bars: m)", "buy Weight", "Primary Scrap", "Cost Used (LE)", "% Used Later", "Weight Scrap used later", "Used Later Price", "Used later Cost", "used later price", "Scrap Weight", "Selled Scrap Cost", "Selled Scrap price", "scrap value", "Value Used", "Buy Cost (LE)", "Actual Scrap"]);

  const keys = ["E", "F", "I", "J", "L", "N", "P", "Q", "R", "S", "T", "U", "V", "W"] as const;
  const T = Object.fromEntries(keys.map((k) => [k, 0])) as Record<(typeof keys)[number], number>;
  const stockRows: { item: string; type: string; row: number; qty: number; buyKg: number; usedKg: number; buyQ: number; usedQ: number; remain: string }[] = [];

  /** Columns E..X, the same for sheets and bars. `kgPer` turns column E / I (m² or m) into kg. */
  const costRow = (n: number, o: { item: string; type: string; used: number; usedF?: string; buy: number; buyF: string; qty: number; kgPer: number; kgF: string; cost: number | null; priceCell: number; price: number; reuse: number; remain: string }) => {
    const F = o.used * o.kgPer, J = o.buy * o.kgPer, G = o.cost ?? o.price / 1000;
    const N = (J - F) * o.reuse, R = J - F - N, L = F * G, P_ = N * G, Q = N * G, S = R * G, Tv = R * PRICES.sellKg, U = S - Tv + (P_ - Q), V = L + Tv + Q, W = G * J;
    sc.set(`E${n}`, o.used, o.usedF ? { f: o.usedF, z: M2 } : { z: M2, s: "input" });
    sc.set(`F${n}`, F, { f: `E${n}${o.kgF}`, z: KG });
    sc.set(`G${n}`, G, o.cost === null ? { f: `$B$${o.priceCell}/1000`, z: KG } : { z: KG, s: "input" });
    sc.set(`H${n}`, o.qty, { s: "input", z: "0" });
    sc.set(`I${n}`, o.buy, { f: o.buyF, z: M2 });
    sc.set(`J${n}`, J, { f: `I${n}${o.kgF}`, z: KG });
    sc.set(`K${n}`, J ? 1 - F / J : 0, { f: `IF(J${n}=0,0,1-F${n}/J${n})`, z: PCT });
    sc.set(`L${n}`, L, { f: `F${n}*G${n}`, z: MONEY });
    sc.set(`M${n}`, o.reuse, { s: "input", z: "0%" });
    sc.set(`N${n}`, N, { f: `(J${n}-F${n})*M${n}`, z: KG });
    sc.set(`O${n}`, G, { f: `G${n}`, z: KG, s: "input" });
    sc.set(`P${n}`, P_, { f: `N${n}*G${n}`, z: MONEY });
    sc.set(`Q${n}`, Q, { f: `N${n}*O${n}`, z: MONEY });
    sc.set(`R${n}`, R, { f: `J${n}-F${n}-N${n}`, z: KG });
    sc.set(`S${n}`, S, { f: `R${n}*G${n}`, z: MONEY });
    sc.set(`T${n}`, Tv, { f: `R${n}*$B$${A.sell}`, z: MONEY });
    sc.set(`U${n}`, U, { f: `(S${n}-T${n})+(P${n}-Q${n})`, z: MONEY });
    sc.set(`V${n}`, V, { f: `L${n}+T${n}+Q${n}`, z: MONEY });
    sc.set(`W${n}`, W, { f: `G${n}*J${n}`, z: MONEY });
    sc.set(`X${n}`, W ? 1 - V / W : 0, { f: `IF(W${n}=0,0,1-V${n}/W${n})`, z: PCT });
    const add = { E: o.used, F, I: o.buy, J, L, N, P: P_, Q, R, S, T: Tv, U, V, W };
    for (const k of keys) T[k] += add[k];
    stockRows.push({ item: o.item, type: o.type, row: n, qty: o.qty, buyKg: J, usedKg: F, buyQ: o.buy, usedQ: o.used, remain: o.remain });
  };

  let n = first;
  for (const s of d.plateStock) {
    const buy = sum(s.sizes.map((z) => z.qty * z.w * z.h)) / 1e6;
    const one = s.sizes.length === 1 ? s.sizes[0] : null;
    const item = `${s.thk} mm${s.material ? ` · ${s.material}` : ""}: ${s.sizes.map((z) => `${z.qty} x ${z.w}x${z.h}`).join(" + ")}`;
    sc.set(`A${n}`, item);
    sc.set(`B${n}`, s.thk, { s: "input" });
    sc.set(`C${n}`, one ? one.w : null, { s: "input" });
    sc.set(`D${n}`, one ? one.h : null, { s: "input" });
    // used area from the part list when it adds up to what was nested, otherwise the nest's own figure
    const rng = (col: string) => `${P}!$${col}$6:$${col}$${plateEnd}`;
    const byThk = plateRows.filter((x) => x.thk === s.thk);
    const byBoth = byThk.filter((x) => s.material && norm(x.material) === norm(s.material));
    let used = s.usedM2, usedF: string | undefined;
    if (agrees(sum(byBoth.map((x) => x.area)), s.usedM2)) { used = sum(byBoth.map((x) => x.area)); usedF = `SUMIFS(${rng("O")},${rng("F")},B${n},${rng("E")},${crit(byBoth[0].material)})`; }
    else if (agrees(sum(byThk.map((x) => x.area)), s.usedM2)) { used = sum(byThk.map((x) => x.area)); usedF = `SUMIFS(${rng("O")},${rng("F")},B${n})`; }
    const buyF = one ? `H${n}*C${n}*D${n}/1000000` : `(${s.sizes.map((z) => `${z.qty}*${z.w}*${z.h}`).join("+")})/1000000`;
    costRow(n, { item, type: "2D", used, usedF, buy, buyF, qty: sum(s.sizes.map((z) => z.qty)), kgPer: (s.thk * 7850) / 1000, kgF: `*B${n}/1000*$B$${A.density}`, cost: s.costPerKg, priceCell: A.plate, price: PRICES.plateTon, reuse: s.reuseShare, remain: s.remain });
    n++;
  }
  for (const s of d.barStock) {
    const buy = sum(s.lengths.map((z) => z.qty * z.mm)) / 1000;
    const one = s.lengths.length === 1 ? s.lengths[0] : null;
    const item = `${s.profile}${s.material ? ` · ${s.material}` : ""}: ${s.lengths.map((z) => `${z.qty} x L=${z.mm}`).join(" + ")}`;
    sc.set(`A${n}`, item);
    sc.set(`C${n}`, one ? one.mm : null, { s: "input" });
    const rng = (col: string) => `${P}!$${col}$${barFirst}:$${col}$${barEnd}`;
    const rows = barRows.filter((x) => norm(x.profile) === norm(s.profile) && (!s.material || norm(x.material) === norm(s.material)));
    let used = s.usedM, usedF: string | undefined;
    if (agrees(sum(rows.map((x) => x.m)), s.usedM) && new Set(rows.map((x) => x.profile)).size === 1) {
      used = sum(rows.map((x) => x.m));
      usedF = `SUMIFS(${rng("L")},${rng("F")},${crit(rows[0].profile)}${s.material ? `,${rng("E")},${crit(rows[0].material)}` : ""})`;
    }
    const buyF = one ? `H${n}*C${n}/1000` : `(${s.lengths.map((z) => `${z.qty}*${z.mm}`).join("+")})/1000`;
    costRow(n, { item, type: "1D", used, usedF, buy, buyF, qty: sum(s.lengths.map((z) => z.qty)), kgPer: s.kgm ?? 0, kgF: `*${s.kgm ?? 0}`, cost: s.costPerKg, priceCell: A.section, price: PRICES.sectionTon, reuse: s.reuseShare, remain: s.remain });
    n++;
  }
  if (!nStock) sc.set(`A${first}`, "Nothing has been nested yet.", { s: "note" });

  sc.set(`A${total}`, "TOTAL", { s: "total" });
  for (const k of keys) sc.set(`${k}${total}`, T[k], { f: `SUM(${k}${first}:${k}${last})`, z: ["E", "I", "F", "J", "N", "R"].includes(k) ? KG : MONEY, s: "total" });
  const K = T.J ? 1 - T.F / T.J : 0, X = T.W ? 1 - T.V / T.W : 0;
  sc.set(`K${total}`, K, { f: `IF(J${total}=0,0,1-F${total}/J${total})`, z: PCT, s: "total" });
  sc.set(`X${total}`, X, { f: `IF(W${total}=0,0,1-V${total}/W${total})`, z: PCT, s: "total" });

  sc.set(`A${total + 3}`, "Assumptions", { s: "band" });
  for (const [row, label, value] of [[A.plate, "St37 plate cost (LE / ton)", PRICES.plateTon], [A.section, "Hot-rolled section cost (LE / ton)", PRICES.sectionTon], [A.sell, "Scrap sale price (LE / kg)", PRICES.sellKg], [A.density, "Steel density (kg / m³)", 7850]] as const) {
    sc.set(`A${row}`, label);
    sc.set(`B${row}`, value, { s: "input", z: MONEY });
  }
  const usedPct = div(T.U, T.L);
  sc.set(`W${total + 3}`, "Scrap % from Bought Mat."); sc.set(`X${total + 3}`, X, { f: `X${total}`, z: PCT });
  sc.set(`W${total + 4}`, "Scrap % from Used Mat."); sc.set(`X${total + 4}`, usedPct, { f: `IF(L${total}=0,0,U${total}/L${total})`, z: PCT });

  // ------------------------------------------------------------ overview
  const ov = maker(OVERVIEW, [42, 16, 16, 18, 30, 22, 22, 14, 14, 34]);
  ov.set("A1", "Overview", { s: "title" });
  ov.set("A2", "Project"); ov.set("B2", d.projectName, { f: `${P}!B2` });
  ov.set("A3", "Date"); ov.set("B3", d.date, { f: `${P}!B3` });
  const rawHead = 6, rawFirst = rawHead + 1, rawTotal = rawFirst + Math.max(nStock, 1);
  const rawKg = sum(stockRows.map((x) => x.buyKg)), rawUsed = sum(stockRows.map((x) => x.usedKg));

  ov.set("A5", "1 · Raw material to buy (plates and bars)", { s: "band" });
  ov.head(rawHead, ["Source", "Type", "Qty", "Bought (kg)", "Used (kg)", "Bought area m² (bars: m)", "Used area m² (bars: m)", "Utilization %", "Scrap %", "Remain can be used later"]);
  stockRows.forEach((x, i) => {
    const row = rawFirst + i, util = div(x.usedKg, x.buyKg) * 100;
    const link = (col: string, from: string, v: string | number, z?: string) => ov.set(`${col}${row}`, v, { f: `${C}!${from}${x.row}`, z });
    link("A", "A", x.item); ov.set(`B${row}`, x.type);
    link("C", "H", x.qty, "0"); link("D", "J", x.buyKg, KG); link("E", "F", x.usedKg, KG); link("F", "I", x.buyQ, M2); link("G", "E", x.usedQ, M2);
    ov.set(`H${row}`, util, { f: `IF(D${row}=0,0,E${row}/D${row}*100)`, z: "0.0" });
    ov.set(`I${row}`, 100 - util, { f: `100-H${row}`, z: "0.0" });
    ov.set(`J${row}`, x.remain || "—");
  });
  ov.set(`A${rawTotal}`, "TOTAL", { s: "total" });
  for (const [col, v, z] of [["C", sum(stockRows.map((x) => x.qty)), "0"], ["D", rawKg, KG], ["E", rawUsed, KG]] as const) ov.set(`${col}${rawTotal}`, v, { f: `SUM(${col}${rawFirst}:${col}${rawTotal - 1})`, z, s: "total" });
  ov.set(`H${rawTotal}`, div(rawUsed, rawKg) * 100, { f: `IF(D${rawTotal}=0,0,E${rawTotal}/D${rawTotal}*100)`, z: "0.0", s: "total" });

  let o = rawTotal + 3;
  ov.set(`A${o++}`, "2 · Scrap — primary, and after reusing and selling what is left", { s: "band" });
  ov.head(o++, ["", "Weight (kg)", "% of bought", "Value (LE)"]);
  const at = (col: string) => `${C}!${col}${total}`;
  const line = (label: string, kg: [number, string] | null, share: [number, string], value: [number, string]) => {
    ov.set(`A${o}`, label);
    if (kg) ov.set(`B${o}`, kg[0], { f: kg[1], z: KG });
    ov.set(`C${o}`, share[0], { f: share[1], z: PCT });
    ov.set(`D${o}`, value[0], { f: value[1], z: MONEY });
    o++;
  };
  const ofBought = (col: string) => `IF(${at("J")}=0,0,${at(col)}/${at("J")})`;
  line("Bought", [T.J, at("J")], [T.J ? 1 : 0, `IF(${at("J")}=0,0,1)`], [T.W, at("W")]);
  line("Used in parts", [T.F, at("F")], [div(T.F, T.J), ofBought("F")], [T.L, at("L")]);
  line("Primary scrap (bought − used)", [T.J - T.F, `${at("J")}-${at("F")}`], [K, at("K")], [T.W - T.L, `${at("W")}-${at("L")}`]);
  line("Kept to use later (offcuts reused)", [T.N, at("N")], [div(T.N, T.J), ofBought("N")], [T.P, at("P")]);
  line("Sold as scrap (what is left)", [T.R, at("R")], [div(T.R, T.J), ofBought("R")], [T.T, at("T")]);
  line("Scrap % from Bought Mat.", null, [X, `${C}!X${total + 3}`], [X * T.W, `${C}!X${total + 3}*${at("W")}`]);
  line("Scrap % from Used Mat.", null, [usedPct, `${C}!X${total + 4}`], [usedPct * T.L, `${C}!X${total + 4}*${at("L")}`]);
  if (d.notes.length) {
    o++;
    ov.set(`A${o++}`, "Not nested / warnings", { s: "band" });
    for (const note of d.notes) ov.set(`A${o++}`, note, { s: "note" });
  }

  return [pl.sheet, sc.sheet, ov.sheet];
}
