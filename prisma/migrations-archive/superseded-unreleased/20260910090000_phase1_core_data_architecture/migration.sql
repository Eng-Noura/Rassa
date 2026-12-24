-- Phase 1: core data architecture rebuild (Part List = single source of truth).
-- See docs/architecture/phase1-data-architecture.md.
--
-- THIS MIGRATION REPLACES THE PART, NESTING AND STOCK TABLES. It is destructive for those tables.
-- The old Part List / nesting / stock rows are experimental data and are NOT migrated (the old shape —
-- JSON geometry, qty Int, stored weights, nest copies of parts — cannot be mapped 1:1 to the new model).
--
-- SAFETY GUARD: the migration refuses to run when any of the replaced tables contains rows, unless the session
-- explicitly allows it. That makes `prisma migrate deploy` (part of `npm run build`) safe against a real database:
-- it fails instead of deleting data. For a development / test database use:
--     npm run db:reset-dev          (checks the DATABASE_URL is a development database, then sets the flag)
-- or, by hand, on a development database only:
--     ALTER DATABASE <dev_db> SET steelflow.allow_destructive_reset = 'on';   -- then: npx prisma migrate deploy
--     ALTER DATABASE <dev_db> RESET steelflow.allow_destructive_reset;        -- afterwards
DO $guard$
DECLARE
  t text;
  n bigint;
  total bigint := 0;
  listing text := '';
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'takeoff_parts', 'takeoff_part_trash', 'takeoff_undo', 'nesting_workspaces', 'nesting_history', 'nesting_jobs',
    'nesting_job_items', 'nesting_sources', 'nesting_runs', 'nesting_sheets', 'nesting_placements', 'stock_items',
    'stock_movements', 'steel_sections'
  ] LOOP
    IF to_regclass(format('%I', t)) IS NOT NULL THEN
      EXECUTE format('SELECT count(*) FROM %I', t) INTO n;
      total := total + n;
      IF n > 0 THEN listing := listing || format(' %s=%s', t, n); END IF;
    END IF;
  END LOOP;

  IF total > 0 AND coalesce(current_setting('steelflow.allow_destructive_reset', true), '') <> 'on' THEN
    RAISE EXCEPTION
      'Phase 1 migration refused: it replaces tables that contain data (%). Only run it on a development/test database, with steelflow.allow_destructive_reset=on set on the database (npm run db:reset-dev).',
      trim(listing);
  END IF;
END
$guard$;

-- Replaced tables (children first is not required: CASCADE removes the foreign keys between them).
DROP TABLE IF EXISTS "nesting_placements" CASCADE;
DROP TABLE IF EXISTS "nesting_sheets" CASCADE;
DROP TABLE IF EXISTS "nesting_runs" CASCADE;
DROP TABLE IF EXISTS "nesting_sources" CASCADE;
DROP TABLE IF EXISTS "nesting_job_items" CASCADE;
DROP TABLE IF EXISTS "nesting_jobs" CASCADE;
DROP TABLE IF EXISTS "nesting_history" CASCADE;
DROP TABLE IF EXISTS "nesting_workspaces" CASCADE;
DROP TABLE IF EXISTS "stock_movements" CASCADE;
DROP TABLE IF EXISTS "stock_items" CASCADE;
DROP TABLE IF EXISTS "steel_sections" CASCADE;
DROP TABLE IF EXISTS "takeoff_parts" CASCADE;

-- The trash and undo history hold snapshots in the old part shape; they cannot be replayed on the new tables.
TRUNCATE TABLE "takeoff_part_trash", "takeoff_undo";

-- Replaced enum types (only the dropped tables used them).
DROP TYPE IF EXISTS "PartType";
DROP TYPE IF EXISTS "PartSide";
DROP TYPE IF EXISTS "PartShapeKind";
DROP TYPE IF EXISTS "NestingJobStatus";
DROP TYPE IF EXISTS "NestingRunStatus";
DROP TYPE IF EXISTS "StockKind";

-- ===== GENERATED FROM prisma/schema.prisma by prisma/phase1/generate-migration.mjs — do not edit by hand =====

-- CreateEnum
CREATE TYPE "PartType" AS ENUM ('PLATE', 'CONE', 'PIPE', 'HOT_ROLLED', 'FLAT_BAR', 'BAR', 'ACCESSORY');

-- CreateEnum
CREATE TYPE "PartSide" AS ENUM ('INTERNAL', 'EXTERNAL', 'BOTH');

-- CreateEnum
CREATE TYPE "PartSourceType" AS ENUM ('MANUAL', 'EXCEL', 'CSV', 'DXF');

-- CreateEnum
CREATE TYPE "QuantityUnit" AS ENUM ('PCS', 'M', 'SET', 'KG');

-- CreateEnum
CREATE TYPE "PlateShape" AS ENUM ('RECTANGLE', 'CIRCLE', 'TRIANGLE', 'TRAPEZOID', 'ARC', 'CUSTOM');

-- CreateEnum
CREATE TYPE "GeometrySource" AS ENUM ('SHAPE', 'MANUAL', 'DXF');

-- CreateEnum
CREATE TYPE "SourceFileKind" AS ENUM ('DXF', 'XLSX', 'CSV');

-- CreateEnum
CREATE TYPE "LinearCategory" AS ENUM ('PROFILE', 'BAR', 'FLAT_BAR', 'PIPE');

-- CreateEnum
CREATE TYPE "ProfileFamily" AS ENUM ('I_BEAM', 'H_BEAM', 'CHANNEL', 'ANGLE', 'TEE', 'OTHER');

-- CreateEnum
CREATE TYPE "BarShape" AS ENUM ('ROUND', 'SQUARE');

-- CreateEnum
CREATE TYPE "PipeShape" AS ENUM ('ROUND', 'SQUARE', 'RECTANGULAR');

-- CreateEnum
CREATE TYPE "NestingKind" AS ENUM ('TWO_D', 'ONE_D');

