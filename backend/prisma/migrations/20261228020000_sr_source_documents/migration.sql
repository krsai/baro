ALTER TABLE "SrAnalysis"
 ADD COLUMN IF NOT EXISTS "sourceFile" text,
 ADD COLUMN IF NOT EXISTS "sourceName" text,
 ADD COLUMN IF NOT EXISTS "sourceHash" text,
 ADD COLUMN IF NOT EXISTS "sourceJobId" text REFERENCES "FreightJob"(id),
 ADD COLUMN IF NOT EXISTS "sourceRole" text,
 ADD COLUMN IF NOT EXISTS "sourceNumber" text;
CREATE INDEX IF NOT EXISTS sr_source_job ON "SrAnalysis"("sourceJobId") WHERE "sourceJobId" IS NOT NULL;
-- Do not expire an original still required by a pending decision or receipt.
CREATE OR REPLACE FUNCTION baro_sr_keep_pending() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF OLD."sourceFile" IS NOT NULL AND (
   EXISTS (SELECT 1 FROM "FreightJob" j WHERE j.id=OLD."sourceJobId" AND j."receiptStatus"='PENDING' AND baro_shipping_active(j.id))
   OR EXISTS (SELECT 1 FROM "ChangeApprovalRequest" a WHERE a."orgId"=OLD."orgId" AND a.menu='SHIPPING' AND a.operation='CREATE' AND a.status='PENDING'
     AND a."beforeSnapshot"->'srDocuments' @> jsonb_build_array(jsonb_build_object('id',OLD.id)))
 ) THEN RETURN NULL; END IF;
 RETURN OLD;
END $$;
DROP TRIGGER IF EXISTS sr_keep_pending ON "SrAnalysis";
CREATE TRIGGER sr_keep_pending BEFORE DELETE ON "SrAnalysis" FOR EACH ROW EXECUTE FUNCTION baro_sr_keep_pending();

CREATE OR REPLACE FUNCTION baro_shipping_shared_fields_v1() RETURNS TEXT[] LANGUAGE SQL IMMUTABLE AS $$ SELECT ARRAY['shipper','consignee','notify','vessel','voyage','etd','eta','origin','destination','placeOfReceipt','placeOfDelivery','cargo','marks','quantity','unit','weightKg','cbm','cbmFormula','freightTerms','incoterms','billTo','containers','containerCount','containerType']::text[] $$;
