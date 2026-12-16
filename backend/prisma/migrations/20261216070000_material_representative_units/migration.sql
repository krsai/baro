-- Representative totals and composite units are additive; historical inputs are never rewritten.
CREATE OR REPLACE FUNCTION baro_inventory_unit_dimension(unit_data jsonb,attributes jsonb) RETURNS text LANGUAGE plpgsql IMMUTABLE AS $$
DECLARE code text; BEGIN
 code:=upper(unit_data->>'code');
 IF unit_data->'categories' ? 'WINDING' OR code='CONE' THEN RETURN CASE WHEN attributes->'winding' IS NOT NULL THEN 'length' ELSE NULL END; END IF;
 IF unit_data->'categories' ? 'BUNDLE' OR code='BUNDLE' THEN
  IF attributes->'bundle' IS NULL THEN RETURN NULL; END IF;
  RETURN baro_inventory_unit_dimension(attributes->'bundle'->'unit','{}'::jsonb);
 END IF;
 IF code IN('M','METER','METRE','CM','MM','KM','YD','YARD','IN','INCH','FT') THEN RETURN 'length'; END IF;
 IF code IN('KG','G','MG','T','TON','LB','OZ') THEN RETURN 'weight'; END IF;
 IF code IN('M2','SQM','CM2','FT2') THEN RETURN 'area'; END IF;
 IF code IN('M3','CBM','L','LITER','ML') THEN RETURN 'volume'; END IF;
 IF code IN('PCS','PC','EA','PIECE') THEN RETURN 'count'; END IF;
 RETURN 'unit:'||(unit_data->>'id');
END $$;
CREATE OR REPLACE FUNCTION baro_inventory_variant_descendant(company integer,target_id text,source_id text) RETURNS boolean LANGUAGE sql STABLE AS $$
 WITH RECURSIVE ancestry(id,path) AS (
  SELECT target_id,ARRAY[target_id] UNION ALL
  SELECT link."definitionId",ancestry.path||link."definitionId" FROM ancestry JOIN "InventoryStockItem" link ON link."orgId"=company AND link."variantId"=ancestry.id
  WHERE NOT link."definitionId"=ANY(ancestry.path) AND cardinality(ancestry.path)<64
 ) SELECT EXISTS(SELECT 1 FROM ancestry WHERE id=source_id)
$$;
CREATE OR REPLACE FUNCTION baro_inventory_purchase_variant_matches(company integer,target_id text,source_id text) RETURNS boolean LANGUAGE sql STABLE AS $$
 SELECT EXISTS(SELECT 1 FROM "InventoryVariant" target JOIN "InventoryVariant" source ON source."orgId"=target."orgId" AND source."baseId"=target."baseId" AND source."ownerId"=target."ownerId"
 JOIN "MaterialItem" target_master ON target_master.id=target."masterId" AND target_master."orgId"=target."orgId"
 JOIN "MaterialItem" source_master ON source_master.id=source."masterId" AND source_master."orgId"=source."orgId"
 WHERE target.id=target_id AND source.id=source_id AND target."orgId"=company AND baro_inventory_variant_descendant(company,target_id,source_id)
 AND (target."masterId"=source."masterId" OR baro_inventory_unit_dimension(target_master.data->'unit',target.attributes)=baro_inventory_unit_dimension(source_master.data->'unit',source.attributes)))
