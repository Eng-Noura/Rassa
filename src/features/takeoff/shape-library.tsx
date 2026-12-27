"use client";
// Left side of Add Part: categories, search and one card per shape.
import * as React from "react";
import { Pencil, Search } from "lucide-react";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { CATEGORIES, categoryOf, libraryShapes, type CategoryId, type LibraryKey } from "./shape-catalog";

const card = "flex min-h-20 flex-col items-center justify-center gap-1.5 rounded-lg border p-2 text-center text-xs outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring [&_svg]:h-7 [&_svg]:w-7";

export function ShapeLibrary({ selected, icons, onPick, onDraw, hide }: {
  selected: string;
  icons: Record<LibraryKey, React.ReactNode>;
  onPick: (shape: LibraryKey) => void;
  /** a shape that cannot be chosen here */
  hide?: LibraryKey;
  /** opens Manual Drawing; left out where the part cannot be drawn */
  onDraw?: () => void;
}) {
  const [category, setCategory] = React.useState<CategoryId>(() => categoryOf(selected));
  const [query, setQuery] = React.useState("");
  // an edited part is loaded after the window opens: follow it to its category
  const [seen, setSeen] = React.useState(selected);
  if (seen !== selected) { setSeen(selected); setCategory(categoryOf(selected)); }
  const shapes = libraryShapes(category, query).filter((s) => s.shape !== hide);
  const searching = query.trim() !== "";

  return (
    <aside className="flex min-w-0 flex-col gap-2 self-start" aria-label="Shape library">
      <div className="relative">
        <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
        <Input className="pl-8" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search shapes" aria-label="Search shapes" />
      </div>
      <div className="flex flex-wrap gap-1">
        {CATEGORIES.filter((c) => libraryShapes(c.id, "").some((s) => s.shape !== hide)).map((c) => (
          <button
            key={c.id} type="button" aria-pressed={!searching && category === c.id}
            onClick={() => { setCategory(c.id); setQuery(""); }}
            className={cn("rounded-md px-2.5 py-1.5 text-xs font-medium", !searching && category === c.id ? "bg-primary/10 text-primary" : "text-muted-foreground hover:bg-muted")}
          >
            {c.label}
          </button>
        ))}
      </div>
      <div className="grid grid-cols-3 gap-2">
        {shapes.map((s) => (
          <button
            key={s.shape} type="button" aria-pressed={selected === s.shape} onClick={() => onPick(s.shape)}
            className={cn(card, selected === s.shape ? "border-primary bg-primary/10 text-primary" : "border-border hover:bg-muted")}
          >
            {icons[s.shape]}
            {s.label}
          </button>
        ))}
        {onDraw && !searching && category === "basic" && (
          <button type="button" onClick={onDraw} className={cn(card, "border-dashed border-border hover:bg-muted")}>
            <Pencil />
            Custom (draw)
          </button>
        )}
      </div>
      {searching && !shapes.length && <p className="text-xs text-muted-foreground">No shape matches “{query.trim()}”. Use Manual Drawing for other outlines.</p>}
    </aside>
  );
}
