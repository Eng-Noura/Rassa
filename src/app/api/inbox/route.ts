import { NextResponse } from "next/server";
import { requirePermission } from "@/server/api/guard";
import { prisma } from "@/server/db/client";

export async function GET() {
  const { session, res } = await requirePermission("projects.create");
  if (res) return res;
  const items = await prisma.projectTransfer.findMany({
    where: { toUserId: session!.user.id, status: { in: ["PENDING", "REJECTED"] } },
    select: { id: true, fromName: true, projectName: true, projectNumber: true, status: true, createdAt: true },
    orderBy: { createdAt: "desc" },
  });
  return NextResponse.json(items);
}
