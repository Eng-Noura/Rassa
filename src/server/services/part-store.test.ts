import { describe, it, expect, vi } from "vitest";

const upsert = vi.hoisted(() => vi.fn(async () => ({ id: "x" })));
vi.mock("@/server/db/client", () => ({ prisma: { materialGrade: { upsert }, linearSection: { upsert } } }));

import { partData, toLegacyPart, type PartRow } from "./part-store";
import { takeoffPartSchema } from "@/server/validators/takeoff";

const base = { drawingId: "d", itemNo: 1, description: "BUS/1 WEB", qty: 2, material: "S355JR" };

describe("part store", () => {
  it("writes a plate in mm and reads it back in the screen's shape with the same weight", async () => {
    const data = await partData(takeoffPartSchema.parse({ ...base, partType: "PLATE", thicknessMm: 15, geometry: { width: 0.55, length: 0.988 } }));
    const plate = (data.props.plate as { create: Record<string, number> }).create;
    expect(plate).toMatchObject({ lengthMm: 988, widthMm: 550, thicknessMm: 15, cutoutAreaM2: 0 });
    const { props: _p, ...columns } = data;
    const back = toLegacyPart({ ...columns, plate, materialGrade: { grade: "S355JR" } } as unknown as PartRow);
    expect(back).toMatchObject({ partType: "PLATE", qty: 2, material: "S355JR", geometry: { width: 0.55, length: 0.988 } });
    expect(back.weightKg).toBeCloseTo(127.97, 1); // the sheet says 63.985 kg per piece
  });
  it("links a profile to a section", async () => {
    const data = await partData(takeoffPartSchema.parse({ ...base, partType: "HOT_ROLLED", geometry: { profile: "HEB 600", length: 4.262, weightPerMeter: 212 } }));
    expect(data.props.linear).toEqual({ create: { sectionId: "x", sectionCategory: "PROFILE", lengthMm: 4262 } });
  });
});
