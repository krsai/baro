-- Metadata only. Existing numbers are changed exclusively by the separately
-- authorized, scoped, verified maintenance runner, never by API startup.
CREATE UNIQUE INDEX IF NOT EXISTS "CompanyDocumentNumberReservation_scope_key"
 ON "CompanyDocumentNumberReservation"("orgId",kind,number);
CREATE TABLE IF NOT EXISTS "DocumentNumberChange" (
 "orgId" integer NOT NULL REFERENCES "Organization"(id) ON DELETE RESTRICT,
 kind text NOT NULL,
 "sourceTable" text NOT NULL,
 "sourceId" text NOT NULL,
 "previousNumber" text,
 number text NOT NULL,
 "sourceIssuedAt" timestamptz NOT NULL,
 "originalFingerprint" text NOT NULL,
 "changedAt" timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
 PRIMARY KEY("orgId","sourceTable","sourceId"),
 CONSTRAINT "DocumentNumberChange_number_key" UNIQUE(number),
 CONSTRAINT "DocumentNumberChange_reservation_fkey" FOREIGN KEY("orgId",kind,number)
 REFERENCES "CompanyDocumentNumberReservation"("orgId",kind,number) ON DELETE RESTRICT,
 CONSTRAINT "DocumentNumberChange_source_check" CHECK (
 (kind='INV' AND "sourceTable"='Invoice') OR (kind='EXP' AND "sourceTable"='ExpenseRequest')
 OR (kind='PAY' AND "sourceTable"='PayrollPayableDocument') OR (kind='JOB' AND "sourceTable"='FreightJob')
 OR (kind='DSP' AND "sourceTable"='FreightDispatch') OR (kind='BNK' AND "sourceTable" IN ('BankLedgerDocument','BankLedgerManagementNumber')))
);
CREATE OR REPLACE FUNCTION baro_document_number_change_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE source_row jsonb; company_field text; number_field text; id_field text;
BEGIN
 IF TG_OP<>'INSERT' THEN RAISE EXCEPTION 'DOCUMENT_NUMBER_CHANGE_IMMUTABLE'; END IF;
 company_field=CASE WHEN NEW."sourceTable"='Invoice' THEN 'sellerOrgId' ELSE 'orgId' END;
 number_field=CASE WHEN NEW."sourceTable"='Invoice' THEN 'invoiceNumber' WHEN NEW."sourceTable" IN ('FreightJob','FreightDispatch') THEN 'number' ELSE 'managementNumber' END;
 id_field=CASE WHEN NEW."sourceTable"='BankLedgerManagementNumber' THEN 'entryId' ELSE 'id' END;
 IF NEW."sourceTable" NOT IN ('Invoice','ExpenseRequest','PayrollPayableDocument','FreightJob','FreightDispatch','BankLedgerDocument','BankLedgerManagementNumber') THEN RAISE EXCEPTION 'DOCUMENT_NUMBER_CHANGE_INVALID'; END IF;
 EXECUTE format('SELECT to_jsonb(t) FROM %I t WHERE %I::text=$1 AND %I=$2 FOR UPDATE',NEW."sourceTable",id_field,company_field)
 INTO source_row USING NEW."sourceId",NEW."orgId";
 IF source_row IS NULL OR source_row->>number_field IS DISTINCT FROM NEW."previousNumber"
 OR md5((source_row-number_field)::text)<>NEW."originalFingerprint"
 OR NEW.number !~ ('^[A-Z0-9]{2,20}-'||NEW.kind||'-[0-9]{7}$')
 THEN RAISE EXCEPTION 'DOCUMENT_NUMBER_CHANGE_INVALID'; END IF;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS "DocumentNumberChange_guard" ON "DocumentNumberChange";
CREATE TRIGGER "DocumentNumberChange_guard" BEFORE INSERT OR UPDATE OR DELETE ON "DocumentNumberChange"
 FOR EACH ROW EXECUTE FUNCTION baro_document_number_change_guard();
