ALTER TABLE "Employee" ADD COLUMN IF NOT EXISTS "approvalExcluded" boolean NOT NULL DEFAULT false;
ALTER TABLE "Employee" ADD COLUMN IF NOT EXISTS "approvalParticipationRevision" integer NOT NULL DEFAULT 0;
CREATE OR REPLACE FUNCTION baro_approval_participation_manager(company integer,actor integer) RETURNS boolean LANGUAGE sql STABLE AS $$
 SELECT EXISTS(SELECT 1 FROM "Employee" e JOIN "Organization" o ON o.id=e."orgId" JOIN "SystemSetting" s ON s.key='ROLE_ACCESS_POLICY'
 WHERE e.id=actor AND e."orgId"=company AND e.status='ACTIVE' AND e."orgRole"='ADMIN' AND o."isActive" AND
 EXISTS(SELECT 1 FROM unnest(ARRAY['ADMIN','OPERATOR','ACCOUNTANT','WORKER']) AS roles(role) WHERE COALESCE(s.value->o.type::text->roles.role,'[]'::jsonb)?'APPROVAL_SETTINGS'));
$$;
CREATE TABLE IF NOT EXISTS "ApprovalParticipationEvent" (
 id bigserial PRIMARY KEY,"orgId" integer NOT NULL,"employeeId" integer NOT NULL,"actorId" integer NOT NULL,
 revision integer NOT NULL CHECK(revision>0),"beforeExcluded" boolean NOT NULL,excluded boolean NOT NULL,
 "createdAt" timestamptz NOT NULL DEFAULT now(),
 CONSTRAINT "ApprovalParticipationEvent_employee_fkey" FOREIGN KEY("employeeId","orgId") REFERENCES "Employee"(id,"orgId") ON DELETE RESTRICT,
 CONSTRAINT "ApprovalParticipationEvent_actor_fkey" FOREIGN KEY("actorId","orgId") REFERENCES "Employee"(id,"orgId") ON DELETE RESTRICT,
 UNIQUE("orgId","employeeId",revision)
);
CREATE OR REPLACE FUNCTION baro_approval_participation_audit() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE actor integer:=nullif(current_setting('baro.approval_participation_actor',true),'')::integer;
BEGIN
 IF TG_TABLE_NAME='ApprovalParticipationEvent' THEN
  IF TG_OP<>'INSERT' OR pg_trigger_depth()<2 THEN RAISE EXCEPTION 'APPROVAL_PARTICIPATION_IMMUTABLE'; END IF;
  RETURN NEW;
 END IF;
 IF TG_OP='INSERT' THEN
  IF NEW."approvalExcluded" OR NEW."approvalParticipationRevision"<>0 THEN RAISE EXCEPTION 'APPROVAL_PARTICIPATION_INVALID'; END IF;
  RETURN NEW;
 END IF;
 IF NEW."approvalExcluded" IS NOT DISTINCT FROM OLD."approvalExcluded" AND NEW."approvalParticipationRevision"=OLD."approvalParticipationRevision" THEN RETURN NEW; END IF;
 PERFORM id FROM "Organization" WHERE id=OLD."orgId" FOR UPDATE;
 IF NEW."orgId"<>OLD."orgId" OR NEW."approvalExcluded"=OLD."approvalExcluded" OR NEW."approvalParticipationRevision"<>OLD."approvalParticipationRevision"+1 OR NOT baro_approval_participation_manager(OLD."orgId",actor) THEN RAISE EXCEPTION 'APPROVAL_PARTICIPATION_INVALID'; END IF;
 INSERT INTO "ApprovalParticipationEvent"("orgId","employeeId","actorId",revision,"beforeExcluded",excluded) VALUES(OLD."orgId",OLD.id,actor,NEW."approvalParticipationRevision",OLD."approvalExcluded",NEW."approvalExcluded");
 RETURN NEW;
END $$;
CREATE TRIGGER "Employee_approval_participation_guard" BEFORE INSERT OR UPDATE OF "approvalExcluded","approvalParticipationRevision" ON "Employee" FOR EACH ROW EXECUTE FUNCTION baro_approval_participation_audit();
CREATE TRIGGER "ApprovalParticipationEvent_immutable" BEFORE INSERT OR UPDATE OR DELETE ON "ApprovalParticipationEvent" FOR EACH ROW EXECUTE FUNCTION baro_approval_participation_audit();
CREATE TRIGGER "ApprovalParticipationEvent_record_usage_track" AFTER INSERT OR UPDATE ON "ApprovalParticipationEvent" FOR EACH ROW EXECUTE FUNCTION baro_record_usage_track();

-- Candidate and automatic-authority functions see the same eligible roster.
-- Definitions are replaced only in this forward migration, never in old files.
DO $$ DECLARE item record;definition text;BEGIN
 FOR item IN SELECT oid FROM pg_proc WHERE pronamespace='public'::regnamespace AND proname IN ('baro_approval_resolve','baro_inventory_stage_eligible','baro_final_drafter_allowed','baro_admin_drafter_exempt','baro_highest_company_approver') LOOP
  definition:=pg_get_functiondef(item.oid);
  definition:=regexp_replace(definition,'(FROM|JOIN)([[:space:]]+)"Employee"','\1\2(SELECT * FROM "Employee" WHERE NOT "approvalExcluded")','gi');
  EXECUTE definition;
 END LOOP;
