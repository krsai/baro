CREATE TABLE IF NOT EXISTS "MaterialVariantUnitChange" (
 "orgId" integer NOT NULL REFERENCES "Organization"(id),
 "oldVariantId" text NOT NULL,
 "newVariantId" text NOT NULL,
 "sourceRevision" integer NOT NULL CHECK ("sourceRevision">0),
 "actorId" integer NOT NULL,
 "clientKey" text NOT NULL,
 "requestHash" text NOT NULL CHECK ("requestHash" ~ '^[a-f0-9]{64}$'),
 "sourceSnapshot" jsonb NOT NULL,
 "createdAt" timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY("orgId","oldVariantId"),
 UNIQUE("orgId","newVariantId"), UNIQUE("orgId","clientKey"),
 CHECK("oldVariantId"<>"newVariantId"),
 FOREIGN KEY("orgId","oldVariantId") REFERENCES "InventoryVariant"("orgId",id) ON DELETE RESTRICT,
 FOREIGN KEY("orgId","newVariantId") REFERENCES "InventoryVariant"("orgId",id) ON DELETE RESTRICT,
 FOREIGN KEY("actorId","orgId") REFERENCES "Employee"(id,"orgId")
);
CREATE OR REPLACE FUNCTION baro_variant_attribute_correction(old_row jsonb,new_row jsonb)
RETURNS boolean LANGUAGE plpgsql STABLE AS $$
DECLARE actor integer; settings jsonb; color_data jsonb; BEGIN
 actor:=nullif(current_setting('baro.variant_actor',true),'')::integer;
 IF NOT EXISTS(SELECT 1 FROM "Employee" e JOIN "Organization" o ON o.id=e."orgId" WHERE e.id=actor
  AND e."orgId"=(old_row->>'orgId')::integer AND e.status='ACTIVE'
  AND e."orgRole" IN ('ADMIN','OPERATOR','ACCOUNTANT') AND o."isActive") THEN RETURN false; END IF;
 IF (new_row->>'revision')::integer<>(old_row->>'revision')::integer+1 OR new_row->>'managed'<>'true'
  OR new_row->>'identity' !~ '^[a-f0-9]{64}$' THEN RETURN false; END IF;
 IF current_setting('baro.variant_unit_retire',true)=old_row->>'id' THEN
  RETURN (new_row-ARRAY['identity','revision','managed'])=(old_row-ARRAY['identity','revision','managed'])
   AND new_row->>'identity'<>old_row->>'identity';
 END IF;
 IF current_setting('baro.variant_attribute_correction',true) IS DISTINCT FROM old_row->>'id' THEN RETURN false; END IF;
 IF (new_row-ARRAY['typeId','colorId','attributes','identity','revision','managed']) IS DISTINCT FROM (old_row-ARRAY['typeId','colorId','attributes','identity','revision','managed'])
  OR ((new_row->'attributes')-ARRAY['type','color']) IS DISTINCT FROM ((old_row->'attributes')-ARRAY['type','color'])
  OR new_row->'attributes'->'type'->>'id' IS DISTINCT FROM new_row->>'typeId'
  OR new_row->'attributes'->'color'->>'id' IS DISTINCT FROM new_row->>'colorId' THEN RETURN false; END IF;
 SELECT "materialSettings"||jsonb_build_object('legacyAttributeInputs',"attributeInputs") INTO settings FROM "TransactionCodeBase" WHERE id=(old_row->>'baseId')::integer;
 IF new_row->'typeId' IS DISTINCT FROM old_row->'typeId' THEN
  IF coalesce(settings->'masterInputs'->>'type',settings->'legacyAttributeInputs'->>'type','HIDDEN')='HIDDEN' THEN RETURN false; END IF;
  IF new_row->>'typeId' IS NULL THEN
   IF coalesce(settings->'masterInputs'->>'type',settings->'legacyAttributeInputs'->>'type')='REQUIRED' THEN RETURN false; END IF;
  ELSIF NOT EXISTS(SELECT 1 FROM "CodeItemType" t WHERE t.id=(new_row->>'typeId')::integer
   AND t."orgId"=(old_row->>'orgId')::integer AND t."baseId"=(old_row->>'baseId')::integer
   AND t."nameEn" IS NOT DISTINCT FROM new_row->'attributes'->'type'->>'nameEn'
   AND t."nameKo" IS NOT DISTINCT FROM new_row->'attributes'->'type'->>'nameKo'
   AND t."nameVi" IS NOT DISTINCT FROM new_row->'attributes'->'type'->>'nameVi') THEN RETURN false; END IF;
 END IF;
 IF new_row->'colorId' IS DISTINCT FROM old_row->'colorId' THEN
  IF coalesce(settings->'masterInputs'->>'color',settings->>'colorInput','HIDDEN')='HIDDEN' THEN RETURN false; END IF;
  IF new_row->>'colorId' IS NULL THEN
   IF coalesce(settings->'masterInputs'->>'color',settings->>'colorInput')='REQUIRED' THEN RETURN false; END IF;
  ELSE
   SELECT to_jsonb(c) INTO color_data FROM "AttrColor" c WHERE c.id=(new_row->>'colorId')::integer;
   IF color_data IS NULL OR color_data IS DISTINCT FROM new_row->'attributes'->'color' THEN RETURN false; END IF;
  END IF;
 END IF;
 RETURN true;
