import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { makeSettings, runOptimize, setCellCanvasFactory, type Group, type Pt } from "./engine";
import { fakeCanvasFactory } from "./fake-canvas";

const g = globalThis as Record<string, unknown>;

class FakePath2D {
  rings: number[][][] = [];
  moveTo(x: number, y: number) { this.rings.push([[x, y]]); }
  lineTo(x: number, y: number) { this.rings[this.rings.length - 1]!.push([x, y]); }
  closePath() {}
}

// rasterises the bounding box of the outline, grown by half the stroke (enough for these big parts)
function pathCanvas() {
  let tf = [1, 0, 0, 1, 0, 0];
  let lw = 0;
  let stroked = false;
  let P: FakePath2D | null = null;
  const cv = { width: 0, height: 0, getContext: () => ctx };
  const ctx = {
    setTransform: (a: number, b: number, c: number, d: number, e: number, f: number) => (tf = [a, b, c, d, e, f]),
    fill: (p: FakePath2D) => { P = p; },
    stroke: () => { stroked = true; },
    set lineWidth(v: number) { lw = v; },
    set lineJoin(_v: string) {},
    getImageData: (_x: number, _y: number, w: number, h: number) => {
      const pts = P!.rings.flat().map(([x, y]) => [x! * tf[0]! + tf[4]!, y! * tf[3]! + tf[5]!]);
      const grow = stroked ? (lw / 2) * tf[0]! : 0;
      const x0 = Math.min(...pts.map((p) => p[0]!)) - grow, x1 = Math.max(...pts.map((p) => p[0]!)) + grow;
      const y0 = Math.min(...pts.map((p) => p[1]!)) - grow, y1 = Math.max(...pts.map((p) => p[1]!)) + grow;
      const data = new Uint8ClampedArray(w * h * 4);
      for (let r = 0; r < h; r++)
        for (let q = 0; q < w; q++) if (q + 1 > x0 + 1e-9 && q < x1 - 1e-9 && r + 1 > y0 + 1e-9 && r < y1 - 1e-9) data[(r * w + q) * 4 + 3] = 255;
      return { data };
    },
  };
  return cv;
}

beforeAll(() => {
  setCellCanvasFactory(fakeCanvasFactory);
  g.Path2D = FakePath2D;
  g.document = { createElement: pathCanvas };
});
afterAll(() => {
  delete g.Path2D;
  delete g.document;
});

describe("parts almost as big as the usable sheet", () => {
  it("are nested, although the rounded-up grid mask is bigger than the sheet", async () => {
    // a chamfered (non-rectangular) plate, 2 mm narrower than the usable 1490 mm
    const outer: Pt[] = [[0, 0], [3000, 0], [3000, 1400], [2900, 1488], [0, 1488]];
    const part: Group = { id: 1, sn: 1, name: "PL", qty: 2, th: 5, material: "st37", outer, holes: [], w: 3000, h: 1488, area: 3000 * 1488, per: 9000 };
    const S = makeSettings({ W: 6000, H: 1500, mg: 5, gp: 5, cell: 5, ro: 1 });
    const res = await runOptimize([part, { ...part, id: 2, sn: 2, qty: 1, outer: [[0, 0], [500, 0], [500, 300], [400, 400], [0, 400]], w: 500, h: 400, area: 200000 }], { S, pair: false, common: false, timeSec: 0, shouldStop: () => false, onBest: () => {}, onStatus: () => {} });
    expect(res!.un).toHaveLength(0);
    expect(res!.sheets.flatMap((s) => s.items)).toHaveLength(3);
  });
});
