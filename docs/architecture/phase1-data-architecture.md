# SteelFlow — Phase 1: core data architecture

**Principle: the Part List is the single source of truth.** One physical part is one `takeoff_parts` row for its whole life. Nesting, stock, production and reports *reference* it by id; they never copy it, own it, create it or delete it. DXF is an optional source of geometry, never a requirement.

Status: schema, migration, validation modules, tests and this document are done. The application code that still uses the old tables has **not** been migrated (Phase 2, see §17 and `phase1-breakage-inventory.md`).

---

## 1. Why this rebuild (what the old model did)

The investigation of the old code found that the same part existed as up to three independent copies (Part List row, 2D nest row, 1D piece) tied together by three different mechanisms, and that the nest could delete and create Part List rows when it saved. The consequences that drove this design:

| Old behaviour (confirmed in the investigation) | Rule in the new model |
|---|---|
| "Replace / Reset / Clear" in a nest deleted the Part List parts behind its rows (`removedIds`) | Nesting tables have **no way** to delete a part: items reference it with `ON DELETE NO ACTION`, and nothing in the nesting tables cascades to `takeoff_parts` |
| A nest row was judged "from the Part List" by its display name; renaming created a duplicate part | Identity is the foreign key `nesting_items.partId`. Names and numbers are never used to find a part; no unique constraint exists on them |
| Whole-object `PATCH` from a stale form overwrote quantity / thickness | `version` column on every concurrently edited entity (optimistic concurrency) and a field-level update schema |
| Length / Width swapped depending on the source (DXF box Y vs typed length) | One convention, enforced by `CHECK`: **Length is the longest side** |
| `FB 6x60` read as width 6, thickness 60 | Flat bar is **Width x Thickness**, `CHECK (width >= thickness)`, parser rejects the other order |
| Dimensions in JSON in metres, thickness in mm, `qty` Int, stored weights and areas that went stale | Typed DECIMAL columns, all in mm / kg / m², **nothing calculated is stored** |
| Same file imported twice created every part twice | `source_files` unique per (project, kind, sha256), one batch per file, unique (batch, sourceKey) |

---

## 2. Inventory of the repository before the change

- 59 Prisma models, 16 enums. Part List: `TakeoffDrawing`, `TakeoffPart` (≈40 columns: JSON `geometry`, `qty Int`, stored `weightKg / totalArea / volume / paintAreaSqm / scrapKg / scrapPct`, DXF columns, nest link `nestKind / nestPartId / nestSyncedQty`), `PartGroup`, `ScopeItem`, `WorkOrderGroup`, plus `TakeoffPartTrash` and `TakeoffUndo` (JSON snapshots).
- **Two nesting data models side by side.** (a) the active tools keep everything as a JSON snapshot in `NestingWorkspace.dataJson` (rows, results, saved nests) and per-user `NestingHistory`; (b) a relational legacy path `NestingJob / NestingJobItem / NestingSource / NestingRun / NestingSheet / NestingPlacement`, reached only through `/api/nesting/jobs`, which no current UI calls.
- Stock: `StockItem` (sheet-only: thickness / width / height, `StockKind`) and `StockMovement`. No 1D stock, no scrap table.
- `SteelSection`: company-added hot-rolled sections (name + weight per metre).
- Part types in use: `PLATE`, `CONE`, `PIPE`, `HOT_ROLLED`, `ACCESSORY`. "Bar-cut plate" is a PLATE with `geometry.nestAs = "1D"`; typed outlines (triangle, trapezoid, circle, arc) hide in `geometry.nestShape`; round / square bars are HOT_ROLLED rows with a weight per metre.
- 58 source files depend on the replaced tables or columns (`phase1-breakage-inventory.md`).
- The existing migration history does **not** replay from an empty database (`20260821104450_init` renames an index that a later migration creates). It was not touched; see §14.

**Kept unchanged** (they fit): `TakeoffDrawing`, `PartGroup`, `ScopeItem`, `WorkOrderGroup`, `TakeoffPartTrash`, `TakeoffUndo`, `NestingPresence`, all non-takeoff ERP models. **Reused concepts:** the drawing → part ownership, assemblies (`groupId`, `qtyPerAssembly`), scopes, work-order groups, `side` / `paintSides`, `buyWeightKg` (input), `STEEL_DENSITY` 7.85 kg/m²/mm, placement `origin` + `isLocked`, stock `REMNANT` kind and the movements ledger, per-result sheet / placement uniqueness `(result, item, instance)`.

---

## 3. Entity-relationship diagram

