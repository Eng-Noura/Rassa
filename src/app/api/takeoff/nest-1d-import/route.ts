import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requirePermission } from "@/server/api/guard";
import { requireProjectEdit, projectOf } from "@/server/api/project-guard";
import { importNestPieces } from "@/server/services/nest-1d-import.service";

const itemSchema = z.object({
  // set when the piece comes from the project's own 1D nest: links the part to that piece
  nestPartId: z.number().int().nonnegative().optional(),
  name: z.string().max(200),
  profile: z.string().max(100),
  material: z.string().max(100),
  lengthMm: z.number().positive(),
  qty: z.number().int().positive(),
  partType: z.enum(["FLAT_BAR", "BAR", "HOT_ROLLED", "PIPE"]),
  // typed in by the person where the nest does not say (a profile that is not in the weight table, an unreadable pipe size)
  weightPerMeter: z.number().positive().optional(),
  odMm: z.number().positive().optional(),
  thicknessMm: z.number().positive().optional(),
});

const bodySchema = z.object({
  projectId: z.string().min(1),
  drawingId: z.string().min(1),
  items: z.array(itemSchema).min(1).max(500), // only what the person picked
});

// POST { projectId, drawingId, items } — the picked pieces into that drawing. Returns { results }.
export async function POST(req: NextRequest) {
  const { session, res } = await requirePermission("takeoff.create");
  if (res) return res;
  const body = bodySchema.safeParse(await req.json().catch(() => null));
  if (!body.success) return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  const { projectId, drawingId, items } = body.data;
  const locked = await requireProjectEdit(projectId, session!.user.id);
  if (locked) return locked;
  if ((await projectOf.drawing(drawingId)) !== projectId) return NextResponse.json({ error: "Not found" }, { status: 404 });
  try {
    return NextResponse.json({ results: await importNestPieces(drawingId, items, session!.user.id) });
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : "Import failed" }, { status: 400 });
  }
}
