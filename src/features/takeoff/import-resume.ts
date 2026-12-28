// A key for every Excel row, built from what the row says (not from its row number, so inserting a row in the sheet
// does not shift the others). The server keeps it on the saved part, which is how a cut-off import is continued.
import type { ExcelRow } from "./parts-excel";

function hash(text: string): string {
  let a = 0x811c9dc5, b = 0x01000193;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    a = Math.imul(a ^ c, 0x01000193);
    b = Math.imul(b ^ c, 0x85ebca6b);
  }
  return (a >>> 0).toString(36) + (b >>> 0).toString(36);
}

/** Same order as `rows`. Identical rows are told apart by which copy they are (#1, #2...). */
export function rowSourceKeys(rows: ExcelRow[]): string[] {
  const seen = new Map<string, number>();
  return rows.map((r) => {
    const h = hash(JSON.stringify([r.kind, r.label, r.description, r.pos, r.assembly, r.sets, r.qtyPerSet, r.scope, r.workOrder, r.remark, r.body]));
    const n = (seen.get(h) ?? 0) + 1;
    seen.set(h, n);
    return `${h}#${n}`;
  });
}
