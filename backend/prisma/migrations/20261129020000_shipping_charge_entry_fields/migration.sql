-- Nullable fields preserve old internal drafts and linked financial snapshots.
ALTER TABLE "ShippingChargeDraft" ADD COLUMN IF NOT EXISTS "chargeDate" TEXT;
ALTER TABLE "ShippingChargeDraft" ADD COLUMN IF NOT EXISTS "quantityUnit" TEXT;
ALTER TABLE "ShippingChargeDraft" ADD COLUMN IF NOT EXISTS "evidenceFiles" JSONB;
ALTER TABLE "ShippingChargeDraft" ADD COLUMN IF NOT EXISTS "entryLines" JSONB;
CREATE OR REPLACE FUNCTION baro_shipping_charge_lines_valid(lines JSONB, total NUMERIC) RETURNS BOOLEAN LANGUAGE plpgsql IMMUTABLE AS $$
DECLARE line JSONB; summed NUMERIC=0; ids TEXT[]='{}';
BEGIN
 IF lines IS NULL THEN RETURN true; END IF;
 IF jsonb_typeof(lines)<>'array' OR jsonb_array_length(lines) NOT BETWEEN 1 AND 50 THEN RETURN false; END IF;
 FOR line IN SELECT value FROM jsonb_array_elements(lines) LOOP
  IF jsonb_typeof(line)<>'object' OR (line-'id'-'description'-'quantity'-'unitPrice'-'quantityUnit'-'amount')<>'{}'::jsonb OR COALESCE(line->>'id','') !~ '^[-a-zA-Z0-9_]{8,80}$' OR line->>'id'=ANY(ids)
  OR COALESCE(length(btrim(line->>'description')),0) NOT BETWEEN 1 AND 500
  OR COALESCE(line->>'quantity','') !~ '^[0-9]{1,16}(\.[0-9]{1,4})?$'
  OR COALESCE(line->>'unitPrice','') !~ '^[0-9]{1,20}(\.[0-9]{1,4})?$'
  OR length(COALESCE(line->>'quantityUnit',''))>80 THEN RETURN false; END IF;
  IF (line->>'quantity')::numeric<=0 THEN RETURN false; END IF;
  ids=array_append(ids,line->>'id');summed=summed+round((line->>'quantity')::numeric*(line->>'unitPrice')::numeric,4);
 END LOOP;
 RETURN summed=total;
END $$;
DO $$ BEGIN
 IF NOT EXISTS(SELECT 1 FROM pg_constraint WHERE conname='ShippingChargeDraft_entry_fields_check') THEN
 ALTER TABLE "ShippingChargeDraft" ADD CONSTRAINT "ShippingChargeDraft_entry_fields_check" CHECK(
 ("chargeDate" IS NULL OR "chargeDate" ~ '^[1-9][0-9]{3}-[0-9]{2}-[0-9]{2}$') AND
 ("quantityUnit" IS NULL OR length("quantityUnit")<=80) AND baro_document_evidence_shape("evidenceFiles") AND baro_shipping_charge_lines_valid("entryLines",amount));
 END IF;
END $$;
-- Rollback requires a compatible app retaining these fields; do not drop originals or audits.
