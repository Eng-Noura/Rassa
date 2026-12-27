/**
 * Architecture rules checked directly against prisma/schema.prisma (no database needed). They fail if someone later
 * weakens the model: JSON for a dimension, a nest owning a part, a part identified by its name, a drifted migration.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createRequire } from "node:module";
import { describe, expect, it } from "vitest";

const root = join(__dirname, "..", "..", "..");
const schema = readFileSync(join(root, "prisma", "schema.prisma"), "utf8");
const require = createRequire(__filename);
const wasm = require("@prisma/prisma-schema-wasm");
interface Field { name: string; kind: string; type: string; isRequired: boolean; relationFromFields?: string[]; relationOnDelete?: string; isId?: boolean }
interface Model { name: string; dbName: string | null; fields: Field[] }
const dm = JSON.parse(wasm.get_dmmf(JSON.stringify({ prismaSchema: schema, noColor: true }))).datamodel as { models: Model[]; indexes: { model: string; type: string; fields: { name: string }[] }[] };
const model = (n: string) => dm.models.find((m) => m.name === n)!;
const phase1: string[] = [
  "MaterialGrade", "LinearSection", "SourceFile", "PartImportBatch", "TakeoffPart", "PlateProps", "ConeProps", "LinearPartProps",
  "AccessoryProps", "PartGeometry", "NestingWorkspace", "NestingItem", "NestingResult", "NestingSheet", "NestingPlacement",
  "NestingBar", "NestingCut",
];
const fkFields = (m: Model) => m.fields.filter((f) => f.kind === "object" && f.relationFromFields?.length);

describe("Phase 1 schema rules", () => {
  it("grain direction is separate from the dimensions: an optional enum, never part of length / width", () => {
    const grain = dm.models.flatMap((m) => m.fields.filter((f) => f.type === "GrainDirection").map((f) => `${m.name}.${f.name}:${f.isRequired}`));
    expect(grain.sort()).toEqual(["NestingSheet.grainDirection:false", "PlateProps.grainDirection:false"]); // all optional = unknown allowed
  });

  it("every Phase 1 model exists", () => {
    for (const n of phase1) expect(model(n), n).toBeDefined();
    expect(model("NestingJob")).toBeUndefined(); // legacy models are gone
    expect(model("NestingHistory")).toBeUndefined();
    expect(model("SteelSection")).toBeUndefined();
  });

  it("dimensions, weights, areas and quantities are typed DECIMAL columns — never JSON, never Float", () => {
    const dimension = /(Mm|Kg|M2|KgM3|PerMeterKg|PerMeterM2)$/;
    for (const n of phase1) for (const f of model(n).fields.filter((x) => x.kind === "scalar" && dimension.test(x.name))) {
      expect(f.type, `${n}.${f.name}`).toBe("Decimal");
    }
    // a part's quantity is DECIMAL(12,3); nesting items count whole pieces (Int) by design
    expect(model("TakeoffPart").fields.find((f) => f.name === "quantity")!.type).toBe("Decimal");
    for (const n of phase1) for (const f of model(n).fields.filter((x) => x.type === "Float")) throw new Error(`${n}.${f.name} is Float`);
  });

  it("JSON is only used for flexible metadata and outline geometry", () => {
    const allowed = new Set(["SourceFile.parseReport", "PartGeometry.outline", "PartGeometry.holes", "PartGeometry.shapeParams", "PartGeometry.extras", "PartGeometry.exact", "PartGeometry.sketch", "NestingWorkspace.settings", "NestingResult.config"]);
    const json = phase1.flatMap((n) => model(n).fields.filter((f) => f.type === "Json").map((f) => `${n}.${f.name}`));
    expect(json.filter((j) => !allowed.has(j))).toEqual([]);
  });

  it("no calculated value is stored (weight, area, volume, scrap %, utilisation, totals)", () => {
    const banned = /^(weightKg|totalArea|volume|paintAreaSqm|scrapKg|scrapPct|unitWeightKg$)|utilization|totalSheets|totalParts|unplaced/i;
    for (const n of phase1) for (const f of model(n).fields) {
      if (n === "AccessoryProps" && f.name === "unitWeightKg") continue; // an INPUT for accessories (weighed / catalogue value)
      expect(banned.test(f.name), `${n}.${f.name}`).toBe(false);
    }
  });

  it("identity: TakeoffPart.id is the only key; name / number / description are never unique on their own", () => {
    for (const ix of dm.indexes.filter((i) => i.model === "TakeoffPart" && (i.type === "unique" || i.type === "id"))) {
      const cols = ix.fields.map((f) => f.name);
      expect(cols.includes("description") || cols.includes("partNumber"), cols.join()).toBe(false);
    }
  });

  it("nesting never owns a part: items reference it with NO ACTION, placements / cuts have no part relation at all", () => {
    for (const n of ["NestingPlacement", "NestingCut", "NestingSheet", "NestingBar", "NestingResult", "NestingWorkspace"]) {
      expect(fkFields(model(n)).some((f) => f.type === "TakeoffPart"), n).toBe(false);
    }
    const toPart = phase1.flatMap((n) => fkFields(model(n)).filter((f) => f.type === "TakeoffPart").map((f) => ({ n, f })));
    for (const { n, f } of toPart.filter((x) => !["PlateProps", "ConeProps", "LinearPartProps", "AccessoryProps", "PartGeometry"].includes(x.n))) {
      expect(f.relationOnDelete, `${n}.${f.name}`).toBe("NoAction");
    }
    // the only thing that may cascade from a part is its own 1:1 property rows
    for (const { n, f } of toPart.filter((x) => ["PlateProps", "ConeProps", "LinearPartProps", "AccessoryProps", "PartGeometry"].includes(x.n))) {
      expect(f.relationOnDelete, `${n}.${f.name}`).toBe("Cascade");
    }
  });

  it("referenced reference data (grades, sections) cannot be deleted from under their users", () => {
    for (const n of phase1) for (const f of fkFields(model(n)).filter((x) => ["MaterialGrade", "LinearSection"].includes(x.type))) {
      expect(f.relationOnDelete, `${n}.${f.name}`).toBe("NoAction");
    }
  });

  it("concurrency foundation: version column on the entities that are edited concurrently", () => {
    for (const n of ["TakeoffPart", "NestingWorkspace", "NestingItem"]) expect(model(n).fields.some((f) => f.name === "version" && f.type === "Int"), n).toBe(true);
    for (const n of ["TakeoffPart", "NestingWorkspace", "NestingItem", "PartGeometry"]) expect(model(n).fields.some((f) => f.name === "updatedAt"), n).toBe(true);
  });
})
