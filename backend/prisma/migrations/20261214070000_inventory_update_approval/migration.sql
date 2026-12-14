-- New modifications initially follow the common registration line. Existing
-- registration/deletion settings and submitted snapshots remain unchanged.
INSERT INTO "SystemSetting"(key,value,"updatedAt")
SELECT 'APPROVAL_DEFAULT:INVENTORY:UPDATE', jsonb_build_object('revision',1,
 'sourceOrgId',value->'sourceOrgId','policy',value->'policy'),now()
FROM "SystemSetting" WHERE key='APPROVAL_DEFAULT:INVENTORY:CREATE'
ON CONFLICT(key) DO NOTHING;

ALTER TABLE "InventoryApprovalRequest" DROP CONSTRAINT IF EXISTS "InventoryApprovalRequest_operation_check";
ALTER TABLE "InventoryApprovalRequest" ADD CONSTRAINT "InventoryApprovalRequest_operation_check" CHECK(operation IN ('CREATE','UPDATE','DELETE'));
ALTER TABLE "InventoryApprovalRequest" ADD COLUMN IF NOT EXISTS "beforeSnapshot" jsonb;
ALTER TABLE "InventoryApprovalRequest" ADD COLUMN IF NOT EXISTS "proposedSnapshot" jsonb;

CREATE OR REPLACE FUNCTION baro_inventory_update_matches(request "InventoryApprovalRequest", before_row "InventoryMovement", after_row "InventoryMovement") RETURNS boolean LANGUAGE sql STABLE AS $$
 SELECT coalesce(request.operation='UPDATE' AND request.status='APPROVED'
 AND request."orgId"=before_row."orgId" AND request."movementId"=before_row.id
 AND request."targetRevision"=before_row.revision AND before_row.status='APPROVED'
 AND request."beforeSnapshot"=(to_jsonb(before_row)||jsonb_build_object('quantity',before_row.quantity::text))
 AND after_row.revision=before_row.revision+1
 AND (to_jsonb(after_row)-'movementDate'-'quantity'-'remark'-'revision')=(to_jsonb(before_row)-'movementDate'-'quantity'-'remark'-'revision')
 AND request."proposedSnapshot"=jsonb_build_object('date',after_row."movementDate"::text,'quantity',after_row.quantity::text,'remark',after_row.remark)
 AND sign(after_row.quantity)=sign(before_row.quantity)
 AND (NOT before_row."purchaseRequired" OR before_row."purchaseSnapshot"=baro_inventory_purchase_source(before_row."orgId",(SELECT "masterId" FROM "InventoryVariant" WHERE id=before_row."variantId" AND "orgId"=before_row."orgId"),before_row."expenseItemId",before_row."expenseRequestVersion"))
 AND EXISTS(SELECT 1 FROM "Employee" WHERE id=nullif(current_setting('baro.inventory_actor',true),'')::integer AND "orgId"=before_row."orgId" AND status='ACTIVE' AND "orgRole" IN ('ADMIN','OPERATOR','ACCOUNTANT')),false)
$$;

DO $$ DECLARE definition text; BEGIN
 definition:=pg_get_functiondef('baro_inventory_approval_guard()'::regprocedure);
 IF position('inventory update snapshot mismatch' in definition)=0 THEN
  definition:=replace(definition,'ELSIF TG_OP=''UPDATE'' THEN',
   'ELSIF TG_OP=''UPDATE'' THEN
    IF EXISTS(SELECT 1 FROM "InventoryApprovalRequest" receipt WHERE baro_inventory_update_matches(receipt,OLD,NEW)) THEN RETURN NEW; END IF;');
  definition:=replace(definition,'IF TG_OP=''INSERT'' THEN
  IF NEW.status', 'IF TG_OP=''INSERT'' THEN
  IF NEW.operation=''UPDATE'' AND (NOT EXISTS(SELECT 1 FROM "InventoryMovement" m WHERE m.id=NEW."movementId" AND m."orgId"=NEW."orgId" AND m.status=''APPROVED'' AND (to_jsonb(m)||jsonb_build_object(''quantity'',m.quantity::text))=NEW."beforeSnapshot") OR jsonb_typeof(NEW."proposedSnapshot") IS DISTINCT FROM ''object'') THEN RAISE EXCEPTION ''inventory update snapshot mismatch''; END IF;
  IF NEW.status');
  IF position('inventory update snapshot mismatch' in definition)=0 THEN RAISE EXCEPTION 'inventory update guard extension missing'; END IF;
  EXECUTE definition;
 END IF;
 definition:=pg_get_functiondef('baro_inventory_approval_consistency()'::regprocedure);
 IF position('inventory update unapplied' in definition)=0 THEN
  definition:=replace(definition,'RETURN NULL;', 'IF r.status=''APPROVED'' AND r.operation=''UPDATE'' AND EXISTS(SELECT 1 FROM "InventoryMovement" m WHERE m.id=r."movementId" AND m.revision<=r."targetRevision") THEN RAISE EXCEPTION ''inventory update unapplied''; END IF; RETURN NULL;');
  EXECUTE definition;
 END IF;
END $$;

CREATE OR REPLACE FUNCTION baro_inventory_update_request_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE m "InventoryMovement"; BEGIN
 IF TG_OP<>'INSERT' OR NEW.operation NOT IN ('UPDATE','DELETE') THEN RETURN NEW; END IF;
 PERFORM 1 FROM "Organization" WHERE id=NEW."orgId" FOR UPDATE;
 IF EXISTS(SELECT 1 FROM "InventoryApprovalRequest" WHERE "orgId"=NEW."orgId" AND "movementId"=NEW."movementId" AND status='PENDING' AND (operation='UPDATE' OR NEW.operation='UPDATE')) THEN RAISE EXCEPTION 'inventory modification pending'; END IF;
 IF NEW.operation='DELETE' THEN RETURN NEW; END IF;
 SELECT * INTO m FROM "InventoryMovement" WHERE id=NEW."movementId" AND "orgId"=NEW."orgId" FOR UPDATE;
 IF m.status IS DISTINCT FROM 'APPROVED' OR NEW."beforeSnapshot" IS DISTINCT FROM (to_jsonb(m)||jsonb_build_object('quantity',m.quantity::text))
 OR jsonb_typeof(NEW."proposedSnapshot") IS DISTINCT FROM 'object'
 OR NEW."proposedSnapshot"-ARRAY['date','quantity','remark']<>'{}'::jsonb
 OR jsonb_typeof(NEW."proposedSnapshot"->'date') IS DISTINCT FROM 'string'
 OR jsonb_typeof(NEW."proposedSnapshot"->'quantity') IS DISTINCT FROM 'string'
 OR jsonb_typeof(NEW."proposedSnapshot"->'remark') IS DISTINCT FROM 'string'
 OR (NEW."proposedSnapshot"->>'quantity') !~ '^-?[0-9]{1,16}(\.[0-9]{1,4})?$'
 OR sign((NEW."proposedSnapshot"->>'quantity')::numeric)<>sign(m.quantity)
 OR (NEW."proposedSnapshot"->>'date')::date::text<>NEW."proposedSnapshot"->>'date'
 OR length(NEW."proposedSnapshot"->>'remark')>500 THEN RAISE EXCEPTION 'invalid inventory modification'; END IF;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS "InventoryApprovalRequest_update_guard" ON "InventoryApprovalRequest";
CREATE TRIGGER "InventoryApprovalRequest_update_guard" BEFORE INSERT ON "InventoryApprovalRequest" FOR EACH ROW EXECUTE FUNCTION baro_inventory_update_request_guard();
