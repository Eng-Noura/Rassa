import { requireOwner } from "@/server/api/project-guard";
import { NextRequest, NextResponse } from "next/server";
import { requirePermission } from "@/server/api/guard";
import { deleteProject, renameProject } from "@/server/services/project.service";

type Ctx = { params: Promise<{ id: string }> };

// Rename only (Nesting tabs' project picker).
export async function PATCH(req: NextRequest, { params }: Ctx) {
  const { session, res } = await requirePermission("projects.edit");
  if (res) return res;
  const { id } = await params;
  const denied = await requireOwner(id, session!.user.id);
  if (denied) return denied;

  const body = await req.json().catch(() => null);
  const name = typeof body?.name === "string" ? body.name.trim().slice(0, 120) : "";
  if (!name) return NextResponse.json({ error: "A project name is required" }, { status: 400 });

  const project = await renameProject(id, name, session!.user.id);
  if (!project) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json(project);
}

export async function DELETE(_req: NextRequest, { params }: Ctx) {
  const { session, res } = await requirePermission("projects.delete");
  if (res) return res;
  const { id } = await params;
  const denied = await requireOwner(id, session!.user.id);
  if (denied) return denied;
  await deleteProject(id, session!.user.id);
  return NextResponse.json({ ok: true });
}
