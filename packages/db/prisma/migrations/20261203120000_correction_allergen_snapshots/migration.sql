-- Existing nutrition-only rows remain SQL NULL; no backfill or status change.
ALTER TABLE "food_nutrition_corrections"
  ADD COLUMN "originalAllergens" JSONB,
  ADD COLUMN "proposedAllergens" JSONB;

-- SQL NULL means no allergen correction. JSON null is not a valid proposal.
ALTER TABLE "food_nutrition_corrections"
  ADD CONSTRAINT "correction_proposed_allergens_object"
  CHECK ("proposedAllergens" IS NULL OR jsonb_typeof("proposedAllergens") = 'object');
