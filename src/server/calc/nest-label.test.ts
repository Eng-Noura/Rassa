import { describe, expect, it } from "vitest";
import { dropLabelPrefix } from "./nest-link";

describe("dropLabelPrefix", () => {
  it("renames old rows everywhere and leaves other rows alone", () => {
    const parts = [{ drawingNumber: "NESTING", itemNo: 1, description: "BUS/1 WEB" }];
    const old = "NESTING #1 BUS/1 WEB";
    const out = dropLabelPrefix({ groups: [{ name: old }, { name: "typed" }], extra: [{ name: `${old} (2)` }], savedNests: [{ groups: [{ name: old }] }] }, parts);
    expect(out).toEqual({ groups: [{ name: "BUS/1 WEB" }, { name: "typed" }], extra: [{ name: "BUS/1 WEB (2)" }], savedNests: [{ groups: [{ name: "BUS/1 WEB" }] }] });
  });
});
