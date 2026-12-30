import { describe, expect, it } from "vitest";
import { CATEGORIES, LIBRARY, categoryOf, libraryShapes } from "./shape-catalog";

describe("shape library", () => {
  it("offers every By Dimensions shape, the elbow and the branch once", () => {
    expect(LIBRARY.map((s) => s.shape).sort()).toEqual(["Arc", "Branch", "Circle", "Cone", "Cylinder", "Cylinder part", "Elbow", "Mitred cylinder", "Rectangle", "Trapezoid", "Triangle"]);
  });
  it("has no empty category", () => {
    for (const c of CATEGORIES) expect(libraryShapes(c.id, "").length).toBeGreaterThan(0);
  });
  it("searches all categories by name and keyword", () => {
    expect(libraryShapes("basic", "frustum").map((s) => s.shape)).toEqual(["Cone"]);
    expect(libraryShapes("cones", "  CYL part ").map((s) => s.shape)).toEqual(["Cylinder part"]);
    expect(libraryShapes("basic", "breeches")).toEqual([]);
  });
  it("opens a stored part on its own category", () => {
    expect(categoryOf("Cone")).toBe("cones");
    expect(categoryOf("Custom")).toBe("basic");
  });
});
