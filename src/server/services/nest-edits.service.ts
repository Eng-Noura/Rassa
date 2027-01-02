// Nest -> Part List: what was typed in the nest table (name, material, thickness, quantity) is written to the linked part.
// The nest itself is left as it is (no reset); only its rows' revision stamps are brought up to date.
import { extractEdits } from "@/server/calc/nest-link";
import { partRev } from "@/features/nesting/part-rev";
import { loadSpecs } from "./nest-link.service";
import { mutateWorkspace } from "./nesting-workspace.service";
import { findLegacyParts } from "./part-store";
import { updatePart } from "./takeoff.service";

type Row = { partId?: string; partRev?: string };

/** True when a part was changed: the open tab then reads the nest again. */
export async function applyNestEdits(projectId: string, data: unknown, userId: string): Promise<boolean> {
  const edits = extractEdits(data, "2D", await loadSpecs(projectId));
  if (!edits.length) return false;
  const before = new Map((await findLegacyParts({ projectId })).map((p) => [p.id, p]));
  const done = new Set<string>();
  for (const { partId, patch } of edits) {
    const part = before.get(partId);
    if (!part) continue;
    try {
      await updatePart(partId, { ...part, ...patch } as unknown as Parameters<typeof updatePart>[1], userId, { keepNests: true });
      done.add(partId);
    } catch (e) {
      console.error("[nest-edits] could not write a nest edit to the Part List", e);
    }
  }
  if (!done.size) return false;
  const revs = new Map((await findLegacyParts({ projectId })).filter((p) => done.has(p.id)).map((p) => [p.id, partRev(p)]));
  const stamp = (rows: Row[] | undefined) => rows?.map((r) => (r.partId && revs.has(r.partId) ? { ...r, partRev: revs.get(r.partId) } : r));
  await mutateWorkspace(projectId, "2D", userId, (d) => {
    const w = d as { groups?: Row[]; savedNests?: { groups?: Row[] }[] };
    return { ...w, groups: stamp(w.groups), ...(w.savedNests ? { savedNests: w.savedNests.map((n) => (n.groups ? { ...n, groups: stamp(n.groups) } : n)) } : {}) };
  });
  return true;
}
