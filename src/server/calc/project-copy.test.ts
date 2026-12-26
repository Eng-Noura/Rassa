import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { planProjectCopy, type ProjectSource } from "./project-copy";

const source = (): ProjectSource => ({
  partGroups: [{ id: "g2", parentId: "g1" }, { id: "g1", parentId: null }],
  workOrderGroups: [{ id: "w1" }],
  scopeItems: [{ id: "s1" }],
  sourceFiles: [{ id: "f1", storagePath: "blob/a.dxf" }],
  importBatches: [{ id: "b1", sourceFileId: "f1" }],
  takeoffDrawings: [{ id: "d1" }],
  takeoffParts: [
        {
          id: "p1", drawingId: "d1", groupId: "g2", scopeId: "s1", workOrderGroupId: "w1", importBatchId: "b1", materialGradeId: "grade", version: 7,
          plate: { partId: "p1", grainDirection: null }, cone: null, linear: null, accessory: null,
          geometry: { partId: "p1", sourceFileId: "f1", holes: null },
          segmentation: { id: "sg1", partId: "p1", method: "MANUAL", segments: [{ id: "se1", segmentationId: "sg1", segmentNo: 1 }] },
        },
        { id: "p2", drawingId: null },
  ],
  nestingWorkspaces: [
    {
      id: "n1", version: 4,
      items: [{ id: "i1", partId: "p1" }],
      results: [
        {
          id: "r1", status: "COMPLETED", basedOnWorkspaceVersion: 3,
          sheets: [{ id: "h1" }], bars: [], cuts: [],
          placements: [{ id: "pl1", sheetId: "h1", itemId: "i1" }],
        },
        { id: "r2", status: "RUNNING", sheets: [{ id: "h2" }], bars: [], placements: [], cuts: [] },
      ],
    },
  ],
});

let n = 0;
const plan = (src = source()) => planProjectCopy(src, "new-project", "u1", () => `new-${++n}`);

describe("planProjectCopy", () => {
  it("re-points every link at the copied rows", () => {
    const { tables: t, partGroupParents } = plan();
    const part = t.takeoffPart[0];
    const [g2, g1] = t.partGroup;
    expect(part).toMatchObject({
      drawingId: t.takeoffDrawing[0].id, groupId: g2.id, scopeId: t.scopeItem[0].id,
      workOrderGroupId: t.workOrderGroup[0].id, importBatchId: t.partImportBatch[0].id,
      materialGradeId: "grade", version: 1,
    });
    expect(t.takeoffPart[1]).toMatchObject({ projectId: "new-project" });
    expect(t.takeoffPart[1]).not.toHaveProperty("drawingId");
    expect(t.partSegmentation[0]).toMatchObject({ partId: part.id });
    expect(t.partSegment[0]).toMatchObject({ segmentationId: t.partSegmentation[0].id });
    expect(partGroupParents).toEqual([{ id: g2.id, parentId: g1.id }]);
    expect(t.plateProps[0].partId).toBe(part.id);
    expect(t.partGeometry[0]).toMatchObject({ partId: part.id, sourceFileId: t.sourceFile[0].id });
    expect(t.nestingItem[0].partId).toBe(part.id);
    expect(t.nestingPlacement[0]).toMatchObject({
      itemId: t.nestingItem[0].id, sheetId: t.nestingSheet[0].id,
      resultId: t.nestingResult[0].id, workspaceId: t.nestingWorkspace[0].id,
    });
  });

  it("shares the stored DXF, keeps staleness, skips unfinished runs and leaves the source untouched", () => {
    const src = source();
    const { tables: t } = plan(src);
    expect(t.sourceFile[0].storagePath).toBe("blob/a.dxf");
    expect(t.nestingWorkspace[0].version).toBe(4);
    expect(t.nestingResult).toHaveLength(1);
    expect(t.nestingResult[0].basedOnWorkspaceVersion).toBe(3);
    expect(t.nestingSheet).toHaveLength(1);
    expect(t.plateProps[0]).not.toHaveProperty("grainDirection");
    expect(src).toEqual(source());
  });

  it("refuses a link that leaves the project", () => {
    const src = source();
    src.nestingWorkspaces[0].items[0].partId = "another-projects-part";
    expect(() => plan(src)).toThrow(/not part of this project/);
  });

  it("accounts for every model that hangs off a project (guards future schema changes)", () => {
    const schema = readFileSync(join(__dirname, "..", "..", "..", "prisma", "schema.prisma"), "utf8");
    const models = [...schema.matchAll(/^model (\w+) \{([\s\S]*?)^\}/gm)].map(([, name, body]) => ({ name, body }));
    const delegate = (m: string) => m[0].toLowerCase() + m.slice(1);
    const copied = new Set(Object.keys(plan().tables));
    const excluded = new Set(["projectEstimate", "takeoffPartTrash", "takeoffUndo", "projectLock", "projectViewer", "nestingPresence", "activityLog"]);
    const owned = new Set(["Project"]);
    for (let size = 0; size !== owned.size; ) {
      size = owned.size;
      for (const m of models) {
        if (excluded.has(delegate(m.name))) continue;
        // a child holds the foreign key: `parent Parent @relation(fields: [...], ... onDelete: Cascade)`
        const parents = [...m.body.matchAll(/^\s+\w+\s+(\w+)\??\s+@relation\([^)]*fields:[^)]*onDelete: Cascade/gm)].map((x) => x[1]);
        if (parents.some((p) => owned.has(p))) owned.add(m.name);
      }
    }
    const missing = [...owned].filter((m) => m !== "Project" && !copied.has(delegate(m)) && !excluded.has(delegate(m)));
    expect(missing).toEqual([]);
    expect(owned.size).toBeGreaterThan(copied.size - 1);
  });
});
