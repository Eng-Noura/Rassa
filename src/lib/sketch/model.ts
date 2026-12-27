// The editable sketch of Manual Drawing (stored in PartGeometry.sketch), mm and degrees. It holds what the user drew
// and the rules on it; the exact outline is derived from it (profile.ts) and the solver reads it (solver-input.ts). Pure.
import { z } from "zod";

export const SKETCH_VERSION = 1;
/** The fixed point at (0, 0). It is never stored in `points`; anything may refer to it. */
export const ORIGIN = "origin";

const id = z.string().min(1).max(40).regex(/^[A-Za-z0-9_-]+$/);
const num = z.number().finite().min(-1_000_000).max(1_000_000);
const positive = num.positive();
/** where the dimension's text sits, from its own anchor (mm); it has no effect on the geometry */
const at = z.tuple([num, num]).optional();

const point = z.object({ id, x: num, y: num });
/** drawn dashed: it guides constraints, dimensions and snapping but is no part of the outline */
const construction = z.boolean().optional();
const entity = z.discriminatedUnion("type", [
  z.object({ id, type: z.literal("line"), a: id, b: id, construction }),
  z.object({ id, type: z.literal("circle"), c: id, r: positive, construction }),
  /** from point a to point b around c; counter-clockwise when `ccw` */
  z.object({ id, type: z.literal("arc"), c: id, a: id, b: id, ccw: z.boolean(), construction }),
]);
const constraint = z.discriminatedUnion("type", [
  z.object({ id, type: z.literal("horizontal"), a: id, b: id }),
  z.object({ id, type: z.literal("vertical"), a: id, b: id }),
  z.object({ id, type: z.literal("coincident"), a: id, b: id }),
  z.object({ id, type: z.literal("parallel"), first: id, second: id }),
  z.object({ id, type: z.literal("perpendicular"), first: id, second: id }),
  /** equal length (two lines) or equal radius (circles / arcs) */
  z.object({ id, type: z.literal("equal"), first: id, second: id }),
  /** a line and an arc that share an end point run into each other smoothly (what Fillet adds) */
  z.object({ id, type: z.literal("tangent"), line: id, arc: id }),
  /** tangent without a shared joint on a line: line and circle/arc, or two circles/arcs */
  z.object({ id, type: z.literal("touch"), first: id, second: id }),
  z.object({ id, type: z.literal("concentric"), first: id, second: id }),
  z.object({ id, type: z.literal("collinear"), first: id, second: id }),
  z.object({ id, type: z.literal("midpoint"), p: id, on: id }),
  /** a point on a line, circle or arc */
  z.object({ id, type: z.literal("pointon"), p: id, on: id }),
  /** two points mirrored about a line */
  z.object({ id, type: z.literal("symmetric"), a: id, b: id, line: id }),
  z.object({ id, type: z.literal("fix"), p: id }),
]);
const dimension = z.discriminatedUnion("type", [
  /** signed: b.x − a.x (horizontal) or b.y − a.y (vertical), so editing a value never mirrors the shape */
  z.object({ id, type: z.literal("horizontal"), a: id, b: id, value: num, at }),
  z.object({ id, type: z.literal("vertical"), a: id, b: id, value: num, at }),
  /** straight distance between two points */
  z.object({ id, type: z.literal("distance"), a: id, b: id, value: positive, at }),
  /** perpendicular distance from a point to a line (also the gap between two parallel lines) */
  z.object({ id, type: z.literal("pointline"), p: id, line: id, value: positive, at }),
  z.object({ id, type: z.literal("radius"), entity: id, value: positive, at }),
  z.object({ id, type: z.literal("diameter"), entity: id, value: positive, at }),
  /** signed angle in degrees from line `first` to line `second`, counter-clockwise */
  z.object({ id, type: z.literal("angle"), first: id, second: id, value: z.number().finite().min(-360).max(360),
    /** the number shown is the angle beside the one at the far ends of the lines (180° − it) */
    supplement: z.boolean().optional(), at }),
]);

export type SketchPoint = z.infer<typeof point>;
export type SketchEntity = z.infer<typeof entity>;
export type SketchConstraint = z.infer<typeof constraint>;
export type SketchDimension = z.infer<typeof dimension>;