```mermaid
erDiagram
  Project ||--o{ TakeoffDrawing : has
  TakeoffDrawing ||--o{ TakeoffPart : owns
  MaterialGrade |o--o{ TakeoffPart : "grade (optional)"
  PartImportBatch |o--o{ TakeoffPart : "imported by (optional)"
  Project ||--o{ SourceFile : stores
  SourceFile |o--o{ PartImportBatch : "origin of"
  SourceFile |o--o{ PartGeometry : "DXF origin (optional)"

  TakeoffPart ||--o| PlateProps : "PLATE"
  TakeoffPart ||--o| ConeProps : "CONE"
  TakeoffPart ||--o| LinearPartProps : "HOT_ROLLED / FLAT_BAR / BAR / PIPE"
  TakeoffPart ||--o| AccessoryProps : "ACCESSORY"
  TakeoffPart ||--o| PartGeometry : "optional outline"
  LinearSection ||--o{ LinearPartProps : "section"

  Project ||--o{ NestingWorkspace : has
  NestingWorkspace ||--o{ NestingItem : "uses parts"
  TakeoffPart ||--o{ NestingItem : "referenced by"
  NestingWorkspace ||--o{ NestingResult : "runs"
  NestingResult ||--o{ NestingSheet : "2D sheets"
  NestingResult ||--o{ NestingBar : "1D bars"
  NestingSheet ||--o{ NestingPlacement : holds
  NestingBar ||--o{ NestingCut : holds
  NestingItem ||--o{ NestingPlacement : "instances"
  NestingItem ||--o{ NestingCut : "instances"

  MaterialGrade ||--o{ StockItem : grade
  StockItem ||--o| SheetStockProps : "SHEET"
  StockItem ||--o| LinearStockProps : "LINEAR"
  LinearSection ||--o{ LinearStockProps : section
  StockItem |o--o{ StockItem : "remnant of"
  NestingResult |o--o{ StockItem : "produced remnant"
  StockItem ||--o{ StockMovement : ledger
  NestingSheet }o--o| StockItem : "cut from"
  NestingBar }o--o| StockItem : "cut from"
  ScrapRecord }o--|| MaterialGrade : grade
```

---

## 4. Responsibility of every model

| Model (table) | Responsibility |
|---|---|
| `TakeoffPart` (`takeoff_parts`) | **Master part.** Identity, drawing, item no., part number (display), description, part type, quantity + unit, side / paint sides, optional grade, source tracking, `version`, audit. Holds nothing type-specific |
| `PlateProps`, `ConeProps`, `LinearPartProps`, `AccessoryProps` | Typed properties of one part type each (1:1 with the master, pinned to its type) |
| `PartGeometry` (`part_geometries`) | **Optional** outline of a PLATE / CONE; survives loss of its DXF |
| `LinearSection` (`linear_sections`) | One normalised section spec ("IPE 120", "FB 60x6", "Ø20", "CHS 60.3x3.2") shared by parts **and** stock |
| `MaterialGrade` (`material_grades`) | Material + grade + density; compared by id |
| `SourceFile` (`source_files`) | A stored DXF / Excel / CSV file, deduplicated by content hash per project |
| `PartImportBatch` (`part_import_batches`) | One import operation; makes re-importing a file detectable |
| `NestingWorkspace` | A named nesting plan of one kind (2D or 1D) in a project: settings and a `version` |
| `NestingItem` | "This master part is used here N times." Permanent reference to the part; never a copy |
| `NestingResult` | The output of one optimisation run; records the workspace version it used |
| `NestingSheet` / `NestingPlacement` | 2D: a sheet used by a result / the position of one instance on it |
| `NestingBar` / `NestingCut` | 1D: a stock bar used by a result / the cut allocation of one piece on it |
| `StockItem` + `SheetStockProps` / `LinearStockProps` | Stock inventory incl. **remnants** (`kind = REMNANT`), typed per category |
| `StockMovement` | Ledger of stock changes |
| `ScrapRecord` | Material written off as scrap, typed per category |
| `TakeoffDrawing`, `PartGroup`, `ScopeItem`, `WorkOrderGroup` | Unchanged: structure around the part (drawing, assembly, scope, work order) |

---

## 5. Part types and their properties

The master row carries what every part has; the type-specific table carries the rest. A property row can only attach to a master of its own type: each child table has `partType` fixed by a `CHECK` and a **composite foreign key** `(partId, partType) → takeoff_parts(id, partType)`.

