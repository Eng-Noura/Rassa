"use client";
// The branch inside Add Part: its sizes, the flat patterns, and adding them to the Part List as plates with DXF.
import * as React from "react";
import { Loader2, Plus } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { branchPieces, branchProblem } from "@/lib/develop/branch";
import { drawnPlate } from "@/lib/sketch/plate";
import { loopsToDxf } from "@/server/calc/dxf-out";
import { computeTakeoffPart } from "@/server/calc/takeoff";
import { DevelopmentPreview } from "./development-preview";

export const emptyBranch = { name: "Branch", angle: "90", offset: "0", od: "", thk: "", branchOd: "", branchThk: "", length: "", mainLength: "", qty: "1", material: "" };
export type BranchForm = typeof emptyBranch;

export function BranchPanel({ form, onChange, drawingId, nextItemNo, onAdded }: {
  form: BranchForm;
  onChange: (form: BranchForm) => void;
  drawingId: string;
  nextItemNo: number;
  onAdded: () => void;
}) {
  const [busy, setBusy] = React.useState(false);
  const num = (v: string) => Number(v.replace(",", "."));
  const spec = { od: num(form.od), thk: num(form.thk), branchOd: num(form.branchOd), branchThk: num(form.branchThk), length: num(form.length), mainLength: num(form.mainLength), angle: num(form.angle), offset: num(form.offset) };
  const qty = Number(form.qty);
  const problem = branchProblem(spec) || (!form.name.trim() ? "Enter the name." : !(Number.isInteger(qty) && qty > 0) ? "Enter the quantity." : "");
  const pieces = branchPieces(spec).map((p) => {
    const points = (l: [number, number][]) => l.map(([x, y]) => ({ x, y }));
    const geometry = drawnPlate({ outline: points(p.outline), holes: p.holes.map(points), extentXMm: p.w, extentYMm: p.h, areaM2: p.areaM2 });
    const sums = computeTakeoffPart({ partType: "PLATE", geometry, qty: qty > 0 ? qty : 1, thicknessMm: p.thk, paintSides: 2, areaFormula: null, buyWeightKg: null });
    return { ...p, geometry, sums, title: p.name === "branch" ? "Branch pipe" : "Main pipe with hole" };
  });

  async function add() {
    if (problem) return;
    setBusy(true);
    let added = 0;
    const noDxf: string[] = [];
    try {
      for (const p of pieces) {
        const name = `${form.name.trim()} - ${p.title}`;
        const res = await fetch("/api/takeoff/parts", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ drawingId, itemNo: nextItemNo + added, description: name, material: form.material.trim() || null, qty, partType: "PLATE", thicknessMm: p.thk, geometry: p.geometry, areaFormula: null }),
        });
        if (!res.ok) break;
        const { id } = (await res.json()) as { id: string };
        added++;
        const file = new FormData();
        file.append("file", new File([loopsToDxf(p.outline, p.holes)], `${name.replace(/[\\/:*?"<>|]+/g, "-")}.dxf`, { type: "application/dxf" }));
        const dxf = await fetch(`/api/takeoff/parts/${id}/dxf`, { method: "POST", body: file }).catch(() => null);
        if (!dxf?.ok) noDxf.push(name);
      }
    } catch {
      // reported below by how many were added
    }
    setBusy(false);
    if (noDxf.length) toast.warning(`Added without a DXF: ${noDxf.join(", ")}`);
    if (added === pieces.length) toast.success(`${added} part${added > 1 ? "s" : ""} added`);
    else toast.error(`Only ${added} of ${pieces.length} parts were added. Check the Part List before trying again.`);
    if (added) onAdded(); // a second press must not add the saved ones twice
  }

  const field = (label: string, k: keyof BranchForm, type = "number") => (
    <label className="flex flex-col gap-1 text-xs text-muted-foreground">
      {label}
      <Input type={type} value={form[k]} onChange={(e) => onChange({ ...form, [k]: e.target.value })} />
    </label>
  );

  return (
    <div className="space-y-3">
      <h3 className="text-sm font-semibold">Branch on a main pipe</h3>
      <div className="grid grid-cols-2 gap-2">
        {field("Main pipe outside Ø (mm)", "od")}{field("Main wall (mm)", "thk")}
        {field("Branch outside Ø (mm)", "branchOd")}{field("Branch wall (mm)", "branchThk")}
        {field("Branch angle to the main (°)", "angle")}{field("Branch length (mm), shortest side", "length")}{field("Main pipe length (mm), optional", "mainLength")}
        {field("Name", "name", "text")}{field("Quantity", "qty")}
        {field("Offset from the main centre (mm)", "offset")}{field("Material", "material", "text")}
      </div>
      {pieces.map((p) => (
        <section key={p.name} className="rounded-lg border border-border p-2">
          <p className="text-xs font-medium">{p.title}</p>
          <DevelopmentPreview geo={{ outer: p.outline, holes: p.holes }} />
          {p.seamDeg !== undefined && spec.offset !== 0 && <p className="text-center text-xs text-muted-foreground">Seam {p.seamDeg}° anticlockwise from the line facing along the main, looking onto the branch end. Roll with the drawn face out.</p>}
          <p className="text-center text-xs text-muted-foreground">Total area {p.sums.totalArea.toFixed(3)} m², weight {p.sums.weightKg.toFixed(1)} kg</p>
        </section>
      ))}
      <p className="text-xs text-muted-foreground">{problem || "Patterns are on the mean diameter, with no weld, bevel or root gap allowance."}</p>
      <Button type="button" className="w-full" disabled={!!problem || busy} onClick={() => void add()}>
        {busy ? <Loader2 className="animate-spin" /> : <Plus />} Add to Part List
      </Button>
    </div>
  );
}
