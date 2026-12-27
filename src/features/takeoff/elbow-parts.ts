// The segments of an elbow as Part List plates: one place for the sizes of each segment and for saving them.
import { elbowGores, elbowProblem, type ElbowSpec, type Gore } from "@/lib/develop/elbow";
import { drawnPlate } from "@/lib/sketch/plate";
import { loopsToDxf } from "@/server/calc/dxf-out";

export interface ElbowPiece extends Gore { w: number; h: number; areaM2: number; geometry: ReturnType<typeof drawnPlate> }

export function elbowPieces(spec: ElbowSpec): ElbowPiece[] {
  if (elbowProblem(spec)) return [];
  return elbowGores(spec).map((g) => {
    const w = Math.max(...g.outline.map((p) => p[0])), h = Math.max(...g.outline.map((p) => p[1]));
    const areaM2 = Math.abs(g.outline.reduce((sum, p, i) => { const q = g.outline[(i + 1) % g.outline.length]; return sum + p[0] * q[1] - q[0] * p[1]; }, 0)) / 2e6;
    return { ...g, w, h, areaM2, geometry: drawnPlate({ outline: g.outline.map(([x, y]) => ({ x, y })), holes: [], extentXMm: w, extentYMm: h, areaM2 }) };
  });
}

/** Saves one plate and its DXF per segment, stopping at the first part that is refused. */
export async function addElbowParts(pieces: ElbowPiece[], o: {
  drawingId: string; nextItemNo: () => number; name: string; thk: number; qty: number; material: string;
  /** side, paint sides, pos. no., remark */
  extra?: Record<string, unknown>;
}): Promise<{ added: number; noDxf: string[] }> {
  let added = 0;
  const noDxf: string[] = [];
  try {
    for (const g of pieces) {
      const name = `${o.name.trim()} ${g.name} (seam at ${g.seam})`;
      const res = await fetch("/api/takeoff/parts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...o.extra, drawingId: o.drawingId, itemNo: o.nextItemNo(), description: name, material: o.material.trim() || null, qty: o.qty, partType: "PLATE", thicknessMm: o.thk, geometry: g.geometry, areaFormula: null }),
      });
      if (!res.ok) break;
      const { id } = (await res.json()) as { id: string };
      added++;
      const file = new FormData();
      file.append("file", new File([loopsToDxf(g.outline, [])], `${name.replace(/[\\/:*?"<>|]+/g, "-")}.dxf`, { type: "application/dxf" }));
      const dxf = await fetch(`/api/takeoff/parts/${id}/dxf`, { method: "POST", body: file }).catch(() => null);
      if (!dxf?.ok) noDxf.push(name);
    }
  } catch {
    // the caller reports how many were added
  }
  return { added, noDxf };
}
