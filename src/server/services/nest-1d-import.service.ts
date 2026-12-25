// 1D nest -> Part List, by explicit user action only: the person picks pieces and each one becomes a Profile / Pipe part.
// Nothing here runs by itself and nothing is taken from a nest without being picked.
//
// The link is the same one every nest row has: `partId` (TakeoffPart.id), written on the nest piece after its part is
// created. A piece that points at a part of this project is never added again. Plates stay with the 2D tool, and a
// piece whose weight per metre or pipe size is not known is reported with the reason — nothing is guessed.

import { prisma } from "@/server/db/client";
import { takeoffPartSchema } from "@/server/validators/takeoff";
import { buildPartFromPiece, parseNestPieces, type NestPiece, type PartDraft, type PieceOverrides } from "@/features/takeoff/nest-1d-parts";
import { partRev } from "@/features/nesting/part-rev";
import { createPart } from "./takeoff.service";
import { getWorkspace, mutateWorkspace } from "./nesting-workspace.service";
import { findLegacyParts } from "./part-store";
import { logActivity } from "./activity-log.service";
import { pushSpecsToNestSafe } from "./nest-link.service";

/** One part as the manual dialog sends it: what the piece says, plus anything the person typed in. */
export interface Nest1DImportItem extends PieceOverrides {
  nestPartId?: number;
  name: string;
  profile: string;
  material: string;
  lengthMm: number;
  qty: number;
  partType: "FLAT_BAR" | "BAR" | "HOT_ROLLED" | "PIPE";
}
export interface Nest1DItemResult {
  index: number;
  ok: boolean;
  skipped?: boolean;
  error?: string;
  /** the part was saved, but its nest piece could not be linked to it */
  warning?: string;
}

/** The part of this project that the saved piece already points at, if it still exists. */
async function linkedPartId(projectId: string, pieceId: number): Promise<{ found: boolean; partId: string | null }> {
  const ws = await getWorkspace(projectId, "1D");
  const piece = ws ? parseNestPieces(ws.dataJson).find((p) => p.id === pieceId) : undefined;
  if (!piece) return { found: false, partId: null };
  if (!piece.partId) return { found: true, partId: null };
  const part = await prisma.takeoffPart.findFirst({ where: { id: piece.partId, drawing: { projectId } }, select: { id: true } });
  return { found: true, partId: part?.id ?? null };
}

/**
 * Points the saved piece at its new part, stamped like any row taken from the Part List. The part is also listed as
 * imported, so the 1D tool's automatic "Part List -> nest" does not add a second row for it.
 */
async function linkPiece(projectId: string, pieceId: number, partId: string, userId: string): Promise<boolean> {
  const [part] = await findLegacyParts({ id: partId });
  if (!part) return false;
  return mutateWorkspace(projectId, "1D", userId, (data) => {
    const d = data as { pieces?: Record<string, unknown>[]; importedIds?: unknown } | null;
    if (!d?.pieces?.some((p) => p.id === pieceId)) return null;
    const imported = Array.isArray(d.importedIds) ? d.importedIds : [];
    return {
      ...d,
      pieces: d.pieces.map((p) => (p.id === pieceId ? { ...p, partId, partRev: partRev(part) } : p)),
      importedIds: [...imported, partId],
    };
  });
}

/** Creates one part from a draft through the Part List service. */
async function createFromDraft(drawingId: string, draft: PartDraft, userId: string): Promise<{ ok: true; id: string } | { ok: false; error: string }> {
  const last = await prisma.takeoffPart.aggregate({ where: { drawingId }, _max: { itemNo: true } });
  const validated = takeoffPartSchema.safeParse({
    ...draft, drawingId, itemNo: (last._max.itemNo ?? 0) + 1, side: "EXTERNAL", paintSides: 2,
  });
  if (!validated.success) return { ok: false, error: validated.error.issues[0]?.message ?? "Invalid part data" };
  const created = await createPart(validated.data, userId);
  return { ok: true, id: created.id };
}

/** One picked piece: skipped when already linked, otherwise saved as a part and linked. */
async function importOne(drawingId: string, projectId: string, index: number, item: Nest1DImportItem, userId: string): Promise<Nest1DItemResult> {
  const piece: NestPiece = {
    id: item.nestPartId ?? -1, name: item.name, profile: item.profile, material: item.material,
    lengthMm: item.lengthMm, qty: item.qty, partType: item.partType, partId: null,
  };
  if (item.nestPartId !== undefined) {
    const current = await linkedPartId(projectId, item.nestPartId);
    if (!current.found) return { index, ok: false, error: "This piece is not in the saved 1D nest" };
    if (current.partId) return { index, ok: true, skipped: true };
  }
  const built = buildPartFromPiece(piece, { weightPerMeter: item.weightPerMeter, odMm: item.odMm, thicknessMm: item.thicknessMm });
  if (!built.ok) return { index, ok: false, error: built.reason };
  const made = await createFromDraft(drawingId, built.draft, userId);
  if (!made.ok) return { index, ok: false, error: made.error };
  if (item.nestPartId === undefined) return { index, ok: true };
  // the part is saved by now: a failed link is reported, and the part is never deleted behind the person's back
  const linked = await linkPiece(projectId, item.nestPartId, made.id, userId).catch(() => false);
  return linked ? { index, ok: true } : { index, ok: true, warning: "Saved to the Part List, but the nest piece could not be linked to it" };
}

/** The picked pieces (with any weight / size the person typed) into one drawing. */
export async function importNestPieces(drawingId: string, items: Nest1DImportItem[], userId: string): Promise<Nest1DItemResult[]> {
  const drawing = await prisma.takeoffDrawing.findUnique({ where: { id: drawingId }, select: { projectId: true } });
  if (!drawing) throw new Error("Drawing not found");
  const results: Nest1DItemResult[] = [];
  for (const [index, item] of items.entries()) {
    results.push(await importOne(drawingId, drawing.projectId, index, item, userId)
      .catch((e: unknown) => ({ index, ok: false, error: e instanceof Error ? e.message : "Import failed" })));
  }
  const added = results.filter((r) => r.ok && !r.skipped).length;
  if (added) {
    await logActivity({ userId, action: "CREATE", entity: "NESTING_RUN", entityId: drawing.projectId, detail: `${added} parts taken from the 1D nest into the Part List` });
    await pushSpecsToNestSafe(drawing.projectId, userId); // the nest rows take the Part List's name straight away
  }
  return results;
}
