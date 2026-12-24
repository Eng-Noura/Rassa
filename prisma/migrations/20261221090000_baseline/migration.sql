-- SteelFlow baseline migration — the complete schema of prisma/schema.prisma, for a database that does not exist yet.
--
--   • Part 1 (up to "CHECK constraints"): DDL rendered by Prisma itself (prisma migrate diff --from-empty --to-schema-datamodel).
--   • Part 2: CHECK constraints and constraint triggers from prisma/baseline/constraints.sql (Prisma cannot express them).
--
-- It contains NO destructive statement (no DROP, TRUNCATE or DELETE). Run against a database that already has tables it
-- fails on the first CREATE and changes nothing (the whole file is one transaction); Prisma itself also refuses to deploy
-- to a non-empty database that has no migration history (P3005). The history that existed before this baseline is kept,
-- byte for byte, in prisma/migrations-archive/ (see docs/architecture/phase1-migration-workflow.md).
--
-- Regenerate: node prisma/baseline/build-baseline.mjs     Verify: node prisma/baseline/build-baseline.mjs --check

-- CreateEnum
CREATE TYPE "Role" AS ENUM ('ADMIN', 'MANAGER', 'ENGINEER', 'VIEWER');

-- CreateEnum
CREATE TYPE "ProjectStage" AS ENUM ('TENDERING', 'EXECUTION');

-- CreateEnum
CREATE TYPE "ProjectStatus" AS ENUM ('UNDER_STUDY', 'SUBMITTED', 'APOLOGIZED', 'CANCELLED', 'IN_PROGRESS', 'ON_HOLD', 'COMPLETED', 'ARCHIVED');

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
CREATE TYPE "GrainDirection" AS ENUM ('ALONG_LENGTH', 'ALONG_WIDTH');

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

