-- Add an independent non-financial deletion policy. Existing decisions are unchanged.
INSERT INTO "SystemSetting"(key,value,"updatedAt") SELECT 'APPROVAL_DEFAULT:SHIPPING:DELETE',value,now() FROM "SystemSetting" WHERE key='APPROVAL_DEFAULT:INVENTORY:DELETE' ON CONFLICT(key) DO NOTHING;
ALTER TABLE "ChangeApprovalRequest" DROP CONSTRAINT IF EXISTS "ChangeApprovalRequest_state_check";
ALTER TABLE "ChangeApprovalRequest" ADD CONSTRAINT "ChangeApprovalRequest_state_check" CHECK(menu IN ('EXPENSE','BANK_LEDGER','INVOICE','SHIPPING') AND operation IN ('CREATE','UPDATE','DELETE') AND (operation='CREATE' AND (menu='BANK_LEDGER' AND "sourceKind"='batch' OR menu='INVOICE' AND "sourceKind"='invoiceDraft') AND num_nonnulls("expenseRequestId","ledgerEntryId","legacyCostId","legacyRecordId","invoiceId")=0 OR operation<>'CREATE' AND (num_nonnulls("expenseRequestId","ledgerEntryId","legacyCostId","legacyRecordId","invoiceId")=1 OR (menu='SHIPPING' AND operation='DELETE' AND "sourceKind"='shipping' AND num_nonnulls("expenseRequestId","ledgerEntryId","legacyCostId","legacyRecordId","invoiceId")=0 AND "beforeSnapshot"->'shipping'->>'id'="sourceId") OR (menu='INVOICE' AND "sourceKind"='invoice' AND "invoiceId" IS NULL AND "beforeSnapshot"->'invoice'->>'id'="sourceId"))) AND length(reason)<=1000 AND (operation<>'DELETE' OR length(trim(reason))>0) AND status IN ('PENDING','APPROVED','REJECTED') AND (status='PENDING' AND "decidedAt" IS NULL AND "appliedAt" IS NULL AND "decidedByEmployeeId" IS NULL OR status='APPROVED' AND "decidedAt" IS NOT NULL AND "appliedAt" IS NOT NULL AND "decidedByEmployeeId" IS NOT NULL OR status='REJECTED' AND "decidedAt" IS NOT NULL AND "decidedByEmployeeId" IS NOT NULL AND "appliedAt" IS NULL));
CREATE OR REPLACE FUNCTION baro_shipping_deletion_approval_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_TABLE_NAME='FreightJob' THEN
  IF NOT EXISTS(SELECT 1 FROM "ChangeApprovalRequest" r WHERE r.id=current_setting('baro.change_request_id',true) AND r.menu='SHIPPING' AND r.operation='DELETE' AND r.status='APPROVED' AND r."sourceId"=OLD.id AND r."sourceVersion"=OLD.version AND r."orgId"=COALESCE(OLD."requestCreatedByOrgId",OLD."orgId") AND r."decidedByEmployeeId"::text=current_setting('baro.change_approver',true) AND r."requestedByEmployeeId"<>r."decidedByEmployeeId") THEN RAISE EXCEPTION 'SHIPPING_APPROVAL_REQUIRED'; END IF;
  RETURN OLD;
 END IF;
 IF NEW.menu<>'SHIPPING' THEN RETURN NEW; END IF;
 IF NEW.operation<>'DELETE' OR NEW."sourceKind"<>'shipping' OR COALESCE(NEW.policy->>'autoApproved','false')<>'false' OR COALESCE(NEW.policy->>'highestSelfDeletion','false')<>'false' OR COALESCE(NEW.policy->>'noApprovalRequired','false')<>'false' OR COALESCE(NEW.policy->>'exempt','false')<>'false' OR jsonb_array_length(NEW.policy->'resolvedStages')=0 OR EXISTS(SELECT 1 FROM jsonb_array_elements(NEW.policy->'resolvedStages') s WHERE s->>'employeeId'=NEW."requestedByEmployeeId"::text) THEN RAISE EXCEPTION 'SHIPPING_APPROVAL_REQUIRED'; END IF;
 IF TG_OP='INSERT' AND (COALESCE(jsonb_array_length(NEW.policy->'config'->'stages'),0)=0 OR jsonb_array_length(NEW.policy->'config'->'stages')<>jsonb_array_length(NEW.policy->'resolvedStages') OR EXISTS(SELECT 1 FROM jsonb_array_elements(NEW.policy->'resolvedStages') WITH ORDINALITY s(value,n) WHERE NOT baro_inventory_stage_eligible(NEW."orgId",(s.value->>'employeeId')::integer,NEW.policy->'config'->'stages'->(s.n::integer-1)))) THEN RAISE EXCEPTION 'SHIPPING_APPROVAL_REQUIRED'; END IF;
 IF TG_OP='INSERT' AND (NOT baro_approval_snapshot_matches(NEW."orgId",'SHIPPING','DELETE',NEW.policy->'config') OR NOT EXISTS(SELECT 1 FROM "FreightJob" j WHERE j.id=NEW."sourceId" AND j.version=NEW."sourceVersion" AND COALESCE(j."requestCreatedByOrgId",j."orgId")=NEW."orgId" AND j.status='DRAFT' AND j."receiptStatus" IN ('PENDING','ACCEPTED','REJECTED') AND baro_shipping_unused(j.id))) THEN RAISE EXCEPTION 'SHIPPING_DELETE_BLOCKED'; END IF;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS "FreightJob_deletion_approval_guard" ON "FreightJob";
