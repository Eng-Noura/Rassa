// An elbow in the 2D nest: one "parent" row from the Part List; confirming it adds its segments as "child" rows.
// The parent is never nested (role "parent"), so before confirming nothing of it can be cut. Pure.
import { elbowPieces, type ElbowSpec } from "@/lib/develop/elbow";
import type { Counters, Group, Pt } from "../nest-boost/engine";

export function elbowOf(g: Pick<Group, "seg">): ElbowSpec | null {
  const plan = g.seg?.role === "parent" ? (g.seg.plan as { elbow?: ElbowSpec } | undefined) : undefined;
  return plan?.elbow ?? null;
}
export const elbowUnconfirmed = (g: Pick<Group, "seg">) => !!elbowOf(g) && !g.seg!.childIds?.length;

/** Adds the segments under their elbow. Moves `counters` on. Does nothing for a row that is already confirmed. */
export function confirmElbow(groups: Group[], parentId: number, counters: Counters): Group[] {
  const parent = groups.find((g) => g.id === parentId);
  if (!parent || !elbowUnconfirmed(parent)) return groups;
  const children: Group[] = elbowPieces(elbowOf(parent)!).map((p, i) => {
    const outer = p.outline as Pt[];
    const per = outer.reduce((s, a, k) => { const b = outer[(k + 1) % outer.length]; return s + Math.hypot(b[0] - a[0], b[1] - a[1]); }, 0);
    return {
      id: counters.id++, sn: ++counters.sn, name: `${parent.name}-${p.name} (seam at ${p.seam})`,
      qty: parent.qty, th: parent.th, material: parent.material, outer, holes: [], w: p.w, h: p.h, area: p.areaMm2, per, exact: true,
      seg: { role: "child", planId: parent.seg!.planId, parentId, segId: p.name, label: `${parent.sn}-${i + 1}` },
    };
  });
  const marked: Group = { ...parent, seg: { ...parent.seg!, childIds: children.map((c) => c.id) } };
  return groups.flatMap((g) => (g.id === parentId ? [marked, ...children] : [g]));
}
