/**
 * Phase 1 — model-level tests against a real PostgreSQL (skipped without TEST_DATABASE_URL, see test-db.ts).
 * Each test runs in a transaction that is rolled back; constraint violations are asserted with expectDbError().
 */
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, beforeAll, beforeEach, afterEach, describe, expect, it } from "vitest";
import { Client } from "pg";
import { expectDbError, hasTestDatabase, openTestSchema, repoRoot, type TestSchema } from "./test-db";

const d = describe.skipIf(!hasTestDatabase);
const FK = "23503", UNIQUE = "23505";

let ts: TestSchema;
let c: Client;
let n = 0;
const nextNo = () => ++n;

// ---- row builders (raw SQL on purpose: the tests exercise the database, not an ORM) -------------------------------
const part = (id: string, type: string, o: { quantity?: number; unit?: string; drawing?: string; itemNo?: number; grade?: string | null; batch?: string | null; key?: string | null; description?: string } = {}) =>
  c.query(
    `INSERT INTO takeoff_parts(id,"itemNo",description,"partType",quantity,unit,"drawingId","materialGradeId","importBatchId","sourceKey","updatedAt")
     VALUES($1,$2,$3,$4::"PartType",$5,$6::"QuantityUnit",$7,$8,$9,$10,now())`,
    [id, o.itemNo ?? nextNo(), o.description ?? `part ${id}`, type, o.quantity ?? 1, o.unit ?? "PCS", o.drawing ?? "d1", o.grade ?? null, o.batch ?? null, o.key ?? null],
  );
const plate = (id: string, o: { L?: number; W?: number; T?: number; shape?: string; gross?: number | null; cut?: number; type?: string } = {}) =>
  c.query(`INSERT INTO plate_props("partId","partType","lengthMm","widthMm","thicknessMm",shape,"grossAreaM2","cutoutAreaM2") VALUES($1,$2::"PartType",$3,$4,$5,$6::"PlateShape",$7,$8)`,
    [id, o.type ?? "PLATE", o.L ?? 500, o.W ?? 300, o.T ?? 10, o.shape ?? "RECTANGLE", o.gross ?? null, o.cut ?? 0]);
const plateRow = async (id: string, o: Parameters<typeof plate>[1] = {}) => { await part(id, "PLATE"); await plate(id, o); };
const linear = (id: string, type: string, sectionId: string, cat: string, len = 6000) =>
  c.query(`INSERT INTO linear_part_props("partId","partType","sectionId","sectionCategory","lengthMm") VALUES($1,$2::"PartType",$3,$4::"LinearCategory",$5)`, [id, type, sectionId, cat, len]);
const linearRow = async (id: string, type: string, sectionId: string, cat: string) => { await part(id, type); await linear(id, type, sectionId, cat); };
const workspace = (id: string, kind: string, name = id) => c.query(`INSERT INTO nesting_workspaces(id,kind,name,"projectId","updatedAt") VALUES($1,$2::"NestingKind",$3,'p1',now())`, [id, kind, name]);
const item = (id: string, ws: string, kind: string, partId: string, partType: string, qty = 1) =>
  c.query(`INSERT INTO nesting_items(id,kind,"partType",quantity,"workspaceId","partId","updatedAt") VALUES($1,$2::"NestingKind",$3::"PartType",$4,$5,$6,now())`, [id, kind, partType, qty, ws, partId]);
const result = (id: string, ws: string, kind: string) => c.query(`INSERT INTO nesting_results(id,kind,"basedOnWorkspaceVersion","workspaceId") VALUES($1,$2::"NestingKind",1,$3)`, [id, kind, ws]);
const sheet = (id: string, resultId: string, no = 1) => c.query(`INSERT INTO nesting_sheets(id,"sheetNumber","thicknessMm","lengthMm","widthMm","resultId") VALUES($1,$2,10,3000,1500,$3)`, [id, no, resultId]);
const bar = (id: string, resultId: string, no = 1) => c.query(`INSERT INTO nesting_bars(id,"barNumber","lengthMm","resultId","sectionId","sectionCategory") VALUES($1,$2,12000,$3,'sec_ipe','PROFILE')`, [id, no, resultId]);
const placement = (id: string, resultId: string, ws: string, sheetId: string, itemId: string, inst = 1) =>
  c.query(`INSERT INTO nesting_placements(id,"instanceNo","xMm","yMm","workspaceId","resultId","sheetId","itemId") VALUES($1,$2,0,0,$3,$4,$5,$6)`, [id, inst, ws, resultId, sheetId, itemId]);
const cut = (id: string, resultId: string, ws: string, barId: string, itemId: string, inst = 1, seq = 1) =>
  c.query(`INSERT INTO nesting_cuts(id,"instanceNo",sequence,"offsetMm","lengthMm","workspaceId","resultId","barId","itemId") VALUES($1,$2,$3,0,1000,$4,$5,$6,$7)`, [id, inst, seq, ws, resultId, barId, itemId]);
const count = async (table: string, where = "true", params: unknown[] = []) => Number((await c.query(`SELECT count(*) FROM ${table} WHERE ${where}`, params)).rows[0].count);

