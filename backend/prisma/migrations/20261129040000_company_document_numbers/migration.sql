-- New numbers only. Keep all historical document/FK/snapshot/approval data intact.
-- Retain reservations after document deletion. Roll back with a compatible app;
-- never drop/reset this registry, its counters, or old ledger identities.
CREATE TABLE IF NOT EXISTS "CompanyDocumentNumberCounter" (
 "orgId" integer NOT NULL REFERENCES "Organization"(id) ON DELETE RESTRICT,
 kind text NOT NULL CHECK (kind IN ('INV','EXP','PAY','JOB','DSP','BNK')),
 period text NOT NULL CHECK (period ~ '^[0-9]{4}(0[1-9]|1[0-2])$'),
 "lastNumber" integer NOT NULL CHECK ("lastNumber" BETWEEN 1 AND 999),
 PRIMARY KEY ("orgId",kind,period)
);
CREATE TABLE IF NOT EXISTS "CompanyDocumentNumberReservation" (
 "orgId" integer NOT NULL REFERENCES "Organization"(id) ON DELETE RESTRICT,
 kind text NOT NULL CHECK (kind IN ('INV','EXP','PAY','JOB','DSP','BNK')),
 number text NOT NULL CHECK (length(number) BETWEEN 1 AND 200 AND number !~ '[[:cntrl:]]'),
 "assignedAt" timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX IF NOT EXISTS "CompanyDocumentNumberReservation_number_key"
 ON "CompanyDocumentNumberReservation"("orgId",kind,lower(number));
CREATE OR REPLACE FUNCTION baro_document_number_history_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_TABLE_NAME='CompanyDocumentNumberCounter' THEN
  IF TG_OP='UPDATE' THEN
   IF NEW."orgId"=OLD."orgId" AND NEW.kind=OLD.kind AND NEW.period=OLD.period
   AND NEW."lastNumber">OLD."lastNumber" THEN RETURN NEW; END IF;
  END IF;
 END IF;
 RAISE EXCEPTION 'DOCUMENT_NUMBER_HISTORY_IMMUTABLE';
END $$;
DROP TRIGGER IF EXISTS "CompanyDocumentNumberCounter_history" ON "CompanyDocumentNumberCounter";
CREATE TRIGGER "CompanyDocumentNumberCounter_history" BEFORE UPDATE OR DELETE ON "CompanyDocumentNumberCounter"
 FOR EACH ROW EXECUTE FUNCTION baro_document_number_history_guard();
DROP TRIGGER IF EXISTS "CompanyDocumentNumberReservation_history" ON "CompanyDocumentNumberReservation";
CREATE TRIGGER "CompanyDocumentNumberReservation_history" BEFORE UPDATE OR DELETE ON "CompanyDocumentNumberReservation"
 FOR EACH ROW EXECUTE FUNCTION baro_document_number_history_guard();

CREATE OR REPLACE FUNCTION baro_document_number_exists(company_id integer, document_kind text, candidate text)
RETURNS boolean LANGUAGE plpgsql STABLE AS $$
BEGIN
 IF EXISTS(SELECT 1 FROM "CompanyDocumentNumberReservation" WHERE "orgId"=company_id AND kind=document_kind AND lower(number)=lower(candidate)) THEN RETURN true; END IF;
 CASE document_kind
 WHEN 'INV' THEN RETURN EXISTS(SELECT 1 FROM "Invoice" WHERE "sellerOrgId"=company_id AND lower("invoiceNumber")=lower(candidate));
 WHEN 'EXP' THEN RETURN EXISTS(SELECT 1 FROM "ExpenseRequest" WHERE "orgId"=company_id AND lower(coalesce("managementNumber",'EXP-'||lpad(id::text,greatest(6,length(id::text)),'0')))=lower(candidate));
 WHEN 'PAY' THEN RETURN EXISTS(SELECT 1 FROM "PayrollPayableDocument" WHERE "orgId"=company_id AND lower("managementNumber")=lower(candidate));
 WHEN 'JOB' THEN RETURN EXISTS(SELECT 1 FROM "FreightJob" WHERE "orgId"=company_id AND lower(number)=lower(candidate));
 WHEN 'DSP' THEN RETURN EXISTS(SELECT 1 FROM "FreightDispatch" WHERE "orgId"=company_id AND lower(number)=lower(candidate));
 WHEN 'BNK' THEN RETURN EXISTS(SELECT 1 FROM "BankLedgerDocument" WHERE "orgId"=company_id AND lower("managementNumber")=lower(candidate))
 OR EXISTS(SELECT 1 FROM "BankLedgerManagementNumber" WHERE "orgId"=company_id AND lower("managementNumber")=lower(candidate));
 ELSE RAISE EXCEPTION 'INVALID_DOCUMENT_NUMBER';
 END CASE;
END $$;

CREATE OR REPLACE FUNCTION baro_allocate_document_number(company_id integer, document_kind text, manual text DEFAULT '', assigned_at timestamptz DEFAULT CURRENT_TIMESTAMP)
RETURNS text LANGUAGE plpgsql AS $$
DECLARE prefix text; month_key text; candidate text; seq integer; lock_key integer;
BEGIN
 lock_key=CASE document_kind WHEN 'INV' THEN 202610281 WHEN 'EXP' THEN 202610282 WHEN 'PAY' THEN 202610283 WHEN 'JOB' THEN 202611291 WHEN 'DSP' THEN 202611292 WHEN 'BNK' THEN 202611293 END;
 IF lock_key IS NULL OR assigned_at IS NULL THEN RAISE EXCEPTION 'INVALID_DOCUMENT_NUMBER'; END IF;
 PERFORM pg_advisory_xact_lock(company_id,lock_key);
 IF manual IS NULL THEN manual=''; END IF;
 manual=btrim(manual);
 IF length(manual)>200 OR manual ~ '[[:cntrl:]]' THEN RAISE EXCEPTION 'INVALID_DOCUMENT_NUMBER'; END IF;
 IF manual<>'' THEN
  IF baro_document_number_exists(company_id,document_kind,manual) THEN RAISE EXCEPTION 'DOCUMENT_NUMBER_ALREADY_EXISTS'; END IF;
  INSERT INTO "CompanyDocumentNumberReservation"("orgId",kind,number) VALUES(company_id,document_kind,manual);
  RETURN manual;
 END IF;
 SELECT code INTO prefix FROM "Organization" WHERE id=company_id FOR SHARE;
 IF prefix IS NULL OR prefix !~ '^[A-Z0-9]{2,20}$' THEN RAISE EXCEPTION 'DOCUMENT_NUMBER_PREFIX_REQUIRED'; END IF;
 month_key=to_char(assigned_at AT TIME ZONE 'Asia/Ho_Chi_Minh','YYYYMM');
 SELECT "lastNumber" INTO seq FROM "CompanyDocumentNumberCounter" WHERE "orgId"=company_id AND kind=document_kind AND period=month_key FOR UPDATE;
 seq=coalesce(seq,0);
 LOOP
  seq=seq+1;
  IF seq>999 THEN RAISE EXCEPTION 'DOCUMENT_NUMBER_EXHAUSTED'; END IF;
  candidate=prefix||'-'||document_kind||'-'||right(month_key,4)||lpad(seq::text,3,'0');
  EXIT WHEN NOT baro_document_number_exists(company_id,document_kind,candidate);
 END LOOP;
 INSERT INTO "CompanyDocumentNumberCounter"("orgId",kind,period,"lastNumber") VALUES(company_id,document_kind,month_key,seq)
 ON CONFLICT("orgId",kind,period) DO UPDATE SET "lastNumber"=EXCLUDED."lastNumber";
 INSERT INTO "CompanyDocumentNumberReservation"("orgId",kind,number) VALUES(company_id,document_kind,candidate);
 RETURN candidate;
END $$;

-- Keep approval checks and document completeness triggers. Only replace issuance.
CREATE OR REPLACE FUNCTION baro_ledger_document_insert() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 NEW."changeRequestId"=current_setting('baro.change_request_id',true);
 IF NEW."transactionDate" !~ '^[1-9][0-9]{3}-[0-9]{2}-[0-9]{2}$' THEN RAISE EXCEPTION 'LEDGER_NUMBER_INVALID_DATE'; END IF;
 IF NOT EXISTS(SELECT 1 FROM "ChangeApprovalRequest" r
 WHERE r.id=current_setting('baro.change_request_id',true) AND r."orgId"=NEW."orgId"
 AND r.menu='BANK_LEDGER' AND r.operation IN('CREATE','UPDATE') AND r.status='APPROVED'
 AND r."decidedByEmployeeId"::text=current_setting('baro.change_approver',true)
 AND r.payload->>'documentVersion'='1' AND r.payload->'evidenceFiles'=NEW."evidenceFiles"
 AND r.payload->'rows'->0->>'transactionDate'=NEW."transactionDate") THEN RAISE EXCEPTION 'CHANGE_APPROVAL_REQUIRED'; END IF;
 NEW."managementNumber"=baro_allocate_document_number(NEW."orgId",'BNK');
 RETURN NEW;
END $$;

CREATE OR REPLACE FUNCTION baro_assign_ledger_number(entry_id text, company_id integer, entry_date text, source text, original_row jsonb) RETURNS void LANGUAGE plpgsql AS $$
DECLARE entry_year integer; next_number integer; assigned_number text;
BEGIN
 IF EXISTS(SELECT 1 FROM "BankLedgerManagementNumber" WHERE "entryId"=entry_id AND "orgId"=company_id) THEN RETURN; END IF;
 IF entry_date !~ '^[1-9][0-9]{3}-[0-9]{2}-[0-9]{2}$' THEN RAISE EXCEPTION 'LEDGER_NUMBER_INVALID_DATE'; END IF;
 -- Preserve the sidecar's historical year/sequence uniqueness independently of
 -- the new display number and monthly counter. No historical backfill here.
 entry_year=left(entry_date,4)::integer;
 assigned_number=baro_allocate_document_number(company_id,'BNK');
 INSERT INTO "BankLedgerNumberCounter"("orgId",year,"lastNumber") VALUES(company_id,entry_year,1)
 ON CONFLICT ("orgId",year) DO UPDATE SET "lastNumber"="BankLedgerNumberCounter"."lastNumber"+1 RETURNING "lastNumber" INTO next_number;
 INSERT INTO "BankLedgerManagementNumber"("entryId","orgId","managementNumber",year,sequence,origin,"originalRow")
 VALUES(entry_id,company_id,assigned_number,entry_year,next_number,source,original_row);
END $$;

CREATE OR REPLACE FUNCTION baro_payroll_document_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP<>'INSERT' THEN RAISE EXCEPTION 'PAYROLL_HISTORY_IMMUTABLE'; END IF;
 IF NOT baro_payroll_actor(NEW."orgId",NEW."createdByEmployeeId") OR NOT EXISTS(SELECT 1 FROM "PayrollSnapshot" s WHERE s.id=NEW."snapshotId" AND s."orgId"=NEW."orgId" AND NOT s."isProvisional" AND s.month=NEW.month) OR NOT EXISTS(SELECT 1 FROM "TransactionCode" c JOIN "TransactionCodeBase" b ON b.id=c."baseId" JOIN "TaxTreatment" t ON t.id=c."taxTreatmentId" WHERE c.id=NEW."accountingCodeId" AND c."ownerOrgId"=NEW."orgId" AND c."isActive" AND b."isActive" AND b.code='SAL' AND t.suffix='E') THEN RAISE EXCEPTION 'PAYROLL_PAYABLE_INVALID_SOURCE'; END IF;
 IF NOT EXISTS(SELECT 1 FROM "CompanyDocumentNumberReservation" WHERE "orgId"=NEW."orgId" AND kind='PAY' AND number=NEW."managementNumber") THEN RAISE EXCEPTION 'PAYROLL_PAYABLE_INVALID_SOURCE'; END IF;
 RETURN NEW;
END $$;
