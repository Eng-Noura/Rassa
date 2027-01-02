import { prisma } from "@/server/db/client";
import type { TakeoffDrawingInput, TakeoffPartInputData } from "@/server/validators/takeoff";
import { MAIN_DRAWING, MAIN_DRAWING_TITLE } from "@/server/calc/main-drawing";
import { logActivity } from "./activity-log.service";
import { describeChanges } from "@/server/calc/part-changes";
import { resolvePartQty } from "./part-group.service";
import { resetNests } from "./nest-link.service";
import { sameSize } from "@/server/calc/part-geometry";
import { shapeAfterEdit } from "@/server/calc/plate-shape";
import { cleanNestShape } from "@/features/takeoff/nest-shape";
import { Prisma } from "@prisma/client";
import { trackPartChange, undoLabel } from "./part-undo.service";
import { trashPart } from "./part-trash.service";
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
  if (count) await resetNests(drawing.projectId, userId);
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
/** The part an earlier try of the same import row already saved, if any. */
async function importedPart(key: { importBatchId: string; sourceKey: string }) {
  const row = await prisma.takeoffPart.findUnique({ where: { importBatchId_sourceKey: key }, include: PART_INCLUDE });
  return row ? toLegacyPart(row) : null;
}

export async function createPart(input: TakeoffPartInputData, userId: string, key?: { importBatchId: string; sourceKey: string }) {
  const projectId = await projectOfDrawing(input.drawingId);
  let itemNo = input.itemNo;
  if (key) {
    const batch = await prisma.partImportBatch.findUnique({ where: { id: key.importBatchId }, select: { projectId: true } });
    if (batch?.projectId !== projectId) throw new Error("NOT_FOUND");
    // the answer to an earlier try may have been lost on the way: hand back that part, do not make a second one
    const saved = await importedPart(key);
    if (saved) return saved;
    // a continued import may hold an out-of-date list, so the line number is taken here
    const last = await prisma.takeoffPart.aggregate({ where: { drawingId: input.drawingId }, _max: { itemNo: true } });
    itemNo = (last._max.itemNo ?? 0) + 1;
  }
  const groupId = input.groupId ?? null;
  const qtyPerAssembly = input.qtyPerAssembly ?? 1;
  const qty = groupId ? await resolvePartQty(projectId, groupId, qtyPerAssembly, input.qty) : input.qty;
  const { props, ...columns } = await partData({ ...input, itemNo, qty });
  const source = key ? { ...key, sourceType: "EXCEL" as const } : {};
  const { result: part } = await trackPartChange(
    { userId, projectId, label: (p: { description: string }) => undoLabel("Add", [p.description]), beforeIds: [], afterIds: (p) => [p.id] },
    async () => toLegacyPart(
      await prisma.takeoffPart.create({ data: { ...columns, ...props, ...source, projectId, drawingId: input.drawingId, groupId, qtyPerAssembly, createdById: userId }, include: PART_INCLUDE }),
    ),
  );
  await logActivity({ userId, action: "CREATE", entity: "TAKEOFF_PART", entityId: part.id, projectId, detail: `Added "${part.description}" — ${part.partType}, qty ${part.qty}` });
  return part;
}

