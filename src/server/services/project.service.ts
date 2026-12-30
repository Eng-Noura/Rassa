import { randomUUID } from "node:crypto";
import { Prisma } from "@prisma/client";
import { prisma } from "@/server/db/client";
import { logActivity } from "./activity-log.service";
import { planProjectCopy, type ProjectSource } from "@/server/calc/project-copy";

export async function listProjects(userId: string) {
  return prisma.project.findMany({
    where: { createdById: userId },
    include: { createdBy: { select: { name: true } } },
    orderBy: { createdAt: "desc" },
  });
}

export async function getProject(id: string) {
  return prisma.project.findUnique({
    where: { id },
    include: {
      customer: true,
      createdBy: { select: { name: true, email: true } },
      scopeItems: { orderBy: { createdAt: "desc" }, include: { createdBy: { select: { name: true } } } },
    },
  });
}

export async function renameProject(id: string, name: string, userId: string) {
  const exists = await prisma.project.findUnique({ where: { id }, select: { id: true } });
  if (!exists) return null;
  const project = await prisma.project.update({ where: { id }, data: { name }, select: { id: true, name: true, number: true } });
  await logActivity({ userId, action: "UPDATE", entity: "PROJECT", entityId: id, detail: `${project.number} (renamed)` });
  return project;
}

export async function deleteProject(id: string, userId: string) {
  const project = await prisma.project.delete({ where: { id } });
  await logActivity({ userId, action: "DELETE", entity: "PROJECT", entityId: id, detail: project.number });
  return project;
}

const loadProject = (tx: Prisma.TransactionClient, id: string) =>
  tx.project.findUnique({
    where: { id },
    include: {
      partGroups: true,
      workOrderGroups: true,
      scopeItems: true,
      sourceFiles: true,
      importBatches: true,
      takeoffDrawings: true,
      takeoffParts: { include: { plate: true, cone: true, linear: true, accessory: true, geometry: true, segmentation: { include: { segments: true } } } },
      nestingWorkspaces: { include: { items: true, results: { include: { sheets: true, bars: true, placements: true, cuts: true } } } },
    },
  });
export type ProjectSnapshot = NonNullable<Awaited<ReturnType<typeof loadProject>>>;

/** Writes a project and everything in it as new rows owned by `ownerId`. */
async function writeProject(tx: Prisma.TransactionClient, src: ProjectSnapshot, cleanName: string, ownerId: string) {
  // Project.number is unique: -COPY, -COPY2, -COPY3 ...
  const base = `${src.number}-COPY`;
  let number = base;
  for (let i = 2; await tx.project.findUnique({ where: { number }, select: { id: true } }); i++) number = `${base}${i}`;

  const project = await tx.project.create({
    data: {
      number,
      name: cleanName,
      description: src.description,
      stage: src.stage,
      status: src.status,
      revision: src.revision,
      dueDate: src.dueDate,
      startDate: src.startDate,
      endDate: src.endDate,
      customerId: src.customerId,
      createdById: ownerId,
    },
  });

  const { tables, partGroupParents } = planProjectCopy(src as unknown as ProjectSource, project.id, ownerId, randomUUID);
  for (const [model, data] of Object.entries(tables)) {
    if (data.length === 0) continue;
    // One generic insert for every table: the rows are the source rows with new ids and links.
    const delegate = tx[model as keyof typeof tables] as unknown as { createMany(args: { data: unknown[] }): Promise<unknown> };
    await delegate.createMany({ data });
  }
  for (const { id, parentId } of partGroupParents) await tx.partGroup.update({ where: { id }, data: { parentId } });

  return project;
}

/** Everything in a project, for the project file. */
export const snapshotProject = (id: string) =>
  prisma.$transaction((tx) => loadProject(tx, id), { timeout: 60_000, isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });

/** A new project from a project file, in the importer's account. */
export async function importProject(src: ProjectSnapshot, userId: string) {
  const project = await prisma.$transaction((tx) => writeProject(tx, src, src.name, userId), { timeout: 120_000, maxWait: 10_000 });
  await logActivity({ userId, action: "CREATE", entity: "PROJECT", entityId: project.id, detail: `${project.number} (imported from a file)` });
  return project;
}

/**
 * Duplicate a project into an independent copy with a new name: project details, assemblies, work-order groups,
 * scope items, source files, import batches, Part List (with typed properties and geometry) and nests
 * (workspaces, items and finished results). Not copied: estimate, trash, undo history, locks and presence.
 */
export async function duplicateProject(sourceId: string, name: string, userId: string, ownerId: string = userId) {
  const cleanName = name.trim().slice(0, 120);

  const copy = await prisma.$transaction(
    async (tx) => {
      const src = await loadProject(tx, sourceId);
      if (!src) return null;
      const project = await writeProject(tx, src, cleanName, ownerId);

      return { project, sourceNumber: src.number };
    },
    // One consistent snapshot of the source, even if somebody is editing it.
    { timeout: 120_000, maxWait: 10_000, isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
  );
  if (!copy) return null;

  const { project, sourceNumber } = copy;
  await logActivity({ userId, action: "CREATE", entity: "PROJECT", entityId: project.id, detail: `${project.number} (${ownerId === userId ? "duplicated" : "sent to another user"} from ${sourceNumber})` });
  return project;
}
