"use client";
// The branch inside Add Part: its sizes, the flat patterns, and adding them to the Part List as plates with DXF.
import * as React from "react";
import { Loader2, Plus } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { branchModel, branchPieces, branchProblem } from "@/lib/develop/branch";
import { drawnPlate } from "@/lib/sketch/plate";
import { loopsToDxf } from "@/server/calc/dxf-out";
import { computeTakeoffPart } from "@/server/calc/takeoff";
import { DevelopmentPreview } from "./development-preview";
import { BranchView } from "./branch-view";

export const emptyBranch = { name: "Branch", angle: "90", offset: "0", od: "", thk: "", branchOd: "", branchThk: "", length: "", mainLength: "", qty: "1", material: "", branchMaterial: "", position: "", connection: "saddle" };
export type BranchForm = typeof emptyBranch;

export function BranchPanel({ form, onChange, drawingId, nextItemNo, onAdded }: {
  form: BranchForm;
  onChange: (form: BranchForm) => void;
  drawingId: string;
  nextItemNo: number;
  onAdded: () => void;
}) {
  const [busy, setBusy] = React.useState(false);
  const [show, setShow] = React.useState<"3d" | "2d">("3d");
  const num = (v: string) => Number(v.replace(",", "."));
  const spec = { od: num(form.od), thk: num(form.thk), branchOd: num(form.branchOd), branchThk: num(form.branchThk), length: num(form.length), mainLength: num(form.mainLength), angle: num(form.angle), offset: num(form.offset), position: num(form.position), setIn: form.connection === "in" };
  const qty = Number(form.qty);
  const problem = branchProblem(spec) || (!form.name.trim() ? "Enter the name." : !(Number.isInteger(qty) && qty > 0) ? "Enter the quantity." : "");
  const pieces = branchPieces(spec).map((p) => {
    const points = (l: [number, number][]) => l.map(([x, y]) => ({ x, y }));
    const geometry = drawnPlate({ outline: points(p.outline), holes: p.holes.map(points), extentXMm: p.w, extentYMm: p.h, areaM2: p.areaM2 });
    const sums = computeTakeoffPart({ partType: "PLATE", geometry, qty: qty > 0 ? qty : 1, thicknessMm: p.thk, paintSides: 2, areaFormula: null, buyWeightKg: null });
    return { ...p, geometry, sums, title: p.name === "branch" ? "Branch pipe" : "Main pipe with hole" };
  });

  const model = branchModel(spec);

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
          body: JSON.stringify({ drawingId, itemNo: nextItemNo + added, description: name, material: (p.name === "branch" && form.branchMaterial.trim()) || form.material.trim() || null, qty, partType: "PLATE", thicknessMm: p.thk, geometry: p.geometry, areaFormula: null }),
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
      <Input id={`br-${k}`} type={type} value={form[k]} onChange={(e) => onChange({ ...form, [k]: e.target.value })} />
    </label>
  );

  const group = (title: string, children: React.ReactNode) => (
    <fieldset className="grid grid-cols-2 items-end gap-2 rounded-lg border border-border p-2">
      <legend className="px-1 text-sm font-semibold">{title}</legend>
      {children}
    </fieldset>
  );

  return (
    <div className="space-y-3">
      <div className="flex gap-1">
        {(["3d", "2d"] as const).map((v) => <Button key={v} type="button" size="sm" variant={show === v ? "default" : "outline"} aria-pressed={show === v} onClick={() => setShow(v)}>{v === "3d" ? "3D model" : "2D patterns"}</Button>)}
      </div>
      {show === "3d" && (model.faces.length
        ? <BranchView faces={model.faces} dims={model.dims} onDim={(id) => document.getElementById(`br-${id}`)?.focus()} />
        : <p className="rounded-lg border border-border py-10 text-center text-xs text-muted-foreground">{problem}</p>)}
      {show === "2d" && <>
      {pieces.map((p) => (
        <section key={p.name} className="rounded-lg border border-border p-2">
          <p className="text-xs font-medium">{p.title}</p>
          <DevelopmentPreview geo={{ outer: p.outline, holes: p.holes }} />
          {p.seamDeg !== undefined && spec.offset !== 0 && <p className="text-center text-xs text-muted-foreground">Seam {p.seamDeg}° anticlockwise from the line facing along the main, looking onto the branch end. Roll with the drawn face out.</p>}
          <p className="text-center text-xs text-muted-foreground">Total area {p.sums.totalArea.toFixed(3)} m², weight {p.sums.weightKg.toFixed(1)} kg</p>
        </section>
      ))}
      </>}
      {group("Main pipe", <>{field("D1: outside Ø (mm)", "od")}{field("T1: wall (mm)", "thk")}{field("L1: length (mm), optional", "mainLength")}{field("Material", "material", "text")}</>)}
      {group("Branch pipe", <>{field("D2: outside Ø (mm)", "branchOd")}{field("T2: wall (mm)", "branchThk")}{field("L2: shortest length outside the main (mm)", "length")}{field("Material, if different", "branchMaterial", "text")}</>)}
      {group("Position and connection", <>
        {field("θ: angle between centrelines (°)", "angle")}{field("X: position from main start (mm), blank = centred", "position")}
        {field("Radial offset from centre (mm)", "offset")}
        <label className="flex flex-col gap-1 text-xs text-muted-foreground">
          Connection
          <select className="h-9 rounded-md border border-input bg-background px-2 text-sm text-foreground" value={form.connection} onChange={(e) => onChange({ ...form, connection: e.target.value })}>
            <option value="saddle">Saddle (sits on the main)</option>
            <option value="in">Penetrating (flush inside)</option>
          </select>
        </label>
      </>)}
      {group("General", <>{field("Part name", "name", "text")}{field("Quantity", "qty")}</>)}
      <p className="text-xs text-muted-foreground">{problem || "Patterns are on the mean diameter, with no weld, bevel or root gap allowance."}</p>
      <Button type="button" className="w-full" disabled={!!problem || busy} onClick={() => void add()}>
        {busy ? <Loader2 className="animate-spin" /> : <Plus />} Add to Part List
      </Button>
    </div>
  );
}
