CREATE TABLE IF NOT EXISTS "MaterialVariantDeletion" (
 "orgId" integer NOT NULL REFERENCES "Organization"(id),
 "variantId" text NOT NULL,
 "sourceRevision" integer NOT NULL CHECK("sourceRevision">0),
 "actorId" integer NOT NULL,
 "sourceSnapshot" jsonb NOT NULL,
 "createdAt" timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY("orgId","variantId"),
 FOREIGN KEY("orgId","variantId") REFERENCES "InventoryVariant"("orgId",id) ON DELETE RESTRICT,
 FOREIGN KEY("actorId","orgId") REFERENCES "Employee"(id,"orgId")
);
-- Registration receipts, classification edits and unit corrections are not stock/financial use.
CREATE OR REPLACE FUNCTION baro_material_variant_business_used(company integer,variant text)
RETURNS boolean LANGUAGE sql STABLE AS $$
 SELECT EXISTS(SELECT 1 FROM "InventoryStockItem" WHERE "orgId"=company AND ("variantId"=variant OR "definitionId"=variant))
 OR EXISTS(SELECT 1 FROM "InventoryMovement" WHERE "orgId"=company AND "variantId"=variant)
 OR EXISTS(SELECT 1 FROM "PartnerTransactionCost" WHERE "orgId"=company AND "materialVariantId"=variant)
 OR EXISTS(SELECT 1 FROM "BankLedgerEntry" WHERE "orgId"=company AND "materialVariantId"=variant)
 OR EXISTS(SELECT 1 FROM "InvoiceGeneralLine" WHERE "sellerOrgId"=company AND "materialVariantId"=variant)
 OR EXISTS(SELECT 1 FROM "InventoryColorTransfer" WHERE "orgId"=company AND ("sourceId"=variant OR "targetId"=variant))
 OR EXISTS(SELECT 1 FROM "RecordUsage" WHERE "tableName"='InventoryVariant' AND "recordKey"->>'id'=variant
  AND "sourceTable" NOT IN ('InventoryVariantEvent','MaterialRegistrationRequest','MaterialVariantUnitChange','MaterialVariantDeletion'));
$$;
CREATE OR REPLACE FUNCTION baro_variant_deletion_correction(old_row jsonb,new_row jsonb)
RETURNS boolean LANGUAGE plpgsql STABLE AS $$
DECLARE actor integer; BEGIN
 IF current_setting('baro.variant_delete',true) IS DISTINCT FROM old_row->>'id' THEN RETURN false; END IF;
 actor:=nullif(current_setting('baro.variant_actor',true),'')::integer;
 IF NOT EXISTS(SELECT 1 FROM "Employee" e JOIN "Organization" o ON o.id=e."orgId" WHERE e.id=actor
  AND e."orgId"=(old_row->>'orgId')::integer AND e.status='ACTIVE' AND e."orgRole" IN ('ADMIN','OPERATOR','ACCOUNTANT') AND o."isActive") THEN RETURN false; END IF;
 RETURN (new_row-ARRAY['identity','revision','managed'])=(old_row-ARRAY['identity','revision','managed'])
  AND (new_row->>'revision')::integer=(old_row->>'revision')::integer+1 AND new_row->>'managed'='true'
  AND new_row->>'identity'=encode(sha256(convert_to('deleted-material:'||(old_row->>'id')||':'||(old_row->>'identity'),'UTF8')),'hex')
  AND NOT baro_material_variant_business_used((old_row->>'orgId')::integer,old_row->>'id');
END $$;
DO $$ DECLARE fn text; definition text; BEGIN
 FOREACH fn IN ARRAY ARRAY['baro_inventory_variant_management_guard','baro_expense_variant_guard'] LOOP
  SELECT pg_get_functiondef(to_regprocedure(fn||'()')) INTO definition;
  IF definition IS NULL THEN RAISE EXCEPTION 'VARIANT_CORRECTION_GUARD_MISSING'; END IF;
  IF position('baro_variant_deletion_correction' in definition)=0 THEN
   definition:=regexp_replace(definition,'BEGIN',
    'BEGIN IF TG_TABLE_NAME=''InventoryVariant'' AND TG_OP=''UPDATE'' THEN IF baro_variant_deletion_correction(to_jsonb(OLD),to_jsonb(NEW)) THEN RETURN NEW; END IF; END IF;','i');
   EXECUTE definition;
  END IF;
 END LOOP;
END $$;
CREATE OR REPLACE FUNCTION baro_material_variant_deletion_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE source "InventoryVariant"; BEGIN
 IF TG_OP<>'INSERT' THEN RAISE EXCEPTION 'MATERIAL_VARIANT_DELETION_IMMUTABLE'; END IF;
 IF nullif(current_setting('baro.variant_actor',true),'')::integer IS DISTINCT FROM NEW."actorId"
  OR NOT EXISTS(SELECT 1 FROM "Employee" e JOIN "Organization" o ON o.id=e."orgId" WHERE e.id=NEW."actorId" AND e."orgId"=NEW."orgId" AND e.status='ACTIVE' AND e."orgRole" IN ('ADMIN','OPERATOR','ACCOUNTANT') AND o."isActive") THEN RAISE EXCEPTION 'ACTIVE_EMPLOYEE_REQUIRED'; END IF;
 SELECT * INTO source FROM "InventoryVariant" WHERE "orgId"=NEW."orgId" AND id=NEW."variantId" FOR UPDATE;
 IF source.id IS NULL OR source.revision<>NEW."sourceRevision"+1
  OR baro_material_variant_business_used(NEW."orgId",NEW."variantId")
  OR NOT baro_variant_deletion_correction(NEW."sourceSnapshot",to_jsonb(source))
  OR NOT EXISTS(SELECT 1 FROM "InventoryVariantEvent" e WHERE e."orgId"=NEW."orgId" AND e."originalId"=NEW."variantId" AND e.revision=source.revision AND e."actorId"=NEW."actorId" AND e."beforeSnapshot"=NEW."sourceSnapshot" AND e."afterSnapshot"=to_jsonb(source)) THEN RAISE EXCEPTION 'INVALID_MATERIAL_VARIANT_DELETION'; END IF;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS "MaterialVariantDeletion_guard" ON "MaterialVariantDeletion";
