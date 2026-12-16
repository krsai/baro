-- Package content and reporting units. Stored business snapshots remain immutable.
CREATE OR REPLACE FUNCTION baro_material_packaging(u jsonb) RETURNS boolean LANGUAGE sql IMMUTABLE AS $$
 SELECT coalesce(upper(u->>'code') NOT IN ('M','METER','METRE','CM','MM','KM','YD','YARD','IN','INCH','FT','KG','G','MG','T','TON','LB','OZ','M2','SQM','CM2','FT2','M3','CBM','L','LITER','ML','PCS','PC','EA','PIECE')
 AND (u->'categories' ?| ARRAY['PACKAGING','WINDING','BUNDLE'] OR upper(u->>'code') IN ('CONE','BUNDLE')),false)
$$;
CREATE OR REPLACE FUNCTION baro_inventory_unit_dimension(unit_data jsonb,attributes jsonb) RETURNS text LANGUAGE plpgsql IMMUTABLE AS $$
DECLARE code text; BEGIN
 code:=upper(unit_data->>'code');
 IF baro_material_packaging(unit_data) THEN
  IF attributes ? 'bundle' THEN
   IF baro_material_packaging(attributes->'bundle'->'unit') THEN RETURN NULL; END IF;
   RETURN baro_inventory_unit_dimension(attributes->'bundle'->'unit','{}'::jsonb);
  END IF;
  IF attributes ? 'winding' THEN RETURN 'length'; END IF;
  RETURN NULL;
 END IF;
 IF code IN('M','METER','METRE','CM','MM','KM','YD','YARD','IN','INCH','FT') THEN RETURN 'length'; END IF;
 IF code IN('KG','G','MG','T','TON','LB','OZ') THEN RETURN 'weight'; END IF;
 IF code IN('M2','SQM','CM2','FT2') THEN RETURN 'area'; END IF;
 IF code IN('M3','CBM','L','LITER','ML') THEN RETURN 'volume'; END IF;
 IF code IN('PCS','PC','EA','PIECE') THEN RETURN 'count'; END IF;
 RETURN 'unit:'||(unit_data->>'id');
END $$;
CREATE OR REPLACE FUNCTION baro_bundle_spec_valid(spec jsonb) RETURNS boolean LANGUAGE plpgsql STABLE AS $$
DECLARE u "ExpenseUnit"; dimension text; BEGIN
 IF jsonb_typeof(spec) IS DISTINCT FROM 'object' OR jsonb_typeof(spec->'quantity') IS DISTINCT FROM 'string' OR spec->>'quantity' !~ '^[0-9]{1,12}(\.[0-9]{1,4})?$' OR coalesce(spec->>'unitId','') !~ '^[1-9][0-9]*$' THEN RETURN false; END IF;
 IF (spec->>'quantity')::numeric<=0 OR EXISTS(SELECT 1 FROM jsonb_object_keys(spec) k WHERE k NOT IN('quantity','unitId','unit')) THEN RETURN false; END IF;
 SELECT * INTO u FROM "ExpenseUnit" WHERE id=(spec->>'unitId')::integer;
 dimension:=baro_inventory_unit_dimension(to_jsonb(u),'{}'::jsonb);
 RETURN coalesce(u.id IS NOT NULL AND u."isActive" AND dimension IN ('length','area','weight','volume','count') AND (dimension<>'count' OR trunc((spec->>'quantity')::numeric)=(spec->>'quantity')::numeric) AND (to_jsonb(u)-'categories')=((spec->'unit')-'categories'),false);
