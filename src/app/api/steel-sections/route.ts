import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requirePermission } from "@/server/api/guard";
import { prisma } from "@/server/db/client";
import { sectionKey } from "@/server/calc/steel-sections";

// The company's own sections (the standard tables live in code). Anyone who can see the Part List reads them,
// anyone who can create parts adds / corrects one, anyone who can edit parts removes one.
export async function GET() {
  const { res } = await requirePermission("takeoff.view");
  if (res) return res;
  const rows = await prisma.linearSection.findMany({ where: { category: "PROFILE", active: true }, orderBy: { designation: "asc" } });
  return NextResponse.json(rows.map(toDto));
}

// Company sections are PROFILE rows of linear_sections (it replaced the old steel_sections table).
function toDto(r: { id: string; designation: string; weightPerMeterKg: unknown; paintAreaPerMeterM2: unknown }) {
  return {
    id: r.id,
    name: r.designation,
    weightPerMeter: Number(r.weightPerMeterKg),
    paintAreaPerMeter: r.paintAreaPerMeterM2 === null ? null : Number(r.paintAreaPerMeterM2),
  };
}

const createSchema = z.object({
  name: z.string().trim().min(1, "Name is required").max(60),
  weightPerMeter: z.number().min(0.0001, "Weight per metre must be more than 0").positive("Weight per metre must be more than 0").max(5000),
  paintAreaPerMeter: z.number().min(0.0001).max(100).nullable().optional(),
});

// Saving a name that already exists (custom) updates its weight.
export async function POST(req: NextRequest) {
  const { res } = await requirePermission("takeoff.create");
  if (res) return res;
  const parsed = createSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid section" }, { status: 400 });
  const { name, weightPerMeter, paintAreaPerMeter } = parsed.data;
  const designation = name.replace(/\s+/g, " ").toUpperCase(); // same form as canonicalDesignation() for a PROFILE
  const profiles = await prisma.linearSection.findMany({ where: { category: "PROFILE" }, select: { id: true, designation: true } });
  const existing = profiles.find((p) => sectionKey(p.designation) === sectionKey(name));
  const values = { weightPerMeterKg: weightPerMeter, paintAreaPerMeterM2: paintAreaPerMeter ?? null, active: true };
  const row = existing
    ? await prisma.linearSection.update({ where: { id: existing.id }, data: values })
    : await prisma.linearSection.create({ data: { category: "PROFILE", profileFamily: "OTHER", designation, ...values } });
  return NextResponse.json(toDto(row), { status: 201 });
}

export async function DELETE(req: NextRequest) {
  const { res } = await requirePermission("takeoff.edit");
  if (res) return res;
  const id = req.nextUrl.searchParams.get("id");
  if (!id) return NextResponse.json({ error: "id is required" }, { status: 400 });
  // Parts and stock may reference a section, so it is hidden rather than deleted.
  await prisma.linearSection.updateMany({ where: { id, category: "PROFILE" }, data: { active: false } });
  return NextResponse.json({ ok: true });
}
