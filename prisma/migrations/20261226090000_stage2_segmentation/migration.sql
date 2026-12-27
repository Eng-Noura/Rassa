-- Stage 2: exact geometry, segmentation, optional drawing. Adds only: no column, table or row is removed.

CREATE TYPE "DiameterBasis" AS ENUM ('INSIDE', 'OUTSIDE', 'MEAN');
CREATE TYPE "SegmentationMethod" AS ENUM ('AUTO_FLAT', 'MANUAL', 'CONE_GORES', 'CONE_COURSES', 'CONE_MIXED');
CREATE TYPE "AllowanceType" AS ENUM ('NONE', 'GAP', 'OVERLAP');

ALTER TABLE "part_geometries" ADD COLUMN "exact" JSONB, ADD COLUMN "sketch" JSONB;
ALTER TABLE "cone_props" ADD COLUMN "diameterBasis" "DiameterBasis";

-- the part belongs to a project by itself; the drawing becomes optional
ALTER TABLE "takeoff_parts" ADD COLUMN "projectId" TEXT;
UPDATE "takeoff_parts" p SET "projectId" = d."projectId" FROM "takeoff_drawings" d WHERE d."id" = p."drawingId";
ALTER TABLE "takeoff_parts" ALTER COLUMN "projectId" SET NOT NULL, ALTER COLUMN "drawingId" DROP NOT NULL;

CREATE UNIQUE INDEX "takeoff_drawings_id_projectId_key" ON "takeoff_drawings"("id", "projectId");
CREATE INDEX "takeoff_parts_projectId_idx" ON "takeoff_parts"("projectId");
CREATE UNIQUE INDEX "takeoff_parts_projectId_itemNo_no_drawing_key" ON "takeoff_parts"("projectId", "itemNo") WHERE "drawingId" IS NULL;

ALTER TABLE "takeoff_parts" DROP CONSTRAINT "takeoff_parts_drawingId_fkey";
ALTER TABLE "takeoff_parts" ADD CONSTRAINT "takeoff_parts_drawingId_projectId_fkey" FOREIGN KEY ("drawingId", "projectId") REFERENCES "takeoff_drawings"("id", "projectId") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "takeoff_parts" ADD CONSTRAINT "takeoff_parts_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- The application that was running before this migration does not send projectId: take it from the drawing, so the
-- old version keeps working while the new one is being deployed (and after a roll-back).
CREATE FUNCTION "steelflow_part_project_default"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW."projectId" IS NULL THEN
    EXECUTE format('SELECT "projectId" FROM %I.takeoff_drawings WHERE id = $1', TG_TABLE_SCHEMA) INTO NEW."projectId" USING NEW."drawingId";
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER "takeoff_parts_project_default_trg" BEFORE INSERT ON "takeoff_parts" FOR EACH ROW EXECUTE FUNCTION "steelflow_part_project_default"();

ALTER TABLE "takeoff_part_trash" ALTER COLUMN "drawingId" DROP NOT NULL, ALTER COLUMN "drawingNumber" DROP NOT NULL;

CREATE TABLE "part_segmentations" (
    "id" TEXT NOT NULL,
    "partId" TEXT NOT NULL,
    "method" "SegmentationMethod" NOT NULL,
    "allowanceType" "AllowanceType" NOT NULL DEFAULT 'NONE',
    "allowanceMm" DECIMAL(8,3) NOT NULL DEFAULT 0,
    "layout" JSONB NOT NULL,
    "sourceSignature" TEXT NOT NULL,
    "outdatedAt" TIMESTAMP(3),
    "uncoveredConfirmed" BOOLEAN NOT NULL DEFAULT false,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "part_segmentations_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "part_segmentations_allowance_ck" CHECK ("allowanceMm" >= 0 AND ("allowanceType" <> 'NONE' OR "allowanceMm" = 0)),
    CONSTRAINT "part_segmentations_version_ck" CHECK ("version" >= 1)
);

CREATE TABLE "part_segments" (
    "id" TEXT NOT NULL,
    "segmentationId" TEXT NOT NULL,
    "segmentNo" INTEGER NOT NULL,
    "sheetIndex" INTEGER,
    "lengthMm" DECIMAL(12,3) NOT NULL,
    "widthMm" DECIMAL(12,3) NOT NULL,
    "finalAreaM2" DECIMAL(14,6) NOT NULL,
    "cutAreaM2" DECIMAL(14,6) NOT NULL,
    "geometry" JSONB NOT NULL,
    CONSTRAINT "part_segments_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "part_segments_values_ck" CHECK ("segmentNo" >= 1 AND "lengthMm" > 0 AND "widthMm" > 0 AND "finalAreaM2" > 0 AND "cutAreaM2" > 0)
);

CREATE UNIQUE INDEX "part_segmentations_partId_key" ON "part_segmentations"("partId");
CREATE UNIQUE INDEX "part_segments_segmentationId_segmentNo_key" ON "part_segments"("segmentationId", "segmentNo");
ALTER TABLE "part_segmentations" ADD CONSTRAINT "part_segmentations_partId_fkey" FOREIGN KEY ("partId") REFERENCES "takeoff_parts"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "part_segments" ADD CONSTRAINT "part_segments_segmentationId_fkey" FOREIGN KEY ("segmentationId") REFERENCES "part_segmentations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
