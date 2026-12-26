import { PrismaClient } from "@prisma/client";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { hasTestDatabase, openTestSchema, baselineSql, laterMigrationsSql, TEST_DATABASE_URL, type TestSchema } from "@/server/db-model/test-db";

const db = vi.hoisted(() => ({ client: null as unknown }));
vi.mock("@/server/db/client", () => ({ get prisma() { return db.client; } }));
import { createPart, updatePart, deletePart, listDrawingsForProject, deleteDrawing } from "./takeoff.service";
import { restoreFromTrash, trashPart } from "./part-trash.service";
import { applyUndoRedo, trackPartChange } from "./part-undo.service";

describe.skipIf(!hasTestDatabase)("stage 2 round trip", () => {
  let s: TestSchema, p: PrismaClient, userId: string, projectId: string, oldPart: string, drawingId: string;
  beforeAll(async () => {
    s = await openTestSchema(); // the OLD database, with data in it
    const q = s.client.query.bind(s.client);
    await q(`INSERT INTO users(id,name,email,password,"updatedAt") VALUES('u1','T','t@x','x',now())`);
    await q(`INSERT INTO customers(id,code,name,"updatedAt") VALUES('c1','C1','C',now())`);
    await q(`INSERT INTO projects(id,number,name,"updatedAt","customerId","createdById") VALUES('p1','P1','P',now(),'c1','u1'),('p2','P2','Q',now(),'c1','u1')`);
    await q(`INSERT INTO takeoff_drawings(id,"drawingNumber",title,"updatedAt","projectId") VALUES('d1','D1','t',now(),'p1')`);
    await q(`INSERT INTO takeoff_parts(id,"itemNo",description,"partType",quantity,"drawingId","updatedAt") VALUES('old',1,'Old','ACCESSORY',1,'d1',now())`);
    for (const sql of laterMigrationsSql()) await q(sql);
    const u = new URL(TEST_DATABASE_URL!); u.searchParams.set("schema", s.schema);
    p = new PrismaClient({ datasourceUrl: u.toString() });
    db.client = p; userId = "u1"; projectId = "p1"; oldPart = "old"; drawingId = "d1";
  }, 60000);
  afterAll(async () => { await p.$disconnect(); await s.drop(); });

  it("fills projectId of existing rows, and for an old application that does not send it", async () => {
    expect((await p.takeoffPart.findUniqueOrThrow({ where: { id: oldPart } })).projectId).toBe("p1");
    await s.client.query(`INSERT INTO takeoff_parts(id,"itemNo",description,"partType",quantity,"drawingId","updatedAt") VALUES('old2',9,'Old app','ACCESSORY',1,'d1',now())`);
    expect((await p.takeoffPart.findUniqueOrThrow({ where: { id: "old2" } })).projectId).toBe("p1");
  });
  it("refuses a drawing of another project and a repeated number without a drawing", async () => {
    const base = { description: "x", partType: "ACCESSORY" as const, quantity: 1 };
    await expect(p.takeoffPart.create({ data: { ...base, itemNo: 50, projectId: "p2", drawingId } })).rejects.toThrow();
    await p.takeoffPart.create({ data: { ...base, itemNo: 1, projectId: "p2" } });
    await expect(p.takeoffPart.create({ data: { ...base, itemNo: 1, projectId: "p2" } })).rejects.toThrow();
  });
  const split = (partId: string) => p.partSegmentation.create({ data: { partId, method: "MANUAL", layout: { a: 1 }, sourceSignature: "s", segments: { create: [{ segmentNo: 1, lengthMm: 1, widthMm: 1, finalAreaM2: 1, cutAreaM2: 1, geometry: {} }] } } });
  const full = (id: string) => p.takeoffPart.findUnique({ where: { id }, include: { plate: true, segmentation: { include: { segments: true } } } });

  for (const withDrawing of [true, false]) it(`delete, undo, redo, trash restore keep the split (drawing: ${withDrawing})`, async () => {
    const part = await p.takeoffPart.create({ data: { projectId, drawingId: withDrawing ? drawingId : null, itemNo: withDrawing ? 20 : 21, description: "Pl", partType: "PLATE", quantity: 1, plate: { create: { lengthMm: 10, widthMm: 5, thicknessMm: 1 } } } });
    await split(part.id);
    const before = await full(part.id);
    const del = await deletePart(part.id, userId);
    expect(await p.partSegmentation.count({ where: { partId: part.id } })).toBe(0);
    await applyUndoRedo(userId, projectId, "undo", del.undoId!);
    expect(await full(part.id)).toEqual({ ...before, updatedAt: expect.any(Date) });
    await applyUndoRedo(userId, projectId, "redo", del.undoId!);
    expect(await full(part.id)).toBeNull();
    await applyUndoRedo(userId, projectId, "undo", del.undoId!);
    const trash = await trashPart(part.id, userId);
    await p.takeoffPart.delete({ where: { id: part.id } });
    // a copy from before this change has no projectId
    const row = await p.takeoffPartTrash.findUniqueOrThrow({ where: { id: trash! } });
    const { projectId: _x, ...old } = row.snapshot as Record<string, unknown>;
    await p.takeoffPartTrash.update({ where: { id: trash! }, data: { snapshot: old as never } });
    await restoreFromTrash(trash!, userId);
    expect((await full(part.id))!.segmentation!.segments).toHaveLength(1);
  });
  it("an edit can be undone and leaves the split alone", async () => {
    const made = await createPart({ drawingId, itemNo: 30, description: "Rect", partType: "PLATE", material: "S235", side: "EXTERNAL", paintSides: 2, qty: 1, thicknessMm: 2, geometry: { width: 1, length: 2 } } as never, userId);
    await split(made.id);
    const edit = await trackPartChange({ userId, projectId, label: "Edit", beforeIds: [made.id] }, async () => updatePart(made.id, { drawingId, itemNo: 30, description: "Renamed", partType: "PLATE", material: "S235", side: "EXTERNAL", paintSides: 2, qty: 3, thicknessMm: 2, geometry: { width: 1, length: 2 } } as never, userId));
    await applyUndoRedo(userId, projectId, "undo", edit.undoId!);
    const after = await full(made.id);
    expect(after!.description).toBe("Rect");
    expect(after!.segmentation!.segments).toHaveLength(1);
    expect((await listDrawingsForProject(projectId)).length).toBeGreaterThan(0);
  });
  it("deleting a drawing still deletes its parts only", async () => {
    await deleteDrawing(drawingId, userId);
    expect(await p.takeoffPart.count({ where: { drawingId } })).toBe(0);
    expect(await p.takeoffPart.count({ where: { projectId: "p2" } })).toBe(1);
  });
});