CREATE TRIGGER "MaterialVariantDeletion_guard" BEFORE INSERT OR UPDATE OR DELETE ON "MaterialVariantDeletion" FOR EACH ROW EXECUTE FUNCTION baro_material_variant_deletion_guard();
DROP TRIGGER IF EXISTS "MaterialVariantDeletion_record_usage_track" ON "MaterialVariantDeletion";
CREATE TRIGGER "MaterialVariantDeletion_record_usage_track" AFTER INSERT OR UPDATE ON "MaterialVariantDeletion" FOR EACH ROW EXECUTE FUNCTION baro_record_usage_track();
CREATE OR REPLACE FUNCTION baro_material_unit_retirement_receipt_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF NOT EXISTS(SELECT 1 FROM "MaterialVariantUnitChange" c WHERE c."orgId"=OLD."orgId" AND c."oldVariantId"=OLD.id AND c."sourceRevision"=OLD.revision AND c."sourceSnapshot"=to_jsonb(OLD))
 AND NOT EXISTS(SELECT 1 FROM "MaterialVariantDeletion" d WHERE d."orgId"=OLD."orgId" AND d."variantId"=OLD.id AND d."sourceRevision"=OLD.revision AND d."sourceSnapshot"=to_jsonb(OLD))
 THEN RAISE EXCEPTION 'MATERIAL_UNIT_CHANGE_RECEIPT_REQUIRED'; END IF;
 RETURN NULL;
END $$;
CREATE OR REPLACE FUNCTION baro_material_variant_deleted_reference_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE item jsonb; company integer; column_name text; variant text; reference_columns text[]; BEGIN
 item:=to_jsonb(NEW);company:=coalesce(item->>'orgId',item->>'sellerOrgId')::integer;
 IF TG_TABLE_NAME='InventoryVariant' THEN
  IF TG_OP='INSERT' THEN
   variant:=nullif(current_setting('baro.variant_unit_source',true),'');
   IF variant IS NOT NULL THEN
    PERFORM id FROM "InventoryVariant" WHERE id=variant AND "orgId"=company FOR SHARE;
    IF EXISTS(SELECT 1 FROM "MaterialVariantDeletion" d WHERE d."orgId"=company AND d."variantId"=variant) THEN RAISE EXCEPTION 'MATERIAL_VARIANT_DELETED'; END IF;
   END IF;
  END IF;
  RETURN NEW;
 END IF;
 reference_columns:=CASE TG_TABLE_NAME
  WHEN 'InventoryStockItem' THEN ARRAY['variantId','definitionId']
  WHEN 'InventoryColorTransfer' THEN ARRAY['sourceId','targetId']
  WHEN 'MaterialVariantUnitChange' THEN ARRAY['oldVariantId','newVariantId']
  WHEN 'MaterialRegistrationRequest' THEN ARRAY['resultVariantId']
  WHEN 'InventoryMovement' THEN ARRAY['variantId']
  ELSE ARRAY['materialVariantId'] END;
 FOREACH column_name IN ARRAY reference_columns LOOP
  variant:=item->>column_name;
  IF variant IS NULL THEN CONTINUE; END IF;
  IF TG_OP='UPDATE' AND (to_jsonb(OLD)->>column_name) IS NOT DISTINCT FROM variant THEN CONTINUE; END IF;
  PERFORM id FROM "InventoryVariant" WHERE id=variant AND "orgId"=company FOR SHARE;
  IF EXISTS(SELECT 1 FROM "MaterialVariantDeletion" d WHERE d."orgId"=company AND d."variantId"=variant) THEN RAISE EXCEPTION 'MATERIAL_VARIANT_DELETED'; END IF;
 END LOOP;
 RETURN NEW;
END $$;
DO $$ DECLARE table_name text; BEGIN
 FOREACH table_name IN ARRAY ARRAY['InventoryVariant','InventoryStockItem','InventoryMovement','PartnerTransactionCost','BankLedgerEntry','InvoiceGeneralLine','MaterialRegistrationRequest','InventoryColorTransfer','MaterialVariantUnitChange'] LOOP
  EXECUTE format('DROP TRIGGER IF EXISTS %I ON %I',table_name||'_material_variant_active',table_name);
  EXECUTE format('CREATE TRIGGER %I BEFORE INSERT OR UPDATE ON %I FOR EACH ROW EXECUTE FUNCTION baro_material_variant_deleted_reference_guard()',table_name||'_material_variant_active',table_name);
 END LOOP;
END $$;
CREATE OR REPLACE FUNCTION baro_unused_material_variant_deletion_ready() RETURNS boolean LANGUAGE sql IMMUTABLE AS $$ SELECT true $$;
