-- New winding definitions carry an explicit length per unit. Historical records are not backfilled.
CREATE OR REPLACE FUNCTION baro_winding_spec_valid(spec jsonb) RETURNS boolean LANGUAGE sql IMMUTABLE AS $$
 SELECT coalesce(jsonb_typeof(spec)='object' AND (SELECT count(*)=1 FROM jsonb_object_keys(CASE WHEN jsonb_typeof(spec)='object' THEN spec ELSE '{}'::jsonb END))
 AND jsonb_typeof(spec->'lengthMeters')='string' AND spec->>'lengthMeters' ~ '^[0-9]{1,12}(\.[0-9]{1,4})?$'
 AND CASE WHEN spec->>'lengthMeters' ~ '^[0-9]{1,12}(\.[0-9]{1,4})?$' THEN (spec->>'lengthMeters')::numeric>0 ELSE false END,false)
$$;
CREATE OR REPLACE FUNCTION baro_material_winding_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE winding_unit boolean; spec jsonb; before_spec jsonb; BEGIN
 IF TG_TABLE_NAME='InventoryVariant' THEN
  SELECT ('WINDING'=ANY(u.categories) OR lower(u.code)='cone') INTO winding_unit FROM "MaterialItem" i JOIN "ExpenseUnit" u ON u.id=i."unitId" WHERE i.id=NEW."masterId" AND i."orgId"=NEW."orgId";
  spec:=NEW.attributes->'winding';
  IF TG_OP='UPDATE' THEN
   before_spec:=OLD.attributes->'winding';
   IF spec IS DISTINCT FROM before_spec AND (
    EXISTS(SELECT 1 FROM "InventoryMovement" WHERE "orgId"=OLD."orgId" AND "variantId"=OLD.id)
    OR EXISTS(SELECT 1 FROM "InventoryStockItem" WHERE "orgId"=OLD."orgId" AND ("variantId"=OLD.id OR "definitionId"=OLD.id))
    OR EXISTS(SELECT 1 FROM "PartnerTransactionCost" WHERE "orgId"=OLD."orgId" AND "materialVariantId"=OLD.id)
    OR EXISTS(SELECT 1 FROM "BankLedgerEntry" WHERE "orgId"=OLD."orgId" AND "materialVariantId"=OLD.id)
    OR EXISTS(SELECT 1 FROM "InvoiceGeneralLine" WHERE "sellerOrgId"=OLD."orgId" AND "materialVariantId"=OLD.id)
    OR EXISTS(SELECT 1 FROM "MaterialRegistrationRequest" WHERE "orgId"=OLD."orgId" AND "resultVariantId"=OLD.id)
   ) THEN RAISE EXCEPTION 'VARIANT_IN_USE'; END IF;
   -- Editing unrelated fields never invents a length for a historical definition.
   IF spec IS NOT DISTINCT FROM before_spec THEN RETURN NEW; END IF;
  END IF;
  IF winding_unit AND NOT baro_winding_spec_valid(spec) THEN RAISE EXCEPTION 'WINDING_SPEC_REQUIRED'; END IF;
  IF spec IS NOT NULL AND (NOT coalesce(winding_unit,false) OR NOT baro_winding_spec_valid(spec)) THEN RAISE EXCEPTION 'INVALID_WINDING_SPEC'; END IF;
 ELSE
  SELECT ('WINDING'=ANY(u.categories) OR lower(u.code)='cone'),v.attributes->'winding' INTO winding_unit,spec FROM "InventoryVariant" v JOIN "MaterialItem" i ON i.id=v."masterId" AND i."orgId"=v."orgId" JOIN "ExpenseUnit" u ON u.id=i."unitId" WHERE v.id=NEW."variantId" AND v."orgId"=NEW."orgId";
  IF winding_unit AND NOT baro_winding_spec_valid(spec) THEN RAISE EXCEPTION 'WINDING_SPEC_REQUIRED'; END IF;
  IF spec IS NOT NULL AND NEW."expenseItemId" IS NOT NULL AND NOT EXISTS(SELECT 1 FROM "PartnerTransactionCost" c WHERE c.id=NEW."expenseItemId" AND c."orgId"=NEW."orgId" AND c."materialItemSnapshot"->'winding'=spec) THEN RAISE EXCEPTION 'INVALID_INVENTORY_PURCHASE'; END IF;
 END IF;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS "InventoryVariant_winding_guard" ON "InventoryVariant";
CREATE TRIGGER "InventoryVariant_winding_guard" BEFORE INSERT OR UPDATE ON "InventoryVariant" FOR EACH ROW EXECUTE FUNCTION baro_material_winding_guard();
DROP TRIGGER IF EXISTS "InventoryMovement_winding_guard" ON "InventoryMovement";
CREATE TRIGGER "InventoryMovement_winding_guard" BEFORE INSERT ON "InventoryMovement" FOR EACH ROW EXECUTE FUNCTION baro_material_winding_guard();

-- Extend the actual financial snapshot validator; retain all existing company, FK and payment guards.
DO $$ DECLARE definition text; old_fragment text; new_fragment text; BEGIN
 definition:=pg_get_functiondef('baro_material_selection_guard()'::regprocedure);
 old_fragment:=$fragment$'details',coalesce(variant.attributes->'dimensions','{}'::jsonb));$fragment$;
 new_fragment:=$fragment$'details',coalesce(variant.attributes->'dimensions','{}'::jsonb)) || CASE WHEN variant.attributes ? 'winding' THEN jsonb_build_object('winding',variant.attributes->'winding') ELSE '{}'::jsonb END;$fragment$;
 IF position(old_fragment in definition)>0 THEN EXECUTE replace(definition,old_fragment,new_fragment);
 ELSIF position(new_fragment in definition)=0 THEN RAISE EXCEPTION 'MATERIAL_WINDING_SNAPSHOT_GUARD_MISSING'; END IF;
END $$;
CREATE OR REPLACE FUNCTION baro_material_winding_specs_ready() RETURNS boolean LANGUAGE sql IMMUTABLE AS $$ SELECT true $$;
