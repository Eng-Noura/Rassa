// Trash of the Part List.
//
// A deleted part is really deleted — so no cost, weight, production or nesting query anywhere has to know about a
// "deleted" flag — but a full copy of it (every column, the DXF columns included) is kept here for TRASH_DAYS, so a wrong delete
// can be undone. The DXF file itself is never removed from storage by a delete, so a restored part gets it back.
//
//   trashPart(id)        before a part is deleted   -> returns the trash id (the "Undo" of the toast)
//   listTrash(projectId) the Trash dialog            (copies older than TRASH_DAYS are purged first)
//   restoreFromTrash(id) "Undo" / "Restore"          -> the part is back, with its DXF, assembly / scope / work order
//
// A restored part is a normal Part List part again. Its link to a nest row is NOT restored: that row was removed from
// the nest together with the part, so the part can be sent to the nest again (2D / 1D "Send to Nesting").

import type { Prisma } from "@prisma/client";
import { prisma } from "@/server/db/client";
import { logActivity } from "./activity-log.service";

export const TRASH_DAYS = 30;

type Rec = Record<string, unknown>;

/**
 * A saved part row, ready to be written back: the assembly / scope / work order it was in are kept unless they were
 * deleted in the meantime, and (for a part that is created again) the link to a nest row is dropped — that row left
 * the nest together with the part. Shared by the Trash and by Ctrl+Z.
 */
export async function reviveRow(saved: Rec, opts: { dropNestLink: boolean }): Promise<Rec> {
  const s = { ...saved };
  if (opts.dropNestLink) { delete s.nestKind; delete s.nestPartId; delete s.nestSyncedQty; delete s.nestSyncedAt; }
  const [group, scope, wo] = await Promise.all([
    typeof s.groupId === "string" ? prisma.partGroup.findUnique({ where: { id: s.groupId }, select: { id: true } }) : null,
    typeof s.scopeId === "string" ? prisma.scopeItem.findUnique({ where: { id: s.scopeId }, select: { id: true } }) : null,
    typeof s.workOrderGroupId === "string" ? prisma.workOrderGroup.findUnique({ where: { id: s.workOrderGroupId }, select: { id: true } }) : null,
  ]);
  if (!group) s.groupId = null;
  if (!scope) s.scopeId = null;
  if (!wo) s.workOrderGroupId = null;
  return s;
}

const PROPS = ["plate", "cone", "linear", "accessory", "geometry"] as const;

const withoutNulls = (o: Rec): Rec => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== null));

/** A trash snapshot as Prisma create data: the property rows become nested creates (the part supplies their id and type). */
export function createData(snapshot: Rec): Rec {
  const data = withoutNulls(snapshot);
  for (const key of PROPS) {
    const row = data[key] as Rec | undefined;
    if (!row) continue;
    const { partId: _id, partType: _type, ...props } = row;
    data[key] = { create: withoutNulls(props) };
  }
  const split = data.segmentation as Rec | undefined;
  if (split) {
    const { partId: _part, segments, ...columns } = split;
    const create = ((segments ?? []) as Rec[]).map(({ segmentationId: _s, ...segment }) => withoutNulls(segment));
    data.segmentation = { create: { ...withoutNulls(columns), segments: { create } } };
  }
  return data;
}

/** The same snapshot as update data: empty columns are written as empty; the property rows must be deleted first. */
export function updateData(snapshot: Rec): Rec {
  // an edit never rewrites the split of a part: it is left as it is
  const { id: _id, createdAt: _c, updatedAt: _u, segmentation: _s, ...data } = createData(snapshot);
  for (const [key, value] of Object.entries(snapshot)) {
    if (value === null && key !== "segmentation" && !(PROPS as readonly string[]).includes(key)) data[key] = null;
  }
  return data;
}

export class TrashError extends Error {
  constructor(message: string, public status = 409) { super(message); }
}

