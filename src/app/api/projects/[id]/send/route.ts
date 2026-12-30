import { NextRequest, NextResponse } from "next/server";
import { requirePermission } from "@/server/api/guard";
import { requireOwner } from "@/server/api/project-guard";
import { requireAccess } from "@/server/billing/service";
import { prisma } from "@/server/db/client";
import { can } from "@/server/rbac/permissions";
import { duplicateProject } from "@/server/services/project.service";

type Ctx = { params: Promise<{ id: string }> };

// "Send to user": an independent copy of the project in another person's account.
export async function POST(req: NextRequest, { params }: Ctx) {
  const { session, res } = await requirePermission("projects.create");
  if (res) return res;
  const unpaid = await requireAccess(session!.user.id);
  if (unpaid) return unpaid;
  const { id } = await params;
  const denied = await requireOwner(id, session!.user.id);
  if (denied) return denied;

  const body = await req.json().catch(() => null);
  const email = typeof body?.email === "string" ? body.email.trim() : "";
  const target = email ? await prisma.user.findFirst({ where: { email: { equals: email, mode: "insensitive" }, active: true } }) : null;
  if (!target || !can(target.role, "projects.create")) return NextResponse.json({ error: "No active user who can work on projects has this email." }, { status: 404 });
  if (target.id === session!.user.id) return NextResponse.json({ error: "This is your own email. Use Duplicate instead." }, { status: 400 });

  const source = await prisma.project.findUnique({ where: { id }, select: { name: true } });
  if (!source) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const project = await duplicateProject(id, source.name, session!.user.id, target.id);
  if (!project) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json({ name: target.name }, { status: 201 });
}
