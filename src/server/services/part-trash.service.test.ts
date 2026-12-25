import { describe, expect, it, vi } from "vitest";

vi.mock("@/server/db/client", () => ({ prisma: {} }));
vi.mock("./activity-log.service", () => ({ logActivity: vi.fn() }));

import { createData } from "./part-trash.service";

describe("createData (restoring from the Trash)", () => {
  it("turns property rows into nested creates and leaves out empty values", () => {
    const data = createData({
      id: "p1", partType: "PLATE", quantity: "2", remark: null, cone: null, linear: null, accessory: null,
      plate: { partId: "p1", partType: "PLATE", thicknessMm: "10", grossAreaM2: null },
      geometry: { partId: "p1", partType: "PLATE", outline: [], holes: null },
    });
    expect(data).toEqual({
      id: "p1", partType: "PLATE", quantity: "2",
      plate: { create: { thicknessMm: "10" } },
      geometry: { create: { outline: [] } },
    });
  });
});
