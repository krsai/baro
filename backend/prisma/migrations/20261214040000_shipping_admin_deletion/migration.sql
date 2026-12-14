-- Approved removal hides a shipment without destroying BLs, documents or history.
CREATE TABLE IF NOT EXISTS "ShippingJobDeletion" (
 "jobId" text PRIMARY KEY,"orgId" integer NOT NULL,"requestOrgId" integer NOT NULL,
 "requestId" text NOT NULL UNIQUE,"sourceVersion" integer NOT NULL,
 "deletedByEmployeeId" integer NOT NULL,"deletedAt" timestamp(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 "billSnapshots" jsonb NOT NULL DEFAULT '[]'::jsonb
);
DO $$ BEGIN
 IF NOT EXISTS(SELECT 1 FROM pg_constraint WHERE conname='ShippingJobDeletion_job_scope') THEN
 ALTER TABLE "ShippingJobDeletion" ADD CONSTRAINT "ShippingJobDeletion_job_scope" FOREIGN KEY("jobId","orgId") REFERENCES "FreightJob"(id,"orgId") ON DELETE RESTRICT;
 ALTER TABLE "ShippingJobDeletion" ADD CONSTRAINT "ShippingJobDeletion_request_scope" FOREIGN KEY("requestId","requestOrgId") REFERENCES "ChangeApprovalRequest"(id,"orgId") ON DELETE RESTRICT;
 ALTER TABLE "ShippingJobDeletion" ADD CONSTRAINT "ShippingJobDeletion_actor_scope" FOREIGN KEY("deletedByEmployeeId","requestOrgId") REFERENCES "Employee"(id,"orgId") ON DELETE RESTRICT;
 END IF;
END $$;

CREATE OR REPLACE FUNCTION baro_shipping_financial_blockers(job_id text) RETURNS jsonb LANGUAGE sql STABLE AS $$
 SELECT coalesce(jsonb_agg(jsonb_build_object('kind',kind,'count',count)),'[]'::jsonb) FROM (
  SELECT CASE WHEN direction='SALES' THEN 'DN' ELSE 'CN' END kind,count(*)::integer count FROM "ShippingChargeDraft" WHERE "jobId"=job_id GROUP BY direction
  UNION ALL SELECT 'FINANCIAL_DOCUMENTS',count(*)::integer FROM "ShippingChargeFinancialLink" WHERE "jobId"=job_id HAVING count(*)>0
  UNION ALL SELECT 'FINANCIAL_DOCUMENTS',count(*)::integer FROM "ShippingSettlementIssue" WHERE "jobId"=job_id HAVING count(*)>0
 ) records
$$;
CREATE OR REPLACE FUNCTION baro_shipping_active(job_id text) RETURNS boolean LANGUAGE sql STABLE AS $$
 SELECT NOT EXISTS(SELECT 1 FROM "ShippingJobDeletion" WHERE "jobId"=job_id)
$$;

CREATE OR REPLACE FUNCTION baro_shipping_deletion_applied_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE r "ChangeApprovalRequest";
BEGIN
 SELECT * INTO r FROM "ChangeApprovalRequest" WHERE id=NEW.id;
 IF r.menu='SHIPPING' AND r.status='APPROVED' AND (
  r.result->>'deleted' IS DISTINCT FROM 'true' OR r.result->>'id' IS DISTINCT FROM r."sourceId"
  OR EXISTS(SELECT 1 FROM "FreightJob" j WHERE j.id=r."sourceId" AND NOT EXISTS(
   SELECT 1 FROM "ShippingJobDeletion" d WHERE d."jobId"=j.id AND d."requestId"=r.id
    AND d."requestOrgId"=r."orgId" AND d."sourceVersion"=r."sourceVersion"))
 ) THEN RAISE EXCEPTION 'CHANGE_NOT_APPLIED'; END IF;
 RETURN NULL;
END $$;

CREATE OR REPLACE FUNCTION baro_shipping_deletion_approval_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE effective jsonb; configured jsonb;
BEGIN
 IF TG_TABLE_NAME='FreightJob' THEN RAISE EXCEPTION 'SHIPPING_APPROVAL_REQUIRED'; END IF;
 IF NEW.menu<>'SHIPPING' THEN RETURN NEW; END IF;
 IF NEW.operation<>'DELETE' OR NEW."sourceKind"<>'shipping' THEN RAISE EXCEPTION 'SHIPPING_APPROVAL_REQUIRED'; END IF;
 -- Existing request policies and decisions remain their original snapshots.
 IF TG_OP<>'INSERT' THEN RETURN NEW; END IF;
 configured:=NEW.policy->'config'->'stages';
 IF jsonb_typeof(configured)<>'array' THEN RAISE EXCEPTION 'SHIPPING_APPROVAL_REQUIRED'; END IF;
 effective:=configured;
 IF coalesce(configured->-1->>'role','')<>'ADMIN' THEN effective:=effective||'[{"role":"ADMIN","gradeId":null,"gradeMatch":"ANY"}]'::jsonb; END IF;
 IF NEW.policy->'shippingEffectiveStages' IS DISTINCT FROM effective
  OR NEW.policy->>'shippingAdminApprovalRequired' IS DISTINCT FROM 'true'
  OR coalesce(NEW.policy->>'noApprovalRequired','false')<>'false'
  OR coalesce(NEW.policy->>'autoApproved','false')<>'false'
  OR coalesce(NEW.policy->>'highestSelfDeletion','false')<>'false'
  OR coalesce(NEW.policy->>'exempt','false')<>'false'
  OR jsonb_array_length(effective) IS DISTINCT FROM jsonb_array_length(NEW.policy->'resolvedStages')
  OR EXISTS(SELECT 1 FROM jsonb_array_elements(NEW.policy->'resolvedStages') WITH ORDINALITY s(value,n)
   WHERE s.value->>'employeeId'=NEW."requestedByEmployeeId"::text
    OR NOT baro_inventory_stage_eligible(NEW."orgId",(s.value->>'employeeId')::integer,effective->(s.n::integer-1)))
  OR NOT EXISTS(SELECT 1 FROM "Employee" e WHERE e.id=(NEW.policy->'resolvedStages'->-1->>'employeeId')::integer AND e."orgId"=NEW."orgId" AND e.status='ACTIVE' AND e."orgRole"='ADMIN' AND NOT e."approvalExcluded")
 THEN RAISE EXCEPTION 'SHIPPING_ADMIN_APPROVAL_REQUIRED'; END IF;
 IF NOT baro_policy_drafter_matches(NEW."orgId",NEW."requestedByEmployeeId",NEW.policy->'config')
  OR NOT baro_approval_snapshot_matches(NEW."orgId",'SHIPPING','DELETE',NEW.policy->'config')
 THEN RAISE EXCEPTION 'SHIPPING_APPROVAL_REQUIRED'; END IF;
 PERFORM 1 FROM "FreightJob" j WHERE j.id=NEW."sourceId" AND j.version=NEW."sourceVersion"
  AND coalesce(j."requestCreatedByOrgId",j."orgId")=NEW."orgId" AND baro_shipping_active(j.id)
  AND baro_shipping_financial_blockers(j.id)='[]'::jsonb FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'SHIPPING_DELETE_BLOCKED'; END IF;
 RETURN NEW;
END $$;

CREATE OR REPLACE FUNCTION baro_shipping_archive_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE job "FreightJob"; receipt "ChangeApprovalRequest";
BEGIN
 IF TG_OP<>'INSERT' THEN RAISE EXCEPTION 'SHIPPING_DELETION_IMMUTABLE'; END IF;
 SELECT * INTO job FROM "FreightJob" WHERE id=NEW."jobId" FOR UPDATE;
 IF NOT FOUND OR job."orgId"<>NEW."orgId" OR job.version<>NEW."sourceVersion"
  OR coalesce(job."requestCreatedByOrgId",job."orgId")<>NEW."requestOrgId"
  OR baro_shipping_financial_blockers(job.id)<>'[]'::jsonb
 THEN RAISE EXCEPTION 'SHIPPING_DELETE_BLOCKED'; END IF;
 SELECT * INTO receipt FROM "ChangeApprovalRequest" WHERE id=NEW."requestId" AND id=current_setting('baro.change_request_id',true)
  AND "orgId"=NEW."requestOrgId" AND menu='SHIPPING' AND operation='DELETE' AND "sourceKind"='shipping'
  AND "sourceId"=job.id AND "sourceVersion"=job.version AND status='APPROVED'
  AND "decidedByEmployeeId"=NEW."deletedByEmployeeId" AND "decidedByEmployeeId"<>"requestedByEmployeeId"
  AND "decidedByEmployeeId"::text=current_setting('baro.change_approver',true);
 IF NOT FOUND OR NOT EXISTS(SELECT 1 FROM "Employee" e WHERE e.id=NEW."deletedByEmployeeId" AND e."orgId"=NEW."requestOrgId" AND e.status='ACTIVE' AND e."orgRole"='ADMIN' AND NOT e."approvalExcluded")
 THEN RAISE EXCEPTION 'SHIPPING_ADMIN_APPROVAL_REQUIRED'; END IF;
 -- A shared Master may continue serving another active shipment. Preserve the
 -- deleting shipment's exact BL originals independently of subsequent edits.
 SELECT coalesce(jsonb_agg(to_jsonb(b) ORDER BY b.id),'[]'::jsonb) INTO NEW."billSnapshots" FROM "FreightBill" b
 WHERE b."orgId"=job."orgId" AND (b."jobId"=job.id OR EXISTS(SELECT 1 FROM "FreightJobMaster" l WHERE l."jobId"=job.id AND l."masterBillId"=b.id AND l."orgId"=job."orgId" AND l."deletedAt" IS NULL));
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS "ShippingJobDeletion_guard" ON "ShippingJobDeletion";
CREATE TRIGGER "ShippingJobDeletion_guard" BEFORE INSERT OR UPDATE OR DELETE ON "ShippingJobDeletion" FOR EACH ROW EXECUTE FUNCTION baro_shipping_archive_guard();
DROP TRIGGER IF EXISTS "ShippingJobDeletion_record_usage_track" ON "ShippingJobDeletion";
CREATE TRIGGER "ShippingJobDeletion_record_usage_track" AFTER INSERT OR UPDATE ON "ShippingJobDeletion" FOR EACH ROW EXECUTE FUNCTION baro_record_usage_track();

CREATE OR REPLACE FUNCTION baro_shipping_archived_job_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'SHIPPING_APPROVAL_REQUIRED'; END IF;
 IF NOT baro_shipping_active(OLD.id) THEN RAISE EXCEPTION 'SHIPPING_DELETED'; END IF;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS "FreightJob_archive_guard" ON "FreightJob";
CREATE TRIGGER "FreightJob_archive_guard" BEFORE UPDATE OR DELETE ON "FreightJob" FOR EACH ROW EXECUTE FUNCTION baro_shipping_archived_job_guard();

-- Every direct FK mutation locks its parent. This serializes charge creation
-- against final approval and keeps archived operational records immutable.
CREATE OR REPLACE FUNCTION baro_shipping_archived_child_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE source jsonb; parent_id text; condition text; side integer;
BEGIN
 FOR side IN 1..2 LOOP
  IF side=1 AND TG_OP='INSERT' OR side=2 AND TG_OP='DELETE' THEN CONTINUE; END IF;
  source:=CASE WHEN side=1 THEN to_jsonb(OLD) ELSE to_jsonb(NEW) END;
  condition:=TG_ARGV[0];
  FOR parent_id IN EXECUTE 'SELECT id FROM "FreightJob" WHERE '||condition||' FOR KEY SHARE' USING source LOOP
   IF NOT baro_shipping_active(parent_id) THEN
    IF TG_TABLE_NAME='FreightBill' AND TG_OP='UPDATE' AND source->>'kind'='MASTER'
     AND (to_jsonb(OLD)->'jobId',to_jsonb(OLD)->'orgId',to_jsonb(OLD)->'kind',to_jsonb(OLD)->'deletedAt') IS NOT DISTINCT FROM
         (to_jsonb(NEW)->'jobId',to_jsonb(NEW)->'orgId',to_jsonb(NEW)->'kind',to_jsonb(NEW)->'deletedAt')
     AND EXISTS(SELECT 1 FROM "FreightJobMaster" l WHERE l."masterBillId"=source->>'id' AND l."deletedAt" IS NULL AND baro_shipping_active(l."jobId"))
    THEN CONTINUE; END IF;
    RAISE EXCEPTION 'SHIPPING_DELETED';
   END IF;
  END LOOP;
 END LOOP;
 IF TG_OP='DELETE' THEN RETURN OLD; END IF;
 RETURN NEW;
END $$;
DO $$ DECLARE reference record; BEGIN
 FOR reference IN SELECT c.oid,c.conrelid::regclass AS relation,string_agg(format('%I=($1->>%L)::%s',p.attname,a.attname,format_type(p.atttypid,p.atttypmod)),' AND ') AS condition
  FROM pg_constraint c CROSS JOIN LATERAL unnest(c.conkey,c.confkey) k(child,parent)
  JOIN pg_attribute a ON a.attrelid=c.conrelid AND a.attnum=k.child
  JOIN pg_attribute p ON p.attrelid=c.confrelid AND p.attnum=k.parent
  WHERE c.contype='f' AND c.confrelid='"FreightJob"'::regclass AND c.conrelid<>'"ShippingJobDeletion"'::regclass GROUP BY c.oid,c.conrelid
 LOOP
  EXECUTE format('DROP TRIGGER IF EXISTS %I ON %s','ShippingArchive_'||reference.oid,reference.relation);
  EXECUTE format('CREATE TRIGGER %I BEFORE INSERT OR UPDATE OR DELETE ON %s FOR EACH ROW EXECUTE FUNCTION baro_shipping_archived_child_guard(%L)','ShippingArchive_'||reference.oid,reference.relation,reference.condition);
 END LOOP;
END $$;
