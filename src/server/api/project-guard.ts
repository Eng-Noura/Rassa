import { NextResponse } from "next/server";
import { prisma } from "@/server/db/client";

/**
 * Each project is private to the user who created it. Returns a 404 (not 403, so ids can't be probed) for anyone else.
 * A null id (entity not found) is left for the route to answer.
 */
export async function requireOwner(projectId: string | null | undefined, userId: string): Promise<NextResponse | null> {
  if (!projectId) return null;
  const project = await prisma.project.findUnique({ where: { id: projectId }, select: { createdById: true } });
  return project?.createdById === userId ? null : NextResponse.json({ error: "Not found" }, { status: 404 });
}

/**
 * Call after `requirePermission` in every route that changes a project's Part List or nests. A project belongs to one user,
 * so there is no edit lock: being its owner is all it takes.
 */
export async function requireProjectEdit(projectId: string | null | undefined, userId: string, _opts?: { take?: boolean }): Promise<NextResponse | null> {
  return requireOwner(projectId, userId);
}

/** The project a Part List entity belongs to (null = not found: let the route answer 404 itself). */
export const projectOf = {
  part: async (id: string) => (await prisma.takeoffPart.findUnique({ where: { id }, select: { projectId: true } }))?.projectId ?? null,
  drawing: async (id: string) => (await prisma.takeoffDrawing.findUnique({ where: { id }, select: { projectId: true } }))?.projectId ?? null,
  group: async (id: string) => (await prisma.partGroup.findUnique({ where: { id }, select: { projectId: true } }))?.projectId ?? null,
  grouping: async (kind: string, id: string) =>
    (kind === "scope"
      ? await prisma.scopeItem.findUnique({ where: { id }, select: { projectId: true } })
      : await prisma.workOrderGroup.findUnique({ where: { id }, select: { projectId: true } }))?.projectId ?? null,
  trash: async (id: string) => (await prisma.takeoffPartTrash.findUnique({ where: { id }, select: { projectId: true } }))?.projectId ?? null,
};
