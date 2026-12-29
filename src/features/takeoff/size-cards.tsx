"use client";
// Middle of Add Part for rods, flat bars, square bars and pipes: one card per stock size.
import * as React from "react";
import { cn } from "@/lib/utils";
import { FLAT_SIZES, PIPES, ROD_SIZES, SQUARE_SIZES, pipeKgPerM } from "./standard-sizes";
import type { OneD } from "./shape-menu";

interface Item { key: string; title: string; note?: string; on: boolean; press: () => void }

function Cards({ heading, items }: { heading: string; items: Item[] }) {
  return (
    <>
      <p className="mb-1.5 mt-1 text-sm font-semibold text-foreground">{heading}</p>
      <div className="grid grid-cols-3 gap-2 xl:grid-cols-4">
        {items.map((i) => (
          <button key={i.key} type="button" aria-pressed={i.on} onClick={i.press} className={cn("flex min-h-14 flex-col items-center justify-center rounded-lg border p-1.5 text-center text-xs font-medium outline-none focus-visible:ring-2 focus-visible:ring-ring", i.on ? "border-primary bg-primary/10 text-primary" : "border-border bg-card hover:bg-muted")}>
            {i.title}
            {i.note && <span className="text-[10px] font-normal text-muted-foreground">{i.note}</span>}
          </button>
        ))}
      </div>
      {!items.length && <p className="text-xs text-muted-foreground">No size matches. Type it in the form.</p>}
    </>
  );
}

export function SizeCards({ kind, query, od, wall, diameter, side, width, onPipe, onRod, onSquare, onFlat }: {
  kind: OneD;
  query: string;
  /** what the form holds now, to mark the matching card */
  od: string; wall: string; diameter: string; side: string; width: string;
  onPipe: (od: number, wall: number) => void;
  onRod: (diameter: number) => void;
  onSquare: (side: number) => void;
  onFlat: (width: number, thickness: number) => void;
}) {
  // a pipe is picked in two steps: the size, then its wall thickness
  const [dn, setDn] = React.useState<number | null>(null);
  const clean = (s: string) => s.toLowerCase().replace(/[\s″"ø]+/g, "").replace("×", "x");
  const match = (items: Item[]) => items.filter((i) => clean(`${i.title} ${i.note ?? ""}`).includes(clean(query)));

  if (kind === "rod") return <Cards heading="Rods" items={match(ROD_SIZES.map((d) => ({ key: String(d), title: `Ø${d}`, on: diameter === String(d), press: () => onRod(d) })))} />;
  if (kind === "bar") return <Cards heading="Square bars" items={match(SQUARE_SIZES.map((d) => ({ key: String(d), title: `${d}×${d}`, on: side === String(d), press: () => onSquare(d) })))} />;
  if (kind === "flatbar") return <Cards heading="Flat bars" items={match(FLAT_SIZES.map(([w, t]) => ({ key: `${w}x${t}`, title: `${w}×${t}`, on: width === String(w) && wall === String(t), press: () => onFlat(w, t) })))} />;

  const picked = PIPES.find((p) => p.dn === dn);
  if (picked && !query.trim()) {
    return (
      <>
        <button type="button" className="text-xs font-medium text-primary hover:underline" onClick={() => setDn(null)}>← All pipe sizes</button>
        <Cards heading={`DN${picked.dn}, ${picked.nps}″, Ø${picked.od}`} items={picked.walls.map(([t, sch, mark]) => ({
          key: String(t), title: `${t} mm`,
          note: [sch && `SCH ${sch}`, mark, `${pipeKgPerM(picked.od, t).toFixed(2)} kg/m`].filter(Boolean).join(", "),
          on: od === String(picked.od) && wall === String(t), press: () => onPipe(picked.od, t),
        }))} />
      </>
    );
  }
  return (
    <Cards heading="Pipes (ASME B36.10M)" items={match(PIPES.map((p) => ({
      key: String(p.dn), title: `DN${p.dn}, ${p.nps}″`, note: `Ø${p.od}`, on: od === String(p.od),
      press: () => {
        setDn(p.dn);
        onPipe(p.od, (p.walls.find((w) => w[2] === "STD") ?? p.walls[0])[0]);
      },
    })))} />
  );
}
