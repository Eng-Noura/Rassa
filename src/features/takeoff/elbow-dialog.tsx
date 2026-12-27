"use client";
// Elbow templates: type the elbow, see every segment's flat pattern, add the segments to the Part List as plates.
import * as React from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { elbowGores, elbowProblem, type Gore } from "@/lib/develop/elbow";
import { addElbowParts, elbowPieces } from "./elbow-parts";

const size = (g: Gore) => {
  const x = g.outline.map((p) => p[0]), y = g.outline.map((p) => p[1]);
  return { w: Math.max(...x), h: Math.max(...y) };
};

export function ElbowDialog({ open, onOpenChange, onImported, prepareImport }: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  onImported: () => void;
  prepareImport: (scope: "2d") => Promise<{ target: (kind: "2D") => { drawingId: string; nextItemNo: () => number } } | null>;
}) {
  const [form, setForm] = React.useState({ name: "Elbow", od: "508", thk: "8", radius: "762", angle: "90", gores: "4", qty: "1", material: "Steel" });
  const [busy, setBusy] = React.useState(false);
  const spec = { od: Number(form.od), thk: Number(form.thk), radius: Number(form.radius), angle: Number(form.angle), gores: Number(form.gores) };
  const problem = elbowProblem(spec) || (!form.name.trim() ? "Enter the name." : !(Number.isInteger(Number(form.qty)) && Number(form.qty) > 0) ? "Enter the quantity." : "");
  const gores = elbowProblem(spec) ? [] : elbowGores(spec);

  async function add() {
    const plan = await prepareImport("2d");
    if (!plan) return;
    const target = plan.target("2D");
    setBusy(true);
    const { added: done, noDxf } = await addElbowParts(elbowPieces(spec), { drawingId: target.drawingId, nextItemNo: target.nextItemNo, name: form.name, thk: spec.thk, qty: Number(form.qty), material: form.material });
    if (noDxf.length) toast.warning(`Added without a DXF: ${noDxf.join(", ")}`);
    setBusy(false);
    if (done) onImported();
    if (done === gores.length) { toast.success(`${done} elbow segments added`); onOpenChange(false); }
    else toast.error(`Only ${done} of ${gores.length} segments were added. Check the Part List before trying again.`);
  }

  const field = (key: keyof typeof form, label: string) => (
    <label className="space-y-1 text-xs">{label}<Input value={form[key]} onChange={(e) => setForm({ ...form, [key]: e.target.value })} /></label>
  );

  return (
    <Dialog open={open} onOpenChange={(v) => !busy && onOpenChange(v)}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-4xl">
        <DialogHeader>
          <DialogTitle>Round segmented elbow</DialogTitle>
          <DialogDescription>Sizes in mm. Patterns are developed on the mean diameter, without bevel, root gap or straight ends.</DialogDescription>
        </DialogHeader>
        <div className="grid gap-2 sm:grid-cols-4">
          {field("name", "Name")}{field("od", "Outside diameter")}{field("thk", "Thickness")}{field("radius", "Bend radius (centre line)")}
          {field("angle", "Bend angle (°)")}{field("gores", "Segments (with the 2 ends)")}{field("qty", "Elbows")}{field("material", "Material")}
        </div>
        <div className="grid gap-2 sm:grid-cols-2">
          {gores.map((g) => {
            const { w, h } = size(g);
            return (
              <figure key={g.name} className="rounded-md border border-border p-2 text-xs">
                <figcaption className="mb-1">{g.name} · {g.kind} · seam at {g.seam} · {Math.round(w)} × {Math.round(h)} mm</figcaption>
                <svg viewBox={`0 0 ${w} ${h}`} className="h-24 w-full">
                  <polygon points={g.outline.map(([x, y]) => `${x},${h - y}`).join(" ")} fill="#3b82f6" fillOpacity={0.35} stroke="#3b82f6" vectorEffect="non-scaling-stroke" />
                </svg>
              </figure>
            );
          })}
        </div>
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs text-destructive">{problem}</span>
          <Button disabled={!!problem || busy} onClick={add}>{busy ? "Adding…" : `Add ${gores.length} segments to Part List`}</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
