import { describe, expect, it } from "vitest";
import { plateExtents, sameSize } from "./part-geometry";

describe("plate outline size", () => {
  it("accepts either orientation and returns the plate's own numbers", () => {
    expect(plateExtents(500.4, 300, 500, 300)).toEqual({ extentXMm: 500, extentYMm: 300 });
    expect(plateExtents(300, 500, 500, 300)).toEqual({ extentXMm: 300, extentYMm: 500 });
  });
  it("refuses another size", () => {
    expect(plateExtents(500, 300, 400, 300)).toBeNull();
    expect(sameSize(300, 500, 500, 300)).toBe(true);
    expect(sameSize(300, 500, 600, 300)).toBe(false);
  });
});
