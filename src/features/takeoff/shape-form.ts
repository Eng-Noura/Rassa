// The Add Part fields that a stored outline came from, so that an edit opens the shape it was made as. Pure.
import type { NestShape } from "./nest-shape";

/** null: the window cannot show this outline without changing it (a right trapezoid from Excel), so it is left as it is. */
export function formFromShape(s: NestShape) {
  const t = (n: number) => String(n);
  const hole = s.hole ? { hasHole: true, hole: t(s.hole) } : {};
  switch (s.kind) {
    case "circle": return { shape: "Circle" as const, d1: t(s.d), ...hole };
    case "triangle": return { shape: "Triangle" as const, a: t(s.a), b: t(s.b), angle: t(s.angle), ...hole };
    case "trapezoid": return s.right ? null : { shape: "Trapezoid" as const, a: t(s.a), b: t(s.b), height: t(s.h), ...hole };
    case "arc": return { shape: "Arc" as const, radius: t(s.r), width: t(s.w), angle: t(s.angle), ...hole };
    case "miter": return { shape: "Mitred cylinder" as const, d1: t(s.d), basis: s.basis, height: t(s.len), cutA: t(s.a1), cutB: t(s.a2), turn: t(s.turn), seam: t(s.seam) };
    case "cylinder": return { shape: "Cylinder" as const, d1: t(s.given?.v ?? s.d), basis: s.given?.basis ?? "mean", height: t(s.h) };
    case "cylpart": return {
      shape: "Cylinder part" as const, radius: t(s.given?.v ?? s.r), basis: s.given?.basis ?? "mean", height: t(s.h), cpCut: s.h2 !== undefined, height2: s.h2 === undefined ? "" : t(s.h2),
      cpBy: s.typed?.by ?? ("Arc" as const), cpValue: t(s.typed?.v ?? s.v),
    };
  }
}
