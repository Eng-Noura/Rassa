import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requirePermission } from "@/server/api/guard";
import { requireProjectEdit, projectOf } from "@/server/api/project-guard";
import { takeoffPartSchema } from "@/server/validators/takeoff";
import { createPart } from "@/server/services/takeoff.service";

const importKey = z.object({ importBatchId: z.string().min(1), sourceKey: z.string().min(1).max(80) });

export async function POST(req: NextRequest) {
  const { session, res } = await requirePermission("takeoff.create");
  if (res) return res;

  const body = await req.json();
  const parsed = takeoffPartSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });

  const locked = await requireProjectEdit(await projectOf.drawing(parsed.data.drawingId), session!.user.id);
  if (locked) return locked;
  const key = importKey.safeParse(body);
  const part = await createPart(parsed.data, session!.user.id, key.success ? key.data : undefined);
  return NextResponse.json(part, { status: 201 });
}
