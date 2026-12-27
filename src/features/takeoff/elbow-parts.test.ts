import { afterEach, describe, expect, it, vi } from "vitest";
import { addElbowParts, elbowPieces } from "./elbow-parts";

const spec = { od: 508, thk: 8, radius: 762, angle: 90, gores: 4 };
const opts = () => { let n = 5; return { drawingId: "d", nextItemNo: () => n++, name: " Bend ", thk: 8, qty: 2, material: "S235", extra: { side: "INTERNAL" } }; };
const ok = () => new Response(JSON.stringify({ id: "p" }));

afterEach(() => vi.unstubAllGlobals());

describe("elbow parts", () => {
  it("develops every segment on the mean diameter", () => {
    const p = elbowPieces(spec);
    expect(p.map((g) => g.name)).toEqual(["G1", "G2", "G3", "G4"]);
    for (const g of p) expect(g.w).toBeCloseTo(Math.PI * 500, 3);
    // the pieces together are the mean circumference times the centre-line length of the mitred bend
    const centreline = 2 * 3 * 762 * Math.tan(Math.PI / 12);
    expect(p.reduce((s, g) => s + g.areaM2, 0)).toBeCloseTo((Math.PI * 500 * centreline) / 1e6, 2);
    expect(elbowPieces({ ...spec, radius: 100 })).toEqual([]);
  });
  it("saves a plate and a DXF for each segment", async () => {
    const fetch = vi.fn<typeof globalThis.fetch>(async () => ok());
    vi.stubGlobal("fetch", fetch);
    expect(await addElbowParts(elbowPieces(spec), opts())).toEqual({ added: 4, noDxf: [] });
    expect(fetch).toHaveBeenCalledTimes(8);
    expect(JSON.parse(fetch.mock.calls[0][1].body as string)).toMatchObject({ itemNo: 5, qty: 2, side: "INTERNAL", description: "Bend G1 (seam at throat)", partType: "PLATE" });
  });
  it("stops at a refused part and names a missing DXF", async () => {
    let n = 0;
    vi.stubGlobal("fetch", vi.fn(async () => (++n === 1 ? ok() : new Response("", { status: 500 }))));
    expect(await addElbowParts(elbowPieces(spec), opts())).toEqual({ added: 1, noDxf: ["Bend G1 (seam at throat)"] });
  });
});
