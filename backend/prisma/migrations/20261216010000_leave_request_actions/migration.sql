-- Preserve every submitted document/decision. Updates are replacement requests;
-- deletion is an approved cancellation, never a physical history deletion.
CREATE OR REPLACE FUNCTION baro_approval_local_key(company integer,menu text,operation text) RETURNS text LANGUAGE sql IMMUTABLE AS $$
 SELECT CASE WHEN menu='WORK_TIME' AND operation='CREATE' THEN 'WORK_TIME_POLICY:'||company WHEN menu='EXPENSE' AND operation='CREATE' THEN 'EXPENSE_APPROVAL_POLICY:'||company ELSE 'APPROVAL_POLICY:'||menu||':'||operation||':'||company END
$$;
DO $$ DECLARE op text; row record; BEGIN
 FOREACH op IN ARRAY ARRAY['UPDATE','DELETE'] LOOP
  INSERT INTO "SystemSetting"(key,value,"updatedAt") SELECT 'APPROVAL_DEFAULT:WORK_TIME:'||op,
   jsonb_build_object('revision',1,'sourceOrgId',value->'sourceOrgId','policy',value->'policy'),now()
   FROM "SystemSetting" WHERE key='APPROVAL_DEFAULT:WORK_TIME:CREATE' ON CONFLICT(key) DO NOTHING;
  FOR row IN SELECT key,value FROM "SystemSetting" WHERE key ~ '^WORK_TIME_POLICY:[0-9]+$' LOOP
   INSERT INTO "SystemSetting"(key,value,"updatedAt") VALUES('APPROVAL_POLICY:WORK_TIME:'||op||':'||split_part(row.key,':',2),row.value,now()) ON CONFLICT(key) DO NOTHING;
  END LOOP;
 END LOOP;
END $$;

CREATE OR REPLACE FUNCTION baro_leave_effective_policy(company int,operation text) RETURNS jsonb LANGUAGE sql STABLE AS $$
 SELECT baro_approval_effective(company,'WORK_TIME',operation)||'{"proxyRoles":["ADMIN","OPERATOR","ACCOUNTANT","WORKER"]}'::jsonb
$$;

ALTER TABLE "WorkTimeRequest" DROP CONSTRAINT "WorkTimeRequest_values_check";
ALTER TABLE "WorkTimeRequest" ADD CONSTRAINT "WorkTimeRequest_values_check" CHECK (
 kind IN ('OVERTIME','SPECIAL','ANNUAL','ANNUAL_AM','ANNUAL_PM','PAID','UNPAID','BUSINESS_TRIP','SICK') AND
 status IN ('PENDING','APPROVED','REJECTED','WITHDRAWN','CANCELLED') AND revision>=0 AND
 "startDate" ~ '^20[0-9]{2}-[0-9]{2}-[0-9]{2}$' AND "endDate">="startDate" AND
 length(reason)<=1000 AND ("requestedMinutes" IS NULL OR "requestedMinutes" BETWEEN 1 AND 1440) AND
 ("approvedMinutes" IS NULL OR "approvedMinutes" BETWEEN 1 AND "requestedMinutes"));

CREATE OR REPLACE FUNCTION baro_leave_change_authorized(source_id text,company int,source_revision int,actor int) RETURNS boolean LANGUAGE sql STABLE AS $$
 SELECT EXISTS(SELECT 1 FROM "WorkTimeRequest" r WHERE r."orgId"=company AND r.policy->>'sourceRequestId'=source_id
 AND r.policy->>'sourceRevision'=source_revision::text AND r.policy->>'operation' IN('UPDATE','DELETE') AND r.status='APPROVED'
 AND (r.policy->>'noApprovalRequired'='true' AND r."drafterId"=actor OR EXISTS(SELECT 1 FROM "WorkTimeDecision" d
  WHERE d."requestId"=r.id AND d."orgId"=company AND d."actorId"=actor AND d.decision='APPROVED' AND d.position=(SELECT max(position) FROM "WorkTimeStep" WHERE "requestId"=r.id))))
$$;

