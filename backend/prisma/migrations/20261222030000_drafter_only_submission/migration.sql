-- Preserve existing policies, requests and immutable decisions.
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
 AND length(reason)<=1000 AND (operation<>'DELETE' OR length(trim(reason))>0 OR coalesce(policy->>'noApprovalRequired'='true',false) AND baro_approval_no_line(policy) OR baro_final_drafter_allowed(policy,"orgId","requestedByEmployeeId"))
 AND status IN ('PENDING','APPROVED','REJECTED')
 AND (status='PENDING' AND "decidedAt" IS NULL AND "appliedAt" IS NULL AND "decidedByEmployeeId" IS NULL
 OR status='APPROVED' AND "decidedAt" IS NOT NULL AND "appliedAt" IS NOT NULL AND "decidedByEmployeeId" IS NOT NULL
 OR status='REJECTED' AND "decidedAt" IS NOT NULL AND "decidedByEmployeeId" IS NOT NULL AND "appliedAt" IS NULL));
CREATE OR REPLACE FUNCTION baro_drafter_only_submission_ready() RETURNS boolean LANGUAGE sql IMMUTABLE AS $$ SELECT true $$;

-- Real approval requests still require their reasons. Only verified immediate
-- processing may omit the extra request reason; historical requests stay intact.
CREATE OR REPLACE FUNCTION baro_change_request_reason_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE trimmed_reason text;
BEGIN
 trimmed_reason:=btrim(COALESCE(NEW.reason,''),E' \t\n\r\f'||U&'\000B\00A0\1680\2000\2001\2002\2003\2004\2005\2006\2007\2008\2009\200A\2028\2029\202F\205F\3000\FEFF');
 IF NEW.operation IN ('UPDATE','DELETE') AND (length(trimmed_reason)>1000 OR length(trimmed_reason)=0 AND NOT (coalesce(NEW.policy->>'noApprovalRequired'='true',false) AND baro_approval_no_line(NEW.policy) OR baro_final_drafter_allowed(NEW.policy,NEW."orgId",NEW."requestedByEmployeeId"))) THEN RAISE EXCEPTION 'CHANGE_REASON_REQUIRED'; END IF;
 RETURN NEW;
END $$;
