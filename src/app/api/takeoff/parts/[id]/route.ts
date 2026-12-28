import { NextRequest, NextResponse } from "next/server";
import { requirePermission } from "@/server/api/guard";
import { requireProjectEdit, projectOf } from "@/server/api/project-guard";
import { takeoffPartSchema } from "@/server/validators/takeoff";
import { updatePart, deletePart } from "@/server/services/takeoff.service";

type Ctx = { params: Promise<{ id: string }> };

const failed = (e: unknown) => {
  const message = e instanceof Error ? e.message : "";
  if (message === "NOT_FOUND") return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (message.startsWith("This part is used in a nesting workspace")) return NextResponse.json({ error: message }, { status: 409 });
  throw e;
};

export async function PATCH(req: NextRequest, { params }: Ctx) {
  const { session, res } = await requirePermission("takeoff.edit");
  if (res) return res;
  const { id } = await params;
  const locked = await requireProjectEdit(await projectOf.part(id), session!.user.id);
  if (locked) return locked;

  const parsed = takeoffPartSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  // the drawing named in the body must be the caller's own too
  const other = await requireProjectEdit(await projectOf.drawing(parsed.data.drawingId), session!.user.id);
  if (other) return other;
  try {
    return NextResponse.json(await updatePart(id, parsed.data, session!.user.id));
  } catch (e) {
    return failed(e);
  }
}

export async function DELETE(_req: NextRequest, { params }: Ctx) {
  const { session, res } = await requirePermission("takeoff.delete");
  if (res) return res;
  const { id } = await params;
  const locked = await requireProjectEdit(await projectOf.part(id), session!.user.id);
  if (locked) return locked;
  try {
    return NextResponse.json(await deletePart(id, session!.user.id));
  } catch (e) {
    return failed(e);
  }
}