$$;
DO $$ DECLARE definition text; BEGIN
 definition:=pg_get_functiondef('baro_inventory_purchase_source(integer,text,text,integer)'::regprocedure);
 IF position('baro_inventory_purchase_variant_matches' in definition)=0 THEN
  IF position('m.id=master_id' in definition)=0 THEN RAISE EXCEPTION 'INVENTORY_PURCHASE_SOURCE_GUARD_MISSING'; END IF;
  EXECUTE replace(definition,'m.id=master_id','(m.id=master_id OR EXISTS(SELECT 1 FROM "InventoryVariant" target WHERE target."orgId"=org_id AND target."masterId"=master_id AND baro_inventory_purchase_variant_matches(org_id,target.id,c."materialVariantId")))');
 END IF;
 definition:=pg_get_functiondef('baro_expense_payment_guard()'::regprocedure);
 IF position('baro_inventory_purchase_variant_matches' in definition)=0 THEN
  EXECUTE replace(definition,'NOT EXISTS(SELECT 1 FROM "InventoryStockItem" stock WHERE stock."orgId"=NEW."orgId" AND stock."variantId"=NEW."variantId" AND stock."definitionId"=c."materialVariantId")','NOT baro_inventory_purchase_variant_matches(NEW."orgId",NEW."variantId",c."materialVariantId")');
 END IF;
END $$;
CREATE OR REPLACE FUNCTION baro_bundle_spec_valid(spec jsonb) RETURNS boolean LANGUAGE plpgsql STABLE AS $$
DECLARE u "ExpenseUnit"; BEGIN
 IF jsonb_typeof(spec) IS DISTINCT FROM 'object' OR jsonb_typeof(spec->'quantity') IS DISTINCT FROM 'string' OR spec->>'quantity' !~ '^[1-9][0-9]{0,11}$' OR spec->>'unitId' !~ '^[1-9][0-9]*$' THEN RETURN false; END IF;
 IF EXISTS(SELECT 1 FROM jsonb_object_keys(spec) k WHERE k NOT IN('quantity','unitId','unit')) THEN RETURN false; END IF;
 SELECT * INTO u FROM "ExpenseUnit" WHERE id=(spec->>'unitId')::integer;
 RETURN u.id IS NOT NULL AND u."isActive" AND 'PACKAGING'=ANY(u.categories) AND NOT 'BUNDLE'=ANY(u.categories) AND NOT 'WINDING'=ANY(u.categories) AND to_jsonb(u)=spec->'unit';
END $$;
CREATE OR REPLACE FUNCTION baro_material_bundle_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE bundle_unit boolean; spec jsonb; BEGIN
 IF TG_TABLE_NAME='InventoryVariant' THEN
  spec:=NEW.attributes->'bundle';
  IF TG_OP='UPDATE' THEN
   IF spec IS NOT DISTINCT FROM OLD.attributes->'bundle' THEN RETURN NEW; END IF;
   IF EXISTS(SELECT 1 FROM "InventoryMovement" WHERE "orgId"=OLD."orgId" AND "variantId"=OLD.id)
    OR EXISTS(SELECT 1 FROM "InventoryStockItem" WHERE "orgId"=OLD."orgId" AND ("variantId"=OLD.id OR "definitionId"=OLD.id))
    OR EXISTS(SELECT 1 FROM "PartnerTransactionCost" WHERE "orgId"=OLD."orgId" AND "materialVariantId"=OLD.id)
    OR EXISTS(SELECT 1 FROM "BankLedgerEntry" WHERE "orgId"=OLD."orgId" AND "materialVariantId"=OLD.id)
    OR EXISTS(SELECT 1 FROM "InvoiceGeneralLine" WHERE "sellerOrgId"=OLD."orgId" AND "materialVariantId"=OLD.id)
    OR EXISTS(SELECT 1 FROM "MaterialRegistrationRequest" WHERE "orgId"=OLD."orgId" AND "resultVariantId"=OLD.id) THEN RAISE EXCEPTION 'VARIANT_IN_USE'; END IF;
  END IF;
  SELECT ('BUNDLE'=ANY(u.categories) OR lower(u.code)='bundle') INTO bundle_unit FROM "MaterialItem" i JOIN "ExpenseUnit" u ON u.id=i."unitId" WHERE i.id=NEW."masterId" AND i."orgId"=NEW."orgId";
 ELSE
  SELECT ('BUNDLE'=ANY(u.categories) OR lower(u.code)='bundle'),v.attributes->'bundle' INTO bundle_unit,spec FROM "InventoryVariant" v JOIN "MaterialItem" i ON i.id=v."masterId" AND i."orgId"=v."orgId" JOIN "ExpenseUnit" u ON u.id=i."unitId" WHERE v.id=NEW."variantId" AND v."orgId"=NEW."orgId";
  IF spec IS NOT NULL AND NEW."expenseItemId" IS NOT NULL AND EXISTS(SELECT 1 FROM "PartnerTransactionCost" c WHERE c.id=NEW."expenseItemId" AND c."orgId"=NEW."orgId" AND (c."materialItemSnapshot"->'unit'->'categories' ? 'BUNDLE' OR lower(c."materialItemSnapshot"->'unit'->>'code')='bundle')) AND NOT EXISTS(SELECT 1 FROM "PartnerTransactionCost" c WHERE c.id=NEW."expenseItemId" AND c."orgId"=NEW."orgId" AND c."materialItemSnapshot"->'bundle'=spec) THEN RAISE EXCEPTION 'INVALID_INVENTORY_PURCHASE'; END IF;
 END IF;
 IF bundle_unit AND spec IS NULL THEN RAISE EXCEPTION 'BUNDLE_SPEC_REQUIRED'; END IF;
 IF spec IS NOT NULL AND NOT baro_bundle_spec_valid(spec) THEN RAISE EXCEPTION 'INVALID_BUNDLE_SPEC'; END IF;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS "InventoryVariant_bundle_guard" ON "InventoryVariant";
