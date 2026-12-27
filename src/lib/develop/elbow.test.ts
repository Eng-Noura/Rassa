import { describe, expect, it } from "vitest";
import { elbowGores } from "./elbow";

describe("elbowGores", () => {
  const gores = elbowGores({ od: 508, thk: 8, radius: 750, angle: 90, gores: 4 });
  const height = (i: number, x: number) => {
    const ys = gores[i].outline.filter((p) => Math.abs(p[0] - x) < 1e-6).map((p) => p[1]);
    // an end segment has a straight edge at y = 0, which has no points in between
    return Math.max(...ys) - (gores[i].kind === "end" ? 0 : Math.min(...ys));
  };

  it("adds up to the bend's centre line and is as wide as the mean circumference", () => {
    const quarter = (Math.PI * 500) / 4; // a quarter round the pipe, where the length equals the centre line's
    const total = gores.reduce((sum, _, i) => sum + height(i, quarter), 0);
    expect(total).toBeCloseTo(2 * 3 * 750 * Math.tan((15 * Math.PI) / 180), 6);
    expect(Math.max(...gores[0].outline.map((p) => p[0]))).toBeCloseTo(Math.PI * 500, 6);
  });
});