DO $$ DECLARE definition text; metadata text:='''operation'',''sourceRequestId'',''sourceRevision'',''sourceSnapshot'',''lateApplication'',''lateWarningCode'''; BEGIN
 definition:=pg_get_functiondef('baro_work_time_guard()'::regprocedure);
 IF position('baro_leave_change_authorized' in definition)=0 THEN
  definition:=replace(definition,'IF OLD.status=''APPROVED'' AND NEW.status=''CANCELLED'' THEN',
   'IF NEW.status=''CANCELLED'' AND baro_leave_change_authorized(OLD.id,OLD."orgId",OLD.revision,a) THEN NULL; ELSIF OLD.status=''APPROVED'' AND NEW.status=''CANCELLED'' THEN');
  definition:=replace(definition,'WHERE "cancelsRequestId"=OLD.id AND "orgId"=OLD."orgId" AND status=''APPROVED''',
   'WHERE "cancelsRequestId"=OLD.id AND "orgId"=OLD."orgId" AND status=''APPROVED'' AND NOT policy ? ''operation''');
 END IF;
 IF position('''lateWarningCode''' in definition)=0 THEN
  definition:=replace(definition,'''shortageRequested'',''medicalCertificate'']','''shortageRequested'',''medicalCertificate'','||metadata||']');
 END IF;
 definition:=replace(definition,'baro_approval_effective(NEW."orgId",''WORK_TIME'',''CREATE'')','baro_leave_effective_policy(NEW."orgId",coalesce(NEW.policy->>''operation'',''CREATE''))');
 EXECUTE definition;
 definition:=pg_get_functiondef('baro_leave_approval_required()'::regprocedure);
 IF position('''lateWarningCode''' in definition)=0 THEN
  definition:=replace(definition,'''shortageRequested'',''medicalCertificate'']','''shortageRequested'',''medicalCertificate'','||metadata||']');
 END IF;
 definition:=replace(definition,'baro_approval_effective(NEW."orgId",''WORK_TIME'',''CREATE'')','baro_leave_effective_policy(NEW."orgId",coalesce(NEW.policy->>''operation'',''CREATE''))');
 EXECUTE definition;
 definition:=pg_get_functiondef('baro_leave_policy_guard()'::regprocedure);
 definition:=replace(definition,'IF r.kind IN (''ANNUAL'',''ANNUAL_AM'',''ANNUAL_PM'') AND r."startDate"<=to_char(r."createdAt" AT TIME ZONE ''UTC'' AT TIME ZONE ''Asia/Ho_Chi_Minh'',''YYYY-MM-DD'') THEN RAISE EXCEPTION ''WORK_TIME_ADVANCE_REQUIRED''; END IF;',
  '-- Late annual/half-day requests retain a warning, without automatic HR penalties.');
 EXECUTE definition;
 definition:=pg_get_functiondef('baro_medical_attachment_guard()'::regprocedure);
 IF position('retained leave certificate' in definition)=0 THEN
  definition:=replace(definition,'AND a."createdByEmployeeId"=r."drafterId"',
   'AND (a."createdByEmployeeId"=r."drafterId" OR EXISTS(SELECT 1 FROM "EvidenceAttachmentLink" retained_link WHERE retained_link."orgId"=r."orgId" AND retained_link."workTimeRequestId"=r.policy->>''sourceRequestId'' AND retained_link."attachmentId"=a.id)) /* retained leave certificate */');
  EXECUTE definition;
 END IF;
 definition:=pg_get_functiondef('baro_leave_policy_guard()'::regprocedure);
 IF position('retained leave certificate' in definition)=0 THEN
  definition:=replace(definition,'AND a."createdByEmployeeId"=r."drafterId"',
   'AND (a."createdByEmployeeId"=r."drafterId" OR EXISTS(SELECT 1 FROM "EvidenceAttachmentLink" retained_link WHERE retained_link."orgId"=r."orgId" AND retained_link."workTimeRequestId"=r.policy->>''sourceRequestId'' AND retained_link."attachmentId"=a.id)) /* retained leave certificate */');
  EXECUTE definition;
 END IF;
END $$;

