/* eslint-disable @typescript-eslint/no-explicit-any -- in-memory test doubles */
import { beforeEach, describe, expect, it, vi } from "vitest";

const nests = vi.hoisted(() => ({ "2D": {} as any, "1D": {} as any }));
const parts = vi.hoisted(() => [] as any[]);

vi.mock("@/server/db/client", () => ({ prisma: { takeoffDrawing: { findMany: async () => [{ id: "d1", drawingNumber: "D-1" }] } } }));
vi.mock("./part-store", () => ({ findLegacyParts: async () => parts }));
vi.mock("./nesting-workspace.service", () => ({
  mutateWorkspace: async (_p: string, kind: "2D" | "1D", _u: string, fn: (d: unknown) => unknown) => {
    const next = fn(nests[kind]);
    if (next !== null) nests[kind] = next;
    return next !== null;
  },
}));

import { pushSpecsToNestSafe, resetNests } from "./nest-link.service";

describe("Part List -> nest link by partId", () => {
  beforeEach(() => {
    parts.length = 0;
    parts.push({ id: "p1", drawingId: "d1", itemNo: 1, description: "Base", material: "S355", thicknessMm: 12, partType: "PLATE", geometry: {}, qty: 4, groupId: null });
    nests["2D"] = { groups: [{ id: 1, partId: "p1", name: "old", th: 10, qty: 1, material: "" }, { id: 2, name: "nest only", qty: 1 }] };
    nests["1D"] = { pieces: [] };
  });

  it("writes the part's values into its row and leaves other rows alone", async () => {
    await pushSpecsToNestSafe("pr", "u");
    expect(nests["2D"].groups[0]).toMatchObject({ name: "Base", th: 12, qty: 4, material: "S355" });
    expect(nests["2D"].groups[1]).toEqual({ id: 2, name: "nest only", qty: 1 });
  });

  it("clears the Part List rows after an edit or delete", async () => {
    await resetNests("pr", "u");
    expect(nests["2D"].groups.map((g: { id: number }) => g.id)).toEqual([2]);
  });
});
