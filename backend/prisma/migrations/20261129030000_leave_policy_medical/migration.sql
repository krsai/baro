-- Additive policy revision. Historical requests, grants and payroll snapshots stay intact.
ALTER TABLE "WorkTimeRequest" DROP CONSTRAINT IF EXISTS "WorkTimeRequest_values_check";
ALTER TABLE "WorkTimeRequest" ADD CONSTRAINT "WorkTimeRequest_values_check" CHECK (
 kind IN ('OVERTIME','SPECIAL','ANNUAL','ANNUAL_AM','ANNUAL_PM','PAID','UNPAID','BUSINESS_TRIP','SICK') AND
 status IN ('PENDING','APPROVED','REJECTED','WITHDRAWN','CANCELLED') AND revision>=0 AND
 "startDate" ~ '^20[0-9]{2}-[0-9]{2}-[0-9]{2}$' AND "endDate">="startDate" AND
 length(trim(reason)) BETWEEN 1 AND 1000 AND
 ("requestedMinutes" IS NULL OR "requestedMinutes" BETWEEN 1 AND 1440) AND
 ("approvedMinutes" IS NULL OR "approvedMinutes" BETWEEN 1 AND "requestedMinutes"));
ALTER TABLE "EvidenceAttachment" DROP CONSTRAINT IF EXISTS "EvidenceAttachment_values_check";
ALTER TABLE "EvidenceAttachment" ADD CONSTRAINT "EvidenceAttachment_values_check" CHECK (
 purpose IN ('EXPENSE','BANK_LEDGER','WORK_REPORT','SICK_LEAVE') AND status IN ('PENDING','READY') AND
 "byteSize" BETWEEN 1 AND 5242880 AND sha256 ~ '^[a-f0-9]{64}$' AND length("originalFileName") BETWEEN 1 AND 180 AND (status='READY')=("readyAt" IS NOT NULL));
ALTER TABLE "EvidenceAttachmentLink" ADD COLUMN IF NOT EXISTS "workTimeRequestId" TEXT;
DO $$ BEGIN IF NOT EXISTS(SELECT 1 FROM pg_constraint WHERE conname='EvidenceLink_work_time_fkey') THEN
 ALTER TABLE "EvidenceAttachmentLink" ADD CONSTRAINT "EvidenceLink_work_time_fkey" FOREIGN KEY("workTimeRequestId","orgId") REFERENCES "WorkTimeRequest"(id,"orgId") ON DELETE RESTRICT;
END IF; END $$;
ALTER TABLE "EvidenceAttachmentLink" DROP CONSTRAINT IF EXISTS "EvidenceLink_source_check";
ALTER TABLE "EvidenceAttachmentLink" ADD CONSTRAINT "EvidenceLink_source_check" CHECK(num_nonnulls("expenseRequestId","ledgerDocumentId","changeRequestId","workReportId","workTimeRequestId")=1);

-- Permit new immutable policy metadata without changing the verified empty-line policy.
DO $$ DECLARE definition TEXT; BEGIN
 definition:=pg_get_functiondef('baro_work_time_guard()'::regprocedure);
 definition:=replace(definition,'ARRAY[''noApprovalRequired'',''drafterRole'',''calendarSnapshot'',''requestedDays'']',
 'ARRAY[''noApprovalRequired'',''drafterRole'',''calendarSnapshot'',''requestedDays'',''baseApproverIds'',''leavePolicyVersion'',''shortageRequested'',''medicalCertificate'']');
 EXECUTE definition;
END $$;

CREATE OR REPLACE FUNCTION baro_medical_attachment_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF NEW."workTimeRequestId" IS NOT NULL AND NOT EXISTS (
  SELECT 1 FROM "WorkTimeRequest" r JOIN "EvidenceAttachment" a ON a.id=NEW."attachmentId" AND a."orgId"=r."orgId"
  WHERE r.id=NEW."workTimeRequestId" AND r."orgId"=NEW."orgId" AND r.kind='SICK' AND r.status='PENDING' AND r."cancelsRequestId" IS NULL
   AND a.status='READY' AND a.purpose='SICK_LEAVE' AND a."createdByEmployeeId"=r."drafterId"
   AND r."drafterId"=nullif(current_setting('baro.work_time_actor',true),'')::int
 ) THEN RAISE EXCEPTION 'WORK_TIME_CERTIFICATE_REQUIRED'; END IF;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS "Medical_attachment_guard" ON "EvidenceAttachmentLink";
CREATE TRIGGER "Medical_attachment_guard" BEFORE INSERT ON "EvidenceAttachmentLink" FOR EACH ROW EXECUTE FUNCTION baro_medical_attachment_guard();

CREATE OR REPLACE FUNCTION baro_leave_policy_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE r "WorkTimeRequest"; c JSONB;
BEGIN
 SELECT * INTO r FROM "WorkTimeRequest" WHERE id=NEW.id AND "orgId"=NEW."orgId";
 IF r.policy->>'leavePolicyVersion' IS DISTINCT FROM '20261129' THEN RETURN NEW; END IF;
 IF r."cancelsRequestId" IS NOT NULL THEN RETURN NEW; END IF;
 IF r.kind IN ('ANNUAL','ANNUAL_AM','ANNUAL_PM') AND r."startDate"<=to_char(r."createdAt" AT TIME ZONE 'UTC' AT TIME ZONE 'Asia/Ho_Chi_Minh','YYYY-MM-DD') THEN RAISE EXCEPTION 'WORK_TIME_ADVANCE_REQUIRED'; END IF;
 IF r.kind='SICK' THEN
  c=r.policy->'medicalCertificate';
  IF c IS NULL OR c->>'confirmed' IS DISTINCT FROM 'true' OR coalesce(length(trim(c->>'hospital')),0)=0 OR coalesce(length(trim(c->>'patientName')),0)=0 OR NOT EXISTS (
   SELECT 1 FROM "EvidenceAttachmentLink" l JOIN "EvidenceAttachment" a ON a.id=l."attachmentId" AND a."orgId"=l."orgId"
   WHERE l."workTimeRequestId"=r.id AND l."orgId"=r."orgId" AND a.status='READY' AND a.purpose='SICK_LEAVE' AND a."createdByEmployeeId"=r."drafterId"
  ) OR NOT EXISTS(SELECT 1 FROM "WorkTimeStep" WHERE "requestId"=r.id AND "orgId"=r."orgId") THEN RAISE EXCEPTION 'WORK_TIME_CERTIFICATE_REQUIRED'; END IF;
 END IF;
 IF r.policy->>'shortageRequested'='true' AND (NOT EXISTS(SELECT 1 FROM "WorkTimeStep" WHERE "requestId"=r.id AND "orgId"=r."orgId" AND role='ADMIN') OR (r.status='APPROVED' AND NOT EXISTS (
  SELECT 1 FROM "WorkTimeDecision" d JOIN "WorkTimeStep" s ON s."requestId"=d."requestId" AND s."orgId"=d."orgId" AND s.position=d.position
  WHERE d."requestId"=r.id AND d."orgId"=r."orgId" AND s.role='ADMIN' AND d.decision='APPROVED'
 ))) THEN RAISE EXCEPTION 'WORK_TIME_ADMIN_REQUIRED'; END IF;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS "WorkTime_leave_policy_guard" ON "WorkTimeRequest";
CREATE CONSTRAINT TRIGGER "WorkTime_leave_policy_guard" AFTER INSERT OR UPDATE ON "WorkTimeRequest" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION baro_leave_policy_guard();
-- Rollback: stop new SICK writes and the absence rule worker; retain certificates, FKs and all decisions.
