import { expect, it } from "vitest";
import type { OptResult, Pt, Settings } from "../nest-boost/engine";
import { collectSheetRows } from "./report-2d";

it("gives each sheet its cut length and its total length", () => {
  const outer: Pt[] = [[0, 0], [3000, 0], [3000, 1500], [0, 1500]];
  const g = { id: 1, sn: 1, name: "half", qty: 2, th: 5, material: "st37", outer, holes: [], w: 3000, h: 1500, area: 4.5e6, per: 9000 };
  const result: OptResult = { sheets: [{ items: [{ g, rot: 0, x: 0, y: 0 }, { g, rot: 0, x: 3000, y: 0 }], th: 5, material: "st37", used: 0 }], un: [], skip: [] };
  const [row] = collectSheetRows(result, { W: 6000, H: 1500 } as Settings);
  expect([row.cutM, row.totalM]).toEqual([1.5, 18]);
});
