"use client";

import * as React from "react";
import type { ConeBy } from "@/lib/develop/cone-input";

const METHODS: [ConeBy, string][] = [["height", "Height"], ["apex", "Apex height"], ["angle", "Cone angle"], ["levels", "Multiple levels"]];

/** The front view of the cone with the dimension that the method asks for. */
function Drawing({ by }: { by: ConeBy }) {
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

export function ConeMethod({ by, onBy, d1, d2, value, onD1, onD2, onValue }: {
  by: ConeBy; onBy: (by: ConeBy) => void;
  d1: string; d2: string; value: string;
  onD1: (v: string) => void; onD2: (v: string) => void; onValue: (v: string) => void;
}) {
  const box = (label: string, v: string, on: (v: string) => void, at: string, placeholder?: string) => (
    <label className={`absolute w-24 -translate-x-1/2 text-center ${at}`}>
      <input
        type="number" min={0} step="any" aria-label={label} title={label} value={v} placeholder={placeholder ?? label}
        onChange={(e) => on(e.target.value)}
        className="h-7 w-full rounded-md border border-primary bg-background px-1 text-center text-xs text-foreground"
      />
    </label>
  );
  return (
    <div className="space-y-2">
      <div className="grid grid-cols-4 gap-1">
        {METHODS.map(([id, label]) => (
          <button
            key={id} type="button" aria-pressed={by === id} onClick={() => onBy(id)}
            className={`rounded-lg border p-1 text-xs ${by === id ? "border-primary bg-primary/10" : "border-border"}`}
          >
            <span className="block h-14"><Drawing by={id} /></span>
            {label}
          </button>
        ))}
      </div>
      <div className="relative mx-auto aspect-[320/220] w-full max-w-sm">
        <Drawing by={by} />
        {box("Top Ø", d2, onD2, "left-1/2 top-[7%]", "Top Ø")}
        {box("Bottom Ø", d1, onD1, "left-1/2 bottom-0")}
        {box(by === "apex" ? "Apex height" : by === "angle" ? "Angle °" : "Height", value, onValue,
          by === "angle" ? "left-1/2 top-[66%]" : "left-[87%] top-[48%]")}
      </div>
    </div>
  );
}
