import { requireAccess } from "@/server/billing/service";
import { NextRequest, NextResponse } from "next/server";
import { requirePermission } from "@/server/api/guard";
import { createAutoNestingProject } from "@/server/services/nesting-workspace.service";
import { listProjects } from "@/server/services/project.service";

export async function GET() {
  const { session, res } = await requirePermission("projects.view");
  if (res) return res;
  return NextResponse.json(await listProjects(session!.user.id));
}

export async function POST(req: NextRequest) {
  const { session, res } = await requirePermission("projects.create");
  if (res) return res;
  const unpaid = await requireAccess(session!.user.id);
  if (unpaid) return unpaid;

  const body = await req.json().catch(() => null);
  const name = typeof body?.name === "string" ? body.name.trim() : "";
  if (name.length < 2) return NextResponse.json({ error: "A project name is required" }, { status: 400 });

  const project = await createAutoNestingProject(session!.user.id, session!.user.name ?? "User", undefined, name);
  return NextResponse.json(project, { status: 201 });
}
