import { describe, expect, it } from "vitest";
import { STANDARD_SECTIONS } from "@/server/calc/steel-sections";
import { PROFILE_FAMILIES, sectionMesh } from "./section-mesh";

describe("the Profiles categories", () => {
  it("leave no section of the library out", () => {
    const listed = new Set(PROFILE_FAMILIES.map((f) => f.id));
    expect([...new Set(STANDARD_SECTIONS.map((s) => s.family))].filter((f) => !listed.has(f))).toEqual([]);
  });
  it("have a finite picture each", () => {
    for (const f of PROFILE_FAMILIES) expect(sectionMesh(f.id).flat(2).every(Number.isFinite)).toBe(true);
  });
});