export const SketchSchema = z
  .object({
    v: z.literal(SKETCH_VERSION),
    points: z.array(point).max(5000),
    entities: z.array(entity).max(2000),
    constraints: z.array(constraint).max(5000),
    dimensions: z.array(dimension).max(5000),
  })
  .superRefine((s, ctx) => {
    const bad = (message: string) => ctx.addIssue({ code: "custom", message });
    const seen = new Set<string>([ORIGIN]);
    for (const item of [...s.points, ...s.entities, ...s.constraints, ...s.dimensions]) {
      if (seen.has(item.id)) bad(`id "${item.id}" is used twice`);
      seen.add(item.id);
    }
    const points = new Set<string>([ORIGIN, ...s.points.map((p) => p.id)]);
    const entities = new Map(s.entities.map((e) => [e.id, e.type]));
    const needPoints = (owner: string, ...ids: string[]) => ids.forEach((p) => points.has(p) || bad(`${owner}: no point "${p}"`));
    const needKind = (owner: string, ref: string, ...kinds: SketchEntity["type"][]) => {
      const kind = entities.get(ref);
      if (!kind || !kinds.includes(kind)) bad(`${owner}: "${ref}" must be a ${kinds.join(" or ")}`);
    };
    for (const e of s.entities) needPoints(e.id, ...(e.type === "line" ? [e.a, e.b] : e.type === "circle" ? [e.c] : [e.c, e.a, e.b]));
    for (const c of [...s.constraints, ...s.dimensions]) {
      switch (c.type) {
        case "parallel":
        case "perpendicular":
        case "angle":
          needKind(c.id, c.first, "line");
          needKind(c.id, c.second, "line");
          break;
        case "equal":
          needKind(c.id, c.first, "line", "circle", "arc");
          if (entities.get(c.first) === "line") needKind(c.id, c.second, "line");
          else needKind(c.id, c.second, "circle", "arc");
          break;
        case "pointline":
          needPoints(c.id, c.p);
          needKind(c.id, c.line, "line");
          break;
        case "touch":
          needKind(c.id, c.first, "line", "circle", "arc");
          needKind(c.id, c.second, "circle", "arc");
          break;
        case "concentric":
          needKind(c.id, c.first, "circle", "arc");
          needKind(c.id, c.second, "circle", "arc");
          break;
        case "collinear":
          needKind(c.id, c.first, "line");
          needKind(c.id, c.second, "line");
          break;
        case "midpoint":
          needPoints(c.id, c.p);
          needKind(c.id, c.on, "line");
          break;
        case "pointon":
          needPoints(c.id, c.p);
          needKind(c.id, c.on, "line", "circle", "arc");
          break;
        case "symmetric":
          needPoints(c.id, c.a, c.b);
          needKind(c.id, c.line, "line");
          break;
        case "fix":
          needPoints(c.id, c.p);
          break;
        case "tangent":
          needKind(c.id, c.line, "line");
          needKind(c.id, c.arc, "arc");
          break;
        case "radius":
        case "diameter":
          needKind(c.id, c.entity, "circle", "arc");
          break;
        default:
          needPoints(c.id, c.a, c.b);
          if (c.a === c.b) bad(`${c.id}: needs two different points`);
      }
    }
  });
export type Sketch = z.infer<typeof SketchSchema>;

export const emptySketch = (): Sketch => ({ v: SKETCH_VERSION, points: [], entities: [], constraints: [], dimensions: [] });

/** Points joined by "coincident" constraints: returns the one point that stands for each group. */
export function coincidentRoots(s: Sketch): (pointId: string) => string {
  const parent = new Map<string, string>();
  const find = (p: string): string => {
    const up = parent.get(p);
    if (up === undefined) return p;
    const root = find(up);
    parent.set(p, root);
    return root;
  };
  for (const c of s.constraints) {
    if (c.type !== "coincident") continue;
    const a = find(c.a), b = find(c.b);
    if (a !== b) parent.set(a === ORIGIN ? b : a, a === ORIGIN ? a : b);
  }
  return find;
}
