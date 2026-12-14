CREATE TABLE IF NOT EXISTS "LocalAiBillImport" (
 id TEXT PRIMARY KEY,
 "orgId" INTEGER NOT NULL REFERENCES "Organization"(id) ON DELETE RESTRICT,
 "jobId" TEXT NOT NULL,
 kind TEXT NOT NULL CHECK(kind IN ('MASTER','HOUSE')),
 "fileName" TEXT NOT NULL,
 mime TEXT NOT NULL,
 base64 TEXT NOT NULL CHECK(octet_length(base64)<=8388608),
 "sourceHash" TEXT NOT NULL,
 "createdByEmployeeId" INTEGER NOT NULL,
 status TEXT NOT NULL DEFAULT 'PENDING' CHECK(status IN ('PENDING','PROCESSING','READY','FAILED')),
 result JSONB,
 attempts INTEGER NOT NULL DEFAULT 0,
 "leaseToken" TEXT,
 "leaseUntil" TIMESTAMP(3),
 "errorCode" TEXT,
 model TEXT,
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 "completedAt" TIMESTAMP(3),
 CONSTRAINT "LocalAiBillImport_actor_scope" FOREIGN KEY("createdByEmployeeId","orgId") REFERENCES "Employee"(id,"orgId") ON DELETE RESTRICT,
 CONSTRAINT "LocalAiBillImport_job_scope" FOREIGN KEY("jobId","orgId") REFERENCES "FreightJob"(id,"orgId") ON DELETE RESTRICT
);
CREATE INDEX IF NOT EXISTS "LocalAiBillImport_queue" ON "LocalAiBillImport"(status,"createdAt");
CREATE OR REPLACE FUNCTION baro_bill_import_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_TABLE_NAME='LocalAiBillImport' THEN
  IF TG_OP='DELETE' THEN RAISE EXCEPTION 'BL_IMPORT_HISTORY_REQUIRED'; END IF;
  IF ROW(NEW.id,NEW."orgId",NEW."jobId",NEW.kind,NEW.mime,NEW.base64,NEW."sourceHash",NEW."createdByEmployeeId",NEW."fileName") IS DISTINCT FROM ROW(OLD.id,OLD."orgId",OLD."jobId",OLD.kind,OLD.mime,OLD.base64,OLD."sourceHash",OLD."createdByEmployeeId",OLD."fileName") THEN RAISE EXCEPTION 'BL_IMPORT_HISTORY_REQUIRED'; END IF;
  RETURN NEW;
 END IF;
 IF TG_OP='UPDATE' AND OLD.data->>'sourceImportId' IS NOT NULL AND NEW.data->>'sourceImportId' IS DISTINCT FROM OLD.data->>'sourceImportId' THEN RAISE EXCEPTION 'BL_IMPORT_HISTORY_REQUIRED'; END IF;
 IF NEW.data->>'sourceImportId' IS NOT NULL AND NOT EXISTS(SELECT 1 FROM "LocalAiBillImport" q WHERE q.id=NEW.data->>'sourceImportId' AND q."orgId"=NEW."orgId" AND q."jobId"=NEW."jobId" AND q.kind=NEW.kind AND q.status='READY') THEN RAISE EXCEPTION 'BL_IMPORT_SCOPE'; END IF;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS "LocalAiBillImport_history" ON "LocalAiBillImport";
CREATE TRIGGER "LocalAiBillImport_history" BEFORE UPDATE OR DELETE ON "LocalAiBillImport" FOR EACH ROW EXECUTE FUNCTION baro_bill_import_guard();
DROP TRIGGER IF EXISTS "FreightBill_import_scope" ON "FreightBill";
CREATE TRIGGER "FreightBill_import_scope" BEFORE INSERT OR UPDATE ON "FreightBill" FOR EACH ROW EXECUTE FUNCTION baro_bill_import_guard();
DO $$ BEGIN
 IF to_regprocedure('baro_record_usage_track()') IS NOT NULL THEN
  DROP TRIGGER IF EXISTS "LocalAiBillImport_record_usage_track" ON "LocalAiBillImport";
  CREATE TRIGGER "LocalAiBillImport_record_usage_track" AFTER INSERT OR UPDATE ON "LocalAiBillImport" FOR EACH ROW EXECUTE FUNCTION baro_record_usage_track();
 END IF;
END $$;
