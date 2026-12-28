import type { TakeoffDrawingRow } from "@/features/takeoff/types";
import { nestKindOf, nestShapeOf, plainRectangleMm, plateBoxMm } from "@/features/nesting/part-routing";
import { addFileParts, addManualPart, parseDXF, type Counters, type Group, type Pt } from "./engine";
import { UNIT_SCALE } from "./nest-helpers";
import { partRev } from "../part-rev";
import { elbowPieces, elbowPlate, type ElbowShape } from "@/lib/develop/elbow";
import { coneSplitProblem, isSplit, type ConeSpec } from "@/lib/develop/cone";
import { derived } from "@/lib/geometry/exact-geometry";
import { SketchSchema } from "@/lib/sketch/model";
import { sketchProfile } from "@/lib/sketch/profile";

/** Outline and holes (mm) from the saved sketch of a part; null when it has none or its size no longer matches. */
async function drawnLoops(partId: string, box: { l: number; w: number }): Promise<Pt[][] | null> {
  try {
    const res = await fetch(`/api/takeoff/parts/${partId}/sketch`);
    if (!res.ok) return null;
    const sketch = SketchSchema.safeParse(((await res.json()) as { sketch: unknown }).sketch);
    const profile = sketch.success ? sketchProfile(sketch.data) : null;
    if (!profile?.ok) return null;
    const shape = derived(profile.region);
    const sizes = [shape.extentXMm, shape.extentYMm].sort((a, b) => b - a);
    const stored = [box.l, box.w].sort((a, b) => b - a);
    if (sizes.some((v, i) => Math.abs(v - stored[i]) > 0.5)) return null;
    return [shape.outline, ...shape.holes].map((loop) => loop.map((p): Pt => [p.x, p.y]));
  } catch {
    return null;
  }
}

