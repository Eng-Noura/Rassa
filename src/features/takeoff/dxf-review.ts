// Part List DXF import on top of the 2D Nesting reader: same parts, same "Review before adding" rows.
import { addFileParts, type Group } from "@/features/nesting/nest-boost/engine";
import type { ImportPreview } from "@/features/nesting/nest-boost/import-types";
import { guessFromFileName } from "@/server/calc/dxf-import";

export function partListPreview(files: ImportPreview["files"], scale: number) {
  const counters = { id: 1, sn: 0, color: 0 } as Parameters<typeof addFileParts>[4];
  let groups: Group[] = [];
  const rows: ImportPreview["rows"] = [];
  const names = new Map<number, string>(); // group id -> Part List description
  for (const { f, r } of files) {
    const known = new Set(groups.map((g) => g.id));
    groups = addFileParts(groups, r.loops, f.name, scale, counters, { labels: r.labels }).groups;
    const added = groups.filter((g) => !known.has(g.id));
    const base = guessFromFileName(f.name).description;
    added.forEach((g, i) => names.set(g.id, added.length === 1 ? base : `${base} #${i + 1}`));
  }
  for (const g of groups) {
    const file = files.find((x) => x.f.name === g.name)?.f.name ?? g.name;
    rows.push({ g, file, status: "new", add: g.qty });
  }
  return { preview: { scale, files, rows } satisfies ImportPreview, names };
}
