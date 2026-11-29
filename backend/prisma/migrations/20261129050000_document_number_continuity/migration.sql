-- Preserve existing document numbers/snapshots. Enforce global uniqueness for
-- the new canonical format and continue after the highest occupied suffix.
CREATE UNIQUE INDEX IF NOT EXISTS "CompanyDocumentNumberReservation_global_key"
 ON "CompanyDocumentNumberReservation"(lower(number))
 WHERE number ~* '^[A-Z0-9]{2,20}-(INV|EXP|PAY|JOB|DSP|BNK)-[0-9]{7}$';

CREATE OR REPLACE FUNCTION baro_all_document_numbers() RETURNS TABLE(number text) LANGUAGE sql STABLE AS $$
 SELECT number FROM "CompanyDocumentNumberReservation"
 UNION ALL SELECT "invoiceNumber" FROM "Invoice"
 UNION ALL SELECT "managementNumber" FROM "ExpenseRequest"
 UNION ALL SELECT "managementNumber" FROM "PayrollPayableDocument"
 UNION ALL SELECT number FROM "FreightJob"
 UNION ALL SELECT number FROM "FreightDispatch"
 UNION ALL SELECT "managementNumber" FROM "BankLedgerDocument"
 UNION ALL SELECT "managementNumber" FROM "BankLedgerManagementNumber";
$$;

CREATE OR REPLACE FUNCTION baro_allocate_document_number(company_id integer, document_kind text, manual text DEFAULT '', assigned_at timestamptz DEFAULT CURRENT_TIMESTAMP)
RETURNS text LANGUAGE plpgsql AS $$
DECLARE prefix text; month_key text; candidate text; seq integer; lock_key integer; number_prefix text; occupied integer;
BEGIN
 lock_key=CASE document_kind WHEN 'INV' THEN 202610281 WHEN 'EXP' THEN 202610282 WHEN 'PAY' THEN 202610283 WHEN 'JOB' THEN 202611291 WHEN 'DSP' THEN 202611292 WHEN 'BNK' THEN 202611293 END;
 IF lock_key IS NULL OR assigned_at IS NULL THEN RAISE EXCEPTION 'INVALID_DOCUMENT_NUMBER'; END IF;
 PERFORM pg_advisory_xact_lock(company_id,lock_key);
 IF manual IS NULL THEN manual=''; END IF;
 manual=btrim(manual);
 IF length(manual)>200 OR manual ~ '[[:cntrl:]]' THEN RAISE EXCEPTION 'INVALID_DOCUMENT_NUMBER'; END IF;
 IF manual<>'' THEN
  IF baro_document_number_exists(company_id,document_kind,manual)
  OR manual ~* '^[A-Z0-9]{2,20}-(INV|EXP|PAY|JOB|DSP|BNK)-[0-9]{7}$'
  AND EXISTS(SELECT 1 FROM baro_all_document_numbers() n WHERE lower(n.number)=lower(manual))
  THEN RAISE EXCEPTION 'DOCUMENT_NUMBER_ALREADY_EXISTS'; END IF;
  INSERT INTO "CompanyDocumentNumberReservation"("orgId",kind,number) VALUES(company_id,document_kind,manual) ON CONFLICT DO NOTHING;
  IF NOT FOUND THEN RAISE EXCEPTION 'DOCUMENT_NUMBER_ALREADY_EXISTS'; END IF;
  RETURN manual;
 END IF;
 SELECT code INTO prefix FROM "Organization" WHERE id=company_id FOR SHARE;
 IF prefix IS NULL OR prefix !~ '^[A-Z0-9]{2,20}$' THEN RAISE EXCEPTION 'DOCUMENT_NUMBER_PREFIX_REQUIRED'; END IF;
 month_key=to_char(assigned_at AT TIME ZONE 'Asia/Ho_Chi_Minh','YYYYMM');
 number_prefix=prefix||'-'||document_kind||'-'||right(month_key,4);
 SELECT "lastNumber" INTO seq FROM "CompanyDocumentNumberCounter" WHERE "orgId"=company_id AND kind=document_kind AND period=month_key FOR UPDATE;
 SELECT max(right(n.number,3)::integer) INTO occupied FROM baro_all_document_numbers() n
 WHERE n.number ~* ('^'||number_prefix||'[0-9]{3}$');
 seq=greatest(coalesce(seq,0),coalesce(occupied,0));
 LOOP
  seq=seq+1;
  IF seq>999 THEN RAISE EXCEPTION 'DOCUMENT_NUMBER_EXHAUSTED'; END IF;
  candidate=number_prefix||lpad(seq::text,3,'0');
  -- The partial global unique index also arbitrates simultaneous reservations
  -- from another company/type, including manually supplied canonical numbers.
  INSERT INTO "CompanyDocumentNumberReservation"("orgId",kind,number) VALUES(company_id,document_kind,candidate) ON CONFLICT DO NOTHING;
  EXIT WHEN FOUND;
 END LOOP;
 INSERT INTO "CompanyDocumentNumberCounter"("orgId",kind,period,"lastNumber") VALUES(company_id,document_kind,month_key,seq)
 ON CONFLICT("orgId",kind,period) DO UPDATE SET "lastNumber"=EXCLUDED."lastNumber";
 RETURN candidate;
END $$;
