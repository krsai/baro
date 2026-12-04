-- Temporary highest-admin evidence-only maintenance exception. Keep approval/audit receipts.
CREATE OR REPLACE FUNCTION baro_expense_evidence_review_authorized(company_id integer,request_id integer)
RETURNS boolean LANGUAGE sql STABLE AS $$
 SELECT EXISTS(SELECT 1 FROM "ChangeApprovalRequest" r
 WHERE r.id=current_setting('baro.change_request_id',true) AND r."orgId"=company_id AND r."expenseRequestId"=request_id
 AND r.menu='EXPENSE' AND r.operation='UPDATE' AND r.status='APPROVED'
 AND r."decidedByEmployeeId"::text=current_setting('baro.change_approver',true)
 AND NOT coalesce((r.policy->>'noApprovalRequired')::boolean,false)
 AND jsonb_array_length(r.policy->'resolvedStages')>0
 AND ((r."requestedByEmployeeId"<>r."decidedByEmployeeId" AND NOT coalesce((r.policy->>'autoApproved')::boolean,false))
 OR (r.payload->>'evidenceOnly'='true' AND r.policy->>'evidenceMaintenance'='true'
 AND r.policy->>'autoApproved'='true' AND r.policy->>'exemptionReason'='FINAL_DRAFTER'
 AND r."requestedByEmployeeId"=r."decidedByEmployeeId"
 AND EXISTS(SELECT 1 FROM "Employee" e JOIN "EmployeeGrade" g ON g.id=e."gradeId" AND g."orgId"=e."orgId"
 WHERE e.id=r."requestedByEmployeeId" AND e."orgId"=company_id
 AND baro_highest_company_approver(e.id,e."orgId",g."setId")))));
$$;
-- To close maintenance: stop issuing evidenceMaintenance policies and restore the
-- independent-review helper from 20261204030000. Preserve all historic receipts/files.

-- Extend only the original-author condition for the verified maintenance receipt.
DO $$ DECLARE definition text; updated text;
BEGIN
 SELECT pg_get_functiondef('baro_expense_decision_guard()'::regprocedure) INTO definition;
 IF position('evidenceMaintenance' in definition)=0 THEN
  updated=replace(definition,'r."createdByEmployeeId"<>NEW."employeeId"',
   '(r."createdByEmployeeId"<>NEW."employeeId" OR (baro_expense_evidence_change_authorized(NEW."orgId",NEW."requestId") AND EXISTS(SELECT 1 FROM "ChangeApprovalRequest" maintenance WHERE maintenance.id=current_setting(''baro.change_request_id'',true) AND maintenance.policy->>''evidenceMaintenance''=''true'' AND maintenance."decidedByEmployeeId"=NEW."employeeId")))');
  IF updated=definition THEN RAISE EXCEPTION 'EXPENSE_EVIDENCE_MAINTENANCE_GUARD_MISSING'; END IF;
  EXECUTE updated;
 END IF;
END $$;
