import { NextRequest, NextResponse } from "next/server";
import { requirePermission } from "@/server/api/guard";
import { requireAccess } from "@/server/billing/service";
import { unpackProject } from "@/server/calc/project-file";
import { importProject, type ProjectSnapshot } from "@/server/services/project.service";

export async function POST(req: NextRequest) {
  const { session, res } = await requirePermission("projects.create");
  if (res) return res;
  const unpaid = await requireAccess(session!.user.id);
  if (unpaid) return unpaid;
  const secret = process.env.AUTH_SECRET || process.env.NEXTAUTH_SECRET;
  const src = secret ? unpackProject<ProjectSnapshot>(Buffer.from(await req.arrayBuffer()), secret) : null;
  if (!src) return NextResponse.json({ error: "This is not a project file exported from this Rassa, or it was changed." }, { status: 400 });
  try {
    const project = await importProject(src, session!.user.id);
    return NextResponse.json({ name: project.name }, { status: 201 });
  } catch (e) {
    console.error("project import failed", e);
    return NextResponse.json({ error: "Could not import. A material, section or customer it uses may no longer exist." }, { status: 409 });
  }
}
