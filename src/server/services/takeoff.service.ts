import { prisma } from "@/server/db/client";
import type { TakeoffDrawingInput, TakeoffPartInputData } from "@/server/validators/takeoff";
import { MAIN_DRAWING, MAIN_DRAWING_TITLE } from "@/server/calc/main-drawing";
import { logActivity } from "./activity-log.service";
import { describeChanges } from "@/server/calc/part-changes";
import { resolvePartQty } from "./part-group.service";
import { PART_INCLUDE, partData, toLegacyPart } from "./part-store";

async function projectOfDrawing(drawingId: string) {
  const drawing = await prisma.takeoffDrawing.findUnique({ where: { id: drawingId }, select: { projectId: true } });
  if (!drawing) throw new Error("NOT_FOUND");
  return drawing.projectId;
}

/** The project's own container for the parts added by hand — made the first time it is needed (new projects get it at creation). */
export async function ensureMainDrawing(projectId: string) {
  const found = await prisma.takeoffDrawing.findFirst({ where: { projectId, drawingNumber: MAIN_DRAWING }, select: { id: true } });
  if (found) return found.id;
  return (await prisma.takeoffDrawing.create({ data: { projectId, drawingNumber: MAIN_DRAWING, title: MAIN_DRAWING_TITLE, sortOrder: -1 }, select: { id: true } })).id;
}

export async function listDrawingsForProject(projectId: string) {
  await ensureMainDrawing(projectId);
  const drawings = await prisma.takeoffDrawing.findMany({
    where: { projectId },
    include: { parts: { orderBy: { itemNo: "asc" }, include: PART_INCLUDE } },
    orderBy: { sortOrder: "asc" },
  });
  return drawings.map((d) => ({ ...d, parts: d.parts.map(toLegacyPart) }));
}

export async function createDrawing(data: TakeoffDrawingInput, userId: string) {
  const count = await prisma.takeoffDrawing.count({ where: { projectId: data.projectId } });
  const drawing = await prisma.takeoffDrawing.create({
    data: {
      projectId: data.projectId,
      drawingNumber: data.drawingNumber,
      title: data.title,
      weightFromDwg: data.weightFromDwg ?? null,
      sortOrder: count,
    },
  });
  await logActivity({
    userId,
    action: "CREATE",
    entity: "TAKEOFF_DRAWING",
    entityId: drawing.id,
    projectId: drawing.projectId,
    detail: `Drawing added: ${drawing.drawingNumber} — ${drawing.title}`,
  });
  return drawing;
}

export async function deleteDrawing(id: string, userId: string) {
  const count = await prisma.takeoffPart.count({ where: { drawingId: id } });
  const drawing = await prisma.takeoffDrawing.delete({ where: { id } });
  await logActivity({
    userId,
    action: "DELETE",
    entity: "TAKEOFF_DRAWING",
    entityId: id,
    projectId: drawing.projectId,
    detail: `Drawing deleted: ${drawing.drawingNumber} — ${drawing.title} (${count} part(s), not kept in the Trash)`,
  });
  return drawing;
}

// A grouped part's quantity is always derived from its assembly (group qty x qtyPerAssembly); the qty the client
// sent only counts for an ungrouped part.
// Phase 2 in progress: undo, Trash and nest linking are not ported to the new tables yet.
export async function createPart(input: TakeoffPartInputData, userId: string) {
  const projectId = await projectOfDrawing(input.drawingId);
  const groupId = input.groupId ?? null;
  const qtyPerAssembly = input.qtyPerAssembly ?? 1;
  const qty = groupId ? await resolvePartQty(projectId, groupId, qtyPerAssembly, input.qty) : input.qty;
  const { props, ...columns } = await partData({ ...input, qty });
  const part = toLegacyPart(
    await prisma.takeoffPart.create({ data: { ...columns, ...props, drawingId: input.drawingId, groupId, qtyPerAssembly, createdById: userId }, include: PART_INCLUDE }),
  );
  await logActivity({ userId, action: "CREATE", entity: "TAKEOFF_PART", entityId: part.id, projectId, detail: `Added "${part.description}" — ${part.partType}, qty ${part.qty}` });
  return part;
}

export async function updatePart(id: string, input: TakeoffPartInputData, userId: string) {
  const row = await prisma.takeoffPart.findUnique({ where: { id }, include: PART_INCLUDE });
  if (!row) throw new Error("NOT_FOUND");
  const existing = toLegacyPart(row);
  const projectId = await projectOfDrawing(existing.drawingId);

  // Fields left out of the payload keep their stored value; groupId: null un-groups.
  const groupId = input.groupId === undefined ? existing.groupId : input.groupId;
  const qtyPerAssembly = input.qtyPerAssembly ?? existing.qtyPerAssembly;
  const qty = groupId ? await resolvePartQty(projectId, groupId, qtyPerAssembly, input.qty) : input.qty;
  const { props, ...columns } = await partData({
    ...input, qty,
    posNo: input.posNo === undefined ? existing.posNo : input.posNo,
    remark: input.remark === undefined ? existing.remark : input.remark,
  });

  // the old props go first: the part type may have changed
  const where = { partId: id };
  const [, , , , updated] = await prisma.$transaction([
    prisma.plateProps.deleteMany({ where }),
    prisma.coneProps.deleteMany({ where }),
    prisma.linearPartProps.deleteMany({ where }),
    prisma.accessoryProps.deleteMany({ where }),
    prisma.takeoffPart.update({ where: { id }, data: { ...columns, ...props, groupId, qtyPerAssembly, updatedById: userId }, include: PART_INCLUDE }),
  ]);
  const part = toLegacyPart(updated);
  const changes = describeChanges(existing, part);
  if (changes.length) {
    await logActivity({ userId, action: "UPDATE", entity: "TAKEOFF_PART", entityId: id, projectId, detail: `"${part.description}": ${changes.join(", ")}` });
  }
  return part;
}

export async function deletePart(id: string, userId: string) {
  const row = await prisma.takeoffPart.findUnique({ where: { id }, include: PART_INCLUDE });
  if (!row) throw new Error("NOT_FOUND");
  const part = toLegacyPart(row);
  const projectId = await projectOfDrawing(part.drawingId);
  await prisma.takeoffPart.delete({ where: { id } });
  await logActivity({ userId, action: "DELETE", entity: "TAKEOFF_PART", entityId: id, projectId, detail: `Deleted "${part.description}" — qty ${part.qty}` });
  return { ...part, undoId: null, trashId: null };
}
