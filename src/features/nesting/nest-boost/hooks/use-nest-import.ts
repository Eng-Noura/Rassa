"use client";

import * as React from "react";
import { useImportMode } from "../../import-mode-dialog";
import { toast } from "sonner";
import { type NestCfg } from "../saved-nests";
import {
addFileParts,addNestParts,splitNestLoops,
thicknessFromName,parseDXF,syncUnplaced,type Counters,
type Group,type OptResult,type Settings
} from "../engine";
import { ImportEdit, PendingNest, ImportPreview } from "../import-types";

import { applyImportEdits, buildPreview, unclosedWarning } from "../import-preview";

type AskImportMode = ReturnType<typeof useImportMode>["ask"];

/** Importing DXF files and exported nest DXFs: read, review in a popup, then add to the parts list / sheets. */
export function useNestImport({
  groupsRef, counters, units, cfg, setCfg, resS, resultRef, askImportMode,
  readSettings, manualResult, setG, setMsg, clearGroups, flashRows, bump,
}: {
  groupsRef: React.RefObject<Group[]>;
  counters: React.RefObject<Counters>;
  units: string;
  cfg: NestCfg;
  setCfg: (c: NestCfg) => void;
  resS: Settings | null;
  resultRef: React.RefObject<OptResult | null>;
  askImportMode: AskImportMode;
  readSettings: (c: NestCfg) => Settings | null;
  manualResult: (S: Settings) => OptResult;
  setG: (g: Group[]) => void;
  setMsg: (text: string) => void;
  clearGroups: () => void;
  flashRows: (ids: number[]) => void;
  bump: () => void;
}) {
  // Files chosen but not added yet: the popup lists every part they contain; "Add" puts them in the list.
  const [pendingImport, setPendingImport] = React.useState<ImportPreview | null>(null);
  // What the person typed in the review popup for each NEW row (keyed by the row's group id): thickness / material / quantity.
  const [importEdits, setImportEdits] = React.useState<Record<number, ImportEdit>>({});
  // One value to fill into every new row at once.
  const [importBulk, setImportBulk] = React.useState<ImportEdit>({ th: "", material: "", qty: "" });
  // A nest DXF waiting for its thickness / material (asked in a popup instead of a browser prompt).
  const [pendingNest, setPendingNest] = React.useState<PendingNest | null>(null);

  /** Step 1: read the chosen files and show the popup. Nothing is added until "Add". */
  async function handleFiles(files: File[]) {
    if (!files.length) return;
    const parsedFiles: { f: File; r: ReturnType<typeof parseDXF> }[] = [];
    for (const f of files) parsedFiles.push({ f, r: parseDXF(await f.text()) });
    setImportEdits({});
    setImportBulk({ th: "", material: "", qty: "" });
    setPendingImport(buildPreview(groupsRef.current, counters.current, parsedFiles, +units));
  }

  /** Step 2: the "Add" button of the popup. */
  async function confirmImport() {
    const pi = pendingImport;
    if (!pi) return;
    const importHasParts = pi.files.some((x) => x.r.loops.length);
    const mode = importHasParts ? await askImportMode(groupsRef.current.length) : "add";
    if (mode === null) return; // cancelled: the review popup stays open
    setPendingImport(null);
    if (mode === "replace") clearGroups();
    const parsedFiles = pi.files;
    let gs = groupsRef.current;
    let text = "";
    let total = 0;
    const touched: number[] = [];
    for (const { f, r } of parsedFiles) {
      const before = new Map(gs.map((g) => [g.id, g.qty]));
      const added = addFileParts(gs, r.loops, f.name, pi.scale, counters.current, { labels: r.labels });
      for (const g of added.groups) if (before.get(g.id) !== g.qty) touched.push(g.id);
      gs = added.groups;
      total += added.count;
      text +=
        `${f.name}: ${r.loops.length} contours → ${added.count} part(s)` +
        (r.labels.length ? ` (quantity / thickness read from the drawing's QTY / thk notes for ${added.labelled} part(s))` : "") +
        (r.skip.length ? ` (unsupported/approximated: ${r.skip.join(", ")})` : "") +
        "\n";
    }
    const applied = applyImportEdits(gs, pi.rows, importEdits);
    gs = applied.groups;
    if (applied.edited) {
      for (let i = 0; i < touched.length; i++) touched[i] = applied.merged.get(touched[i]) ?? touched[i];
      text += `${applied.edited} row(s) edited in the review popup (thickness / material / quantity).\n`;
    }
    // a part without a thickness is not added at all
    const old = new Set(groupsRef.current.map((g) => g.id));
    const noThk = new Set(gs.filter((g) => !old.has(g.id) && !(g.th > 0)).map((g) => g.id));
    if (noThk.size) {
      gs = gs.filter((g) => !noThk.has(g.id));
      for (let i = touched.length - 1; i >= 0; i--) if (noThk.has(touched[i])) touched.splice(i, 1);
      total = Math.max(0, total - noThk.size);
      text += `${noThk.size} part(s) NOT added: no thickness. Import again and type it in the review popup.\n`;
      toast.error(`${noThk.size} part(s) were not added — they have no thickness`, { duration: 12000 });
    }
    setG(gs);
    const bad = parsedFiles.filter((x) => x.r.unclosed.length);
    for (const { f, r } of bad) text += unclosedWarning(f.name, r.unclosed.length);
    setMsg(text);
    if (touched.length) {
      toast.success(`Added ${total} part(s) from ${parsedFiles.length} file(s) — highlighted in the list`);
      flashRows(touched); // highlight what changed and scroll to the first new row
    }
    if (bad.length) toast.warning(`${bad.reduce((n, x) => n + x.r.unclosed.length, 0)} part(s) were NOT imported — their outline has a gap (see the message on the left)`, { duration: 12000 });
  }

  /**
   * Imports a nest DXF (sheet outlines with the parts placed on them, e.g. the file exported from here):
   * every part goes into the list and the sheets are rebuilt with each part where the DXF has it.
   */
  async function handleNestFile(f: File) {
    const r = parseDXF(await f.text());
    const nest = splitNestLoops(r.loops, +units);
    if (!nest.sheets.length) {
      toast.error("No sheets found — a nest DXF needs a rectangle for each sheet with the parts inside it.");
      return;
    }
    // thickness: from the drawing's note or the file name when there is one; material is typed in the popup
    const th0 = r.labels.find((l) => l.th && l.th > 0)?.th ?? thicknessFromName(f.name);
    setPendingNest({ f, r, nest, th: th0 ? String(th0) : "", material: "" });
  }

  /** The "Import nest" button of the nest popup: rebuilds the sheets with the thickness and material the person confirmed. */
  async function confirmNestImport() {
    const pn = pendingNest;
    if (!pn) return;
    const { f, r, nest } = pn;
    const th = Math.max(0, Number(pn.th.replace(",", ".")) || 0);
    if (!th) {
      toast.error("Enter the thickness — parts without one are not added");
      return;
    }
    const material = pn.material.trim();
    const nestMode = await askImportMode(groupsRef.current.length);
    if (nestMode === null) return; // cancelled: the nest popup stays open
    setPendingNest(null);
    if (nestMode === "replace") clearGroups();
    const maxW = Math.round(Math.max(...nest.sheets.map((x) => x.W)));
    const maxH = Math.round(Math.max(...nest.sheets.map((x) => x.H)));
    // with a nest already open the new sheets are added to it (they must fit its sheet size); otherwise the sheet size follows the file
    const cur = resultRef.current && resS ? resS : null;
    if (cur && (maxW > cur.W + 0.5 || maxH > cur.H + 0.5)) {
      toast.error(`The sheets in this file (${maxW}×${maxH}) are bigger than the sheet size of the current nest (${cur.W}×${cur.H}). Reset the nest first.`);
      return;
    }
    const c = cur ? cfg : { ...cfg, W: String(maxW), H: String(maxH) };
    const S = cur ?? readSettings(c);
    if (!S) {
      toast.error("Check the sheet settings (length, width, margin, spacing).");
      return;
    }
    const added = addNestParts(groupsRef.current, nest.sheets, f.name, counters.current, { th, material });
    if (!cur) setCfg(c);
    const res = manualResult(S);
    res.sheets.push(...added.sheets);
    res.manual = true;
    setG(added.groups);
    syncUnplaced(res, added.groups);
    bump();
    setMsg(
      `${f.name}: ${added.sheets.length} sheet(s), ${added.count} part(s) in ${added.groups.length} row(s)` +
        (material ? ` — ${material}` : "") +
        (th ? ` — ${th} mm` : " — thickness unknown, set it in the parts list") +
        (nest.stray ? `\n${nest.stray} loose contour(s) outside any sheet were ignored` : "") +
        (r.unclosed.length ? unclosedWarning(f.name, r.unclosed.length) : "") +
        "\nThe nest was rebuilt exactly as drawn; parts can still be moved by hand.",
    );
    if (r.unclosed.length) toast.warning(`${r.unclosed.length} part(s) were NOT imported — their outline has a gap (see the message on the left)`, { duration: 12000 });
    else toast.success(`Imported nest: ${added.sheets.length} sheet(s), ${added.count} part(s)`);
  }

  return {
    pendingImport, setPendingImport, importEdits, setImportEdits, importBulk, setImportBulk, handleFiles, confirmImport,
    pendingNest, setPendingNest, handleNestFile, confirmNestImport,
  };
}

export type NestImportState = ReturnType<typeof useNestImport>;