CREATE TRIGGER "InventoryVariant_bundle_guard" BEFORE INSERT OR UPDATE ON "InventoryVariant" FOR EACH ROW EXECUTE FUNCTION baro_material_bundle_guard();
DROP TRIGGER IF EXISTS "InventoryMovement_bundle_guard" ON "InventoryMovement";
CREATE TRIGGER "InventoryMovement_bundle_guard" BEFORE INSERT ON "InventoryMovement" FOR EACH ROW EXECUTE FUNCTION baro_material_bundle_guard();
CREATE OR REPLACE FUNCTION baro_material_representative_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE u "ExpenseUnit"; BEGIN
 IF TG_OP='UPDATE' AND NEW."materialSettings" IS NOT DISTINCT FROM OLD."materialSettings" THEN RETURN NEW; END IF;
 IF NOT NEW."materialSettings" ? 'representativeUnitId' THEN RETURN NEW; END IF;
 IF NEW."materialSettings"->>'representativeUnitId' !~ '^[1-9][0-9]*$' THEN RAISE EXCEPTION 'MATERIAL_REPRESENTATIVE_UNIT_REQUIRED'; END IF;
 SELECT * INTO u FROM "ExpenseUnit" WHERE id=(NEW."materialSettings"->>'representativeUnitId')::integer;
 IF u.id IS NULL OR NOT u."isActive" OR 'WINDING'=ANY(u.categories) OR 'BUNDLE'=ANY(u.categories) THEN RAISE EXCEPTION 'MATERIAL_REPRESENTATIVE_UNIT_REQUIRED'; END IF;
 IF NEW."materialSettings" ? 'unitCategories' AND NOT EXISTS(SELECT 1 FROM jsonb_array_elements_text(NEW."materialSettings"->'unitCategories') c WHERE c=ANY(u.categories) OR c='WINDING' AND 'LENGTH'=ANY(u.categories) OR c='BUNDLE' AND 'PACKAGING'=ANY(u.categories)) THEN RAISE EXCEPTION 'MATERIAL_REPRESENTATIVE_UNIT_REQUIRED'; END IF;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS "TransactionCodeBase_representative_guard" ON "TransactionCodeBase";
