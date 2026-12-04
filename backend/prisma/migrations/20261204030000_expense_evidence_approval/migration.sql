-- Evidence amendments require an actual independently approved change. No existing
-- expense, payment, allocation, file or approval snapshot is backfilled or rewritten.
CREATE OR REPLACE FUNCTION baro_expense_evidence_review_authorized(company_id integer,request_id integer)
RETURNS boolean LANGUAGE sql STABLE AS $$
 SELECT EXISTS(SELECT 1 FROM "ChangeApprovalRequest" r
 WHERE r.id=current_setting('baro.change_request_id',true) AND r."orgId"=company_id AND r."expenseRequestId"=request_id
 AND r.menu='EXPENSE' AND r.operation='UPDATE' AND r.status='APPROVED'
 AND r."decidedByEmployeeId"::text=current_setting('baro.change_approver',true)
 AND r."requestedByEmployeeId"<>r."decidedByEmployeeId"
 AND NOT coalesce((r.policy->>'autoApproved')::boolean,false)
 AND NOT coalesce((r.policy->>'noApprovalRequired')::boolean,false)
 AND jsonb_array_length(r.policy->'resolvedStages')>0);
$$;
CREATE OR REPLACE FUNCTION baro_expense_evidence_change_authorized(company_id integer,request_id integer)
RETURNS boolean LANGUAGE sql STABLE AS $$
 SELECT baro_expense_evidence_review_authorized(company_id,request_id)
 AND EXISTS(SELECT 1 FROM "ChangeApprovalRequest" r WHERE r.id=current_setting('baro.change_request_id',true) AND r.payload->>'evidenceOnly'='true');
$$;
CREATE OR REPLACE FUNCTION baro_expense_evidence_change_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE r "ChangeApprovalRequest";
BEGIN
 IF NEW."evidenceFiles" IS DISTINCT FROM OLD."evidenceFiles" THEN
  SELECT * INTO r FROM "ChangeApprovalRequest" WHERE id=current_setting('baro.change_request_id',true);
  IF NOT baro_expense_evidence_review_authorized(OLD."orgId",OLD.id) OR OLD.version IS DISTINCT FROM r."sourceVersion"
   OR NEW."evidenceFiles" IS DISTINCT FROM r.payload->'evidenceFiles'
   THEN RAISE EXCEPTION 'EXPENSE_EVIDENCE_APPROVAL_REQUIRED'; END IF;
 END IF;
 IF NOT baro_expense_evidence_change_authorized(OLD."orgId",OLD.id) THEN RETURN NEW; END IF;
 SELECT * INTO r FROM "ChangeApprovalRequest" WHERE id=current_setting('baro.change_request_id',true);
 IF NEW.version<>OLD.version+1 OR OLD.version<>r."sourceVersion"
 OR NEW."updatedByEmployeeId"<>r."requestedByEmployeeId"
 OR (to_jsonb(NEW)-ARRAY['evidenceFiles','version','updatedAt','updatedByEmployeeId']) IS DISTINCT FROM (to_jsonb(OLD)-ARRAY['evidenceFiles','version','updatedAt','updatedByEmployeeId'])
 OR jsonb_typeof(NEW."evidenceFiles") IS DISTINCT FROM 'array' OR jsonb_array_length(NEW."evidenceFiles")=0
 OR NEW."evidenceFiles" IS DISTINCT FROM r.payload->'evidenceFiles'
 THEN RAISE EXCEPTION 'EXPENSE_EVIDENCE_CHANGE_MISMATCH'; END IF;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS "ExpenseRequest_evidence_change_guard" ON "ExpenseRequest";
CREATE TRIGGER "ExpenseRequest_evidence_change_guard" BEFORE UPDATE ON "ExpenseRequest" FOR EACH ROW EXECUTE FUNCTION baro_expense_evidence_change_guard();
CREATE OR REPLACE FUNCTION baro_reconciled_expense_guard() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 IF TG_OP='UPDATE' AND baro_expense_evidence_change_authorized(OLD."orgId",OLD.id) THEN RETURN NEW; END IF;
 IF EXISTS(SELECT 1 FROM "PartnerTransactionCost" c JOIN "BankLedgerEvidenceAllocation" a ON a."expenseItemId"=c.id JOIN "BankLedgerEntry" e ON e.id=a."entryId"
 WHERE c."expenseRequestId"=OLD.id AND e."voidedAt" IS NULL) THEN RAISE EXCEPTION 'EXPENSE_ALREADY_RECONCILED'; END IF;
 IF TG_OP='DELETE' THEN RETURN OLD; END IF;RETURN NEW;
END $$;
-- Retain every existing role, exclusion, delegation and turn check; extend only
-- the paid-request condition for actual evidence-amendment approval receipts.
DO $$ DECLARE definition text; updated text;
BEGIN
 SELECT pg_get_functiondef('baro_expense_decision_guard()'::regprocedure) INTO definition;
 IF position('baro_expense_evidence_change_authorized' in definition)=0 THEN
  updated=replace(definition,'THEN RAISE EXCEPTION ''EXPENSE_ALREADY_RECONCILED'';',
   'AND NOT baro_expense_evidence_change_authorized(NEW."orgId",NEW."requestId") THEN RAISE EXCEPTION ''EXPENSE_ALREADY_RECONCILED'';');
  IF updated=definition THEN RAISE EXCEPTION 'EXPENSE_EVIDENCE_APPROVAL_GUARD_MISSING'; END IF;
  EXECUTE updated;
 END IF;
END $$;
-- Rollback: stop evidence-only submissions; retain files, versions, immutable
-- change/audit receipts and the compatible approval guards. Never undo old approvals.
