"use client";
// Left side of Add Part: categories, search and the shape cards.
import * as React from "react";
import { ChevronRight, Clock, Hexagon, Pencil, Search, Shapes, Star } from "lucide-react";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { LIBRARY, libraryShapes, type LibraryKey } from "./shape-catalog";
import { BASIC, LINEAR, SHEET_METAL, SOON_SHAPES, type MenuItem, type OneD } from "./shape-menu";
import { thumbMesh, type Thumb } from "./shape-3d";
import { ShapeView3D } from "./shape-view-3d";
import { PROFILE_FAMILIES, sectionMesh } from "./section-mesh";
import type { SectionDef } from "@/server/calc/steel-sections";
import type { Stored } from "./shape-menu";

const card = "relative flex min-h-[5.5rem] flex-col items-center justify-center gap-1 rounded-lg border bg-card p-1.5 text-center text-xs font-medium leading-tight outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-default";
const on = "border-primary bg-primary/10 text-primary", off = "border-border hover:bg-muted";
const row = "flex w-full items-center gap-2 rounded-md px-2 py-1 text-left text-xs font-medium hover:bg-muted disabled:cursor-default disabled:text-muted-foreground/60 disabled:hover:bg-transparent";
const Soon = () => <span className="absolute right-1 top-1 rounded bg-muted px-1 text-[9px] font-normal text-muted-foreground">Soon</span>;

