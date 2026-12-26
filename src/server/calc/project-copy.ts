/**
 * Plans an independent copy of a project's rows: every row gets a new id and every link between copied rows is
 * re-pointed. Pure (no database). Scalar columns are copied as they are, so a new column is never forgotten.
 * Global references (material grade, linear section, user) are shared, not copied.
 * Source files get new rows that point at the SAME stored blob (see source-file.service.ts).
 */
type Row = Record<string, unknown> & { id?: string };
type PartRow = Row & { id: string; plate?: Row | null; cone?: Row | null; linear?: Row | null; accessory?: Row | null; geometry?: Row | null; segmentation?: (Row & { segments: Row[] }) | null };
type ResultRow = Row & { id: string; status: string; sheets: Row[]; bars: Row[]; placements: Row[]; cuts: Row[] };

export interface ProjectSource {
  partGroups: Row[];
  workOrderGroups: Row[];
  scopeItems: Row[];
  sourceFiles: Row[];
  importBatches: Row[];
  takeoffDrawings: Row[];
  takeoffParts: PartRow[];
  nestingWorkspaces: (Row & { items: Row[]; results: ResultRow[] })[];
}

/** A run that never finished would stay "running" forever in the copy. */
const FINISHED = new Set(["COMPLETED", "PARTIAL", "FAILED"]);

export function planProjectCopy(src: ProjectSource, projectId: string, userId: string, newId: () => string) {
  const ids = new Map<string, string>();
  const fresh = (oldId: unknown) => {
    const id = newId();
    ids.set(oldId as string, id);
    return id;
  };
  /** The copy of a referenced row. A link that leaves the project is an error, never silently dropped or kept. */
  const ref = (oldId: unknown): string | null => {
    if (oldId === null || oldId === undefined) return null;
    const id = ids.get(oldId as string);
    if (!id) throw new Error(`Cannot duplicate: a row links to ${String(oldId)}, which is not part of this project`);
    return id;
  };
  // Null columns are left out (= NULL in the database); Prisma refuses a plain null for Json columns.
  const row = (source: object, changes: Row): Row =>
    Object.fromEntries(Object.entries({ ...source, ...changes }).filter(([, v]) => v !== null && v !== undefined));

  const partGroup = src.partGroups.map((g) => row(g, { id: fresh(g.id), projectId, parentId: null }));
  // Parents are linked after all groups exist.
  const partGroupParents = src.partGroups.filter((g) => g.parentId).map((g) => ({ id: ref(g.id)!, parentId: ref(g.parentId)! }));
  const workOrderGroup = src.workOrderGroups.map((w) => row(w, { id: fresh(w.id), projectId }));
  const scopeItem = src.scopeItems.map((s) => row(s, { id: fresh(s.id), projectId }));
  const sourceFile = src.sourceFiles.map((f) => row(f, { id: fresh(f.id), projectId }));
  const partImportBatch = src.importBatches.map((b) => row(b, { id: fresh(b.id), projectId, sourceFileId: ref(b.sourceFileId) }));

  const takeoffDrawing: Row[] = [];
  const takeoffPart: Row[] = [];
  const plateProps: Row[] = [];
  const coneProps: Row[] = [];
  const linearPartProps: Row[] = [];
  const accessoryProps: Row[] = [];
  const partGeometry: Row[] = [];
  const partSegmentation: Row[] = [];
  const partSegment: Row[] = [];
  for (const drawing of src.takeoffDrawings) takeoffDrawing.push(row(drawing, { id: fresh(drawing.id), projectId }));
  for (const { plate, cone, linear, accessory, geometry, segmentation, ...part } of src.takeoffParts) {
    const partId = fresh(part.id);
    takeoffPart.push(
      row(part, {
        id: partId,
        projectId,
        drawingId: ref(part.drawingId),
        groupId: ref(part.groupId),
        scopeId: ref(part.scopeId),
        workOrderGroupId: ref(part.workOrderGroupId),
        importBatchId: ref(part.importBatchId),
        version: 1,
        createdById: userId,
        updatedById: userId,
      }),
    );
    if (plate) plateProps.push(row(plate, { partId }));
    if (cone) coneProps.push(row(cone, { partId }));
    if (linear) linearPartProps.push(row(linear, { partId }));
    if (accessory) accessoryProps.push(row(accessory, { partId }));
    if (geometry) partGeometry.push(row(geometry, { partId, sourceFileId: ref(geometry.sourceFileId) }));
    if (segmentation) {
      const { segments, ...split } = segmentation;
      const segmentationId = fresh(split.id);
      partSegmentation.push(row(split, { id: segmentationId, partId, createdById: userId }));
      for (const s of segments) partSegment.push(row(s, { id: newId(), segmentationId }));
    }
  }

  const nestingWorkspace: Row[] = [];
  const nestingItem: Row[] = [];
  const nestingResult: Row[] = [];
  const nestingSheet: Row[] = [];
  const nestingBar: Row[] = [];
  const nestingPlacement: Row[] = [];
  const nestingCut: Row[] = [];
  for (const { items, results, ...workspace } of src.nestingWorkspaces) {
    const workspaceId = fresh(workspace.id);
    // `version` is kept: results compare against it to know whether they are stale.
    nestingWorkspace.push(row(workspace, { id: workspaceId, projectId }));
    for (const i of items) nestingItem.push(row(i, { id: fresh(i.id), workspaceId, partId: ref(i.partId) }));
    for (const { sheets, bars, placements, cuts, ...result } of results) {
      if (!FINISHED.has(result.status)) continue;
      const resultId = fresh(result.id);
      nestingResult.push(row(result, { id: resultId, workspaceId }));
      for (const s of sheets) nestingSheet.push(row(s, { id: fresh(s.id), resultId }));
      for (const b of bars) nestingBar.push(row(b, { id: fresh(b.id), resultId }));
      for (const p of placements) {
        nestingPlacement.push(row(p, { id: newId(), workspaceId, resultId, sheetId: ref(p.sheetId), itemId: ref(p.itemId) }));
      }
      for (const c of cuts) {
        nestingCut.push(row(c, { id: newId(), workspaceId, resultId, barId: ref(c.barId), itemId: ref(c.itemId) }));
      }
    }
  }

  return {
    // in insert order (parents before children)
    tables: {
      partGroup, workOrderGroup, scopeItem, sourceFile, partImportBatch, takeoffDrawing, takeoffPart,
      plateProps, coneProps, linearPartProps, accessoryProps, partGeometry, partSegmentation, partSegment,
      nestingWorkspace, nestingItem, nestingResult, nestingSheet, nestingBar, nestingPlacement, nestingCut,
    },
    partGroupParents,
  };
}