export async function updatePart(id: string, input: TakeoffPartInputData, userId: string, opts: { keepNests?: boolean } = {}) {
  const row = await prisma.takeoffPart.findUnique({ where: { id }, include: PART_INCLUDE });
  if (!row) throw new Error("NOT_FOUND");
  const existing = toLegacyPart(row);
  const projectId = row.projectId;

  // Fields left out of the payload keep their stored value; groupId: null un-groups.
  const groupId = input.groupId === undefined ? existing.groupId : input.groupId;
  const qtyPerAssembly = input.qtyPerAssembly ?? existing.qtyPerAssembly;
  const qty = groupId ? await resolvePartQty(projectId, groupId, qtyPerAssembly, input.qty) : input.qty;
  // a shaped plate keeps its outline unless its size, area or shape is changed
  let next = input;
  let shapeReplaced = false;
  if (input.partType === "PLATE" && existing.partType === "PLATE" && input.geometry.nestAs !== "1D") {
    const nestShape = shapeAfterEdit(input, { geometry: existing.geometry as never, areaFormula: existing.areaFormula });
    const oldShape = cleanNestShape((existing.geometry as { nestShape?: unknown }).nestShape);
    shapeReplaced = !!oldShape && JSON.stringify(oldShape) !== JSON.stringify(cleanNestShape(nestShape));
    // the stored formula belongs to the stored shape only: a plate that just became a circle must not keep "width*length"
    const sameShape = !!oldShape && !shapeReplaced;
    const areaFormula = nestShape ? input.areaFormula?.trim() || (sameShape ? existing.areaFormula : null) : input.areaFormula;
    next = { ...input, areaFormula, geometry: { ...input.geometry, nestShape: nestShape as never } };
  }
  const { props, ...columns } = await partData({
    ...next, qty,
    posNo: input.posNo === undefined ? existing.posNo : input.posNo,
    remark: input.remark === undefined ? existing.remark : input.remark,
  });

  // the old props go first: the part type may have changed
  const where = { partId: id };
  // A DXF outline belongs to one shape and size: when the shape, size or type changes it is taken off the part (Ctrl+Z brings it back).
  // A typed shape's outline is written again from the new values.
  const outline = row.geometry;
  const dxf = outline?.source === "DXF" ? outline : null;
  const plate = (props.plate as { create?: { lengthMm: number; widthMm: number } } | undefined)?.create;
  // a DXF of the whole cone says nothing about its pieces
  const coneSplit = !!(props.cone && props.geometry);
  const dxfRemoved = !!dxf && (coneSplit || shapeReplaced || columns.partType !== row.partType || (!!plate && !sameSize(Number(dxf.extentXMm), Number(dxf.extentYMm), Number(plate.lengthMm), Number(plate.widthMm))));
  const keptDxf = dxf && !dxfRemoved ? dxf : null;
  const shapeParams = (props.geometry as { create?: { shapeParams?: object } } | undefined)?.create?.shapeParams;
  if (keptDxf) {
    delete props.geometry;
    // the plate size must stay exactly the DXF's
    if (plate && row.plate && shapeParams) Object.assign(plate, { lengthMm: Number(row.plate.lengthMm), widthMm: Number(row.plate.widthMm) });
  }
  const { result: part } = await trackPartChange({ userId, projectId, label: undoLabel("Edit", [existing.description]), beforeIds: [id] }, async () => {
    const results = await prisma.$transaction([
      prisma.partGeometry.deleteMany({ where: outline && !keptDxf ? where : { partId: { in: [] } } }),
      prisma.partGeometry.updateMany({ where: keptDxf ? where : { partId: { in: [] } }, data: { shapeParams: shapeParams ?? Prisma.DbNull } }),
      prisma.plateProps.deleteMany({ where }),
      prisma.coneProps.deleteMany({ where }),
      prisma.linearPartProps.deleteMany({ where }),
      prisma.accessoryProps.deleteMany({ where }),
      prisma.takeoffPart.update({ where: { id }, data: { ...columns, ...props, groupId, qtyPerAssembly, updatedById: userId }, include: PART_INCLUDE }),
    ]);
    return toLegacyPart(results[6] as Parameters<typeof toLegacyPart>[0]);
  });
  const changes = describeChanges(existing, part);
  if (dxfRemoved) changes.push("DXF removed (the shape or size changed)");
  if (changes.length) {
    await logActivity({ userId, action: "UPDATE", entity: "TAKEOFF_PART", entityId: id, projectId, detail: `"${part.description}": ${changes.join(", ")}` });
  }
  if (changes.length && !opts.keepNests) await resetNests(projectId, userId);
  return { ...part, dxfRemoved };
}

export async function deletePart(id: string, userId: string) {
  const row = await prisma.takeoffPart.findUnique({ where: { id }, include: PART_INCLUDE });
  if (!row) throw new Error("NOT_FOUND");
  const part = toLegacyPart(row);
  const projectId = row.projectId;
  // one transaction: if the delete is refused, no copy is left in the Trash
  let trashId: string | null;
  let undoId: string | null;
  try {
    ({ result: trashId, undoId } = await trackPartChange({ userId, projectId, label: undoLabel("Delete", [part.description]), beforeIds: [id] }, () =>
      prisma.$transaction(async (tx) => {
        const copyId = await trashPart(id, userId, tx);
        await tx.takeoffPart.delete({ where: { id } });
        return copyId;
      }),
    ));
  } catch (e) {
    if ((e as { code?: string }).code === "P2003") throw new Error("This part is used in a nesting workspace. Remove it from the nest first.");
    throw e;
  }
  await logActivity({ userId, action: "DELETE", entity: "TAKEOFF_PART", entityId: id, projectId, detail: `Deleted "${part.description}" — qty ${part.qty}` });
  await resetNests(projectId, userId);
  return { ...part, undoId, trashId };
}