d("Phase 1 database model", () => {
  beforeAll(async () => {
    ts = await openTestSchema({ applyAll: true });
    c = ts.client;
    // committed reference data used by every test
    await c.query(`INSERT INTO users(id,name,email,password,"updatedAt") VALUES('u1','Tester','t@example.test','x',now())`);
    await c.query(`INSERT INTO customers(id,code,name,"updatedAt") VALUES('c1','C1','Customer',now())`);
    await c.query(`INSERT INTO projects(id,number,name,"updatedAt","customerId","createdById") VALUES('p1','P-1','Project 1',now(),'c1','u1')`);
    await c.query(`INSERT INTO takeoff_drawings(id,"drawingNumber",title,"updatedAt","projectId") VALUES('d1','D1','Drawing 1',now(),'p1')`);
    await c.query(`INSERT INTO material_grades(id,material,grade,"updatedAt") VALUES('g355','Carbon steel','S355JR',now()),('g235','Carbon steel','S235JR',now())`);
    await c.query(`INSERT INTO linear_sections(id,category,designation,"profileFamily","weightPerMeterKg","updatedAt") VALUES('sec_ipe','PROFILE','IPE 120','I_BEAM',10.4,now())`);
    await c.query(`INSERT INTO linear_sections(id,category,designation,"widthMm","thicknessMm","updatedAt") VALUES('sec_fb','FLAT_BAR','FB 60x6',60,6,now())`);
    await c.query(`INSERT INTO linear_sections(id,category,designation,"barShape","sizeMm","updatedAt") VALUES('sec_bar','BAR','Ø20','ROUND',20,now())`);
    await c.query(`INSERT INTO linear_sections(id,category,designation,"pipeShape","outerWidthMm","wallThicknessMm","updatedAt") VALUES('sec_pipe','PIPE','CHS 60.3x3.2','ROUND',60.3,3.2,now())`);
  });
  afterAll(async () => { if (ts) await ts.drop(); });
  beforeEach(async () => { await c.query("BEGIN"); });
  afterEach(async () => { await c.query("ROLLBACK"); });

  // ------------------------------------------------------------------------------------------------------------------
  describe("1-4. part types, optional DXF / geometry, type-specific properties", () => {
    it("every supported part type is stored with its own properties", async () => {
      await plateRow("pl", { L: 1000, W: 500, T: 12 });
      await part("co", "CONE");
      await c.query(`INSERT INTO cone_props("partId","bottomDiameterMm","topDiameterMm","heightMm","thicknessMm") VALUES('co',1000,500,800,8)`);
      await linearRow("hr", "HOT_ROLLED", "sec_ipe", "PROFILE");
      await linearRow("fb", "FLAT_BAR", "sec_fb", "FLAT_BAR");
      await linearRow("ba", "BAR", "sec_bar", "BAR");
      await linearRow("pi", "PIPE", "sec_pipe", "PIPE");
      await part("ac", "ACCESSORY", { quantity: 12.5, unit: "M" });
      await c.query(`INSERT INTO accessory_props("partId",standard,size,"unitWeightKg") VALUES('ac','ISO 4017','M16x60',0.1)`);

      const types = (await c.query(`SELECT "partType" FROM takeoff_parts WHERE id = ANY($1) ORDER BY id`, [["pl", "co", "hr", "fb", "ba", "pi", "ac"]])).rows.map((r) => r.partType);
      expect(new Set(types)).toEqual(new Set(["PLATE", "CONE", "HOT_ROLLED", "FLAT_BAR", "BAR", "PIPE", "ACCESSORY"]));
      const p = (await c.query(`SELECT * FROM plate_props WHERE "partId"='pl'`)).rows[0];
      expect([Number(p.lengthMm), Number(p.widthMm), Number(p.thicknessMm)]).toEqual([1000, 500, 12]);
      const k = (await c.query(`SELECT * FROM cone_props WHERE "partId"='co'`)).rows[0];
      expect([Number(k.bottomDiameterMm), Number(k.topDiameterMm), Number(k.heightMm), Number(k.thicknessMm)]).toEqual([1000, 500, 800, 8]);
      const a = (await c.query(`SELECT p.quantity, p.unit, a.* FROM takeoff_parts p JOIN accessory_props a ON a."partId"=p.id WHERE p.id='ac'`)).rows[0];
      expect([Number(a.quantity), a.unit, a.standard, a.size]).toEqual([12.5, "M", "ISO 4017", "M16x60"]);
      // linear parts reach their section through typed columns
      const l = (await c.query(`SELECT s.category, s.designation, lp."lengthMm" FROM linear_part_props lp JOIN linear_sections s ON s.id=lp."sectionId" WHERE lp."partId"='fb'`)).rows[0];
      expect([l.category, l.designation, Number(l.lengthMm)]).toEqual(["FLAT_BAR", "FB 60x6", 6000]);
    });

    it("a part exists without any DXF, source file, import batch or geometry", async () => {
      await plateRow("pl");
      expect(await count("part_geometries", `"partId"='pl'`)).toBe(0);
      expect(await count("source_files")).toBe(0);
      expect((await c.query(`SELECT "importBatchId","sourceType" FROM takeoff_parts WHERE id='pl'`)).rows[0]).toEqual({ importBatchId: null, sourceType: "MANUAL" });
    });

    it("a part can carry optional geometry, and the geometry survives the loss of its DXF file", async () => {
      await plateRow("pl");
      await c.query(`INSERT INTO source_files(id,kind,"fileName","storagePath","sizeBytes",sha256,"projectId") VALUES('f1','DXF','a.dxf','/x/a.dxf',10,'aa','p1')`);
      await c.query(`INSERT INTO part_geometries("partId","partType",source,outline,"extentXMm","extentYMm","sourceFileId","sourceEntityKey","updatedAt")
                     VALUES('pl','PLATE','DXF','[{"x":0,"y":0},{"x":500,"y":0},{"x":500,"y":300}]',500,300,'f1','contour:1',now())`);
      await c.query(`DELETE FROM source_files WHERE id='f1'`);
      const g = (await c.query(`SELECT "sourceFileId", jsonb_array_length(outline) AS points, "sourceEntityKey" FROM part_geometries WHERE "partId"='pl'`)).rows[0];
      expect(g).toEqual({ sourceFileId: null, points: 3, sourceEntityKey: "contour:1" });
      expect(await count("takeoff_parts", `id='pl'`)).toBe(1);
    });

    it("geometry is only allowed for PLATE and CONE parts, and must be a real polygon", async () => {
      await linearRow("ba", "BAR", "sec_bar", "BAR");
      const e = await expectDbError(c, `INSERT INTO part_geometries("partId","partType",source,outline,"extentXMm","extentYMm","updatedAt") VALUES('ba','BAR','MANUAL','[{"x":0,"y":0},{"x":1,"y":0},{"x":1,"y":1}]',1,1,now())`);
      expect(e.constraint).toBe("part_geometries_type_ck");
      await plateRow("pl");
      const e2 = await expectDbError(c, `INSERT INTO part_geometries("partId","partType",source,outline,"extentXMm","extentYMm","updatedAt") VALUES('pl','PLATE','MANUAL','[{"x":0,"y":0}]',1,1,now())`);
      expect(e2.constraint).toBe("part_geometries_outline_ck");
    });

    it("a property row cannot be attached to a part of another type", async () => {
      await part("co", "CONE");
      expect((await expectDbError(c, `INSERT INTO plate_props("partId","partType","lengthMm","widthMm","thicknessMm") VALUES('co','PLATE',500,300,10)`)).code).toBe(FK); // master says CONE
      expect((await expectDbError(c, `INSERT INTO plate_props("partId","partType","lengthMm","widthMm","thicknessMm") VALUES('co','CONE',500,300,10)`)).constraint).toBe("plate_props_type_ck");
    });

    it("editing ONE dimension never touches another field of the same part (fields are independent columns)", async () => {
      await part("pl", "PLATE", { quantity: 7 });
      await plate("pl", { L: 1000, W: 500, T: 12 });
      const before = (await c.query(`SELECT p.quantity, p."materialGradeId", pp."widthMm", pp."thicknessMm" FROM takeoff_parts p JOIN plate_props pp ON pp."partId"=p.id WHERE p.id='pl'`)).rows[0];
      await c.query(`UPDATE plate_props SET "lengthMm"=1200 WHERE "partId"='pl'`);
      await c.query(`UPDATE plate_props SET "thicknessMm"=16 WHERE "partId"='pl'`);
      const after = (await c.query(`SELECT p.quantity, pp."lengthMm", pp."widthMm", pp."thicknessMm" FROM takeoff_parts p JOIN plate_props pp ON pp."partId"=p.id WHERE p.id='pl'`)).rows[0];
      expect(Number(after.lengthMm)).toBe(1200);
      expect(Number(after.thicknessMm)).toBe(16);
      expect(Number(after.widthMm)).toBe(Number(before.widthMm)); // width untouched
      expect(Number(after.quantity)).toBe(7); // quantity untouched by dimension and thickness edits
    });
  });

  // ------------------------------------------------------------------------------------------------------------------
  describe("11. invalid dimensions and units are rejected by the database", () => {
    const cases: [string, () => Promise<unknown>, string][] = [
      ["plate length < width (Length is the longest side)", async () => { await part("x", "PLATE"); await plate("x", { L: 300, W: 500 }); }, "plate_props_length_ge_width_ck"],
      ["plate thickness 0", async () => { await part("x", "PLATE"); await plate("x", { T: 0 }); }, "plate_props_dims_ck"],
      ["plate negative length", async () => { await part("x", "PLATE"); await plate("x", { L: -1, W: -2 }); }, "plate_props_dims_ck"],
      ["RECTANGLE with a gross area", async () => { await part("x", "PLATE"); await plate("x", { gross: 0.1 }); }, "plate_props_shape_area_ck"],
      ["CIRCLE without a gross area", async () => { await part("x", "PLATE"); await plate("x", { shape: "CIRCLE" }); }, "plate_props_shape_area_ck"],
      ["gross area larger than the bounding box", async () => { await part("x", "PLATE"); await plate("x", { shape: "CUSTOM", L: 500, W: 300, gross: 0.2 }); }, "plate_props_gross_area_ck"],
      ["cut-outs remove the whole plate", async () => { await part("x", "PLATE"); await plate("x", { cut: 0.15 }); }, "plate_props_cutout_ck"],
      ["cone top diameter >= bottom", async () => { await part("x", "CONE"); await c.query(`INSERT INTO cone_props("partId","bottomDiameterMm","topDiameterMm","heightMm","thicknessMm") VALUES('x',500,500,100,5)`); }, "cone_props_top_lt_bottom_ck"],
      ["quantity 0", () => part("x", "PLATE", { quantity: 0 }), "takeoff_parts_quantity_ck"],
      ["negative quantity", () => part("x", "PLATE", { quantity: -3 }), "takeoff_parts_quantity_ck"],
      ["fractional quantity of a plate", () => part("x", "PLATE", { quantity: 2.5 }), "takeoff_parts_unit_ck"],
      ["a plate in metres", () => part("x", "PLATE", { unit: "M" }), "takeoff_parts_unit_ck"],
      ["paint sides 3", () => c.query(`INSERT INTO takeoff_parts(id,"itemNo",description,"partType",quantity,"paintSides","drawingId","updatedAt") VALUES('x',99,'p','PLATE',1,3,'d1',now())`), "takeoff_parts_paint_sides_ck"],
      ["item number 0", () => part("x", "PLATE", { itemNo: 0 }), "takeoff_parts_item_no_ck"],
      ["blank description", () => part("x", "PLATE", { description: "   " }), "takeoff_parts_description_ck"],
      ["flat bar with thickness > width (FB 6x60)", () => c.query(`INSERT INTO linear_sections(id,category,designation,"widthMm","thicknessMm","updatedAt") VALUES('s','FLAT_BAR','FB 6x60',6,60,now())`), "linear_sections_shape_ck"],
      ["pipe whose walls leave no hollow", () => c.query(`INSERT INTO linear_sections(id,category,designation,"pipeShape","outerWidthMm","wallThicknessMm","updatedAt") VALUES('s','PIPE','CHS 10x5','ROUND',10,5,now())`), "linear_sections_shape_ck"],
      ["rectangular pipe with width < height", () => c.query(`INSERT INTO linear_sections(id,category,designation,"pipeShape","outerWidthMm","outerHeightMm","wallThicknessMm","updatedAt") VALUES('s','PIPE','RHS 50x100x4','RECTANGULAR',50,100,4,now())`), "linear_sections_shape_ck"],
      ["profile without a weight per metre", () => c.query(`INSERT INTO linear_sections(id,category,designation,"profileFamily","updatedAt") VALUES('s','PROFILE','HEA 100','H_BEAM',now())`), "linear_sections_shape_ck"],
      ["flat bar carrying bar columns", () => c.query(`INSERT INTO linear_sections(id,category,designation,"widthMm","thicknessMm","sizeMm","updatedAt") VALUES('s','FLAT_BAR','FB 60x6b',60,6,20,now())`), "linear_sections_shape_ck"],
      ["linear part of length 0", async () => { await part("x", "BAR"); await linear("x", "BAR", "sec_bar", "BAR", 0); }, "linear_part_props_length_ck"],
    ];
    for (const [name, run, constraint] of cases) {
      it(`rejects: ${name}`, async () => {
        await c.query("SAVEPOINT s");
        try { await run(); throw new Error("accepted"); } catch (e) {
          await c.query("ROLLBACK TO SAVEPOINT s");
          expect((e as { constraint?: string }).constraint, (e as Error).message).toBe(constraint);
        }
      });
    }
    it("rejects a duplicate item number inside one drawing, accepts it in another drawing", async () => {
      await part("a", "PLATE", { itemNo: 500 });
      expect((await expectDbError(c, `INSERT INTO takeoff_parts(id,"itemNo",description,"partType",quantity,"drawingId","updatedAt") VALUES('b',500,'dup','PLATE',1,'d1',now())`)).code).toBe(UNIQUE);
      await c.query(`INSERT INTO takeoff_drawings(id,"drawingNumber",title,"updatedAt","projectId") VALUES('d2','D2','Two',now(),'p1')`);
      await part("b", "PLATE", { itemNo: 500, drawing: "d2" });
    });
  });

  // ------------------------------------------------------------------------------------------------------------------
  describe("5. 1D materials keep correct relationships", () => {
    it("a part type and its section category must agree (HOT_ROLLED needs a PROFILE, FLAT_BAR a FLAT_BAR …)", async () => {
      await part("x", "HOT_ROLLED");
      expect((await expectDbError(c, `INSERT INTO linear_part_props("partId","partType","sectionId","sectionCategory","lengthMm") VALUES('x','HOT_ROLLED','sec_fb','FLAT_BAR',6000)`)).constraint).toBe("linear_part_props_type_category_ck");
      // the category column cannot lie about the section either
      expect((await expectDbError(c, `INSERT INTO linear_part_props("partId","partType","sectionId","sectionCategory","lengthMm") VALUES('x','HOT_ROLLED','sec_fb','PROFILE',6000)`)).code).toBe(FK);
      await linear("x", "HOT_ROLLED", "sec_ipe", "PROFILE");
    });
    it("a section cannot be deleted while a part uses it; designations are unique per category", async () => {
      await linearRow("fb", "FLAT_BAR", "sec_fb", "FLAT_BAR");
      expect((await expectDbError(c, `DELETE FROM linear_sections WHERE id='sec_fb'`)).code).toBe(FK);
      expect((await expectDbError(c, `INSERT INTO linear_sections(id,category,designation,"widthMm","thicknessMm","updatedAt") VALUES('dup','FLAT_BAR','FB 60x6',60,6,now())`)).code).toBe(UNIQUE);
    });
    it("a 1D workspace accepts linear parts", async () => {
      await linearRow("pi", "PIPE", "sec_pipe", "PIPE");
      await workspace("w1", "ONE_D");
      await item("i1", "w1", "ONE_D", "pi", "PIPE", 5);
    });
  });

  // ------------------------------------------------------------------------------------------------------------------
  describe("6-8. 2D / 1D nesting reference the original parts and never own them", () => {
    it("a nesting item references an existing part; it cannot conjure a part into existence", async () => {
      await workspace("w2", "TWO_D");
      expect((await expectDbError(c, `INSERT INTO nesting_items(id,kind,"partType",quantity,"workspaceId","partId","updatedAt") VALUES('i','TWO_D','PLATE',1,'w2','missing',now())`)).code).toBe(FK);
      expect(await count("takeoff_parts")).toBe(0);
    });
    it("the same part cannot be added twice to one workspace (quantity is changed instead); a second workspace may use it", async () => {
      await plateRow("pl");
      await workspace("w2", "TWO_D"); await workspace("w3", "TWO_D");
      await item("i1", "w2", "TWO_D", "pl", "PLATE", 4);
      expect((await expectDbError(c, `INSERT INTO nesting_items(id,kind,"partType",quantity,"workspaceId","partId","updatedAt") VALUES('i2','TWO_D','PLATE',1,'w2','pl',now())`)).code).toBe(UNIQUE);
      await item("i3", "w3", "TWO_D", "pl", "PLATE", 2);
      expect(await count("takeoff_parts")).toBe(1); // still ONE master part
    });
    it("2D workspaces only take plate / cone parts, 1D workspaces only linear parts; the item records the part's real type", async () => {
      await plateRow("pl"); await linearRow("pi", "PIPE", "sec_pipe", "PIPE");
      await workspace("w2", "TWO_D"); await workspace("w1", "ONE_D");
      expect((await expectDbError(c, `INSERT INTO nesting_items(id,kind,"partType",quantity,"workspaceId","partId","updatedAt") VALUES('x','ONE_D','PLATE',1,'w1','pl',now())`)).constraint).toBe("nesting_items_kind_part_type_ck");
      expect((await expectDbError(c, `INSERT INTO nesting_items(id,kind,"partType",quantity,"workspaceId","partId","updatedAt") VALUES('x','TWO_D','PIPE',1,'w2','pi',now())`)).constraint).toBe("nesting_items_kind_part_type_ck");
      expect((await expectDbError(c, `INSERT INTO nesting_items(id,kind,"partType",quantity,"workspaceId","partId","updatedAt") VALUES('x','TWO_D','CONE',1,'w2','pl',now())`)).code).toBe(FK); // pl is a PLATE
      expect((await expectDbError(c, `INSERT INTO nesting_items(id,kind,"partType",quantity,"workspaceId","partId","updatedAt") VALUES('x','TWO_D','PLATE',1,'w1','pl',now())`)).code).toBe(FK); // w1 is a 1D workspace
      expect((await expectDbError(c, `INSERT INTO nesting_items(id,kind,"partType",quantity,"workspaceId","partId","updatedAt") VALUES('x','TWO_D','PLATE',0,'w2','pl',now())`)).constraint).toBe("nesting_items_quantity_ck");
    });
    it("removing a nesting item does not delete the master part", async () => {
      await plateRow("pl"); await workspace("w2", "TWO_D"); await item("i1", "w2", "TWO_D", "pl", "PLATE", 3);
      await c.query(`DELETE FROM nesting_items WHERE id='i1'`);
      expect(await count("takeoff_parts", `id='pl'`)).toBe(1);
      expect(await count("plate_props", `"partId"='pl'`)).toBe(1);
    });
    it("resetting / clearing / replacing a workspace never deletes master parts", async () => {
      await plateRow("p1a"); await plateRow("p1b"); await workspace("w2", "TWO_D");
      await item("i1", "w2", "TWO_D", "p1a", "PLATE", 2); await item("i2", "w2", "TWO_D", "p1b", "PLATE", 1);
      await result("r1", "w2", "TWO_D"); await sheet("sh1", "r1");
      await placement("pl1", "r1", "w2", "sh1", "i1", 1);
      // clear results
      await c.query(`DELETE FROM nesting_results WHERE "workspaceId"='w2'`);
      expect(await count("nesting_placements")).toBe(0);
      // clear items
      await c.query(`DELETE FROM nesting_items WHERE "workspaceId"='w2'`);
      // reset (delete) the whole workspace
      await c.query(`DELETE FROM nesting_workspaces WHERE id='w2'`);
      expect(await count("takeoff_parts", `id IN ('p1a','p1b')`)).toBe(2);
    });
    it("deleting a master part is explicit: blocked while a nesting item references it", async () => {
      await plateRow("pl"); await workspace("w2", "TWO_D"); await item("i1", "w2", "TWO_D", "pl", "PLATE");
      expect((await expectDbError(c, `DELETE FROM takeoff_parts WHERE id='pl'`)).code).toBe(FK);
      await result("r1", "w2", "TWO_D"); await sheet("sh1", "r1"); await placement("pl1", "r1", "w2", "sh1", "i1");
      // removing the item removes ITS placements (the result is derived output and is stale after an item change) — never the part
      await c.query(`DELETE FROM nesting_items WHERE id='i1'`);
      expect(await count("nesting_placements")).toBe(0);
      expect(await count("takeoff_parts", `id='pl'`)).toBe(1);
      await c.query(`DELETE FROM takeoff_parts WHERE id='pl'`); // now allowed
      expect(await count("takeoff_parts")).toBe(0);
    });
    it("deleting a project removes its workspaces, items AND parts in one statement (NO ACTION is checked at statement end)", async () => {
      await c.query(`INSERT INTO projects(id,number,name,"updatedAt","customerId","createdById") VALUES('p9','P-9','Nine',now(),'c1','u1')`);
      await c.query(`INSERT INTO takeoff_drawings(id,"drawingNumber",title,"updatedAt","projectId") VALUES('d9','D9','Nine',now(),'p9')`);
      await part("pl", "PLATE", { drawing: "d9" }); await plate("pl");
      await c.query(`INSERT INTO nesting_workspaces(id,kind,name,"projectId","updatedAt") VALUES('w9','TWO_D','w9','p9',now())`);
      await item("i9", "w9", "TWO_D", "pl", "PLATE");
      await result("r9", "w9", "TWO_D"); await sheet("sh9", "r9"); await placement("pp9", "r9", "w9", "sh9", "i9");
      await c.query(`DELETE FROM projects WHERE id='p9'`);
      expect([await count("takeoff_parts"), await count("nesting_items"), await count("nesting_placements"), await count("nesting_workspaces")]).toEqual([0, 0, 0, 0]);
    });
    it("2D placements stay inside their own result, sheet and workspace; instances are unique", async () => {
      await plateRow("pl"); await plateRow("pm");
      await workspace("w2", "TWO_D"); await workspace("w3", "TWO_D");
      await item("i1", "w2", "TWO_D", "pl", "PLATE", 3); await item("i2", "w3", "TWO_D", "pm", "PLATE");
      await result("r1", "w2", "TWO_D"); await result("r2", "w3", "TWO_D");
      await sheet("sh1", "r1"); await sheet("sh2", "r2");
      await placement("a", "r1", "w2", "sh1", "i1", 1);
      await placement("b", "r1", "w2", "sh1", "i1", 2); // legitimate instances generated from quantity
      expect((await expectDbError(c, `INSERT INTO nesting_placements(id,"instanceNo","xMm","yMm","workspaceId","resultId","sheetId","itemId") VALUES('dup',2,0,0,'w2','r1','sh1','i1')`)).code).toBe(UNIQUE);
      expect((await expectDbError(c, `INSERT INTO nesting_placements(id,"instanceNo","xMm","yMm","workspaceId","resultId","sheetId","itemId") VALUES('x',9,0,0,'w2','r1','sh2','i1')`)).code).toBe(FK); // sheet of another result
      expect((await expectDbError(c, `INSERT INTO nesting_placements(id,"instanceNo","xMm","yMm","workspaceId","resultId","sheetId","itemId") VALUES('x',8,0,0,'w2','r1','sh1','i2')`)).code).toBe(FK); // item of another workspace
      expect((await expectDbError(c, `INSERT INTO nesting_placements(id,"instanceNo","xMm","yMm","rotationDeg","workspaceId","resultId","sheetId","itemId") VALUES('x',3,0,0,360,'w2','r1','sh1','i1')`)).constraint).toBe("nesting_placements_ck");
      expect(await count("nesting_placements", `"itemId"='i1'`)).toBe(2);
      expect(await count("takeoff_parts", `id='pl'`)).toBe(1); // 3 requested instances never became 3 parts
    });
    it("1D cuts: bars belong to 1D results only, sequence unique along a bar", async () => {
      await linearRow("hr", "HOT_ROLLED", "sec_ipe", "PROFILE");
      await workspace("w1", "ONE_D"); await workspace("w2", "TWO_D");
      await item("i1", "w1", "ONE_D", "hr", "HOT_ROLLED", 4);
      await result("r1", "w1", "ONE_D"); await result("r2", "w2", "TWO_D");
      await bar("b1", "r1");
      expect((await expectDbError(c, `INSERT INTO nesting_bars(id,"barNumber","lengthMm","resultId","sectionId","sectionCategory") VALUES('bx',1,6000,'r2','sec_ipe','PROFILE')`)).code).toBe(FK); // 2D result
      expect((await expectDbError(c, `INSERT INTO nesting_sheets(id,"sheetNumber","thicknessMm","lengthMm","widthMm","resultId") VALUES('sx',1,10,3000,1500,'r1')`)).code).toBe(FK); // 1D result
      await cut("c1", "r1", "w1", "b1", "i1", 1, 1);
      await cut("c2", "r1", "w1", "b1", "i1", 2, 2);
      expect((await expectDbError(c, `INSERT INTO nesting_cuts(id,"instanceNo",sequence,"offsetMm","lengthMm","workspaceId","resultId","barId","itemId") VALUES('c3',3,2,0,1000,'w1','r1','b1','i1')`)).code).toBe(UNIQUE);
      expect((await expectDbError(c, `INSERT INTO nesting_cuts(id,"instanceNo",sequence,"offsetMm","lengthMm","workspaceId","resultId","barId","itemId") VALUES('c4',2,3,0,1000,'w1','r1','b1','i1')`)).code).toBe(UNIQUE); // instance 2 already cut
    });
    it("a result's kind must match its workspace's kind", async () => {
      await workspace("w1", "ONE_D");
      expect((await expectDbError(c, `INSERT INTO nesting_results(id,kind,"basedOnWorkspaceVersion","workspaceId") VALUES('r','TWO_D',1,'w1')`)).code).toBe(FK);
    });
  });

  // ------------------------------------------------------------------------------------------------------------------
  describe("sources and duplicate imports", () => {
    it("the same file cannot be registered twice in a project, nor imported twice", async () => {
      await c.query(`INSERT INTO source_files(id,kind,"fileName","storagePath","sizeBytes",sha256,"projectId") VALUES('f1','XLSX','parts.xlsx','/x',10,'abc','p1')`);
      expect((await expectDbError(c, `INSERT INTO source_files(id,kind,"fileName","storagePath","sizeBytes",sha256,"projectId") VALUES('f2','XLSX','copy of parts.xlsx','/y',10,'abc','p1')`)).code).toBe(UNIQUE);
      await c.query(`INSERT INTO part_import_batches(id,"sourceType","projectId","sourceFileId") VALUES('b1','EXCEL','p1','f1')`);
      expect((await expectDbError(c, `INSERT INTO part_import_batches(id,"sourceType","projectId","sourceFileId") VALUES('b2','EXCEL','p1','f1')`)).code).toBe(UNIQUE);
    });
    it("a row can only be imported once per batch; manual parts (no key) are never blocked", async () => {
      await c.query(`INSERT INTO part_import_batches(id,"sourceType","projectId") VALUES('b1','EXCEL','p1'),('b2','EXCEL','p1')`);
      await part("a", "PLATE", { batch: "b1", key: "2D Parts:14" });
      expect((await expectDbError(c, `INSERT INTO takeoff_parts(id,"itemNo",description,"partType",quantity,"drawingId","importBatchId","sourceKey","updatedAt") VALUES('dup',990,'x','PLATE',1,'d1','b1','2D Parts:14',now())`)).code).toBe(UNIQUE);
      await part("b", "PLATE", { batch: "b2", key: "2D Parts:14" });
      await part("m1", "PLATE"); await part("m2", "PLATE");
      expect((await expectDbError(c, `INSERT INTO takeoff_parts(id,"itemNo",description,"partType",quantity,"drawingId","sourceKey","updatedAt") VALUES('k',991,'x','PLATE',1,'d1','orphan-key',now())`)).constraint).toBe("takeoff_parts_source_key_ck");
    });
  });

  // ------------------------------------------------------------------------------------------------------------------
  describe("12. referential integrity and the concurrency foundation", () => {
    it("foreign keys are enforced everywhere a part points", async () => {
      expect((await expectDbError(c, `INSERT INTO takeoff_parts(id,"itemNo",description,"partType",quantity,"drawingId","projectId","updatedAt") VALUES('x',1,'p','PLATE',1,'nope','p1',now())`)).code).toBe(FK);
      expect((await expectDbError(c, `INSERT INTO takeoff_parts(id,"itemNo",description,"partType",quantity,"drawingId","materialGradeId","updatedAt") VALUES('x',1,'p','PLATE',1,'d1','nope',now())`)).code).toBe(FK);
      await part("a", "PLATE"); await plate("a");
      await c.query(`DELETE FROM takeoff_parts WHERE id='a'`);
      expect(await count("plate_props", `"partId"='a'`)).toBe(0); // the 1:1 property row goes with its part
    });
    it("optimistic concurrency: a stale version is detected, field-level updates leave other fields alone", async () => {
      await part("a", "PLATE", { quantity: 5, description: "Base plate" });
      const upd = (description: string, version: number) => c.query(`UPDATE takeoff_parts SET description=$1, version=version+1 WHERE id='a' AND version=$2`, [description, version]);
      expect((await upd("first edit", 1)).rowCount).toBe(1);
      expect((await upd("stale edit", 1)).rowCount).toBe(0); // writer still holding version 1 loses, silently overwriting nothing
      const row = (await c.query(`SELECT description, quantity, version FROM takeoff_parts WHERE id='a'`)).rows[0];
      expect([row.description, Number(row.quantity), row.version]).toEqual(["first edit", 5, 2]);
    });
  });

  // ------------------------------------------------------------------------------------------------------------------
  describe("grain direction and outline orientation", () => {
    const geometry = (partId: string, x: number, y: number, type = "PLATE") =>
      c.query(`INSERT INTO part_geometries("partId","partType",source,outline,"extentXMm","extentYMm","updatedAt") VALUES($1,$2::"PartType",'DXF','[{"x":0,"y":0},{"x":1,"y":0},{"x":1,"y":1}]',$3,$4,now())`, [partId, type, x, y]);
    const settle = () => c.query("SET CONSTRAINTS ALL IMMEDIATE"); // fire the deferred checks now instead of at COMMIT

    it("grain direction is unknown (NULL) unless set; only the two known values are accepted", async () => {
      await plateRow("pl");
      expect((await c.query(`SELECT "grainDirection" FROM plate_props WHERE "partId"='pl'`)).rows[0].grainDirection).toBeNull();
      for (const g of ["ALONG_LENGTH", "ALONG_WIDTH", null]) {
        await c.query(`UPDATE plate_props SET "grainDirection"=$1::"GrainDirection" WHERE "partId"='pl'`, [g]);
        expect((await c.query(`SELECT "grainDirection" FROM plate_props WHERE "partId"='pl'`)).rows[0].grainDirection).toBe(g);
      }
      expect((await expectDbError(c, `UPDATE plate_props SET "grainDirection"='NONE' WHERE "partId"='pl'`)).code).toBe("22P02");
    });

    it("grain and dimensions are independent: changing one never touches the other", async () => {
      await plateRow("pl", { L: 1000, W: 500, T: 12 });
      await c.query(`UPDATE plate_props SET "grainDirection"='ALONG_WIDTH' WHERE "partId"='pl'`);
      let r = (await c.query(`SELECT "lengthMm","widthMm","thicknessMm" FROM plate_props WHERE "partId"='pl'`)).rows[0];
      expect([Number(r.lengthMm), Number(r.widthMm), Number(r.thicknessMm)]).toEqual([1000, 500, 12]);
      await c.query(`UPDATE plate_props SET "lengthMm"=1200 WHERE "partId"='pl'`);
      r = (await c.query(`SELECT "grainDirection" FROM plate_props WHERE "partId"='pl'`)).rows[0];
      expect(r.grainDirection).toBe("ALONG_WIDTH");
    });

    it("the plate's size constraint still holds whatever the grain is", async () => {
      await part("x", "PLATE");
      expect((await expectDbError(c, `INSERT INTO plate_props("partId","partType","lengthMm","widthMm","thicknessMm","grainDirection") VALUES('x','PLATE',300,500,10,'ALONG_LENGTH')`)).constraint).toBe("plate_props_length_ge_width_ck");
    });

    it("the outline keeps its SOURCE orientation: the same 500 x 300 plate may be drawn landscape or portrait", async () => {
      await plateRow("land"); await geometry("land", 500, 300);
      await plateRow("port"); await geometry("port", 300, 500);
      await settle();
      const g = (await c.query(`SELECT "partId","extentXMm","extentYMm" FROM part_geometries WHERE "partId" IN ('land','port') ORDER BY "partId"`)).rows;
      expect(g.map((r) => [r.partId, Number(r.extentXMm), Number(r.extentYMm)])).toEqual([["land", 500, 300], ["port", 300, 500]]);
    });

    it("an outline that does not describe the plate's size is rejected (checked when the transaction settles)", async () => {
      await plateRow("pl"); await geometry("pl", 800, 300);
      const e = await expectDbError(c, "SET CONSTRAINTS ALL IMMEDIATE");
      expect(e.code).toBe("23514");
      expect(e.constraint).toBe("plate_geometry_extents_ck");
      expect(e.message).toMatch(/does not match its outline extents/);
    });

    it("the same check is enforced at a real COMMIT, not only when forced", async () => {
      await plateRow("pl"); await geometry("pl", 800, 300);
      const err = await c.query("COMMIT").then(() => null, (e: Error) => e);
      expect(err?.message).toMatch(/does not match its outline extents/);
      expect((await c.query(`SELECT count(*) FROM takeoff_parts WHERE id='pl'`)).rows[0].count).toBe("0");
    });

    it("editing a plate's size without updating its outline is refused (no silent stale geometry)", async () => {
      await plateRow("pl"); await geometry("pl", 500, 300);
      await c.query(`UPDATE plate_props SET "lengthMm"=900 WHERE "partId"='pl'`);
      const e = await expectDbError(c, "SET CONSTRAINTS ALL IMMEDIATE");
      expect(e.constraint).toBe("plate_geometry_extents_ck");
      expect(e.message).toMatch(/canonical size 900\.000 x 300\.000 does not match its outline extents 500\.000 \(X\) x 300\.000 \(Y\)/);
    });

    it("a size edit together with the new outline in one transaction is accepted", async () => {
      await plateRow("pl"); await geometry("pl", 500, 300);
      await c.query(`UPDATE part_geometries SET "extentXMm"=300, "extentYMm"=900 WHERE "partId"='pl'`);
      await c.query(`UPDATE plate_props SET "lengthMm"=900 WHERE "partId"='pl'`);
      await settle();
    });

    it("geometry may precede the plate's property row, and a cone's flat pattern is not tied to a plate size", async () => {
      await part("pl", "PLATE"); await geometry("pl", 500, 300); await plate("pl"); await settle();
      await part("co", "CONE");
      await c.query(`INSERT INTO cone_props("partId","bottomDiameterMm","topDiameterMm","heightMm","thicknessMm") VALUES('co',1000,500,800,8)`);
      await geometry("co", 3141.5, 1200, "CONE"); await settle();
    });

    it("result sheets carry their own optional grain direction (unknown by default)", async () => {
      await workspace("w2", "TWO_D"); await result("r1", "w2", "TWO_D");
      await c.query(`INSERT INTO nesting_sheets(id,"sheetNumber","thicknessMm","lengthMm","widthMm","grainDirection","resultId") VALUES('sh1',1,10,3000,1500,'ALONG_LENGTH','r1')`);
      await sheet("sh2", "r1", 2);
      const rows = (await c.query(`SELECT id,"grainDirection" FROM nesting_sheets ORDER BY id`)).rows;
      expect(rows).toEqual([{ id: "sh1", grainDirection: "ALONG_LENGTH" }, { id: "sh2", grainDirection: null }]);
    });
  });

  // ------------------------------------------------------------------------------------------------------------------
  describe("schema parity: the database built from the baseline matches prisma/schema.prisma — in BOTH directions", () => {
    it("every table, column, type, precision, nullability, default, enum, primary / unique / plain index and foreign key (with delete and update rule) agrees, and nothing extra exists", async () => {
      const require = createRequire(__filename);
      const wasm = require("@prisma/prisma-schema-wasm");
      const schemaText = readFileSync(join(repoRoot, "prisma", "schema.prisma"), "utf8");
      const dm = JSON.parse(wasm.get_dmmf(JSON.stringify({ prismaSchema: schemaText, noColor: true }))).datamodel;

      // @db.Decimal(p, s) per "Model.field" (the DMMF does not expose native types)
      const decimals = new Map<string, string>();
      let current = "";
      for (const line of schemaText.split("\n")) {
        const mm = /^model (\w+) \{/.exec(line);
        if (mm) current = mm[1]!;
        const fm = /^\s+(\w+)\s+Decimal\??.*@db\.Decimal\((\d+),\s*(\d+)\)/.exec(line);
        if (fm && current) decimals.set(`${current}.${fm[1]}`, `${fm[2]},${fm[3]}`);
      }
      const typeMap: Record<string, string> = { String: "text", Int: "integer", Boolean: "boolean", DateTime: "timestamp without time zone", Json: "jsonb", Decimal: "numeric", Float: "double precision" };
      const action: Record<string, string> = { Cascade: "c", NoAction: "a", SetNull: "n", Restrict: "r", SetDefault: "d" };
      const problems: string[] = [];

      const dbTables = (await c.query(`SELECT table_name FROM information_schema.tables WHERE table_schema = current_schema() AND table_type = 'BASE TABLE'`)).rows.map((r) => r.table_name as string);
      const modelTables = new Set<string>(dm.models.map((m: { name: string; dbName: string | null }) => m.dbName ?? m.name));
      for (const t of dbTables) if (!modelTables.has(t)) problems.push(`table ${t} exists in the database but not in the schema`);

      // enums, both directions
      const dbEnums = new Map<string, string[]>((await c.query(`SELECT t.typname, array_agg(e.enumlabel::text ORDER BY e.enumsortorder) AS labels FROM pg_type t JOIN pg_enum e ON e.enumtypid = t.oid WHERE t.typnamespace = current_schema()::regnamespace GROUP BY t.typname`)).rows.map((r) => [r.typname as string, r.labels as string[]]));
      for (const e of dm.enums as { name: string; values: { name: string }[] }[]) {
        const labels = dbEnums.get(e.name);
        if (!labels) problems.push(`enum ${e.name} missing`);
        else if (JSON.stringify(labels) !== JSON.stringify(e.values.map((v) => v.name))) problems.push(`enum ${e.name} values ${labels.join("|")} vs ${e.values.map((v) => v.name).join("|")}`);
      }
      for (const name of dbEnums.keys()) if (!dm.enums.some((e: { name: string }) => e.name === name)) problems.push(`enum ${name} exists in the database but not in the schema`);

      for (const m of dm.models as { name: string; dbName: string | null; fields: { name: string; kind: string; type: string; isRequired: boolean; isList: boolean; hasDefaultValue: boolean; default?: unknown; isUpdatedAt?: boolean; relationFromFields?: string[]; relationToFields?: string[]; relationOnDelete?: string }[] }[]) {
        const table = m.dbName ?? m.name;
        if (!dbTables.includes(table)) { problems.push(`table ${table} missing`); continue; }
        const cols = (await c.query(`SELECT column_name, is_nullable, data_type, udt_name, numeric_precision, numeric_scale, column_default FROM information_schema.columns WHERE table_schema = current_schema() AND table_name = $1`, [table])).rows;
        const scalars = m.fields.filter((f) => f.kind === "scalar" || f.kind === "enum");
        for (const f of scalars) {
          const col = cols.find((x) => x.column_name === f.name);
          if (!col) { problems.push(`${table}.${f.name} missing`); continue; }
          if ((col.is_nullable === "NO") !== f.isRequired) problems.push(`${table}.${f.name} nullability`);
          if (f.isList) { if (col.data_type !== "ARRAY") problems.push(`${table}.${f.name} should be an array`); }
          else if (f.kind === "enum" ? col.udt_name !== f.type : col.data_type !== typeMap[f.type]) problems.push(`${table}.${f.name} type ${col.data_type}/${col.udt_name} vs ${f.type}`);
          const dec = decimals.get(`${m.name}.${f.name}`);
          if (dec && `${col.numeric_precision},${col.numeric_scale}` !== dec) problems.push(`${table}.${f.name} precision ${col.numeric_precision},${col.numeric_scale} vs ${dec}`);
          const d = f.default as { name?: string } | string | number | boolean | unknown[] | undefined;
          const generatedByClient = typeof d === "object" && d !== null && !Array.isArray(d) && (d.name === "cuid" || d.name === "uuid");
          const expectsDefault = f.hasDefaultValue && !generatedByClient;
          if (expectsDefault !== (col.column_default !== null)) problems.push(`${table}.${f.name} default: database ${col.column_default ?? "none"} vs schema ${expectsDefault ? JSON.stringify(f.default) : "none"}`);
        }
        for (const col of cols) if (!scalars.some((f) => f.name === col.column_name)) problems.push(`${table}.${col.column_name} exists in the database but not in the schema`);

        // foreign keys, both directions
        const fks = (await c.query(
          `SELECT confdeltype, confupdtype, (SELECT array_agg(a.attname::text ORDER BY k.ord) FROM unnest(conkey) WITH ORDINALITY k(attnum, ord) JOIN pg_attribute a ON a.attrelid = conrelid AND a.attnum = k.attnum) AS cols,
                  (SELECT array_agg(a.attname::text ORDER BY k.ord) FROM unnest(confkey) WITH ORDINALITY k(attnum, ord) JOIN pg_attribute a ON a.attrelid = confrelid AND a.attnum = k.attnum) AS refcols, confrelid::regclass::text AS reftable
             FROM pg_constraint WHERE contype = 'f' AND conrelid = (quote_ident(current_schema()) || '.' || quote_ident($1))::regclass`, [table])).rows;
        const rels = m.fields.filter((x) => x.kind === "object" && x.relationFromFields?.length);
        for (const f of rels) {
          const fk = fks.find((x) => JSON.stringify(x.cols) === JSON.stringify(f.relationFromFields));
          if (!fk) { problems.push(`${table} FK (${f.relationFromFields!.join(",")}) missing`); continue; }
          const wantDelete = action[f.relationOnDelete ?? (f.isRequired ? "Restrict" : "SetNull")];
          if (fk.confdeltype !== wantDelete) problems.push(`${table} FK (${f.relationFromFields!.join(",")}) ON DELETE ${fk.confdeltype} vs ${wantDelete}`);
          if (fk.confupdtype !== "c") problems.push(`${table} FK (${f.relationFromFields!.join(",")}) ON UPDATE ${fk.confupdtype} vs c`);
          if (JSON.stringify(fk.refcols) !== JSON.stringify(f.relationToFields)) problems.push(`${table} FK (${f.relationFromFields!.join(",")}) references ${fk.refcols} vs ${f.relationToFields}`);
        }
        if (fks.length !== rels.length) problems.push(`${table}: ${fks.length} foreign keys in the database vs ${rels.length} relations in the schema`);

        // indexes (primary, unique and plain), both directions
        const ix = (await c.query(`SELECT i.indisunique, i.indisprimary, array_agg(a.attname::text ORDER BY k.ord) AS cols FROM pg_index i CROSS JOIN LATERAL unnest(i.indkey) WITH ORDINALITY k(attnum, ord) JOIN pg_attribute a ON a.attrelid = i.indrelid AND a.attnum = k.attnum WHERE i.indpred IS NULL AND i.indrelid = (quote_ident(current_schema()) || '.' || quote_ident($1))::regclass GROUP BY i.indexrelid, i.indisunique, i.indisprimary`, [table])).rows;
        const key = (kind: string, cols: string[]) => `${kind}(${cols.join(",")})`;
        const have = ix.map((r) => key(r.indisprimary ? "primary" : r.indisunique ? "unique" : "index", r.cols)).sort();
        const want = (dm.indexes as { model: string; type: string; fields: { name: string }[] }[])
          .filter((i) => i.model === m.name).map((i) => key(i.type === "id" ? "primary" : i.type === "unique" ? "unique" : "index", i.fields.map((f) => f.name))).sort();
        if (JSON.stringify(have) !== JSON.stringify(want)) problems.push(`${table} indexes: database [${have.join(" ")}] vs schema [${want.join(" ")}]`);
      }
      expect(problems).toEqual([]);
    });
  });
});
