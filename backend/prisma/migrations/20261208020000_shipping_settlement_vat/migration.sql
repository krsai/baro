-- Optional VAT metadata is validated separately from the legacy net-amount shape.
-- Existing drafts and issued snapshots are never rewritten.
CREATE OR REPLACE FUNCTION baro_shipping_settlement_vat_valid(line JSONB) RETURNS BOOLEAN LANGUAGE plpgsql IMMUTABLE AS $$
BEGIN
 IF NOT line ? 'vatRate' THEN RETURN true; END IF;
 RETURN jsonb_typeof(line->'vatRate')='string' AND (line->>'vatRate') ~ '^[0-9]{1,3}(\.[0-9]{1,2})?$' AND (line->>'vatRate')::numeric BETWEEN 0 AND 100;
EXCEPTION WHEN invalid_text_representation OR numeric_value_out_of_range THEN RETURN false;
END $$;
CREATE OR REPLACE FUNCTION baro_shipping_charge_currency_lines_valid(lines JSONB,total NUMERIC,currency TEXT) RETURNS BOOLEAN LANGUAGE plpgsql IMMUTABLE AS $$
DECLARE line JSONB; clean JSONB; subtotal NUMERIC=0; ids TEXT[]='{}'; code TEXT;
BEGIN
 IF lines IS NULL THEN RETURN true; END IF;
 IF jsonb_typeof(lines)<>'array' OR jsonb_array_length(lines) NOT BETWEEN 1 AND 50 THEN RETURN false; END IF;
 IF lines->0 ? 'currencyCode' AND lines->0->>'currencyCode'<>currency THEN RETURN false; END IF;
 FOR line IN SELECT value FROM jsonb_array_elements(lines) LOOP
  IF line ? 'transactionCodeId' AND (jsonb_typeof(line->'transactionCodeId')<>'number' OR (line->>'transactionCodeId') !~ '^[1-9][0-9]*$') THEN RETURN false; END IF;
  IF line ? 'code' AND (jsonb_typeof(line->'code')<>'string' OR length(line->>'code')>80) THEN RETURN false; END IF;
  IF line ? 'codeDescription' AND (jsonb_typeof(line->'codeDescription')<>'string' OR length(line->>'codeDescription')>500) THEN RETURN false; END IF;
  IF NOT baro_shipping_settlement_vat_valid(line) THEN RETURN false; END IF;
  clean=line-'currencyCode'-'transactionCodeId'-'code'-'codeDescription'-'vatRate';
  IF line ? 'currencyCode' AND (jsonb_typeof(line->'currencyCode')<>'string' OR COALESCE(line->>'currencyCode','')='') THEN RETURN false; END IF;
  IF NOT baro_shipping_charge_lines_valid(jsonb_build_array(clean),round((line->>'quantity')::numeric*(line->>'unitPrice')::numeric,4)) OR line->>'id'=ANY(ids) THEN RETURN false; END IF;
  ids=array_append(ids,line->>'id');code=COALESCE(line->>'currencyCode',currency);
  IF code=currency THEN subtotal=subtotal+round((line->>'quantity')::numeric*(line->>'unitPrice')::numeric,4); END IF;
 END LOOP;
 RETURN subtotal=total;
EXCEPTION WHEN invalid_text_representation OR numeric_value_out_of_range THEN RETURN false;
END $$;