END $$;
CREATE OR REPLACE FUNCTION baro_material_unit_allowed(settings jsonb,u jsonb) RETURNS boolean LANGUAGE plpgsql STABLE AS $$
DECLARE target jsonb; BEGIN
 IF settings ? 'representativeUnitId' THEN
  SELECT to_jsonb(t) INTO target FROM "ExpenseUnit" t WHERE id=(settings->>'representativeUnitId')::integer AND "isActive";
  RETURN target IS NOT NULL AND (baro_material_packaging(u) OR baro_inventory_unit_dimension(u,'{}'::jsonb)=baro_inventory_unit_dimension(target,'{}'::jsonb));
 END IF;
 IF settings ? 'unitCategories' THEN RETURN EXISTS(SELECT 1 FROM jsonb_array_elements_text(settings->'unitCategories') c WHERE u->'categories' ? c OR c='WINDING' AND u->'categories' ? 'LENGTH' OR c='BUNDLE' AND u->'categories' ? 'PACKAGING'); END IF;
 RETURN true;
END $$;
CREATE OR REPLACE FUNCTION baro_material_unit_category_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE settings jsonb; u jsonb; BEGIN
 SELECT "materialSettings" INTO settings FROM "TransactionCodeBase" WHERE id=NEW."baseId" FOR SHARE;
 SELECT to_jsonb(t) INTO u FROM "ExpenseUnit" t WHERE id=NEW."unitId" AND "isActive";
 IF u IS NULL OR NOT baro_material_unit_allowed(settings,u) THEN RAISE EXCEPTION 'invalid material unit category'; END IF;
 RETURN NEW;
END $$;
CREATE OR REPLACE FUNCTION baro_material_representative_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE u "ExpenseUnit"; BEGIN
 IF TG_OP='UPDATE' AND NEW."materialSettings" IS NOT DISTINCT FROM OLD."materialSettings" THEN RETURN NEW; END IF;
 IF NOT NEW."materialSettings" ? 'representativeUnitId' THEN RETURN NEW; END IF;
 IF NEW."materialSettings"->>'representativeUnitId' !~ '^[1-9][0-9]*$' THEN RAISE EXCEPTION 'MATERIAL_REPRESENTATIVE_UNIT_REQUIRED'; END IF;
 SELECT * INTO u FROM "ExpenseUnit" WHERE id=(NEW."materialSettings"->>'representativeUnitId')::integer;
 IF u.id IS NULL OR NOT u."isActive" OR coalesce(baro_inventory_unit_dimension(to_jsonb(u),'{}'::jsonb),'') NOT IN ('length','area','weight','volume','count') THEN RAISE EXCEPTION 'MATERIAL_REPRESENTATIVE_UNIT_REQUIRED'; END IF;
 RETURN NEW;
