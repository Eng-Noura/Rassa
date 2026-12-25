// Part List -> nests. The Part List is the single source of a part's name, specs and quantity. A nest row that was sent
// from the Part List carries the part's id (`partId`); that id is the whole link (rules: src/server/calc/nest-link.ts).
//
//   part edited   -> its rows show the new values (stored after the edit, and overlaid on every read)
//   part deleted  -> its rows leave the nests
//
// Nothing here writes to the Part List: a change or removal made inside a nest stays in the nest.

import { overlayRows, removeRows, takeRemovedIds, type LinkedSpec } from "@/server/calc/nest-link";
import type { NestKind } from "@/server/calc/nest-sync";
import { mutateWorkspace } from "./nesting-workspace.service";
import { findLegacyParts } from "./part-store";
import { prisma } from "@/server/db/client";

const KINDS: NestKind[] = ["2D", "1D"];

async function loadSpecs(projectId: string): Promise<LinkedSpec[]> {
  const [parts, drawings] = await Promise.all([
    findLegacyParts({ drawing: { projectId } }),
    prisma.takeoffDrawing.findMany({ where: { projectId }, select: { id: true, drawingNumber: true } }),
  ]);
  const drawingNumber = new Map(drawings.map((d) => [d.id, d.drawingNumber]));
  return parts.map((p) => ({
    id: p.id, description: p.description, material: p.material, thicknessMm: p.thicknessMm, partType: p.partType, geometry: p.geometry, qty: p.qty,
    groupId: p.groupId, drawingNumber: drawingNumber.get(p.drawingId) ?? "", itemNo: p.itemNo, nestKind: null, nestPartId: null,
  }));
}

/** What /api/nesting/workspace returns for a project nest: the stored snapshot with the Part List's values. */
export async function overlayForRead(projectId: string, kind: NestKind, data: unknown): Promise<unknown> {
  try {
    return overlayRows(data, kind, await loadSpecs(projectId)).data;
  } catch (e) {
    console.error("[nest-link] overlay failed — returning the stored nest", e);
    return data;
  }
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

/** Takes the rows of deleted parts out of both nests (and the now stale results with them). Best effort. */
export async function removePartsFromNests(projectId: string, userId: string, partIds: string[]): Promise<void> {
  if (!partIds.length) return;
  try {
    for (const kind of KINDS) {
      await mutateWorkspace(projectId, kind, userId, (d) => {
        const r = removeRows(d, kind, [], partIds);
        return r.removed.length ? r.data : null;
      });
    }
  } catch (e) {
    console.error("[nest-link] removing parts from the nests failed", e);
  }
}

/** Splits the explicit removals off a nest snapshot that is about to be saved. */
export const splitRemovals = takeRemovedIds;
