"use client";
// The one way to add a part to the Part List: the same "Add part by dimensions" dialog the 2D nest uses (pick a shape, type its
// size in mm, see it drawn), plus every field the old "Add Item" form had (Item No., Side, Paint, Pos. no., Remark, the area
// formula, cut-outs and the equation preview). The Item No. is automatic (next free number; an edited part keeps its own). The same window also edits a part. 1D (section / pipe) and Accessories use the same window with their own fields.
import { foldLines } from "@/lib/develop/fold-lines";
import { isCutCone } from "@/lib/develop/cone-input";
import * as React from "react";
import { Circle as CircleIcon, Box, Loader2, Lock, Maximize2, Minimize2, Pencil, Plus, Save, Sigma, Square, Triangle as TriangleIcon } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { buildDefaultAreaFormula, computeTakeoffPart, explainTakeoffPart } from "@/server/calc/takeoff";
import { loopsToDxf } from "@/server/calc/dxf-out";
import { buildManualShape, manualPartName, type ManualShape, cylCutHeight } from "@/features/nesting/nest-boost/engine";
import { shapeToPart, type ShapeName, onMeanSurface } from "./parts-excel";
import { useSteelSections } from "./use-steel-sections";
import { isRodProfile } from "@/features/nesting/part-routing";
import { areaPerMeterOf, weightPerMeterOf } from "@/features/nesting/report/profile-weight";
import { ManualDrawing } from "./manual-drawing/manual-drawing";
import { sketchProfile } from "@/lib/sketch/profile";
import { derived } from "@/lib/geometry/exact-geometry";
import { FLAT_SIZES, PIPES, ROD_SIZES, SQUARE_SIZES, pipeKgPerM } from "./standard-sizes";
import { AddDrawnPart, type DrawnState } from "./manual-drawing/add-drawn-part";
import type { Sketch } from "@/lib/sketch/model";
import { holeFromCutouts, polygonRegion, rectangleRegion, shapeRegion, sketchFromRegion } from "@/lib/sketch/from-shape";
import type { Solved } from "@/lib/sketch/solve";
import { ShapeLibrary } from "./shape-library";
import { MascotNote } from "@/components/ui/mascot";
import { SizeCards } from "./size-cards";
import { BranchPanel, emptyBranch, type BranchForm } from "./branch-panel";
import { developMiter, meanDiameter, miterEdges } from "@/lib/develop/miter";
import { cleanNestShape, nestShapeFromFormula } from "./nest-shape";
import { formFromShape } from "./shape-form";
import type { LibraryKey } from "./shape-catalog";
import { elbowPieces, elbowPlate, elbowProblem, type ElbowShape } from "@/lib/develop/elbow";
import { coneMeanSizes, type ConeBasis, type ConeBy, type ConeInput } from "@/lib/develop/cone-input";
import { ConeCards, ConeMethod } from "./cone-method";
import { coneAngleOf, truncatedCone, truncatedProblem } from "@/lib/develop/cone-truncated";
import { CONE_MAX_ALONG, CONE_MAX_AROUND, conePieces, coneSplitProblem, isSplit, type ConeSpec } from "@/lib/develop/cone";
import { ShapeView3D } from "./shape-view-3d";
import { sectionMesh } from "./section-mesh";
import { DevelopmentPanel, type Pattern } from "./development-panel";
import { GRADES, MATERIALS, splitMaterial } from "./material-grade";
import { bend, loft, ring, tube, type Face, cutCone } from "./shape-3d";
import type { OneD, Stored } from "./shape-menu";
import { usePersistentState } from "./use-persistent-state";
import type { PartSide, PartType, TakeoffPartRow } from "./types";

type Tab = "2D" | "1D" | "ACC";
const emptyElbow = { name: "Elbow", od: "", thk: "", radius: "", angle: "90", gores: "4", qty: "1", material: "", side: "EXTERNAL", paintSides: "2", posNo: "", remark: "" };
type ElbowForm = typeof emptyElbow;
type ShapeInput = Parameters<typeof shapeToPart>[2];

const iconCls = "h-4 w-4";
const Svg = ({ children }: { children: React.ReactNode }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={iconCls} aria-hidden="true">{children}</svg>
);
const TrapezoidIcon = () => <Svg><path d="M7 5h10l4 14H3z" /></Svg>;
const ConeIcon = () => <Svg><path d="M12 3 4 18" /><path d="M12 3l8 15" /><ellipse cx="12" cy="18" rx="8" ry="3" /></Svg>;
const CylinderIcon = () => <Svg><ellipse cx="12" cy="5" rx="8" ry="3" /><path d="M4 5v14c0 1.7 3.6 3 8 3s8-1.3 8-3V5" /></Svg>;
const CylPartIcon = () => <Svg><path d="M5 6c4-2 10-2 14 0v12c-4-2-10-2-14 0z" /><path d="M5 6c4 2 10 2 14 0" /></Svg>;
const ElbowIcon = () => <Svg><path d="M4 21v-5C4 9 9 4 16 4h5v6h-5c-4 0-6 2-6 6v5z" /><path d="m7 8 4 4M14 4v6" /></Svg>;
const ArcIcon = () => <Svg><path d="M2.5 15C6 7 18 7 21.5 15l-4 1.5C15 12 9 12 6.5 16.5z" /></Svg>;

const SHAPE_ICONS: Record<LibraryKey, React.ReactNode> = {
  Elbow: <ElbowIcon />,
  Branch: <Svg><path d="M2 14h20v7H2zM9 14V3h6v11" /></Svg>,
  Rectangle: <Square />, Triangle: <TriangleIcon />, Trapezoid: <TrapezoidIcon />, Circle: <CircleIcon />,
  Cone: <ConeIcon />, Cylinder: <CylinderIcon />, "Cylinder part": <CylPartIcon />, "Mitred cylinder": <CylPartIcon />, Arc: <ArcIcon />,
};

interface F {
  itemNo: string; description: string; material: string; qty: string; side: PartSide; paintSides: "1" | "2"; posNo: string; remark: string;
  thk: string;
  // 2D shapes (mm)
  shape: ShapeName | "Custom"; // "Custom" = a stored plate whose area formula is not a plain shape: its formula is kept
  length: string; width: string; a: string; b: string; angle: string; d1: string; d2: string; height: string; height2: string; radius: string;
  cpBy: "Chord" | "Arc" | "Angle" | "Slope"; cpCut: boolean; cpValue: string;
  hasHole: boolean; hole: string; cutouts: string;
  /** Cone only: pieces around it and along its height ("1" = not cut). */
  around: string; along: string;
  /** cylinders: the diameter basis has no default */
  basis: string; coneBy: ConeBy; coneBasis: ConeBasis; coneAngle: string; coneCut: string; coneApex: string; coneBaseCut: string; coneOff: string; cutA: string; cutB: string; turn: string; seam: string;
  /** Rectangle only: cut it as a flat bar (1D) instead of nesting it on a sheet. */
  asBar: boolean;
  // 1D
  kind1d: "HOT_ROLLED" | "PIPE";
  profile: string; hrLength: string; kgPerM: string; paintPerM: string;
  od: string; pipeLength: string;
  // accessory
  unit: string; unitWeight: string;
}

const isSquare = (profile: string) => /^(\d+(?:\.\d*)?)x\1$/.test(profile);
const emptyForm = (itemNo: number, shape: F["shape"] = "Rectangle", kind1d: F["kind1d"] = "HOT_ROLLED"): F => ({
  itemNo: String(itemNo), description: "", material: "", qty: "1", side: "EXTERNAL", paintSides: "2", posNo: "", remark: "", thk: "",
  shape, length: "", width: "", a: "", b: "", angle: "90", d1: "", d2: "", height: "", height2: "", radius: "",
  cpBy: "Chord", cpCut: false, cpValue: "", hasHole: false, hole: "", cutouts: "", asBar: false, basis: "", coneBy: "height", coneBasis: "outside", coneAngle: "", coneCut: "", coneApex: "", coneBaseCut: "", coneOff: "", cutA: "", cutB: "0", turn: "0", seam: "0", around: "1", along: "1",
  kind1d, profile: "", hrLength: "", kgPerM: "", paintPerM: "", od: "", pipeLength: "", unit: "pcs", unitWeight: "",
});

const tabOfType = (t: PartType): Tab => (t === "PLATE" || t === "CONE" ? "2D" : t === "ACCESSORY" ? "ACC" : "1D");
const mmStr = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? String(Number((v * 1000).toPrecision(10))) : "");
const str = (v: unknown) => (v === null || v === undefined ? "" : String(v));

/** The form filled from a stored part (sizes are stored in metres, the form uses mm). */
function fromPart(part: TakeoffPartRow): { f: F; override: string | null } {
  const g = (part.geometry ?? {}) as Record<string, unknown>;
  const f = emptyForm(part.itemNo);
  f.description = part.description; f.material = part.material ?? ""; f.qty = String(part.qty); f.side = part.side;
  f.paintSides = part.paintSides === 1 ? "1" : "2"; f.posNo = part.posNo ?? ""; f.remark = part.remark ?? "";
  f.thk = part.thicknessMm != null ? String(part.thicknessMm) : "";
  let override: string | null = null;
  const customFormula = () => {
    const stored = (part.areaFormula ?? "").trim();
    if (stored && stored !== buildDefaultAreaFormula(part.partType, part.geometry).trim()) override = part.areaFormula;
  };
  if (part.partType === "PLATE") {
    f.length = mmStr(g.length); f.width = mmStr(g.width); f.cutouts = str(g.cutoffFormula); f.asBar = g.nestAs === "1D";
    const outline = f.asBar ? null : cleanNestShape(g.nestShape) ?? nestShapeFromFormula(part.areaFormula ?? null, Number(g.width), Number(g.length));
    const typed = outline && formFromShape(outline);
    if (typed) {
      Object.assign(f, { length: "", width: "", cutouts: "" }, typed);
      // a formula that was edited by hand stays as typed
      const made = build(f, "2D");
      const stored = (part.areaFormula ?? "").trim();
      if (stored && !("problem" in made) && stored !== made.body.areaFormula) override = stored;
    } else {
      customFormula();
      f.shape = override !== null ? "Custom" : "Rectangle";
    }
  } else if (part.partType === "CONE") {
    f.shape = "Cone"; f.d1 = mmStr(g.d1); f.d2 = mmStr(g.d2); f.height = mmStr(g.height);
    f.around = str(g.around) || "1"; f.along = str(g.along) || "1";
    if (Number(f.along) > 1) f.coneBy = "levels"; // so the number of levels is shown
    // Show what was typed, as long as it still gives the stored sizes (they may have been changed elsewhere since).
    // Otherwise the stored sizes are shown for what they are: mean.
    const typedCone = g.entry as Omit<ConeInput, "t"> | undefined;
    if (typedCone?.by === "truncated3") {
      const { cut2 = 0, off = 0 } = typedCone as { cut2?: number; off?: number };
      const again = truncatedCone({ d: typedCone.d1, angle: coneAngleOf(typedCone.d1, typedCone.v), h: Number(f.height), cut: typedCone.d2, right: Number(cut2), off: Number(off), basis: typedCone.basis, t: Number(f.thk) });
      const kept = !!again && Math.abs(again.d - Number(f.d1)) < 0.01;
      f.coneBy = "truncated3"; f.coneBasis = kept ? typedCone.basis : "mean";
      f.coneApex = String(kept ? typedCone.v : (typedCone.v * Number(f.d1)) / typedCone.d1);
      if (kept) f.d1 = String(typedCone.d1);
      f.coneCut = String(typedCone.d2); f.coneBaseCut = String(cut2); f.coneOff = String(off); f.d2 = "";
      customFormula();
      return { f, override };
    }
    if (typedCone?.by === "truncated2") {
      const base = Number((typedCone as { cut2?: number }).cut2 ?? 0);
      const again = truncatedCone({ d: typedCone.d1, angle: coneAngleOf(typedCone.d1, typedCone.v), h: Number(f.height), cut: typedCone.d2, base, basis: typedCone.basis, t: Number(f.thk) });
      const kept = !!again && Math.abs(again.d - Number(f.d1)) < 0.01;
      f.coneBy = "truncated2"; f.coneBasis = kept ? typedCone.basis : "mean";
      f.coneApex = String(kept ? typedCone.v : (typedCone.v * Number(f.d1)) / typedCone.d1);
      if (kept) f.d1 = String(typedCone.d1);
      f.coneCut = String(typedCone.d2); f.coneBaseCut = String(base); f.d2 = "";
      customFormula();
      return { f, override };
    }
    if (typedCone?.by === "truncated") {
      // the typed diameter is shown while it still gives the stored one; otherwise the stored (mean) one
      const again = truncatedCone({ d: typedCone.d1, angle: typedCone.v, h: Number(f.height), cut: typedCone.d2, basis: typedCone.basis, t: Number(f.thk) });
      const kept = !!again && Math.abs(again.d - Number(f.d1)) < 0.01;
      f.coneBy = "truncated"; f.coneBasis = kept ? typedCone.basis : "mean"; if (kept) f.d1 = String(typedCone.d1);
      f.coneAngle = String(typedCone.v); f.coneCut = String(typedCone.d2); f.d2 = "";
      customFormula();
      return { f, override };
    }
    const back = typedCone && coneMeanSizes({ ...typedCone, t: Number(f.thk) });
    const same = (a: number, b: string) => Math.abs(a - Number(b)) < 0.01;
    if (typedCone && back && same(back.d1, f.d1) && same(back.d2, f.d2) && same(back.h, f.height)) {
      f.coneBy = typedCone.by; f.coneBasis = typedCone.basis; f.d1 = String(typedCone.d1); f.d2 = String(typedCone.d2);
      if (typedCone.by === "angle") f.coneAngle = String(typedCone.v); else f.height = String(typedCone.v);
    } else f.coneBasis = "mean";
    customFormula();
  } else if (part.partType === "PIPE") {
    f.kind1d = "PIPE"; f.od = mmStr(g.od); f.pipeLength = mmStr(g.length);
  } else if (part.partType === "HOT_ROLLED") {
    f.profile = str(g.profile); f.hrLength = mmStr(g.length); f.kgPerM = str(g.weightPerMeter); f.paintPerM = str(g.paintAreaPerMeter);
  } else {
    f.unit = str(g.unit) || "pcs"; f.unitWeight = str(g.unitWeightKg);
  }
  return { f, override };
}

