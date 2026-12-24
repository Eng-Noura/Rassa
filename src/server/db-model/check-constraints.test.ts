/**
 * Behaviour tests for the hand-written CHECK constraints that no other test names. Each case starts from a row that is
 * accepted, shows that the boundary values are accepted, and shows that each bad value is rejected BY THAT CONSTRAINT.
 * Skipped without TEST_DATABASE_URL (see test-db.ts).
 */
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { Client } from "pg";
import { expectDbError, hasTestDatabase, openTestSchema, type TestSchema } from "./test-db";

const d = describe.skipIf(!hasTestDatabase);
let ts: TestSchema;
let c: Client;

const q = (sql: string) => c.query(sql);
const part = (id: string, type: string, itemNo: number, unit = "PCS") =>
  q(`INSERT INTO takeoff_parts(id,"itemNo",description,"partType",quantity,unit,"drawingId","updatedAt") VALUES('${id}',${itemNo},'${id}','${type}',1,'${unit}','d1',now())`);

/** table, row selector, fixture that creates one valid row, then assignments that must be accepted / rejected. */
interface Case { constraint: string; table: string; where: string; setup: () => Promise<unknown>; ok: string[]; bad: string[] }

const accessory = async () => { await part("ac", "ACCESSORY", 1, "M"); await q(`INSERT INTO accessory_props("partId") VALUES('ac')`); };
const cone = async () => { await part("co", "CONE", 1); await q(`INSERT INTO cone_props("partId","bottomDiameterMm","topDiameterMm","heightMm","thicknessMm") VALUES('co',1000,500,800,8)`); };
const geometry = async () => {
  await part("co", "CONE", 1);
  await q(`INSERT INTO part_geometries("partId","partType",source,outline,"extentXMm","extentYMm","updatedAt") VALUES('co','CONE','MANUAL','[{"x":0,"y":0},{"x":1,"y":0},{"x":1,"y":1}]',1,1,now())`);
};
const takeoff = () => part("pl", "PLATE", 1);
const workspace = (kind: string) => q(`INSERT INTO nesting_workspaces(id,kind,name,"projectId","updatedAt") VALUES('w','${kind}','Nest','p1',now())`);
const result = async (kind: string) => { await workspace(kind); await q(`INSERT INTO nesting_results(id,kind,"basedOnWorkspaceVersion","workspaceId") VALUES('r','${kind}',1,'w')`); };
const sheet = async () => { await result("TWO_D"); await q(`INSERT INTO nesting_sheets(id,"sheetNumber","thicknessMm","lengthMm","widthMm","resultId") VALUES('sh',1,10,3000,1500,'r')`); };
const bar = async () => { await result("ONE_D"); await q(`INSERT INTO nesting_bars(id,"barNumber","lengthMm","resultId","sectionId","sectionCategory") VALUES('b',1,12000,'r','sec','PROFILE')`); };
const cut = async () => {
  await bar();
  await part("hr", "HOT_ROLLED", 1);
  await q(`INSERT INTO nesting_items(id,kind,"partType",quantity,"workspaceId","partId","updatedAt") VALUES('i','ONE_D','HOT_ROLLED',1,'w','hr',now())`);
  await q(`INSERT INTO nesting_cuts(id,"instanceNo",sequence,"offsetMm","lengthMm","workspaceId","resultId","barId","itemId") VALUES('cut',1,1,10,1000,'w','r','b','i')`);
};
const nestingItem = async () => {
  await workspace("TWO_D");
  await part("pl", "PLATE", 1);
  await q(`INSERT INTO nesting_items(id,kind,"partType",quantity,"workspaceId","partId","updatedAt") VALUES('i','TWO_D','PLATE',1,'w','pl',now())`);
};
const section = async () => undefined; // the shared reference section 'sec'

const k = (constraint: string, table: string, where: string, setup: Case["setup"], ok: string[], bad: string[]): Case => ({ constraint, table, where, setup, ok, bad });
const PART = `"partId"='co'`;

