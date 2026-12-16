DROP INDEX IF EXISTS "MaterialItem_shared_master_unique";
CREATE UNIQUE INDEX "MaterialItem_shared_master_unique" ON "MaterialItem"("orgId","baseId","unitId") WHERE data->>'sharedMaster'='true';
-- Separate stock balances by the explicitly selected unit. Preserve all existing rows.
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
 IF source.id IS NULL OR target.id IS NULL OR (TG_TABLE_NAME='InventoryColorTransfer' AND source."masterId"<>target."masterId") OR source."baseId"<>target."baseId" OR source."ownerId"<>target."ownerId" OR source."typeId" IS DISTINCT FROM target."typeId" OR (source.attributes-'color') IS DISTINCT FROM (target.attributes-'color') THEN RAISE EXCEPTION 'STOCK_COLOR_INVALID'; END IF;
 IF NOT EXISTS(SELECT 1 FROM "TransactionCodeBase" WHERE id=source."baseId" AND "isActive" AND "materialSettings"->>'enabled'='true') THEN RAISE EXCEPTION 'STOCK_COLOR_DISABLED'; END IF;
 IF source."masterId"<>target."masterId" AND NOT EXISTS(
  SELECT 1 FROM "MaterialItem" i JOIN "ExpenseUnit" u ON u.id=i."unitId" JOIN "TransactionCodeBase" b ON b.id=i."baseId"
  WHERE i.id=target."masterId" AND i."orgId"=NEW."orgId" AND i."baseId"=source."baseId" AND u."isActive"
  AND (CASE WHEN b."materialSettings" ? 'unitCategories' THEN EXISTS(SELECT 1 FROM jsonb_array_elements_text(b."materialSettings"->'unitCategories') c WHERE c=ANY(u.categories))
   ELSE i."unitId" IN (SELECT jsonb_array_elements_text(coalesce(b."materialSettings"->'unitIds',jsonb_build_array(b."materialUnitId")))::integer) END)
 ) THEN RAISE EXCEPTION 'INVALID_EXPENSE_UNIT'; END IF;
 IF source."colorId" IS DISTINCT FROM target."colorId" AND NOT EXISTS(SELECT 1 FROM "TransactionCodeBase" WHERE id=source."baseId" AND "isActive" AND "materialSettings"->>'enabled'='true' AND coalesce("materialSettings"->'masterInputs'->>'color',"materialSettings"->>'colorInput','HIDDEN')<>'HIDDEN') THEN RAISE EXCEPTION 'STOCK_COLOR_DISABLED'; END IF;
 RETURN NEW;
END $$;
CREATE OR REPLACE FUNCTION baro_inventory_unit_selection_ready() RETURNS boolean LANGUAGE sql IMMUTABLE AS $$ SELECT true $$;
