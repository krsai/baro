CREATE TABLE IF NOT EXISTS "PurchaseReview" (
 id text PRIMARY KEY, "orgId" integer NOT NULL, "jobId" text NOT NULL,
 "chargeId" text NOT NULL, "actorId" integer NOT NULL,
 "attachmentId" text NOT NULL REFERENCES "EvidenceAttachment"(id),
 "sourceHash" text NOT NULL, mime text NOT NULL, base64 text,
 context jsonb NOT NULL, result jsonb, decision jsonb, model text,
 status text NOT NULL DEFAULT 'PENDING' CHECK(status IN ('PENDING','PROCESSING','READY','FAILED')),
 attempts integer NOT NULL DEFAULT 0, "errorCode" text, "leaseToken" text, "leaseUntil" timestamp(3),
 "createdAt" timestamp(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "confirmedAt" timestamp(3),
 FOREIGN KEY ("jobId","orgId") REFERENCES "FreightJob"(id,"orgId"),
 FOREIGN KEY ("actorId","orgId") REFERENCES "Employee"(id,"orgId")
);
CREATE INDEX IF NOT EXISTS "PurchaseReview_queue" ON "PurchaseReview"(status,"createdAt");
CREATE INDEX IF NOT EXISTS "PurchaseReview_history" ON "PurchaseReview"("orgId","jobId","chargeId");
CREATE UNIQUE INDEX IF NOT EXISTS "PurchaseReview_unique_file" ON "PurchaseReview"("orgId","sourceHash") WHERE decision IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS "PurchaseReview_unique_number" ON "PurchaseReview"("orgId",(decision->>'partyId'),upper(trim(decision->>'number'))) WHERE decision IS NOT NULL;
CREATE OR REPLACE FUNCTION baro_purchase_review_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP='DELETE' OR OLD.decision IS NOT NULL OR
 (OLD.status='READY' AND (NEW.decision IS NULL OR (to_jsonb(OLD)-'decision'-'confirmedAt') IS DISTINCT FROM (to_jsonb(NEW)-'decision'-'confirmedAt')))
 THEN RAISE EXCEPTION 'Immutable purchase review'; END IF;
 IF NEW.decision IS NOT NULL THEN
  IF OLD.status<>'READY' THEN RAISE EXCEPTION 'Incomplete review'; END IF;
  NEW."confirmedAt":=CURRENT_TIMESTAMP;
 END IF;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS "PurchaseReview_guard" ON "PurchaseReview";
CREATE TRIGGER "PurchaseReview_guard" BEFORE UPDATE OR DELETE ON "PurchaseReview" FOR EACH ROW EXECUTE FUNCTION baro_purchase_review_guard();
DO $setup$
BEGIN
 IF to_regprocedure('baro_record_usage_track()') IS NOT NULL THEN
  DROP TRIGGER IF EXISTS "PurchaseReview_record_usage_track" ON "PurchaseReview";
  CREATE TRIGGER "PurchaseReview_record_usage_track" AFTER INSERT OR UPDATE ON "PurchaseReview"
   FOR EACH ROW EXECUTE FUNCTION baro_record_usage_track();
 END IF;
END $setup$;
