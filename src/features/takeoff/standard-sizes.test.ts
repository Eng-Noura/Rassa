import { expect, it } from "vitest";
import { PIPES, pipeKgPerM } from "./standard-sizes";

it("has sound pipe sizes and the known weight of 2\" SCH40 and 6\" SCH40", () => {
  for (const [, , od, s40, s80] of PIPES) expect(s40 < s80 && s80 < od / 2).toBe(true);
  const kg = (nps: string) => { const p = PIPES.find((x) => x[1] === nps)!; return pipeKgPerM(p[2], p[3]); };
  expect(kg("2")).toBeCloseTo(5.44, 1);
  expect(kg("6")).toBeCloseTo(28.26, 1);
});
