"use client";
// The elbow inside Add Part: its sizes, the flat pattern of every segment, and adding them all to the Part List.
import * as React from "react";
import { Loader2, Plus } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { elbowProblem } from "@/lib/develop/elbow";
import { computeTakeoffPart } from "@/server/calc/takeoff";
import { DevelopmentPreview } from "./development-preview";
import { addElbowParts, elbowPieces } from "./elbow-parts";

export const emptyElbow = { name: "Elbow", od: "", thk: "", radius: "", angle: "90", gores: "4", qty: "1", material: "", side: "EXTERNAL", paintSides: "2", posNo: "", remark: "" };
export type ElbowForm = typeof emptyElbow;

const select = "h-9 rounded-md border border-input bg-background px-2 text-sm text-foreground";

export function ElbowPanel({ form, onChange, drawingId, nextItemNo, onCancel, onAdded }: {
  form: ElbowForm;
  onChange: (form: ElbowForm) => void;
  drawingId: string;
  nextItemNo: number;
  onCancel: () => void;
  onAdded: () => void;
}) {
  const [busy, setBusy] = React.useState(false);
  const set = (k: keyof ElbowForm, v: string) => onChange({ ...form, [k]: v });
  const { od, thk, radius, angle, gores, qty } = form;
  const spec = React.useMemo(() => ({ od: Number(od), thk: Number(thk), radius: Number(radius), angle: Number(angle), gores: Number(gores) }), [od, thk, radius, angle, gores]);
  const pieces = React.useMemo(() => elbowPieces(spec), [spec]);
  const count = Number(qty);
  const problem = elbowProblem(spec) || (!form.name.trim() ? "Enter the name." : !(Number.isInteger(count) && count > 0) ? "Enter the quantity." : "");
  const totals = pieces.reduce((t, g) => {
    const c = computeTakeoffPart({ partType: "PLATE", geometry: g.geometry, qty: count > 0 ? count : 1, thicknessMm: spec.thk, paintSides: Number(form.paintSides), areaFormula: null, buyWeightKg: null });
    return { area: t.area + c.totalArea, paint: t.paint + c.paintAreaSqm, weight: t.weight + c.weightKg };
  }, { area: 0, paint: 0, weight: 0 });

  async function add() {
    if (problem) return;
    setBusy(true);
    let itemNo = nextItemNo;
    const { added, noDxf } = await addElbowParts(pieces, {
      drawingId, nextItemNo: () => itemNo++, name: form.name, thk: spec.thk, qty: count, material: form.material,
      extra: { side: form.side, paintSides: Number(form.paintSides), posNo: form.posNo.trim() || null, remark: form.remark.trim() || null },
    });
    setBusy(false);
    if (noDxf.length) toast.warning(`Added without a DXF: ${noDxf.join(", ")}`);
    if (added === pieces.length) toast.success(`${added} elbow segments added`);
    else toast.error(`Only ${added} of ${pieces.length} segments were added. Check the Part List before trying again.`);
    // parts that were saved must show, and a second press must not add them twice
    if (added) onAdded();
  }

  const field = (label: string, k: keyof ElbowForm, type = "number") => (
    <label className="flex flex-col gap-1 text-xs text-muted-foreground">
      {label}
      <Input type={type} value={form[k]} onChange={(e) => set(k, e.target.value)} />
    </label>
  );

  return (
    <div className="min-w-0 space-y-3 lg:col-span-2">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
        {field("Outside Ø (mm)", "od")}
        {field("Thickness (mm)", "thk")}
        {field("Centre-line radius (mm)", "radius")}
        {field("Bend angle (°)", "angle")}
        {field("Segments", "gores")}
      </div>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
        {field("Name", "name", "text")}
        {field("Elbows (quantity)", "qty")}
        {field("Material", "material", "text")}
        <label className="flex flex-col gap-1 text-xs text-muted-foreground">
          Side
          <select className={select} value={form.side} onChange={(e) => set("side", e.target.value)}>
            <option value="EXTERNAL">External</option>
            <option value="INTERNAL">Internal</option>
            <option value="BOTH">Both</option>
          </select>
        </label>
        <label className="flex flex-col gap-1 text-xs text-muted-foreground">
          Paint
          <select className={select} value={form.paintSides} onChange={(e) => set("paintSides", e.target.value)}>
            <option value="1">1 side</option>
            <option value="2">2 sides</option>
          </select>
        </label>
      </div>
      <div className="grid grid-cols-3 gap-2">
        {field("Pos. no. (optional)", "posNo", "text")}
        <div className="col-span-2">{field("Remark (optional)", "remark", "text")}</div>
      </div>

      <section className="rounded-lg border border-border bg-secondary/30 p-3">
        <h3 className="text-xs font-medium">2D development, segment by segment</h3>
        {pieces.length ? (
          <ol className="mt-2 grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
            {pieces.map((g) => (
              <li key={g.name} className="rounded-md border border-border bg-background p-2">
                <p className="text-xs font-medium">{g.name}, {g.kind} segment</p>
                <DevelopmentPreview geo={{ outer: g.outline, holes: [] }} />
                <p className="text-center text-xs text-muted-foreground">Seam at {g.seam}, {g.areaM2.toFixed(3)} m²</p>
              </li>
            ))}
          </ol>
        ) : (
          <p className="py-8 text-center text-xs text-muted-foreground">{od || thk || radius ? problem : "Type the sizes to see each segment."}</p>
        )}
      </section>

      {pieces.length > 0 && (
        <dl className="grid grid-cols-3 gap-2 rounded-md border border-border bg-primary/5 p-3 text-xs">
          <div><dt className="text-muted-foreground">Total area</dt><dd className="font-semibold tabular-nums">{totals.area.toFixed(3)} m²</dd></div>
          <div><dt className="text-muted-foreground">Paint area</dt><dd className="font-semibold tabular-nums">{totals.paint.toFixed(3)} m²</dd></div>
          <div><dt className="text-muted-foreground">Weight</dt><dd className="font-semibold tabular-nums text-primary">{totals.weight.toFixed(1)} kg</dd></div>
        </dl>
      )}
      <p className="text-xs text-muted-foreground">Patterns are on the mean diameter, with no weld or bend allowance. Each segment is added as its own plate.</p>

      <div className="flex justify-end gap-2">
        <Button type="button" variant="secondary" onClick={onCancel}>Cancel</Button>
        <Button type="button" disabled={!!problem || busy} onClick={() => void add()}>
          {busy ? <Loader2 className="animate-spin" /> : <Plus />} {pieces.length ? `Add ${pieces.length} segments` : "Add segments"}
        </Button>
      </div>
    </div>
  );
}