const nOrNull = (v: string): number | null => (v.trim() === "" || !Number.isFinite(Number(v)) ? null : Number(v));
const nOrNaN = (v: string) => (v.trim() === "" ? NaN : Number(v));
const m = (mm: number) => mm / 1000;

function Field({ label, children, className = "" }: { label: string; children: React.ReactNode; className?: string }) {
  return (
    <label className={`flex flex-col gap-1 text-xs text-muted-foreground ${className}`}>
      {label}
      {children}
    </label>
  );
}
const NumInput = ({ value, onChange, placeholder, autoFocus, disabled }: { value: string; onChange: (v: string) => void; placeholder?: string; autoFocus?: boolean; disabled?: boolean }) => (
  <Input type="number" min={0} step="any" inputMode="decimal" value={value} placeholder={placeholder} autoFocus={autoFocus} disabled={disabled} onChange={(e) => onChange(e.target.value)} />
);

/** Shapes with no "round hole" box: a hole ticked on an earlier shape must not be taken off their area. */
const NO_HOLE: ReadonlySet<F["shape"]> = new Set(["Custom", "Cone", "Cylinder", "Arc", "Cylinder part", "Mitred cylinder"]);

type Built = { body: { partType: PartType; thicknessMm: number | null; geometry: Record<string, unknown>; areaFormula: string | null }; name: string } | { problem: string };

/** The typed sizes of a truncated cone. */
function truncatedInput(f: F) {
  const two = f.coneBy === "truncated2", planes = f.coneBy === "truncated3";
  return {
    d: Number(f.d1), angle: two || planes ? coneAngleOf(Number(f.d1), Number(f.coneApex)) : Number(f.coneAngle), h: Number(f.height),
    cut: nOrNaN(f.coneCut), base: two ? nOrNaN(f.coneBaseCut) : undefined, right: planes ? nOrNaN(f.coneBaseCut) : undefined, off: planes ? nOrNaN(f.coneOff) : undefined, basis: f.coneBasis, t: Number(f.thk),
  };
}

/** A cone as it is unrolled: whatever way it was given, its mean diameters and vertical height. */
function meanCone(f: F): F {
  if (f.shape !== "Cone") return f;
  if (isCutCone(f.coneBy)) {
    const p = truncatedInput(f), flat = truncatedCone(p);
    return flat ? { ...f, d1: String(Math.round(flat.d * 1000) / 1000), d2: "0", coneAngle: String(p.angle) } : { ...f, height: "" };
  }
  const m = coneMeanSizes({
    by: f.coneBy, basis: f.coneBasis, t: Number(f.thk), d1: Number(f.d1), d2: Number(f.d2),
    v: Number(f.coneBy === "angle" ? f.coneAngle : f.height),
  });
  const mm = (n: number) => String(Math.round(n * 1000) / 1000);
  return m ? { ...f, d1: mm(m.d1), d2: mm(m.d2), height: mm(m.h) } : { ...f, height: "" };
}

function shapeInput(raw: F): ShapeInput {
  const f = meanCone(raw);
  const cut = f.cpCut;
  return {
    length: nOrNull(f.length), width: nOrNull(f.width), d1: nOrNull(f.d1), d2: nOrNull(f.d2), a: nOrNull(f.a), b: nOrNull(f.b),
    height: nOrNull(f.height), height2: cut ? nOrNull(f.height2) : null, radius: nOrNull(f.radius), angle: nOrNull(f.angle),
    definedBy: f.cpBy === "Slope" && !cut ? "Chord" : f.cpBy, value: nOrNull(f.cpValue), rightTrap: false,
    hole: f.hasHole && !NO_HOLE.has(f.shape) ? nOrNull(f.hole) : null, cutouts: nOrNull(f.cutouts), areaOverride: null,
    basis: f.basis, cutA: nOrNull(f.cutA), cutB: nOrNull(f.cutB), turn: nOrNull(f.turn), seam: nOrNull(f.seam),
  };
}

/** The cone and how it is cut (mm). An empty box means "not cut". */
function coneSpec(raw: F): ConeSpec {
  const f = meanCone(raw);
  const pieces = (v: string) => (v.trim() === "" ? 1 : Number(v));
  return { d1: Number(f.d1), d2: f.d2.trim() === "" ? 0 : Number(f.d2), h: Number(f.height), around: pieces(f.around), along: pieces(f.along) };
}

/** The shape drawn in the side panel (only the outline: sizes in mm). */
function toManual(raw: F): ManualShape {
  const f = meanCone(raw);
  const hole = f.hasHole ? nOrNaN(f.hole) : 0;
  const mean = onMeanSurface(f.shape, nOrNull(f.thk) ?? 0, shapeInput(f));
  switch (f.shape) {
    case "Custom": return { kind: "rect", w: nOrNaN(f.length), h: nOrNaN(f.width) };
    case "Rectangle": return { kind: "rect", w: nOrNaN(f.length), h: nOrNaN(f.width), hole };
    case "Triangle": return { kind: "triangle", a: nOrNaN(f.a), b: nOrNaN(f.b), angle: nOrNaN(f.angle), hole };
    case "Trapezoid": return { kind: "trapezoid", a: nOrNaN(f.a), b: nOrNaN(f.b), h: nOrNaN(f.height), hole };
    case "Circle": return { kind: "circle", d: nOrNaN(f.d1), hole };
    case "Cone": return isCutCone(f.coneBy)
      ? { kind: "conetrunc", d: nOrNaN(f.d1), angle: nOrNaN(f.coneAngle), h: nOrNaN(f.height), cut: nOrNaN(f.coneCut), ...(f.coneBy === "truncated2" ? { base: nOrNaN(f.coneBaseCut) } : {}), ...(f.coneBy === "truncated3" ? { right: nOrNaN(f.coneBaseCut), off: nOrNaN(f.coneOff) } : {}) }
      : { kind: "cone", d1: nOrNaN(f.d1), d2: f.d2.trim() === "" ? 0 : nOrNaN(f.d2), h: nOrNaN(f.height) };
    case "Cylinder": return { kind: "cylinder", d: mean.d1 ?? NaN, h: nOrNaN(f.height) };
    case "Mitred cylinder": return { kind: "miter", d: nOrNaN(f.d1), basis: f.basis as "mean", t: nOrNaN(f.thk), len: nOrNaN(f.height), a1: nOrNaN(f.cutA), a2: nOrNaN(f.cutB), turn: nOrNaN(f.turn), seam: nOrNaN(f.seam) };
    case "Cylinder part":
      return { kind: "cylpart", r: mean.radius ?? NaN, h: nOrNaN(f.height), ...(f.cpCut ? { h2: nOrNaN(f.height2) } : {}), by: !f.cpCut && f.cpBy === "Slope" ? "chord" : (f.cpBy.toLowerCase() as "chord" | "arc" | "angle" | "slope"), v: mean.value ?? NaN };
    case "Arc": return { kind: "arc", r: f.radius.trim() === "" ? 0 : nOrNaN(f.radius), w: nOrNaN(f.width), angle: nOrNaN(f.angle) };
  }
}

/** The solid for the 3D view (mm). Only a picture: no size is ever taken from it. */
function meshOf(f: F, flat: [number, number][] | null): Face[] {
  const n = (v: string) => (Number(v) > 0 ? Number(v) : 0);
  const mean = onMeanSurface(f.shape, Number(f.thk), shapeInput(f));
  if (f.shape === "Cylinder") return mean.d1 && mean.d1 > 0 && n(f.height) ? loft(ring(mean.d1 / 2, 0), ring(mean.d1 / 2, n(f.height))) : [];
  if (f.shape === "Mitred cylinder") {
    const s = toManual(f);
    if (s.kind !== "miter" || "error" in developMiter(s)) return [];
    const dm = meanDiameter(s), circle = ring(dm / 2, 0, 64);
    const edges = circle.map((_, i) => miterEdges(s, (Math.PI * dm * i) / 64));
    return loft(circle.map(([x, , z], i) => [x, edges[i]!.bottom, z]), circle.map(([x, , z], i) => [x, edges[i]!.top, z]));
  }
  if (f.shape === "Cone") {
    const c = meanCone(f);
    if (isCutCone(f.coneBy)) {
      if (!(n(c.d1) && n(c.height))) return [];
      const a = (Number(c.coneAngle) * Math.PI) / 360, R = n(c.d1) / 2 / Math.sin(a);
      const below = R * Math.cos(a) - n(c.height), k = Math.sin(a) * Math.tan((Number(f.coneCut) * Math.PI) / 180);
      const base = ring(n(c.d1) / 2, 0);
      const kb = f.coneBy === "truncated2" ? Math.sin(a) * Math.tan((Number(f.coneBaseCut) * Math.PI) / 180) : 0;
      const baseAt = R * Math.cos(a) - (n(c.d1) / 2) * (kb / Math.sin(a));
      const cutRing = (at: number, slope: number) => base.map((_, i) => {
        const phi = (2 * Math.PI * i) / base.length, s = at / (Math.cos(a) + slope * Math.cos(phi));
        return [s * Math.sin(a) * Math.cos(phi), (R - s) * Math.cos(a), s * Math.sin(a) * Math.sin(phi)] as (typeof base)[number];
      });
      if (f.coneBy === "truncated3") {
        const T = Math.tan((Number(f.coneCut) * Math.PI) / 180), Q = Math.tan((Number(f.coneBaseCut) * Math.PI) / 180), o = Number(f.coneOff);
        const left = cutRing(below + T * o, -T * Math.sin(a)), right = cutRing(below - Q * o, Q * Math.sin(a));
        // on each generator the lower of the two planes (farther from the apex) makes the cut
        return loft(cutRing(baseAt, -kb), left.map((q, i) => (q[1] < right[i][1] ? q : right[i])));
      }
      return loft(cutRing(baseAt, -kb), cutRing(below, k));
    }
    return n(c.d1) && n(c.height) && n(c.d2) < n(c.d1) ? loft(ring(n(c.d1) / 2, 0), ring(n(c.d2) / 2, n(c.height))) : [];
  }
  if (f.shape === "Cylinder part") {
    const r = mean.radius && mean.radius > 0 ? mean.radius : 0, h = n(f.height), h2 = f.cpCut ? n(f.height2) : h;
    if (!flat || !r || !h || !h2) return [];
    const length = Math.max(...flat.map((p) => p[0])) - Math.min(...flat.map((p) => p[0]));
    const bottom = ring(r, 0, 32, length / r);
    return loft(bottom, bottom.map(([x, , z], i) => [x, h === h2 ? h : cylCutHeight((length * i) / 32, length, r, h, h2), z]));
  }
  // a flat plate: its outline, lying flat
  return flat ? [flat.map(([x, y]) => [x, 0, -y])] : [];
}