END $$;
CREATE OR REPLACE FUNCTION baro_material_bundle_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE packaged boolean; spec jsonb; winding jsonb; unit_data jsonb; settings jsonb; target jsonb; BEGIN
 IF TG_TABLE_NAME='InventoryVariant' THEN
  spec:=NEW.attributes->'bundle'; winding:=NEW.attributes->'winding';
  IF TG_OP='UPDATE' THEN
   IF spec IS NOT DISTINCT FROM OLD.attributes->'bundle' AND winding IS NOT DISTINCT FROM OLD.attributes->'winding' THEN RETURN NEW; END IF;
   IF EXISTS(SELECT 1 FROM "InventoryMovement" WHERE "orgId"=OLD."orgId" AND "variantId"=OLD.id)
    OR EXISTS(SELECT 1 FROM "InventoryStockItem" WHERE "orgId"=OLD."orgId" AND ("variantId"=OLD.id OR "definitionId"=OLD.id))
    OR EXISTS(SELECT 1 FROM "PartnerTransactionCost" WHERE "orgId"=OLD."orgId" AND "materialVariantId"=OLD.id)
    OR EXISTS(SELECT 1 FROM "BankLedgerEntry" WHERE "orgId"=OLD."orgId" AND "materialVariantId"=OLD.id)
    OR EXISTS(SELECT 1 FROM "InvoiceGeneralLine" WHERE "sellerOrgId"=OLD."orgId" AND "materialVariantId"=OLD.id)
    OR EXISTS(SELECT 1 FROM "MaterialRegistrationRequest" WHERE "orgId"=OLD."orgId" AND "resultVariantId"=OLD.id) THEN RAISE EXCEPTION 'VARIANT_IN_USE'; END IF;
  END IF;
  SELECT to_jsonb(u),b."materialSettings" INTO unit_data,settings FROM "MaterialItem" i JOIN "ExpenseUnit" u ON u.id=i."unitId" JOIN "TransactionCodeBase" b ON b.id=i."baseId" WHERE i.id=NEW."masterId" AND i."orgId"=NEW."orgId";
 ELSE
  SELECT to_jsonb(u),b."materialSettings",v.attributes->'bundle',v.attributes->'winding' INTO unit_data,settings,spec,winding FROM "InventoryVariant" v JOIN "MaterialItem" i ON i.id=v."masterId" AND i."orgId"=v."orgId" JOIN "ExpenseUnit" u ON u.id=i."unitId" JOIN "TransactionCodeBase" b ON b.id=i."baseId" WHERE v.id=NEW."variantId" AND v."orgId"=NEW."orgId";
  IF spec IS NOT NULL AND NEW."expenseItemId" IS NOT NULL AND EXISTS(SELECT 1 FROM "PartnerTransactionCost" c WHERE c.id=NEW."expenseItemId" AND c."orgId"=NEW."orgId" AND c."materialItemSnapshot"->'unit'->>'id'=unit_data->>'id' AND c."materialItemSnapshot"->'bundle' IS DISTINCT FROM spec) THEN RAISE EXCEPTION 'INVALID_INVENTORY_PURCHASE'; END IF;
 END IF;
 packaged:=baro_material_packaging(unit_data);
 IF spec IS NOT NULL AND (NOT packaged OR winding IS NOT NULL OR NOT baro_bundle_spec_valid(spec)) THEN RAISE EXCEPTION 'INVALID_BUNDLE_SPEC'; END IF;
 IF packaged AND spec IS NULL AND winding IS NULL THEN RAISE EXCEPTION 'BUNDLE_SPEC_REQUIRED'; END IF;
 IF settings ? 'representativeUnitId' THEN
  SELECT to_jsonb(u) INTO target FROM "ExpenseUnit" u WHERE id=(settings->>'representativeUnitId')::integer;
  IF baro_inventory_unit_dimension(unit_data,jsonb_strip_nulls(jsonb_build_object('bundle',spec,'winding',winding))) IS DISTINCT FROM baro_inventory_unit_dimension(target,'{}'::jsonb) THEN RAISE EXCEPTION 'MATERIAL_UNIT_INCOMPATIBLE'; END IF;
 END IF;
 RETURN NEW;
END $$;
-- Keep the immutable legacy winding validation, while allowing the common package spec.
DO $$ DECLARE definition text; BEGIN
 definition:=pg_get_functiondef('baro_material_winding_guard()'::regprocedure);
 definition:=replace(definition,'IF winding_unit AND NOT baro_winding_spec_valid(spec)', 'IF winding_unit AND spec IS NOT NULL AND NOT baro_winding_spec_valid(spec)');
 EXECUTE definition;
 definition:=pg_get_functiondef('baro_inventory_stock_color_guard()'::regprocedure);
 definition:=regexp_replace(definition,'AND \(CASE WHEN b\."materialSettings" \? ''unitCategories'' THEN EXISTS\(SELECT 1 FROM jsonb_array_elements_text\(b\."materialSettings"->''unitCategories''\) c WHERE .*?END\)', 'AND baro_material_unit_allowed(b."materialSettings",to_jsonb(u))','s');
 IF position('baro_material_unit_allowed' in definition)=0 THEN RAISE EXCEPTION 'MATERIAL_PACKAGE_SCOPE_GUARD_MISSING'; END IF;
 EXECUTE definition;
