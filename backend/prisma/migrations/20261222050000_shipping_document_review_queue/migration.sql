CREATE TABLE IF NOT EXISTS "LocalAiBillReview" (
 id text PRIMARY KEY,
 "orgId" integer NOT NULL REFERENCES "Organization"(id) ON DELETE RESTRICT,
 "jobId" text NOT NULL,
 "billId" text NOT NULL,
 kind text NOT NULL CHECK(kind IN ('MASTER','HOUSE')),
 "sourceHash" text NOT NULL,
 snapshot jsonb NOT NULL,
 status text NOT NULL DEFAULT 'PENDING' CHECK(status IN ('PENDING','PROCESSING','READY','FAILED')),
 result jsonb,
 attempts integer NOT NULL DEFAULT 0,
 "leaseToken" text,
 "leaseUntil" timestamp(3),
 "errorCode" text,
 model text,
 "createdAt" timestamp(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 "completedAt" timestamp(3),
 CONSTRAINT "LocalAiBillReview_job_scope" FOREIGN KEY("jobId","orgId") REFERENCES "FreightJob"(id,"orgId") ON DELETE RESTRICT,
 UNIQUE("orgId","jobId","billId","sourceHash")
);
CREATE INDEX IF NOT EXISTS "LocalAiBillReview_queue" ON "LocalAiBillReview"(status,"createdAt");
CREATE OR REPLACE FUNCTION baro_bill_review_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'BL_REVIEW_HISTORY_REQUIRED'; END IF;
 IF TG_OP='UPDATE' AND ROW(NEW.id,NEW."orgId",NEW."jobId",NEW."billId",NEW.kind,NEW."sourceHash",NEW.snapshot,NEW."createdAt") IS DISTINCT FROM ROW(OLD.id,OLD."orgId",OLD."jobId",OLD."billId",OLD.kind,OLD."sourceHash",OLD.snapshot,OLD."createdAt") THEN RAISE EXCEPTION 'BL_REVIEW_HISTORY_REQUIRED'; END IF;
 IF TG_OP='INSERT' AND NOT EXISTS(SELECT 1 FROM "FreightBill" b WHERE b.id=NEW."billId" AND b."orgId"=NEW."orgId" AND b.kind=NEW.kind AND (b."jobId"=NEW."jobId" OR EXISTS(SELECT 1 FROM "FreightJobMaster" m WHERE m."masterBillId"=b.id AND m."orgId"=NEW."orgId" AND m."jobId"=NEW."jobId" AND m."deletedAt" IS NULL))) THEN RAISE EXCEPTION 'BL_REVIEW_SCOPE'; END IF;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS "LocalAiBillReview_guard" ON "LocalAiBillReview";
CREATE TRIGGER "LocalAiBillReview_guard" BEFORE INSERT OR UPDATE OR DELETE ON "LocalAiBillReview" FOR EACH ROW EXECUTE FUNCTION baro_bill_review_guard();
-- The immutable insert guard validates the actual scoped BL. Review history
-- does not make an otherwise removable BL a new business dependency.
DO $$ BEGIN
 IF to_regprocedure('baro_record_usage_track()') IS NOT NULL THEN
  DROP TRIGGER IF EXISTS "LocalAiBillReview_record_usage_track" ON "LocalAiBillReview";
  CREATE TRIGGER "LocalAiBillReview_record_usage_track" AFTER INSERT OR UPDATE ON "LocalAiBillReview" FOR EACH ROW EXECUTE FUNCTION baro_record_usage_track();
 END IF;
END $$;
CREATE OR REPLACE FUNCTION baro_shipping_document_review_ready() RETURNS boolean LANGUAGE sql IMMUTABLE AS $$ SELECT true $$;
