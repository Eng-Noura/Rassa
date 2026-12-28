import { plateShapeGeometry } from "@/server/calc/plate-shape";
import { createHash } from "node:crypto";
import { put } from "@vercel/blob";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/server/db/client";
import { parseDxf } from "@/server/calc/dxf";
import { geometryDxfInfo, plateExtents } from "@/server/calc/part-geometry";
import { logActivity, logPartEvents } from "./activity-log.service";
import { trackPartChange, undoLabel } from "./part-undo.service";
import { resetNests, resetNestsIfPlaced } from "./nest-link.service";

// Files are stored in Vercel Blob (serverless functions cannot write to disk). A stored file is never removed here:
// the Trash and Undo keep references to it, so that a restored part gets its DXF back.

const json = (v: unknown) => JSON.parse(JSON.stringify(v)) as Prisma.InputJsonValue;

const findPart = (id: string) =>
  prisma.takeoffPart.findUnique({ where: { id }, include: { plate: true, geometry: { include: { sourceFile: true } } } });

export async function saveAndParseDxf(takeoffPartId: string, file: File, userId: string) {
  const part = await findPart(takeoffPartId);
  if (!part) throw new Error("Part not found");
  if (part.partType !== "PLATE" && part.partType !== "CONE") throw new Error("A DXF can only be attached to a plate or a cone.");

  if ((part.geometry?.shapeParams as { coneSplit?: unknown } | null)?.coneSplit) throw new Error("This cone is split into pieces. Set both splits to 1 before attaching a DXF.");

  const bytes = Buffer.from(await file.arrayBuffer());
  const result = parseDxf(bytes.toString("utf-8"));
  if (!result.valid || !result.geometry || !result.bboxWidthMm || !result.bboxHeightMm) throw new Error(result.errorMessage ?? "The DXF has no single closed outline.");

  let extents = { extentXMm: result.bboxWidthMm, extentYMm: result.bboxHeightMm };
  if (part.partType === "PLATE") {
    if (!part.plate) throw new Error("This plate has no dimensions.");
    const length = Number(part.plate.lengthMm), width = Number(part.plate.widthMm);
    const fit = plateExtents(result.bboxWidthMm, result.bboxHeightMm, length, width);
    if (!fit) throw new Error(`The DXF is ${Math.round(result.bboxWidthMm)} × ${Math.round(result.bboxHeightMm)} mm but the part is ${length} × ${width} mm. Correct one of them and upload again.`);
    extents = fit;
  }

  const projectId = part.projectId;
  const sha256 = createHash("sha256").update(bytes).digest("hex");
  const key = { projectId_kind_sha256: { projectId, kind: "DXF" as const, sha256 } };
  let source = await prisma.sourceFile.findUnique({ where: key });
  if (!source) {
    const safeName = `${Date.now()}-${file.name.replace(/[^a-zA-Z0-9.\-_]/g, "_")}`;
    const blob = await put(`dxf/${safeName}`, bytes, { access: "public", contentType: "application/dxf" });
    source = await prisma.sourceFile.upsert({
      where: key,
      update: {},
      create: {
        projectId, kind: "DXF", sha256, fileName: file.name, storagePath: blob.url, sizeBytes: file.size, uploadedById: userId,
        parseReport: json({ unitsDetected: result.unitsDetected, unitsWarning: result.unitsWarning, areaSqm: result.areaSqm }),
      },
    });
  }

  const data = { source: "DXF" as const, outline: json(result.geometry.outer), holes: json(result.geometry.holes), sourceFileId: source.id, ...extents };
  const replaced = part.geometry?.source === "DXF";
  const { result: saved } = await trackPartChange({ userId, projectId, label: undoLabel("DXF of", [part.description]), beforeIds: [part.id] }, () =>
    prisma.partGeometry.upsert({
      where: { partId: part.id },
      update: data,
      create: { partId: part.id, partType: part.partType, ...data },
      include: { sourceFile: true },
    }),
  );

  await resetNestsIfPlaced(projectId, part.id, userId);
  await logActivity({ userId, action: "CREATE", entity: "PART_DXF", entityId: part.id, detail: `${file.name} on part ${part.description}` });
  await logPartEvents(userId, projectId, [{ partId: part.id, action: "UPDATE", detail: `"${part.description}": DXF file ${replaced ? "replaced" : "added"}: ${file.name}` }]);

  return geometryDxfInfo(saved)!;
}

export async function deleteDxf(takeoffPartId: string, userId: string) {
  const part = await findPart(takeoffPartId);
  if (part?.geometry?.source !== "DXF") return null;
  const projectId = part.projectId;
  const fileName = part.geometry.sourceFile?.fileName ?? "";
  // a typed shape that the DXF covered comes back, when it still fits the plate
  const shape = (part.geometry.shapeParams as { nestShape?: unknown } | null)?.nestShape;
  const typed = shape && part.plate ? plateShapeGeometry(shape) : null;
  const fits = !!typed && Math.max(typed.extentXMm, typed.extentYMm) === Number(part.plate!.lengthMm) && Math.min(typed.extentXMm, typed.extentYMm) === Number(part.plate!.widthMm);
  await trackPartChange({ userId, projectId, label: undoLabel("Remove DXF of", [part.description]), beforeIds: [part.id] }, () =>
    fits
      ? prisma.partGeometry.updateMany({
          where: { partId: part.id },
          data: { source: "SHAPE", sourceFileId: null, outline: json(typed.outline), holes: json(typed.holes), extentXMm: typed.extentXMm, extentYMm: typed.extentYMm },
        })
      : prisma.partGeometry.deleteMany({ where: { partId: part.id } }),
  );
  await resetNests(projectId, userId);
  await logActivity({ userId, action: "DELETE", entity: "PART_DXF", entityId: part.id, detail: fileName });
  await logPartEvents(userId, projectId, [{ partId: part.id, action: "UPDATE", detail: `"${part.description}": DXF file removed: ${fileName}` }]);
  return part;
}
