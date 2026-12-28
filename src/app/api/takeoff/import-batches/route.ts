import { createHash } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requirePermission } from "@/server/api/guard";
import { requireProjectEdit } from "@/server/api/project-guard";
import { prisma } from "@/server/db/client";

const schema = z.object({ projectId: z.string().min(1), fileName: z.string().trim().min(1).max(260) });

// POST: the import batch of this file in this project (made the first time) and what it has already saved.
export async function POST(req: NextRequest) {
  const { session, res } = await requirePermission("takeoff.create");
  if (res) return res;
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  const { projectId, fileName } = parsed.data;
  const locked = await requireProjectEdit(projectId, session!.user.id);
  if (locked) return locked;

  const id = `xlsx_${createHash("sha256").update(`${projectId}\n${fileName.toLowerCase()}`).digest("hex").slice(0, 24)}`;
  await prisma.partImportBatch.upsert({
    where: { id },
    update: {},
    create: { id, projectId, sourceType: "EXCEL", label: fileName, createdById: session!.user.id },
  });
  const [parts, assemblies, scopes, workOrders] = await Promise.all([
    prisma.takeoffPart.findMany({ where: { importBatchId: id }, select: { id: true, sourceKey: true } }),
    prisma.partGroup.findMany({ where: { projectId }, select: { id: true, code: true, qty: true } }),
    prisma.scopeItem.findMany({ where: { projectId }, select: { id: true, description: true } }),
    prisma.workOrderGroup.findMany({ where: { projectId }, select: { id: true, code: true, name: true } }),
  ]);
  return NextResponse.json({ batchId: id, parts, assemblies, scopes, workOrders });
}
