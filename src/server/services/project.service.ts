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

/**
 * Duplicate a project into an independent copy with a new name: project details, assemblies, work-order groups,
 * scope items, source files, import batches, Part List (with typed properties and geometry) and nests
 * (workspaces, items and finished results). Not copied: estimate, trash, undo history, locks and presence.
 */
export async function duplicateProject(sourceId: string, name: string, userId: string) {
  const cleanName = name.trim().slice(0, 120);

  const copy = await prisma.$transaction(
    async (tx) => {
      const src = await tx.project.findUnique({
        where: { id: sourceId },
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
      if (!src) return null;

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
          createdById: userId,
        },
      });

      const { tables, partGroupParents } = planProjectCopy(src as unknown as ProjectSource, project.id, userId, randomUUID);
      for (const [model, data] of Object.entries(tables)) {
        if (data.length === 0) continue;
        // One generic insert for every table: the rows are the source rows with new ids and links.
        const delegate = tx[model as keyof typeof tables] as unknown as { createMany(args: { data: unknown[] }): Promise<unknown> };
        await delegate.createMany({ data });
      }
      for (const { id, parentId } of partGroupParents) await tx.partGroup.update({ where: { id }, data: { parentId } });

      return { project, sourceNumber: src.number };
    },
    // One consistent snapshot of the source, even if somebody is editing it.
    { timeout: 120_000, maxWait: 10_000, isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
  );
  if (!copy) return null;

  const { project, sourceNumber } = copy;
  await logActivity({ userId, action: "CREATE", entity: "PROJECT", entityId: project.id, detail: `${project.number} (duplicated from ${sourceNumber})` });
  return project;
}
