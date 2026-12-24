import { prisma } from "@/server/db/client";
import { ensureNestInSync } from "./nest-sync-guard";
import { classify, findGrade, r1, type ReqRow, type ReqType } from "@/features/material-usage/requirements";

/** The steel the Part List needs, in kg per material / thickness / section. Used by Pricing. */
export async function getMaterialRequirements(projectId: string): Promise<{ rows: Pick<ReqRow, "id" | "type" | "grade" | "spec" | "thicknessMm" | "required" | "weightKg">[] }> {
  await ensureNestInSync(projectId);
  const parts = await prisma.takeoffPart.findMany({
    where: { drawing: { projectId }, partType: { not: "ACCESSORY" } },
    select: { partType: true, description: true, material: true, thicknessMm: true, qty: true, weightKg: true },
  });
  const groups = new Map<string, { type: ReqType; spec: string; grade: string; th: number | null; kg: number }>();
  for (const p of parts) {
    const grade = p.material?.trim() || findGrade(p.description) || "—";
    const type: ReqType = p.partType === "PIPE" ? "Pipe" : p.partType === "HOT_ROLLED" ? (classify(p.description) === "Flat" ? "Flat" : "Profile") : "Plate";
    const th = p.thicknessMm ?? null;
    const spec = type === "Plate" ? `${p.partType === "CONE" ? "Cone plate" : "PL"} ${th ?? "?"} mm` : type === "Pipe" ? `${p.description}${th ? ` · ${th} mm wall` : ""}` : p.description;
    const key = `${type}|${spec}|${grade}`;
    const g = groups.get(key) ?? { type, spec, grade, th, kg: 0 };
    g.kg += p.weightKg;
    groups.set(key, g);
  }
  const order: Record<ReqType, number> = { Plate: 0, Pipe: 1, Profile: 2, Flat: 3, Other: 4 };
  const rows = [...groups].map(([id, g]) => ({ id, type: g.type, grade: g.grade, spec: g.spec, thicknessMm: g.th, required: r1(g.kg), weightKg: r1(g.kg) }));
  rows.sort((a, b) => order[a.type] - order[b.type] || (a.thicknessMm ?? 0) - (b.thicknessMm ?? 0) || a.spec.localeCompare(b.spec));
  return { rows };
}
