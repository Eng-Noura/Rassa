// Sketch -> the primitive list of the PlaneGCS solver, and the solved values back into the sketch. Plain data only, so
// this file does not load the solver. Constraint ids are the sketch's ids, so solver diagnostics name them directly.
import { ORIGIN, coincidentRoots, type Sketch } from "./model";

export type SolverPrimitive = { id: string; type: string; [key: string]: unknown };

const RULES = "~rules";

export function toSolverPrimitives(s: Sketch): SolverPrimitive[] {
  const root = coincidentRoots(s);
  const points = new Map<string, { x: number; y: number }>([[ORIGIN, { x: 0, y: 0 }], ...s.points.map((p): [string, { x: number; y: number }] => [p.id, p])]);
  const entities = new Map(s.entities.map((e) => [e.id, e]));
  const out: SolverPrimitive[] = [...points].map(([id, p]) => ({ id, type: "point", x: p.x, y: p.y, fixed: id === ORIGIN || s.constraints.some((c) => c.type === "fix" && c.p === id) }));

  for (const e of s.entities) {
    if (e.type === "line") out.push({ id: e.id, type: "line", p1_id: e.a, p2_id: e.b });
    else if (e.type === "circle") out.push({ id: e.id, type: "circle", c_id: e.c, radius: e.r });
    else {
      // the solver's arcs always run counter-clockwise
      const [from, to] = e.ccw ? [e.a, e.b] : [e.b, e.a];
      const c = points.get(e.c)!, a = points.get(from)!, b = points.get(to)!;
      out.push({ id: e.id, type: "arc", c_id: e.c, start_id: from, end_id: to, radius: Math.hypot(a.x - c.x, a.y - c.y), start_angle: Math.atan2(a.y - c.y, a.x - c.x), end_angle: Math.atan2(b.y - c.y, b.x - c.x) });
      out.push({ id: e.id + RULES, type: "arc_rules", a_id: e.id });
    }
  }

  const diff = (id: string, a: string, b: string, prop: "x" | "y", difference: number): SolverPrimitive => ({ id, type: "difference", param1: { o_id: a, prop }, param2: { o_id: b, prop }, difference });

  for (const c of s.constraints) {
    switch (c.type) {
      case "horizontal": out.push({ id: c.id, type: "horizontal_pp", p1_id: c.a, p2_id: c.b }); break;
      case "vertical": out.push({ id: c.id, type: "vertical_pp", p1_id: c.a, p2_id: c.b }); break;
      case "coincident": out.push({ id: c.id, type: "p2p_coincident", p1_id: c.a, p2_id: c.b }); break;
      case "parallel": out.push({ id: c.id, type: "parallel", l1_id: c.first, l2_id: c.second }); break;
      case "perpendicular": out.push({ id: c.id, type: "perpendicular_ll", l1_id: c.first, l2_id: c.second }); break;
      case "equal": {
        const first = entities.get(c.first)!, second = entities.get(c.second)!;
        if (first.type === "line") out.push({ id: c.id, type: "equal_length", l1_id: c.first, l2_id: c.second });
        else if (first.type === "circle" && second.type === "circle") out.push({ id: c.id, type: "equal_radius_cc", c1_id: c.first, c2_id: c.second });
        else if (first.type === "arc" && second.type === "arc") out.push({ id: c.id, type: "equal_radius_aa", a1_id: c.first, a2_id: c.second });
        else {
          const [circle, arc] = first.type === "circle" ? [c.first, c.second] : [c.second, c.first];
          out.push({ id: c.id, type: "equal_radius_ca", c1_id: circle, a2_id: arc });
        }
        break;
      }
      case "concentric": {
        const a = entities.get(c.first)!, b = entities.get(c.second)!;
        if (a.type !== "line" && b.type !== "line" && root(a.c) !== root(b.c)) out.push({ id: c.id, type: "p2p_coincident", p1_id: a.c, p2_id: b.c });
        break;
      }
      case "collinear": {
        const a = entities.get(c.first)!, b = entities.get(c.second)!;
        if (a.type !== "line" || b.type !== "line") break;
        // an end the two lines share is already on both
        const free = [b.a, b.b].filter((p) => ![a.a, a.b].some((q) => root(p) === root(q)));
        free.forEach((p, i) => out.push({ id: i ? `${c.id}~2` : c.id, type: "point_on_line_pl", p_id: p, l_id: c.first }));
        break;
      }
      case "midpoint":
        out.push({ id: c.id, type: "point_on_line_pl", p_id: c.p, l_id: c.on }, { id: `${c.id}~2`, type: "point_on_perp_bisector_pl", p_id: c.p, l_id: c.on });
        break;
      case "pointon": {
        const kind = entities.get(c.on)!.type;
        out.push(kind === "line" ? { id: c.id, type: "point_on_line_pl", p_id: c.p, l_id: c.on } : kind === "circle" ? { id: c.id, type: "point_on_circle", p_id: c.p, c_id: c.on } : { id: c.id, type: "point_on_arc", p_id: c.p, a_id: c.on });
        break;
      }
      case "symmetric": out.push({ id: c.id, type: "p2p_symmetric_ppl", p1_id: c.a, p2_id: c.b, l_id: c.line }); break;
      case "touch": {
        const a = entities.get(c.first)!, b = entities.get(c.second)!;
        if (b.type === "line") break;
        if (a.type === "line") out.push(b.type === "circle" ? { id: c.id, type: "tangent_lc", l_id: a.id, c_id: b.id } : { id: c.id, type: "tangent_la", l_id: a.id, a_id: b.id });
        else if (a.type === "circle") out.push(b.type === "circle" ? { id: c.id, type: "tangent_cc", c1_id: a.id, c2_id: b.id } : { id: c.id, type: "tangent_ca", c_id: a.id, a_id: b.id });
        else if (b.type === "circle") out.push({ id: c.id, type: "tangent_ca", c_id: b.id, a_id: a.id });
        else {
          const joint = [a.a, a.b].find((p) => [b.a, b.b].some((q) => root(p) === root(q)));
          if (!joint) out.push({ id: c.id, type: "tangent_aa", a1_id: a.id, a2_id: b.id });
          else {
            const at = points.get(joint)!, m = points.get(a.c)!, n = points.get(b.c)!;
            const same = (at.x - m.x) * (at.x - n.x) + (at.y - m.y) * (at.y - n.y) > 0;
            out.push({ id: c.id, type: "angle_via_point", crv1_id: a.id, crv2_id: b.id, p_id: joint, angle: same ? 0 : Math.PI });
          }
        }
        break;
      }
      case "tangent": {
        const line = entities.get(c.line)!, arc = entities.get(c.arc)!;
        if (line.type !== "line" || arc.type !== "arc") throw new Error(`${c.id}: tangent needs a line and an arc`);
        const joint = [arc.a, arc.b].find((p) => [line.a, line.b].some((q) => root(p) === root(q)));
        if (!joint) throw new Error(`${c.id}: the line and the arc must share an end point`);
        const at = points.get(joint)!, centre = points.get(arc.c)!, a = points.get(line.a)!, b = points.get(line.b)!;
        const ccwDir = { x: -(at.y - centre.y), y: at.x - centre.x };
        const same = (b.x - a.x) * ccwDir.x + (b.y - a.y) * ccwDir.y > 0;
        out.push({ id: c.id, type: "angle_via_point", crv1_id: c.line, crv2_id: c.arc, p_id: joint, angle: same ? 0 : Math.PI });
        break;
      }
    }
  }

  for (const d of s.dimensions) {
    switch (d.type) {
      case "horizontal": out.push(diff(d.id, d.a, d.b, "x", d.value)); break;
      case "vertical": out.push(diff(d.id, d.a, d.b, "y", d.value)); break;
      case "distance": out.push({ id: d.id, type: "p2p_distance", p1_id: d.a, p2_id: d.b, distance: d.value }); break;
      case "pointline": out.push({ id: d.id, type: "p2l_distance", p_id: d.p, l_id: d.line, distance: d.value }); break;
      case "angle": out.push({ id: d.id, type: "l2l_angle_ll", l1_id: d.first, l2_id: d.second, angle: (d.value * Math.PI) / 180 }); break;
      case "radius":
      case "diameter": {
        const radius = d.type === "radius" ? d.value : d.value / 2;
        if (entities.get(d.entity)!.type === "circle") out.push({ id: d.id, type: "circle_radius", c_id: d.entity, radius });
        else out.push({ id: d.id, type: "arc_radius", a_id: d.entity, radius });
      }
    }
  }
  return out;
}

/** The sketch with the solver's points and radii; everything else is untouched. */
export function applySolved(s: Sketch, solved: readonly SolverPrimitive[]): Sketch {
  const byId = new Map(solved.map((p) => [p.id, p]));
  return {
    ...s,
    points: s.points.map((p) => ({ ...p, x: byId.get(p.id)!.x as number, y: byId.get(p.id)!.y as number })),
    entities: s.entities.map((e) => (e.type === "circle" ? { ...e, r: byId.get(e.id)!.radius as number } : e)),
  };
}
