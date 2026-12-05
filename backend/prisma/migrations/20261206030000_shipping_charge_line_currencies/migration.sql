-- Keep legacy rows and financial snapshots unchanged. The scalar amount remains
-- the subtotal in currencyCode; entryLines own all other currency subtotals.
CREATE OR REPLACE FUNCTION baro_shipping_charge_currency_lines_valid(lines JSONB, total NUMERIC, currency TEXT) RETURNS BOOLEAN LANGUAGE plpgsql IMMUTABLE AS $$
DECLARE line JSONB; subtotal NUMERIC=0; ids TEXT[]='{}'; code TEXT;
BEGIN
 IF lines IS NULL THEN RETURN true; END IF;
 IF jsonb_typeof(lines)<>'array' OR jsonb_array_length(lines) NOT BETWEEN 1 AND 50 THEN RETURN false; END IF;
 IF COALESCE(lines->0->>'currencyCode',currency)<>currency THEN RETURN false; END IF;
 FOR line IN SELECT value FROM jsonb_array_elements(lines) LOOP
  IF line ? 'currencyCode' AND (jsonb_typeof(line->'currencyCode')<>'string' OR COALESCE(line->>'currencyCode','')='') THEN RETURN false; END IF;
  IF NOT baro_shipping_charge_lines_valid(jsonb_build_array(line-'currencyCode'),round((line->>'quantity')::numeric*(line->>'unitPrice')::numeric,4)) OR line->>'id'=ANY(ids) THEN RETURN false; END IF;
  ids=array_append(ids,line->>'id');code=COALESCE(line->>'currencyCode',currency);
  IF code=currency THEN subtotal=subtotal+round((line->>'quantity')::numeric*(line->>'unitPrice')::numeric,4); END IF;
 END LOOP;
 RETURN subtotal=total;
EXCEPTION WHEN invalid_text_representation OR numeric_value_out_of_range THEN RETURN false;
END $$;
ALTER TABLE "ShippingChargeDraft" DROP CONSTRAINT IF EXISTS "ShippingChargeDraft_entry_fields_check";
ALTER TABLE "ShippingChargeDraft" ADD CONSTRAINT "ShippingChargeDraft_entry_fields_check" CHECK(
 ("chargeDate" IS NULL OR "chargeDate" ~ '^[1-9][0-9]{3}-[0-9]{2}-[0-9]{2}$') AND
 ("quantityUnit" IS NULL OR length("quantityUnit")<=80) AND baro_document_evidence_shape("evidenceFiles") AND
 baro_shipping_charge_currency_lines_valid("entryLines",amount,"currencyCode"));
-- Rollback: stop mixed-currency writes and retain this constraint and originals.
-- The previous app cannot edit mixed-currency groups safely.
