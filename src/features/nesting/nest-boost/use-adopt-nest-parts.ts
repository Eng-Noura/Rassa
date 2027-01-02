"use client";
import * as React from "react";
import { toast } from "sonner";
import { nestPartDescription, nestPartToDxf, parseNestParts } from "@/features/takeoff/nest-parts";
import type { TakeoffDrawingRow, TakeoffPartRow } from "@/features/takeoff/types";
import { partRev } from "../part-rev";
import type { Group } from "./engine";

const DRAWING = "NESTING";

const drawingsOf = async (projectId: string): Promise<TakeoffDrawingRow[]> => {
  const res = await fetch(`/api/takeoff/drawings?projectId=${projectId}`, { cache: "no-store" });
  if (!res.ok) throw new Error("drawings");
  return res.json();
};

/**
 * Every part made inside the 2D nest gets its own Part List part (drawing NESTING) and is linked to it.
 * A row waits until it has a thickness (the Part List needs one). A segmented part is added once, as its original; its pieces are not.
 */
export function useAdoptNestParts(opts: {
  projectId: string;
  groups: Group[];
  ready: () => boolean;
  link: (groupId: number, patch: Pick<Group, "partId" | "partRev" | "name">) => void;
}) {
  const latest = React.useRef(opts);
  React.useEffect(() => { latest.current = opts; });
  const busy = React.useRef(false);
  const failed = React.useRef(new Set<string>());
  const [again, setAgain] = React.useState(0);
  const keyOf = (g: Group) => `${latest.current.projectId}:${g.id}:${g.name}:${g.th}`;
  const waiting = (g: Group) => !g.partId && g.seg?.role !== "child" && g.th > 0 && g.qty > 0 && !failed.current.has(keyOf(g));
  const pending = opts.groups.filter(waiting).map(keyOf).join("|");

  React.useEffect(() => {
    if (!pending || !opts.projectId) return;
    const timer = setTimeout(async () => {
      const { projectId } = latest.current;
      const g = latest.current.groups.find(waiting);
      if (busy.current || !g || !latest.current.ready()) { setAgain((n) => n + 1); return; }
      busy.current = true;
      const key = keyOf(g);
      try {
        const [shape] = parseNestParts({ groups: [g] });
        if (!shape) throw new Error("outline");
        let drawings = await drawingsOf(projectId);
        let drawing = drawings.find((d) => d.drawingNumber.toUpperCase() === DRAWING);
        if (!drawing) {
          const res = await fetch("/api/takeoff/drawings", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ projectId, drawingNumber: DRAWING, title: "Parts from 2D Nesting", weightFromDwg: null }) });
          if (!res.ok) throw new Error("drawing");
          drawing = { ...(await res.json()), parts: [] } as TakeoffDrawingRow;
        }
        const name = g.name.trim() || nestPartDescription(shape);
        // a part added earlier whose link was lost (the tab closed before the save) is taken again, not made twice
        const used = new Set(latest.current.groups.map((x) => x.partId));
        let id = drawing.parts.find((p: TakeoffPartRow) => p.description === name && p.thicknessMm === g.th && !used.has(p.id))?.id;
        if (!id) {
          const cut = (shape.w * shape.h - shape.area) / 1e6;
          const res = await fetch("/api/takeoff/parts", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              drawingId: drawing.id, itemNo: drawing.parts.reduce((m, p) => Math.max(m, p.itemNo), 0) + 1, description: name,
              material: g.material.trim() || null, side: null, qty: Math.round(g.qty), paintSides: 2, buyWeightKg: null, posNo: null, remark: null,
              partType: "PLATE", thicknessMm: g.th, geometry: { width: shape.h / 1000, length: shape.w / 1000, cutoffFormula: cut > 1e-6 ? cut.toFixed(6) : null }, areaFormula: null,
            }),
          });
          if (!res.ok) throw new Error("part");
          id = ((await res.json()) as { id: string }).id;
          const body = new FormData();
          body.append("file", new File([nestPartToDxf(shape)], `${name.replace(/[\\/:*?"<>|]+/g, "-")}.dxf`, { type: "application/dxf" }));
          if (!(await fetch(`/api/takeoff/parts/${id}/dxf`, { method: "POST", body })).ok) toast.warning(`"${name}" was added to the Part List without its DXF.`);
        }
        drawings = await drawingsOf(projectId);
        const part = drawings.flatMap((d) => d.parts).find((p) => p.id === id);
        if (!part) throw new Error("read");
        if (latest.current.projectId === projectId) latest.current.link(g.id, { partId: part.id, partRev: partRev(part), name: part.description });
      } catch {
        failed.current.add(key);
        toast.error(`"${g.name}" could not be added to the Part List`);
      } finally {
        busy.current = false;
        setAgain((n) => n + 1);
      }
    }, 1200);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pending, opts.projectId, again]);
}
