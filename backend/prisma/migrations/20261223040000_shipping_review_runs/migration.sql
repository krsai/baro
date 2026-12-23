ALTER TABLE "LocalAiBillReview" DROP CONSTRAINT IF EXISTS "LocalAiBillReview_kind_check";
ALTER TABLE "LocalAiBillReview" ADD CONSTRAINT "LocalAiBillReview_kind_check" CHECK(kind IN ('MASTER','HOUSE','COMMERCIAL_INVOICE','PACKING_LIST','AN','DO','POD','MANIFEST'));
ALTER TABLE "LocalAiBillReview" ADD COLUMN IF NOT EXISTS "runNumber" bigint GENERATED ALWAYS AS IDENTITY;
CREATE INDEX IF NOT EXISTS "LocalAiBillReview_latest" ON "LocalAiBillReview" ("orgId","jobId","billId","runNumber" DESC);
CREATE OR REPLACE FUNCTION baro_bill_review_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'BL_REVIEW_HISTORY_REQUIRED'; END IF;
 IF TG_OP='UPDATE' AND ROW(NEW."runNumber",NEW.id,NEW."orgId",NEW."jobId",NEW."billId",NEW.kind,NEW."sourceHash",NEW.snapshot,NEW."createdAt") IS DISTINCT FROM ROW(OLD."runNumber",OLD.id,OLD."orgId",OLD."jobId",OLD."billId",OLD.kind,OLD."sourceHash",OLD.snapshot,OLD."createdAt") THEN RAISE EXCEPTION 'BL_REVIEW_HISTORY_REQUIRED'; END IF;
 IF TG_OP='INSERT' AND NEW.snapshot->>'targetType'='DOCUMENT' THEN
  IF NOT EXISTS(SELECT 1 FROM "FreightDocument" d WHERE d.id=NEW."billId" AND d."jobId"=NEW."jobId" AND d."orgId"=NEW."orgId" AND d.kind=NEW.kind
   AND NOT EXISTS(SELECT 1 FROM "ShippingDocumentRemoval" r WHERE r."sourceId"=d.id AND r."orgId"=d."orgId" AND r."sourceKind"='DOCUMENT')) THEN RAISE EXCEPTION 'BL_REVIEW_SCOPE'; END IF;
 ELSIF TG_OP='INSERT' AND NEW.snapshot->>'targetType'='IMPORT' THEN
  IF NOT EXISTS(SELECT 1 FROM "LocalAiBillImport" q WHERE q.id=NEW."billId" AND q."jobId"=NEW."jobId" AND q."orgId"=NEW."orgId" AND q.kind=NEW.kind AND q.status IN ('READY','FAILED')
   AND NOT EXISTS(SELECT 1 FROM "ShippingDocumentRemoval" r WHERE r."sourceId"=q.id AND r."orgId"=q."orgId" AND r."sourceKind"='IMPORT')) THEN RAISE EXCEPTION 'BL_REVIEW_SCOPE'; END IF;
 ELSIF TG_OP='INSERT' AND NOT EXISTS(SELECT 1 FROM "FreightBill" b WHERE b.id=NEW."billId" AND b."orgId"=NEW."orgId" AND b.kind=NEW.kind AND (b."jobId"=NEW."jobId" OR EXISTS(SELECT 1 FROM "FreightJobMaster" m WHERE m."masterBillId"=b.id AND m."orgId"=NEW."orgId" AND m."jobId"=NEW."jobId" AND m."deletedAt" IS NULL))) THEN RAISE EXCEPTION 'BL_REVIEW_SCOPE'; END IF;
 RETURN NEW;
END $$;
CREATE OR REPLACE FUNCTION baro_shipping_review_runs_ready() RETURNS boolean LANGUAGE sql IMMUTABLE AS $$ SELECT true $$;
