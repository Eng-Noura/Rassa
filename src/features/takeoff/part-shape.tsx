"use client";
// The part's picture in the Part List: built the same way 2D Nesting builds its rows, so the two always agree.
import * as React from "react";
import { PartThumb, StripThumb } from "@/features/nesting/nest-boost/components/part-thumbs";
import type { Group } from "@/features/nesting/nest-boost/engine";
import { collectPartListPlates } from "@/features/nesting/nest-boost/part-list-plates";
import { partRev } from "@/features/nesting/part-rev";
import { nestKindOf } from "@/features/nesting/part-routing";
import type { TakeoffDrawingRow, TakeoffPartRow } from "./types";

// one build per state of a part, however often the table is redrawn
const cache = new Map<string, Promise<Group | null>>();

function shapeOf(part: TakeoffPartRow) {
  const key = `${part.id}:${partRev(part)}`;
  let found = cache.get(key);
  if (!found) {
    const drawing = { drawingNumber: "", parts: [{ ...part, nestKind: null, nestPartId: null }] } as unknown as TakeoffDrawingRow;
    found = collectPartListPlates([drawing], { wanted: null, seen: new Set(), cnt: { id: 1, sn: 0, color: 0 } as never, units: "1", groups: [] })
      .then((r) => r.groups[0] ?? null)
      .catch(() => { cache.delete(key); return null; });
    cache.set(key, found);
  }
  return found;
}

/** The same shape as in the table, large. null until it is read, or when the part has none. */
export function PartShapeLarge({ part }: { part: TakeoffPartRow }) {
  const [found, setFound] = React.useState<{ key: string; g: Group | null } | null>(null);
  const key = `${part.id}:${partRev(part)}`;
  React.useEffect(() => {
    let live = true;
    void shapeOf(part).then((g) => { if (live) setFound({ key, g }); });
    return () => { live = false; };
  }, [part, key]);
  const g = found?.key === key ? found.g : null;
  if (!g) return null;
  return (
    <div className="flex flex-col items-center gap-1">
      <StripThumb g={g} w={280} h={112} />
      <span className="text-[11px] text-muted-foreground">{Math.round(g.w)} × {Math.round(g.h)} mm</span>
    </div>
  );
}

export function PartShape({ part }: { part: TakeoffPartRow }) {
  const box = React.useRef<HTMLSpanElement>(null);
  const [group, setGroup] = React.useState<Group | null>(null);
  const plate = nestKindOf(part.partType, part.geometry) === "2D";

  // rows far down the list load their drawing only when they are scrolled to
  React.useEffect(() => {
    if (!plate || !box.current) return;
    let live = true;
    const seen = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      seen.disconnect();
      void shapeOf(part).then((g) => { if (live) setGroup(g); });
    });
    seen.observe(box.current);
    return () => { live = false; seen.disconnect(); };
  }, [part, plate]);

  if (!plate) return null;
  return <span ref={box} className="flex h-10 w-[60px] shrink-0 items-center">{group && <PartThumb g={group} />}</span>;
}