-- CreateEnum
CREATE TYPE "NestingResultStatus" AS ENUM ('PENDING', 'RUNNING', 'COMPLETED', 'PARTIAL', 'FAILED');

-- CreateEnum
CREATE TYPE "PlacementOrigin" AS ENUM ('AUTO', 'MANUAL', 'PATTERN', 'OPTIMIZED');

-- CreateEnum
CREATE TYPE "StockCategory" AS ENUM ('SHEET', 'LINEAR');

-- CreateEnum
CREATE TYPE "StockKind" AS ENUM ('STANDARD', 'REMNANT');

-- CreateEnum
CREATE TYPE "StockStatus" AS ENUM ('AVAILABLE', 'RESERVED', 'CONSUMED', 'SCRAPPED');

-- CreateEnum
CREATE TYPE "StockOrigin" AS ENUM ('MANUAL', 'RECEIPT', 'NESTING');

-- CreateEnum
CREATE TYPE "StockMovementReason" AS ENUM ('ADDED', 'USED', 'REMNANT_CREATED', 'SCRAPPED', 'ADJUSTED');

-- CreateEnum
CREATE TYPE "ScrapReason" AS ENUM ('OFFCUT_UNUSABLE', 'DEFECT', 'DAMAGED', 'OTHER');

-- CreateTable
CREATE TABLE "material_grades" (
    "id" TEXT NOT NULL,
    "material" TEXT NOT NULL,
    "grade" TEXT NOT NULL,
    "densityKgM3" DECIMAL(8,2) NOT NULL DEFAULT 7850,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "material_grades_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "linear_sections" (
    "id" TEXT NOT NULL,
    "category" "LinearCategory" NOT NULL,
    "designation" TEXT NOT NULL,
    "profileFamily" "ProfileFamily",
    "weightPerMeterKg" DECIMAL(10,4),
    "paintAreaPerMeterM2" DECIMAL(10,4),
    "barShape" "BarShape",
    "sizeMm" DECIMAL(10,3),
    "widthMm" DECIMAL(10,3),
    "thicknessMm" DECIMAL(10,3),
    "pipeShape" "PipeShape",
    "outerWidthMm" DECIMAL(10,3),
    "outerHeightMm" DECIMAL(10,3),
    "wallThicknessMm" DECIMAL(10,3),
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "linear_sections_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "source_files" (
    "id" TEXT NOT NULL,
    "kind" "SourceFileKind" NOT NULL,
    "fileName" TEXT NOT NULL,
    "storagePath" TEXT NOT NULL,
    "sizeBytes" INTEGER NOT NULL,
    "sha256" TEXT NOT NULL,
    "parseReport" JSONB,
    "uploadedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "projectId" TEXT NOT NULL,
    "uploadedById" TEXT,
    CONSTRAINT "source_files_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "part_import_batches" (
    "id" TEXT NOT NULL,
    "sourceType" "PartSourceType" NOT NULL,
    "label" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "projectId" TEXT NOT NULL,
    "sourceFileId" TEXT,
    "createdById" TEXT,
    CONSTRAINT "part_import_batches_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "takeoff_parts" (
    "id" TEXT NOT NULL,
    "itemNo" INTEGER NOT NULL,
    "partNumber" TEXT,
    "description" TEXT NOT NULL,
    "partType" "PartType" NOT NULL,
    "quantity" DECIMAL(12,3) NOT NULL,
    "unit" "QuantityUnit" NOT NULL DEFAULT 'PCS',
    "side" "PartSide" NOT NULL DEFAULT 'EXTERNAL',
    "paintSides" INTEGER NOT NULL DEFAULT 2,
    "buyWeightKg" DECIMAL(14,3),
    "remark" TEXT,
    "qtyPerAssembly" INTEGER NOT NULL DEFAULT 1,
    "sourceType" "PartSourceType" NOT NULL DEFAULT 'MANUAL',
    "sourceKey" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "drawingId" TEXT NOT NULL,
    "materialGradeId" TEXT,
    "groupId" TEXT,
    "scopeId" TEXT,
    "workOrderGroupId" TEXT,
    "importBatchId" TEXT,
    "createdById" TEXT,
    "updatedById" TEXT,
    CONSTRAINT "takeoff_parts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "plate_props" (
    "partId" TEXT NOT NULL,
    "partType" "PartType" NOT NULL DEFAULT 'PLATE',
    "lengthMm" DECIMAL(12,3) NOT NULL,
    "widthMm" DECIMAL(12,3) NOT NULL,
    "thicknessMm" DECIMAL(8,3) NOT NULL,
    "shape" "PlateShape" NOT NULL DEFAULT 'RECTANGLE',
    "grossAreaM2" DECIMAL(14,6),
    "cutoutAreaM2" DECIMAL(14,6) NOT NULL DEFAULT 0,
    CONSTRAINT "plate_props_pkey" PRIMARY KEY ("partId")
);

-- CreateTable
CREATE TABLE "cone_props" (
    "partId" TEXT NOT NULL,
    "partType" "PartType" NOT NULL DEFAULT 'CONE',
    "bottomDiameterMm" DECIMAL(12,3) NOT NULL,
    "topDiameterMm" DECIMAL(12,3) NOT NULL DEFAULT 0,
    "heightMm" DECIMAL(12,3) NOT NULL,
    "thicknessMm" DECIMAL(8,3) NOT NULL,
    CONSTRAINT "cone_props_pkey" PRIMARY KEY ("partId")
);

-- CreateTable
CREATE TABLE "linear_part_props" (
    "partId" TEXT NOT NULL,
    "partType" "PartType" NOT NULL,
    "sectionId" TEXT NOT NULL,
    "sectionCategory" "LinearCategory" NOT NULL,
    "lengthMm" DECIMAL(12,3) NOT NULL,
    CONSTRAINT "linear_part_props_pkey" PRIMARY KEY ("partId")
);

