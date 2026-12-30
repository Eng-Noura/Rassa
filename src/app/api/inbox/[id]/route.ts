import { NextRequest, NextResponse } from "next/server";
import { requirePermission } from "@/server/api/guard";
import { unpackProject } from "@/server/calc/project-file";
import { prisma } from "@/server/db/client";
import { importProject, type ProjectSnapshot } from "@/server/services/project.service";

type Ctx = { params: Promise<{ id: string }> };

// Accept or reject. A rejected project stays in its tab and can still be accepted.
export async function POST(req: NextRequest, { params }: Ctx) {
  const { session, res } = await requirePermission("projects.create");
  if (res) return res;
  const { id } = await params;
  const action = (await req.json().catch(() => null))?.action;
  const item = await prisma.projectTransfer.findFirst({ where: { id, toUserId: session!.user.id, status: { in: ["PENDING", "REJECTED"] } } });
  if (!item || (action !== "accept" && action !== "reject")) return NextResponse.json({ error: "Not found" }, { status: 404 });

  if (action === "reject") {
    await prisma.projectTransfer.updateMany({ where: { id, status: "PENDING" }, data: { status: "REJECTED", respondedAt: new Date() } });
    return NextResponse.json({ ok: true });
  }
  const secret = process.env.AUTH_SECRET || process.env.NEXTAUTH_SECRET;
  const source = secret ? unpackProject<ProjectSnapshot>(Buffer.from(item.file), secret) : null;
  if (!source) return NextResponse.json({ error: "This project can no longer be read. Ask for it to be sent again." }, { status: 409 });
  // claimed first, so two presses cannot make two copies
  const claim = await prisma.projectTransfer.updateMany({ where: { id, status: item.status }, data: { status: "ACCEPTED", respondedAt: new Date() } });
  if (!claim.count) return NextResponse.json({ error: "Already handled." }, { status: 409 });
  try {
    await importProject(source, session!.user.id);
  } catch (e) {
    console.error("accepting a project failed", e);
    await prisma.projectTransfer.update({ where: { id }, data: { status: item.status } });
    return NextResponse.json({ error: "Could not add the project. A material, section or customer it uses may no longer exist." }, { status: 409 });
  }
  await prisma.projectTransfer.update({ where: { id }, data: { file: new Uint8Array() } }); // no longer needed
  return NextResponse.json({ ok: true });
}
