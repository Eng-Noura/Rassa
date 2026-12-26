"use client";
// Turns a Fully Defined sketch into a plate of the Part List, through the same part and DXF routes as every other shape.
import * as React from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { derived } from "@/lib/geometry/exact-geometry";
import { loopsToDxf } from "@/server/calc/dxf-out";
import type { Sketch } from "@/lib/sketch/model";
import type { Solved } from "@/lib/sketch/solve";
import { canAddPart } from "@/lib/sketch/status";

const xy = (p: { x: number; y: number }): [number, number] => [p.x, p.y];

export interface DrawnState { sketch: Sketch; solved: Solved | null }

export function AddDrawnPart({ state, drawingId, nextItemNo, onAdded }: { state: DrawnState | null; drawingId: string; nextItemNo: number; onAdded: () => void }) {
  const [name, setName] = React.useState("");
  const [thk, setThk] = React.useState("");
  const [qty, setQty] = React.useState("1");
  const [material, setMaterial] = React.useState("");
  const [busy, setBusy] = React.useState(false);

  const profile = state?.solved?.profile;
  const shape = profile?.ok ? derived(profile.region) : null;
  const defined = !!state?.solved && canAddPart(state.solved.status);
  const problem = !shape || !defined ? "The sketch must be closed and Fully Defined." : !name.trim() ? "Enter the part name." : !(Number(thk) > 0) ? "Enter the thickness." : !(Number.isInteger(Number(qty)) && Number(qty) > 0) ? "Enter the quantity." : "";

  async function add() {
    if (problem || !shape || !state) return;
    setBusy(true);
    try {
      const length = shape.extentXMm / 1000, width = shape.extentYMm / 1000;
      const cut = Math.max(0, length * width - shape.areaM2);
      const res = await fetch("/api/takeoff/parts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          drawingId, itemNo: nextItemNo, description: name.trim(), material: material.trim() || null, qty: Number(qty),
          partType: "PLATE", thicknessMm: Number(thk), geometry: { length, width, cutoffFormula: cut > 1e-9 ? cut.toFixed(6) : null }, areaFormula: null,
        }),
      });
      if (!res.ok) { toast.error("Failed to add the part"); return; }
      const { id } = (await res.json()) as { id: string };
      const saved = await fetch(`/api/takeoff/parts/${id}/sketch`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(state.sketch) });
      const fd = new FormData();
      fd.append("file", new File([loopsToDxf(shape.outline.map(xy), shape.holes.map((h) => h.map(xy)))], `${name.trim().replace(/[\\/:*?"<>|]+/g, "-")}.dxf`, { type: "application/dxf" }));
      const dxf = await fetch(`/api/takeoff/parts/${id}/dxf`, { method: "POST", body: fd });
      if (!saved.ok) toast.warning("The part was added, but its sketch was not saved.");
      if (!dxf.ok) toast.warning("The part was added, but its DXF was not attached.");
      toast.success(`Part added — ${name.trim()}`);
      onAdded();
    } catch {
      toast.error("Failed to add the part. Check the Part List before trying again.");
    } finally {
      setBusy(false);
    }
  }

  const field = (label: string, value: string, set: (v: string) => void, type = "text") => (
    <label className="space-y-1 text-xs">{label}<Input type={type} value={value} onChange={(e) => set(e.target.value)} /></label>
  );
  return (
    <div className="space-y-2 border-t border-border pt-3">
      <div className="grid gap-2 sm:grid-cols-4">
        {field("Part name", name, setName)}
        {field("Thickness (mm)", thk, setThk, "number")}
        {field("Quantity", qty, setQty, "number")}
        {field("Material", material, setMaterial)}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs text-muted-foreground">{problem || (shape ? `${shape.extentXMm} × ${shape.extentYMm} mm, ${shape.areaM2.toFixed(4)} m²` : "")}</span>
        <Button type="button" disabled={!!problem || busy} onClick={add}>{busy ? "Adding…" : "Add Part"}</Button>
      </div>
    </div>
  );
}