-- CreateTable
CREATE TABLE "accessory_props" (
    "partId" TEXT NOT NULL,
    "partType" "PartType" NOT NULL DEFAULT 'ACCESSORY',
    "standard" TEXT,
    "size" TEXT,
    "unitWeightKg" DECIMAL(12,4),
    CONSTRAINT "accessory_props_pkey" PRIMARY KEY ("partId")
);

-- CreateTable
CREATE TABLE "part_geometries" (
    "partId" TEXT NOT NULL,
    "partType" "PartType" NOT NULL,
    "source" "GeometrySource" NOT NULL,
    "outline" JSONB NOT NULL,
    "holes" JSONB,
    "shapeParams" JSONB,
    "extras" JSONB,
    "bboxLengthMm" DECIMAL(12,3) NOT NULL,
    "bboxWidthMm" DECIMAL(12,3) NOT NULL,
    "sourceEntityKey" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "sourceFileId" TEXT,
    CONSTRAINT "part_geometries_pkey" PRIMARY KEY ("partId")
);

-- CreateTable
CREATE TABLE "nesting_workspaces" (
    "id" TEXT NOT NULL,
    "kind" "NestingKind" NOT NULL,
    "name" TEXT NOT NULL,
    "settings" JSONB,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "projectId" TEXT NOT NULL,
    "createdById" TEXT,
    CONSTRAINT "nesting_workspaces_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "nesting_items" (
    "id" TEXT NOT NULL,
    "kind" "NestingKind" NOT NULL,
    "partType" "PartType" NOT NULL,
    "quantity" INTEGER NOT NULL,
    "allowRotation" BOOLEAN NOT NULL DEFAULT true,
    "priority" INTEGER NOT NULL DEFAULT 0,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "partId" TEXT NOT NULL,
    CONSTRAINT "nesting_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "nesting_results" (
    "id" TEXT NOT NULL,
    "kind" "NestingKind" NOT NULL,
    "status" "NestingResultStatus" NOT NULL DEFAULT 'PENDING',
    "engineName" TEXT,
    "engineVersion" TEXT,
    "config" JSONB,
    "basedOnWorkspaceVersion" INTEGER NOT NULL,
    "errorMessage" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "startedAt" TIMESTAMP(3),
    "completedAt" TIMESTAMP(3),
    "workspaceId" TEXT NOT NULL,
    "createdById" TEXT,
    CONSTRAINT "nesting_results_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "nesting_sheets" (
    "id" TEXT NOT NULL,
    "kind" "NestingKind" NOT NULL DEFAULT 'TWO_D',
    "sheetNumber" INTEGER NOT NULL,
    "thicknessMm" DECIMAL(8,3) NOT NULL,
    "lengthMm" DECIMAL(12,3) NOT NULL,
    "widthMm" DECIMAL(12,3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "resultId" TEXT NOT NULL,
    "gradeId" TEXT,
    "stockItemId" TEXT,
    CONSTRAINT "nesting_sheets_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "nesting_placements" (
    "id" TEXT NOT NULL,
    "instanceNo" INTEGER NOT NULL,
    "xMm" DECIMAL(12,3) NOT NULL,
    "yMm" DECIMAL(12,3) NOT NULL,
    "rotationDeg" DECIMAL(7,3) NOT NULL DEFAULT 0,
    "origin" "PlacementOrigin" NOT NULL DEFAULT 'AUTO',
    "isLocked" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "workspaceId" TEXT NOT NULL,
    "resultId" TEXT NOT NULL,
    "sheetId" TEXT NOT NULL,
    "itemId" TEXT NOT NULL,
    CONSTRAINT "nesting_placements_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "nesting_bars" (
    "id" TEXT NOT NULL,
    "kind" "NestingKind" NOT NULL DEFAULT 'ONE_D',
    "barNumber" INTEGER NOT NULL,
    "lengthMm" DECIMAL(12,3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "resultId" TEXT NOT NULL,
    "sectionId" TEXT NOT NULL,
    "sectionCategory" "LinearCategory" NOT NULL,
    "gradeId" TEXT,
    "stockItemId" TEXT,
    CONSTRAINT "nesting_bars_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "nesting_cuts" (
    "id" TEXT NOT NULL,
    "instanceNo" INTEGER NOT NULL,
    "sequence" INTEGER NOT NULL,
    "offsetMm" DECIMAL(12,3) NOT NULL,
    "lengthMm" DECIMAL(12,3) NOT NULL,
    "origin" "PlacementOrigin" NOT NULL DEFAULT 'AUTO',
    "isLocked" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "workspaceId" TEXT NOT NULL,
    "resultId" TEXT NOT NULL,
    "barId" TEXT NOT NULL,
    "itemId" TEXT NOT NULL,
    CONSTRAINT "nesting_cuts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "stock_items" (
    "id" TEXT NOT NULL,
    "category" "StockCategory" NOT NULL,
    "kind" "StockKind" NOT NULL DEFAULT 'STANDARD',
    "status" "StockStatus" NOT NULL DEFAULT 'AVAILABLE',
    "quantity" INTEGER NOT NULL DEFAULT 1,
    "location" TEXT,
    "heatNo" TEXT,
    "notes" TEXT,
    "origin" "StockOrigin" NOT NULL DEFAULT 'MANUAL',
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "gradeId" TEXT NOT NULL,
    "originProjectId" TEXT,
    "parentStockItemId" TEXT,
    "sourceResultId" TEXT,
    "createdById" TEXT,
    CONSTRAINT "stock_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sheet_stock_props" (
    "stockItemId" TEXT NOT NULL,
    "category" "StockCategory" NOT NULL DEFAULT 'SHEET',
    "thicknessMm" DECIMAL(8,3) NOT NULL,
    "lengthMm" DECIMAL(12,3) NOT NULL,
    "widthMm" DECIMAL(12,3) NOT NULL,
    CONSTRAINT "sheet_stock_props_pkey" PRIMARY KEY ("stockItemId")
);

-- CreateTable
CREATE TABLE "linear_stock_props" (
    "stockItemId" TEXT NOT NULL,
    "category" "StockCategory" NOT NULL DEFAULT 'LINEAR',
    "sectionId" TEXT NOT NULL,
    "sectionCategory" "LinearCategory" NOT NULL,
    "lengthMm" DECIMAL(12,3) NOT NULL,
    CONSTRAINT "linear_stock_props_pkey" PRIMARY KEY ("stockItemId")
);

-- CreateTable
CREATE TABLE "stock_movements" (
    "id" TEXT NOT NULL,
    "delta" INTEGER NOT NULL,
    "reason" "StockMovementReason" NOT NULL,
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "stockItemId" TEXT NOT NULL,
    "projectId" TEXT,
    "resultId" TEXT,
    "createdById" TEXT,
    CONSTRAINT "stock_movements_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "scrap_records" (
    "id" TEXT NOT NULL,
    "category" "StockCategory" NOT NULL,
    "reason" "ScrapReason" NOT NULL DEFAULT 'OFFCUT_UNUSABLE',
    "thicknessMm" DECIMAL(8,3),
    "lengthMm" DECIMAL(12,3),
    "widthMm" DECIMAL(12,3),
    "areaM2" DECIMAL(14,6),
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "gradeId" TEXT NOT NULL,
    "sectionId" TEXT,
    "resultId" TEXT,
    "stockItemId" TEXT,
    "projectId" TEXT,
    "createdById" TEXT,
    CONSTRAINT "scrap_records_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "material_grades_material_grade_key" ON "material_grades"("material", "grade");

-- CreateIndex
CREATE UNIQUE INDEX "linear_sections_category_designation_key" ON "linear_sections"("category", "designation");

-- CreateIndex
CREATE UNIQUE INDEX "linear_sections_id_category_key" ON "linear_sections"("id", "category");

-- CreateIndex
CREATE UNIQUE INDEX "source_files_projectId_kind_sha256_key" ON "source_files"("projectId", "kind", "sha256");

-- CreateIndex
CREATE INDEX "part_import_batches_projectId_createdAt_idx" ON "part_import_batches"("projectId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "part_import_batches_projectId_sourceFileId_key" ON "part_import_batches"("projectId", "sourceFileId");

-- CreateIndex
CREATE INDEX "takeoff_parts_groupId_idx" ON "takeoff_parts"("groupId");

-- CreateIndex
CREATE INDEX "takeoff_parts_scopeId_idx" ON "takeoff_parts"("scopeId");

-- CreateIndex
CREATE INDEX "takeoff_parts_workOrderGroupId_idx" ON "takeoff_parts"("workOrderGroupId");

-- CreateIndex
CREATE INDEX "takeoff_parts_materialGradeId_idx" ON "takeoff_parts"("materialGradeId");

-- CreateIndex
CREATE INDEX "takeoff_parts_partType_idx" ON "takeoff_parts"("partType");

-- CreateIndex
CREATE UNIQUE INDEX "takeoff_parts_drawingId_itemNo_key" ON "takeoff_parts"("drawingId", "itemNo");

-- CreateIndex
CREATE UNIQUE INDEX "takeoff_parts_id_partType_key" ON "takeoff_parts"("id", "partType");

-- CreateIndex
CREATE UNIQUE INDEX "takeoff_parts_importBatchId_sourceKey_key" ON "takeoff_parts"("importBatchId", "sourceKey");

-- CreateIndex
CREATE INDEX "plate_props_thicknessMm_idx" ON "plate_props"("thicknessMm");

-- CreateIndex
CREATE UNIQUE INDEX "plate_props_partId_partType_key" ON "plate_props"("partId", "partType");

-- CreateIndex
CREATE UNIQUE INDEX "cone_props_partId_partType_key" ON "cone_props"("partId", "partType");

-- CreateIndex
CREATE INDEX "linear_part_props_sectionId_idx" ON "linear_part_props"("sectionId");

-- CreateIndex
CREATE UNIQUE INDEX "linear_part_props_partId_partType_key" ON "linear_part_props"("partId", "partType");

-- CreateIndex
CREATE UNIQUE INDEX "accessory_props_partId_partType_key" ON "accessory_props"("partId", "partType");

-- CreateIndex
CREATE UNIQUE INDEX "part_geometries_partId_partType_key" ON "part_geometries"("partId", "partType");

-- CreateIndex
CREATE UNIQUE INDEX "part_geometries_sourceFileId_sourceEntityKey_key" ON "part_geometries"("sourceFileId", "sourceEntityKey");

-- CreateIndex
CREATE UNIQUE INDEX "nesting_workspaces_projectId_kind_name_key" ON "nesting_workspaces"("projectId", "kind", "name");

-- CreateIndex
CREATE UNIQUE INDEX "nesting_workspaces_id_kind_key" ON "nesting_workspaces"("id", "kind");

-- CreateIndex
CREATE INDEX "nesting_items_partId_idx" ON "nesting_items"("partId");

-- CreateIndex
CREATE UNIQUE INDEX "nesting_items_workspaceId_partId_key" ON "nesting_items"("workspaceId", "partId");

-- CreateIndex
CREATE UNIQUE INDEX "nesting_items_id_workspaceId_key" ON "nesting_items"("id", "workspaceId");

-- CreateIndex
CREATE INDEX "nesting_results_workspaceId_createdAt_idx" ON "nesting_results"("workspaceId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "nesting_results_id_kind_key" ON "nesting_results"("id", "kind");

-- CreateIndex
CREATE UNIQUE INDEX "nesting_results_id_workspaceId_key" ON "nesting_results"("id", "workspaceId");

-- CreateIndex
CREATE UNIQUE INDEX "nesting_sheets_resultId_sheetNumber_key" ON "nesting_sheets"("resultId", "sheetNumber");

-- CreateIndex
CREATE UNIQUE INDEX "nesting_sheets_id_resultId_key" ON "nesting_sheets"("id", "resultId");

-- CreateIndex
CREATE INDEX "nesting_placements_sheetId_idx" ON "nesting_placements"("sheetId");

-- CreateIndex
CREATE INDEX "nesting_placements_itemId_idx" ON "nesting_placements"("itemId");

-- CreateIndex
CREATE UNIQUE INDEX "nesting_placements_resultId_itemId_instanceNo_key" ON "nesting_placements"("resultId", "itemId", "instanceNo");

-- CreateIndex
CREATE UNIQUE INDEX "nesting_bars_resultId_barNumber_key" ON "nesting_bars"("resultId", "barNumber");

-- CreateIndex
CREATE UNIQUE INDEX "nesting_bars_id_resultId_key" ON "nesting_bars"("id", "resultId");

-- CreateIndex
CREATE INDEX "nesting_cuts_itemId_idx" ON "nesting_cuts"("itemId");

-- CreateIndex
CREATE UNIQUE INDEX "nesting_cuts_resultId_itemId_instanceNo_key" ON "nesting_cuts"("resultId", "itemId", "instanceNo");

-- CreateIndex
CREATE UNIQUE INDEX "nesting_cuts_barId_sequence_key" ON "nesting_cuts"("barId", "sequence");

-- CreateIndex
CREATE INDEX "stock_items_category_kind_status_idx" ON "stock_items"("category", "kind", "status");

-- CreateIndex
CREATE INDEX "stock_items_gradeId_idx" ON "stock_items"("gradeId");

-- CreateIndex
CREATE UNIQUE INDEX "stock_items_id_category_key" ON "stock_items"("id", "category");

-- CreateIndex
CREATE INDEX "sheet_stock_props_thicknessMm_idx" ON "sheet_stock_props"("thicknessMm");

-- CreateIndex
CREATE UNIQUE INDEX "sheet_stock_props_stockItemId_category_key" ON "sheet_stock_props"("stockItemId", "category");

-- CreateIndex
CREATE INDEX "linear_stock_props_sectionId_idx" ON "linear_stock_props"("sectionId");

-- CreateIndex
CREATE UNIQUE INDEX "linear_stock_props_stockItemId_category_key" ON "linear_stock_props"("stockItemId", "category");

-- CreateIndex
CREATE INDEX "stock_movements_stockItemId_createdAt_idx" ON "stock_movements"("stockItemId", "createdAt");

-- CreateIndex
CREATE INDEX "scrap_records_category_createdAt_idx" ON "scrap_records"("category", "createdAt");

-- AddForeignKey
ALTER TABLE "source_files" ADD CONSTRAINT "source_files_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "source_files" ADD CONSTRAINT "source_files_uploadedById_fkey" FOREIGN KEY ("uploadedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "part_import_batches" ADD CONSTRAINT "part_import_batches_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "part_import_batches" ADD CONSTRAINT "part_import_batches_sourceFileId_fkey" FOREIGN KEY ("sourceFileId") REFERENCES "source_files"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "part_import_batches" ADD CONSTRAINT "part_import_batches_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "takeoff_parts" ADD CONSTRAINT "takeoff_parts_drawingId_fkey" FOREIGN KEY ("drawingId") REFERENCES "takeoff_drawings"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "takeoff_parts" ADD CONSTRAINT "takeoff_parts_materialGradeId_fkey" FOREIGN KEY ("materialGradeId") REFERENCES "material_grades"("id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "takeoff_parts" ADD CONSTRAINT "takeoff_parts_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "part_groups"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "takeoff_parts" ADD CONSTRAINT "takeoff_parts_scopeId_fkey" FOREIGN KEY ("scopeId") REFERENCES "scope_items"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "takeoff_parts" ADD CONSTRAINT "takeoff_parts_workOrderGroupId_fkey" FOREIGN KEY ("workOrderGroupId") REFERENCES "work_order_groups"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "takeoff_parts" ADD CONSTRAINT "takeoff_parts_importBatchId_fkey" FOREIGN KEY ("importBatchId") REFERENCES "part_import_batches"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "takeoff_parts" ADD CONSTRAINT "takeoff_parts_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "takeoff_parts" ADD CONSTRAINT "takeoff_parts_updatedById_fkey" FOREIGN KEY ("updatedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "plate_props" ADD CONSTRAINT "plate_props_partId_partType_fkey" FOREIGN KEY ("partId", "partType") REFERENCES "takeoff_parts"("id", "partType") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cone_props" ADD CONSTRAINT "cone_props_partId_partType_fkey" FOREIGN KEY ("partId", "partType") REFERENCES "takeoff_parts"("id", "partType") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "linear_part_props" ADD CONSTRAINT "linear_part_props_partId_partType_fkey" FOREIGN KEY ("partId", "partType") REFERENCES "takeoff_parts"("id", "partType") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "linear_part_props" ADD CONSTRAINT "linear_part_props_sectionId_sectionCategory_fkey" FOREIGN KEY ("sectionId", "sectionCategory") REFERENCES "linear_sections"("id", "category") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "accessory_props" ADD CONSTRAINT "accessory_props_partId_partType_fkey" FOREIGN KEY ("partId", "partType") REFERENCES "takeoff_parts"("id", "partType") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "part_geometries" ADD CONSTRAINT "part_geometries_partId_partType_fkey" FOREIGN KEY ("partId", "partType") REFERENCES "takeoff_parts"("id", "partType") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "part_geometries" ADD CONSTRAINT "part_geometries_sourceFileId_fkey" FOREIGN KEY ("sourceFileId") REFERENCES "source_files"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "nesting_workspaces" ADD CONSTRAINT "nesting_workspaces_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "nesting_workspaces" ADD CONSTRAINT "nesting_workspaces_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "nesting_items" ADD CONSTRAINT "nesting_items_workspaceId_kind_fkey" FOREIGN KEY ("workspaceId", "kind") REFERENCES "nesting_workspaces"("id", "kind") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "nesting_items" ADD CONSTRAINT "nesting_items_partId_partType_fkey" FOREIGN KEY ("partId", "partType") REFERENCES "takeoff_parts"("id", "partType") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "nesting_results" ADD CONSTRAINT "nesting_results_workspaceId_kind_fkey" FOREIGN KEY ("workspaceId", "kind") REFERENCES "nesting_workspaces"("id", "kind") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "nesting_results" ADD CONSTRAINT "nesting_results_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "nesting_sheets" ADD CONSTRAINT "nesting_sheets_resultId_kind_fkey" FOREIGN KEY ("resultId", "kind") REFERENCES "nesting_results"("id", "kind") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "nesting_sheets" ADD CONSTRAINT "nesting_sheets_gradeId_fkey" FOREIGN KEY ("gradeId") REFERENCES "material_grades"("id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "nesting_sheets" ADD CONSTRAINT "nesting_sheets_stockItemId_fkey" FOREIGN KEY ("stockItemId") REFERENCES "stock_items"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "nesting_placements" ADD CONSTRAINT "nesting_placements_resultId_workspaceId_fkey" FOREIGN KEY ("resultId", "workspaceId") REFERENCES "nesting_results"("id", "workspaceId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "nesting_placements" ADD CONSTRAINT "nesting_placements_sheetId_resultId_fkey" FOREIGN KEY ("sheetId", "resultId") REFERENCES "nesting_sheets"("id", "resultId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "nesting_placements" ADD CONSTRAINT "nesting_placements_itemId_workspaceId_fkey" FOREIGN KEY ("itemId", "workspaceId") REFERENCES "nesting_items"("id", "workspaceId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "nesting_bars" ADD CONSTRAINT "nesting_bars_resultId_kind_fkey" FOREIGN KEY ("resultId", "kind") REFERENCES "nesting_results"("id", "kind") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "nesting_bars" ADD CONSTRAINT "nesting_bars_sectionId_sectionCategory_fkey" FOREIGN KEY ("sectionId", "sectionCategory") REFERENCES "linear_sections"("id", "category") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "nesting_bars" ADD CONSTRAINT "nesting_bars_gradeId_fkey" FOREIGN KEY ("gradeId") REFERENCES "material_grades"("id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "nesting_bars" ADD CONSTRAINT "nesting_bars_stockItemId_fkey" FOREIGN KEY ("stockItemId") REFERENCES "stock_items"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "nesting_cuts" ADD CONSTRAINT "nesting_cuts_resultId_workspaceId_fkey" FOREIGN KEY ("resultId", "workspaceId") REFERENCES "nesting_results"("id", "workspaceId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "nesting_cuts" ADD CONSTRAINT "nesting_cuts_barId_resultId_fkey" FOREIGN KEY ("barId", "resultId") REFERENCES "nesting_bars"("id", "resultId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "nesting_cuts" ADD CONSTRAINT "nesting_cuts_itemId_workspaceId_fkey" FOREIGN KEY ("itemId", "workspaceId") REFERENCES "nesting_items"("id", "workspaceId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_items" ADD CONSTRAINT "stock_items_gradeId_fkey" FOREIGN KEY ("gradeId") REFERENCES "material_grades"("id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_items" ADD CONSTRAINT "stock_items_originProjectId_fkey" FOREIGN KEY ("originProjectId") REFERENCES "projects"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_items" ADD CONSTRAINT "stock_items_parentStockItemId_fkey" FOREIGN KEY ("parentStockItemId") REFERENCES "stock_items"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_items" ADD CONSTRAINT "stock_items_sourceResultId_fkey" FOREIGN KEY ("sourceResultId") REFERENCES "nesting_results"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_items" ADD CONSTRAINT "stock_items_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sheet_stock_props" ADD CONSTRAINT "sheet_stock_props_stockItemId_category_fkey" FOREIGN KEY ("stockItemId", "category") REFERENCES "stock_items"("id", "category") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "linear_stock_props" ADD CONSTRAINT "linear_stock_props_stockItemId_category_fkey" FOREIGN KEY ("stockItemId", "category") REFERENCES "stock_items"("id", "category") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "linear_stock_props" ADD CONSTRAINT "linear_stock_props_sectionId_sectionCategory_fkey" FOREIGN KEY ("sectionId", "sectionCategory") REFERENCES "linear_sections"("id", "category") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_stockItemId_fkey" FOREIGN KEY ("stockItemId") REFERENCES "stock_items"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_resultId_fkey" FOREIGN KEY ("resultId") REFERENCES "nesting_results"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "scrap_records" ADD CONSTRAINT "scrap_records_gradeId_fkey" FOREIGN KEY ("gradeId") REFERENCES "material_grades"("id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "scrap_records" ADD CONSTRAINT "scrap_records_sectionId_fkey" FOREIGN KEY ("sectionId") REFERENCES "linear_sections"("id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "scrap_records" ADD CONSTRAINT "scrap_records_resultId_fkey" FOREIGN KEY ("resultId") REFERENCES "nesting_results"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "scrap_records" ADD CONSTRAINT "scrap_records_stockItemId_fkey" FOREIGN KEY ("stockItemId") REFERENCES "stock_items"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "scrap_records" ADD CONSTRAINT "scrap_records_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "scrap_records" ADD CONSTRAINT "scrap_records_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- ===== CHECK constraints (hand written — Prisma cannot express them, and `prisma migrate` leaves them alone) =====
-- Units: lengths / widths / thicknesses / diameters in mm, areas in m² (mm² / 1000000), see the architecture document.

-- ---- master part ----------------------------------------------------------------------------------------------------
ALTER TABLE "takeoff_parts"
  ADD CONSTRAINT "takeoff_parts_item_no_ck" CHECK ("itemNo" >= 1),
  ADD CONSTRAINT "takeoff_parts_description_ck" CHECK (length(btrim("description")) > 0),
  ADD CONSTRAINT "takeoff_parts_quantity_ck" CHECK ("quantity" > 0),
  -- piece-counted parts are whole numbers of pieces; only accessories may use m / kg / set with decimals
  ADD CONSTRAINT "takeoff_parts_unit_ck" CHECK ("partType" = 'ACCESSORY' OR ("unit" = 'PCS' AND "quantity" = trunc("quantity"))),
  ADD CONSTRAINT "takeoff_parts_paint_sides_ck" CHECK ("paintSides" IN (1, 2)),
  ADD CONSTRAINT "takeoff_parts_qty_per_assembly_ck" CHECK ("qtyPerAssembly" >= 1),
  ADD CONSTRAINT "takeoff_parts_buy_weight_ck" CHECK ("buyWeightKg" IS NULL OR "buyWeightKg" >= 0),
  ADD CONSTRAINT "takeoff_parts_source_key_ck" CHECK ("sourceKey" IS NULL OR "importBatchId" IS NOT NULL),
  ADD CONSTRAINT "takeoff_parts_version_ck" CHECK ("version" >= 1);

-- ---- type-specific properties: each table is pinned to its part type by the composite FK (partId, partType) ----------
ALTER TABLE "plate_props"
  ADD CONSTRAINT "plate_props_type_ck" CHECK ("partType" = 'PLATE'),
  ADD CONSTRAINT "plate_props_dims_ck" CHECK ("lengthMm" > 0 AND "widthMm" > 0 AND "thicknessMm" > 0),
  -- convention: Length is the longest side. DXF, Excel and manual entry all normalise to this.
  ADD CONSTRAINT "plate_props_length_ge_width_ck" CHECK ("widthMm" <= "lengthMm"),
  ADD CONSTRAINT "plate_props_shape_area_ck" CHECK (("shape" = 'RECTANGLE') = ("grossAreaM2" IS NULL)),
  ADD CONSTRAINT "plate_props_gross_area_ck" CHECK ("grossAreaM2" IS NULL OR ("grossAreaM2" > 0 AND "grossAreaM2" <= "lengthMm" * "widthMm" / 1000000.0 + 0.000001)),
  ADD CONSTRAINT "plate_props_cutout_ck" CHECK ("cutoutAreaM2" >= 0 AND "cutoutAreaM2" < COALESCE("grossAreaM2", "lengthMm" * "widthMm" / 1000000.0));

ALTER TABLE "cone_props"
  ADD CONSTRAINT "cone_props_type_ck" CHECK ("partType" = 'CONE'),
  ADD CONSTRAINT "cone_props_dims_ck" CHECK ("bottomDiameterMm" > 0 AND "topDiameterMm" >= 0 AND "heightMm" > 0 AND "thicknessMm" > 0),
  ADD CONSTRAINT "cone_props_top_lt_bottom_ck" CHECK ("topDiameterMm" < "bottomDiameterMm");

ALTER TABLE "linear_part_props"
  ADD CONSTRAINT "linear_part_props_length_ck" CHECK ("lengthMm" > 0),
  -- the part type and the section category must agree
  ADD CONSTRAINT "linear_part_props_type_category_ck" CHECK (
    ("partType" = 'HOT_ROLLED' AND "sectionCategory" = 'PROFILE') OR
    ("partType" = 'FLAT_BAR'   AND "sectionCategory" = 'FLAT_BAR') OR
    ("partType" = 'BAR'        AND "sectionCategory" = 'BAR') OR
    ("partType" = 'PIPE'       AND "sectionCategory" = 'PIPE'));

ALTER TABLE "accessory_props"
  ADD CONSTRAINT "accessory_props_type_ck" CHECK ("partType" = 'ACCESSORY'),
  ADD CONSTRAINT "accessory_props_unit_weight_ck" CHECK ("unitWeightKg" IS NULL OR "unitWeightKg" >= 0);

-- ---- optional geometry --------------------------------------------------------------------------------------------
ALTER TABLE "part_geometries"
  ADD CONSTRAINT "part_geometries_type_ck" CHECK ("partType" IN ('PLATE', 'CONE')),
  ADD CONSTRAINT "part_geometries_outline_ck" CHECK (jsonb_typeof("outline") = 'array' AND jsonb_array_length("outline") >= 3),
  ADD CONSTRAINT "part_geometries_holes_ck" CHECK ("holes" IS NULL OR jsonb_typeof("holes") = 'array'),
  ADD CONSTRAINT "part_geometries_shape_params_ck" CHECK ("shapeParams" IS NULL OR jsonb_typeof("shapeParams") = 'object'),
  ADD CONSTRAINT "part_geometries_bbox_ck" CHECK ("bboxLengthMm" > 0 AND "bboxWidthMm" > 0 AND "bboxWidthMm" <= "bboxLengthMm"),
  ADD CONSTRAINT "part_geometries_source_ck" CHECK (("source" <> 'SHAPE' OR "shapeParams" IS NOT NULL) AND ("source" = 'DXF' OR "sourceFileId" IS NULL));

-- ---- linear sections: typed columns per category ------------------------------------------------------------------
ALTER TABLE "linear_sections"
  ADD CONSTRAINT "linear_sections_paint_ck" CHECK ("paintAreaPerMeterM2" IS NULL OR "paintAreaPerMeterM2" > 0),
  ADD CONSTRAINT "linear_sections_designation_ck" CHECK (length(btrim("designation")) > 0),
  -- COALESCE(..., false): a CHECK passes when its expression is NULL, so a missing (NULL) value must count as a failure
  ADD CONSTRAINT "linear_sections_shape_ck" CHECK (COALESCE(
    ("category" = 'PROFILE' AND "profileFamily" IS NOT NULL AND "weightPerMeterKg" > 0
       AND "barShape" IS NULL AND "sizeMm" IS NULL AND "widthMm" IS NULL AND "thicknessMm" IS NULL
       AND "pipeShape" IS NULL AND "outerWidthMm" IS NULL AND "outerHeightMm" IS NULL AND "wallThicknessMm" IS NULL)
    OR
    ("category" = 'BAR' AND "barShape" IS NOT NULL AND "sizeMm" > 0 AND "weightPerMeterKg" IS NULL
       AND "profileFamily" IS NULL AND "widthMm" IS NULL AND "thicknessMm" IS NULL
       AND "pipeShape" IS NULL AND "outerWidthMm" IS NULL AND "outerHeightMm" IS NULL AND "wallThicknessMm" IS NULL)
    OR
    -- Flat bar: Width x Thickness, the wide face is the width (FB 60x6 = width 60, thickness 6)
    ("category" = 'FLAT_BAR' AND "widthMm" > 0 AND "thicknessMm" > 0 AND "widthMm" >= "thicknessMm" AND "weightPerMeterKg" IS NULL
       AND "profileFamily" IS NULL AND "barShape" IS NULL AND "sizeMm" IS NULL
       AND "pipeShape" IS NULL AND "outerWidthMm" IS NULL AND "outerHeightMm" IS NULL AND "wallThicknessMm" IS NULL)
    OR
    ("category" = 'PIPE' AND "pipeShape" IS NOT NULL AND "outerWidthMm" > 0 AND "wallThicknessMm" > 0 AND "weightPerMeterKg" IS NULL
       AND 2 * "wallThicknessMm" < LEAST("outerWidthMm", COALESCE("outerHeightMm", "outerWidthMm"))
       AND (("pipeShape" IN ('ROUND', 'SQUARE') AND "outerHeightMm" IS NULL)
         OR ("pipeShape" = 'RECTANGULAR' AND "outerHeightMm" > 0 AND "outerWidthMm" >= "outerHeightMm"))
       AND "profileFamily" IS NULL AND "barShape" IS NULL AND "sizeMm" IS NULL AND "widthMm" IS NULL AND "thicknessMm" IS NULL), false));

-- ---- nesting -----------------------------------------------------------------------------------------------------
ALTER TABLE "nesting_workspaces"
  ADD CONSTRAINT "nesting_workspaces_name_ck" CHECK (length(btrim("name")) > 0),
  ADD CONSTRAINT "nesting_workspaces_version_ck" CHECK ("version" >= 1);

ALTER TABLE "nesting_items"
  ADD CONSTRAINT "nesting_items_quantity_ck" CHECK ("quantity" > 0),
  ADD CONSTRAINT "nesting_items_version_ck" CHECK ("version" >= 1),
  -- 2D workspaces take sheet parts, 1D workspaces take linear parts
  ADD CONSTRAINT "nesting_items_kind_part_type_ck" CHECK (
    ("kind" = 'TWO_D' AND "partType" IN ('PLATE', 'CONE')) OR
    ("kind" = 'ONE_D' AND "partType" IN ('HOT_ROLLED', 'FLAT_BAR', 'BAR', 'PIPE')));

ALTER TABLE "nesting_results"
  ADD CONSTRAINT "nesting_results_based_on_ck" CHECK ("basedOnWorkspaceVersion" >= 1);

ALTER TABLE "nesting_sheets"
  ADD CONSTRAINT "nesting_sheets_kind_ck" CHECK ("kind" = 'TWO_D'),
  ADD CONSTRAINT "nesting_sheets_dims_ck" CHECK ("sheetNumber" >= 1 AND "thicknessMm" > 0 AND "lengthMm" > 0 AND "widthMm" > 0 AND "widthMm" <= "lengthMm");

ALTER TABLE "nesting_placements"
  ADD CONSTRAINT "nesting_placements_ck" CHECK ("instanceNo" >= 1 AND "rotationDeg" >= 0 AND "rotationDeg" < 360);

ALTER TABLE "nesting_bars"
  ADD CONSTRAINT "nesting_bars_kind_ck" CHECK ("kind" = 'ONE_D'),
  ADD CONSTRAINT "nesting_bars_dims_ck" CHECK ("barNumber" >= 1 AND "lengthMm" > 0);

ALTER TABLE "nesting_cuts"
  ADD CONSTRAINT "nesting_cuts_ck" CHECK ("instanceNo" >= 1 AND "sequence" >= 1 AND "offsetMm" >= 0 AND "lengthMm" > 0);

-- ---- stock, remnants, scrap ----------------------------------------------------------------------------------------
ALTER TABLE "stock_items"
  ADD CONSTRAINT "stock_items_quantity_ck" CHECK ("quantity" >= 0),
  ADD CONSTRAINT "stock_items_version_ck" CHECK ("version" >= 1),
  ADD CONSTRAINT "stock_items_available_ck" CHECK ("status" <> 'AVAILABLE' OR "quantity" > 0);

ALTER TABLE "sheet_stock_props"
  ADD CONSTRAINT "sheet_stock_props_category_ck" CHECK ("category" = 'SHEET'),
  ADD CONSTRAINT "sheet_stock_props_dims_ck" CHECK ("thicknessMm" > 0 AND "lengthMm" > 0 AND "widthMm" > 0 AND "widthMm" <= "lengthMm");

ALTER TABLE "linear_stock_props"
  ADD CONSTRAINT "linear_stock_props_category_ck" CHECK ("category" = 'LINEAR'),
  ADD CONSTRAINT "linear_stock_props_length_ck" CHECK ("lengthMm" > 0);

ALTER TABLE "stock_movements"
  ADD CONSTRAINT "stock_movements_delta_ck" CHECK ("delta" <> 0);

ALTER TABLE "scrap_records"
  ADD CONSTRAINT "scrap_records_shape_ck" CHECK (COALESCE(
    ("category" = 'SHEET' AND "thicknessMm" > 0 AND "sectionId" IS NULL
       AND ("areaM2" > 0 OR ("lengthMm" > 0 AND "widthMm" > 0)))
    OR
    ("category" = 'LINEAR' AND "sectionId" IS NOT NULL AND "lengthMm" > 0
       AND "thicknessMm" IS NULL AND "widthMm" IS NULL AND "areaM2" IS NULL), false));
