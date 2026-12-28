import { describe, expect, it } from "vitest";
import { rowSourceKeys } from "./import-resume";
import type { ExcelRow } from "./parts-excel";

const row = (description: string, n: number) => ({ row: n, kind: "2D", description, body: null }) as unknown as ExcelRow;

describe("rowSourceKeys", () => {
  it("tells identical rows apart and does not depend on the row number", () => {
    const [a, b, c] = rowSourceKeys([row("plate", 2), row("plate", 3), row("angle", 4)]);
    expect(new Set([a, b, c]).size).toBe(3);
    expect(rowSourceKeys([row("new", 2), row("plate", 3), row("plate", 4), row("angle", 5)]).slice(1)).toEqual([a, b, c]);
  });
});
