import { beforeEach, describe, expect, it, vi } from "vitest";

// Part List -> nest sync (one way) against an in-memory database. The prisma mock has no way to write a Part except the
// spies below, so any write back into the Part List is caught.
const db = vi.hoisted(() => ({
  parts: [] as Record<string, unknown>[],
  ws: {} as Record<string, { settings: unknown; version: number; updatedAt: Date } | undefined>,
  partWrites: [] as string[],
}));

vi.mock("@/server/db/client", () => {
  const write = (name: string) => async () => { db.partWrites.push(name); return {}; };
  return {
    prisma: {
      takeoffPart: { create: write("create"), update: write("update"), updateMany: write("updateMany"), delete: write("delete"), deleteMany: write("deleteMany") },
      takeoffDrawing: { findMany: async () => [{ id: "d", drawingNumber: "A-1" }] },
      nestingWorkspace: {
        findUnique: async ({ where }: { where: { projectId_kind_name: { kind: string } } }) => db.ws[where.projectId_kind_name.kind] ?? null,
        updateMany: async ({ where, data }: { where: { kind: string; version: number }; data: { settings: unknown } }) => {
          const w = db.ws[where.kind];
          if (!w || w.version !== where.version) return { count: 0 };
          w.settings = data.settings;
          w.version += 1;
          return { count: 1 };
        },
      },
    },
  };
});
vi.mock("./part-store", () => ({ findLegacyParts: async () => db.parts.map((p) => ({ ...p })) }));
vi.mock("./activity-log.service", () => ({ logActivity: async () => undefined }));

import { applyNestSync, getNestSyncStatus } from "./nest-sync.service";

const part = (over: Record<string, unknown> = {}) => ({
  id: "a", drawingId: "d", itemNo: 1, description: "Beam", qty: 4, thicknessMm: null, material: "S235", groupId: null,
  partType: "HOT_ROLLED", geometry: { profile: "IPE200", length: 3, weightPerMeter: 22.4 }, ...over,
});
const piece = (id: number, qty: number, over: Record<string, unknown> = {}) => ({ id, sn: id, partId: "a", name: "Beam", profile: "IPE200", material: "S235", length: 3000, qty, ...over });
const nest1d = () => db.ws.ONE_D!.settings as { pieces: { id: number; qty: number; segment?: unknown }[]; result: unknown };
const workspace = (settings: unknown, version = 3) => ({ settings, version, updatedAt: new Date(0) });

beforeEach(() => {
  db.partWrites = [];
  db.parts = [part()];
  db.ws = { ONE_D: workspace({ v: 1, pieces: [piece(1, 4)], result: { bars: 1 }, resS: {} }) };
});

describe("Part List -> 1D nest sync", () => {
  it("a quantity changed in the nest never reaches the Part List; sync restores the Part List's value", async () => {
    nest1d().pieces[0].qty = 6;
    expect((await getNestSyncStatus("proj")).summary.outdated).toBe(1);
    const r = await applyNestSync("proj", "u");
    expect(r.pushed).toBe(1);
    expect(nest1d().pieces[0].qty).toBe(4);
    expect(db.parts[0].qty).toBe(4);
    expect(db.partWrites).toEqual([]);
  });

  it("Part List quantity changed -> written into the 1D nest (version-checked), the stale cutting result is dropped", async () => {
    db.parts[0].qty = 9;
    const r = await applyNestSync("proj", "u");
    expect(r.pushed).toBe(1);
    expect(nest1d().pieces[0].qty).toBe(9);
    expect(nest1d().result).toBeNull();
    expect(db.ws.ONE_D!.version).toBe(4);
    const again = await applyNestSync("proj", "u");
    expect(again.pushed).toBe(0);
    expect(db.ws.ONE_D!.version).toBe(4);
  });

  it("both sides changed -> the Part List wins and is left untouched", async () => {
    nest1d().pieces[0].qty = 5;
    db.parts[0].qty = 7;
    await applyNestSync("proj", "u");
    expect(nest1d().pieces[0].qty).toBe(7);
    expect(db.parts[0].qty).toBe(7);
    expect(db.partWrites).toEqual([]);
  });

  it("a piece removed from the nest leaves the part in the Part List", async () => {
    db.ws.ONE_D = workspace({ v: 1, pieces: [] });
    const r = await applyNestSync("proj", "u");
    expect(r.items).toEqual([]);
    expect(db.partWrites).toEqual([]);
  });

  it("a segment with the same id as a real piece is never read or written", async () => {
    nest1d().pieces.push(piece(1, 1, { segment: { index: 1, total: 2 } }));
    db.parts[0].qty = 8;
    const r = await applyNestSync("proj", "u");
    expect(r.items).toHaveLength(1);
    expect(nest1d().pieces.map((p) => p.qty)).toEqual([8, 1]);
  });

  it("2D rows and 1D pieces are kept apart even with the same row id", async () => {
    db.parts.push(part({ id: "plate", description: "Plate", qty: 99, thicknessMm: 5, partType: "PLATE", geometry: {} }));
    db.ws.TWO_D = workspace({ groups: [{ id: 1, partId: "plate", name: "Plate", material: "S235", th: 5, qty: 99 }] }, 1);
    const r = await applyNestSync("proj", "u");
    expect(r.items).toHaveLength(2);
    expect(r.summary.linked).toBe(2);
    expect(db.ws.TWO_D!.version).toBe(1);
  });

  it("a row with no partId is reported and is never imported into the Part List", async () => {
    nest1d().pieces.push(piece(2, 1, { partId: undefined, name: "Loose" }));
    const r = await applyNestSync("proj", "u");
    expect(r.summary.unlinked).toBe(1);
    expect(nest1d().pieces).toHaveLength(2);
    expect(db.partWrites).toEqual([]);
  });

  it("a row whose part was deleted is an orphan: not recreated, not matched by name", async () => {
    db.parts = [part({ id: "other" })];
    const r = await applyNestSync("proj", "u");
    expect(r.summary.orphan).toBe(1);
    expect(db.ws.ONE_D!.version).toBe(3);
    expect(db.partWrites).toEqual([]);
  });

  it("no nest at all -> hasNest is false and nothing happens", async () => {
    db.ws = {};
    db.parts = [];
    expect(await applyNestSync("proj", "u")).toMatchObject({ hasNest: false, pushed: 0, items: [] });
  });
});