CREATE TRIGGER "FreightJob_deletion_approval_guard" BEFORE DELETE ON "FreightJob" FOR EACH ROW EXECUTE FUNCTION baro_shipping_deletion_approval_guard();
DROP TRIGGER IF EXISTS "ChangeApprovalRequest_shipping_guard" ON "ChangeApprovalRequest";
CREATE TRIGGER "ChangeApprovalRequest_shipping_guard" BEFORE INSERT OR UPDATE ON "ChangeApprovalRequest" FOR EACH ROW EXECUTE FUNCTION baro_shipping_deletion_approval_guard();
CREATE OR REPLACE FUNCTION baro_shipping_deletion_applied_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE r "ChangeApprovalRequest";
BEGIN
 SELECT * INTO r FROM "ChangeApprovalRequest" WHERE id=NEW.id;
 IF r.menu='SHIPPING' AND r.status='APPROVED' AND (EXISTS(SELECT 1 FROM "FreightJob" WHERE id=r."sourceId") OR r.result->>'deleted' IS DISTINCT FROM 'true' OR r.result->>'id' IS DISTINCT FROM r."sourceId") THEN RAISE EXCEPTION 'CHANGE_NOT_APPLIED'; END IF;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS "ChangeApprovalRequest_shipping_applied" ON "ChangeApprovalRequest";
CREATE CONSTRAINT TRIGGER "ChangeApprovalRequest_shipping_applied" AFTER INSERT OR UPDATE ON "ChangeApprovalRequest" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION baro_shipping_deletion_applied_guard();
-- Existing history cleanup guards must require the same approved receipt too.
DO $$ DECLARE definition text; BEGIN
 definition:=pg_get_functiondef('baro_shipping_delete_allowed(text)'::regprocedure);
 IF position('SHIPPING' in definition)=0 THEN
  definition:=replace(definition,'AND baro_shipping_unused(j.id)', 'AND baro_shipping_unused(j.id) AND EXISTS(SELECT 1 FROM "ChangeApprovalRequest" r WHERE r.id=current_setting(''baro.change_request_id'',true) AND r.menu=''SHIPPING'' AND r.operation=''DELETE'' AND r.status=''APPROVED'' AND r."sourceId"=j.id AND r."sourceVersion"=j.version AND r."orgId"=e."orgId" AND r."decidedByEmployeeId"=e.id AND r."requestedByEmployeeId"<>e.id)');EXECUTE definition;
 END IF;
END $$;