/** Copy of the part (its DXF columns come with it) into the trash. Call it right before the delete. */
export async function trashPart(partId: string, userId: string, db: Prisma.TransactionClient = prisma): Promise<string | null> {
  const row = await db.takeoffPart.findUnique({ where: { id: partId }, include: { drawing: { select: { projectId: true, drawingNumber: true } }, plate: true, cone: true, linear: true, accessory: true, geometry: true, segmentation: { include: { segments: true } } } });
  if (!row) return null;
  const { drawing, ...part } = row;
  const copy = await db.takeoffPartTrash.create({
    data: {
      projectId: part.projectId,
      drawingId: part.drawingId,
      drawingNumber: drawing?.drawingNumber ?? null,
      partId: part.id,
      description: part.description,
      snapshot: JSON.parse(JSON.stringify(part)),
      deletedById: userId,
    },
    select: { id: true },
  });
  return copy.id;
}

export async function listTrash(projectId: string) {
  const cutoff = new Date(Date.now() - TRASH_DAYS * 24 * 3600 * 1000);
  await prisma.takeoffPartTrash.deleteMany({ where: { projectId, deletedAt: { lt: cutoff } } });
  const rows = await prisma.takeoffPartTrash.findMany({
    where: { projectId },
    orderBy: { deletedAt: "desc" },
    select: { id: true, description: true, drawingNumber: true, deletedAt: true, deletedById: true, snapshot: true },
  });
  const users = await prisma.user.findMany({ where: { id: { in: [...new Set(rows.flatMap((r) => (r.deletedById ? [r.deletedById] : [])))] } }, select: { id: true, name: true } });
  const nameOf = new Map(users.map((u) => [u.id, u.name]));
  return rows.map((r) => {
    const s = (r.snapshot ?? {}) as Record<string, unknown>;
    return {
      id: r.id,
      description: r.description,
      drawingNumber: r.drawingNumber,
      deletedAt: r.deletedAt,
      deletedBy: r.deletedById ? nameOf.get(r.deletedById) ?? null : null,
      partType: typeof s.partType === "string" ? s.partType : null,
      qty: s.quantity == null ? null : Number(s.quantity),
      expiresAt: new Date(r.deletedAt.getTime() + TRASH_DAYS * 24 * 3600 * 1000),
    };
  });
}

/** Puts the part back. Throws TrashError with a message the person can act on. */
export async function restoreFromTrash(trashId: string, userId: string) {
  const t = await prisma.takeoffPartTrash.findUnique({ where: { id: trashId } });
  if (!t) throw new TrashError("This item is no longer in the trash (it was already restored, or it is older than 30 days).", 404);

  const drawing = t.drawingId ? await prisma.takeoffDrawing.findUnique({ where: { id: t.drawingId }, select: { id: true } }) : null;
  if (t.drawingId && !drawing) throw new TrashError(`Its drawing (${t.drawingNumber}) was deleted — create the drawing again, or add the part by hand.`);

  // the part was deleted from the nest too, so there is nothing to point at any more
  // a copy made before parts had their own projectId does not carry it
  const s = await reviveRow({ ...(t.snapshot as Rec), projectId: t.projectId }, { dropNestLink: true });

  // keep the original id unless something took it (it never should)
  const taken = await prisma.takeoffPart.findUnique({ where: { id: t.partId }, select: { id: true } });
  if (taken) delete s.id;

  const restored = await prisma.$transaction(async (tx) => {
    // the item number may have been given to a newer part
    const clash = await tx.takeoffPart.findFirst({ where: { projectId: t.projectId, drawingId: t.drawingId, itemNo: s.itemNo as number }, select: { id: true } });
    if (clash) {
      const last = await tx.takeoffPart.aggregate({ where: { projectId: t.projectId, drawingId: t.drawingId }, _max: { itemNo: true } });
      s.itemNo = (last._max.itemNo ?? 0) + 1;
    }
    const part = await tx.takeoffPart.create({ data: createData(s) as never });
    await tx.takeoffPartTrash.delete({ where: { id: trashId } });
    return part;
  });
  await logActivity({ userId, action: "CREATE", entity: "TAKEOFF_PART", entityId: restored.id, projectId: t.projectId, detail: `Restored "${restored.description}" from the Trash` });
  return restored;
}
