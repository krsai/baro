-- New leave requests always require a real, separate approval line. Existing
-- requests, decisions, attendance and frozen payroll are not rewritten.
CREATE OR REPLACE FUNCTION baro_leave_approval_required() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE config jsonb;
BEGIN
 IF NEW.status<>'PENDING' OR coalesce(NEW.policy->>'noApprovalRequired','false')='true'
 OR jsonb_typeof(NEW.policy->'approverIds') IS DISTINCT FROM 'array'
 OR jsonb_array_length(NEW.policy->'approverIds')=0 THEN RAISE EXCEPTION 'WORK_TIME_APPROVERS_REQUIRED'; END IF;
 IF NOT EXISTS(SELECT 1 FROM "Employee" WHERE id=NEW."drafterId" AND "orgId"=NEW."orgId" AND status='ACTIVE' AND "orgRole"::text IN('ADMIN','OPERATOR','ACCOUNTANT','WORKER')) THEN RAISE EXCEPTION 'WORK_TIME_ACCESS_DENIED'; END IF;
 -- The actual proxy acts under their own identity. Self-drafter grade scopes
 -- never prevent an otherwise authorized colleague from submitting a proxy.
 IF NEW."employeeId"=NEW."drafterId" THEN
  config=baro_approval_effective(NEW."orgId",'WORK_TIME','CREATE');
  IF NOT baro_policy_drafter_matches(NEW."orgId",NEW."drafterId",config) THEN RAISE EXCEPTION 'WORK_TIME_ACCESS_DENIED'; END IF;
 END IF;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS "WorkTimeRequest_drafter_scope_guard" ON "WorkTimeRequest";
CREATE TRIGGER "WorkTimeRequest_drafter_scope_guard" BEFORE INSERT ON "WorkTimeRequest" FOR EACH ROW EXECUTE FUNCTION baro_leave_approval_required();
-- Rollback must retain this insert guard and a compatible approval-aware app.