CREATE TRIGGER "TransactionCodeBase_representative_guard" BEFORE INSERT OR UPDATE ON "TransactionCodeBase" FOR EACH ROW EXECUTE FUNCTION baro_material_representative_guard();
DO $$ DECLARE definition text; fragment text; BEGIN
 definition:=pg_get_functiondef('baro_material_selection_guard()'::regprocedure);
 fragment:=$fragment$master."ownerOrgId":=variant."ownerId";$fragment$;
 IF position('variant.attributes->''bundle''' in definition)=0 THEN
  IF position(fragment in definition)=0 THEN RAISE EXCEPTION 'MATERIAL_BUNDLE_SNAPSHOT_GUARD_MISSING'; END IF;
  EXECUTE replace(definition,fragment,$fragment$IF variant.attributes ? 'bundle' THEN expected:=expected||jsonb_build_object('bundle',variant.attributes->'bundle'); END IF; $fragment$||fragment);
 END IF;
END $$;
CREATE OR REPLACE FUNCTION baro_material_representative_units_ready() RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT EXISTS(SELECT 1 FROM "SystemSetting" WHERE key='MATERIAL_REPRESENTATIVE_UNITS_V1') $$;
DO $$ DECLARE before_value jsonb; after_value jsonb; BEGIN
 IF EXISTS(SELECT 1 FROM "SystemSetting" WHERE key='MATERIAL_REPRESENTATIVE_UNITS_V1') THEN RETURN; END IF;
 SELECT coalesce(jsonb_agg(to_jsonb(u)),'[]'::jsonb) INTO before_value FROM "ExpenseUnit" u WHERE lower(code)='bundle';
 INSERT INTO "ExpenseUnit"(code,"nameKo","nameEn","nameVi",categories,"sortOrder")
 SELECT 'bundle',U&'\BB36\C74C','Bundle',U&'B\00F3',ARRAY['BUNDLE'],(SELECT coalesce(max("sortOrder"),0)+1 FROM "ExpenseUnit")
 WHERE NOT EXISTS(SELECT 1 FROM "ExpenseUnit" WHERE lower(code)='bundle');
 SELECT coalesce(jsonb_agg(to_jsonb(u)),'[]'::jsonb) INTO after_value FROM "ExpenseUnit" u WHERE lower(code)='bundle';
 INSERT INTO "SystemSetting"(key,value,"updatedAt") VALUES('MATERIAL_REPRESENTATIVE_UNITS_V1',jsonb_build_object('before',before_value,'after',after_value,'actor','migration:20261216070000_material_representative_units'),CURRENT_TIMESTAMP);
END $$;
CREATE OR REPLACE FUNCTION baro_length_unit_factor(code text) RETURNS numeric LANGUAGE sql IMMUTABLE AS $$
 SELECT CASE upper(code) WHEN 'M' THEN 1 WHEN 'METER' THEN 1 WHEN 'METRE' THEN 1 WHEN 'CM' THEN .01 WHEN 'MM' THEN .001 WHEN 'KM' THEN 1000 WHEN 'YD' THEN .9144 WHEN 'YARD' THEN .9144 WHEN 'IN' THEN .0254 WHEN 'INCH' THEN .0254 WHEN 'FT' THEN .3048 ELSE NULL END
$$;
CREATE OR REPLACE FUNCTION baro_winding_spec_valid(spec jsonb) RETURNS boolean LANGUAGE plpgsql STABLE AS $$
DECLARE u "ExpenseUnit"; BEGIN
 IF jsonb_typeof(spec) IS DISTINCT FROM 'object' OR jsonb_typeof(spec->'lengthMeters') IS DISTINCT FROM 'string' OR spec->>'lengthMeters' !~ '^[0-9]{1,16}(\.[0-9]{1,12})?$' THEN RETURN false; END IF;
 IF (spec->>'lengthMeters')::numeric<=0 OR EXISTS(SELECT 1 FROM jsonb_object_keys(spec) k WHERE k NOT IN('lengthMeters','length','unitId','unit')) THEN RETURN false; END IF;
 IF NOT spec ? 'unitId' THEN RETURN (SELECT count(*)=1 FROM jsonb_object_keys(spec)) AND spec->>'lengthMeters' ~ '^[0-9]{1,12}(\.[0-9]{1,4})?$'; END IF;
 IF spec->>'unitId' !~ '^[1-9][0-9]*$' OR spec->>'length' !~ '^[0-9]{1,12}(\.[0-9]{1,4})?$' THEN RETURN false; END IF;
 SELECT * INTO u FROM "ExpenseUnit" WHERE id=(spec->>'unitId')::integer;
 RETURN coalesce(u.id IS NOT NULL AND u."isActive" AND 'LENGTH'=ANY(u.categories) AND to_jsonb(u)=spec->'unit' AND (spec->>'length')::numeric>0 AND (spec->>'lengthMeters')::numeric=(spec->>'length')::numeric*baro_length_unit_factor(u.code),false);