-- CreateTable
CREATE TABLE "users" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "password" TEXT NOT NULL,
    "role" "Role" NOT NULL DEFAULT 'VIEWER',
    "department" TEXT,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "customers" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "contact" TEXT,
    "email" TEXT,
    "phone" TEXT,
    "address" TEXT,
    "taxNumber" TEXT,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "customers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "projects" (
    "id" TEXT NOT NULL,
    "number" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "stage" "ProjectStage" NOT NULL DEFAULT 'TENDERING',
    "status" "ProjectStatus" NOT NULL DEFAULT 'UNDER_STUDY',
    "revision" TEXT NOT NULL DEFAULT 'Rev. 00',
    "dueDate" TIMESTAMP(3),
    "startDate" TIMESTAMP(3),
    "endDate" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "executionBudget" JSONB,
    "executionStartedAt" TIMESTAMP(3),
    "productionWbsId" TEXT,
    "customerId" TEXT NOT NULL,
    "createdById" TEXT NOT NULL,

    CONSTRAINT "projects_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "takeoff_drawings" (
    "id" TEXT NOT NULL,
    "drawingNumber" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "weightFromDwg" DOUBLE PRECISION,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "projectId" TEXT NOT NULL,

    CONSTRAINT "takeoff_drawings_pkey" PRIMARY KEY ("id")
);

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
    "grainDirection" "GrainDirection",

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
    "extentXMm" DECIMAL(12,3) NOT NULL,
    "extentYMm" DECIMAL(12,3) NOT NULL,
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
    "grainDirection" "GrainDirection",
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "resultId" TEXT NOT NULL,
    "gradeId" TEXT,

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
CREATE TABLE "takeoff_part_trash" (
    "id" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "drawingId" TEXT NOT NULL,
    "drawingNumber" TEXT NOT NULL,
    "partId" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "snapshot" JSONB NOT NULL,
    "deletedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deletedById" TEXT,

    CONSTRAINT "takeoff_part_trash_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "takeoff_undo" (
    "id" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "changes" JSONB NOT NULL,
    "state" TEXT NOT NULL DEFAULT 'done',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "takeoff_undo_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "project_locks" (
    "id" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "acquiredAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastBeatAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastWriteAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "coEditors" TEXT[] DEFAULT ARRAY[]::TEXT[],

    CONSTRAINT "project_locks_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "project_viewers" (
    "id" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "lastSeenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "project_viewers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "nesting_presence" (
    "id" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "lastSeenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastEditAt" TIMESTAMP(3),

    CONSTRAINT "nesting_presence_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "part_groups" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "dwgNo" TEXT,
    "qty" INTEGER NOT NULL DEFAULT 1,
    "remark" TEXT,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "projectId" TEXT NOT NULL,
    "parentId" TEXT,

    CONSTRAINT "part_groups_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "work_order_groups" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "dueDate" TIMESTAMP(3),
    "remark" TEXT,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "projectId" TEXT NOT NULL,

    CONSTRAINT "work_order_groups_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "scope_items" (
    "id" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "projectId" TEXT NOT NULL,
    "createdById" TEXT NOT NULL,

    CONSTRAINT "scope_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "activity_logs" (
    "id" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "entity" TEXT NOT NULL,
    "entityId" TEXT,
    "detail" TEXT,
    "timestamp" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "projectId" TEXT,
    "userId" TEXT NOT NULL,

    CONSTRAINT "activity_logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "project_estimates" (
    "id" TEXT NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'EGP',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "materialDone" BOOLEAN NOT NULL DEFAULT false,
    "manufacturingDone" BOOLEAN NOT NULL DEFAULT false,
    "projectCostDone" BOOLEAN NOT NULL DEFAULT false,
    "scrapUsedLaterPct" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "scrapUsedLaterPrice" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "scrapSellPrice" DOUBLE PRECISION NOT NULL DEFAULT 15,
    "creditRecoveredScrap" BOOLEAN NOT NULL DEFAULT false,
    "profitMode" TEXT NOT NULL DEFAULT 'MARKUP_ON_COST',
    "profitValue" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "insuranceMode" TEXT NOT NULL DEFAULT 'FIXED',
    "insuranceValue" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "taxPct" DOUBLE PRECISION NOT NULL DEFAULT 14,
    "paymentTerms" TEXT,
    "offerValidityDays" INTEGER NOT NULL DEFAULT 30,
    "deliveryDays" INTEGER,
    "exclusions" TEXT,
    "commercialNotes" TEXT,
    "discountMode" TEXT NOT NULL DEFAULT 'NONE',
    "discountValue" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "discountTiming" TEXT NOT NULL DEFAULT 'BEFORE_TAX',
    "otherChargesLabel" TEXT,
    "otherChargesValue" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "otherChargesTaxable" BOOLEAN NOT NULL DEFAULT true,
    "targetSalePrice" DOUBLE PRECISION,
    "advancePct" DOUBLE PRECISION,
    "milestones" TEXT,
    "warrantyMonths" INTEGER,
    "allocationBasis" TEXT NOT NULL DEFAULT 'WEIGHT',
    "sheetNumber" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "calculatedAt" TIMESTAMP(3),
    "approvedAt" TIMESTAMP(3),
    "approvedById" TEXT,
    "createdById" TEXT NOT NULL,
    "updatedById" TEXT,
    "projectId" TEXT NOT NULL,

    CONSTRAINT "project_estimates_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "estimate_materials" (
    "id" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "sourceRef" TEXT,
    "name" TEXT NOT NULL,
    "grade" TEXT,
    "thicknessMm" DOUBLE PRECISION,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "requiredKg" DOUBLE PRECISION,
    "purchasedKg" DOUBLE PRECISION NOT NULL,
    "unitPrice" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "sourceRequiredKg" DOUBLE PRECISION,
    "sourcePurchasedKg" DOUBLE PRECISION,
    "suggestedUnitPrice" DOUBLE PRECISION,
    "suggestedPriceSource" TEXT,
    "sourceMissing" BOOLEAN NOT NULL DEFAULT false,
    "materialType" TEXT,
    "dimensions" TEXT,
    "unit" TEXT NOT NULL DEFAULT 'KG',
    "netKg" DOUBLE PRECISION,
    "priceSource" TEXT NOT NULL DEFAULT 'MANUAL',
    "priceOptions" JSONB,
    "notes" TEXT,
    "itemId" TEXT,
    "estimateId" TEXT NOT NULL,

    CONSTRAINT "estimate_materials_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "estimate_items" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "manualWeightKg" DOUBLE PRECISION,
    "manualPieces" INTEGER,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "estimateId" TEXT NOT NULL,
    "scopeItemId" TEXT,
    "notes" TEXT,

    CONSTRAINT "estimate_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "estimate_operations" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "costType" TEXT NOT NULL,
    "unit" TEXT NOT NULL DEFAULT '',
    "rate" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "quantity" DOUBLE PRECISION,
    "percentBase" TEXT,
    "selected" BOOLEAN NOT NULL DEFAULT false,
    "source" TEXT NOT NULL DEFAULT 'DEFAULT',
    "description" TEXT,
    "notes" TEXT,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "itemId" TEXT NOT NULL,

    CONSTRAINT "estimate_operations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "estimate_subcontracts" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "company" TEXT,
    "unit" TEXT NOT NULL DEFAULT 'lot',
    "quantity" DOUBLE PRECISION NOT NULL DEFAULT 1,
    "unitPrice" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "notes" TEXT,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "description" TEXT,
    "costType" TEXT NOT NULL DEFAULT 'PER_UNIT',
    "percentBase" TEXT,
    "selected" BOOLEAN NOT NULL DEFAULT true,
    "itemId" TEXT,
    "estimateId" TEXT NOT NULL,

    CONSTRAINT "estimate_subcontracts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "estimate_project_costs" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "method" TEXT NOT NULL,
    "unit" TEXT NOT NULL DEFAULT '',
    "quantity" DOUBLE PRECISION,
    "rate" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "percentBase" TEXT,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "source" TEXT NOT NULL DEFAULT 'DEFAULT',
    "category" TEXT NOT NULL DEFAULT '',
    "notes" TEXT,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "itemId" TEXT,
    "estimateId" TEXT NOT NULL,

    CONSTRAINT "estimate_project_costs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "estimate_snapshots" (
    "id" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "kind" TEXT NOT NULL,
    "inputs" JSONB NOT NULL,
    "result" JSONB NOT NULL,
    "costTotal" DECIMAL(18,2) NOT NULL,
    "finalPrice" DECIMAL(18,2) NOT NULL,
    "note" TEXT,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "estimateId" TEXT NOT NULL,

    CONSTRAINT "estimate_snapshots_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "estimate_audit" (
    "id" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "summary" TEXT NOT NULL,
    "changes" JSONB,
    "version" INTEGER NOT NULL DEFAULT 1,
    "userId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "estimateId" TEXT NOT NULL,

    CONSTRAINT "estimate_audit_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "estimate_templates" (
    "id" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "data" JSONB NOT NULL,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "estimate_templates_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "users_email_key" ON "users"("email");

-- CreateIndex
CREATE UNIQUE INDEX "customers_code_key" ON "customers"("code");

-- CreateIndex
CREATE UNIQUE INDEX "projects_number_key" ON "projects"("number");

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
CREATE INDEX "takeoff_part_trash_projectId_deletedAt_idx" ON "takeoff_part_trash"("projectId", "deletedAt");

-- CreateIndex
CREATE INDEX "takeoff_undo_projectId_userId_createdAt_idx" ON "takeoff_undo"("projectId", "userId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "project_locks_projectId_key" ON "project_locks"("projectId");

-- CreateIndex
CREATE INDEX "project_viewers_projectId_lastSeenAt_idx" ON "project_viewers"("projectId", "lastSeenAt");

-- CreateIndex
CREATE UNIQUE INDEX "project_viewers_projectId_userId_key" ON "project_viewers"("projectId", "userId");

-- CreateIndex
CREATE INDEX "nesting_presence_projectId_kind_lastSeenAt_idx" ON "nesting_presence"("projectId", "kind", "lastSeenAt");

-- CreateIndex
CREATE UNIQUE INDEX "nesting_presence_projectId_kind_userId_key" ON "nesting_presence"("projectId", "kind", "userId");

-- CreateIndex
CREATE INDEX "part_groups_projectId_sortOrder_idx" ON "part_groups"("projectId", "sortOrder");

-- CreateIndex
CREATE UNIQUE INDEX "part_groups_projectId_code_key" ON "part_groups"("projectId", "code");

-- CreateIndex
CREATE INDEX "work_order_groups_projectId_sortOrder_idx" ON "work_order_groups"("projectId", "sortOrder");

-- CreateIndex
CREATE UNIQUE INDEX "work_order_groups_projectId_code_key" ON "work_order_groups"("projectId", "code");

-- CreateIndex
CREATE INDEX "activity_logs_projectId_timestamp_idx" ON "activity_logs"("projectId", "timestamp");

-- CreateIndex
CREATE INDEX "activity_logs_entityId_idx" ON "activity_logs"("entityId");

-- CreateIndex
CREATE UNIQUE INDEX "project_estimates_projectId_key" ON "project_estimates"("projectId");

-- CreateIndex
CREATE INDEX "estimate_materials_itemId_idx" ON "estimate_materials"("itemId");

-- CreateIndex
CREATE INDEX "estimate_materials_estimateId_sortOrder_idx" ON "estimate_materials"("estimateId", "sortOrder");

-- CreateIndex
CREATE UNIQUE INDEX "estimate_materials_estimateId_sourceRef_key" ON "estimate_materials"("estimateId", "sourceRef");

-- CreateIndex
CREATE INDEX "estimate_items_estimateId_sortOrder_idx" ON "estimate_items"("estimateId", "sortOrder");

-- CreateIndex
CREATE UNIQUE INDEX "estimate_items_estimateId_scopeItemId_key" ON "estimate_items"("estimateId", "scopeItemId");

-- CreateIndex
CREATE INDEX "estimate_operations_itemId_sortOrder_idx" ON "estimate_operations"("itemId", "sortOrder");

-- CreateIndex
CREATE INDEX "estimate_subcontracts_estimateId_sortOrder_idx" ON "estimate_subcontracts"("estimateId", "sortOrder");

-- CreateIndex
CREATE INDEX "estimate_subcontracts_itemId_idx" ON "estimate_subcontracts"("itemId");

-- CreateIndex
CREATE INDEX "estimate_project_costs_estimateId_sortOrder_idx" ON "estimate_project_costs"("estimateId", "sortOrder");

-- CreateIndex
CREATE INDEX "estimate_snapshots_estimateId_version_createdAt_idx" ON "estimate_snapshots"("estimateId", "version", "createdAt");

-- CreateIndex
CREATE INDEX "estimate_audit_estimateId_createdAt_idx" ON "estimate_audit"("estimateId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "estimate_templates_kind_name_key" ON "estimate_templates"("kind", "name");

-- AddForeignKey
ALTER TABLE "projects" ADD CONSTRAINT "projects_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "customers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "projects" ADD CONSTRAINT "projects_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "takeoff_drawings" ADD CONSTRAINT "takeoff_drawings_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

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
ALTER TABLE "nesting_cuts" ADD CONSTRAINT "nesting_cuts_resultId_workspaceId_fkey" FOREIGN KEY ("resultId", "workspaceId") REFERENCES "nesting_results"("id", "workspaceId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "nesting_cuts" ADD CONSTRAINT "nesting_cuts_barId_resultId_fkey" FOREIGN KEY ("barId", "resultId") REFERENCES "nesting_bars"("id", "resultId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "nesting_cuts" ADD CONSTRAINT "nesting_cuts_itemId_workspaceId_fkey" FOREIGN KEY ("itemId", "workspaceId") REFERENCES "nesting_items"("id", "workspaceId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "takeoff_part_trash" ADD CONSTRAINT "takeoff_part_trash_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "takeoff_undo" ADD CONSTRAINT "takeoff_undo_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "project_locks" ADD CONSTRAINT "project_locks_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "nesting_presence" ADD CONSTRAINT "nesting_presence_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "part_groups" ADD CONSTRAINT "part_groups_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "part_groups" ADD CONSTRAINT "part_groups_parentId_fkey" FOREIGN KEY ("parentId") REFERENCES "part_groups"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "work_order_groups" ADD CONSTRAINT "work_order_groups_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "scope_items" ADD CONSTRAINT "scope_items_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "scope_items" ADD CONSTRAINT "scope_items_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "activity_logs" ADD CONSTRAINT "activity_logs_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "project_estimates" ADD CONSTRAINT "project_estimates_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "estimate_materials" ADD CONSTRAINT "estimate_materials_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "estimate_items"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "estimate_materials" ADD CONSTRAINT "estimate_materials_estimateId_fkey" FOREIGN KEY ("estimateId") REFERENCES "project_estimates"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "estimate_items" ADD CONSTRAINT "estimate_items_estimateId_fkey" FOREIGN KEY ("estimateId") REFERENCES "project_estimates"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "estimate_items" ADD CONSTRAINT "estimate_items_scopeItemId_fkey" FOREIGN KEY ("scopeItemId") REFERENCES "scope_items"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "estimate_operations" ADD CONSTRAINT "estimate_operations_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "estimate_items"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "estimate_subcontracts" ADD CONSTRAINT "estimate_subcontracts_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "estimate_items"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "estimate_subcontracts" ADD CONSTRAINT "estimate_subcontracts_estimateId_fkey" FOREIGN KEY ("estimateId") REFERENCES "project_estimates"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "estimate_project_costs" ADD CONSTRAINT "estimate_project_costs_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "estimate_items"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "estimate_project_costs" ADD CONSTRAINT "estimate_project_costs_estimateId_fkey" FOREIGN KEY ("estimateId") REFERENCES "project_estimates"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "estimate_snapshots" ADD CONSTRAINT "estimate_snapshots_estimateId_fkey" FOREIGN KEY ("estimateId") REFERENCES "project_estimates"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "estimate_audit" ADD CONSTRAINT "estimate_audit_estimateId_fkey" FOREIGN KEY ("estimateId") REFERENCES "project_estimates"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- ===== CHECK constraints and constraint triggers (hand written — Prisma cannot express them, and `prisma migrate diff` ignores them) =====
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
  -- extents are along the outline's OWN axes (source orientation preserved): no ordering between X and Y
  ADD CONSTRAINT "part_geometries_extent_ck" CHECK ("extentXMm" > 0 AND "extentYMm" > 0),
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

-- ---- plate canonical size <-> outline extents ------------------------------------------------------------------------
-- A plate's lengthMm / widthMm are its canonical size (long side / short side). When the plate also has an outline, the
-- outline's extents along its own X and Y must describe the same rectangle: max(extentX, extentY) = lengthMm and
-- min(extentX, extentY) = widthMm. The check is DEFERRED to the end of the transaction so the plate row and its geometry
-- can be written in either order, and it runs when EITHER row changes — editing a plate's size without updating (or
-- removing) its outline is rejected instead of leaving a stale outline behind.
CREATE FUNCTION "steelflow_plate_geometry_check"() RETURNS trigger LANGUAGE plpgsql AS $fn$
DECLARE
  l numeric; w numeric; ex numeric; ey numeric;
BEGIN
  SELECT p."lengthMm", p."widthMm", g."extentXMm", g."extentYMm"
    INTO l, w, ex, ey
    FROM "plate_props" p
    JOIN "part_geometries" g ON g."partId" = p."partId"
   WHERE p."partId" = NEW."partId";
  IF FOUND AND (GREATEST(ex, ey) <> l OR LEAST(ex, ey) <> w) THEN
    RAISE EXCEPTION 'plate %: canonical size % x % does not match its outline extents % (X) x % (Y)', NEW."partId", l, w, ex, ey
      USING ERRCODE = '23514', CONSTRAINT = 'plate_geometry_extents_ck';
  END IF;
  RETURN NULL;
END
$fn$;

CREATE CONSTRAINT TRIGGER "plate_props_geometry_extents_trg"
  AFTER INSERT OR UPDATE ON "plate_props"
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION "steelflow_plate_geometry_check"();

CREATE CONSTRAINT TRIGGER "part_geometries_plate_extents_trg"
  AFTER INSERT OR UPDATE ON "part_geometries"
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION "steelflow_plate_geometry_check"();

-- ---- the one scalar list: a required list is NOT NULL ---------------------------------------------------------------
-- project_locks.coEditors is `String[] @default([])` (a required list). Prisma's own DDL renders list columns nullable; the
-- project's original migration history created this column NOT NULL, so every existing database has it NOT NULL. A required
-- list must never hold NULL, so the baseline restores that constraint. (Found by the schema parity test, which compares
-- nullability with the schema: see docs/architecture/phase1-finalization-report.md.)
ALTER TABLE "project_locks" ALTER COLUMN "coEditors" SET NOT NULL;
