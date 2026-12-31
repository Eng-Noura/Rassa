// Reads what projectAnswer() needs. The nesting engines are loaded only when a question is asked.
import { LOW_USE, type Fact, type Facts, type LowSheet } from "./assistant-project";

async function get(url: string) {
  const res = await fetch(url, { cache: "no-store" });
  if (!res.ok) throw new Error(url);
  return res.json();
}

export async function loadFacts(projectId: string, fact: Fact): Promise<Facts> {
  const facts: Facts = { parts: [], nest2d: null, nest1d: null };
  if (fact === "material" || fact === "thickness" || fact === "parts") {
    const drawings: { parts?: { description: string; partType: string; material: string | null; thicknessMm: number | null }[] }[] = await get(`/api/takeoff/drawings?projectId=${projectId}`);
    facts.parts = drawings.flatMap((d) => d.parts ?? []).map((p) => ({ name: p.description, partType: p.partType, material: p.material, thicknessMm: p.thicknessMm }));
  } else if (fact === "segment") {
    const [{ data }, { decodeSnapshot }, { makeSettings }, { classifyAll }] = await Promise.all([
      get(`/api/nesting/workspace?kind=2D&projectId=${projectId}`), import("@/features/nesting/nest-boost/persist"),
      import("@/features/nesting/nest-boost/engine"), import("@/features/nesting/segmentation/fit"),
    ]);
    const snap = decodeSnapshot(data);
    if (snap?.groups.length) {
      // the same rule as the "Needs segmentation" button on the 2D Nesting page
      const c = snap.cfg;
      const v = { W: Number(c.W), H: Number(c.H), mg: Number(c.mg), gp: Number(c.gp), cell: Number(c.cell), ro: Number(c.ro) };
      const fit = classifyAll(snap.groups, makeSettings(v));
      facts.segment = { names: snap.groups.filter((g) => !g.seg && fit.get(g.id)?.status === "NEEDS_SEGMENTATION").map((g) => g.name) };
    }
  } else if (fact === "bars") {
    const [{ data }, { overallStats }] = await Promise.all([get(`/api/nesting/workspace?kind=1D&projectId=${projectId}`), import("@/features/nesting/nest-boost-1d/engine")]);
    if (data?.result?.layouts?.length) facts.nest1d = { bars: overallStats(data.result, data.sources ?? []).bars };
  } else {
    const [{ data }, { decodeSnapshot }, { sheetStats, placedCounts, leftOf }] = await Promise.all([
      get(`/api/nesting/workspace?kind=2D&projectId=${projectId}`), import("@/features/nesting/nest-boost/persist"), import("@/features/nesting/nest-boost/engine"),
    ]);
    const snap = decodeSnapshot(data);
    const S = snap?.resS;
    if (snap?.result?.sheets.length && S) {
      // the same sums as the Results summary on the 2D Nesting page
      let area = 0, used = 0, placed = 0;
      const low: LowSheet[] = [];
      for (const [i, sh] of snap.result.sheets.entries()) {
        const st = sheetStats(sh, S), a = (sh.W ?? S.W) * (sh.H ?? S.H);
        area += a; used += (st.utilization / 100) * a; placed += st.parts;
        if (st.parts && st.utilization < LOW_USE) low.push({ sheet: i + 1, use: st.utilization });
      }
      const counts = placedCounts(snap.result);
      facts.nest2d = { sheets: snap.result.sheets.length, use: area ? (100 * used) / area : 0, placed, low, left: snap.groups.reduce((n, g) => n + leftOf(g, counts), 0) };
    }
  }
  return facts;
}