END $$;
-- One-time audited classification and reporting defaults. Never invent package sizes.
DO $$ DECLARE before_units jsonb; after_units jsonb; before_codes jsonb; after_codes jsonb; item record; target_id integer; preferred text; BEGIN
 IF EXISTS(SELECT 1 FROM "SystemSetting" WHERE key='MATERIAL_PACKAGE_REPORTING_V1') THEN RETURN; END IF;
 SELECT jsonb_agg(to_jsonb(u) ORDER BY id) INTO before_units FROM "ExpenseUnit" u;
 SELECT jsonb_agg(to_jsonb(b) ORDER BY id) INTO before_codes FROM "TransactionCodeBase" b WHERE "materialSettings"->>'enabled'='true';
 UPDATE "ExpenseUnit" SET categories=array_remove(array_remove(categories,'PACKAGING'),'COUNT')||ARRAY['COUNT'] WHERE upper(code) IN('PCS','PC','EA','PIECE');
 UPDATE "ExpenseUnit" SET categories=array_remove(array_remove(array_remove(categories,'WINDING'),'BUNDLE'),'PACKAGING')||ARRAY['PACKAGING'] WHERE upper(code) IN('CONE','BUNDLE') OR categories && ARRAY['WINDING','BUNDLE'];
 UPDATE "ExpenseUnit" SET categories=array_remove(array_remove(array_remove(categories,'WEIGHT'),'VOLUME'),'SERVICE')||ARRAY['SERVICE'] WHERE upper(code) IN('CWT','R.TON','RTON','R/TON');
 FOR item IN SELECT * FROM "TransactionCodeBase" WHERE "materialSettings"->>'enabled'='true' ORDER BY id FOR UPDATE LOOP
  target_id:=NULL;
  preferred:=CASE item.code WHEN 'THR' THEN 'm' WHEN 'MBT' THEN 'm' WHEN 'ILN' THEN 'yard' WHEN 'PTG' THEN 'yard' WHEN 'LBL' THEN 'pcs' WHEN 'MPP' THEN 'pcs' WHEN 'PBG' THEN 'pcs' WHEN 'CST' THEN 'pcs' WHEN 'CTN' THEN 'pcs' WHEN 'HTS' THEN 'pcs' WHEN 'NDL' THEN 'pcs' WHEN 'ELB' THEN 'kg' ELSE NULL END;
  IF item."materialSettings" ? 'representativeUnitId' THEN target_id:=(item."materialSettings"->>'representativeUnitId')::integer;
  ELSIF preferred IS NOT NULL THEN SELECT id INTO target_id FROM "ExpenseUnit" WHERE lower(code)=preferred AND "isActive" ORDER BY id LIMIT 1;
  ELSE SELECT id INTO target_id FROM "ExpenseUnit" u WHERE id=item."materialUnitId" AND "isActive" AND baro_inventory_unit_dimension(to_jsonb(u),'{}'::jsonb) IN('length','area','weight','volume','count'); END IF;
  IF target_id IS NOT NULL THEN
   UPDATE "TransactionCodeBase" SET "materialSettings"=("materialSettings"-'unitCategories'-'unitIds')||jsonb_build_object('representativeUnitId',target_id),"materialUnitId"=target_id,"materialRevision"="materialRevision"+1 WHERE id=item.id;
  END IF;
 END LOOP;
 SELECT jsonb_agg(to_jsonb(u) ORDER BY id) INTO after_units FROM "ExpenseUnit" u;
 SELECT jsonb_agg(to_jsonb(b) ORDER BY id) INTO after_codes FROM "TransactionCodeBase" b WHERE "materialSettings"->>'enabled'='true';
 INSERT INTO "SystemSetting"(key,value,"updatedAt") VALUES('MATERIAL_PACKAGE_REPORTING_V1',jsonb_build_object('actor','migration:20261216090000_material_package_reporting','unitsBefore',before_units,'unitsAfter',after_units,'codesBefore',before_codes,'codesAfter',after_codes),CURRENT_TIMESTAMP);
END $$;
CREATE OR REPLACE FUNCTION baro_material_package_reporting_ready() RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT EXISTS(SELECT 1 FROM "SystemSetting" WHERE key='MATERIAL_PACKAGE_REPORTING_V1') $$;
