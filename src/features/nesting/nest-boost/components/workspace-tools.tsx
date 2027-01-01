"use client";

import * as React from "react";
import {
  AlignCenterHorizontal, AlignCenterVertical, AlignEndHorizontal, AlignEndVertical, AlignStartHorizontal, AlignStartVertical,
  ClipboardPaste, Copy, Grid3x3, PaintBucket, Redo2, RotateCcw, RotateCw, Undo2, Trash2,
} from "lucide-react";
import type { AlignEdge } from "../engine";

const ALIGN: [AlignEdge, string, React.ElementType][] = [
  ["left", "Align left", AlignStartVertical], ["centerX", "Align centres (vertical line)", AlignCenterVertical], ["right", "Align right", AlignEndVertical],
  ["top", "Align top", AlignStartHorizontal], ["centerY", "Align centres (horizontal line)", AlignCenterHorizontal], ["bottom", "Align bottom", AlignEndHorizontal],
];

type Arr = { cols: number; rows: number };

/** Left tool column of the manual nest workspace (same idea as the Sketch Tools of Manual Drawing). */
export function WorkspaceTools(p: {
  held: boolean; selected: number; running: boolean; angle: number;
  canUndo: boolean; canRedo: boolean; canPaste: boolean;
  arr: Arr;
  /** Note of the running array preview, or null when the array tool is closed. */
  array: string | null; onArrayChange: (cols: number, rows: number) => void; onArrayEnd: (keep: boolean) => void;
  width: number; height: number; onSize: (w: number, h: number) => void;
  onSpin: () => void; onAngle: (deg: number) => void; onRotate90: () => void;
  onAlign: (edge: AlignEdge) => void; onCopy: () => void; onPaste: () => void; onRemove: () => void;
  onUndo: () => void; onRedo: () => void; onArray: () => void; onFill: () => void;
}) {
  const one = p.held || p.selected === 1;
  const some = p.held || p.selected > 0;
  const picked = !p.held && p.selected > 0;
  const tools: [string, React.ElementType, boolean, () => void][] = [
    ["Rotate", RotateCw, one, p.onSpin],
    ["Rotate 90°", RotateCcw, some, p.onRotate90],
    ["Copy", Copy, picked, p.onCopy],
    ["Paste", ClipboardPaste, !p.held && p.canPaste, p.onPaste],
    ["Array", Grid3x3, picked && p.array === null, p.onArray],
    ["Fill sheet", PaintBucket, picked, p.onFill],
    ["Undo", Undo2, p.canUndo && !p.held, p.onUndo],
    ["Redo", Redo2, p.canRedo && !p.held, p.onRedo],
    ["Put back", Trash2, some, p.onRemove],
  ];
  const field = "h-8 w-full min-w-0 rounded-md border border-input bg-card px-1.5 text-xs text-foreground disabled:opacity-50";
  // applied on Enter or when the field is left, so half-typed numbers do nothing
  const num = (label: string, value: number, apply: (v: number) => void, disabled = false) => (
    <label className="text-xs text-muted-foreground">
      {label}
      <input
        key={value} type="number" defaultValue={value} disabled={disabled} className={field}
        onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }}
        onBlur={(e) => { const v = Number(e.target.value); if (e.target.value && Number.isFinite(v) && v !== value) apply(v); }}
      />
    </label>
  );
  return (
    <div className="w-40 shrink-0 space-y-3 overflow-y-auto">
      <div className="grid grid-cols-2 gap-1">
        {tools.map(([label, Icon, on, run]) => (
          <button
            key={label} type="button" disabled={!on || p.running || p.array !== null} onClick={run}
            className="flex h-16 flex-col items-center justify-center gap-1 rounded-lg border border-border bg-card text-xs hover:bg-primary/10 disabled:opacity-40"
          >
            <Icon className="h-4 w-4" /> {label}
          </button>
        ))}
      </div>
      <div>
        <p className="text-xs text-muted-foreground">Align (to the first selected)</p>
        <div className="grid grid-cols-3 gap-1">
          {ALIGN.map(([edge, label, Icon]) => (
            <button
              key={edge} type="button" title={label} aria-label={label} onClick={() => p.onAlign(edge)}
              disabled={p.held || p.selected < 2 || p.running || p.array !== null}
              className="flex h-9 items-center justify-center rounded-md border border-border bg-card hover:bg-primary/10 disabled:opacity-40"
            >
              <Icon className="h-4 w-4" />
            </button>
          ))}
        </div>
      </div>
      {num("Angle (°)", Math.round(p.angle * 10) / 10, p.onAngle, !one)}
      {p.array !== null && (
        <div data-array-tools className="space-y-1 rounded-lg border border-primary p-1.5">
          <div className="grid grid-cols-2 gap-1">
            {(["cols", "rows"] as const).map((key) => (
              <label key={key} className="text-xs text-muted-foreground">
                {key === "cols" ? "Columns" : "Rows"}
                {/* uncontrolled, so the field can be emptied while typing; every valid number previews at once */}
                <input
                  type="number" min={1} max={500} defaultValue={p.arr[key]} autoFocus={key === "cols"} className={field}
                  onChange={(e) => {
                    const v = Math.min(500, Math.floor(Number(e.target.value)));
                    if (v >= 1) p.onArrayChange(key === "cols" ? v : p.arr.cols, key === "rows" ? v : p.arr.rows);
                  }}
                />
              </label>
            ))}
          </div>
          <p className="text-xs text-muted-foreground">{p.array}</p>
          <div className="grid grid-cols-2 gap-1">
            <button type="button" className="h-8 rounded-md bg-primary text-xs text-primary-foreground" onClick={() => p.onArrayEnd(true)}>Apply</button>
            <button type="button" className="h-8 rounded-md border border-border text-xs" onClick={() => p.onArrayEnd(false)}>Cancel</button>
          </div>
        </div>
      )}
      <div className="grid grid-cols-2 gap-1">
        {num("Length", p.width, (v) => p.onSize(v, p.height), p.held || p.running)}
        {num("Width", p.height, (v) => p.onSize(p.width, v), p.held || p.running)}
      </div>
    </div>
  );
}
