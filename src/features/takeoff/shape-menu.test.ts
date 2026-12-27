import { describe, expect, it } from "vitest";
import { LIBRARY } from "./shape-catalog";
import { BASIC, SHEET_METAL } from "./shape-menu";
import { thumbMesh } from "./shape-3d";
import { splitMaterial } from "./material-grade";

describe("add part menu", () => {
  it("only opens shapes that can really be added", () => {
    const real = new Set(LIBRARY.map((s) => s.shape));
    for (const s of [...BASIC, ...SHEET_METAL.flatMap((i) => i.shapes ?? [])]) expect(real.has(s)).toBe(true);
  });
  it("draws a finite picture for every card", () => {
    for (const i of SHEET_METAL) expect(thumbMesh(i.thumb).flat(2).every(Number.isFinite)).toBe(true);
  });
  it("shows a stored material as material and grade without changing it", () => {
    for (const v of ["S235JR", "S355J2", "S275", "304", "A36", "S355J2+N", ""]) {
      const s = splitMaterial(v);
      expect(s.material + s.grade).toBe(v);
    }
  });
});
