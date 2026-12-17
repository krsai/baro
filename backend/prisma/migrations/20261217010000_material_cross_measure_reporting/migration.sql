CREATE OR REPLACE FUNCTION baro_inventory_unit_dimension(unit_data jsonb,attributes jsonb) RETURNS text LANGUAGE plpgsql IMMUTABLE AS $$
DECLARE code text; BEGIN
 code:=upper(unit_data->>'code');
 IF attributes ? 'bundle' THEN
  IF baro_material_packaging(attributes->'bundle'->'unit') THEN RETURN NULL; END IF;
  RETURN baro_inventory_unit_dimension(attributes->'bundle'->'unit','{}'::jsonb);
 END IF;
 IF baro_material_packaging(unit_data) THEN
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

CREATE OR REPLACE FUNCTION baro_material_unit_allowed(settings jsonb,u jsonb) RETURNS boolean LANGUAGE plpgsql STABLE AS $$
DECLARE target jsonb; BEGIN
 IF settings ? 'representativeUnitId' THEN
  SELECT to_jsonb(t) INTO target FROM "ExpenseUnit" t WHERE id=(settings->>'representativeUnitId')::integer AND "isActive";
  RETURN target IS NOT NULL AND (baro_material_packaging(u) OR baro_inventory_unit_dimension(u,'{}'::jsonb) IN ('length','weight','area','volume','count'));
 END IF;
 IF settings ? 'unitCategories' THEN RETURN EXISTS(SELECT 1 FROM jsonb_array_elements_text(settings->'unitCategories') c WHERE u->'categories' ? c OR c='WINDING' AND u->'categories' ? 'LENGTH' OR c='BUNDLE' AND u->'categories' ? 'PACKAGING'); END IF;
 RETURN true;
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
 IF spec IS NOT NULL AND (winding IS NOT NULL OR NOT baro_bundle_spec_valid(spec)) THEN RAISE EXCEPTION 'INVALID_BUNDLE_SPEC'; END IF;
 IF packaged AND spec IS NULL AND winding IS NULL THEN RAISE EXCEPTION 'BUNDLE_SPEC_REQUIRED'; END IF;
 IF settings ? 'representativeUnitId' THEN
  SELECT to_jsonb(u) INTO target FROM "ExpenseUnit" u WHERE id=(settings->>'representativeUnitId')::integer;
  IF baro_inventory_unit_dimension(unit_data,jsonb_strip_nulls(jsonb_build_object('bundle',spec,'winding',winding))) IS DISTINCT FROM baro_inventory_unit_dimension(target,'{}'::jsonb) THEN RAISE EXCEPTION 'MATERIAL_UNIT_INCOMPATIBLE'; END IF;
 END IF;
 RETURN NEW;
END $$;
CREATE OR REPLACE FUNCTION baro_material_cross_measure_reporting_ready() RETURNS boolean LANGUAGE sql IMMUTABLE AS $$ SELECT true $$;
