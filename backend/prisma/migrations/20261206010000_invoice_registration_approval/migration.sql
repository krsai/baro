-- Add registration/edit policies without changing past requests or issued snapshots.
INSERT INTO "SystemSetting" (key,value,"updatedAt") SELECT 'APPROVAL_DEFAULT:INVOICE:'||operation,value||'{"revision":0}'::jsonb,now() FROM "SystemSetting" CROSS JOIN (VALUES ('CREATE'),('UPDATE')) x(operation) WHERE key='APPROVAL_DEFAULT:INVOICE:DELETE' ON CONFLICT(key) DO NOTHING;
ALTER TABLE "ChangeApprovalRequest" DROP CONSTRAINT IF EXISTS "ChangeApprovalRequest_state_check";
ALTER TABLE "ChangeApprovalRequest" ADD CONSTRAINT "ChangeApprovalRequest_state_check" CHECK(menu IN ('EXPENSE','BANK_LEDGER','INVOICE') AND operation IN ('CREATE','UPDATE','DELETE') AND (operation='CREATE' AND (menu='BANK_LEDGER' AND "sourceKind"='batch' OR menu='INVOICE' AND "sourceKind"='invoiceDraft') AND num_nonnulls("expenseRequestId","ledgerEntryId","legacyCostId","legacyRecordId","invoiceId")=0 OR operation<>'CREATE' AND (num_nonnulls("expenseRequestId","ledgerEntryId","legacyCostId","legacyRecordId","invoiceId")=1 OR (menu='INVOICE' AND "sourceKind"='invoice' AND "invoiceId" IS NULL AND "beforeSnapshot"->'invoice'->>'id'="sourceId"))) AND length(reason)<=1000 AND (operation<>'DELETE' OR length(trim(reason))>0) AND status IN ('PENDING','APPROVED','REJECTED') AND (status='PENDING' AND "decidedAt" IS NULL AND "appliedAt" IS NULL AND "decidedByEmployeeId" IS NULL OR status='APPROVED' AND "decidedAt" IS NOT NULL AND "appliedAt" IS NOT NULL AND "decidedByEmployeeId" IS NOT NULL OR status='REJECTED' AND "decidedAt" IS NOT NULL AND "decidedByEmployeeId" IS NOT NULL AND "appliedAt" IS NULL));
DO $$ DECLARE definition text; BEGIN
 definition:=pg_get_functiondef('baro_change_request_guard()'::regprocedure);
 definition:=replace(definition,'IF NEW.operation=''CREATE'' AND (NEW.menu<>''BANK_LEDGER''','IF NEW.operation=''CREATE'' AND NEW.menu<>''INVOICE'' AND (NEW.menu<>''BANK_LEDGER''');
 EXECUTE definition;
 definition:=pg_get_functiondef('baro_change_applied_guard()'::regprocedure);
 definition:=replace(definition,'IF r.operation=''CREATE'' AND NOT EXISTS','IF r.menu=''BANK_LEDGER'' AND r.operation=''CREATE'' AND NOT EXISTS');EXECUTE definition;
 definition:=pg_get_functiondef('baro_invoice_change_guard()'::regprocedure);
 IF position('invoiceDraft' in definition)=0 THEN
 definition:=replace(definition,'IF TG_TABLE_NAME=''ChangeApprovalRequest'' THEN','IF TG_TABLE_NAME=''ChangeApprovalRequest'' THEN
  IF NEW.menu=''INVOICE'' AND NEW.operation=''CREATE'' THEN
   IF NEW."sourceKind"<>''invoiceDraft'' OR NEW."invoiceId" IS NOT NULL OR NOT EXISTS(SELECT 1 FROM "InvoiceDraft" WHERE id=NEW."sourceId" AND "sellerOrgId"=NEW."orgId" AND revision::text=NEW.payload->>''draftRevision'') THEN RAISE EXCEPTION ''CHANGE_INVALID_SOURCE''; END IF;
   RETURN NEW;
  END IF;');
 END IF;
 definition:=replace(definition,'NEW.operation<>''DELETE''','NEW.operation NOT IN (''DELETE'',''UPDATE'')');
 EXECUTE definition;
END $$;
CREATE OR REPLACE FUNCTION baro_invoice_change_applied_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE current_row "ChangeApprovalRequest";
BEGIN
 SELECT * INTO current_row FROM "ChangeApprovalRequest" WHERE id=NEW.id;
 IF current_row.menu='INVOICE' AND current_row.status='APPROVED' THEN
  IF current_row.operation='DELETE' THEN
   IF current_row."invoiceId" IS NOT NULL OR EXISTS(SELECT 1 FROM "Invoice" WHERE id=current_row."sourceId") THEN RAISE EXCEPTION 'CHANGE_NOT_APPLIED'; END IF;
  ELSIF current_row.operation='CREATE' THEN
   IF NOT EXISTS(SELECT 1 FROM "Invoice" WHERE id=current_row.result->>'id' AND "sellerOrgId"=current_row."orgId" AND "clientKey"=current_row."sourceId"||':'||(current_row.payload->>'draftRevision')) THEN RAISE EXCEPTION 'CHANGE_NOT_APPLIED'; END IF;
  ELSE
   IF NOT EXISTS(SELECT 1 FROM "InvoiceEditEvent" WHERE "orgId"=current_row."orgId" AND "invoiceId"=current_row."invoiceId" AND "clientKey"=current_row.payload->>'clientKey') THEN RAISE EXCEPTION 'CHANGE_NOT_APPLIED'; END IF;
  END IF;
 END IF;
 RETURN NEW;
END $$;
-- Keep the new policy-aware application and guards on rollback; no history deletion.

CREATE OR REPLACE FUNCTION baro_invoice_registration_ready() RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT position('invoiceDraft' in pg_get_functiondef('baro_invoice_change_guard()'::regprocedure))>0 AND position('NEW.menu<>''INVOICE''' in pg_get_functiondef('baro_change_request_guard()'::regprocedure))>0 $$;

DO $$ BEGIN IF NOT baro_invoice_registration_ready() THEN RAISE EXCEPTION 'INVOICE_APPROVAL_MIGRATION_INCOMPLETE'; END IF; END $$;