END $$;
DO $$ DECLARE fn text; definition text; BEGIN
 FOREACH fn IN ARRAY ARRAY['baro_inventory_variant_management_guard','baro_expense_variant_guard'] LOOP
  SELECT pg_get_functiondef(to_regprocedure(fn||'()')) INTO definition;
  IF definition IS NULL THEN RAISE EXCEPTION 'VARIANT_CORRECTION_GUARD_MISSING'; END IF;
  IF position('baro_variant_attribute_correction' in definition)=0 THEN
   definition:=regexp_replace(definition,'BEGIN',
    'BEGIN IF TG_TABLE_NAME=''InventoryVariant'' AND TG_OP=''UPDATE'' THEN IF baro_variant_attribute_correction(to_jsonb(OLD),to_jsonb(NEW)) THEN RETURN NEW; END IF; END IF;','i');
   EXECUTE definition;
  END IF;
 END LOOP;
END $$;
CREATE OR REPLACE FUNCTION baro_material_variant_unit_change_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE source "InventoryVariant"; target "InventoryVariant"; BEGIN
 IF TG_OP<>'INSERT' THEN RAISE EXCEPTION 'MATERIAL_UNIT_CHANGE_IMMUTABLE'; END IF;
 IF nullif(current_setting('baro.variant_actor',true),'')::integer IS DISTINCT FROM NEW."actorId"
  OR NOT EXISTS(SELECT 1 FROM "Employee" e WHERE e.id=NEW."actorId" AND e."orgId"=NEW."orgId" AND e.status='ACTIVE'
   AND e."orgRole" IN ('ADMIN','OPERATOR','ACCOUNTANT')) THEN RAISE EXCEPTION 'ACTIVE_EMPLOYEE_REQUIRED'; END IF;
 SELECT * INTO source FROM "InventoryVariant" WHERE id=NEW."oldVariantId" AND "orgId"=NEW."orgId";
 SELECT * INTO target FROM "InventoryVariant" WHERE id=NEW."newVariantId" AND "orgId"=NEW."orgId";
 IF source.id IS NULL OR target.id IS NULL OR source."baseId"<>target."baseId" OR source."ownerId"<>target."ownerId"
  OR source.revision<>NEW."sourceRevision"+1 OR target.revision<>1 OR NOT target.managed
  OR source."masterId"=target."masterId"
  OR NOT EXISTS(SELECT 1 FROM "MaterialItem" a JOIN "MaterialItem" b ON b.id=target."masterId" AND b."orgId"=NEW."orgId"
   WHERE a.id=source."masterId" AND a."orgId"=NEW."orgId" AND a."unitId"<>b."unitId")
  OR NOT EXISTS(SELECT 1 FROM "InventoryVariantEvent" e WHERE e."orgId"=NEW."orgId" AND e."originalId"=source.id
   AND e.revision=source.revision AND e."actorId"=NEW."actorId" AND e."beforeSnapshot"=NEW."sourceSnapshot"
   AND e."afterSnapshot"=to_jsonb(source)) THEN RAISE EXCEPTION 'INVALID_MATERIAL_UNIT_CHANGE'; END IF;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS "MaterialVariantUnitChange_guard" ON "MaterialVariantUnitChange";
CREATE TRIGGER "MaterialVariantUnitChange_guard" BEFORE INSERT OR UPDATE OR DELETE ON "MaterialVariantUnitChange"
FOR EACH ROW EXECUTE FUNCTION baro_material_variant_unit_change_guard();
CREATE OR REPLACE FUNCTION baro_material_unit_retirement_receipt_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF NOT EXISTS(SELECT 1 FROM "MaterialVariantUnitChange" c WHERE c."orgId"=OLD."orgId" AND c."oldVariantId"=OLD.id
  AND c."sourceRevision"=OLD.revision AND c."sourceSnapshot"=to_jsonb(OLD))
 THEN RAISE EXCEPTION 'MATERIAL_UNIT_CHANGE_RECEIPT_REQUIRED'; END IF;
 RETURN NULL;
END $$;
DROP TRIGGER IF EXISTS "InventoryVariant_unit_retirement_receipt" ON "InventoryVariant";
CREATE CONSTRAINT TRIGGER "InventoryVariant_unit_retirement_receipt" AFTER UPDATE ON "InventoryVariant"
DEFERRABLE INITIALLY DEFERRED FOR EACH ROW
WHEN (OLD.identity IS DISTINCT FROM NEW.identity AND OLD.attributes=NEW.attributes AND OLD."masterId"=NEW."masterId")
EXECUTE FUNCTION baro_material_unit_retirement_receipt_guard();
DROP TRIGGER IF EXISTS "MaterialVariantUnitChange_record_usage_track" ON "MaterialVariantUnitChange";
CREATE TRIGGER "MaterialVariantUnitChange_record_usage_track" AFTER INSERT OR UPDATE ON "MaterialVariantUnitChange"
FOR EACH ROW EXECUTE FUNCTION baro_record_usage_track();
CREATE OR REPLACE FUNCTION baro_material_variant_color_unit_ready() RETURNS boolean LANGUAGE sql IMMUTABLE AS $$ SELECT true $$;
