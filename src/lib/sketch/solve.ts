// Runs the solver on a sketch. It takes the solver as an argument (the PlaneGCS wrapper fits `Gcs`), so this file and
// its tests do not load the library. A big change of a dimension is walked in steps from the drawn value, because one
// jump can fail to converge. Pure apart from the solver object.
import { ORIGIN, type Sketch, type SketchDimension } from "./model";
import { sketchProfile, type ProfileResult } from "./profile";
import { applySolved, toSolverPrimitives, type SolverPrimitive } from "./solver-input";
import { sketchStatus, type SketchStatus, type SolverReport } from "./status";

export interface Gcs {
  clear_data(): void;
  push_primitives_and_params(primitives: never): void;
  /** 0 = success, 1 = converged */
  solve(): number;
  apply_solution(): void;
  gcs: { dof(): number };
  sketch_index: { get_primitives(): unknown };
  get_gcs_conflicting_constraints(): string[];
  get_gcs_redundant_constraints(): string[];
}

export interface Solved {
  sketch: Sketch;
  report: SolverReport;
  profile: ProfileResult;
  status: SketchStatus;
}

const STEPS = [1, 4, 16, 64];

/** What the drawing measures now, in the dimension's own terms. */
export function measure(s: Sketch, d: SketchDimension): number {
  const points = new Map<string, { x: number; y: number }>([[ORIGIN, { x: 0, y: 0 }], ...s.points.map((p): [string, { x: number; y: number }] => [p.id, p])]);
  const entity = (id: string) => s.entities.find((e) => e.id === id)!;
  const direction = (id: string) => {
    const e = entity(id) as Extract<Sketch["entities"][number], { type: "line" }>;
    return { x: points.get(e.b)!.x - points.get(e.a)!.x, y: points.get(e.b)!.y - points.get(e.a)!.y };
  };
  switch (d.type) {
    case "horizontal": return points.get(d.b)!.x - points.get(d.a)!.x;
    case "vertical": return points.get(d.b)!.y - points.get(d.a)!.y;
    case "distance": return Math.hypot(points.get(d.b)!.x - points.get(d.a)!.x, points.get(d.b)!.y - points.get(d.a)!.y);
    case "pointline": {
      const l = entity(d.line) as Extract<Sketch["entities"][number], { type: "line" }>;
      const a = points.get(l.a)!, u = direction(d.line), p = points.get(d.p)!;
      return Math.abs(u.x * (p.y - a.y) - u.y * (p.x - a.x)) / Math.hypot(u.x, u.y);
    }
    case "angle": {
      const u = direction(d.first), v = direction(d.second);
      return (Math.atan2(u.x * v.y - u.y * v.x, u.x * v.x + u.y * v.y) * 180) / Math.PI;
    }
    default: {
      const e = entity(d.entity);
      const r = e.type === "circle" ? e.r : e.type === "arc" ? Math.hypot(points.get(e.a)!.x - points.get(e.c)!.x, points.get(e.a)!.y - points.get(e.c)!.y) : NaN;
      return d.type === "radius" ? r : 2 * r;
    }
  }
}

export function solveSketch(solver: Gcs, input: Sketch): Solved {
  let last: Solved | undefined;
  const from = input.dimensions.map((d) => measure(input, d));
  for (const steps of STEPS) {
    let sketch = input;
    let report: SolverReport = { solved: true, degreesOfFreedom: 0, conflicting: [], redundant: [] };
    for (let k = 1; k <= steps && report.solved; k++) {
      const step = { ...sketch, dimensions: input.dimensions.map((d, i) => (k === steps ? d : { ...d, value: from[i] + ((d.value - from[i]) * k) / steps })) };
      solver.clear_data();
      solver.push_primitives_and_params(toSolverPrimitives(step) as never);
      const code = solver.solve();
      report = { solved: code === 0 || code === 1, degreesOfFreedom: solver.gcs.dof(), conflicting: solver.get_gcs_conflicting_constraints(), redundant: solver.get_gcs_redundant_constraints() };
      if (report.solved) {
        solver.apply_solution();
        sketch = applySolved(step, solver.sketch_index.get_primitives() as SolverPrimitive[]);
      }
    }
    // a failed run leaves the drawing as the user had it
    sketch = report.solved ? { ...sketch, dimensions: input.dimensions } : input;
    const profile = sketchProfile(sketch);
    last = { sketch, report, profile, status: sketchStatus(report, profile.ok) };
    // only a run that did not converge is worth walking in smaller steps
    if (report.solved || report.conflicting.length || !input.dimensions.length) break;
  }
  return last!;
}