END $$;
-- Separate master requirements from accounting-entry requirements.
CREATE OR REPLACE FUNCTION baro_material_settings_valid(settings JSONB) RETURNS boolean LANGUAGE sql IMMUTABLE AS $$
 SELECT coalesce(jsonb_typeof(settings)='object'
 AND NOT EXISTS(SELECT 1 FROM jsonb_object_keys(CASE WHEN jsonb_typeof(settings)='object' THEN settings ELSE '{}'::jsonb END) k WHERE k NOT IN ('enabled','stockFields','colorInput','unitInput','masterInputs','unitIds','unitCategories','representativeUnitId'))
 AND (NOT settings ? 'masterInputs' OR (jsonb_typeof(settings->'masterInputs')='object' AND NOT EXISTS(SELECT 1 FROM jsonb_each(settings->'masterInputs') e WHERE e.key NOT IN ('owner','customer','type','color','dimensions') OR e.value NOT IN ('"REQUIRED"'::jsonb,'"HIDDEN"'::jsonb))))
 AND (NOT settings ? 'unitIds' OR (jsonb_typeof(settings->'unitIds')='array' AND jsonb_array_length(settings->'unitIds')>0 AND NOT EXISTS(SELECT 1 FROM jsonb_array_elements(settings->'unitIds') u WHERE jsonb_typeof(u)<>'number' OR u::text !~ '^[1-9][0-9]*$') AND (SELECT count(*)=count(DISTINCT u) FROM jsonb_array_elements(settings->'unitIds') u)))
 AND (NOT settings ? 'unitCategories' OR (
  NOT settings ? 'unitIds'
  AND jsonb_typeof(settings->'unitCategories')='array'
  AND jsonb_array_length(settings->'unitCategories')>0
  AND NOT EXISTS(SELECT 1 FROM jsonb_array_elements(settings->'unitCategories') c WHERE jsonb_typeof(c)<>'string' OR c #>> '{}' NOT IN ('PACKAGING','WINDING','BUNDLE','LENGTH','AREA','WEIGHT','VOLUME','COUNT','TIME','SERVICE'))
  AND (SELECT count(*)=count(DISTINCT c) FROM jsonb_array_elements(settings->'unitCategories') c)
 ))
 AND (NOT settings ? 'representativeUnitId' OR (jsonb_typeof(settings->'representativeUnitId')='number' AND settings->>'representativeUnitId' ~ '^[1-9][0-9]*$'))
 AND jsonb_typeof(settings->'enabled')='boolean'
 AND settings->>'colorInput' IN ('HIDDEN','OPTIONAL','REQUIRED') AND settings->>'unitInput'='REQUIRED'
 AND jsonb_typeof(settings->'stockFields')='array'
 AND NOT EXISTS(SELECT 1 FROM jsonb_array_elements(CASE WHEN jsonb_typeof(settings->'stockFields')='array' THEN settings->'stockFields' ELSE '[]'::jsonb END) f WHERE jsonb_typeof(f)<>'string' OR f #>> '{}' NOT IN ('customer','type','color','unit','dimensions'))
 AND (SELECT count(*)=count(DISTINCT f) FROM jsonb_array_elements(CASE WHEN jsonb_typeof(settings->'stockFields')='array' THEN settings->'stockFields' ELSE '[]'::jsonb END) f)
 AND (settings->>'enabled'='false' OR settings->'stockFields' ? 'unit'),false)
$$;

-- Convert only fully classified legacy definitions. No material, stock or document is rewritten.
CREATE OR REPLACE FUNCTION baro_material_unit_category_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE settings jsonb; BEGIN
 SELECT "materialSettings" INTO settings FROM "TransactionCodeBase" WHERE id=NEW."baseId" FOR SHARE;
 IF settings ? 'unitCategories' AND NOT EXISTS(SELECT 1 FROM "ExpenseUnit" u WHERE u.id=NEW."unitId" AND u."isActive" AND EXISTS(SELECT 1 FROM jsonb_array_elements_text(settings->'unitCategories') c WHERE c=ANY(u.categories) OR c='WINDING' AND 'LENGTH'=ANY(u.categories) OR c='BUNDLE' AND 'PACKAGING'=ANY(u.categories))) THEN RAISE EXCEPTION 'invalid material unit category'; END IF;
 RETURN NEW;
END $$;
CREATE OR REPLACE FUNCTION baro_inventory_stock_color_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE actor integer; source "InventoryVariant"; target "InventoryVariant"; available numeric; BEGIN
 IF TG_OP<>'INSERT' THEN RAISE EXCEPTION 'STOCK_COLOR_HISTORY_IMMUTABLE'; END IF;
 actor:=nullif(current_setting('baro.inventory_actor',true),'')::integer;
 PERFORM id FROM "Organization" WHERE id=NEW."orgId" AND "isActive" FOR UPDATE;
 IF NOT FOUND OR NOT EXISTS(SELECT 1 FROM "Employee" WHERE id=actor AND "orgId"=NEW."orgId" AND status='ACTIVE' AND "orgRole" IN ('ADMIN','OPERATOR','ACCOUNTANT')) THEN RAISE EXCEPTION 'ACTIVE_EMPLOYEE_REQUIRED'; END IF;
 IF TG_TABLE_NAME='InventoryStockItem' THEN
  SELECT * INTO source FROM "InventoryVariant" WHERE id=NEW."definitionId" AND "orgId"=NEW."orgId";
  SELECT * INTO target FROM "InventoryVariant" WHERE id=NEW."variantId" AND "orgId"=NEW."orgId";
 ELSE
  IF NEW."actorId"<>actor THEN RAISE EXCEPTION 'ACTIVE_EMPLOYEE_REQUIRED'; END IF;
  SELECT * INTO source FROM "InventoryVariant" WHERE id=NEW."sourceId" AND "orgId"=NEW."orgId";
  SELECT * INTO target FROM "InventoryVariant" WHERE id=NEW."targetId" AND "orgId"=NEW."orgId";
  IF source."colorId" IS NOT NULL OR target."colorId" IS NULL THEN RAISE EXCEPTION 'STOCK_COLOR_INVALID'; END IF;
  IF NOT EXISTS(SELECT 1 FROM "InventoryStockItem" WHERE "orgId"=NEW."orgId" AND "variantId"=target.id AND "definitionId"=source.id) THEN RAISE EXCEPTION 'STOCK_COLOR_INVALID'; END IF;
  SELECT quantity INTO available FROM baro_inventory_stock_balances(NEW."orgId") WHERE id=source.id;
  IF available IS NULL OR available<NEW.quantity THEN RAISE EXCEPTION 'STOCK_COLOR_BALANCE_CHANGED'; END IF;
  IF EXISTS(SELECT 1 FROM "InventoryMovement" m JOIN "InventoryApprovalRequest" r ON r."movementId"=m.id AND r."orgId"=m."orgId" WHERE m."variantId"=source.id AND m."orgId"=NEW."orgId" AND r.status='PENDING') THEN RAISE EXCEPTION 'STOCK_COLOR_APPROVAL_PENDING'; END IF;
 END IF;
 IF source.id IS NULL OR target.id IS NULL OR (TG_TABLE_NAME='InventoryColorTransfer' AND source."masterId"<>target."masterId") OR source."baseId"<>target."baseId" OR source."ownerId"<>target."ownerId" OR source."typeId" IS DISTINCT FROM target."typeId" OR (source.attributes-'color'-'winding'-'bundle') IS DISTINCT FROM (target.attributes-'color'-'winding'-'bundle') OR (TG_TABLE_NAME='InventoryColorTransfer' AND (source.attributes-'color') IS DISTINCT FROM (target.attributes-'color')) THEN RAISE EXCEPTION 'STOCK_COLOR_INVALID'; END IF;
 IF NOT EXISTS(SELECT 1 FROM "TransactionCodeBase" WHERE id=source."baseId" AND "isActive" AND "materialSettings"->>'enabled'='true') THEN RAISE EXCEPTION 'STOCK_COLOR_DISABLED'; END IF;
 IF source."masterId"<>target."masterId" AND NOT EXISTS(
  SELECT 1 FROM "MaterialItem" i JOIN "ExpenseUnit" u ON u.id=i."unitId" JOIN "TransactionCodeBase" b ON b.id=i."baseId"
  WHERE i.id=target."masterId" AND i."orgId"=NEW."orgId" AND i."baseId"=source."baseId" AND u."isActive"
  AND (CASE WHEN b."materialSettings" ? 'unitCategories' THEN EXISTS(SELECT 1 FROM jsonb_array_elements_text(b."materialSettings"->'unitCategories') c WHERE c=ANY(u.categories) OR c='WINDING' AND 'LENGTH'=ANY(u.categories) OR c='BUNDLE' AND 'PACKAGING'=ANY(u.categories))
   ELSE i."unitId" IN (SELECT jsonb_array_elements_text(coalesce(b."materialSettings"->'unitIds',jsonb_build_array(b."materialUnitId")))::integer) END)
 ) THEN RAISE EXCEPTION 'INVALID_EXPENSE_UNIT'; END IF;
 IF source."colorId" IS DISTINCT FROM target."colorId" AND NOT EXISTS(SELECT 1 FROM "TransactionCodeBase" WHERE id=source."baseId" AND "isActive" AND "materialSettings"->>'enabled'='true' AND coalesce("materialSettings"->'masterInputs'->>'color',"materialSettings"->>'colorInput','HIDDEN')<>'HIDDEN') THEN RAISE EXCEPTION 'STOCK_COLOR_DISABLED'; END IF;
 RETURN NEW;
END $$;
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
  IF spec IS NOT NULL AND (NOT baro_winding_spec_valid(spec)) THEN RAISE EXCEPTION 'INVALID_WINDING_SPEC'; END IF;
 ELSE
  SELECT ('WINDING'=ANY(u.categories) OR lower(u.code)='cone'),v.attributes->'winding' INTO winding_unit,spec FROM "InventoryVariant" v JOIN "MaterialItem" i ON i.id=v."masterId" AND i."orgId"=v."orgId" JOIN "ExpenseUnit" u ON u.id=i."unitId" WHERE v.id=NEW."variantId" AND v."orgId"=NEW."orgId";
  IF winding_unit AND NOT baro_winding_spec_valid(spec) THEN RAISE EXCEPTION 'WINDING_SPEC_REQUIRED'; END IF;
  IF spec IS NOT NULL AND NEW."expenseItemId" IS NOT NULL AND EXISTS(SELECT 1 FROM "PartnerTransactionCost" c WHERE c.id=NEW."expenseItemId" AND c."orgId"=NEW."orgId" AND (c."materialItemSnapshot"->'unit'->'categories' ? 'WINDING' OR lower(c."materialItemSnapshot"->'unit'->>'code')='cone')) AND NOT EXISTS(SELECT 1 FROM "PartnerTransactionCost" c WHERE c.id=NEW."expenseItemId" AND c."orgId"=NEW."orgId" AND c."materialItemSnapshot"->'winding'=spec) THEN RAISE EXCEPTION 'INVALID_INVENTORY_PURCHASE'; END IF;
 END IF;
 RETURN NEW;
END $$;
