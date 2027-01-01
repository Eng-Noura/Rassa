-- What was typed for a cone (method, inside / mean / outside and the sizes). The size columns stay on the mean surface.
ALTER TABLE "cone_props"
  ADD COLUMN "entryMethod" TEXT,
  ADD COLUMN "entryBasis" "DiameterBasis",
  ADD COLUMN "entryD1Mm" DECIMAL(12,3),
  ADD COLUMN "entryD2Mm" DECIMAL(12,3),
  ADD COLUMN "entryValue" DECIMAL(12,3);