| `partType` | Table | Typed properties | Notes |
|---|---|---|---|
| `PLATE` | `plate_props` | `lengthMm`, `widthMm`, `thicknessMm`, `shape` (RECTANGLE / CIRCLE / TRIANGLE / TRAPEZOID / ARC / CUSTOM), `grossAreaM2`, `cutoutAreaM2` | RECTANGLE has no `grossAreaM2` (area = length x width); every other shape must have it. Holes and cut-outs reduce the area through `cutoutAreaM2`. A rectangle is nestable from these columns alone |
| `CONE` | `cone_props` | `bottomDiameterMm`, `topDiameterMm` (0 = pointed), `heightMm`, `thicknessMm` | flat pattern optional in `part_geometries` |
| `HOT_ROLLED` | `linear_part_props` | `sectionId` (PROFILE), `lengthMm` | profile family and catalogue weight per metre live in the section |
| `FLAT_BAR` ("bar-cut plate") | `linear_part_props` | `sectionId` (FLAT_BAR: width x thickness), `lengthMm` | replaces PLATE + `nestAs: "1D"` |
| `BAR` | `linear_part_props` | `sectionId` (BAR: ROUND / SQUARE, size), `lengthMm` | replaces the HOT_ROLLED workaround for round and square bars |
| `PIPE` | `linear_part_props` | `sectionId` (PIPE: ROUND = CHS / SQUARE = SHS / RECTANGULAR = RHS, outer size(s), wall), `lengthMm` | the old model only had CHS |
| `ACCESSORY` | `accessory_props` | `standard`, `size`, `unitWeightKg` | the only type that may use unit `M`, `KG`, `SET` and a fractional quantity |

`linear_sections` has typed columns per category with one `CHECK` that accepts exactly the columns of its category and rejects the others: PROFILE (`profileFamily`, `weightPerMeterKg`), BAR (`barShape`, `sizeMm`), FLAT_BAR (`widthMm`, `thicknessMm`), PIPE (`pipeShape`, `outerWidthMm`, `outerHeightMm`, `wallThicknessMm`). `LinearPartProps.sectionCategory` is part of the foreign key to the section and a `CHECK` maps part type to category (HOT_ROLLED→PROFILE, FLAT_BAR→FLAT_BAR, BAR→BAR, PIPE→PIPE), so a flat-bar part can never point at a pipe section.

**Quantity** is `DECIMAL(12,3)`, `> 0`. Only accessories may have a unit other than `PCS` or a fractional quantity (`CHECK`).

**Why not one table with nullable columns or JSON?** See the decision table, §15.

---

## 6. Dimensional conventions and unit conversions

Defined once in code (`src/server/calc/units.ts`) and in the column names.

| Quantity | Unit | Column suffix | Type | Precision |
|---|---|---|---|---|
| length, width, thickness, diameter, height | mm | `Mm` | `DECIMAL(12,3)` (thickness `(8,3)`) | 0.001 mm |
| area | m² | `M2` | `DECIMAL(14,6)` | 1 mm² |
| weight | kg | `Kg` | `DECIMAL(12,4)` / `(14,3)` | |
| weight per metre | kg/m | `PerMeterKg` | `DECIMAL(10,4)` | |
| density | kg/m³ | `KgM3` | `DECIMAL(8,2)` | steel 7850 |
| quantity | pieces / m / kg / set | `quantity` + `unit` | `DECIMAL(12,3)` | 0.001 |

**Conversion rules**

- Database ↔ API ↔ calculation: all use the same unit (mm, m², kg). There is **no** metre-based storage any more. The database returns `DECIMAL` (Prisma `Decimal`); the API and calculators use numbers rounded with `roundTo` to the precision above.
- Anything read or typed in another unit (`m`, `cm`, `in`) is converted once, at the edge, with `toMm()`. `mToMm`, `mmToM`, `mm2ToM2` are the only conversion functions.
- Area is mm² / 1 000 000. Sheet weight = area (m²) x thickness (mm) x density / 1000 (steel: 7.85 kg per m² per mm). Weight per metre of a solid section = area (mm²) x 10⁻⁶ x density.

**Orientation conventions (enforced by `CHECK`, normalised by code)**

| Object | Convention |
|---|---|
| Plate | **Length = the longest side, Width = the shorter side**, `widthMm <= lengthMm`. DXF bounding box, Excel and manual entry all pass through `normalizePlateDimensions(a, b)` |
| Sheet (stock / nesting) | same: `widthMm <= lengthMm` |
| Outline geometry | local axes: X = length, Y = width, closed polygon in mm |
| Flat bar | **Width x Thickness**; the wide face is the width; `widthMm >= thicknessMm`. `parseFlatBarDesignation("FB 6x60")` is rejected with an explanation, never swapped silently |
| Rectangular pipe | `outerWidthMm` is the longer outer side, `>= outerHeightMm` |
| Cone | `topDiameterMm < bottomDiameterMm` (0 = pointed) |

**Section designation.** `canonicalDesignation()` produces the only accepted text (`FB 60x6`, `Ø20`, `SQ 25`, `CHS 60.3x3.2`, `SHS 80x80x4`, `RHS 100x50x4`, upper-case single-spaced profiles). Sections are found or created by `(category, designation)`, which is unique.

---

