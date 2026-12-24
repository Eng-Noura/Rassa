import { beforeEach, describe, expect, it, vi } from "vitest";

const count = vi.hoisted(() => vi.fn());
vi.mock("@/server/db/client", () => ({ prisma: { sourceFile: { count } } }));

import { deleteBlobIfUnreferenced } from "./source-file.service";

describe("deleteBlobIfUnreferenced", () => {
  beforeEach(() => count.mockReset());

  it("keeps a blob another project still uses", async () => {
    count.mockResolvedValue(1);
    const del = vi.fn();
    expect(await deleteBlobIfUnreferenced("blob/a.dxf", del)).toBe(false);
    expect(del).not.toHaveBeenCalled();
  });

  it("deletes a blob nobody uses", async () => {
    count.mockResolvedValue(0);
    const del = vi.fn();
    expect(await deleteBlobIfUnreferenced("blob/a.dxf", del)).toBe(true);
    expect(del).toHaveBeenCalledWith("blob/a.dxf");
  });
});
