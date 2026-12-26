// Dragging with the mouse, the way a parametric sketcher does it: the dragged points are pulled towards the cursor by
// temporary constraints, and every real constraint and dimension still holds. Pure apart from the solver object.
import type { Pt } from "@/features/nesting/segmentation/types";
import { ORIGIN, type Sketch } from "./model";
import { applySolved, toSolverPrimitives, type SolverPrimitive } from "./solver-input";
import type { Gcs } from "./solve";

export interface Pull {
  points?: ReadonlyMap<string, Pt>;
  radius?: { circle: string; value: number };
}

/** The sketch after the pull, or null when the solver finds no way to follow. */
export function dragSketch(solver: Gcs, s: Sketch, pull: Pull): Sketch | null {
  const primitives: SolverPrimitive[] = toSolverPrimitives(s);
  for (const [id, [x, y]] of pull.points ?? []) {
    if (id === ORIGIN) continue;
    primitives.push({ id: `~x${id}`, type: "coordinate_x", p_id: id, x, temporary: true });
    primitives.push({ id: `~y${id}`, type: "coordinate_y", p_id: id, y, temporary: true });
  }
  if (pull.radius) primitives.push({ id: "~r", type: "circle_radius", c_id: pull.radius.circle, radius: pull.radius.value, temporary: true });
  solver.clear_data();
  solver.push_primitives_and_params(primitives as never);
  const code = solver.solve();
  if (code !== 0 && code !== 1) return null;
  solver.apply_solution();
  return applySolved(s, solver.sketch_index.get_primitives() as SolverPrimitive[]);
}
