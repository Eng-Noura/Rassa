import { beforeEach, describe, expect, it, vi } from "vitest";

// In-memory stand-ins for the database and the services around the import (no DB in unit tests).
interface Part { id: string; drawingId: string; itemNo: number; description: string; material: string; qty: number; partType: string; geometry: unknown; thicknessMm: number | null }
interface Drawing { id: string; projectId: string; drawingNumber: string }
type Nest = { pieces: Record<string, unknown>[]; importedIds?: string[]; result?: unknown } | null;
const db = vi.hoisted(() => ({ drawings: [] as Drawing[], parts: [] as Part[], nest: null as Nest, seq: 0, linkFails: false }));

vi.mock("@/server/db/client", () => ({
  prisma: {
    takeoffDrawing: { findUnique: async ({ where }: { where: { id: string } }) => db.drawings.find((d) => d.id === where.id) ?? null },
    takeoffPart: {
      findFirst: async ({ where }: { where: { id: string; drawing: { projectId: string } } }) =>
        db.parts.find((p) => p.id === where.id && db.drawings.find((d) => d.id === p.drawingId)?.projectId === where.drawing.projectId) ?? null,
      aggregate: async ({ where }: { where: { drawingId: string } }) => ({ _max: { itemNo: Math.max(0, ...db.parts.filter((p) => p.drawingId === where.drawingId).map((p) => p.itemNo)) || null } }),
    },
  },
}));
vi.mock("./nesting-workspace.service", () => ({
  getWorkspace: async () => (db.nest ? { dataJson: db.nest } : null),
  mutateWorkspace: async (_p: string, _k: string, _u: string, transform: (d: unknown) => unknown) => {
    if (db.linkFails) throw new Error("busy");
    const next = db.nest ? transform(db.nest) : null;
    if (next === null) return false;
    db.nest = next as Nest;
    return true;
  },
}));
vi.mock("./part-store", () => ({ findLegacyParts: async (where: { id: string }) => db.parts.filter((p) => p.id === where.id) }));
vi.mock("./activity-log.service", () => ({ logActivity: async () => undefined }));
vi.mock("./nest-link.service", () => ({ pushSpecsToNestSafe: async () => undefined }));
vi.mock("./takeoff.service", () => ({
  createPart: async (d: Omit<Part, "id">) => {
    const row: Part = { ...d, id: `p${++db.seq}`, thicknessMm: d.thicknessMm ?? null };
    db.parts.push(row);
    return row;
  },
}));

import { dropStaleRows } from "@/server/calc/nest-link";
import { partRev } from "@/features/nesting/part-rev";
import { importNestPieces } from "./nest-1d-import.service";

const piece = (id: number, over: Record<string, unknown> = {}) => ({ id, sn: id, name: `P${id}`, profile: "IPE200", material: "S235", length: 3000, qty: 2, ...over });
const item = (over: Record<string, unknown> = {}) => ({ name: "Col", profile: "HEB200", material: "S355", lengthMm: 2000, qty: 3, partType: "HOT_ROLLED" as const, ...over });

beforeEach(() => {
  db.drawings = [{ id: "dwg", projectId: "proj", drawingNumber: "A-1" }, { id: "other", projectId: "proj2", drawingNumber: "B-1" }];
  db.parts = [];
  db.nest = { pieces: [piece(4), piece(9)], result: { kept: true } };
  db.seq = 0;
  db.linkFails = false;
});

describe("importNestPieces (the picked pieces)", () => {
  it("an unknown profile is added only once the person typed its weight", async () => {
    const r = await importNestPieces("dwg", [item({ profile: "XYZ999" }), item({ profile: "XYZ999", weightPerMeter: 61.3, nestPartId: 9 })], "u");
    expect(r[0]).toEqual({ index: 0, ok: false, error: "weight per metre of profile XYZ999 is not known" });
    expect(r[1]).toEqual({ index: 1, ok: true });
    expect(db.parts).toHaveLength(1);
    expect(db.parts[0]).toMatchObject({ geometry: { profile: "XYZ999", length: 2, weightPerMeter: 61.3 } });
  });

  it("a profile in the section table gets its table weight", async () => {
    await importNestPieces("dwg", [item()], "u");
    expect(db.parts[0]).toMatchObject({ geometry: { profile: "HEB200", weightPerMeter: 61.3 } });
  });

  it("links the saved piece to its part, keeps the cutting result, and the row is not treated as stale", async () => {
    await importNestPieces("dwg", [item({ nestPartId: 4 })], "u");
    const rev = partRev(db.parts[0] as never);
    expect(db.nest!.pieces[0]).toMatchObject({ id: 4, partId: "p1", partRev: rev });
    expect(db.nest!.pieces[1]).not.toHaveProperty("partId");
    expect(db.nest!.importedIds).toEqual(["p1"]); // the tool's automatic "Part List -> nest" skips it
    expect(db.nest!.result).toEqual({ kept: true });
    expect(dropStaleRows(db.nest, "1D", new Map([["p1", rev]]))).toBeNull();
  });

  it("a piece that is already linked is skipped, not doubled", async () => {
    await importNestPieces("dwg", [item({ nestPartId: 4 })], "u");
    const again = await importNestPieces("dwg", [item({ nestPartId: 4 })], "u");
    expect(again[0]).toEqual({ index: 0, ok: true, skipped: true });
    expect(db.parts).toHaveLength(1);
  });

  it("a link to a part of another project, or to a deleted part, does not count", async () => {
    db.parts = [{ id: "o", drawingId: "other", itemNo: 1, description: "o", material: "S235", qty: 1, partType: "HOT_ROLLED", geometry: {}, thicknessMm: null }];
    db.nest = { pieces: [piece(4, { partId: "o" }), piece(9, { partId: "gone" })] };
    await importNestPieces("dwg", [item({ nestPartId: 4 }), item({ nestPartId: 9 })], "u");
    expect(db.nest!.pieces.map((p) => p.partId)).toEqual(["p1", "p2"]);
  });

  it("a piece that is not in the saved nest creates nothing", async () => {
    const r = await importNestPieces("dwg", [item({ nestPartId: 77 })], "u");
    expect(r[0]).toMatchObject({ ok: false, error: "This piece is not in the saved 1D nest" });
    expect(db.parts).toHaveLength(0);
  });

  it("a failed link keeps the saved part and says so", async () => {
    db.linkFails = true;
    const r = await importNestPieces("dwg", [item({ nestPartId: 4 })], "u");
    expect(r[0]).toMatchObject({ ok: true, warning: expect.stringContaining("could not be linked") });
    expect(db.parts).toHaveLength(1);
  });

  it("a history source (no nestPartId) creates a part and leaves the nest alone", async () => {
    const before = db.nest;
    await importNestPieces("dwg", [item()], "u");
    expect(db.parts).toHaveLength(1);
    expect(db.nest).toBe(before);
  });

  it("item numbers continue inside the drawing", async () => {
    await importNestPieces("dwg", [item({ nestPartId: 4 }), item({ nestPartId: 9 })], "u");
    expect(db.parts.map((p) => p.itemNo)).toEqual([1, 2]);
  });

  it("an unknown drawing is an error", async () => {
    await expect(importNestPieces("nope", [item()], "u")).rejects.toThrow("Drawing not found");
  });
});
