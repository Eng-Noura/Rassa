"use client";
import * as React from "react";
import { toast } from "sonner";
import { ActivityDialog } from "@/features/takeoff/activity-dialog";
import { PartDetailsPanel } from "@/features/takeoff/part-details-panel";
import type { Lookups } from "@/features/takeoff/part-table-model";
import type { TakeoffDrawingRow } from "@/features/takeoff/types";

/** The Part List's own "Part Details" panel, shown as a popup over the nest. */
export function NestPartPopup({ projectId, partId, onClose, onEdit, onChanged }: {
  projectId: string;
  partId: string;
  onClose: () => void;
  onEdit: (partId: string) => void;
  /** a part was changed or deleted: the nest is read again */
  onChanged: () => void;
}) {
  const [drawings, setDrawings] = React.useState<TakeoffDrawingRow[]>([]);
  const [look, setLook] = React.useState<Lookups>({ asm: new Map(), scope: new Map(), wo: new Map() });
  const [history, setHistory] = React.useState(false);
  const [uploading, setUploading] = React.useState(false);
  const file = React.useRef<HTMLInputElement>(null);

  const load = React.useCallback(async () => {
    const [d, g] = await Promise.all([
      fetch(`/api/takeoff/drawings?projectId=${projectId}`, { cache: "no-store" }).then((r) => (r.ok ? r.json() : [])),
      fetch(`/api/part-groupings?projectId=${projectId}`).then((r) => (r.ok ? r.json() : null)),
    ]);
    setDrawings(d);
    const map = (list: { id: string }[] | undefined) => new Map((list ?? []).map((x) => [x.id, x])) as never;
    setLook({ asm: map(g?.assemblies), scope: map(g?.scopes), wo: map(g?.workOrders) });
  }, [projectId]);
  React.useEffect(() => { void load(); }, [load]);

  const drawing = drawings.find((d) => d.parts.some((p) => p.id === partId));
  const part = drawing?.parts.find((p) => p.id === partId);
  const row = drawing && part ? { part, drawingId: drawing.id, drawingNumber: drawing.drawingNumber, drawingTitle: drawing.title } : null;

  async function dxf(init: RequestInit) {
    setUploading(true);
    const res = await fetch(`/api/takeoff/parts/${partId}/dxf`, init).catch(() => null);
    setUploading(false);
    if (!res?.ok) { toast.error("The DXF could not be changed"); return; }
    await load();
    onChanged();
  }
  async function remove() {
    if (!window.confirm("Delete this part from the Part List and the nest? The nest layout is cleared.")) return;
    const res = await fetch(`/api/takeoff/parts/${partId}`, { method: "DELETE" }).catch(() => null);
    if (!res?.ok) { toast.error("Failed to delete item"); return; }
    onClose();
    onChanged();
  }

  return (
    <>
      <PartDetailsPanel
        popup open onClose={onClose} row={row} look={look} canCreate canDelete nestable={false} uploading={uploading}
        onEdit={() => { onClose(); onEdit(partId); }} onDelete={() => void remove()} onHistory={() => setHistory(true)} onSendToNesting={() => {}}
        onUploadDxf={() => file.current?.click()} onRemoveDxf={() => void dxf({ method: "DELETE" })}
      />
      <input
        ref={file} type="file" accept=".dxf" className="hidden"
        onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (!f) return; const body = new FormData(); body.append("file", f); void dxf({ method: "POST", body }); }}
      />
      {history && <ActivityDialog open onOpenChange={(v) => !v && setHistory(false)} projectId={projectId} partId={partId} title={`History — ${part?.description ?? ""}`} />}
    </>
  );
}
