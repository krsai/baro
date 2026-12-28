-- Keep historical approvals and audit receipts intact. A paired code correction
-- temporarily voids payments, so also check the original approval snapshot.
CREATE OR REPLACE FUNCTION baro_expense_has_payment(company_id integer,request_id integer)
RETURNS boolean LANGUAGE sql STABLE AS $$
 SELECT EXISTS(SELECT 1 FROM "PartnerTransactionCost" c
 JOIN "BankLedgerEvidenceAllocation" a ON a."expenseItemId"=c.id AND a."orgId"=company_id
 JOIN "BankLedgerEntry" e ON e.id=a."entryId" AND e."orgId"=company_id
 WHERE c."orgId"=company_id AND c."expenseRequestId"=request_id AND e."voidedAt" IS NULL);
$$;
-- Evidence amendments require an actual independently approved change. No existing
-- expense, payment, allocation, file or approval snapshot is backfilled or rewritten.
CREATE OR REPLACE FUNCTION baro_expense_evidence_review_authorized(company_id integer,request_id integer)
RETURNS boolean LANGUAGE sql STABLE AS $$
 SELECT EXISTS(SELECT 1 FROM "ChangeApprovalRequest" r
 WHERE r.id=current_setting('baro.change_request_id',true) AND r."orgId"=company_id AND r."expenseRequestId"=request_id
 AND NOT coalesce((r."beforeSnapshot"->'document'->>'bankReconciled')::boolean,false)
 AND NOT baro_expense_has_payment(company_id,request_id)
 AND r.menu='EXPENSE' AND r.operation='UPDATE' AND r.status='APPROVED'
 AND r."decidedByEmployeeId"::text=current_setting('baro.change_approver',true)
 AND r."requestedByEmployeeId"<>r."decidedByEmployeeId"
 AND NOT coalesce((r.policy->>'autoApproved')::boolean,false)
 AND NOT coalesce((r.policy->>'noApprovalRequired')::boolean,false)
 AND jsonb_array_length(r.policy->'resolvedStages')>0);
$$;

CREATE OR REPLACE FUNCTION baro_paid_expense_evidence_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF NEW.menu='EXPENSE' AND NEW.operation='UPDATE'
 AND (NEW.payload->>'evidenceOnly'='true' OR NEW.policy->>'evidenceChanged'='true')
 AND baro_expense_has_payment(NEW."orgId",NEW."expenseRequestId") THEN
  RAISE EXCEPTION 'PAID_EXPENSE_EVIDENCE_LOCKED';
 END IF;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS "ChangeApprovalRequest_paid_evidence_guard" ON "ChangeApprovalRequest";
CREATE TRIGGER "ChangeApprovalRequest_paid_evidence_guard" BEFORE INSERT ON "ChangeApprovalRequest"
 FOR EACH ROW EXECUTE FUNCTION baro_paid_expense_evidence_guard();

-- Remove the temporary original-author exception without replacing other approval rules.
DO $$ DECLARE definition text; updated text;
BEGIN
 SELECT pg_get_functiondef('baro_expense_decision_guard()'::regprocedure) INTO definition;
 IF position('evidenceMaintenance' in definition)>0 THEN
  updated=replace(definition,
   '(r."createdByEmployeeId"<>NEW."employeeId" OR (baro_expense_evidence_change_authorized(NEW."orgId",NEW."requestId") AND EXISTS(SELECT 1 FROM "ChangeApprovalRequest" maintenance WHERE maintenance.id=current_setting(''baro.change_request_id'',true) AND maintenance.policy->>''evidenceMaintenance''=''true'' AND maintenance."decidedByEmployeeId"=NEW."employeeId")))',
   'r."createdByEmployeeId"<>NEW."employeeId"');
  IF updated=definition THEN RAISE EXCEPTION 'EXPENSE_EVIDENCE_MAINTENANCE_GUARD_MISSING'; END IF;
  EXECUTE updated;
 END IF;
END $$;
-- Rollback: keep the independent-review guard active and suspend evidence changes.