/** Turns the plates of the Part List into nest rows. `seen` and `cnt` are updated as plates are added. */
export async function collectPartListPlates(
  drawings: TakeoffDrawingRow[],
  { wanted, seen, cnt, units, groups }: { wanted: Set<string> | null; seen: Set<string>; cnt: Counters; units: string; groups: Group[] },
) {
  let gs = groups;
  let text = "";
  let ok = 0;
  const skipped: string[] = [];

  for (const d of drawings) {
    for (const part of d.parts) {
      if (wanted && !wanted.has(part.id)) continue;
      const label = `${d.drawingNumber} #${part.itemNo} ${part.description}`;
      // Only plates are nested in 2D; everything else goes to the 1D tool.
      if (nestKindOf(part.partType, part.geometry) !== "2D") {
        if (!wanted) continue; // bulk import: silently leave 1D parts to the 1D tool
        skipped.push(part.partType === "ACCESSORY"
          ? `${label}: accessories are bought-out items and are not nested`
          : `${label}: ${part.partType} is not a plate — use the 1D tool`);
        continue;
      }
      if (seen.has(part.id)) { skipped.push(`${label}: already imported`); continue; }
      // a plate that was made FROM this nest is already in it
      if (part.nestKind === "2D" && part.nestPartId !== null) { skipped.push(`${label}: it came from this nest`); continue; }
      if (part.qty <= 0) { skipped.push(`${label}: qty is 0`); continue; }
      // An elbow is one row; its segments are added when the person confirms them (never nested as its stacked rectangle)
      const elbow = (part.geometry as { elbow?: ElbowShape } | null)?.elbow;
      if (elbow) {
        const spec = { ...elbow, thk: part.thicknessMm ?? 0 };
        if (!elbowPieces(spec).length) { skipped.push(`${label}: the elbow sizes are not valid`); continue; }
        const e = elbowPlate(spec);
        const added = addManualPart([], { kind: "rect", w: e.lengthMm, h: e.widthMm }, { name: part.description, th: spec.thk, material: part.material ?? "", qty: part.qty }, cnt);
        if ("error" in added) { skipped.push(`${label}: ${added.error}`); continue; }
        const { shape: _box, ...row } = added.groups[0];
        gs = [...gs, { ...row, area: e.netAreaM2 * 1e6, exact: true, partId: part.id, partRev: partRev(part), seg: { role: "parent", planId: `E${part.id}`, childIds: [], plan: { elbow: spec } } }];
        seen.add(part.id);
        ok++;
        text += `${label}: ${part.qty} pcs, elbow → confirm its ${spec.gores} segments in the list\n`;
        continue;
      }
      // A split cone is one row too; its pieces are added when the person confirms them
      const cg = part.geometry as { d1?: number; d2?: number; height?: number; around?: number; along?: number } | null;
      if (part.partType === "CONE" && cg && isSplit(cg)) {
        const mm = (v: number | undefined) => Math.round((v ?? 0) * 1e6) / 1e3;
        const spec: ConeSpec = { d1: mm(cg.d1), d2: mm(cg.d2), h: mm(cg.height), around: cg.around ?? 1, along: cg.along ?? 1 };
        const problem = coneSplitProblem(spec);
        if (problem) { skipped.push(`${label}: ${problem}`); continue; }
        const added = addManualPart([], { kind: "cone", d1: spec.d1, d2: spec.d2, h: spec.h }, { name: part.description, th: part.thicknessMm ?? 0, material: part.material ?? "", qty: part.qty }, cnt);
        if ("error" in added) { skipped.push(`${label}: ${added.error}`); continue; }
        const { shape: _whole, ...row } = added.groups[0];
        gs = [...gs, { ...row, exact: true, partId: part.id, partRev: partRev(part), seg: { role: "parent", planId: `C${part.id}`, childIds: [], plan: { cone: spec } } }];
        seen.add(part.id);
        ok++;
        text += `${label}: ${part.qty} pcs, split cone → confirm its ${spec.around * spec.along} pieces in the list\n`;
        continue;
      }
      // A curved plate (Arc) typed in the Part List has no DXF: its radius / width / angle give the real outline.
      const typed = !part.dxf?.valid ? nestShapeOf(part) : null;
      if (typed) {
        const added = addManualPart([], typed, { name: part.description, th: part.thicknessMm ?? 0, material: part.material ?? "", qty: part.qty }, cnt);
        if ("error" in added) { skipped.push(`${label}: ${added.error}`); continue; }
        // link the row to its Part List part, like every imported plate (name, thickness, material and quantity stay one thing)
        // added to an empty list and appended: two parts with the same description and shape keep a row each
        gs = [...gs, { ...added.groups[0], partId: part.id, partRev: partRev(part) }];
        seen.add(part.id);
        ok++;
        text += `${label}: ${part.qty} pcs, ${part.material ? `${part.material}, ` : ""}${part.thicknessMm ?? "?"} mm → typed-in ${typed.kind} outline\n`;
        continue;
      }
      // A plate with no DXF is nested from its outer Length x Width (mm, scale 1).
      const rect = !part.dxf?.valid ? plateBoxMm(part) : null;
      const boxOnly = !!rect && !plainRectangleMm(part);
      if (!rect) {
        if (!part.dxf) { skipped.push(`${label}: no DXF`); continue; }
        if (!part.dxf.valid) { skipped.push(`${label}: DXF invalid`); continue; }
      }
      // a drawn plate keeps its sketch even when no DXF was attached: nest the drawn shape, not the box around it
      const drawn = rect && boxOnly ? await drawnLoops(part.id, rect) : null;
      let loops: Pt[][];
      let scale: number;
      if (drawn) {
        loops = drawn;
        scale = 1;
      } else if (rect) {
        loops = [[[0, 0], [rect.l, 0], [rect.l, rect.w], [0, rect.w]]];
        scale = 1;
      } else {
        const r = await fetch(`/api/takeoff/parts/${part.id}/dxf`);
        if (!r.ok) { skipped.push(`${label}: could not read file`); continue; }
        loops = parseDXF(await r.text()).loops;
        scale = UNIT_SCALE[part.dxf?.unitsDetected ?? "mm"] ?? +units;
      }
      const added = addFileParts(gs, loops, part.description, scale, cnt, {
        th: part.thicknessMm ?? 0,
        material: part.material ?? "",
        qty: part.qty,
        partId: part.id, // links the row to its Part List part: name, thickness, material and quantity stay one thing
      });
      gs = added.groups.map((g) => (g.partId === part.id ? { ...g, partRev: partRev(part) } : g));
      seen.add(part.id);
      ok++;
      const matLbl = part.material ? `${part.material}, ` : "";
      text += `${label}: ${part.qty} pcs, ${matLbl}${part.thicknessMm ?? "?"} mm → ${boxOnly && !drawn ? "outer rectangle only (cutting needs a DXF)" : `${added.count} contour(s)`}\n`;
    }
  }

  return { groups: gs, text, ok, skipped };
}
