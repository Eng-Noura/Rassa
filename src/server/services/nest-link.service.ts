// Part List -> nests. The Part List is the single source of a part's name, specs and quantity. A nest row that was sent
// from the Part List carries the part's id (`partId`); that id is the whole link (rules: src/server/calc/nest-link.ts).
//
//   part edited or deleted -> the nests and their results are cleared, and the parts are read again from the Part List
//
// Nothing here writes to the Part List: a change or removal made inside a nest stays in the nest.

import { clearNest, dropLabelPrefix, dropStaleRows, isPlaced, overlayRows, takeRemovedIds, type LinkedSpec } from "@/server/calc/nest-link";
import type { NestKind } from "@/server/calc/nest-sync";
import { mutateWorkspace } from "./nesting-workspace.service";
import { findLegacyParts } from "./part-store";
import { partRev } from "@/features/nesting/part-rev";
import { prisma } from "@/server/db/client";

const KINDS: NestKind[] = ["2D", "1D"];

export async function loadSpecs(projectId: string): Promise<LinkedSpec[]> {
  const [parts, drawings] = await Promise.all([
    findLegacyParts({ projectId }),
    prisma.takeoffDrawing.findMany({ where: { projectId }, select: { id: true, drawingNumber: true } }),
  ]);
  const drawingNumber = new Map(drawings.map((d) => [d.id, d.drawingNumber]));
  return parts.map((p) => ({
    id: p.id, description: p.description, material: p.material, thicknessMm: p.thicknessMm, partType: p.partType, geometry: p.geometry, qty: p.qty,
    groupId: p.groupId, drawingNumber: (p.drawingId ? drawingNumber.get(p.drawingId) : null) ?? "", itemNo: p.itemNo, nestKind: null, nestPartId: null,
  }));
}

/** The snapshot without anything the Part List no longer says; `dropped` tells an open tab to read the nest again. */
export async function onlyCurrent(projectId: string, kind: NestKind, data: unknown): Promise<{ data: unknown; dropped: boolean }> {
  const [parts, specs] = await Promise.all([findLegacyParts({ projectId }), loadSpecs(projectId)]);
  const revs = new Map(parts.map((p) => [p.id, partRev(p)]));
  const clean = dropStaleRows(data, kind, revs);
  return { data: dropLabelPrefix(clean ?? data, specs), dropped: clean !== null };
}

/** Writes the Part List's values into the saved nests. A failure never fails the edit that triggered it. */
export async function pushSpecsToNestSafe(projectId: string, userId: string): Promise<void> {
  try {
    const specs = await loadSpecs(projectId);
    for (const kind of KINDS) {
      await mutateWorkspace(projectId, kind, userId, (d) => {
        const r = overlayRows(d, kind, specs);
        return r.changed ? r.data : null;
      });
    }
  } catch (e) {
    console.error("[nest-link] push to nest failed", e);
  }
}

/** After a part is edited or deleted: both nests and their results are cleared (see clearNest). Best effort. */
export async function resetNests(projectId: string, userId: string): Promise<void> {
  try {
    for (const kind of KINDS) await mutateWorkspace(projectId, kind, userId, (d) => clearNest(d, kind));
  } catch (e) {
    console.error("[nest-link] clearing the nests failed", e);
  }
}

/**
 * After a part's outline file changed: the nests are cleared only if the part is actually in one of them. A part that is
 * on no sheet (usually one just added) leaves the placements alone; `onlyCurrent` re-reads its row. When in doubt, clear.
 */
export async function resetNestsIfPlaced(projectId: string, partId: string, userId: string): Promise<void> {
  let used = false;
  try {
    for (const kind of KINDS) {
      await mutateWorkspace(projectId, kind, userId, (data) => {
        const rows = (data as Record<string, unknown> | null)?.[kind === "2D" ? "groups" : "pieces"];
        const ids = Array.isArray(rows) ? (rows as { id?: unknown; partId?: unknown }[]).filter((r) => r?.partId === partId) : [];
        if (ids.length && (kind === "1D" || isPlaced(data, ids.flatMap((r) => (typeof r.id === "number" ? [r.id] : []))))) used = true;
        return null; // only looking
      });
    }
  } catch (e) {
    console.error("[nest-link] reading the nests failed", e);
    used = true;
  }
  if (used) await resetNests(projectId, userId);
}

/** Splits the explicit removals off a nest snapshot that is about to be saved. */
export const splitRemovals = takeRemovedIds;