/** What the outline depends on: while this is unchanged the drawing is still the part's. */
const outlineKey = (f: F) => JSON.stringify([toManual(f), f.shape === "Rectangle" || f.shape === "Custom" ? f.cutouts.trim() : ""]);

interface StoredOutline { outer: { x: number; y: number }[]; holes: { x: number; y: number }[][] }

/** The drawing of an existing plate from its sizes, and what of the part it cannot show. Throws when there is nothing to draw. */
function drawingOf(f: F, built: Built, dxf: StoredOutline | null): { sketch: Sketch; note: string } {
  if ("problem" in built) throw new Error(built.problem);
  let region;
  let drawnCutouts = false;
  if (dxf) {
    region = polygonRegion(dxf.outer, dxf.holes);
    drawnCutouts = true;
  } else if (f.shape === "Rectangle" || f.shape === "Custom") {
    const typed = holeFromCutouts(f.cutouts);
    const hole = f.shape === "Rectangle" && f.hasHole ? Number(f.hole) : typed ?? 0;
    region = rectangleRegion(Number(f.length), Number(f.width), hole);
    drawnCutouts = typed !== null && region.holes.length === 1;
  } else {
    const flat = ["Circle", "Triangle", "Trapezoid", "Arc"].includes(f.shape);
    const shape = cleanNestShape(built.body.geometry.nestShape) ?? (flat ? cleanNestShape(toManual(f)) : null);
    if (shape) region = shapeRegion(shape);
    else {
      const geo = buildManualShape(toManual(f));
      if ("error" in geo) throw new Error(geo.error);
      const ring = (l: [number, number][]) => l.map(([x, y]) => ({ x, y }));
      region = polygonRegion(ring(geo.outer), geo.holes.map(ring));
    }
  }
  const made = sketchFromRegion(region);
  if (!made.ok) throw new Error(made.error);
  const note = !drawnCutouts && f.cutouts.trim()
    ? `This part has cut-outs typed as an area (${f.cutouts.trim()} m²) with no position, so they are not drawn. Draw them before saving: the area and weight are worked out from the drawing only.`
    : "";
  return { sketch: made.sketch, note };
}

function build(f: F, tab: Tab): Built {
  const qty = Number(f.qty);
  if (!(qty >= 1)) return { problem: "Quantity must be 1 or more." };
  if (tab === "2D") {
    if ((f.shape === "Cylinder" || f.shape === "Cylinder part") && !f.basis) return { problem: `Choose whether the ${f.shape === "Cylinder" ? "diameter" : "radius"} is inside, outside or mean.` };
    const cutRaw = f.cutouts.trim();
    const cutIsFormula = cutRaw !== "" && !Number.isFinite(Number(cutRaw)); // e.g. PI()*0.15^2
    let name: string = f.shape;
    try { name = manualPartName(toManual(f)); } catch { /* keep the shape name */ }
    name = `${name}${nOrNull(f.thk) ? ` x ${f.thk}` : ""}`;
    if (f.shape === "Custom") {
      const thk = nOrNull(f.thk), len = nOrNull(f.length), wid = nOrNull(f.width);
      if (!(thk && thk > 0)) return { problem: "Thk missing" };
      if (!(len && len > 0 && wid && wid > 0)) return { problem: "Enter the length and the width (mm)." };
      return { body: { partType: "PLATE", thicknessMm: thk, geometry: { width: m(wid), length: m(len), cutoffFormula: cutRaw || null }, areaFormula: null }, name };
    }
    if (cutIsFormula && f.shape !== "Rectangle") return { problem: "Type the cut-outs as a number (m²) — a formula works for a Rectangle only." };
    if (f.shape === "Cone" && (isCutCone(f.coneBy))) {
      const two = f.coneBy === "truncated2", planes = f.coneBy === "truncated3";
      const thk = nOrNull(f.thk), c = meanCone(f);
      if (!(thk && thk > 0)) return { problem: "Thk missing" };
      const bad = truncatedProblem(truncatedInput(f));
      if (bad) return { problem: bad.message };
      const geo = buildManualShape(toManual(f));
      if ("error" in geo) return { problem: geo.error };
      const entry = { by: f.coneBy, basis: f.coneBasis, d1: Number(f.d1), d2: Number(f.coneCut), v: Number(two || planes ? f.coneApex : f.coneAngle), ...(two || planes ? { cut2: Number(f.coneBaseCut) } : {}), ...(planes ? { off: Number(f.coneOff) } : {}) };
      return { body: { partType: "CONE", thicknessMm: thk, geometry: { d1: m(Number(c.d1)), d2: 0, height: m(Number(f.height)), entry }, areaFormula: null }, name };
    }
    const r = shapeToPart(f.shape, nOrNull(f.thk), shapeInput(f));
    if (r.problem !== undefined) return { problem: r.problem };
    if (f.shape === "Cone") {
      const v = Number(f.coneBy === "angle" ? f.coneAngle : f.height);
      r.body.geometry = { ...r.body.geometry, entry: { by: f.coneBy, basis: f.coneBasis, d1: Number(f.d1), d2: Number(f.d2), v } };
    }
    if (f.shape === "Cone" && isSplit(coneSpec(f))) {
      const split = coneSpec(f), bad = coneSplitProblem(split);
      if (bad) return { problem: bad };
      r.body.geometry = { ...r.body.geometry, around: split.around, along: split.along };
    }
    if (cutIsFormula) {
      const have = (r.body.geometry.cutoffFormula as string | null) || "";
      r.body.geometry = { ...r.body.geometry, cutoffFormula: [have, cutRaw].filter(Boolean).join("+") };
    }
    // said out loud, so that an edit from a circle / arc / ... of the same size does not keep the old outline
    if (f.shape === "Rectangle") r.body.geometry = { ...r.body.geometry, nestShape: null };
    if (f.shape === "Rectangle" && f.asBar) {
      if (f.hasHole) return { problem: "A flat bar has no hole — untick \"Cut as bar\" or remove the hole." };
      r.body.geometry = { ...r.body.geometry, nestAs: "1D" };
    }
    return { body: r.body, name };
  }
  if (tab === "1D") {
    if (f.kind1d === "HOT_ROLLED") {
      const len = nOrNull(f.hrLength), kg = nOrNull(f.kgPerM);
      if (!f.profile.trim()) return { problem: "Enter the profile (e.g. IPE 120)." };
      if (!(len && len > 0)) return { problem: "Enter the cut length in mm." };
      if (!(kg && kg > 0)) return { problem: "Enter the weight per metre (kg/m)." };
      const paint = nOrNull(f.paintPerM);
      return { body: { partType: "HOT_ROLLED", thicknessMm: null, geometry: { profile: f.profile.trim(), length: m(len), weightPerMeter: kg, paintAreaPerMeter: paint && paint > 0 ? paint : null }, areaFormula: null }, name: f.profile.trim() };
    }
    const od = nOrNull(f.od), len = nOrNull(f.pipeLength), thk = nOrNull(f.thk);
    if (!(od && od > 0)) return { problem: "Enter the outer diameter (mm)." };
    if (!(thk && thk > 0)) return { problem: "Enter the wall thickness (mm)." };
    if (!(len && len > 0)) return { problem: "Enter the pipe length (mm)." };
    return { body: { partType: "PIPE", thicknessMm: thk, geometry: { od: m(od), length: m(len) }, areaFormula: null }, name: `Pipe Ø${od}x${thk}` };
  }
  if (!f.unit.trim()) return { problem: "Enter the unit (pcs, m, set…)." };
  const uw = nOrNull(f.unitWeight);
  return { body: { partType: "ACCESSORY", thicknessMm: null, geometry: { unit: f.unit.trim(), unitWeightKg: uw && uw > 0 ? uw : null }, areaFormula: null }, name: "" };
}

