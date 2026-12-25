import { afterEach, describe, expect, it, vi } from "vitest";
import { deletePartsInOrder } from "./delete-parts";

afterEach(() => vi.unstubAllGlobals());

describe("deletePartsInOrder", () => {
  it("deletes one at a time, treats a missing part as gone, and reports a refusal", async () => {
    let running = 0;
    let most = 0;
    vi.stubGlobal("fetch", async (url: string) => {
      most = Math.max(most, ++running);
      await Promise.resolve();
      running--;
      if (url.endsWith("/gone")) return new Response("{}", { status: 404 });
      if (url.endsWith("/locked")) return new Response(JSON.stringify({ error: "Locked" }), { status: 423 });
      return new Response(JSON.stringify({ undoId: "u1" }));
    });
    const r = await deletePartsInOrder(["a", "gone", "locked", "a"]);
    expect(most).toBe(1);
    expect(r).toEqual({ deleted: ["a", "gone"], undoIds: ["u1"], failed: 1, error: "Locked" });
  });
});
