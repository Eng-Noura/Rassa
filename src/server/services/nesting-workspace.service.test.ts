import { describe, it, expect, vi } from "vitest";

const db = vi.hoisted(() => ({ findUnique: vi.fn(), upsert: vi.fn(), updateMany: vi.fn() }));
vi.mock("@/server/db/client", () => ({ prisma: { nestingWorkspace: db } }));

import { getWorkspace, saveWorkspace } from "./nesting-workspace.service";

const at = new Date("2026-01-01");

describe("nest snapshot storage", () => {
  it("saves under the project, kind and fixed name", async () => {
    db.upsert.mockResolvedValue({ updatedAt: at, version: 1 });
    expect(await saveWorkspace("p", "2D", { parts: [] }, "u")).toEqual({ ok: true, updatedAt: at, version: 1 });
    expect(db.upsert.mock.calls[0][0].create).toEqual({ projectId: "p", kind: "TWO_D", name: "default", settings: { parts: [] }, createdById: "u" });
  });
  it("reads it back, and refuses a stale save", async () => {
    db.findUnique.mockResolvedValue({ settings: { parts: [1] }, updatedAt: at, version: 3 });
    expect((await getWorkspace("p", "1D"))?.dataJson).toEqual({ parts: [1] });
    db.updateMany.mockResolvedValue({ count: 0 });
    expect(await saveWorkspace("p", "1D", {}, "u", 2)).toMatchObject({ ok: false, version: 3 });
  });
});