export function AddPartDialog({
  open, onOpenChange, drawingId, nextItemNo, tab: tabProp, editing = null, onSaved,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  drawingId: string;
  nextItemNo: number;
  /** the Part List table a new part is added from (an edited part keeps its own kind) */
  tab: Tab;
  /** a part to change: the same window opens filled in, and Save changes updates it */
  editing?: TakeoffPartRow | null;
  onSaved: () => void;
}) {
  const baseTab: Tab = editing ? tabOfType(editing.partType) : tabProp;
  const [oneD, setOneD] = React.useState<OneD | null>(null);
  const tab: Tab = !editing && baseTab === "2D" && oneD && oneD !== "flatbar" ? "1D" : baseTab;
  const [favorites, setFavorites] = usePersistentState<LibraryKey[]>("add-part-favorites", []);
  const [recent, setRecent] = usePersistentState<LibraryKey[]>("add-part-recent", []);
  const [templates, setTemplates] = usePersistentState<Stored[]>("add-part-templates", []);
  const [templateName, setTemplateName] = React.useState<string | null>(null);
  // undo / redo of the sizes: one step each time typing pauses
  const [past, setPast] = React.useState<{ list: F[]; i: number }>({ list: [], i: -1 });
  const [f, setF] = React.useState<F>(() => emptyForm(nextItemNo));
  const [busy, setBusy] = React.useState(false);
  const [showEq, setShowEq] = React.useState(false);
  const [formulaOverride, setFormulaOverride] = React.useState<string | null>(null);
  const [formulaUnlocked, setFormulaUnlocked] = React.useState(false);
  const sections = useSteelSections();
  // the elbow has its own sizes; they are kept while other shapes are looked at
  const [elbowOn, setElbowOn] = React.useState(false);
  const [elbow, setElbow] = React.useState<ElbowForm>(emptyElbow);
  const showElbow = tab === "2D" && elbowOn && !oneD;
  // the branch makes new plates, so it is not offered while a part is edited
  const [branchOn, setBranchOn] = React.useState(false);
  const [branch, setBranch] = React.useState<BranchForm>(emptyBranch);
  const showBranch = tab === "2D" && branchOn && !oneD && (!editing || !!(editing.geometry as { branch?: unknown }).branch);
  const savedBranch = (editing?.geometry as { branch?: { form: BranchForm; piece: "branch" | "main" } } | null | undefined)?.branch;
  // the drawing tab stays mounted once opened, so switching tabs keeps the sketch; closing the window drops it
  const [mode, setMode] = React.useState<"size" | "draw">("size");
  const [drawn, setDrawn] = React.useState(false);
  const [sketched, setSketched] = React.useState<DrawnState | null>(null);
  const onSketch = React.useCallback((sketch: Sketch, solved: Solved | null) => setSketched({ sketch, solved }), []);
  // an edited part: what is stored for it, and the drawing that is open (made again when the sizes change)
  const [stored, setStored] = React.useState<{ id: string; sketch: Sketch | null; dxf: StoredOutline | null } | null>(null);
  const [draft, setDraft] = React.useState<{ key: string; sketch: Sketch; note: string } | null>(null);
  const canDraw = baseTab === "2D" && (!editing || (editing.partType === "PLATE" && !showElbow && !savedBranch && !f.asBar));
  const drawing = canDraw && mode === "draw";
  const [fullScreen, setFullScreen] = React.useState(false);
  const full = drawing && fullScreen;
  const set = <K extends keyof F>(k: K, v: F[K]) => setF((p) => ({ ...p, [k]: v }));

  React.useEffect(() => {
    if (!open) return;
    if (editing) {
      const r = fromPart(editing);
      setF(r.f);
      setFormulaOverride(r.override);
    } else {
      setF(emptyForm(nextItemNo));
      setFormulaOverride(null);
    }
    setShowEq(false);
    setFormulaUnlocked(false);
    setMode("size");
    setDrawn(false);
    setFullScreen(false);
    setSketched(null);
    setStored(null);
    setDraft(null);
    setElbowOn(false);
    setElbow(emptyElbow);
    setBranchOn(false);
    setBranch(emptyBranch);
    setOneD(null);
    setTemplateName(null);
    setPast({ list: [], i: -1 });
    const bent = (editing?.geometry as { elbow?: ElbowShape } | null | undefined)?.elbow;
    if (editing && savedBranch) {
      setBranch({ ...emptyBranch, ...savedBranch.form, name: editing.description, qty: String(editing.qty), material: editing.material ?? "", branchMaterial: "" });
      setBranchOn(true);
      return;
    }
    if (editing && bent) {
      setElbow({ name: editing.description, od: String(bent.od), thk: str(editing.thicknessMm), radius: String(bent.radius), angle: String(bent.angle), gores: String(bent.gores), qty: String(editing.qty), material: editing.material ?? "", side: editing.side, paintSides: String(editing.paintSides), posNo: editing.posNo ?? "", remark: editing.remark ?? "" });
      setElbowOn(true);
      return;
    }
    if (!editing || baseTab !== "2D") return;
    // a part that was drawn opens on its drawing
    let alive = true;
    fetch(`/api/takeoff/parts/${editing.id}/sketch`)
      .then(async (r) => (r.ok ? ((await r.json()) as { sketch: Sketch | null; outline: StoredOutline | null }) : Promise.reject()))
      .then(({ sketch, outline }) => {
        if (!alive) return;
        setStored({ id: editing.id, sketch, dxf: outline });
        if (sketch) { setDraft({ key: outlineKey(fromPart(editing).f), sketch, note: "" }); setMode("draw"); setDrawn(true); }
      })
      .catch(() => { if (alive) toast.error("The saved drawing could not be loaded."); });
    return () => { alive = false; };
  }, [open, nextItemNo, tabProp, editing, baseTab]);

  React.useEffect(() => {
    const t = setTimeout(() => setPast((h) => {
      if (h.list[h.i] === f) return h;
      const list = [...h.list.slice(0, h.i + 1), f].slice(-50);
      return { list, i: list.length - 1 };
    }), 400);
    return () => clearTimeout(t);
  }, [f]);
  const step = (by: number) => { const i = past.i + by; const to = past.list[i]; if (to) { setPast({ ...past, i }); setF(to); } };

  // a typed profile that is in the section library fills in its weight (and paint area)
  function setProfile(value: string) {
    const hit = sections.find(value);
    // a rod ("Ø20", "25x25") is not in the section library: its weight and paint area follow from its size
    const rodKg = !hit && isRodProfile(value) ? weightPerMeterOf("BAR", value) : null;
    const rodPaint = rodKg ? areaPerMeterOf("BAR", value) : null;
    const r3 = (x: number) => String(Math.round(x * 1000) / 1000);
    setF((p) => ({ ...p, profile: value, ...(hit ? { kgPerM: String(hit.weightPerMeter), paintPerM: hit.paintAreaPerMeter ? String(hit.paintAreaPerMeter) : p.paintPerM } : rodKg ? { kgPerM: r3(rodKg), paintPerM: rodPaint ? r3(rodPaint) : p.paintPerM } : {}) }));
  }

  // a round rod is typed by its diameter; its profile name is "Ø20"
  const isRod = tab === "1D" && f.kind1d === "HOT_ROLLED" && (oneD === "rod" || f.profile.startsWith("Ø"));
  const diameter = f.profile.replace(/^Ø/, "");
  function setDiameter(value: string) {
    const d = value.trim().replace(",", ".");
    if (Number(d) > 0) setProfile(`Ø${d}`);
    else setF((p) => ({ ...p, profile: d ? `Ø${d}` : "", kgPerM: "", paintPerM: "" }));
  }

  // a square bar is typed by its side; its profile name is "20x20"
  const isSquareForm = tab === "1D" && f.kind1d === "HOT_ROLLED" && (oneD === "bar" || isSquare(f.profile));
  const side = f.profile.split("x")[0] ?? "";
  function setSide(value: string) {
    const d = value.trim().replace(",", ".");
    if (Number(d) > 0) setProfile(`${d}x${d}`);
    else setF((p) => ({ ...p, profile: "", kgPerM: "", paintPerM: "" }));
  }
  const flatBar = oneD === "flatbar";
  const stdPipe = PIPES.find((x) => Math.abs(x.od - Number(f.od)) < 0.15); // 323.9 and 323.8 are one size
  const stdWall = stdPipe?.walls.find((w) => String(w[0]) === f.thk);
  const putPipe = (od: number, wall: number) => setF((p) => ({ ...p, od: String(od), thk: String(wall) }));
  function setPipe(dn: string) {
    const x = PIPES.find((p) => String(p.dn) === dn);
    if (x) putPipe(x.od, (x.walls.find((w) => w[2] === "STD") ?? x.walls[0])[0]);
  }

  const built = build(f, tab);
  // until the stored drawing has arrived, opening one made from the sizes could overwrite it
  const drawReady = !editing || stored?.id === editing.id;
  function openDrawing() {
    if (editing) {
      if (!stored) return;
      const key = outlineKey(f);
      if (draft?.key !== key) {
        const unchanged = key === outlineKey(fromPart(editing).f);
        try {
          if (unchanged && editing.dxf && !stored.sketch && !stored.dxf) throw new Error("The DXF outline of this part could not be read.");
          setDraft({ key, ...(unchanged && stored.sketch ? { sketch: stored.sketch, note: "" } : drawingOf(f, built, unchanged ? stored.dxf : null)) });
          setSketched(null);
        } catch (e) {
          toast.error(e instanceof Error ? e.message : "This part cannot be drawn.");
          return;
        }
      }
    }
    setMode("draw");
    setDrawn(true);
  }
  const ok = !("problem" in built);
  const noHole = NO_HOLE.has(f.shape);
  const touched = [f.length, f.width, f.a, f.b, f.d1, f.d2, f.height, f.radius, f.cpValue, f.thk, f.profile, f.hrLength, f.od, f.pipeLength].some((v) => v.trim() !== "");

  // numbers of the equation preview
  const noSheet = tab !== "2D" && !(tab === "1D" && f.kind1d === "PIPE");
  const calcInput = ok
    ? {
        partType: built.body.partType, geometry: built.body.geometry, qty: Number(f.qty), thicknessMm: built.body.thicknessMm, paintSides: Number(f.paintSides),
        areaFormula: noSheet ? null : (formulaOverride?.trim() || built.body.areaFormula || buildDefaultAreaFormula(built.body.partType, built.body.geometry)),
        buyWeightKg: null,
      }
    : null;
  const computed = calcInput ? computeTakeoffPart(calcInput) : null;
  const explanation = calcInput ? explainTakeoffPart(calcInput) : null;
  const shownFormula = ok && !noSheet ? (formulaOverride ?? built.body.areaFormula ?? buildDefaultAreaFormula(built.body.partType, built.body.geometry)) : "";

  // outline for the side panel (2D only)
  const geo = React.useMemo(() => {
    if (tab !== "2D") return null;
    try { return buildManualShape(toManual(f)); } catch { return null; }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab, f.shape, f.length, f.width, f.a, f.b, f.angle, f.d1, f.d2, f.height, f.height2, f.radius, f.cpBy, f.cpCut, f.cpValue, f.hasHole, f.hole, f.basis, f.coneBy, f.coneBasis, f.coneAngle, f.coneCut, f.coneApex, f.coneBaseCut, f.coneOff, f.cutA, f.cutB, f.turn, f.seam, f.thk]);

  const [folds, setFolds] = React.useState(false);
  const [foldCount, setFoldCount] = React.useState("24");
  // the flat pattern as a file: what is on screen, whether or not it was saved
  function downloadDxf() {
    if (!geo || "error" in geo) return;
    const lines = folds && geo.apex ? foldLines(geo.outer, geo.apex, Math.min(360, Math.round(Number(foldCount)))) : [];
    const url = URL.createObjectURL(new Blob([loopsToDxf(geo.outer, geo.holes, lines)], { type: "application/dxf" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `${(f.description.trim() || ("name" in built ? built.name : "unfold")).replace(/[\\/:*?"<>|]+/g, "-")}.dxf`;
    a.click();
    URL.revokeObjectURL(url);
  }

  async function save(keepOpen: boolean) {
    if ("problem" in built) { toast.error(built.problem); return; }
    const description = f.description.trim() || built.name;
    if (!description) { toast.error("Enter a description for the accessory."); return; }
    setBusy(true);
    const res = await fetch(editing ? `/api/takeoff/parts/${editing.id}` : "/api/takeoff/parts", {
      method: editing ? "PATCH" : "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        drawingId, itemNo: Number(f.itemNo) || 0, description, material: f.material.trim() || null, side: f.side, qty: Math.round(Number(f.qty)),
        paintSides: f.paintSides === "1" ? 1 : 2, buyWeightKg: editing && tab !== "ACC" ? editing.buyWeightKg : null, posNo: f.posNo.trim() || null, remark: f.remark.trim() || null,
        partType: built.body.partType, thicknessMm: built.body.thicknessMm, geometry: built.body.geometry,
        areaFormula: noSheet ? null : (formulaOverride?.trim() || built.body.areaFormula),
      }),
    }).catch(() => null);
    if (!res?.ok) { setBusy(false); toast.error(editing ? "Failed to update the part" : "Failed to add the part"); return; }
    if (editing && ((await res.clone().json().catch(() => null)) as { dxfRemoved?: boolean } | null)?.dxfRemoved) toast.warning("The shape or size changed, so the old DXF was removed from this part.");
    // Shapes drawn from sizes (arc, cone, triangle, ...) are stored with their outline as a DXF, so "Send to Nesting" can nest them.
    // A plain rectangle needs none (it is nested from its size).
    let dxfFailed = false;
    // an unchanged shape keeps the DXF it has, which may be one that was uploaded by hand
    const sameOutline = !!editing?.dxf && JSON.stringify(toManual(f)) === JSON.stringify(toManual(fromPart(editing).f));
    // a split cone is nested from its sizes and split, so it takes no DXF
    if (tab === "2D" && !sameOutline && !(f.shape === "Cone" && isSplit(coneSpec(f))) && f.shape !== "Rectangle" && f.shape !== "Custom" && geo && !("error" in geo) && geo.outer.length >= 3) {
      try {
        const saved = editing ? { id: editing.id } : ((await res.json()) as { id?: string });
        if (!saved.id) throw new Error("no id");
        const fileName = `${description.replace(/[\\/:*?"<>|]+/g, "-")}.dxf`;
        const fd = new FormData();
        fd.append("file", new File([loopsToDxf(geo.outer, geo.holes)], fileName, { type: "application/dxf" }));
        const up = await fetch(`/api/takeoff/parts/${saved.id}/dxf`, { method: "POST", body: fd });
        if (!up.ok) { dxfFailed = true; toast.error(((await up.json().catch(() => null)) as { error?: string } | null)?.error ?? "DXF upload failed"); }
      } catch { dxfFailed = true; }
    }
    setBusy(false);
    if (dxfFailed) toast.warning("The part was saved, but its outline (DXF) could not be attached — it cannot be sent to Nesting until a DXF is added.");
    if (!editing && tab === "2D" && f.shape !== "Custom") remember(f.shape);
    toast.success(editing ? `Part updated — ${description}` : `Part added — ${description}`);
    onSaved();
    if (keepOpen) {
      setF((p) => ({ ...emptyForm(Number(p.itemNo) + 1, p.shape, p.kind1d), thk: p.thk, material: p.material, side: p.side, paintSides: p.paintSides, unit: p.unit, qty: "1" }));
      setFormulaOverride(null);
      setFormulaUnlocked(false);
    } else onOpenChange(false);
  }

  const remember = (k: LibraryKey) => setRecent((r) => [k, ...r.filter((x) => x !== k)].slice(0, 8));
  const current: LibraryKey | null = showBranch ? "Branch" : showElbow ? "Elbow" : f.shape === "Custom" ? null : f.shape;

  // ----- the elbow: several plates, one per segment -----
  const spec = { od: Number(elbow.od), thk: Number(elbow.thk), radius: Number(elbow.radius), angle: Number(elbow.angle), gores: Number(elbow.gores) };
  const pieces = showElbow ? elbowPieces(spec) : [];
  const elbowQty = Number(elbow.qty);
  const elbowError = !showElbow ? "" : elbowProblem(spec) || (!elbow.name.trim() ? "Enter the name." : !(Number.isInteger(elbowQty) && elbowQty > 0) ? "Enter the quantity." : "");
  const plate = pieces.length ? elbowPlate(spec) : null;
  const whole = plate ? computeTakeoffPart({ partType: "PLATE", geometry: { length: plate.lengthMm / 1000, width: plate.widthMm / 1000 }, qty: elbowQty > 0 ? elbowQty : 1, thicknessMm: spec.thk, paintSides: Number(elbow.paintSides), areaFormula: String(plate.netAreaM2), buyWeightKg: null }) : null;
  const totals = showElbow ? (whole ? { area: whole.totalArea, paint: whole.paintAreaSqm, weight: whole.weightKg } : null) : computed ? { area: computed.totalArea, paint: computed.paintAreaSqm, weight: computed.weightKg } : null;
  const setE = (k: keyof ElbowForm, v: string) => setElbow((p) => ({ ...p, [k]: v }));

  /** An elbow is ONE Part List row; its segments follow from these sizes. */
  async function saveElbow() {
    if (elbowError) { toast.error(elbowError); return; }
    const plate = elbowPlate(spec);
    setBusy(true);
    const res = await fetch(editing ? `/api/takeoff/parts/${editing.id}` : "/api/takeoff/parts", {
      method: editing ? "PATCH" : "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        drawingId, itemNo: editing ? editing.itemNo : nextItemNo, description: elbow.name.trim(), material: elbow.material.trim() || null, side: elbow.side, qty: elbowQty,
        paintSides: Number(elbow.paintSides), buyWeightKg: editing?.buyWeightKg ?? null, posNo: elbow.posNo.trim() || null, remark: elbow.remark.trim() || null,
        partType: "PLATE", thicknessMm: spec.thk, areaFormula: null,
        geometry: { length: plate.lengthMm / 1000, width: plate.widthMm / 1000, elbow: { od: spec.od, radius: spec.radius, angle: spec.angle, gores: spec.gores } },
      }),
    }).catch(() => null);
    setBusy(false);
    if (!res?.ok) { toast.error(editing ? "Failed to update the part" : "Failed to add the part"); return; }
    if (!editing) remember("Elbow");
    toast.success(`${editing ? "Part updated" : "Part added"} — ${elbow.name.trim()}`);
    onSaved();
    onOpenChange(false);
  }

  // a split cone shows one pattern per band instead of the whole flat pattern
  const spec3d = tab === "2D" && !showElbow && f.shape === "Cone" && isSplit(coneSpec(f)) ? coneSpec(f) : null;
  const bands = spec3d ? conePieces(spec3d) : [];
  // a drawn part shows its drawing, not the box around it, for as long as its sizes are unchanged
  const profile = editing && stored?.id === editing.id && stored.sketch && outlineKey(f) === outlineKey(fromPart(editing).f) ? sketchProfile(stored.sketch) : null;
  const drawnShape = profile?.ok ? derived(profile.region) : null;
  const xy = (p: { x: number; y: number }): [number, number] => [p.x, p.y];
  const patterns: Pattern[] = bands.length
    ? bands.map((b) => ({ name: b.name, note: `${b.name} × ${b.count}${b.name === "B1" && bands.length > 1 ? " (bottom)" : ""}, ${(b.areaMm2 / 1e6).toFixed(3)} m² each`, outer: b.outline, holes: [] }))
    : showElbow
    ? pieces.map((g) => ({ name: g.name, note: `${g.name}, ${g.kind} segment, seam at ${g.seam}`, outer: g.outline, holes: [] }))
    : drawnShape ? [{ name: "flat", note: `Net flat area ${drawnShape.areaM2.toFixed(3)} m² per piece`, outer: drawnShape.outline.map(xy), holes: drawnShape.holes.map((h) => h.map(xy)) }]
    : geo && !("error" in geo) ? [{ name: "flat", note: `Net flat area ${(geo.area / 1e6).toFixed(3)} m² per piece`, outer: geo.outer, holes: geo.holes }] : [];
  const emptyNote = showElbow ? (elbow.od || elbow.thk || elbow.radius ? elbowError : "Type the sizes to see each segment.")
    : touched ? ("problem" in built ? built.problem : geo && "error" in geo ? geo.error : "") : "Type the sizes to see the flat pattern.";
  let mesh: Face[] = [];
  if (showElbow) { if (pieces.length) mesh = tube(bend(spec.radius, spec.angle, (spec.gores - 1) * 2).filter((_, i, a) => i === 0 || i === a.length - 1 || i % 2 === 1), spec.od / 2); }
  else if (tab === "2D") mesh = meshOf(f, patterns[0]?.outer ?? null);
  let cuts: Face[] | undefined;
  if (spec3d && bands.length) ({ faces: mesh, lines: cuts } = cutCone(spec3d.d1 / 2, spec3d.d2 / 2, spec3d.h, spec3d.around, spec3d.along));

  function pickShape(k: LibraryKey) {
    if (k === "Branch" && editing && !savedBranch) { toast.error("Add a branch as a new part."); return; }
    setOneD(null);
    setElbowOn(k === "Elbow");
    setBranchOn(k === "Branch");
    if (k !== "Elbow" && k !== "Branch") { set("shape", k); set("asBar", false); setFormulaOverride(null); setFormulaUnlocked(false); }
  }
  function openOneD(kind: OneD) {
    setOneD(kind);
    setElbowOn(false);
    setBranchOn(false);
    // a rod starts clean: a profile picked before must not leave its weight behind
    if (kind === "rod") setF((p) => (p.profile.startsWith("Ø") ? p : { ...p, profile: "", kgPerM: "", paintPerM: "" }));
    if (kind === "bar") setF((p) => (isSquare(p.profile) ? p : { ...p, profile: "", kgPerM: "", paintPerM: "" }));
    if (kind === "flatbar") setF((p) => ({ ...p, shape: "Rectangle", asBar: true, hasHole: false }));
    else setF((p) => ({ ...p, asBar: false, kind1d: kind === "pipe" ? "PIPE" : "HOT_ROLLED" }));
  }
  function saveTemplate() {
    const name = templateName?.trim();
    if (!name || !current) return;
    const values: Record<string, unknown> = current === "Elbow" ? { ...elbow } : current === "Branch" ? { ...branch } : { ...f };
    delete values.itemNo;
    setTemplates((t) => [{ name, shape: current, values }, ...t.filter((x) => x.name !== name)]);
    setTemplateName(null);
    toast.success(`Template saved: ${name}`);
  }
  function applyTemplate(t: Stored) {
    pickShape(t.shape);
    if (t.shape === "Branch") { setBranch({ ...emptyBranch, ...(t.values as Partial<BranchForm>) }); return; }
    if (t.shape === "Elbow") setElbow({ ...emptyElbow, ...(t.values as Partial<ElbowForm>) });
    else setF((p) => ({ ...p, ...(t.values as Partial<F>), shape: t.shape as F["shape"] }));
  }

  const select = "h-9 w-full rounded-md border border-input bg-background px-2 text-sm text-foreground";
  const mat = showElbow ? elbow.material : f.material;
  const setMat = (v: string) => (showElbow ? setE("material", v) : set("material", v));
  const { material, grade } = splitMaterial(mat);
  const qtyValue = showElbow ? elbow.qty : f.qty;
  const setQty = (v: string) => (showElbow ? setE("qty", v) : set("qty", v));
  const locked = !!editing?.groupId;
  const mainFields = (
    <>
      <div className="grid grid-cols-3 gap-2">
        <Field label="Material">
          <Input list="add-part-materials" value={material} placeholder="e.g. S235" onChange={(e) => setMat(e.target.value + grade)} />
          <datalist id="add-part-materials">{MATERIALS.map((m) => <option key={m} value={m} />)}</datalist>
        </Field>
        <Field label="Grade">
          <select className={select} value={grade} disabled={!MATERIALS.includes(material)} onChange={(e) => setMat(material + e.target.value)}>
            <option value="">None</option>
            {GRADES.map((g) => <option key={g} value={g}>{g}</option>)}
          </select>
        </Field>
        {tab === "2D" ? <Field label="Thickness (mm)"><NumInput value={showElbow ? elbow.thk : f.thk} onChange={(v) => (showElbow ? setE("thk", v) : set("thk", v))} /></Field> : <div />}
      </div>
      <div className="grid grid-cols-2 gap-2">
        <Field label={showElbow ? "Elbows (quantity)" : "Quantity"}>
          <div className="flex items-center gap-1">
            <Button type="button" variant="outline" aria-label="Less" disabled={locked} onClick={() => setQty(String(Math.max(1, (Number(qtyValue) || 1) - 1)))}>−</Button>
            <Input type="number" min={1} step={1} className="text-center" value={qtyValue} disabled={locked} onChange={(e) => setQty(e.target.value)} />
            <Button type="button" variant="outline" aria-label="More" disabled={locked} onClick={() => setQty(String((Number(qtyValue) || 0) + 1))}>+</Button>
          </div>
          {locked && !showElbow && <span className="text-[11px]">From the assembly: {editing?.qtyPerAssembly} per assembly</span>}
        </Field>
        <Field label="Unit"><Input value={tab === "ACC" ? f.unit : "Piece"} disabled readOnly /></Field>
      </div>
    </>
  );
  const elbowField = (label: string, k: keyof ElbowForm, type = "number") => (
    <Field label={label}><Input type={type} value={elbow[k]} onChange={(e) => setE(k, e.target.value)} /></Field>
  );

  const title = editing ? "Edit part" : tab === "2D" ? "Add part" : tab === "1D" ? "Add section / pipe" : "Add accessory";
  const desc = editing ? "Change the size or any other field — the area, weight and paint area are worked out again." : tab === "2D" ? "Choose a shape from the library, or draw your own. All sizes are in mm."
    : tab === "1D" ? "Type the profile (or pipe) and its cut length in mm." : "A bought-out item: priced per unit, not nested.";

  const calculations = (
    <div className="rounded-md border border-border bg-primary/5 p-3">
      <button type="button" className="flex w-full items-center justify-between text-xs font-medium text-foreground" onClick={() => setShowEq((v) => !v)}>
        <span className="flex items-center gap-1.5"><Sigma className="h-3.5 w-3.5" /> Calculations</span>
        <span className="text-muted-foreground">{showEq ? "Hide equations" : "Show equations"}</span>
      </button>
      <div className="mt-2 grid grid-cols-3 gap-2 text-xs">
        {tab !== "ACC" && <div><span className="text-muted-foreground">Total Area</span><div className="font-semibold tabular-nums">{computed ? computed.totalArea.toFixed(3) : "—"} m²</div></div>}
        {tab !== "ACC" && <div><span className="text-muted-foreground">Paint Area</span><div className="font-semibold tabular-nums">{computed ? computed.paintAreaSqm.toFixed(3) : "—"} m²</div></div>}
        <div><span className="text-muted-foreground">Weight</span><div className="font-semibold tabular-nums text-primary">{computed ? computed.weightKg.toFixed(1) : "—"} kg</div></div>
      </div>
      {showEq && explanation && (
        <div className="mt-3 flex flex-wrap gap-x-6 gap-y-1.5 border-t border-border pt-2 text-xs">
          {explanation.lines.map((line) => (
            <div key={line.label} className="min-w-[160px]">
              <div className="text-muted-foreground">{line.label}</div>
              <div className="font-mono text-foreground">{line.formula} <span className="text-muted-foreground">=</span> <span className="font-semibold">{line.result}</span></div>
            </div>
          ))}
        </div>
      )}
    </div>
  );

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        // the drawing tab needs room: a wide window, or the whole screen
        className={cn(
          "w-[calc(100vw-1rem)] overflow-y-auto p-4 sm:p-6",
          full ? "h-[100dvh] max-h-none w-screen max-w-none content-start gap-3 rounded-none sm:p-4" : drawing || (baseTab === "2D" && !editing) ? "max-h-[95vh] max-w-[90rem]" : baseTab === "2D" ? "max-h-[95vh] max-w-3xl" : "max-h-[92vh] max-w-2xl",
        )}
        // Esc cancels the current drawing tool, and a stray click outside must not throw a drawing away
        onEscapeKeyDown={(e) => { if (drawing) e.preventDefault(); }}
        onInteractOutside={(e) => { if (drawn) e.preventDefault(); }}
      >
        {drawing && (
          <button
            type="button" onClick={() => setFullScreen((v) => !v)} aria-pressed={full}
            className="absolute right-12 top-3 flex items-center gap-1.5 rounded-md border border-border px-2 py-1 text-xs hover:bg-muted"
          >
            {full ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
            {full ? "Exit full screen" : "Full screen"}
          </button>
        )}
        <DialogHeader className={cn("flex-row items-center gap-3 space-y-0", drawing && "pr-40")}>
          <span className="rounded-lg bg-primary/10 p-2 text-primary"><Box className="h-7 w-7" /></span>
          <div>
            <DialogTitle className="text-xl">{editing ? "Edit part" : baseTab === "2D" ? "Add Part" : title}</DialogTitle>
            <DialogDescription>{drawing ? "Draw the outline and the holes, then constrain and dimension them (mm)." : baseTab === "2D" && !editing ? "Choose how you want to create your part" : desc}</DialogDescription>
          </div>
        </DialogHeader>

        {canDraw && drawing && (
          <div className="grid max-w-md grid-cols-2 gap-2" role="tablist">
            <Button type="button" role="tab" aria-selected={!drawing} variant={drawing ? "outline" : "default"} onClick={() => setMode("size")}>{editing ? "Sizes" : "Shape Library"}</Button>
            <Button type="button" role="tab" aria-selected={drawing} variant={drawing ? "default" : "outline"} onClick={openDrawing}><Pencil className={iconCls} /> Manual Drawing</Button>
          </div>
        )}
        {canDraw && drawn && <div hidden={!drawing}>
          {draft?.note && <p className="mb-2 rounded-md border border-amber-500/40 bg-amber-500/10 p-2 text-xs text-amber-800 dark:text-amber-200">{draft.note}</p>}
          <ManualDrawing key={draft?.key} active={drawing} fullScreen={full} onChange={onSketch} initial={draft?.sketch} /><AddDrawnPart key={JSON.stringify([draft?.key, f.description, f.thk, f.qty, f.material])} state={sketched} drawingId={drawingId} nextItemNo={nextItemNo} lockedQty={!!editing?.groupId} existing={editing ? { id: editing.id, name: f.description, thk: f.thk, qty: f.qty, material: f.material, keep: { itemNo: Number(f.itemNo) || 0, side: f.side, paintSides: f.paintSides === "1" ? 1 : 2, buyWeightKg: editing.buyWeightKg, posNo: f.posNo.trim() || null, remark: f.remark.trim() || null } } : undefined} onAdded={() => { onSaved(); onOpenChange(false); }} /></div>}
        {drawing && (
          <div className="flex justify-end">
            <Button variant="secondary" onClick={() => onOpenChange(false)}>Cancel</Button>
          </div>
        )}
        {!drawing && (<>
        {tab === "2D" && f.shape === "Custom" && (
          <p className="rounded-md border border-border bg-muted/30 p-2 text-xs text-muted-foreground">
            This plate has its own area formula (shown below), so it is kept as it is.
          </p>
        )}
        {/* with the library on the left, Profiles / Pipes there already choose between the two */}
        {tab === "1D" && baseTab !== "2D" && (
          <div className="grid grid-cols-2 gap-2">
            <Button type="button" variant={f.kind1d === "HOT_ROLLED" ? "default" : "outline"} onClick={() => set("kind1d", "HOT_ROLLED")}>Hot rolled section</Button>
            <Button type="button" variant={f.kind1d === "PIPE" ? "default" : "outline"} onClick={() => set("kind1d", "PIPE")}>Pipe</Button>
          </div>
        )}

        <div className={cn("grid grid-cols-1 gap-4", baseTab === "2D" && !editing && (showBranch ? "lg:grid-cols-[18rem_minmax(0,1fr)]" : "lg:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)]"))}>
          {baseTab === "2D" && !editing && (
            <div className="flex min-h-0 flex-col gap-3 lg:h-[min(46rem,calc(95vh-11rem))]">
              {canDraw && (
                <div className="grid grid-cols-2 gap-2" role="tablist">
                  <Button type="button" role="tab" aria-selected><Box className={iconCls} /> Shape Library</Button>
                  <Button type="button" role="tab" aria-selected={false} variant="outline" onClick={openDrawing}><Pencil className={iconCls} /> Manual Drawing</Button>
                </div>
              )}
              <ShapeLibrary
                selected={oneD ? "" : showBranch ? "Branch" : showElbow ? "Elbow" : f.shape} icons={SHAPE_ICONS}
                onPick={pickShape} onOpen1d={openOneD} linear={oneD}
                sections={sections.library} profile={f.profile} onSection={(name) => { openOneD("profile"); setProfile(name); }}
                onDraw={canDraw ? openDrawing : undefined}
                onCategory={editing ? undefined : pickShape}
                coneCards={
                  <ConeCards
                    startOpen={!!editing} by={f.coneBy} onFrustum={() => pickShape("Cone")}
                    onBy={(by) => { pickShape("Cone"); setF((p) => ({ ...p, coneBy: by, ...(isCutCone(by) ? { around: "1" } : {}), along: by === "levels" ? (Number(p.along) > 1 ? p.along : "3") : "1" })); }}
                  />
                }
                branchCards={
                  <div className="space-y-2">
                    <p className="text-sm font-semibold">Branches</p>
                    {([["T-Branch", "90°, on centre", { angle: "90", offset: "0" }], ["Angled Branch", "Wye, 45°", { angle: "45", offset: "0" }], ["Offset Branch", "Off the main centre", null], ["Y-Branch", "Coming soon", undefined]] as const).map(([title, note, preset]) => {
                      const off = Number(branch.offset) !== 0;
                      const on = showBranch && (title === "Offset Branch" ? off : !off && preset?.angle === branch.angle);
                      return (
                        <button key={title} type="button" disabled={preset === undefined} aria-pressed={on}
                          onClick={() => {
                            pickShape("Branch");
                            // the offset card starts at the largest whole offset these sizes allow, at most 50 mm
                            const room = Math.floor((Number(branch.od) - Number(branch.branchOd)) / 2);
                            setBranch((b) => ({ ...b, ...(preset ?? { offset: String(room > 0 ? Math.min(50, room) : 50) }) }));
                          }}
                          className={cn("flex w-full flex-col items-center gap-1 rounded-lg border p-3 text-xs font-medium disabled:opacity-50", on ? "border-primary bg-primary/10 text-primary" : "border-border hover:bg-muted")}>
                          <Svg><path d={title === "T-Branch" ? "M2 14h20v7H2zM9 14V3h6v11" : title === "Y-Branch" ? "M10 22v-9L3 5l4-3 5 7 5-7 4 3-7 8v9z" : title === "Angled Branch" ? "M2 14h20v7H2zM7 14l8-11 5 3-6 8" : "M2 14h20v7H2zM14 17V3h6v14"} /></Svg>
                          {title}
                          <span className="font-normal text-muted-foreground">{note}</span>
                        </button>
                      );
                    })}
                  </div>
                }
                sizeCards={(kind, query) => (
                  <SizeCards kind={kind} query={query} od={f.od} wall={f.thk} diameter={diameter} side={side} width={f.width}
                    onPipe={putPipe} onRod={(d) => setDiameter(String(d))} onSquare={(d) => setSide(String(d))}
                    onFlat={(w, t) => setF((p) => ({ ...p, width: String(w), thk: String(t) }))} />
                )}
                favorites={favorites} recent={recent} templates={templates}
                onStar={(k) => setFavorites((l) => (l.includes(k) ? l.filter((x) => x !== k) : [...l, k]))}
                onTemplate={applyTemplate} onRemoveTemplate={(name) => setTemplates((l) => l.filter((t) => t.name !== name))}
              />
            </div>
          )}
          {showBranch && (
            <div className="min-w-0 lg:h-[min(46rem,calc(95vh-11rem))] lg:overflow-y-auto lg:pr-1">
              <BranchPanel form={branch} onChange={setBranch} drawingId={drawingId} nextItemNo={nextItemNo}
                edit={editing && savedBranch ? { id: editing.id, itemNo: editing.itemNo, piece: savedBranch.piece, side: editing.side, paintSides: editing.paintSides, buyWeightKg: editing.buyWeightKg ?? null } : undefined}
                onAdded={() => { remember("Branch"); onSaved(); onOpenChange(false); }} />
            </div>
          )}
          <div className={cn("min-w-0 space-y-3", baseTab === "2D" && "lg:h-[min(46rem,calc(95vh-11rem))] lg:overflow-y-auto lg:pr-1", showBranch && "hidden")}>
            {editing && canDraw && (
              <Button type="button" variant="outline" className="w-full" disabled={!drawReady} onClick={openDrawing}>
                <Pencil className={iconCls} /> Edit in Manual Drawing (fillet, holes, cut-outs)
              </Button>
            )}
            {tab === "1D" && baseTab === "2D" && (f.kind1d === "PIPE" || sections.find(f.profile)) && (
              <div className="rounded-lg border border-border bg-secondary/40">
                <ShapeView3D faces={sectionMesh(f.kind1d === "PIPE" ? "CHS" : sections.find(f.profile)!.family)} spin label="3D preview of the section, drag to turn" className="h-48 w-full p-3" />
              </div>
            )}
            {tab === "2D" && (
              <DevelopmentPanel
                patterns={patterns} empty={emptyNote} mesh={mesh} lines={cuts}
                onDraw={canDraw && drawReady ? openDrawing : undefined}
                onClear={() => { if (showElbow) setElbow(emptyElbow); else setF((p) => ({ ...emptyForm(Number(p.itemNo), p.shape, p.kind1d), material: p.material })); }}
                onUndo={!showElbow && past.i > 0 ? () => step(-1) : undefined}
                onRedo={!showElbow && past.i < past.list.length - 1 ? () => step(1) : undefined}
              />
            )}
            <div className={cn("grid gap-3", baseTab === "2D" && "xl:grid-cols-[minmax(0,1fr)_11rem]")}>
            <div className={cn("min-w-0 space-y-3", baseTab === "2D" && "rounded-lg border border-border p-3")}>
            {baseTab === "2D" && <h3 className="text-sm font-semibold">Part Parameters</h3>}
            {mainFields}
            {showElbow && (
              <>
                <div className="grid grid-cols-2 gap-2">
                  {elbowField("Outside Ø (mm)", "od")}{elbowField("Centre-line radius (mm)", "radius")}
                  {elbowField("Bend angle (°)", "angle")}{elbowField("Segments", "gores")}
                </div>
                {elbowField("Name", "name", "text")}
                <div className="grid grid-cols-2 gap-2">
                  <Field label="Side"><select className={select} value={elbow.side} onChange={(e) => setE("side", e.target.value)}><option value="EXTERNAL">External</option><option value="INTERNAL">Internal</option><option value="BOTH">Both</option></select></Field>
                  <Field label="Paint"><select className={select} value={elbow.paintSides} onChange={(e) => setE("paintSides", e.target.value)}><option value="1">1 side</option><option value="2">2 sides</option></select></Field>
                  {elbowField("Pos. no. (optional)", "posNo", "text")}{elbowField("Remark (optional)", "remark", "text")}
                </div>
                <p className="text-xs text-muted-foreground">Patterns are on the mean diameter, with no weld or bend allowance. Saved as one part; confirm its segments in 2D Nesting.</p>
              </>
            )}
            {!showElbow && <>
            {/* ---------------- 2D sizes ---------------- */}
            {tab === "2D" && f.shape === "Custom" && (
              <div className="grid grid-cols-2 gap-2">
                <Field label="Length (mm)"><NumInput autoFocus value={f.length} onChange={(v) => set("length", v)} /></Field>
                <Field label="Width (mm)"><NumInput value={f.width} onChange={(v) => set("width", v)} /></Field>
              </div>
            )}
            {tab === "2D" && flatBar && (
              <div className="flex flex-wrap gap-1">
                {FLAT_SIZES.map(([w, t]) => (
                  <Button key={`${w}x${t}`} type="button" size="sm" variant={f.width === String(w) && f.thk === String(t) ? "default" : "outline"} onClick={() => setF((p) => ({ ...p, width: String(w), thk: String(t) }))}>{w}×{t}</Button>
                ))}
              </div>
            )}
            {tab === "2D" && f.shape === "Rectangle" && (
              <div className="grid grid-cols-2 gap-2">
                <Field label="Length (mm)"><NumInput autoFocus value={f.length} onChange={(v) => set("length", v)} /></Field>
                <Field label="Width (mm)"><NumInput value={f.width} onChange={(v) => set("width", v)} /></Field>
              </div>
            )}
            {tab === "2D" && f.shape === "Triangle" && (
              <div className="grid grid-cols-3 gap-2">
                <Field label="Side 1 (mm)"><NumInput autoFocus value={f.a} onChange={(v) => set("a", v)} /></Field>
                <Field label="Side 2 (mm)"><NumInput value={f.b} onChange={(v) => set("b", v)} /></Field>
                <Field label="Angle between (°)"><NumInput value={f.angle} onChange={(v) => set("angle", v)} /></Field>
              </div>
            )}
            {tab === "2D" && f.shape === "Trapezoid" && (
              <div className="grid grid-cols-3 gap-2">
                <Field label="Bottom base (mm)"><NumInput autoFocus value={f.a} onChange={(v) => set("a", v)} /></Field>
                <Field label="Top base (mm)"><NumInput value={f.b} onChange={(v) => set("b", v)} /></Field>
                <Field label="Height (mm)"><NumInput value={f.height} onChange={(v) => set("height", v)} /></Field>
              </div>
            )}
            {tab === "2D" && f.shape === "Circle" && (
              <Field label="Diameter (mm)"><NumInput autoFocus value={f.d1} onChange={(v) => set("d1", v)} /></Field>
            )}
            {tab === "2D" && f.shape === "Cone" && (
              <>
                <ConeMethod
                  cut={f.coneCut} angle={f.coneAngle} onCut={(v) => set("coneCut", v)} onAngle={(v) => set("coneAngle", v)}
                  apex={f.coneApex} baseCut={f.coneBaseCut} onApex={(v) => set("coneApex", v)} onBaseCut={(v) => set("coneBaseCut", v)}
                  off={f.coneOff} onOff={(v) => set("coneOff", v)}
                  bad={isCutCone(f.coneBy) ? truncatedProblem(truncatedInput(f)) : null}
                  by={f.coneBy}
                  d1={f.d1} d2={f.d2} value={f.coneBy === "angle" ? f.coneAngle : f.height}
                  onD1={(v) => set("d1", v)} onD2={(v) => set("d2", v)} onValue={(v) => set(f.coneBy === "angle" ? "coneAngle" : "height", v)}
                />
                <div className="flex flex-wrap items-center gap-3 text-sm">
                  <span className="text-muted-foreground">These sizes are:</span>
                  {(["inside", "mean", "outside"] as const).map((b) => (
                    <label key={b} className="flex items-center gap-1 capitalize">
                      <input type="radio" name="cone-basis" checked={f.coneBasis === b} onChange={() => set("coneBasis", b)} /> {b}
                    </label>
                  ))}
                </div>
                {f.coneBasis !== "mean" && !(Number(f.thk) > 0) && <p className="text-xs text-destructive">Enter the thickness: {f.coneBasis} sizes need it.</p>}
                <p className="text-xs text-muted-foreground">The cone is worked out <b>flattened</b> (unrolled): {f.coneBy === "truncated" ? "the top edge is a curve, from the slanted cut." : f.coneBy === "truncated2" ? "both edges are curves, from the slanted cuts." : f.coneBy === "truncated3" ? "the top edge has two curves that meet in a corner." : "a circle sector, or a ring sector if the top Ø is more than 0."}</p>
                {!isCutCone(f.coneBy) && <div className="grid grid-cols-2 gap-2">
                  <Field label="Radial sections (cuts from the apex)"><Input type="number" min={1} max={CONE_MAX_AROUND} step={1} value={f.around} onChange={(e) => set("around", e.target.value)} /></Field>
                  {f.coneBy === "levels" && <Field label="Pieces along the height (cuts round the cone)"><Input type="number" min={1} max={CONE_MAX_ALONG} step={1} value={f.along} onChange={(e) => set("along", e.target.value)} /></Field>}
                </div>}
                {bands.length > 0 && spec3d && (
                  <p className="text-xs text-muted-foreground">
                    {spec3d.around * spec3d.along} pieces per cone, cut at equal steps of the height. Still one part here; confirm the pieces in 2D Nesting. No weld or bend allowance.
                  </p>
                )}
              </>
            )}
            {tab === "2D" && f.shape === "Cylinder" && (
              <>
                <div className="grid grid-cols-2 gap-2">
                  <Field label="Diameter Ø (mm)"><NumInput autoFocus value={f.d1} onChange={(v) => set("d1", v)} /></Field>
                  <Field label="Height (mm)"><NumInput value={f.height} onChange={(v) => set("height", v)} /></Field>
                </div>
                <Field label="The diameter is">
                  <select className="h-9 rounded-md border border-input bg-background px-2 text-sm text-foreground" value={f.basis} onChange={(e) => set("basis", e.target.value)}>
                      <option value="">Choose…</option>
                      <option value="inside">Inside</option>
                      <option value="outside">Outside</option>
                      <option value="mean">Mean</option>
                    </select>
                </Field>
                <p className="text-xs text-muted-foreground">The cylinder is worked out <b>flattened</b>: a rectangle π × mean Ø long.</p>
              </>
            )}
            {tab === "2D" && f.shape === "Cylinder part" && (
              <>
                <div className="grid grid-cols-2 gap-2">
                  <Field label="Radius R (mm)"><NumInput autoFocus value={f.radius} onChange={(v) => set("radius", v)} /></Field>
                  <Field label={f.cpCut ? "Height – left end (mm)" : "Height (mm)"}><NumInput value={f.height} onChange={(v) => set("height", v)} /></Field>
                </div>
                <Field label="The radius is (chord and arc are read on the same surface)">
                  <select className="h-9 rounded-md border border-input bg-background px-2 text-sm text-foreground" value={f.basis} onChange={(e) => set("basis", e.target.value)}>
                      <option value="">Choose…</option>
                      <option value="inside">Inside</option>
                      <option value="outside">Outside</option>
                      <option value="mean">Mean</option>
                    </select>
                </Field>
                <label className="flex cursor-pointer items-center gap-2 text-sm">
                  <Checkbox checked={f.cpCut} onCheckedChange={(v) => setF((p) => ({ ...p, cpCut: v === true, cpBy: v !== true && p.cpBy === "Slope" ? "Chord" : p.cpBy }))} />
                  Cut off at an angle (one end taller than the other)
                </label>
                {f.cpCut && <Field label="Height – right end (mm)"><NumInput value={f.height2} onChange={(v) => set("height2", v)} /></Field>}
                <div className="grid grid-cols-2 gap-2">
                  <Field label="The piece is given by">
                    <select className="h-9 rounded-md border border-input bg-background px-2 text-sm text-foreground" value={f.cpBy} onChange={(e) => set("cpBy", e.target.value as F["cpBy"])}>
                      <option value="Chord">Chord length (straight across)</option>
                      <option value="Arc">Arc length (along the curve)</option>
                      <option value="Angle">Angle around the cylinder (°)</option>
                      {f.cpCut && <option value="Slope">Angle of the line between the ends, flat (°)</option>}
                    </select>
                  </Field>
                  <Field label={f.cpBy === "Angle" ? "Angle (°)" : f.cpBy === "Slope" ? "Cut angle (°)" : f.cpBy === "Arc" ? "Arc length (mm)" : "Chord (mm)"}>
                    <NumInput value={f.cpValue} onChange={(v) => set("cpValue", v)} />
                  </Field>
                </div>
              </>
            )}
            {tab === "2D" && f.shape === "Mitred cylinder" && (
              <>
                <div className="grid grid-cols-2 gap-2">
                  <Field label="Diameter Ø (mm)"><NumInput autoFocus value={f.d1} onChange={(v) => set("d1", v)} /></Field>
                  <Field label="The diameter is">
                    <select className="h-9 rounded-md border border-input bg-background px-2 text-sm text-foreground" value={f.basis} onChange={(e) => set("basis", e.target.value)}>
                      <option value="">Choose…</option>
                      <option value="inside">Inside</option>
                      <option value="outside">Outside</option>
                      <option value="mean">Mean</option>
                    </select>
                  </Field>
                </div>
                <Field label="Length on the centre line (mm)"><NumInput value={f.height} onChange={(v) => set("height", v)} /></Field>
                <div className="grid grid-cols-2 gap-2">
                  <Field label="Cut angle, end A (°)"><NumInput value={f.cutA} onChange={(v) => set("cutA", v)} /></Field>
                  <Field label="Cut angle, end B (°)"><NumInput value={f.cutB} onChange={(v) => set("cutB", v)} /></Field>
                  <Field label="Turn of end B (°)"><NumInput value={f.turn} onChange={(v) => set("turn", v)} /></Field>
                  <Field label="Seam position (°)"><NumInput value={f.seam} onChange={(v) => set("seam", v)} /></Field>
                </div>
                <p className="text-xs text-muted-foreground">Angles are from a square cut (0 = square). Turn 0 puts both short sides on one line, 180 makes equal cuts parallel. The seam is measured from the short side of end A. The pattern is on the neutral surface: no bend allowance or weld preparation.</p>
              </>
            )}
            {tab === "2D" && f.shape === "Arc" && (
              <>
                <div className="grid grid-cols-3 gap-2">
                  <Field label="Inner radius (mm)"><NumInput autoFocus placeholder="0 = pie slice" value={f.radius} onChange={(v) => set("radius", v)} /></Field>
                  <Field label="Strip width (mm)"><NumInput value={f.width} onChange={(v) => set("width", v)} /></Field>
                  <Field label="Angle (°)"><NumInput value={f.angle} onChange={(v) => set("angle", v)} /></Field>
                </div>
                <p className="text-xs text-muted-foreground">A curved strip (ring sector). The width is measured along the radius and the ends are cut along the radius.</p>
              </>
            )}

            {tab === "2D" && !noHole && !flatBar && (
              <div className="space-y-2">
                <label className="flex cursor-pointer items-center gap-2 text-sm">
                  <Checkbox checked={f.hasHole} onCheckedChange={(v) => set("hasHole", v === true)} />
                  Has a round hole (in the middle)
                </label>
                {f.shape === "Rectangle" && (
                  <label className="flex items-center gap-2 text-sm" title="Length = bar length, Width x Thk = profile. It goes to 1D Nesting and is cut from stock bars.">
                    <Checkbox checked={f.asBar} onCheckedChange={(v) => set("asBar", v === true)} />
                    Cut as bar (1D) — flat bar cut to length
                  </label>
                )}
                {f.hasHole && <Field label="Hole diameter (mm)"><NumInput value={f.hole} onChange={(v) => set("hole", v)} /></Field>}
              </div>
            )}
            {tab === "2D" && !flatBar && (
              <Field label={`Other cut-outs, total area per piece (m²)${f.shape === "Rectangle" || f.shape === "Custom" ? " — a number or a formula, e.g. PI()*0.15^2" : ""} — optional`}>
                <Input placeholder="Leave blank if there are none" value={f.cutouts} onChange={(e) => set("cutouts", e.target.value)} />
              </Field>
            )}

            {/* ---------------- 1D ---------------- */}
            {tab === "1D" && f.kind1d === "HOT_ROLLED" && (
              <>
                {isRod ? (
                  <div className="space-y-2">
                    <Field label="Diameter Ø (mm)"><NumInput autoFocus value={diameter} onChange={setDiameter} /></Field>
                    <div className="flex flex-wrap gap-1">
                      {ROD_SIZES.map((d) => (
                        <Button key={d} type="button" size="sm" variant={diameter === String(d) ? "default" : "outline"} onClick={() => setDiameter(String(d))}>Ø{d}</Button>
                      ))}
                    </div>
                    <p className="text-xs text-muted-foreground">Solid round steel (7850 kg/m³): weight and paint area follow from the diameter.</p>
                  </div>
                ) : isSquareForm ? (
                  <div className="space-y-2">
                    <Field label="Side (mm)"><NumInput autoFocus value={side} onChange={setSide} /></Field>
                    <div className="flex flex-wrap gap-1">
                      {SQUARE_SIZES.map((d) => (
                        <Button key={d} type="button" size="sm" variant={side === String(d) ? "default" : "outline"} onClick={() => setSide(String(d))}>{d}×{d}</Button>
                      ))}
                    </div>
                    <p className="text-xs text-muted-foreground">Solid square steel (7850 kg/m³): weight and paint area follow from the side.</p>
                  </div>
                ) : (
                <Field label="Profile">
                  <Input value={f.profile} onChange={(e) => setProfile(e.target.value)} placeholder="Pick from the list or type, e.g. IPE 120" list="add-part-section-list" autoComplete="off" autoFocus />
                  <datalist id="add-part-section-list">
                    {sections.library.map((s) => <option key={s.name} value={s.name}>{s.weightPerMeter} kg/m{s.paintAreaPerMeter ? ` · ${s.paintAreaPerMeter} m²/m` : ""}</option>)}
                  </datalist>
                </Field>
                )}
                <div className="grid grid-cols-3 gap-2">
                  <Field label="Length (mm)"><NumInput value={f.hrLength} onChange={(v) => set("hrLength", v)} /></Field>
                  <Field label="Weight (kg/m)"><NumInput value={f.kgPerM} onChange={(v) => set("kgPerM", v)} /></Field>
                  <Field label="Paint area (m²/m) — optional"><NumInput value={f.paintPerM} onChange={(v) => set("paintPerM", v)} /></Field>
                </div>
                {f.profile.trim() !== "" && !sections.find(f.profile) && Number(f.kgPerM) > 0 && (
                  <button
                    type="button" className="text-left text-xs text-primary hover:underline"
                    onClick={async () => {
                      const err = await sections.save(f.profile, Number(f.kgPerM), Number(f.paintPerM) > 0 ? Number(f.paintPerM) : null);
                      if (err) toast.error(err); else toast.success(`${f.profile.trim()} saved to the section library`);
                    }}
                  >
                    Not in the section library — save “{f.profile.trim()}” at {f.kgPerM} kg/m for next time
                  </button>
                )}
              </>
            )}
            {tab === "1D" && f.kind1d === "PIPE" && (
              <div className="grid grid-cols-2 gap-2">
                <Field label="Standard pipe (ASME B36.10)">
                  <select className="h-9 rounded-md border border-input bg-background px-2 text-sm text-foreground" value={stdPipe ? String(stdPipe.dn) : ""} onChange={(e) => setPipe(e.target.value)}>
                    <option value="">Other size (type it)</option>
                    {PIPES.map(({ dn, nps, od }) => <option key={dn} value={dn}>DN{dn} — {nps}″ (Ø{od})</option>)}
                  </select>
                </Field>
                <Field label="Wall / schedule">
                  <select className="h-9 rounded-md border border-input bg-background px-2 text-sm text-foreground" value={stdWall ? String(stdWall[0]) : ""} disabled={!stdPipe} onChange={(e) => { if (stdPipe && e.target.value) putPipe(stdPipe.od, Number(e.target.value)); }}>
                    <option value="">Other wall (type it)</option>
                    {stdPipe?.walls.map(([t, sch, mark]) => <option key={t} value={t}>{[`${t} mm`, sch && `SCH ${sch}`, mark].filter(Boolean).join(", ")}</option>)}
                  </select>
                </Field>
              </div>
            )}
            {tab === "1D" && f.kind1d === "PIPE" && (
              <div className="grid grid-cols-3 gap-2">
                <Field label="Outer Ø (mm)"><NumInput autoFocus value={f.od} onChange={(v) => set("od", v)} /></Field>
                <Field label="Wall thickness (mm)"><NumInput value={f.thk} onChange={(v) => set("thk", v)} /></Field>
                <Field label="Length (mm)"><NumInput value={f.pipeLength} onChange={(v) => set("pipeLength", v)} /></Field>
                {Number(f.od) > Number(f.thk) && Number(f.thk) > 0 && <p className="col-span-3 text-xs text-muted-foreground">{pipeKgPerM(Number(f.od), Number(f.thk)).toFixed(2)} kg/m (carbon steel)</p>}
              </div>
            )}

            {/* ---------------- accessory ---------------- */}
            {tab === "ACC" && (
              <div className="grid grid-cols-2 gap-2">
                <Field label="Unit"><Input value={f.unit} onChange={(e) => set("unit", e.target.value)} placeholder="pcs, m, set…" /></Field>
                <Field label="Unit weight (kg) — optional"><NumInput placeholder="Leave blank if unknown" value={f.unitWeight} onChange={(v) => set("unitWeight", v)} /></Field>
              </div>
            )}

            {/* ---------------- common ---------------- */}
            <div className="grid grid-cols-2 gap-2">
              <Field label="Side">
                <Select value={f.side} onValueChange={(v) => set("side", v as PartSide)}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="EXTERNAL">External</SelectItem>
                    <SelectItem value="INTERNAL">Internal</SelectItem>
                    <SelectItem value="BOTH">Both</SelectItem>
                  </SelectContent>
                </Select>
              </Field>
              {tab !== "ACC" && (
                <Field label="Paint">
                  <Select value={f.paintSides} onValueChange={(v) => set("paintSides", v as "1" | "2")}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="1">1 side</SelectItem>
                      <SelectItem value="2">2 sides</SelectItem>
                    </SelectContent>
                  </Select>
                </Field>
              )}
            </div>
            <Field label={tab === "ACC" ? "Description" : "Name (optional)"}>
              <Input type="text" placeholder={tab === "ACC" ? "e.g. Bolt M20x80" : ok && built.name ? built.name : "e.g. Base plate"} value={f.description} onChange={(e) => set("description", e.target.value)} />
            </Field>
            <div className="grid grid-cols-3 gap-2">
              <Field label="Pos. no. (optional)"><Input value={f.posNo} onChange={(e) => set("posNo", e.target.value)} placeholder="e.g. 12" /></Field>
              <Field label="Remark (optional)" className="col-span-2"><Input value={f.remark} onChange={(e) => set("remark", e.target.value)} placeholder="e.g. Assembly in 0518" /></Field>
            </div>

            {/* the area formula, locked until the pencil is pressed (as in the old Add Item form) */}
            {ok && !noSheet && (
              <div className="space-y-1.5 rounded-md border border-border bg-muted/30 p-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium">Area formula (per piece, single face, in metres)</span>
                  <div className="flex items-center gap-2">
                    {formulaOverride !== null && (
                      <button type="button" className="text-[11px] text-primary underline" onClick={() => { setFormulaOverride(null); setFormulaUnlocked(false); }}>Reset to default</button>
                    )}
                    <button type="button" className={`flex h-6 w-6 items-center justify-center rounded ${formulaUnlocked ? "bg-primary/15 text-primary" : "text-muted-foreground hover:bg-muted"}`} onClick={() => setFormulaUnlocked((v) => !v)} title={formulaUnlocked ? "Lock formula" : "Edit formula"}>
                      {formulaUnlocked ? <Lock className="h-3.5 w-3.5" /> : <Pencil className="h-3.5 w-3.5" />}
                    </button>
                  </div>
                </div>
                <Input className="font-mono text-xs disabled:cursor-not-allowed disabled:opacity-70" value={shownFormula} disabled={!formulaUnlocked} onChange={(e) => setFormulaOverride(e.target.value)} />
                <p className="text-[11px] text-muted-foreground">{formulaUnlocked ? "Functions: PI(), sqrt(), abs() — vars: width, length, thk, qty" : "Press the pencil to edit this formula."}</p>
                {computed?.formulaError && <p className="text-xs font-medium text-destructive">{computed.formulaError}</p>}
              </div>
            )}

            {tab !== "2D" && baseTab !== "2D" && calculations}
            </>}
            </div>
            {baseTab === "2D" && (tab === "2D" ? (
              <aside className="self-start rounded-lg border border-border bg-primary/5 p-3 text-center">
                <h3 className="flex items-center justify-center gap-1.5 text-sm font-semibold"><Sigma className="h-4 w-4 text-primary" /> Calculations</h3>
                {([["Area", totals?.area.toFixed(3), "m²"], ["Weight", totals?.weight.toFixed(2), "kg"], ["Paint Area", totals?.paint.toFixed(3), "m²"]] as const).map(([label, value, unit]) => (
                  <div key={label} className="mt-3">
                    <div className="text-xs text-muted-foreground">{label}</div>
                    <div className="text-base font-semibold tabular-nums">{value ?? "—"} {unit}</div>
                  </div>
                ))}
                {explanation && !showElbow && (
                  <details className="mt-3 text-left text-[11px]">
                    <summary className="cursor-pointer text-primary">Equations</summary>
                    {explanation.lines.map((l) => <p key={l.label} className="mt-1 break-words"><span className="text-muted-foreground">{l.label}: </span>{l.formula} = {l.result}</p>)}
                  </details>
                )}
              </aside>
            ) : calculations)}
            </div>
          </div>
        </div>

        {touched && "problem" in built && tab !== "2D" && <MascotNote mood="point">{built.problem}</MascotNote>}

        <DialogFooter className="items-center gap-2 border-t border-border pt-3 sm:space-x-0">
          {baseTab === "2D" && !editing && (
            <div className="mr-auto flex gap-2">
              {templateName === null ? (
                <Button type="button" variant="outline" disabled={!current || !!oneD} onClick={() => setTemplateName("")}><Save className={iconCls} /> Save as Template</Button>
              ) : (
                <>
                  <Input autoFocus className="w-48" value={templateName} placeholder="Template name" aria-label="Template name" onChange={(e) => setTemplateName(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") saveTemplate(); }} />
                  <Button type="button" disabled={!templateName.trim()} onClick={saveTemplate}>Save</Button>
                  <Button type="button" variant="secondary" onClick={() => setTemplateName(null)}>Close</Button>
                </>
              )}
            </div>
          )}
          {tab === "2D" && !showElbow && !showBranch && f.shape !== "Custom" && geo && !("error" in geo) && !(Number(f.around) > 1 || Number(f.along) > 1) && (
            <div className="flex items-center gap-2 text-sm">
              {geo.apex && <label className="flex items-center gap-1"><input type="checkbox" checked={folds} onChange={(e) => setFolds(e.target.checked)} /> Fold lines</label>}
              {geo.apex && folds && <Input type="number" min={2} max={360} className="w-20" aria-label="Number of sections" title="Number of sections" value={foldCount} onChange={(e) => setFoldCount(e.target.value)} />}
              <Button type="button" variant="outline" onClick={downloadDxf}>Download DXF</Button>
            </div>
          )}
          <Button variant="secondary" onClick={() => onOpenChange(false)}>Cancel</Button>
          {!editing && !showElbow && !showBranch && <Button variant="outline" disabled={!ok || busy} onClick={() => void save(true)} title="Add this part and keep the window open for the next one">Add &amp; add another</Button>}
          {showBranch ? null : showElbow ? (
            <Button disabled={!!elbowError || busy} onClick={() => void saveElbow()}>
              {busy ? <Loader2 className="animate-spin" /> : editing ? null : <Plus />} {editing ? "Save changes" : "Add to Part List"}
            </Button>
          ) : (
            <Button disabled={!ok || busy} onClick={() => void save(false)}>
              {busy ? <Loader2 className="animate-spin" /> : editing ? null : <Plus />} {editing ? "Save changes" : "Add to Part List"}
            </Button>
          )}
        </DialogFooter>
        </>)}
      </DialogContent>
    </Dialog>
  );
}
