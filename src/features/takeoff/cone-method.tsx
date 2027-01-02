"use client";

import * as React from "react";
import type { ConeBy } from "@/lib/develop/cone-input";
import { isCutCone } from "@/lib/develop/cone-input";

const METHODS: [ConeBy, string][] = [["height", "Height"], ["apex", "Apex height"], ["angle", "Cone angle"], ["levels", "Multiple levels"]];

/** The front view of the cone with the dimension that the method asks for. */
function Drawing({ by }: { by: ConeBy }) {
  if (by === "truncated3") {
    return (
      <svg viewBox="0 0 320 220" className="h-full w-full" fill="none" stroke="currentColor" aria-hidden>
        <path d="M60 180 L100 111 L173 60 L215 102 L260 180 Z" strokeWidth={2} />
        <path d="M100 111 L160 7 L215 102" strokeDasharray="5 4" opacity={0.4} />
        <path d="M160 5 V200" strokeDasharray="8 4 2 4" opacity={0.4} />
        <path d="M173 60 V18 M160 24 H173 M60 60 H260 M60 60 V180 M285 7 V180 M165 7 H290 M264 180 H290 M60 184 V205 M260 184 V205 M60 200 H260" opacity={0.7} />
      </svg>
    );
  }
  if (by === "truncated2") {
    return (
      <svg viewBox="0 0 320 220" className="h-full w-full" fill="none" stroke="currentColor" aria-hidden>
        <path d="M60 180 L110 90 L220 124 L250 136 Z" strokeWidth={2} />
        <path d="M110 90 L160 -3 L220 124 M250 136 L260 180" strokeDasharray="5 4" opacity={0.4} />
        <path d="M160 5 V200" strokeDasharray="8 4 2 4" opacity={0.4} />
        <path d="M165 106 H285 M60 180 H285 M280 106 V180 M60 184 V205 M260 184 V205 M60 200 H260 M110 90 H175 M146 58 Q160 66 174 58" opacity={0.7} />
      </svg>
    );
  }
  if (by === "truncated") {
    return (
      <svg viewBox="0 0 320 220" className="h-full w-full" fill="none" stroke="currentColor" aria-hidden>
        <path d="M60 180 L105 97 L225 116 L260 180 Z" strokeWidth={2} />
        <path d="M105 97 L160 -3 L225 116" strokeDasharray="5 4" opacity={0.4} />
        <path d="M160 5 V200" strokeDasharray="8 4 2 4" opacity={0.4} />
        <path d="M165 106 H285 M264 180 H285 M280 106 V180 M60 184 V205 M260 184 V205 M60 200 H260 M105 97 H175 M146 58 Q160 66 174 58" opacity={0.7} />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 320 220" className="h-full w-full" fill="none" stroke="currentColor" aria-hidden>
      <path d="M60 180 L120 70 H200 L260 180 Z" strokeWidth={2} />
      {by !== "levels" && <path d="M120 70 L160 -3 L200 70" strokeDasharray="5 4" opacity={0.4} />}
      {by === "levels" && <path d="M100 107 H220 M80 143 H240" strokeWidth={1.5} />}
      <path d="M160 5 V200" strokeDasharray="8 4 2 4" opacity={0.4} />
      <path d="M120 66 V40 M200 66 V40 M120 45 H200 M60 184 V205 M260 184 V205 M60 200 H260" opacity={0.7} />
      {(by === "height" || by === "levels") && <path d="M204 70 H285 M264 180 H285 M280 70 V180" opacity={0.7} />}
      {by === "apex" && <path d="M165 2 H285 M264 180 H285 M280 2 V180" opacity={0.7} />}
      {by === "angle" && <path d="M127 120 Q160 142 193 120" opacity={0.7} />}
    </svg>
  );
}

const card = "relative flex flex-col items-center gap-1 rounded-lg border bg-card p-1.5 text-center text-xs font-medium leading-tight";

/** The cone types, in the place of the shape cards; the frustum opens its four ways of giving the sizes. */
export function ConeCards({ by, onBy, onFrustum, startOpen }: { by: ConeBy; onBy: (by: ConeBy) => void; onFrustum: () => void; startOpen?: boolean }) {
  const [open, setOpen] = React.useState<"" | "frustum" | "truncation">(!startOpen ? "" : isCutCone(by) ? "truncation" : "frustum");
  const grid = "grid grid-cols-2 gap-2 xl:grid-cols-3";
  if (!open) {
    return (
      <>
        <p className="mb-1.5 mt-1 text-sm font-semibold">Cones</p>
        <div className={grid}>
          <button type="button" className={`${card} border-border hover:bg-muted`} onClick={() => { setOpen("frustum"); onFrustum(); if (isCutCone(by)) onBy("height"); }}>
            <span className="block h-20 w-full text-primary"><Drawing by="height" /></span>Right Cone Frustum
          </button>
          <button type="button" className={`${card} border-border hover:bg-muted`} onClick={() => { setOpen("truncation"); onBy("truncated"); }}>
            <span className="block h-20 w-full text-primary"><Drawing by="truncated" /></span>Right Cone Truncation
          </button>
          {["Oblique Cone"].map((label) => (
            <button key={label} type="button" disabled title="Coming soon" className={`${card} border-border opacity-50`}>
              <span className="block h-20 w-full"><Drawing by="height" /></span>{label}
              <span className="absolute right-1 top-1 rounded bg-muted px-1 text-[9px] font-normal">Soon</span>
            </button>
          ))}
        </div>
      </>
    );
  }
  if (open === "truncation") {
    return (
      <>
        <div className="mb-1.5 mt-1 flex items-center gap-2">
          <button type="button" className="text-xs font-medium text-primary hover:underline" onClick={() => setOpen("")}>← Cones</button>
          <p className="text-sm font-semibold">Right Cone Truncation</p>
        </div>
        <div className={grid}>
          {([["truncated", "Top Truncated"], ["truncated2", "Top and Base Truncated"], ["truncated3", "Top by Two Planes"]] as const).map(([id, label]) => (
            <button key={id} type="button" aria-pressed={by === id} onClick={() => onBy(id)} className={`${card} ${by === id ? "border-primary bg-primary/10 text-primary" : "border-border hover:bg-muted"}`}>
              <span className="block h-20 w-full"><Drawing by={id} /></span>{label}
            </button>
          ))}
          {["Base by Two Planes", "Base Truncated"].map((label) => (
            <button key={label} type="button" disabled title="Coming soon" className={`${card} border-border opacity-50`}>
              <span className="block h-20 w-full"><Drawing by="truncated" /></span>{label}
              <span className="absolute right-1 top-1 rounded bg-muted px-1 text-[9px] font-normal">Soon</span>
            </button>
          ))}
        </div>
      </>
    );
  }
  return (
    <>
      <div className="mb-1.5 mt-1 flex items-center gap-2">
        <button type="button" className="text-xs font-medium text-primary hover:underline" onClick={() => setOpen("")}>← Cones</button>
        <p className="text-sm font-semibold">Right Cone Frustum</p>
      </div>
      <div className={grid}>
        {METHODS.map(([id, label]) => (
          <button
            key={id} type="button" aria-pressed={by === id} onClick={() => onBy(id)}
            className={`${card} ${by === id ? "border-primary bg-primary/10 text-primary" : "border-border hover:bg-muted"}`}
          >
            <span className="block h-20 w-full"><Drawing by={id} /></span>{label}
          </button>
        ))}
      </div>
    </>
  );
}

/** The front view of the chosen method, with the sizes typed on it. */
export function ConeMethod({ by, d1, d2, value, onD1, onD2, onValue, cut, angle, onCut, onAngle, apex, baseCut, onApex, onBaseCut, off, onOff, bad }: {
  off: string; onOff: (v: string) => void;
  apex: string; baseCut: string; onApex: (v: string) => void; onBaseCut: (v: string) => void;
  bad: { field: "h" | "cut" | "base" | "off"; message: string } | null;
  by: ConeBy;
  cut: string; angle: string; onCut: (v: string) => void; onAngle: (v: string) => void;
  d1: string; d2: string; value: string;
  onD1: (v: string) => void; onD2: (v: string) => void; onValue: (v: string) => void;
}) {
  const box = (label: string, v: string, on: (v: string) => void, at: string, placeholder?: string, wrong?: boolean) => (
    <label className={`absolute w-24 -translate-x-1/2 text-center ${at}`}>
      <input
        type="number" min={label === "Offset" ? undefined : 0} step="any" aria-label={label} title={label} value={v} placeholder={placeholder ?? label}
        onChange={(e) => on(e.target.value)} aria-invalid={wrong || undefined}
        className={`h-7 w-full rounded-md border bg-background px-1 text-center text-xs ${wrong ? "border-2 border-destructive text-destructive" : "border-primary text-foreground"}`}
      />
    </label>
  );
  return (
    <div className="space-y-2">
      <div className="relative mx-auto aspect-[320/220] w-full max-w-sm">
        <Drawing by={by} />
        {by === "truncated" ? <>
          {box("Cone angle °", angle, onAngle, "left-1/2 top-[5%]")}
          {box("Cut angle °", cut, onCut, "left-[20%] top-[34%]", undefined, bad?.field === "cut")}
        </> : by === "truncated2" ? <>
          {box("Apex height", apex, onApex, "left-1/2 top-[3%]")}
          {box("Top cut °", cut, onCut, "left-[18%] top-[30%]", undefined, bad?.field === "cut")}
          {box("Base cut °", baseCut, onBaseCut, "left-[82%] top-[66%]", undefined, bad?.field === "base")}
        </> : by === "truncated3" ? <>
          {box("Offset", off, onOff, "left-[34%] top-[2%]", undefined, bad?.field === "off")}
          {box("Apex height", apex, onApex, "left-[85%] top-[22%]")}
          {box("Left angle °", cut, onCut, "left-[20%] top-[36%]", undefined, bad?.field === "cut")}
          {box("Right angle °", baseCut, onBaseCut, "left-[66%] top-[36%]", undefined, bad?.field === "base")}
        </> : box("Top Ø", d2, onD2, "left-1/2 top-[7%]", "Top Ø")}
        {box("Bottom Ø", d1, onD1, "left-1/2 bottom-0")}
        {box(by === "apex" ? "Apex height" : by === "angle" ? "Angle °" : "Height", value, onValue,
          by === "angle" ? "left-1/2 top-[66%]" : by === "truncated3" ? "left-[17%] top-[62%]" : "left-[87%] top-[48%]", undefined, bad?.field === "h")}
      </div>
      {bad && <p role="alert" className="text-center text-xs font-medium text-destructive">{bad.message}</p>}
    </div>
  );
}
