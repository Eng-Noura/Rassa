/* eslint-disable @typescript-eslint/no-explicit-any -- in-memory test doubles */
import { beforeEach, describe, expect, it, vi } from "vitest";

type R = Record<string, any>;
const db = vi.hoisted(() => ({ parts: new Map<string, any>(), steps: [] as any[] }));

// An in-memory stand-in for the few Prisma calls undo makes
vi.mock("@/server/db/client", () => {
  const flat = (data: R) => Object.fromEntries(Object.entries(data).map(([k, v]) => [k, v && typeof v === "object" && "create" in v ? { partId: "p1", partType: "PLATE", ...v.create } : v]));
  const none = { deleteMany: async () => ({}) };
  const prisma: R = {
    takeoffPart: {
      findMany: async ({ where }: R) => where.id.in.flatMap((i: string) => (db.parts.has(i) ? [structuredClone(db.parts.get(i))] : [])),
      findFirst: async () => null,
      create: async ({ data }: R) => db.parts.set(data.id, flat(data)),
      update: async ({ where, data }: R) => db.parts.set(where.id, { id: where.id, ...flat(data) }),
      delete: async ({ where }: R) => db.parts.delete(where.id),
    },
    takeoffUndo: {
      create: async ({ data }: R) => { const s = { id: "s" + db.steps.length, state: "done", ...data }; db.steps.push(s); return s; },
      findFirst: async ({ where }: R) => db.steps.find((s) => (where.id ? s.id === where.id : s.state === where.state)) ?? null,
      findMany: async () => [],
      update: async ({ where, data }: R) => Object.assign(db.steps.find((s) => s.id === where.id), data),
      deleteMany: async () => ({}),
    },
    takeoffDrawing: { findMany: async () => [{ id: "d1" }] },
    takeoffPartTrash: none, plateProps: none, coneProps: none, linearPartProps: none, accessoryProps: none, partGeometry: none,
  };
  prisma.$transaction = async (fn: (tx: R) => unknown) => fn(prisma);
  return { prisma };
});
const nest = vi.hoisted(() => ({ resetNests: vi.fn() }));
vi.mock("./nest-link.service", () => nest);
vi.mock("./activity-log.service", () => ({ logActivity: vi.fn(), logPartEvents: vi.fn() }));

import { applyUndoRedo, trackPartChange } from "./part-undo.service";

const part = () => ({ id: "p1", drawingId: "d1", itemNo: 1, description: "Plate A", remark: null, groupId: null, scopeId: null, workOrderGroupId: null, plate: { partId: "p1", partType: "PLATE", thicknessMm: "10" } });
const track = (fn: () => void) => trackPartChange({ userId: "u", projectId: "pr", label: "x", beforeIds: ["p1"] }, async () => fn());
const step = (d: "undo" | "redo") => applyUndoRedo("u", "pr", d);

describe("undo / redo on the part model", () => {
  beforeEach(() => { db.parts.clear(); db.steps.length = 0; db.parts.set("p1", part()); });

  it("undoes and redoes an edit of a typed property", async () => {
    await track(() => { db.parts.get("p1").plate.thicknessMm = "12"; });
    await step("undo");
    expect(db.parts.get("p1").plate.thicknessMm).toBe("10");
    await step("redo");
    expect(db.parts.get("p1").plate.thicknessMm).toBe("12");
    expect(nest.resetNests).toHaveBeenLastCalledWith("pr", "u");
  });

  it("brings a deleted part back with its properties", async () => {
    await track(() => { db.parts.delete("p1"); });
    await step("undo");
    expect(db.parts.get("p1").plate).toEqual({ partId: "p1", partType: "PLATE", thicknessMm: "10" });
  });

  it("refuses when the part was changed since", async () => {
    await track(() => { db.parts.get("p1").plate.thicknessMm = "12"; });
    db.parts.get("p1").plate.thicknessMm = "15";
    await expect(step("undo")).rejects.toThrow(/changed since/);
  });
});
