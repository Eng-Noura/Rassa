import type { TakeoffPartRow } from "./types";

/** A copy of a Part List part, with its outline file. Returns the new part's id, or null when it could not be made. */
export async function duplicatePartRow(part: TakeoffPartRow, drawingId: string, itemNo: number): Promise<string | null> {
  const p = part as TakeoffPartRow & Record<string, unknown>;
  const res = await fetch("/api/takeoff/parts", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      drawingId, itemNo, description: `${part.description} (copy)`, material: part.material, side: p.side, qty: part.qty, paintSides: part.paintSides === 1 ? 1 : 2,
      buyWeightKg: part.buyWeightKg, posNo: p.posNo, remark: p.remark, groupId: p.groupId, qtyPerAssembly: p.qtyPerAssembly,
      partType: part.partType, thicknessMm: part.thicknessMm, geometry: part.geometry, areaFormula: part.areaFormula,
    }),
  }).catch(() => null);
  if (!res?.ok) return null;
  const made = (await res.json()) as { id: string };
  if (part.dxf?.valid) {
    const file = await fetch(`/api/takeoff/parts/${part.id}/dxf`).catch(() => null);
    if (file?.ok) {
      const body = new FormData();
      body.append("file", new File([await file.text()], `${part.description.replace(/[\\/:*?"<>|]+/g, "-")} copy.dxf`, { type: "application/dxf" }));
      await fetch(`/api/takeoff/parts/${made.id}/dxf`, { method: "POST", body }).catch(() => null);
    }
  }
  return made.id;
}
