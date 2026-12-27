import { describe, expect, it, vi } from "vitest";
import { isNestable } from "@/features/nesting/part-routing";
import type { TakeoffDrawingRow, TakeoffPartRow } from "@/features/takeoff/types";
import { collectPartListPlates } from "./part-list-plates";

const cone = { id: "c1", itemNo: 1, description: "cone Ø750 / Ø200", partType: "CONE", qty: 3, thicknessMm: 9, material: null, areaFormula: null, dxf: null, nestKind: null, nestPartId: null, geometry: { d1: 0.75, d2: 0.2, height: 0.25 } } as unknown as TakeoffPartRow;

describe("a cone typed in the Part List", () => {
  it("is sent to 2D Nesting as its flat pattern, linked to the part", async () => {
    vi.stubGlobal("fetch", () => { throw new Error("no file should be read"); });
    expect(isNestable(cone)).toBe(true);
    const drawings = [{ id: "d", drawingNumber: "D", parts: [cone] }] as unknown as TakeoffDrawingRow[];
    const r = await collectPartListPlates(drawings, { wanted: null, seen: new Set(), cnt: { group: 0, color: 0 } as never, units: "1", groups: [] });
    expect(r.skipped).toEqual([]);
    expect(r.ok).toBe(1);
    expect(r.groups[0]).toMatchObject({ partId: "c1", qty: 3, th: 9 });
    // lateral area of the frustum: π · (R1 + R2) · slant
    const exact = Math.PI * (375 + 100) * Math.hypot(250, 275);
    expect(Math.abs(r.groups[0].area - exact) / exact).toBeLessThan(0.001);
    vi.unstubAllGlobals();
  });
});
