import { describe, expect, it } from "vitest";
import { canonicalLengthAxis, canonicalSizeOfExtents, grainAxisOfOutline } from "./plate-orientation";

describe("canonical size vs orientation", () => {
  it("the canonical length axis is the long side of the outline, whichever way the drawing was made", () => {
    expect(canonicalLengthAxis(500, 300)).toBe("X"); // drawn landscape
    expect(canonicalLengthAxis(300, 500)).toBe("Y"); // same plate drawn portrait (DXF rotated by 90°)
    expect(canonicalLengthAxis(400, 400)).toBe("X"); // a square has no long side: X by convention
  });
  it("both drawings of the same plate have the same canonical SIZE", () => {
    expect(canonicalSizeOfExtents(500, 300)).toEqual({ lengthMm: 500, widthMm: 300 });
    expect(canonicalSizeOfExtents(300, 500)).toEqual({ lengthMm: 500, widthMm: 300 });
    expect(canonicalSizeOfExtents(299.9996, 500.0004)).toEqual({ lengthMm: 500, widthMm: 300 }); // rounded to the stored precision
  });
  it("the grain axis in the drawing follows the canonical length axis", () => {
    expect(grainAxisOfOutline("ALONG_LENGTH", 500, 300)).toBe("X");
    expect(grainAxisOfOutline("ALONG_WIDTH", 500, 300)).toBe("Y");
    expect(grainAxisOfOutline("ALONG_LENGTH", 300, 500)).toBe("Y"); // portrait drawing: the long side is Y
    expect(grainAxisOfOutline("ALONG_WIDTH", 300, 500)).toBe("X");
  });
  it("UNKNOWN grain stays unknown — nothing is assumed", () => {
    expect(grainAxisOfOutline(null, 500, 300)).toBeNull();
    expect(grainAxisOfOutline(undefined, 500, 300)).toBeNull();
  });
  it("a square plate has no distinguishable long axis, so a grain against 'length' is ambiguous and yields null", () => {
    expect(grainAxisOfOutline("ALONG_LENGTH", 400, 400)).toBeNull();
    expect(grainAxisOfOutline("ALONG_WIDTH", 400, 400)).toBeNull();
  });
});
