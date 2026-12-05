-- Active NAS filenames follow the current document order. Original bytes and
-- immutable attachment IDs remain available for historical approval references.
CREATE TABLE IF NOT EXISTS "ExpenseEvidencePublication" (
 "orgId" INTEGER NOT NULL, "requestId" INTEGER NOT NULL,
 "managementNumber" TEXT NOT NULL, "requestDate" TEXT NOT NULL,
 revision INTEGER NOT NULL, files JSONB NOT NULL, sources JSONB NOT NULL,
 cleanup JSONB NOT NULL, pending BOOLEAN NOT NULL DEFAULT true,
 "retryAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 PRIMARY KEY("orgId","requestId"),
 CONSTRAINT "ExpenseEvidencePublication_request_fkey" FOREIGN KEY("requestId","orgId") REFERENCES "ExpenseRequest"(id,"orgId") ON DELETE RESTRICT,
 CONSTRAINT "ExpenseEvidencePublication_arrays_check" CHECK(jsonb_typeof(files)='array' AND jsonb_typeof(sources)='array' AND jsonb_typeof(cleanup)='array')
);
CREATE TABLE IF NOT EXISTS "ExpenseEvidencePublicationEvent" (
 id BIGSERIAL PRIMARY KEY, "orgId" INTEGER NOT NULL, "requestId" INTEGER NOT NULL,
 revision INTEGER NOT NULL, files JSONB NOT NULL, cleanup JSONB NOT NULL,
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 CONSTRAINT "ExpenseEvidencePublicationEvent_request_fkey" FOREIGN KEY("requestId","orgId") REFERENCES "ExpenseRequest"(id,"orgId") ON DELETE RESTRICT,
 UNIQUE("orgId","requestId",revision)
);
CREATE OR REPLACE FUNCTION baro_queue_expense_evidence_publication() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE desired JSONB; originals JSONB; obsolete JSONB; previous_files JSONB := '[]';
BEGIN
 IF TG_OP='UPDATE' THEN
  IF NEW."evidenceFiles" IS NOT DISTINCT FROM OLD."evidenceFiles" THEN RETURN NEW; END IF;
  previous_files=coalesce(OLD."evidenceFiles",'[]');
 END IF;
 IF NEW."managementNumber" IS NULL THEN RETURN NEW; END IF;
 SELECT coalesce(jsonb_agg(to_jsonb(a) ORDER BY f.position),'[]') INTO desired
 FROM jsonb_array_elements(coalesce(NEW."evidenceFiles",'[]')) WITH ORDINALITY f(item,position)
 JOIN "EvidenceAttachment" a ON a.id=split_part(f.item->>'path','/',3) AND a."orgId"=NEW."orgId" AND a.purpose='EXPENSE' AND a.status='READY';
 -- Include uploads from earlier replacement attempts for this exact management
 -- number, so old -2/-3 files do not remain in the active business folder.
 SELECT coalesce(jsonb_agg(to_jsonb(a)),'[]') INTO originals FROM "EvidenceAttachment" a
 WHERE a."orgId"=NEW."orgId" AND a.purpose='EXPENSE' AND a.status='READY' AND (
  EXISTS(SELECT 1 FROM jsonb_array_elements(previous_files||coalesce(NEW."evidenceFiles",'[]')) f WHERE split_part(f->>'path','/',3)=a.id)
  OR EXISTS(SELECT 1 FROM "ExpenseEvidenceName" n WHERE n."attachmentId"=a.id AND n."orgId"=NEW."orgId" AND n."managementNumber"=NEW."managementNumber"));
 SELECT coalesce(jsonb_agg(v),'[]') INTO obsolete FROM (
  SELECT jsonb_build_object('root',a->>'storageRoot','key',a->>'storageKey','sha256',a->>'sha256') v FROM jsonb_array_elements(originals) a
  WHERE a->>'storageKey' NOT LIKE '%/.history/%'
  UNION
  SELECT jsonb_build_object('root',a->>'storageRoot','key',replace(left(NEW."requestDate",7),'-','/')||'/'||NEW."managementNumber"||'-'||position::text||'.'||substring(a->>'storageKey' from '\.([^.]+)$'),'sha256',a->>'sha256')
  FROM jsonb_array_elements(desired) WITH ORDINALITY f(a,position)
 ) candidates;
 INSERT INTO "ExpenseEvidencePublication"("orgId","requestId","managementNumber","requestDate",revision,files,sources,cleanup)
 VALUES(NEW."orgId",NEW.id,NEW."managementNumber",NEW."requestDate",NEW.version,desired,originals,obsolete)
 ON CONFLICT("orgId","requestId") DO UPDATE SET
  "managementNumber"=EXCLUDED."managementNumber","requestDate"=EXCLUDED."requestDate",revision=EXCLUDED.revision,files=EXCLUDED.files,
  sources=(SELECT coalesce(jsonb_agg(DISTINCT v),'[]') FROM jsonb_array_elements("ExpenseEvidencePublication".sources||EXCLUDED.sources) v),
  cleanup=(SELECT coalesce(jsonb_agg(DISTINCT v),'[]') FROM jsonb_array_elements("ExpenseEvidencePublication".cleanup||EXCLUDED.cleanup) v),
  pending=true,"retryAt"=CURRENT_TIMESTAMP;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS "ExpenseRequest_evidence_publication" ON "ExpenseRequest";
CREATE TRIGGER "ExpenseRequest_evidence_publication" AFTER INSERT OR UPDATE OF "evidenceFiles" ON "ExpenseRequest"
 FOR EACH ROW EXECUTE FUNCTION baro_queue_expense_evidence_publication();
DROP TRIGGER IF EXISTS "ExpenseEvidencePublicationEvent_immutable" ON "ExpenseEvidencePublicationEvent";
CREATE TRIGGER "ExpenseEvidencePublicationEvent_immutable" BEFORE UPDATE OR DELETE ON "ExpenseEvidencePublicationEvent"
 FOR EACH ROW EXECUTE FUNCTION baro_evidence_link_immutable();
DO $$ BEGIN
 IF to_regprocedure('baro_delete_owned_before_evidence_publication(text,text)') IS NULL THEN
  ALTER FUNCTION baro_delete_owned(text,text) RENAME TO baro_delete_owned_before_evidence_publication;
 END IF;
END $$;
CREATE OR REPLACE FUNCTION baro_delete_owned(parent text,child text) RETURNS boolean LANGUAGE sql IMMUTABLE AS $$
 SELECT (parent='ExpenseRequest' AND child IN('ExpenseEvidencePublication','ExpenseEvidencePublicationEvent'))
 OR baro_delete_owned_before_evidence_publication(parent,child);
$$;
DROP TRIGGER IF EXISTS "ExpenseEvidencePublication_record_usage_track" ON "ExpenseEvidencePublication";
CREATE TRIGGER "ExpenseEvidencePublication_record_usage_track" AFTER INSERT OR UPDATE ON "ExpenseEvidencePublication"
 FOR EACH ROW EXECUTE FUNCTION baro_record_usage_track();
DROP TRIGGER IF EXISTS "ExpenseEvidencePublicationEvent_record_usage_track" ON "ExpenseEvidencePublicationEvent";
CREATE TRIGGER "ExpenseEvidencePublicationEvent_record_usage_track" AFTER INSERT OR UPDATE ON "ExpenseEvidencePublicationEvent"
 FOR EACH ROW EXECUTE FUNCTION baro_record_usage_track();
-- No backfill or physical NAS action during migration. Rollback stops the
-- publisher, retaining .history originals, pending jobs, and event receipts.
