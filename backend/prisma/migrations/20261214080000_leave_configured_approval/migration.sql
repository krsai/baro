-- A saved empty line follows the same no-approval contract as other menus.
-- Existing nonempty request snapshots and all decisions remain immutable.
CREATE OR REPLACE FUNCTION baro_leave_approval_required() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE config jsonb;
BEGIN
 config=baro_approval_effective(NEW."orgId",'WORK_TIME','CREATE');
 IF coalesce(NEW.policy->>'noApprovalRequired','false')='true' THEN
  IF NEW.status<>'APPROVED' OR coalesce((config->>'revision')::bigint,0)<=0
  OR NEW.policy->'approverIds' IS DISTINCT FROM '[]'::jsonb
  OR config->'approverIds' IS DISTINCT FROM '[]'::jsonb
  OR (NEW.policy-ARRAY['noApprovalRequired','drafterRole','calendarSnapshot','requestedDays','baseApproverIds','leavePolicyVersion','shortageRequested','medicalCertificate']) IS DISTINCT FROM config
  THEN RAISE EXCEPTION 'WORK_TIME_APPROVERS_REQUIRED'; END IF;
 ELSIF NEW.status<>'PENDING' OR jsonb_typeof(NEW.policy->'approverIds') IS DISTINCT FROM 'array'
 OR jsonb_array_length(NEW.policy->'approverIds')=0 THEN RAISE EXCEPTION 'WORK_TIME_APPROVERS_REQUIRED'; END IF;
 IF NOT EXISTS(SELECT 1 FROM "Employee" WHERE id=NEW."drafterId" AND "orgId"=NEW."orgId" AND status='ACTIVE' AND "orgRole"::text IN('ADMIN','OPERATOR','ACCOUNTANT','WORKER')) THEN RAISE EXCEPTION 'WORK_TIME_ACCESS_DENIED'; END IF;
 IF NEW."employeeId"=NEW."drafterId" AND NOT baro_policy_drafter_matches(NEW."orgId",NEW."drafterId",config) THEN RAISE EXCEPTION 'WORK_TIME_ACCESS_DENIED'; END IF;
 RETURN NEW;
END $$;
CREATE OR REPLACE FUNCTION baro_leave_configured_approval_ready() RETURNS boolean LANGUAGE sql IMMUTABLE AS $$ SELECT true $$;

-- Evidence is still mandatory. Only a request proven to use a saved empty
-- policy may finish without an additional medical/shortage approval step.
DO $$ DECLARE definition text; BEGIN
 definition:=pg_get_functiondef('baro_medical_attachment_guard()'::regprocedure);
 IF position('r.policy->>''noApprovalRequired''' in definition)=0 THEN
  definition:=replace(definition,'r.status=''PENDING''','(r.status=''PENDING'' OR r.status=''APPROVED'' AND r.policy->>''noApprovalRequired''=''true'' AND r.policy->''approverIds''=''[]''::jsonb)');
  EXECUTE definition;
 END IF;
 definition:=pg_get_functiondef('baro_leave_policy_guard()'::regprocedure);
 IF position('configured empty leave line' in definition)=0 THEN
  definition:=replace(definition,'OR NOT EXISTS(SELECT 1 FROM "WorkTimeStep" WHERE "requestId"=r.id AND "orgId"=r."orgId")',
   'OR (NOT EXISTS(SELECT 1 FROM "WorkTimeStep" WHERE "requestId"=r.id AND "orgId"=r."orgId") AND NOT (r.policy->>''noApprovalRequired''=''true'' AND r.policy->''approverIds''=''[]''::jsonb))');
  definition:=replace(definition,'IF r.policy->>''shortageRequested''=''true'' AND',
   'IF r.policy->>''shortageRequested''=''true'' AND NOT (r.policy->>''noApprovalRequired''=''true'' AND r.policy->''approverIds''=''[]''::jsonb) /* configured empty leave line */ AND');
  EXECUTE definition;
 END IF;
END $$;
