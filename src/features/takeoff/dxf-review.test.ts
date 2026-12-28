import { describe, expect, it } from "vitest";
import { parseDXF } from "@/features/nesting/nest-boost/engine";
import { partListPreview } from "./dxf-review";

const rect = (x: number, w: number, h: number) =>
  ["0", "LWPOLYLINE", "8", "0", "90", "4", "70", "1",
    ...[[x, 0], [x + w, 0], [x + w, h], [x, h]].flatMap(([a, b]) => ["10", String(a), "20", String(b)])].join("\n");
const file = (name: string, ...shapes: string[]) => {
  const text = ["0", "SECTION", "2", "ENTITIES", ...shapes, "0", "ENDSEC", "0", "EOF"].join("\n");
  return { f: new File([text], name), r: parseDXF(text) };
};

describe("partListPreview", () => {
  it("makes one row per part, numbered when the file has several", () => {
    const { preview, names } = partListPreview([file("screw 5mm.dxf", rect(0, 100, 50), rect(200, 80, 40))], 1);
    expect(preview.rows).toHaveLength(2);
    expect(preview.rows.every((x) => x.status === "new" && x.g.th === 5)).toBe(true);
    expect(preview.rows.map((x) => names.get(x.g.id))).toEqual(["screw 5mm #1", "screw 5mm #2"]);
  });

  it("counts identical shapes in a file as one row", () => {
    const { preview, names } = partListPreview([file("plate.dxf", rect(0, 100, 50), rect(200, 100, 50))], 1);
    expect(preview.rows).toHaveLength(1);
    expect(preview.rows[0].add).toBe(2);
    expect(names.get(preview.rows[0].g.id)).toBe("plate");
  });
});
