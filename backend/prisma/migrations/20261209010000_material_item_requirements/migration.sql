-- Enforce the shared catalogue on new reusable items without rewriting legacy
-- definitions, stock-color links, financial snapshots or existing quantities.
CREATE OR REPLACE FUNCTION baro_material_item_requirements_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE settings jsonb; type_mode text; color_mode text; BEGIN
 SELECT b."materialSettings",coalesce(b."materialSettings"->'masterInputs'->>'type',b."attributeInputs"->>'type','HIDDEN'),
 coalesce(b."materialSettings"->'masterInputs'->>'color',b."materialSettings"->>'colorInput','HIDDEN')
 INTO settings,type_mode,color_mode FROM "TransactionCodeBase" b WHERE b.id=NEW."baseId";
 IF settings->>'enabled'='true' AND
  (NEW."ownerId" IS NULL
   OR type_mode='REQUIRED' AND NEW."typeId" IS NULL AND (TG_OP='INSERT' OR OLD."typeId" IS NOT NULL)
   OR color_mode='REQUIRED' AND NEW."colorId" IS NULL AND (TG_OP='INSERT' OR OLD."colorId" IS NOT NULL))
 THEN RAISE EXCEPTION 'VARIANT_INVALID'; END IF;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS "InventoryVariant_required_attributes" ON "InventoryVariant";
CREATE TRIGGER "InventoryVariant_required_attributes" BEFORE INSERT OR UPDATE ON "InventoryVariant"
FOR EACH ROW EXECUTE FUNCTION baro_material_item_requirements_guard();
