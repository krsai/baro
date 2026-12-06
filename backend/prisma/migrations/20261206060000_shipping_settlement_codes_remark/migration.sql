ALTER TABLE "ShippingChargeDraft" ADD COLUMN IF NOT EXISTS remark TEXT NOT NULL DEFAULT '';
DO $$ BEGIN
 IF NOT EXISTS(SELECT 1 FROM pg_constraint WHERE conname='ShippingChargeDraft_remark_check') THEN
  ALTER TABLE "ShippingChargeDraft" ADD CONSTRAINT "ShippingChargeDraft_remark_check" CHECK(length(remark)<=5000);
 END IF;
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
  clean=line-'currencyCode'-'transactionCodeId'-'code'-'codeDescription';
  IF line ? 'currencyCode' AND (jsonb_typeof(line->'currencyCode')<>'string' OR COALESCE(line->>'currencyCode','')='') THEN RETURN false; END IF;
  IF NOT baro_shipping_charge_lines_valid(jsonb_build_array(clean),round((line->>'quantity')::numeric*(line->>'unitPrice')::numeric,4)) OR line->>'id'=ANY(ids) THEN RETURN false; END IF;
  ids=array_append(ids,line->>'id');code=COALESCE(line->>'currencyCode',currency);
  IF code=currency THEN subtotal=subtotal+round((line->>'quantity')::numeric*(line->>'unitPrice')::numeric,4); END IF;
 END LOOP;
 RETURN subtotal=total;
EXCEPTION WHEN invalid_text_representation OR numeric_value_out_of_range THEN RETURN false;
END $$;
CREATE OR REPLACE FUNCTION baro_shipping_charge_code_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE line JSONB; code "TransactionCode";
BEGIN
 FOR line IN SELECT value FROM jsonb_array_elements(COALESCE(NEW."entryLines",'[]'::jsonb)) LOOP
  IF line ? 'transactionCodeId' THEN
   SELECT * INTO code FROM "TransactionCode" WHERE id=(line->>'transactionCodeId')::integer AND "ownerOrgId"=NEW."orgId";
   IF NOT FOUND THEN RAISE EXCEPTION 'LEDGER_ACCOUNTING_CODE_INVALID'; END IF;
   INSERT INTO "RecordUsage"("tableName","recordKey","sourceTable") VALUES('TransactionCode',baro_delete_key('"TransactionCode"'::regclass,to_jsonb(code)),'ShippingChargeDraft') ON CONFLICT DO NOTHING;
  END IF;
 END LOOP;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS "ShippingChargeDraft_code_guard" ON "ShippingChargeDraft";
CREATE TRIGGER "ShippingChargeDraft_code_guard" AFTER INSERT OR UPDATE ON "ShippingChargeDraft" FOR EACH ROW EXECUTE FUNCTION baro_shipping_charge_code_guard();
