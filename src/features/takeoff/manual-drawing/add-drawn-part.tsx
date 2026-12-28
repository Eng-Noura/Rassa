"use client";
// Turns a Fully Defined sketch into a plate of the Part List, through the same part and DXF routes as every other shape.
import * as React from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { derived } from "@/lib/geometry/exact-geometry";
import { loopsToDxf } from "@/server/calc/dxf-out";
import type { Sketch } from "@/lib/sketch/model";
import { drawnPlate } from "@/lib/sketch/plate";
import type { Solved } from "@/lib/sketch/solve";
import { canAddPart } from "@/lib/sketch/status";

const xy = (p: { x: number; y: number }): [number, number] => [p.x, p.y];

export interface DrawnState { sketch: Sketch; solved: Solved | null }

/** The part being edited: its id, what the form shows, and the fields the drawing does not change. */
export interface ExistingPart { id: string; name: string; thk: string; qty: string; material: string; keep: Record<string, unknown> }

export function AddDrawnPart({ state, drawingId, nextItemNo, existing, lockedQty = false, onAdded }: { state: DrawnState | null; drawingId: string; nextItemNo: number; existing?: ExistingPart; lockedQty?: boolean; onAdded: () => void }) {
  const [name, setName] = React.useState(existing?.name ?? "");
  const [thk, setThk] = React.useState(existing?.thk ?? "");
  const [qty, setQty] = React.useState(existing?.qty ?? "1");
  const [material, setMaterial] = React.useState(existing?.material ?? "");
  const [busy, setBusy] = React.useState(false);

  const profile = state?.solved?.profile;
  const shape = profile?.ok ? derived(profile.region) : null;
  const defined = !!state?.solved && canAddPart(state.solved.status);
  const problem = !shape || !defined ? "The sketch must be closed and Fully Defined." : !name.trim() ? "Enter the part name." : !(Number(thk) > 0) ? "Enter the thickness." : !(Number.isInteger(Number(qty)) && Number(qty) > 0) ? "Enter the quantity." : "";

  async function add() {
    if (problem || !shape || !state) return;
    setBusy(true);
    try {
      const res = await fetch(existing ? `/api/takeoff/parts/${existing.id}` : "/api/takeoff/parts", {
        method: existing ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          drawingId, itemNo: nextItemNo, ...existing?.keep, description: name.trim(), material: material.trim() || null, qty: Number(qty),
          partType: "PLATE", thicknessMm: Number(thk), geometry: drawnPlate(shape), areaFormula: null,
        }),
      });
      if (!res.ok) { toast.error(existing ? "Failed to update the part" : "Failed to add the part"); return; }
      const id = existing?.id ?? ((await res.json()) as { id: string }).id;
      const saved = await fetch(`/api/takeoff/parts/${id}/sketch`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(state.sketch) });
      const fd = new FormData();
      fd.append("file", new File([loopsToDxf(shape.outline.map(xy), shape.holes.map((h) => h.map(xy)))], `${name.trim().replace(/[\\/:*?"<>|]+/g, "-")}.dxf`, { type: "application/dxf" }));
      const dxf = await fetch(`/api/takeoff/parts/${id}/dxf`, { method: "POST", body: fd });
      // an edit stays open when the sketch failed, so that pressing Save again finishes it
      if (existing && !saved.ok) { toast.error("The sizes and quantity were saved, but the drawing was not. Press Save drawing again."); return; }
      if (!saved.ok) toast.warning("The part was added, but its sketch was not saved.");
      // the part and its sketch are saved without the DXF file: say why it failed and carry on
      if (!dxf.ok) toast.warning(`Saved, but the DXF file was not attached: ${((await dxf.json().catch(() => null)) as { error?: string } | null)?.error ?? `server error ${dxf.status}`}`, { duration: 15000 });
      toast.success(`${existing ? "Part updated" : "Part added"} — ${name.trim()}`);
      onAdded();
    } catch {
      toast.error("The part could not be saved. Check the Part List before trying again.");
    } finally {
      setBusy(false);
    }
  }

  const field = (label: string, value: string, set: (v: string) => void, type = "text", disabled = false) => (
    <label className="space-y-1 text-xs">{label}<Input type={type} disabled={disabled} value={value} onChange={(e) => set(e.target.value)} /></label>
  );
  return (
    <div className="space-y-2 border-t border-border pt-3">
      <div className="grid gap-2 sm:grid-cols-4">
        {field("Part name", name, setName)}
        {field("Thickness (mm)", thk, setThk, "number")}
        {field(lockedQty ? "Quantity (set by the assembly)" : "Quantity", qty, setQty, "number", lockedQty)}
        {field("Material", material, setMaterial)}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs text-muted-foreground">{problem || (shape ? `${shape.extentXMm} × ${shape.extentYMm} mm, ${shape.areaM2.toFixed(4)} m²` : "")}</span>
        <Button type="button" disabled={!!problem || busy} onClick={add}>{busy ? "Saving…" : existing ? "Save drawing" : "Add Part"}</Button>
      </div>
    </div>
  );
}