export function ShapeLibrary({ linear, selected, icons, sections, profile, onSection, onPick, onOpen1d, onDraw, onCategory, branchCards, coneCards, sizeCards, hide, favorites, recent, templates, onStar, onTemplate, onRemoveTemplate }: {
  selected: string;
  icons: Record<LibraryKey, React.ReactNode>;
  /** the steel section library, the profile now typed, and what to do when a size is pressed */
  sections: SectionDef[];
  profile: string;
  onSection: (name: string) => void;
  onPick: (shape: LibraryKey) => void;
  /** opens a cut-to-length (1D) form; left out where the part cannot change its kind */
  onOpen1d?: (kind: OneD) => void;
  /** the bar / pipe kind the form is on, marked in the list */
  linear?: OneD | null;
  onDraw?: () => void;
  /** opens a sheet metal form as its category is pressed; left out while editing a part */
  onCategory?: (shape: LibraryKey) => void;
  /** the branch types, listed one under the other beside the 3D view */
  branchCards?: React.ReactNode;
  /** the cone types and their methods */
  coneCards?: React.ReactNode;
  /** the size cards of a rod, flat bar, square bar or pipe */
  sizeCards?: (kind: OneD, query: string) => React.ReactNode;
  hide?: LibraryKey;
  favorites: LibraryKey[];
  recent: LibraryKey[];
  templates: Stored[];
  onStar: (shape: LibraryKey) => void;
  onTemplate: (t: Stored) => void;
  onRemoveTemplate: (name: string) => void;
}) {
  const [category, setCategory] = React.useState("basic");
  const [query, setQuery] = React.useState("");
  const searching = query.trim() !== "";
  // a cone picked from anywhere (a basic shape, a part being edited) shows the cone cards
  const [seen, setSeen] = React.useState("");
  if (selected !== seen) {
    setSeen(selected);
    if (selected === "Cone" && coneCards) setCategory("cones");
  }
  // Profiles: first the families, then the sizes of one
  const [family, setFamily] = React.useState<string | null>(null);
  const profiles = category === "profile" && !!onOpen1d;

  const stockKind = !!onOpen1d && LINEAR.some((i) => i.id === category && i.id !== "profile") ? (category as OneD) : null;

  const sizes = !profiles ? [] : sections.filter((s) =>
    searching ? s.name.toLowerCase().replace(/\s+/g, "").includes(query.toLowerCase().replace(/\s+/g, "")) : s.family === family,
  ).slice(0, 200);

  const shapeCard = (key: LibraryKey) => {
    if (key === hide || SOON_SHAPES.includes(key)) return null;
    const label = LIBRARY.find((s) => s.shape === key)?.label ?? key;
    const starred = favorites.includes(key);
    return (
      <div key={key} className="relative">
        <button type="button" aria-pressed={selected === key} onClick={() => onPick(key)} className={cn(card, "w-full [&_svg]:h-8 [&_svg]:w-8 [&_svg]:text-primary", selected === key ? on : off)}>
          {icons[key]}
          {label}
        </button>
        <button type="button" aria-pressed={starred} aria-label={`Favorite ${label}`} onClick={() => onStar(key)} className="absolute right-1 top-1">
          <Star className={cn("h-3 w-3", starred ? "fill-amber-400 text-amber-500" : "text-muted-foreground/40")} />
        </button>
      </div>
    );
  };
  const metalCard = (i: MenuItem & { thumb: Thumb; card: string }) => {
    const ready = !i.soon && !!i.shapes?.some((s) => s !== hide);
    return (
      <button key={i.id} type="button" disabled={!ready} title={ready ? undefined : "Coming soon"} onClick={() => (i.shapes!.length > 1 && i.id !== "cylinders" ? setCategory(i.id) : onPick(i.shapes![0]))} className={cn(card, "h-24", off)}>
        <ShapeView3D faces={thumbMesh(i.thumb)} label="" className={cn("h-14 w-full", !ready && "opacity-45")} />
        {i.card}
        {!ready && <Soon />}
      </button>
    );
  };
  const custom = onDraw && (
    <button key="custom" type="button" onClick={onDraw} className={cn(card, off)}><Hexagon className="h-8 w-8 text-primary" />Custom</button>
  );
  const nav = (id: string, label: string, icon: React.ReactNode) => (
    <button key={id} type="button" aria-pressed={category === id && !searching && !linear} onClick={() => { setCategory(id); setQuery(""); }} className={cn(row, category === id && !searching && !linear && "bg-primary/10 text-primary")}>
      {icon}<span className="flex-1">{label}</span>
    </button>
  );
  const picked = SHEET_METAL.find((i) => i.id === category);
  const heading = "mb-1.5 mt-1 text-sm font-semibold text-foreground";
  const grid = "grid grid-cols-3 gap-2 xl:grid-cols-4";

  return (
    <aside className={cn("grid min-h-0 gap-3", category === "branches" && !picked?.soon && !searching ? "grid-cols-[9.5rem_minmax(0,1fr)]" : "grid-cols-[11rem_minmax(0,1fr)]")} aria-label="Shape library">
      <nav className="min-h-0 overflow-y-auto rounded-lg border border-border p-1.5" aria-label="Categories">
        <p className={heading}>Categories</p>
        {nav("basic", "Basic Shapes", <Shapes className="h-4 w-4" />)}
        {LINEAR.map((i) => (
          <button key={i.id} type="button" disabled={!onOpen1d} aria-pressed={linear === i.open} onClick={() => { setCategory(i.id); setFamily(null); setQuery(""); onOpen1d?.(i.open!); }} className={cn(row, linear === i.open && "bg-primary/10 text-primary")}>
            <span className="flex-1">{i.label}</span><ChevronRight className="h-3 w-3" />
          </button>
        ))}
        <p className="mt-1 border-t border-border px-2 pt-2 text-xs font-semibold">Sheet Metal Development</p>
        {SHEET_METAL.map((i) => {
          const ready = !i.soon && !!i.shapes?.some((s) => s !== hide);
          return (
            // one that is not ready stays grey; pressed, the middle says "Soon"
            <button key={i.id} type="button" aria-pressed={category === i.id && !searching} onClick={() => {
              setCategory(i.id); setQuery("");
              const shapes = ready ? i.shapes!.filter((s) => s !== hide) : [];
              // the form on the right follows the list, unless it already shows a shape of this category
              if (shapes[0] && !shapes.some((s) => s === selected)) onCategory?.(shapes[0]);
            }} className={cn(row, !ready && "text-muted-foreground", category === i.id && !searching && "bg-primary/10 text-primary")}>
              <span className="flex-1">{i.label}</span><ChevronRight className="h-3 w-3" />
            </button>
          );
        })}
        <div className="mt-1 border-t border-border pt-1">
          {nav("favorites", "Favorites", <Star className="h-4 w-4 text-amber-500" />)}
          {nav("recent", "Recent", <Clock className="h-4 w-4" />)}
        </div>
      </nav>
      <div className="min-h-0 overflow-y-auto pr-1">
        <div className="relative mb-2">
          <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input className="pl-8" value={query} onChange={(e) => setQuery(e.target.value)} placeholder={profiles ? "Search profiles, e.g. IPE 200" : stockKind ? "Search sizes..." : "Search shapes..."} aria-label={profiles ? "Search profiles" : stockKind ? "Search sizes" : "Search shapes"} />
        </div>
        {stockKind ? (
          <React.Fragment key={stockKind}>{sizeCards?.(stockKind, query)}</React.Fragment>
        ) : profiles ? (
          searching || family ? (
            <>
              <div className="mb-1.5 mt-1 flex items-center gap-2">
                {!searching && <button type="button" className="text-xs font-medium text-primary hover:underline" onClick={() => setFamily(null)}>← All profiles</button>}
                <p className="text-sm font-semibold">{searching ? "Matching sizes" : PROFILE_FAMILIES.find((f) => f.id === family)?.label}</p>
              </div>
              <div className={grid}>
                {sizes.map((s) => (
                  <button key={s.name} type="button" aria-pressed={profile === s.name} onClick={() => onSection(s.name)} className={cn(card, "min-h-12", profile === s.name ? on : off)}>
                    {s.name}
                    <span className="text-[10px] font-normal text-muted-foreground">{s.weightPerMeter} kg/m</span>
                  </button>
                ))}
              </div>
              {!sizes.length && <p className="text-xs text-muted-foreground">No size matches. Type the profile and its weight in the form.</p>}
            </>
          ) : (
            <>
              <p className={heading}>Profiles</p>
              <div className={grid}>
                {PROFILE_FAMILIES.map((f) => {
                  const n = sections.filter((s) => s.family === f.id).length;
                  return n === 0 ? null : (
                    <button key={f.id} type="button" onClick={() => setFamily(f.id)} className={cn(card, "h-28", off)}>
                      <ShapeView3D faces={sectionMesh(f.id)} label="" className="h-16 w-full" />
                      {f.label}
                      <span className="text-[10px] font-normal text-muted-foreground">{n} sizes</span>
                    </button>
                  );
                })}
              </div>
            </>
          )
        ) : searching ? (
          <>
            <div className={grid}>{libraryShapes("basic", query).map((s) => shapeCard(s.shape))}</div>
            {!libraryShapes("basic", query).length && <p className="text-xs text-muted-foreground">No shape matches “{query.trim()}”. Use Manual Drawing for other outlines.</p>}
          </>
        ) : picked && (picked.soon || !picked.shapes) ? (
          <>
            <p className={heading}>{picked.label}</p>
            <p role="status" className="rounded-lg border border-dashed border-border p-8 text-center text-lg font-semibold text-muted-foreground">Soon</p>
          </>
        ) : category === "cones" && coneCards ? (
          coneCards
        ) : category === "branches" && branchCards ? (
          branchCards
        ) : category === "basic" ? (
          <>
            <p className={heading}>Basic Shapes</p>
            <div className={grid}>{BASIC.map(shapeCard)}{custom}</div>
            <p className={cn(heading, "mt-3")}>Sheet Metal Development</p>
            <div className={grid}>{SHEET_METAL.map(metalCard)}</div>
          </>
        ) : category === "favorites" ? (
          <>
            <p className={heading}>Favorites</p>
            {favorites.length ? <div className={grid}>{favorites.map(shapeCard)}</div> : <p className="text-xs text-muted-foreground">Press the star on a shape to keep it here.</p>}
            <p className={cn(heading, "mt-3")}>Templates</p>
            {!templates.length && <p className="text-xs text-muted-foreground">Use Save as Template to keep a shape with its sizes.</p>}
            {templates.filter((t) => !SOON_SHAPES.includes(t.shape)).map((t) => (
              <div key={t.name} className="mb-1 flex items-center gap-2 rounded-md border border-border p-2 text-xs">
                <button type="button" className="flex-1 text-left font-medium" onClick={() => onTemplate(t)}><Pencil className="mr-1.5 inline h-3 w-3" />{t.name}</button>
                <button type="button" className="text-destructive" onClick={() => onRemoveTemplate(t.name)}>Remove</button>
              </div>
            ))}
          </>
        ) : (
          <>
            <p className={heading}>{category === "recent" ? "Recent" : picked?.label}</p>
            <div className={grid}>{(category === "recent" ? recent : picked?.shapes ?? []).map(shapeCard)}</div>
            {category === "recent" && !recent.length && <p className="text-xs text-muted-foreground">Shapes you add appear here.</p>}
          </>
        )}
      </div>
    </aside>
  );
}
