import { expect, it } from "vitest";
import { PIPES, pipeKgPerM } from "./standard-sizes";

it("has sound pipe sizes and the known weight of 2\" SCH40 and 6\" SCH40", () => {
  expect(PIPES).toHaveLength(44);
  for (const p of PIPES) for (const [wall] of p.walls) expect(wall > 0 && wall < p.od / 2).toBe(true);
  const kg = (nps: string) => { const p = PIPES.find((x) => x.nps === nps)!; return pipeKgPerM(p.od, p.walls.find((w) => w[1] === "40")![0]); };
  expect(kg("2")).toBeCloseTo(5.44, 1);
  expect(kg("6")).toBeCloseTo(28.26, 1);
});