## 7. Calculated values: what is stored and what is not

Stored: **inputs** only. Not stored: unit area, unit / total weight, paint area, volume, scrap %, sheets used, utilisation, unplaced pieces, remnant weight. They are produced by `computePartMetrics()` and the section helpers in `src/server/calc/part-metrics.ts`, which is the single implementation (plate net area = (gross or length x width) − cut-outs; cone = frustum lateral area; CHS / SHS / RHS / bar / flat bar from dimensions; profile from catalogue weight per metre; accessory = unit weight x quantity).

Three stored values look calculated but are inputs, with the reason: `plate_props.grossAreaM2` (the outline area of a non-rectangular plate cannot be derived from length x width; it is the measured / entered area, protected by `CHECK gross <= length x width` and by the optional outline), `accessory_props.unitWeightKg` (weighed or catalogue value), `linear_sections.weightPerMeterKg` (PROFILE only: catalogue value; other categories are calculated). `stock_items.quantity` is a cached balance whose ledger is `stock_movements`, updated in the same transaction.

Alternatives considered: PostgreSQL generated columns (cannot call the application's formula evaluator, and the Prisma client cannot write around them), a SQL view duplicating the formulas (a second implementation that drifts). Consequence: reports that need weights go through the calculator or load the typed rows; see the risks.

---

## 8. Identity, relationships and deletion rules

| Relationship | Delete rule | Reason |
|---|---|---|
| `takeoff_parts.drawingId → takeoff_drawings` | CASCADE | a part belongs to its drawing (as before) |
| type-property tables `→ takeoff_parts (partId, partType)` | CASCADE | a property row is part of its part |
| `part_geometries → takeoff_parts` | CASCADE | geometry belongs to the part |
| `part_geometries.sourceFileId → source_files` | SET NULL | the outline stays when the DXF file is gone |
| `takeoff_parts.importBatchId → part_import_batches` | SET NULL | traceability, not ownership |
| `takeoff_parts.materialGradeId`, `linear_*.sectionId`, stock / nesting / scrap `→ material_grades / linear_sections` | **NO ACTION** | reference data in use cannot be deleted |
| `nesting_items.partId → takeoff_parts` | **NO ACTION** | a master part cannot be deleted while a workspace uses it: deleting a part is an explicit operation that first removes the items |
| `nesting_items.workspaceId → nesting_workspaces` | CASCADE | resetting / clearing / deleting a workspace removes its items, **never** parts |
| `nesting_results → nesting_workspaces`, sheets / bars → results, placements / cuts → results, sheets, bars **and items** | CASCADE | results are derived output; removing an item removes its placements (the result is then stale, see §12) |
| `stock_items.parentStockItemId`, `sourceResultId`, `originProjectId` | SET NULL | a remnant is independent of its origin |
| `nesting_sheets / nesting_bars.stockItemId → stock_items` | SET NULL | a historical result does not block stock deletion |
| `stock_movements.stockItemId` | CASCADE | ledger belongs to the stock row |
| project → drawings, workspaces, source files, batches | CASCADE | deleting a project removes everything inside it **in one statement** (tested) |

`NO ACTION` instead of `RESTRICT` on the part reference is deliberate: it is checked at the end of the statement, so `DELETE FROM projects` (which cascades to both the parts and the items) succeeds while `DELETE FROM takeoff_parts` of a referenced part fails. Both are covered by tests.

**Duplicates prevented by constraint:** `(drawingId, itemNo)`, `(workspaceId, partId)` (one item per part per workspace — change its quantity instead), `(resultId, itemId, instanceNo)` for placements and cuts, `(barId, sequence)`, `(resultId, sheetNumber)`, `(resultId, barNumber)`, `(projectId, kind, sha256)` for source files, `(projectId, sourceFileId)` for batches, `(importBatchId, sourceKey)` for imported rows, `(category, designation)` for sections, `(material, grade)` for grades.

---

## 9. Optional DXF and other sources

- `takeoff_parts.sourceType` (`MANUAL` / `EXCEL` / `CSV` / `DXF`), `importBatchId`, `sourceKey` record where a row came from. A manual part has all three empty (`sourceKey` requires a batch, by `CHECK`).
- `source_files` stores the file (path, size, sha256, parse report). One row per distinct content per project, so uploading the same DXF twice reuses the row. Excel / CSV files are registered the same way.
- `part_import_batches` has `unique (projectId, sourceFileId)`: the same file cannot be imported twice into a project; `unique (importBatchId, sourceKey)` (e.g. `2D Parts:14`, `contour:3`) makes every row unique inside its batch.
- `part_geometries` is **optional and separate**. It holds the outline polygon and holes (JSON, justified: variable-length vertex lists), typed `extentXMm / extentYMm` (source orientation), the source (`SHAPE`, `MANUAL`, `DXF`), `shapeParams`, and `extras`, a lossless carrier for entities the model does not interpret so nothing is silently dropped. A multi-part DXF gives one geometry per part, each with `sourceEntityKey`. `sourceFileId` is nullable and `SET NULL`: geometry never depends on the file still existing.
- Nothing requires a DXF: a rectangular plate is nestable from `plate_props` alone; any part type can exist with no geometry row.

DXF parsing, the Excel importer and the import UI are **not** part of this phase.

---

## 10. 1D nesting data structure

- `LinearSection` is the common contract for the four categories (profiles, bars, flat bars, pipes) while keeping their own typed columns; a part and a stock bar are compatible when they point at the **same `sectionId`** (and a compatible grade), not when two strings match.
- Workspace (`kind = ONE_D`) → `NestingItem` (part types HOT_ROLLED, FLAT_BAR, BAR, PIPE only, enforced by `CHECK` and by the composite FK to the part's real type) → `NestingResult` → `NestingBar` (stock bar used: section, grade, length snapshot, optional stock row) → `NestingCut` (instance, sequence, offset, length).
- Stock: `stock_items` (category LINEAR) + `linear_stock_props (sectionId, lengthMm)`.
- Compatibility logic (pure function, tested): `checkLinearStockCompatibility` — same section id, grade rule (a part without a grade accepts any; a part with a grade needs the same grade id), stock long enough, status AVAILABLE, quantity > 0.

## 11. 2D nesting data structure and remnants

- Workspace (`kind = TWO_D`) → `NestingItem` (PLATE / CONE only) → `NestingResult` → `NestingSheet` (thickness, length, width, grade snapshot, optional stock row) → `NestingPlacement` (instance, x, y, rotation, origin, locked).
- A rectangular plate needs no geometry; an irregular plate or one with holes uses `part_geometries` when present; DXF geometry is just one possible source of that row.
- Quantity: the part keeps its own `quantity`; the item says how many pieces to nest. The engine expands the item into instances `1..quantity`; each instance is at most one placement (`unique (result, item, instance)`). One part, three instances = one master row and three placements.
- Sheet stock: `stock_items` (SHEET) + `sheet_stock_props (thicknessMm, lengthMm, widthMm)`; `checkSheetStockCompatibility` (same thickness, grade rule, piece fits rotated or not).

**Remnants** are reusable stock: a `stock_items` row of `kind = REMNANT` with its own typed props (section + remaining length, or thickness + sheet size), grade, `status` (AVAILABLE / RESERVED / CONSUMED / SCRAPPED), `parentStockItemId` (original stock), `sourceResultId` (source nesting result), `origin`, `originProjectId`, `createdAt`. Unit weight is derived from the section. Both origin links are `SET NULL`: deleting a result or the parent does not delete the remnant. **Scrap** is `scrap_records`, typed per category (sheet: thickness + area or sizes; linear: section + length), with reason and optional result / stock / project. Consumption and remnant-generation logic are later phases.

---

## 12. Data flow: Part List → nesting without duplicates

```mermaid
flowchart LR
  A["Manual entry"] --> P
  B["Excel / CSV import (later phase)"] --> P
  C["DXF import (later phase, optional)"] --> P
  P["takeoff_parts + typed props<br/>one row = one permanent identity"]
  C -. "outline" .-> G["part_geometries (optional)"]
  G --- P
  P -- "NestingItem (partId, quantity)" --> W["nesting_workspaces"]
  W -- "run" --> R["nesting_results"]
  R --> S["sheets + placements (2D)"]
  R --> BR["bars + cuts (1D)"]
  S -. "remnant / scrap" .-> ST["stock_items (REMNANT) / scrap_records"]
  BR -. "remnant / scrap" .-> ST
  ST -. "reuse by section / thickness + grade" .-> W
```

Rules of the flow: (1) a part is created only in the Part List (or its importers); (2) adding a part to a workspace inserts a `NestingItem` holding the part id — nothing is copied; (3) the engine writes only results, sheets / bars, placements / cuts, remnants and scrap; (4) removing an item, clearing results, resetting or deleting a workspace deletes nesting rows only; (5) editing a part (by `version`-checked field-level update) is visible to every workspace immediately because they hold the id, not a copy; (6) a result stores `basedOnWorkspaceVersion`; when the workspace's `version` is higher (items or settings changed) the result is **stale by comparison**, no flag to keep in sync. Editing a part's dimensions does not silently rewrite an old result: the placements keep their snapshot of sheet / bar sizes, and the service layer (Phase 2) bumps the workspace version so the UI can say "re-run".

---

## 13. Audit and concurrency foundation

- `createdAt`, `updatedAt` on every entity; `createdById` / `updatedById` (SET NULL) on parts; `createdById` on workspaces, results, stock, movements, scrap.
- `version` (`>= 1`) on `takeoff_parts`, `nesting_workspaces`, `nesting_items`, `stock_items`. The pattern, tested at database level: `UPDATE takeoff_parts SET …, version = version + 1 WHERE id = ? AND version = ?` — zero rows updated means someone else changed it first.
- Updates are field-level by construction: type-specific values are separate rows / columns, so changing a plate's length touches `plate_props.lengthMm` only (tested: width, thickness and quantity are unchanged). `PartUpdateSchema` carries `expectedVersion` and only the changed fields and, unlike the create schema, injects **no defaults** (a unit test caught a defect where zod's `partial()` kept defaults and would have overwritten untouched fields).
- Source tracking: `sourceType`, `importBatchId`, `sourceKey`, `source_files`.
- Ownership: parts are owned by their drawing; nests by their workspace; stock by itself; nothing in nesting owns a part.
- The database does not auto-increment `version`: the service layer must (a trigger would hide the contract from Prisma). Documented under risks.

---

## 14. Migration, development-database reset and safety

One baseline migration replaces the old history, which is archived. Procedures, guards and limits:
`phase1-migration-workflow.md`.

---

## 15. Decisions, reasons and alternatives

| Decision | Why | Alternatives considered |
|---|---|---|
| Class-table inheritance: master `TakeoffPart` + one props table per family, pinned by composite FK + `CHECK` | typed, validated columns per type, the database itself rejects a plate row on a cone part, easy to add a type | one wide table with nullable columns (hundreds of cross-checks, ambiguous columns); JSON properties (the old model: untyped, silently stripped keys); table per type without a master (no single identity, no single FK target for nesting) |
| One `linear_part_props` for the four linear types, typed detail in `LinearSection` | part and stock share one section row, so compatibility is an id comparison; no four identical tables | four tables with the same two columns; dimensions on the part (stock would need its own copy, compared by text) |
| Flat bar is its own part type | "bar-cut plate" is a 1D concept (width x thickness x length); removes the `nestAs` flag | keep PLATE + flag (the flag was lost on edit in the old code) |
| Length ≥ Width on plates by `CHECK` | removes the source-dependent swap by construction | free X/Y (the cause of the old inconsistency); orientation is stored separately (`phase1-grain-direction.md`) |
| `DECIMAL` for dimensions, weights, quantity | exact equality and `CHECK` comparisons; defined precision | `Float` (the old choice; rounding noise in constraints) |
| No stored calculated values | stale derived data was a source of the old inconsistencies | generated columns, SQL views (see §7) |
| `NO ACTION` from items to parts | blocks explicit part deletion, still allows deleting a whole project in one statement | `RESTRICT` (checked immediately, can break cascades); soft delete + partial unique indexes (Prisma cannot express partial indexes, they would drift) |
| Placements / cuts cascade from items | results are derived output; avoids a delete deadlock between items and placements (found by the project-delete test) | block item deletion while placed (forces a manual two-step; deleting a project failed) |
| Nesting tables relational, one workspace may have many results | results, placements and stock become queryable and referentially safe | keep JSON snapshots (the old model: copies of parts, destructive sync) |
| Material and grade as one reference table | grade compatibility by id; density per grade | free-text material (the old `material` string: `""`, `"Steel"` placeholders) |
| Remnant as `StockItem.kind = REMNANT` | one inventory, one set of rules | separate remnant table (two places to look for reusable material) |
| Destructive migration with a data guard | the data is experimental, but `migrate deploy` must never be able to wipe a real database | `db push --force-reset` (would skip the `CHECK`s and ignore the guard); squashing the history now (unsafe for an already-deployed database) |
| Prisma schema + SQL generated from it, parity tested | the schema engine could not run here | hand-written SQL without a parity test |

---

## 16. Old versus new

| | Old | New |
|---|---|---|
| Part identity | row id, but nests copied parts and matched them by display name | `takeoff_parts.id` only; nests hold a foreign key |
| Dimensions | JSON `geometry` in metres, `thicknessMm` column | typed `DECIMAL` columns in mm |
| Part types | 5 enum values; bar-cut plate, outlines, round bars hidden in JSON flags | 7 types, each with typed props; bars and flat bars explicit |
| Derived values | stored (`weightKg`, `totalArea`, `volume`, `paintAreaSqm`, `scrapKg`, `scrapPct`) | not stored; one calculator |
| Quantity | `Int` | `DECIMAL(12,3)` + unit, whole numbers except accessories |
| DXF | columns on the part (path, validity, bbox, contours, geometry) | `source_files` + optional `part_geometries` |
| Duplicate imports | none prevented | file hash, batch, row key |
| Nesting | JSON snapshot per project (+ history), plus an unused relational legacy path | workspace → item → result → sheets / bars → placements / cuts, relational |
| Nest ↔ Part List | two-way, destructive (delete / create parts on save) | one-way reference; nothing in nesting can create or delete a part |
| Stock | sheets only, no scrap | sheets and linear, remnants with provenance, scrap records |
| Concurrency | none (whole-object PATCH) | `version` columns, field-level update schema |

### Added, modified, removed

- **Added (16 models):** `MaterialGrade`, `LinearSection`, `SourceFile`, `PartImportBatch`, `PlateProps`, `ConeProps`, `LinearPartProps`, `AccessoryProps`, `PartGeometry`, `NestingItem`, `NestingResult`, `NestingBar`, `NestingCut`, `SheetStockProps`, `LinearStockProps`, `ScrapRecord`.
- **Redesigned, same name (6 models):** `TakeoffPart`, `NestingWorkspace`, `NestingSheet`, `NestingPlacement`, `StockItem`, `StockMovement`.
- **Removed (6 models):** `NestingJob`, `NestingJobItem`, `NestingSource`, `NestingRun` (legacy relational path), `NestingHistory` (JSON snapshots), `SteelSection` (replaced by `LinearSection`).
- **Enums:** 17 added, 3 removed (`PartShapeKind`, `NestingJobStatus`, `NestingRunStatus`), `PartType`, `PartSide`, `StockKind` redefined. Models 59 → 69, enums 16 → 30 (the file was also re-formatted by `prisma format`).
- **Unchanged and kept:** everything else, including `TakeoffPartTrash`, `TakeoffUndo`, `NestingPresence`.

---

## 17. Remaining technical risks

1. **The application does not compile against the new schema yet.** 58 files use the replaced tables or columns (inventory). This is expected for Phase 1 but means the branch is not deployable until Phase 2.
2. **`migrate dev` has not been run**, and engine checks used a source build (see §18).
3. **Reports and aggregations that read stored weights / areas** (BOQ, materials, production, material usage, estimation) now have to call the calculator or load typed rows. Many queries; performance of large aggregations should be measured.
4. **`version` is not incremented by the database.** Every write path must do it; a missed one silently disables the protection. A trigger is an option once the service layer exists.
5. **Cross-table rules not expressible as constraints:** `instanceNo` ≤ item quantity, and "a placement's item and sheet belong to the same result" are enforced by composite keys for the second and by the service layer for the first.
6. **Designation uniqueness relies on one canonical formatter.** A section created outside `canonicalDesignation()` could duplicate (`FB 60x6` vs `FB 60 x 6`).
7. **Grain.** The nesting rule for unknown grain is undecided, and tilted outlines must be normalised on import.
8. **`grossAreaM2` for non-rectangular plates is an input** protected by a bounding-box check, not recomputed from the outline.
9. **No data-preserving upgrade** from the old structure (`phase1-migration-workflow.md`).
10. **Deploying now would leave a failed migration record** on an existing database (P3018, then P3009).
11. `TakeoffPartTrash` / `TakeoffUndo` keep JSON snapshots, whose format must be redefined in Phase 2.
12. Delete-order behaviour of `NO ACTION` inside long cascade chains is tested for the project-delete case only.

### Approved decisions (23 December 2026)
- **`AUTO` / `ASSISTED` run mode is obsolete.** No `mode` field and no substitute. The unused types and validators
  (`features/nesting/types.ts` `NestingRunSummary.mode`, `validators/nesting.ts` assisted schemas) go with the legacy run code in Phase 2.
  Existing databases may still hold such values; nothing is deleted.
- **The 2D `manual` flag must be preserved.** It is not the same thing as `ASSISTED` (see §19).
- **Nesting persistence is a Phase 2 blocker.** The new `NestingWorkspace` has no `dataJson` and `NestingHistory` is gone,
  while the live save / load path depends on both. `dataJson` is not to be added back for compatibility.

---

## 18. Validation performed (23 December 2026)

PostgreSQL 16; Prisma 5.22.0, engines built from source at the pinned commit (debug build, not the published binaries).

| Check | Result |
|---|---|
| `prisma validate`, `generate`, `db:check-baseline` | pass |
| `migrate deploy` on an empty database, `migrate status` | applied, up to date; 70 tables, 52 CHECK constraints, 2 constraint triggers |
| `migrate diff`: live database and migrations folder (shadow) against the schema | no difference; an added column is detected |
| `db:reset-dev`, `db:baseline-existing` with the real CLI | pass |
| Tests | 1418 passed, 4 failed (`nest-1d-import.service`, `nest-import`); the same 4 fail on `main` before Phase 1 (run on Windows, 23 December) |
| Phase 1 tests | 166, all passing; all 52 CHECK constraints are named in a test |
| `tsc --noEmit` | 299 errors: application code not yet moved to the new schema |

### Test coverage against the Phase 1 list

| # | Requirement | Where |
|---|---|---|
| 1 | every part type representable | `phase1-database.test.ts` "every supported part type…"; `part-model.test.ts` |
| 2 | part without DXF | "a part exists without any DXF…" |
| 3 | part with optional geometry | "…geometry survives the loss of its DXF file", "geometry is only allowed for PLATE and CONE…" |
| 4 | types keep their properties | first test + "a property row cannot be attached to a part of another type" |
| 5 | 1D relationships | "5. 1D materials keep correct relationships" |
| 6 | 2D references original parts | "a nesting item references an existing part…" |
| 7 | no accidental duplicate master parts | "the same part cannot be added twice…", placements test (3 instances, 1 part), import-batch tests |
| 8 | removing an item keeps the part | "removing a nesting item…", "resetting / clearing / replacing a workspace…" |
| 9 | remnants as independent stock | "a remnant is a stock row that remembers its origin but does not depend on it" |
| 10 | material / section compatibility | `stock-compat.test.ts` (pure) + section / category tests at database level |
| 11 | invalid dimensions and units rejected | 21 table-driven database cases + `part-model.test.ts` |
| 12 | referential integrity | "foreign keys are enforced…", deletion tests, schema parity |

Run them: `TEST_DATABASE_URL=postgresql://user:pass@localhost:5432/steelflow_test npx vitest run src/server/db-model` (database tests are skipped without the variable; the URL must pass the development-database guard).

---

## 19. Recommended plan for Phase 2

1. On your machine: `npm install`, `npx prisma generate`, run the drift command (§14) and the database tests; fix anything environment-specific.
2. Part service: create / update (version-checked, field-level, one transaction for master + props + geometry), delete (explicit, with relationship validation), find-or-create section / grade.
3. Move the readers: Part List table and editor, BOQ / materials / production / estimation to `computePartMetrics`. Work through `phase1-breakage-inventory.md` module by module; delete the unused legacy nesting code and `PartForm`.
4. Redefine trash / undo snapshots for the new rows.
5. Importers on the new model: Excel / CSV (header-exact mapping, `normalizePlateDimensions`, `parseFlatBarDesignation`), DXF (parse once, write `part_geometries`, one batch per file, no text-guessing defaults without a flag).
6. Nesting: workspace / item service, then move the 2D and 1D tools from the JSON snapshot to items + results; delete the nest → Part List side effects (`applyNestSideEffects`, `importMissingNestParts`).
7. Stock: seeding of grades and standard sections, stock screens, movement transactions; then remnant generation and consumption.
8. Decide and execute the migration-history baseline together with the production deployment plan.

### Required in Phase 2: nesting persistence
Redesign workspace save / load, autosave, the replacement for `dataJson` / `data2D` / `data1D`, history and results, undo,
data compatibility and recovery. The design is not decided yet. It must keep across a reload:
- 2D: settings, units, parts (including `extra`), counters, imported ids, current result and its settings, saved nests,
  active nest, `manual`.
- 1D: pieces, sources, settings, result, counters.
- Both: pending removals and the version used for conflict detection.
- Placement `origin` / `isLocked` from now on. Current saved items do not record them, so they cannot be reconstructed.

`manual` (2D only; paths under `src/features/nesting/`) and the regression tests Phase 2 needs:

| Behaviour | Source |
|---|---|
| Set by hand actions | `nest-boost/nest-boost.tsx`: `manualResult`, `addSheetWith`, `clearSheet`, `holdFromList`, `removeHeld`, `removeSelected` |
| Set by nest import | `nest-boost/hooks/use-nest-import.ts` `confirmNestImport` |
| Carried into new results | `nest-boost/engine.ts` |
| Leftovers are "still to place", not failures | `nest-boost/engine.ts` `problemMessages`, `report/report-2d.ts` |
| Recounting after quantity changes | `nest-boost/nest-boost.tsx` |
| Confirmation before re-optimizing | `nest-boost/nest-boost.tsx` `runMain` |
| Save / restore, undo, saved nests | `nest-boost/persist.ts`, `history.ts`, `saved-nests.tsx` |

## 20. Future integration points

`part_geometries.shapeParams` / `extras` (new shapes, unmodelled DXF entities), `NestingWorkspace.settings` and `NestingResult.config` (engine settings), `NestingResult.engineName / engineVersion` (multiple engines), `StockItem.origin` (receipts, purchasing), `StockMovement` (inventory valuation), `PartSourceType` (new importers), `material_grades.density` (non-steel materials), `PartImportBatch` (import review / undo), `NestingItem.priority / allowRotation` (engine options).
