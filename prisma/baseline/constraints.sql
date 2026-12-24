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
