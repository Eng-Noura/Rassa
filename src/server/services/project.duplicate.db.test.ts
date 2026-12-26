/**
 * duplicateProject against a REAL PostgreSQL through the real Prisma client. Skipped unless TEST_DATABASE_URL is set
 * (see src/server/db-model/test-db.ts).
 */
import { PrismaClient } from "@prisma/client";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { hasTestDatabase, openTestSchema, TEST_DATABASE_URL, type TestSchema } from "@/server/db-model/test-db";

const db = vi.hoisted(() => ({ client: null as unknown }));
vi.mock("@/server/db/client", () => ({
  get prisma() {
    return db.client;
  },
}));

import { duplicateProject } from "./project.service";

const include = {
  sourceFiles: true,
  takeoffDrawings: { include: { parts: { orderBy: { itemNo: "asc" as const }, include: { plate: true, linear: true, geometry: true } } } },
  takeoffParts: { where: { drawingId: null }, include: { segmentation: { include: { segments: true } } } },
  nestingWorkspaces: {
    orderBy: { kind: "asc" as const },
    include: { items: true, results: { include: { sheets: true, bars: true, placements: true, cuts: true } } },
  },
};

describe.skipIf(!hasTestDatabase)("duplicateProject (database)", () => {
  let schema: TestSchema;
  let prisma: PrismaClient;
  let userId: string;
  let projectId: string;

  const load = (id: string) => prisma.project.findUniqueOrThrow({ where: { id }, include });

  beforeAll(async () => {
    schema = await openTestSchema({ applyAll: true });
    const url = new URL(TEST_DATABASE_URL!);
    url.searchParams.set("schema", schema.schema);
    prisma = new PrismaClient({ datasourceUrl: url.toString() });
    db.client = prisma;

    userId = (await prisma.user.create({ data: { name: "u", email: "u@test.local", password: "x" } })).id;
    const customerId = (await prisma.customer.create({ data: { code: "C1", name: "c" } })).id;
    projectId = (await prisma.project.create({ data: { number: "P-1", name: "Source", customerId, createdById: userId } })).id;
    const drawingId = (await prisma.takeoffDrawing.create({ data: { projectId, drawingNumber: "D1", title: "t" } })).id;
    const file = await prisma.sourceFile.create({
      data: { projectId, kind: "DXF", fileName: "a.dxf", storagePath: "blob/a.dxf", sizeBytes: 1, sha256: "a".repeat(64) },
    });
    const plate = await prisma.takeoffPart.create({
      data: {
        projectId, drawingId, itemNo: 1, description: "Plate", partType: "PLATE", quantity: 2,
        plate: { create: { lengthMm: 200, widthMm: 100, thicknessMm: 6 } },
      },
    });
    await prisma.partGeometry.create({
      data: {
        partId: plate.id, partType: "PLATE", source: "DXF", sourceFileId: file.id, extentXMm: 200, extentYMm: 100,
        outline: [{ x: 0, y: 0 }, { x: 200, y: 0 }, { x: 200, y: 100 }, { x: 0, y: 100 }],
      },
    });
    const section = await prisma.linearSection.create({ data: { category: "BAR", designation: "Ø20", barShape: "ROUND", sizeMm: 20 } });
    const bar = await prisma.takeoffPart.create({
      data: {
        projectId, drawingId, itemNo: 2, description: "Rod", partType: "BAR", quantity: 1,
        linear: { create: { sectionId: section.id, sectionCategory: "BAR", lengthMm: 500 } },
      },
    });

    await prisma.takeoffPart.create({
      data: {
        projectId, itemNo: 1, description: "No drawing", partType: "PLATE", quantity: 1,
        plate: { create: { lengthMm: 4000, widthMm: 100, thicknessMm: 6 } },
        segmentation: { create: { method: "MANUAL", layout: {}, sourceSignature: "s", segments: { create: [{ segmentNo: 1, lengthMm: 4000, widthMm: 100, finalAreaM2: 0.4, cutAreaM2: 0.4, geometry: {} }] } } },
      },
    });

    const two = await prisma.nestingWorkspace.create({ data: { projectId, kind: "TWO_D", name: "2D", version: 3 } });
    const item2 = await prisma.nestingItem.create({ data: { workspaceId: two.id, kind: "TWO_D", partId: plate.id, partType: "PLATE", quantity: 2 } });
    const run2 = await prisma.nestingResult.create({ data: { workspaceId: two.id, kind: "TWO_D", status: "COMPLETED", basedOnWorkspaceVersion: 3 } });
    const sheet = await prisma.nestingSheet.create({ data: { resultId: run2.id, sheetNumber: 1, thicknessMm: 6, lengthMm: 2000, widthMm: 1000 } });
    await prisma.nestingPlacement.create({
      data: { workspaceId: two.id, resultId: run2.id, sheetId: sheet.id, itemId: item2.id, instanceNo: 1, xMm: 0, yMm: 0 },
    });

    const one = await prisma.nestingWorkspace.create({ data: { projectId, kind: "ONE_D", name: "1D" } });
    const item1 = await prisma.nestingItem.create({ data: { workspaceId: one.id, kind: "ONE_D", partId: bar.id, partType: "BAR", quantity: 1 } });
    const run1 = await prisma.nestingResult.create({ data: { workspaceId: one.id, kind: "ONE_D", status: "COMPLETED", basedOnWorkspaceVersion: 1 } });
    const stock = await prisma.nestingBar.create({ data: { resultId: run1.id, barNumber: 1, lengthMm: 6000, sectionId: section.id, sectionCategory: "BAR" } });
    await prisma.nestingCut.create({
      data: { workspaceId: one.id, resultId: run1.id, barId: stock.id, itemId: item1.id, instanceNo: 1, sequence: 1, offsetMm: 0, lengthMm: 500 },
    });
  }, 60_000);

  afterAll(async () => {
    await prisma?.$disconnect();
    await schema?.drop();
  });

  it("copies everything, shares no row with the source, and survives deleting the source", async () => {
    const before = await load(projectId);
    const created = await duplicateProject(projectId, "Copy", userId);
    const copy = await load(created!.id);

    expect(await load(projectId)).toEqual(before);
    expect(created!.number).toBe("P-1-COPY");

    const [plate, rod] = copy.takeoffDrawings[0].parts;
    expect(before.takeoffDrawings[0].parts.map((p) => p.id)).not.toContain(plate.id);
    expect(plate.geometry!.sourceFileId).toBe(copy.sourceFiles[0].id);
    expect(copy.sourceFiles[0].id).not.toBe(before.sourceFiles[0].id);
    expect(copy.sourceFiles[0].storagePath).toBe("blob/a.dxf");
    expect(rod.linear!.lengthMm.toNumber()).toBe(500);

    const [two, one] = [copy.nestingWorkspaces.find((w) => w.kind === "TWO_D")!, copy.nestingWorkspaces.find((w) => w.kind === "ONE_D")!];
    expect(two.items[0].partId).toBe(plate.id);
    expect(one.items[0].partId).toBe(rod.id);
    expect(two.results[0].placements[0].itemId).toBe(two.items[0].id);
    expect(one.results[0].cuts[0].itemId).toBe(one.items[0].id);

    expect(copy.takeoffParts[0].segmentation!.segments).toHaveLength(1);
    expect(copy.takeoffParts[0].segmentation!.id).not.toBe(before.takeoffParts[0].segmentation!.id);

    await prisma.project.delete({ where: { id: projectId } });
    expect(await load(created!.id)).toEqual(copy);
  }, 60_000);

  it("returns null for a missing project", async () => {
    expect(await duplicateProject("nope", "Copy", userId)).toBeNull();
  });
});
