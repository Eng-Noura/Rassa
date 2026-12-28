import { describe, expect, it } from "vitest";
import { mapPartInput } from "@/server/calc/part-input-map";
import { takeoffPartSchema } from "@/server/validators/takeoff";
import { cleanNestShape } from "./nest-shape";
import { shapeToPart, type ShapeName } from "./parts-excel";
import { formFromShape } from "./shape-form";

const blank = { length: null, width: null, d1: null, d2: null, a: null, b: null, height: null, height2: null, radius: null, angle: null, definedBy: "", value: null, rightTrap: false, hole: null, cutouts: null, areaOverride: null };
const n = (v: unknown) => (typeof v === "string" && v !== "" ? Number(v) : null);

const cases: [ShapeName, Partial<typeof blank>][] = [
  ["Circle", { d1: 500, hole: 100 }],
  ["Triangle", { a: 600, b: 400, angle: 70 }],
  ["Trapezoid", { a: 800, b: 500, height: 300 }],
  ["Arc", { radius: 1000, width: 80, angle: 60 }],
  ["Cylinder", { d1: 700, height: 1200 }],
  ["Cylinder", { d1: 700, height: 1200, basis: "inside" } as object],
  ["Cylinder part", { radius: 1000, height: 300, definedBy: "Chord", value: 1200, basis: "outside" } as object],
  ["Mitred cylinder", { d1: 500, height: 1000, basis: "outside", cutA: 45, cutB: 30, turn: 90, seam: 180 } as object],
  ["Cylinder part", { radius: 1000, height: 300, definedBy: "Chord", value: 1200 }],
  ["Cylinder part", { radius: 1000, height: 200, height2: 500, definedBy: "Slope", value: 15 }],
  ["Cylinder part", { radius: 1000, height: 200, height2: 500, definedBy: "Angle", value: 90 }],
];

describe("editing a shaped plate", () => {
  it.each(cases)("%s reopens with what was typed and saves the same outline", (shape, sizes) => {
    const first = shapeToPart(shape, 6, { ...blank, ...sizes });
    const input = takeoffPartSchema.parse({ drawingId: "d", itemNo: 1, description: "p", qty: 1, side: "EXTERNAL", paintSides: 2, ...first.body });
    const saved = mapPartInput(input) as { props: { shape: string; grossAreaM2?: number }; geometry: { shapeParams: { nestShape: unknown } } };
    // the database wants a gross area on every shape except RECTANGLE, and only there
    expect(saved.props.shape === "RECTANGLE").toBe(saved.props.grossAreaM2 === undefined);
    const stored = cleanNestShape(saved.geometry.shapeParams.nestShape)!;
    const f = formFromShape(stored)! as Record<string, unknown>;
    expect(f.shape).toBe(shape);
    const again = shapeToPart(shape, 6, {
      ...blank, basis: f.basis as string, cutA: n(f.cutA), cutB: n(f.cutB), turn: n(f.turn), seam: n(f.seam), d1: n(f.d1), a: n(f.a), b: n(f.b), angle: n(f.angle), height: n(f.height), height2: n(f.height2), radius: n(f.radius), width: n(f.width),
      hole: n(f.hole), definedBy: (f.cpBy as string) ?? "", value: n(f.cpValue),
    });
    expect(again.body?.geometry.nestShape).toEqual(first.body?.geometry.nestShape);
    expect(again.body?.areaFormula).toBe(first.body?.areaFormula);
  });

  it("leaves a right trapezoid alone, as the window has no field for it", () => {
    expect(formFromShape({ kind: "trapezoid", a: 800, b: 500, h: 300, right: true })).toBeNull();
  });
});

describe("diameter basis", () => {
  const made = (shape: ShapeName, sizes: object) => shapeToPart(shape, 10, { ...blank, ...sizes }).body!.geometry.nestShape as { d: number; r: number; v: number };
  it("unrolls a cylinder on the mean diameter", () => {
    expect(made("Cylinder", { d1: 500, height: 100, basis: "inside" }).d).toBe(510);
    expect(made("Cylinder", { d1: 500, height: 100, basis: "outside" }).d).toBe(490);
    expect(made("Cylinder", { d1: 500, height: 100, basis: "mean" }).d).toBe(500);
  });
  it("keeps the angle of a cylinder part whose chord was read on the inside", () => {
    const s = made("Cylinder part", { radius: 100, height: 50, definedBy: "Chord", value: 100, basis: "inside" });
    expect(s.r).toBe(105);
    expect(s.v).toBeCloseTo((105 * Math.PI) / 3, 9);
  });
});
