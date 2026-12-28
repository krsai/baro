-- Preserve the first source and legacy snapshots. Index additional lines by their real FKs.
CREATE TABLE IF NOT EXISTS "InventoryEvidence" (
 "orgId" integer NOT NULL, "movementId" text NOT NULL, "expenseItemId" text NOT NULL,
 "requestId" integer NOT NULL, version integer NOT NULL,
 PRIMARY KEY ("orgId","movementId","expenseItemId"),
 FOREIGN KEY ("orgId","movementId") REFERENCES "InventoryMovement"("orgId",id) ON DELETE CASCADE,
 CONSTRAINT "InventoryEvidence_cost_scope" FOREIGN KEY ("expenseItemId","orgId") REFERENCES "PartnerTransactionCost"(id,"orgId"),
 FOREIGN KEY ("requestId","orgId") REFERENCES "ExpenseRequest"(id,"orgId"),
 FOREIGN KEY ("requestId",version) REFERENCES "ExpenseRequestAudit"("requestId",version)
);
CREATE INDEX IF NOT EXISTS "InventoryEvidence_cost_idx" ON "InventoryEvidence"("orgId","expenseItemId");

CREATE OR REPLACE FUNCTION baro_inventory_purchase_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE v "InventoryVariant"; item jsonb; links jsonb; BEGIN
 IF NOT NEW."purchaseRequired" THEN
  IF NEW."expenseItemId" IS NOT NULL OR NEW."expenseRequestId" IS NOT NULL OR NEW."expenseRequestVersion" IS NOT NULL OR NEW."purchaseSnapshot" IS NOT NULL THEN RAISE EXCEPTION 'unexpected inventory purchase source'; END IF;
  RETURN NEW;
 END IF;
 IF TG_OP='INSERT' OR OLD.status='PENDING' AND NEW.status='APPROVED' OR OLD.status='APPROVED' AND NEW.status='APPROVED' AND NEW.revision<>OLD.revision THEN
  SELECT * INTO STRICT v FROM "InventoryVariant" WHERE id=NEW."variantId" AND "orgId"=NEW."orgId";
  links:=coalesce(NEW."purchaseSnapshot"->'additional','[]'::jsonb);
  IF v."ownerId" IS DISTINCT FROM NEW."orgId" OR NEW.quantity<=0 OR NEW."purchaseSnapshot" IS NULL
   OR jsonb_typeof(links)<>'array' OR jsonb_array_length(links)>49
   OR NEW."expenseItemId" IS DISTINCT FROM NEW."purchaseSnapshot"->>'expenseItemId'
   OR NEW."expenseRequestId" IS DISTINCT FROM (NEW."purchaseSnapshot"->>'requestId')::integer
   OR NEW."expenseRequestVersion" IS DISTINCT FROM (NEW."purchaseSnapshot"->>'version')::integer
   OR links @> jsonb_build_array(jsonb_build_object('expenseItemId',NEW."expenseItemId"))
  THEN RAISE EXCEPTION 'invalid inventory purchase links'; END IF;
  FOR item IN SELECT value FROM jsonb_array_elements(jsonb_build_array(NEW."purchaseSnapshot"-'additional')||links) LOOP
   PERFORM 1 FROM "ExpenseRequest" r JOIN "PartnerTransactionCost" c ON c."expenseRequestId"=r.id AND c."orgId"=r."orgId"
    WHERE r."orgId"=NEW."orgId" AND c.id=item->>'expenseItemId'
    AND (c."materialVariantId" IS NULL OR c."materialVariantId"=v.id OR baro_inventory_purchase_variant_matches(NEW."orgId",v.id,c."materialVariantId")) FOR SHARE OF r,c;
   IF NOT FOUND OR item IS DISTINCT FROM baro_inventory_purchase_source(NEW."orgId",v."masterId",item->>'expenseItemId',(item->>'version')::integer) THEN RAISE EXCEPTION 'INVENTORY_PURCHASE_CHANGED'; END IF;
  END LOOP;
 END IF;
 RETURN NEW;
END $$;

CREATE OR REPLACE FUNCTION baro_inventory_evidence_links() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 INSERT INTO "InventoryEvidence" SELECT NEW."orgId",NEW.id,x."expenseItemId",x."requestId",x.version
 FROM jsonb_to_recordset(NEW."purchaseSnapshot"->'additional') x("expenseItemId" text,"requestId" integer,version integer);
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS "InventoryMovement_evidence_links" ON "InventoryMovement";
CREATE TRIGGER "InventoryMovement_evidence_links" AFTER INSERT ON "InventoryMovement" FOR EACH ROW EXECUTE FUNCTION baro_inventory_evidence_links();

CREATE OR REPLACE FUNCTION baro_inventory_evidence_guard() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 IF TG_OP='INSERT' AND EXISTS(SELECT 1 FROM "InventoryMovement" m WHERE m."orgId"=NEW."orgId" AND m.id=NEW."movementId" AND m."purchaseSnapshot"->'additional' @> jsonb_build_array(to_jsonb(NEW)-'orgId'-'movementId')) THEN RETURN NEW; END IF;
 IF TG_OP='DELETE' AND NOT EXISTS(SELECT 1 FROM "InventoryMovement" WHERE "orgId"=OLD."orgId" AND id=OLD."movementId") THEN RETURN OLD; END IF;
 RAISE EXCEPTION 'immutable inventory evidence';
END $$;
DROP TRIGGER IF EXISTS "InventoryEvidence_guard" ON "InventoryEvidence";
CREATE TRIGGER "InventoryEvidence_guard" BEFORE INSERT OR UPDATE OR DELETE ON "InventoryEvidence" FOR EACH ROW EXECUTE FUNCTION baro_inventory_evidence_guard();

-- The purchase guard checks every source on approved edits.
DO $$ DECLARE definition text; BEGIN
 definition:=pg_get_functiondef('baro_inventory_update_matches("InventoryApprovalRequest","InventoryMovement","InventoryMovement")'::regprocedure);
 EXECUTE replace(definition,'before_row."purchaseSnapshot"=baro_inventory_purchase_source','(before_row."purchaseSnapshot"-''additional'')=baro_inventory_purchase_source');
END $$;

-- Keep the same correction locks on every linked expense line.
DO $$ DECLARE definition text; BEGIN
 definition:=pg_get_functiondef('baro_expense_variant_guard()'::regprocedure);
 IF position('InventoryEvidence' in definition)=0 THEN
  EXECUTE replace(definition,'m."expenseItemId"=NEW.id','(m."expenseItemId"=NEW.id OR EXISTS(SELECT 1 FROM "InventoryEvidence" e WHERE e."orgId"=m."orgId" AND e."movementId"=m.id AND e."expenseItemId"=NEW.id))');
 END IF;
 definition:=pg_get_functiondef('baro_paid_material_selection_matches(text,integer,jsonb)'::regprocedure);
 IF position('InventoryEvidence' in definition)=0 THEN
  EXECUTE replace(definition,'movement."expenseItemId"=c.id','(movement."expenseItemId"=c.id OR EXISTS(SELECT 1 FROM "InventoryEvidence" e WHERE e."orgId"=movement."orgId" AND e."movementId"=movement.id AND e."expenseItemId"=c.id))');
 END IF;
END $$;

DROP TRIGGER IF EXISTS "InventoryEvidence_record_usage_track" ON "InventoryEvidence";
CREATE TRIGGER "InventoryEvidence_record_usage_track" AFTER INSERT OR UPDATE ON "InventoryEvidence" FOR EACH ROW EXECUTE FUNCTION baro_record_usage_track();
