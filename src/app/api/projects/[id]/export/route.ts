import { NextRequest, NextResponse } from "next/server";
import { requirePermission } from "@/server/api/guard";
import { requireOwner } from "@/server/api/project-guard";
import { packProject } from "@/server/calc/project-file";
import { snapshotProject } from "@/server/services/project.service";

type Ctx = { params: Promise<{ id: string }> };

export async function GET(_req: NextRequest, { params }: Ctx) {
  const { session, res } = await requirePermission("projects.view");
  if (res) return res;
  const { id } = await params;
  const denied = await requireOwner(id, session!.user.id);
  if (denied) return denied;
  const secret = process.env.AUTH_SECRET || process.env.NEXTAUTH_SECRET;
  const project = secret ? await snapshotProject(id) : null;
  if (!project) return NextResponse.json({ error: "The project could not be exported." }, { status: 500 });
  const name = project.number.replace(/[^\w.-]+/g, "-");
  return new NextResponse(new Uint8Array(packProject(project, secret!)), {
    headers: { "Content-Type": "application/octet-stream", "Content-Disposition": `attachment; filename="${name}.rassa"` },
  });
}
