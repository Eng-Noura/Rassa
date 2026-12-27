"use client";
import * as React from "react";
import { toast } from "sonner";
import { AddPartDialog } from "@/features/takeoff/add-part-dialog";
import type { TakeoffDrawingRow } from "@/features/takeoff/types";

/**
 * Editing a Part List row from inside a nest: the SAME dialog and API as the Part List, so there is one write path.
 * `open(partId)` saves the nest first; after the save the nest is read again.
 */
export function useEditLinkedPart(projectId: string, autosave: React.RefObject<{ saveNow: () => Promise<boolean>; refresh: () => Promise<void> } | null>) {
  const [target, setTarget] = React.useState<{ drawing: TakeoffDrawingRow; partId: string } | null>(null);

  const open = async (partId: string) => {
    if (!(await autosave.current?.saveNow())) { toast.error("Your latest changes are not saved yet — try again"); return; }
    const res = await fetch(`/api/takeoff/drawings?projectId=${projectId}`, { cache: "no-store" }).catch(() => null);
    const drawings = res?.ok ? ((await res.json()) as TakeoffDrawingRow[]) : [];
    const drawing = drawings.find((d) => d.parts.some((p) => p.id === partId));
    if (drawing) setTarget({ drawing, partId });
    else toast.error("This part could not be read from the Part List");
  };

  const part = target?.drawing.parts.find((p) => p.id === target.partId);
  const dialog = target && part ? (
    <AddPartDialog
      open
      onOpenChange={(v) => !v && setTarget(null)}
      drawingId={target.drawing.id}
      editing={part}
      nextItemNo={part.itemNo}
      tab="2D"
      onSaved={() => void autosave.current?.refresh()}
    />
  ) : null;

  return { open: (partId: string) => void open(partId), dialog };
}