const cases: Case[] = [
  k("accessory_props_type_ck", "accessory_props", `"partId"='ac'`, accessory, [], [`"partType"='PLATE'`]),
  k("accessory_props_unit_weight_ck", "accessory_props", `"partId"='ac'`, accessory, [`"unitWeightKg"=0`, `"unitWeightKg"=NULL`], [`"unitWeightKg"=-1`]),
  k("cone_props_type_ck", "cone_props", PART, cone, [], [`"partType"='PLATE'`]),
  k("cone_props_dims_ck", "cone_props", PART, cone, [`"topDiameterMm"=0`], [`"topDiameterMm"=-1`, `"heightMm"=0`, `"thicknessMm"=0`]),
  k("linear_sections_paint_ck", "linear_sections", `id='sec'`, section, [`"paintAreaPerMeterM2"=0.5`, `"paintAreaPerMeterM2"=NULL`], [`"paintAreaPerMeterM2"=0`]),
  k("linear_sections_designation_ck", "linear_sections", `id='sec'`, section, [`designation='X'`], [`designation='   '`]),
  k("part_geometries_holes_ck", "part_geometries", PART, geometry, [`holes='[]'`, `holes=NULL`], [`holes='{}'`]),
  k("part_geometries_shape_params_ck", "part_geometries", PART, geometry, [`"shapeParams"='{}'`, `"shapeParams"=NULL`], [`"shapeParams"='[]'`]),
  k("part_geometries_extent_ck", "part_geometries", PART, geometry, [`"extentXMm"=0.001`], [`"extentXMm"=0`, `"extentYMm"=-1`]),
  k("part_geometries_source_ck", "part_geometries", PART, geometry, [`source='SHAPE', "shapeParams"='{}'`], [`source='SHAPE', "shapeParams"=NULL`, `source='MANUAL', "sourceFileId"='f'`]),
  k("takeoff_parts_qty_per_assembly_ck", "takeoff_parts", `id='pl'`, takeoff, [`"qtyPerAssembly"=1`], [`"qtyPerAssembly"=0`]),
  k("takeoff_parts_buy_weight_ck", "takeoff_parts", `id='pl'`, takeoff, [`"buyWeightKg"=0`, `"buyWeightKg"=NULL`], [`"buyWeightKg"=-1`]),
  k("takeoff_parts_version_ck", "takeoff_parts", `id='pl'`, takeoff, [`version=1`], [`version=0`]),
  k("nesting_workspaces_name_ck", "nesting_workspaces", `id='w'`, () => workspace("TWO_D"), [`name='A'`], [`name='  '`]),
  k("nesting_workspaces_version_ck", "nesting_workspaces", `id='w'`, () => workspace("TWO_D"), [`version=1`], [`version=0`]),
  k("nesting_items_version_ck", "nesting_items", `id='i'`, nestingItem, [`version=1`], [`version=0`]),
  k("nesting_results_based_on_ck", "nesting_results", `id='r'`, () => result("TWO_D"), [`"basedOnWorkspaceVersion"=1`], [`"basedOnWorkspaceVersion"=0`]),
  k("nesting_sheets_kind_ck", "nesting_sheets", `id='sh'`, sheet, [], [`kind='ONE_D'`]),
  k("nesting_sheets_dims_ck", "nesting_sheets", `id='sh'`, sheet, [`"widthMm"=3000`], [`"sheetNumber"=0`, `"thicknessMm"=0`, `"widthMm"=0`, `"widthMm"=3001`]),
  k("nesting_bars_kind_ck", "nesting_bars", `id='b'`, bar, [], [`kind='TWO_D'`]),
  k("nesting_bars_dims_ck", "nesting_bars", `id='b'`, bar, [`"barNumber"=1`], [`"barNumber"=0`, `"lengthMm"=0`]),
  k("nesting_cuts_ck", "nesting_cuts", `id='cut'`, cut, [`"offsetMm"=0`], [`"instanceNo"=0`, `sequence=0`, `"offsetMm"=-1`, `"lengthMm"=0`]),
];

d("Phase 1 CHECK constraints", () => {
  beforeAll(async () => {
    ts = await openTestSchema();
    c = ts.client;
    await q(`INSERT INTO users(id,name,email,password,"updatedAt") VALUES('u1','Tester','t@example.test','x',now())`);
    await q(`INSERT INTO customers(id,code,name,"updatedAt") VALUES('c1','C1','Customer',now())`);
    await q(`INSERT INTO projects(id,number,name,"updatedAt","customerId","createdById") VALUES('p1','P-1','Project 1',now(),'c1','u1')`);
    await q(`INSERT INTO takeoff_drawings(id,"drawingNumber",title,"updatedAt","projectId") VALUES('d1','D1','Drawing 1',now(),'p1')`);
    await q(`INSERT INTO material_grades(id,material,grade,"updatedAt") VALUES('g','Carbon steel','S355JR',now())`);
    await q(`INSERT INTO linear_sections(id,category,designation,"profileFamily","weightPerMeterKg","updatedAt") VALUES('sec','PROFILE','IPE 120','I_BEAM',10.4,now())`);
  });
  afterAll(async () => { if (ts) await ts.drop(); });
  beforeEach(async () => { await q("BEGIN"); });
  afterEach(async () => { await q("ROLLBACK"); });

  it.each(cases)("$constraint accepts valid values and rejects invalid ones", async ({ constraint, table, where, setup, ok, bad }) => {
    await setup();
    for (const set of ok) expect((await q(`UPDATE ${table} SET ${set} WHERE ${where}`)).rowCount, set).toBe(1);
    for (const set of bad) {
      await q("SAVEPOINT bad_value"); // each bad value starts from the same valid row
      const e = await expectDbError(c, `UPDATE ${table} SET ${set} WHERE ${where}`);
      expect([e.code, e.constraint], set).toEqual(["23514", constraint]);
      await q("RELEASE SAVEPOINT bad_value");
    }
  });
});