CREATE OR REPLACE FUNCTION baro_leave_request_action_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE op text:=NEW.policy->>'operation'; source "WorkTimeRequest"; config jsonb; late boolean; BEGIN
 IF op IS NULL OR op NOT IN('CREATE','UPDATE','DELETE') THEN RAISE EXCEPTION 'WORK_TIME_INVALID_INPUT'; END IF;
 config:=baro_leave_effective_policy(NEW."orgId",op);
 IF coalesce((config->>'revision')::bigint,0)<=0 OR
 ((NEW.policy-ARRAY['noApprovalRequired','drafterRole','calendarSnapshot','requestedDays','baseApproverIds','leavePolicyVersion','shortageRequested','medicalCertificate','operation','sourceRequestId','sourceRevision','sourceSnapshot','lateApplication','lateWarningCode','approverIds'])||jsonb_build_object('approverIds',NEW.policy->'baseApproverIds')) IS DISTINCT FROM config THEN
  RAISE EXCEPTION 'WORK_TIME_POLICY_CHANGED';
 END IF;
 late:=op<>'DELETE' AND NEW.kind IN('ANNUAL','ANNUAL_AM','ANNUAL_PM') AND NEW."startDate"<=to_char(NEW."createdAt" AT TIME ZONE 'UTC' AT TIME ZONE 'Asia/Ho_Chi_Minh','YYYY-MM-DD');
 IF NEW.policy->'lateApplication' IS DISTINCT FROM to_jsonb(late) OR NEW.policy->'lateWarningCode' IS DISTINCT FROM (CASE WHEN late THEN '"LATE_ANNUAL_LEAVE"'::jsonb ELSE 'null'::jsonb END) THEN RAISE EXCEPTION 'WORK_TIME_INVALID_INPUT'; END IF;
 IF op='CREATE' THEN
  IF NEW."cancelsRequestId" IS NOT NULL OR NEW.policy ? 'sourceRequestId' THEN RAISE EXCEPTION 'WORK_TIME_SOURCE_CHANGED'; END IF;
 ELSE
  SELECT * INTO source FROM "WorkTimeRequest" WHERE id=NEW.policy->>'sourceRequestId' AND "orgId"=NEW."orgId" AND "employeeId"=NEW."employeeId" AND "cancelsRequestId" IS NULL FOR UPDATE;
  IF NOT FOUND OR source.id=NEW.id OR source.revision::text IS DISTINCT FROM NEW.policy->>'sourceRevision'
  OR source.status NOT IN('PENDING','APPROVED','REJECTED','WITHDRAWN') OR op='UPDATE' AND source.status NOT IN('PENDING','APPROVED')
  OR NOT coalesce(NEW.policy->'sourceSnapshot' @> jsonb_build_object('id',source.id,'orgId',source."orgId",'employeeId',source."employeeId",'drafterId',source."drafterId",'revision',source.revision,'status',source.status,'kind',source.kind,'startDate',source."startDate",'endDate',source."endDate",'reason',source.reason),false)
  OR (op='DELETE' AND NEW."cancelsRequestId" IS DISTINCT FROM source.id) OR (op='UPDATE' AND NEW."cancelsRequestId" IS NOT NULL)
  OR EXISTS(SELECT 1 FROM "WorkTimeRequest" WHERE "orgId"=NEW."orgId" AND status='PENDING' AND ("cancelsRequestId"=source.id OR policy->>'sourceRequestId'=source.id)) THEN RAISE EXCEPTION 'WORK_TIME_SOURCE_CHANGED'; END IF;
 END IF;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS "WorkTimeRequest_action_guard" ON "WorkTimeRequest";
CREATE TRIGGER "WorkTimeRequest_action_guard" BEFORE INSERT ON "WorkTimeRequest" FOR EACH ROW EXECUTE FUNCTION baro_leave_request_action_guard();
CREATE UNIQUE INDEX IF NOT EXISTS "WorkTimeRequest_pending_action_key" ON "WorkTimeRequest"("orgId",(policy->>'sourceRequestId'))
 WHERE status='PENDING' AND policy->>'operation' IN('UPDATE','DELETE');

CREATE OR REPLACE FUNCTION baro_leave_request_action_consistency() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE r "WorkTimeRequest"; source "WorkTimeRequest"; BEGIN
 SELECT * INTO r FROM "WorkTimeRequest" WHERE id=NEW.id AND "orgId"=NEW."orgId";
 IF coalesce(r.policy->>'operation','CREATE') NOT IN('UPDATE','DELETE') OR r.status<>'APPROVED' THEN RETURN NEW; END IF;
 SELECT * INTO source FROM "WorkTimeRequest" WHERE id=r.policy->>'sourceRequestId' AND "orgId"=r."orgId";
 IF NOT FOUND OR source.status<>'CANCELLED' OR source.revision<>(r.policy->>'sourceRevision')::int+1 THEN RAISE EXCEPTION 'WORK_TIME_SOURCE_CHANGED'; END IF;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS "WorkTimeRequest_action_consistency" ON "WorkTimeRequest";
CREATE CONSTRAINT TRIGGER "WorkTimeRequest_action_consistency" AFTER INSERT OR UPDATE ON "WorkTimeRequest" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION baro_leave_request_action_consistency();
CREATE OR REPLACE FUNCTION baro_leave_request_actions_ready() RETURNS boolean LANGUAGE sql IMMUTABLE AS $$ SELECT true $$;
