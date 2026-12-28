"use client";
import * as React from "react";
import { FileUp } from "lucide-react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { parseDXF, type Group } from "@/features/nesting/nest-boost/engine";
import { ImportReviewDialog } from "@/features/nesting/nest-boost/components/import-review-dialog";
import { applyImportEdits } from "@/features/nesting/nest-boost/import-preview";
import type { ImportEdit, ImportPreview } from "@/features/nesting/nest-boost/import-types";
import { loopsToDxf } from "@/server/calc/dxf-out";
import { drawnPlate } from "@/lib/sketch/plate";
import { partListPreview } from "./dxf-review";

// The same import as 2D Nesting (drop the files, review, add); the parts are saved to the Part List.
export function DxfImportDialog({
  open, onOpenChange, onImported, prepareImport,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  onImported: () => void;
  /** Called when Add is pressed: asks "replace or add?" when needed and says which drawing the plates go to. null = cancelled. */
  prepareImport: (scope: "2d") => Promise<{ target: (kind: "2D") => { drawingId: string; nextItemNo: () => number } } | null>;
}) {
  const [pending, setPending] = React.useState<ImportPreview | null>(null);
  const [edits, setEdits] = React.useState<Record<number, ImportEdit>>({});
  const [bulk, setBulk] = React.useState<ImportEdit>({ th: "", material: "", qty: "" });
  const [busy, setBusy] = React.useState(false);
  const [units, setUnits] = React.useState("1");
  const [dragOver, setDragOver] = React.useState(false);
  const names = React.useRef(new Map<number, string>());
  const inputRef = React.useRef<HTMLInputElement | null>(null);

  async function addFiles(list: FileList | File[]) {
    const files = [...list].filter((f) => f.name.toLowerCase().endsWith(".dxf"));
    if (files.length === 0) { toast.error("Only .dxf files are accepted"); return; }
    try {
      const parsed: ImportPreview["files"] = [];
      for (const f of files) parsed.push({ f, r: parseDXF(await f.text()) });
      const built = partListPreview(parsed, Number(units));
      names.current = built.names;
      setEdits({});
      setBulk({ th: "", material: "", qty: "" });
      setPending(built.preview);
    } catch {
      toast.error("Could not read the file(s)");
    }
  }

  async function save(g: Group, drawingId: string, itemNo: number) {
    const description = names.current.get(g.id) ?? g.name;
    const shape = {
      outline: g.outer.map(([x, y]) => ({ x, y })), holes: g.holes.map((h) => h.map(([x, y]) => ({ x, y }))),
      extentXMm: g.w, extentYMm: g.h, areaM2: g.area / 1e6,
    };
    const res = await fetch("/api/takeoff/parts", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        drawingId, itemNo, description, material: g.material.trim() || "Steel", side: "EXTERNAL",
        qty: g.qty, paintSides: 2, partType: "PLATE", thicknessMm: g.th, geometry: drawnPlate(shape), areaFormula: null,
      }),
    });
    if (!res.ok) throw new Error("Failed to add the part");
    const { id } = (await res.json()) as { id: string };
    // the part is saved from here on: a failed DXF upload is a warning, never a second copy on retry
    try {
      const form = new FormData();
      form.append("file", new File([loopsToDxf(g.outer, g.holes)], `${description.replace(/[\\/:*?"<>|]+/g, "-")}.dxf`, { type: "application/dxf" }));
      const dxf = await fetch(`/api/takeoff/parts/${id}/dxf`, { method: "POST", body: form });
      return dxf.ok ? "" : `${dxf.status} ${(await dxf.text()).slice(0, 200)}`;
    } catch {
      return "connection lost";
    }
  }

  async function confirmImport() {
    if (!pending || busy) return;
    setBusy(true);
    const groups = applyImportEdits(pending.rows.map((x) => x.g), pending.rows, edits).groups;
    const plan = await prepareImport("2d");
    if (!plan) { setBusy(false); return; } // cancelled: the review popup stays open
    const target = plan.target("2D");
    const failed: Group[] = [];
    let noDxf = "";
    for (const g of groups) {
      try {
        noDxf = (await save(g, target.drawingId, target.nextItemNo())) || noDxf;
      } catch {
        failed.push(g);
      }
    }
    setBusy(false);
    const ok = groups.length - failed.length;
    if (noDxf) toast.warning(`Some parts were added without their DXF: ${noDxf}`, { duration: 20000 });
    if (ok) { toast.success(`${ok} part(s) imported`); onImported(); }
    if (failed.length) {
      // only what was not saved stays in the popup, so pressing Add again does not duplicate anything
      setEdits({});
      setPending({ ...pending, rows: failed.map((g) => ({ g, file: g.name, status: "new", add: g.qty })) });
      toast.error(`${failed.length} part(s) could not be imported — press Add to try them again`);
    } else { setPending(null); onOpenChange(false); }
  }

  return (
    <>
      <Dialog open={open && !pending} onOpenChange={onOpenChange}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Import parts</DialogTitle>
            <DialogDescription>DXF parts are plates. You review them before anything is added.</DialogDescription>
          </DialogHeader>
          <div
            onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
            onDragLeave={() => setDragOver(false)}
            onDrop={(e) => { e.preventDefault(); setDragOver(false); void addFiles(e.dataTransfer.files); }}
            onClick={() => inputRef.current?.click()}
            className={`flex cursor-pointer flex-col items-center gap-2 rounded-md border border-dashed px-4 py-8 text-sm text-muted-foreground transition-colors ${dragOver ? "border-primary bg-primary/5" : "border-border hover:bg-muted/30"}`}
          >
            <FileUp className="h-5 w-5" />
            Drop DXF files here or click
          </div>
          <input ref={inputRef} type="file" accept=".dxf" multiple className="hidden"
            onChange={(e) => { if (e.target.files) void addFiles(e.target.files); e.target.value = ""; }} />
          <label className="space-y-1 text-xs text-muted-foreground">
            Drawing units
            <select className="block w-full rounded-md border border-border bg-background px-2 py-1.5" value={units} onChange={(e) => setUnits(e.target.value)}>
              <option value="1">mm</option>
              <option value="25.4">inch</option>
            </select>
          </label>
        </DialogContent>
      </Dialog>
      <ImportReviewDialog
        requireThickness
        busy={busy}
        materialPlaceholder="Steel"
        fileImport={{
          pendingImport: open ? pending : null,
          setPendingImport: setPending,
          importEdits: edits, setImportEdits: setEdits,
          importBulk: bulk, setImportBulk: setBulk,
          confirmImport,
        }}
      />
    </>
  );
}
