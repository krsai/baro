-- Keep the immutable business reason separate from the exact inventory policy snapshot.
ALTER TABLE "InventoryApprovalRequest" ADD COLUMN IF NOT EXISTS "requestReason" text;
CREATE OR REPLACE FUNCTION baro_inventory_reason_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF NEW."requestReason" IS DISTINCT FROM OLD."requestReason" THEN RAISE EXCEPTION 'CHANGE_REASON_IMMUTABLE'; END IF;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS "InventoryApprovalRequest_reason_guard" ON "InventoryApprovalRequest";
CREATE TRIGGER "InventoryApprovalRequest_reason_guard" BEFORE UPDATE ON "InventoryApprovalRequest"
 FOR EACH ROW EXECUTE FUNCTION baro_inventory_reason_guard();

-- Retain existing state constraints and support the separately authorized highest-company self deletion.
ALTER TABLE "ChangeApprovalRequest" DROP CONSTRAINT IF EXISTS "ChangeApprovalRequest_state_check";
ALTER TABLE "ChangeApprovalRequest" ADD CONSTRAINT "ChangeApprovalRequest_state_check" CHECK(
 menu IN ('EXPENSE','BANK_LEDGER','INVOICE','SHIPPING') AND operation IN ('CREATE','UPDATE','DELETE')
 AND (operation='CREATE' AND (menu='BANK_LEDGER' AND "sourceKind"='batch' OR menu='INVOICE' AND "sourceKind"='invoiceDraft'
  OR menu='SHIPPING' AND "sourceKind"='shippingDraft')
  AND num_nonnulls("expenseRequestId","ledgerEntryId","legacyCostId","legacyRecordId","invoiceId")=0
 OR operation<>'CREATE' AND (num_nonnulls("expenseRequestId","ledgerEntryId","legacyCostId","legacyRecordId","invoiceId")=1
  OR menu='SHIPPING' AND "sourceKind"='shipping' AND num_nonnulls("expenseRequestId","ledgerEntryId","legacyCostId","legacyRecordId","invoiceId")=0
   AND "beforeSnapshot"->'shipping'->>'id'="sourceId"
  OR menu='INVOICE' AND "sourceKind"='invoice' AND "invoiceId" IS NULL AND "beforeSnapshot"->'invoice'->>'id'="sourceId"))
 AND length(reason)<=1000 AND (operation<>'DELETE' OR
  (menu='EXPENSE' AND "expenseRequestId" IS NOT NULL AND policy->>'highestSelfDeletion'='true'
   AND jsonb_array_length(policy->'resolvedStages')=1 AND policy->'resolvedStages'->0->>'employeeId'="requestedByEmployeeId"::text) IS TRUE OR length(trim(reason))>0 OR coalesce(policy->>'noApprovalRequired'='true',false) AND baro_approval_no_line(policy) OR baro_final_drafter_allowed(policy,"orgId","requestedByEmployeeId"))
 AND status IN ('PENDING','APPROVED','REJECTED')
 AND (status='PENDING' AND "decidedAt" IS NULL AND "appliedAt" IS NULL AND "decidedByEmployeeId" IS NULL
 OR status='APPROVED' AND "decidedAt" IS NOT NULL AND "appliedAt" IS NOT NULL AND "decidedByEmployeeId" IS NOT NULL
 OR status='REJECTED' AND "decidedAt" IS NOT NULL AND "decidedByEmployeeId" IS NOT NULL AND "appliedAt" IS NULL));

CREATE OR REPLACE FUNCTION baro_change_request_reason_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE trimmed_reason text;
BEGIN
 trimmed_reason:=btrim(COALESCE(NEW.reason,''),E' \t\n\r\f'||U&'\000B\00A0\1680\2000\2001\2002\2003\2004\2005\2006\2007\2008\2009\200A\2028\2029\202F\205F\3000\FEFF');
 IF length(trimmed_reason)>1000 THEN RAISE EXCEPTION 'CHANGE_REASON_REQUIRED'; END IF;
 IF length(trimmed_reason)>0 THEN RETURN NEW; END IF;
 IF NEW.policy->>'noApprovalRequired'='true' AND baro_approval_no_line(NEW.policy)
    OR baro_final_drafter_allowed(NEW.policy,NEW."orgId",NEW."requestedByEmployeeId") THEN RETURN NEW; END IF;
 IF NEW.menu='EXPENSE' AND NEW.operation='DELETE' AND NEW."expenseRequestId" IS NOT NULL
    AND NEW.policy->>'highestSelfDeletion'='true' AND jsonb_array_length(NEW.policy->'resolvedStages')=1
    AND NEW.policy->'resolvedStages'->0->>'employeeId'=NEW."requestedByEmployeeId"::text
    AND EXISTS (SELECT 1 FROM "Employee" e JOIN "EmployeeGrade" g ON g.id=e."gradeId" AND g."orgId"=e."orgId"
      WHERE e.id=NEW."requestedByEmployeeId" AND e."orgId"=NEW."orgId" AND baro_highest_company_approver(e.id,e."orgId",g."setId"))
 THEN RETURN NEW; END IF;
 RAISE EXCEPTION 'CHANGE_REASON_REQUIRED';
END $$;
