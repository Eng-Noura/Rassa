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

import { pushSpecsToNestSafe, resetNests, resetNestsIfPlaced } from "./nest-link.service";
import { dropStaleRows } from "@/server/calc/nest-link";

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

  const nested = () => ({
    groups: [{ id: 1, partId: "p1", partRev: "a", name: "placed", qty: 1 }, { id: 3, partId: "p3", partRev: "old", name: "just added", qty: 1 }],
    result: { sheets: [{ items: [{ gid: 1, x: 0, y: 0, rot: 0 }] }], un: [3], skip: [] },
    resS: { W: 6000 },
  });

  it("keeps the nest when the part that got a DXF is on no sheet", async () => {
    nests["2D"] = nested();
    await resetNestsIfPlaced("pr", "p3", "u");
    expect(nests["2D"]).toEqual(nested());
    await resetNestsIfPlaced("pr", "brand-new", "u");
    expect(nests["2D"]).toEqual(nested());
  });

  it("still clears it when the part is on a sheet", async () => {
    nests["2D"] = nested();
    await resetNestsIfPlaced("pr", "p1", "u");
    expect(nests["2D"].result).toBeNull();
  });

  it("drops a stale unplaced row without losing the placements", () => {
    const out = dropStaleRows(nested(), "2D", new Map([["p1", "a"], ["p3", "new"]])) as ReturnType<typeof nested>;
    expect(out.groups.map((g) => g.id)).toEqual([1]);
    expect(out.result.sheets[0]!.items).toHaveLength(1);
    expect(out.result.un).toEqual([]);
    expect((dropStaleRows(nested(), "2D", new Map([["p1", "changed"], ["p3", "old"]])) as { result: unknown }).result).toBeNull();
  });
});