END $$;
CREATE OR REPLACE FUNCTION baro_approval_delegate_allowed(company integer,drafter integer,original integer,acting integer) RETURNS boolean LANGUAGE SQL STABLE AS $$
 SELECT acting<>drafter AND EXISTS(
 SELECT 1 FROM "Employee" old JOIN "EmployeeGrade" threshold ON threshold.id=old."gradeId" AND threshold."orgId"=company
 JOIN "Employee" candidate ON candidate.id=acting AND candidate."orgId"=company AND candidate.status='ACTIVE' AND NOT candidate."approvalExcluded" AND candidate."orgRole"=old."orgRole"
 JOIN "EmployeeGrade" grade ON grade.id=candidate."gradeId" AND grade."orgId"=company AND grade."setId"=threshold."setId" AND grade."isActive"
 JOIN "EmployeeGradeSet" gs ON gs.id=grade."setId" AND gs."orgId"=company AND gs."isActive"
 WHERE old.id=original AND old."orgId"=company AND (old.status<>'ACTIVE' OR old."approvalExcluded")
 AND (grade."sortOrder">=threshold."sortOrder" OR (
 NOT EXISTS(SELECT 1 FROM "Employee" e JOIN "EmployeeGrade" g ON g.id=e."gradeId" AND g."orgId"=company WHERE e."orgId"=company AND e.status='ACTIVE' AND NOT e."approvalExcluded" AND e."orgRole"=old."orgRole" AND g."isActive" AND g."setId"=threshold."setId" AND g."sortOrder">=threshold."sortOrder")
 AND grade."sortOrder"=(SELECT max(g."sortOrder") FROM "Employee" e JOIN "EmployeeGrade" g ON g.id=e."gradeId" AND g."orgId"=company WHERE e."orgId"=company AND e.status='ACTIVE' AND NOT e."approvalExcluded" AND e."orgRole"=old."orgRole" AND g."isActive" AND g."setId"=threshold."setId"))))
$$;
CREATE OR REPLACE FUNCTION baro_approval_participation_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE row jsonb:=to_jsonb(NEW);policy jsonb;signer integer;BEGIN
 IF TG_TABLE_NAME='ExpenseRequestAudit' THEN policy:=row->'afterSnapshot'->'approvalPolicy';
 ELSIF TG_TABLE_NAME IN ('ChangeApprovalRequest','InventoryApprovalRequest') THEN policy:=row->'policy';END IF;
 IF policy IS NOT NULL THEN
  PERFORM e.id FROM "Employee" e WHERE e."orgId"=NEW."orgId" AND e.id IN (SELECT (s->>'employeeId')::integer FROM jsonb_array_elements(COALESCE(policy->'resolvedStages','[]'::jsonb)) s) ORDER BY e.id FOR SHARE;
  IF EXISTS(SELECT 1 FROM jsonb_array_elements(COALESCE(policy->'resolvedStages','[]'::jsonb)) s JOIN "Employee" e ON e.id=(s->>'employeeId')::integer AND e."orgId"=NEW."orgId" WHERE e."approvalExcluded") THEN RAISE EXCEPTION 'APPROVAL_PARTICIPANT_EXCLUDED'; END IF;
  IF NOT COALESCE((policy->>'noApprovalRequired')::boolean,false) AND (COALESCE((policy->>'autoApproved')::boolean,false) OR COALESCE((policy->>'exempt')::boolean,false)) THEN signer:=COALESCE((policy->>'drafterId')::integer,(row->>'requestedByEmployeeId')::integer,(row->>'drafterId')::integer);END IF;
 ELSE
  IF TG_OP='UPDATE' AND TG_TABLE_NAME='ExpenseDeletionRequest' AND row->>'status'='PENDING' THEN RETURN NEW;END IF;
  signer:=COALESCE((row->>'actingEmployeeId')::integer,(row->>'actorId')::integer,(row->>'decidedByEmployeeId')::integer,(row->>'employeeId')::integer);
 END IF;
 PERFORM id FROM "Employee" WHERE id=signer AND "orgId"=NEW."orgId" FOR SHARE;
 IF EXISTS(SELECT 1 FROM "Employee" WHERE id=signer AND "orgId"=NEW."orgId" AND "approvalExcluded") THEN RAISE EXCEPTION 'APPROVAL_PARTICIPANT_EXCLUDED'; END IF;
 RETURN NEW;
END $$;
DO $$ DECLARE name text;BEGIN
 FOREACH name IN ARRAY ARRAY['ExpenseRequestApprovalStep','WorkTimeStep','ExpenseApprovalDecision','ChangeApprovalDecision','WorkTimeDecision','ExpenseRequestAudit','ChangeApprovalRequest','InventoryApprovalRequest'] LOOP
  EXECUTE format('CREATE TRIGGER %I BEFORE INSERT ON %I FOR EACH ROW EXECUTE FUNCTION baro_approval_participation_guard()',name||'_participation_guard',name);
 END LOOP;
 CREATE TRIGGER "InventoryApprovalStep_participation_guard" BEFORE INSERT OR UPDATE OF decision ON "InventoryApprovalStep" FOR EACH ROW EXECUTE FUNCTION baro_approval_participation_guard();
 CREATE TRIGGER "MaterialRegistrationStep_participation_guard" BEFORE INSERT OR UPDATE OF decision ON "MaterialRegistrationStep" FOR EACH ROW EXECUTE FUNCTION baro_approval_participation_guard();
 CREATE TRIGGER "ExpenseDeletionRequest_participation_guard" BEFORE UPDATE OF status ON "ExpenseDeletionRequest" FOR EACH ROW EXECUTE FUNCTION baro_approval_participation_guard();
END $$;
