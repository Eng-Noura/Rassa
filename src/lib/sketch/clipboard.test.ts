import { beforeAll, describe, expect, it } from "vitest";
import { make_gcs_wrapper } from "@salusoft89/planegcs";
import { derived } from "@/lib/geometry/exact-geometry";
import { copyText, pasteClip, readClip } from "./clipboard";
import { addCircle, addRectangle } from "./edit";
import { emptySketch, type Sketch } from "./model";
import { solveSketch, type Gcs } from "./solve";
import { sketchStatus } from "./status";

let solver: Gcs;
beforeAll(async () => { solver = (await make_gcs_wrapper()) as unknown as Gcs; });

const check = (s: Sketch) => {
  const r = solveSketch(solver, s);
  return { status: sketchStatus(r.report, r.profile.ok), size: r.profile.ok ? derived(r.profile.region) : null };
};
const dxf = (...e: (string | number)[]) => ["0", "SECTION", "2", "ENTITIES", ...e, "0", "ENDSEC", "0", "EOF"].join("\n");

describe("sketch clipboard", () => {
  it("copies a drawing into another part as it was", () => {
    const made = addRectangle(emptySketch(), [0, 0], [400, 200]);
    if (!made.ok) throw new Error(made.error);
    const out = pasteClip(emptySketch(), readClip(copyText(made.sketch, [])!)!, [999, 999]).sketch;
    expect(check(out).size).toMatchObject({ extentXMm: 400, extentYMm: 200 });
    expect(out.constraints).toHaveLength(made.sketch.constraints.length);
  });
  it("brings an RCOPY slot in fully defined", () => {
    const out = pasteClip(emptySketch(), readClip("RASSA-CAD\nL 100 100 400 100\nA 400 100 450 150 400 200\nL 400 200 100 200\nA 100 200 50 150 100 100")!, null).sketch;
    const r = check(out);
    expect(r.status).toBe("FULLY_DEFINED");
    expect([r.size!.extentXMm, r.size!.extentYMm]).toEqual([400, 100]);
  });
  it("reads a DXF polyline with a bulge, and adds a hole to a drawing without over-defining it", () => {
    const plate = readClip(dxf(0, "LWPOLYLINE", 90, 4, 70, 1, 10, 0, 20, 0, 10, 500, 20, 0, 42, 1, 10, 500, 20, 100, 10, 0, 20, 100))!;
    const first = pasteClip(emptySketch(), plate, null).sketch;
    expect(check(first).size!.extentXMm).toBeCloseTo(550, 6);
    const hole = readClip(dxf(0, "CIRCLE", 10, 9, 20, 9, 40, 10))!;
    const both = pasteClip(first, hole, [40, 40]).sketch;
    expect(check(both).status).toBe("FULLY_DEFINED");
    expect(check(both).size!.holes).toHaveLength(1);
  });
  it("places a second copy of a shape at the pointer", () => {
    const made = addCircle(emptySketch(), [0, 0], [25, 0]);
    if (!made.ok) throw new Error(made.error);
    const out = pasteClip(made.sketch, readClip(copyText(made.sketch, [])!)!, [100, 100]).sketch;
    expect(out.entities).toHaveLength(2);
    expect(out.points).toContainEqual(expect.objectContaining({ x: 125, y: 125 }));
  });
  it("ignores ordinary text", () => expect(readClip("hello")).toBeNull());
});
