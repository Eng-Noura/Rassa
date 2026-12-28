import { NextRequest, NextResponse } from "next/server";
import type { Prisma } from "@prisma/client";
import { requirePermission } from "@/server/api/guard";
import { requireProjectEdit, projectOf } from "@/server/api/project-guard";
import { prisma } from "@/server/db/client";
import { derived, storeGeometry } from "@/lib/geometry/exact-geometry";
import { SketchSchema } from "@/lib/sketch/model";
import { sketchProfile } from "@/lib/sketch/profile";

/** The saved sketch of a part (null when it was not drawn), and the outline of its DXF when it has one. */
export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { res } = await requirePermission("takeoff.edit");
  if (res) return res;
  const { id } = await params;
  const row = await prisma.partGeometry.findUnique({ where: { partId: id }, select: { sketch: true, source: true, outline: true, holes: true } });
  const parsed = SketchSchema.safeParse(row?.sketch);
  const outline = row?.source === "DXF" ? { outer: row.outline, holes: row.holes ?? [] } : null;
  return NextResponse.json({ sketch: parsed.success ? parsed.data : null, outline });
}

/** Stores the editable sketch and its exact shape on a plate. The shape is worked out here, not taken from the client. */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { session, res } = await requirePermission("takeoff.edit");
  if (res) return res;
  const { id } = await params;
  const locked = await requireProjectEdit(await projectOf.part(id), session!.user.id);
  if (locked) return locked;

  const parsed = SketchSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "The sketch is not valid." }, { status: 400 });
  const profile = sketchProfile(parsed.data);
  if (!profile.ok) return NextResponse.json({ error: profile.problems.join("; ") }, { status: 400 });
  const part = await prisma.takeoffPart.findUnique({ where: { id }, select: { partType: true } });
  if (part?.partType !== "PLATE") return NextResponse.json({ error: "A sketch can only be saved on a plate." }, { status: 400 });

  const d = derived(profile.region);
  const json = (v: unknown) => v as Prisma.InputJsonValue;
  const data = { source: "MANUAL" as const, outline: json(d.outline), holes: json(d.holes), exact: json(storeGeometry(profile.region)), sketch: json(parsed.data), extentXMm: d.extentXMm, extentYMm: d.extentYMm, sourceFileId: null, sourceEntityKey: null };
  await prisma.partGeometry.upsert({ where: { partId: id }, create: { partId: id, partType: "PLATE", ...data }, update: data });
  return NextResponse.json({ ok: true }, { status: 201 });
}
