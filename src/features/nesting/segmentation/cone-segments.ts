// A split cone in the 2D nest: one "parent" row from the Part List; confirming it adds one "child" row per band
// (quantity = cones x pieces around). The parent is never nested, so before confirming nothing of it can be cut. Pure.
import { conePieces, type ConeSpec } from "@/lib/develop/cone";
import type { Counters, Group, Pt } from "../nest-boost/engine";

export function coneOf(g: Pick<Group, "seg">): ConeSpec | null {
  const plan = g.seg?.role === "parent" ? (g.seg.plan as { cone?: ConeSpec } | undefined) : undefined;
  return plan?.cone ?? null;
}
export const coneUnconfirmed = (g: Pick<Group, "seg">) => !!coneOf(g) && !g.seg!.childIds?.length;

/** Adds the pieces under their cone. Moves `counters` on. Does nothing for a row that is already confirmed. */
export function confirmCone(groups: Group[], parentId: number, counters: Counters): Group[] {
  const parent = groups.find((g) => g.id === parentId);
  if (!parent || !coneUnconfirmed(parent)) return groups;
  const children: Group[] = conePieces(coneOf(parent)!).map((p, i) => {
    const outer = p.outline as Pt[];
    const per = outer.reduce((s, a, k) => { const b = outer[(k + 1) % outer.length]; return s + Math.hypot(b[0] - a[0], b[1] - a[1]); }, 0);
    return {
      id: counters.id++, sn: ++counters.sn, name: `${parent.name}-${p.name}`,
      qty: parent.qty * p.count, th: parent.th, material: parent.material, outer, holes: [], w: p.w, h: p.h, area: p.areaMm2, per, exact: true,
      seg: { role: "child", planId: parent.seg!.planId, parentId, segId: p.name, label: `${parent.sn}-${i + 1}`, perParent: p.count },
    };
  });
  const marked: Group = { ...parent, seg: { ...parent.seg!, childIds: children.map((c) => c.id) } };
  return groups.flatMap((g) => (g.id === parentId ? [marked, ...children] : [g]));
}
