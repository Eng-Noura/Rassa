import { describe, it, expect, vi } from "vitest";

const findUnique = vi.hoisted(() => vi.fn());
vi.mock("@/server/db/client", () => ({ prisma: { project: { findUnique } } }));
vi.mock("@/server/services/project-lock.service", () => ({ acquireForWrite: vi.fn(), getStatus: vi.fn() }));

import { requireOwner, requireProjectEdit } from "./project-guard";

describe("project ownership", () => {
  it("lets the owner through", async () => {
    findUnique.mockResolvedValue({ createdById: "me" });
    expect(await requireOwner("p", "me")).toBeNull();
  });
  it("answers 404 to anyone else, on reads and writes", async () => {
    findUnique.mockResolvedValue({ createdById: "me" });
    expect((await requireOwner("p", "other"))?.status).toBe(404);
    expect((await requireProjectEdit("p", "other"))?.status).toBe(404);
  });
});
