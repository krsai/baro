-- Saved drafts and DN/CN share the connector, not business document storage.
CREATE UNIQUE INDEX IF NOT EXISTS "InvoiceDraft_translation_scope" ON "InvoiceDraft"(id,"sellerOrgId");
CREATE UNIQUE INDEX IF NOT EXISTS "ShippingChargeDraft_translation_scope" ON "ShippingChargeDraft"(id,"orgId");
CREATE TABLE IF NOT EXISTS "LocalAiFinancialRemark" (
 id TEXT PRIMARY KEY DEFAULT md5(random()::text||clock_timestamp()::text),
 "orgId" INTEGER NOT NULL REFERENCES "Organization"(id) ON DELETE RESTRICT,
 "invoiceDraftId" TEXT,
 "shippingChargeId" TEXT,
 "ledgerEntryId" TEXT,
 "sourceText" TEXT NOT NULL,
 "sourceHash" TEXT NOT NULL,
 translations JSONB,
 status TEXT NOT NULL DEFAULT 'PENDING' CHECK(status IN ('PENDING','PROCESSING','READY','FAILED')),
 attempts INTEGER NOT NULL DEFAULT 0,
 "leaseToken" TEXT,"leaseUntil" TIMESTAMP(3),"errorCode" TEXT,model TEXT,
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,"completedAt" TIMESTAMP(3),
 CONSTRAINT "LocalAiFinancialRemark_target" CHECK(num_nonnulls("invoiceDraftId","shippingChargeId","ledgerEntryId")=1),
 CONSTRAINT "LocalAiFinancialRemark_source" CHECK(length("sourceText") BETWEEN 1 AND 5000 AND "sourceHash"=md5("sourceText")),
 CONSTRAINT "LocalAiFinancialRemark_draft_scope" FOREIGN KEY("invoiceDraftId","orgId") REFERENCES "InvoiceDraft"(id,"sellerOrgId") ON DELETE CASCADE,
 CONSTRAINT "LocalAiFinancialRemark_charge_scope" FOREIGN KEY("shippingChargeId","orgId") REFERENCES "ShippingChargeDraft"(id,"orgId") ON DELETE CASCADE,
 CONSTRAINT "LocalAiFinancialRemark_entry_scope" FOREIGN KEY("ledgerEntryId","orgId") REFERENCES "BankLedgerEntry"(id,"orgId") ON DELETE RESTRICT,
 UNIQUE("invoiceDraftId","sourceHash"),UNIQUE("shippingChargeId","sourceHash"),UNIQUE("ledgerEntryId","sourceHash")
);
CREATE INDEX IF NOT EXISTS "LocalAiFinancialRemark_queue" ON "LocalAiFinancialRemark"("orgId",status,"createdAt");
CREATE OR REPLACE FUNCTION baro_remark_translations_valid(value JSONB) RETURNS boolean LANGUAGE sql IMMUTABLE AS $$
 SELECT COALESCE(jsonb_typeof(value)='object' AND value ?& ARRAY['ko','en','vi'] AND value-ARRAY['ko','en','vi']='{}'::jsonb
  AND jsonb_typeof(value->'ko')='string' AND length(btrim(value->>'ko')) BETWEEN 1 AND 12000
  AND jsonb_typeof(value->'en')='string' AND length(btrim(value->>'en')) BETWEEN 1 AND 12000
  AND jsonb_typeof(value->'vi')='string' AND length(btrim(value->>'vi')) BETWEEN 1 AND 12000,false);
$$;
DO $$ BEGIN
 IF NOT EXISTS(SELECT 1 FROM pg_constraint WHERE conname='LocalAiFinancialRemark_complete_languages') THEN
  ALTER TABLE "LocalAiFinancialRemark" ADD CONSTRAINT "LocalAiFinancialRemark_complete_languages" CHECK(status<>'READY' OR baro_remark_translations_valid(translations));
 END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_constraint WHERE conname='LocalAiRemark_complete_languages') THEN
  -- Preserve historical rows as-is; enforce complete results on future writes.
  ALTER TABLE "LocalAiRemark" ADD CONSTRAINT "LocalAiRemark_complete_languages" CHECK(status<>'READY' OR baro_remark_translations_valid(translations)) NOT VALID;
 END IF;
END $$;
CREATE OR REPLACE FUNCTION baro_financial_remark_texts(value JSONB) RETURNS SETOF TEXT LANGUAGE sql IMMUTABLE AS $$
 SELECT DISTINCT text FROM (
  SELECT value->>'remark' AS text UNION ALL SELECT value#>>'{fields,notes}'
  UNION ALL SELECT entry->>'remark' FROM jsonb_array_elements(CASE WHEN jsonb_typeof(value->'lines')='array' THEN value->'lines' ELSE '[]'::jsonb END) entry
 ) sources WHERE text IS NOT NULL AND btrim(text)<>'';
$$;
CREATE OR REPLACE FUNCTION baro_financial_remark_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP='DELETE' THEN
  IF (OLD."invoiceDraftId" IS NOT NULL AND EXISTS(SELECT 1 FROM "InvoiceDraft" WHERE id=OLD."invoiceDraftId"))
   OR (OLD."shippingChargeId" IS NOT NULL AND EXISTS(SELECT 1 FROM "ShippingChargeDraft" WHERE id=OLD."shippingChargeId"))
   OR OLD."ledgerEntryId" IS NOT NULL THEN
   RAISE EXCEPTION 'LOCAL_AI_HISTORY_PRESERVED';
  END IF;
  RETURN OLD;
 END IF;
 IF (to_jsonb(NEW)-ARRAY['status','translations','model','errorCode','attempts','leaseToken','leaseUntil','completedAt'])
  IS DISTINCT FROM (to_jsonb(OLD)-ARRAY['status','translations','model','errorCode','attempts','leaseToken','leaseUntil','completedAt']) THEN RAISE EXCEPTION 'LOCAL_AI_SOURCE_IMMUTABLE'; END IF;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS "LocalAiFinancialRemark_history" ON "LocalAiFinancialRemark";
CREATE TRIGGER "LocalAiFinancialRemark_history" BEFORE UPDATE OR DELETE ON "LocalAiFinancialRemark" FOR EACH ROW EXECUTE FUNCTION baro_financial_remark_guard();
-- Translation is owned draft data, not a financial usage receipt. Keep all
-- existing ownership rules, financial references and permanent RecordUsage.
DO $$ BEGIN
 IF to_regprocedure('baro_delete_owned_before_financial_remark(text,text)') IS NULL THEN
  ALTER FUNCTION baro_delete_owned(text,text) RENAME TO baro_delete_owned_before_financial_remark;
 END IF;
END $$;
CREATE OR REPLACE FUNCTION baro_delete_owned(parent text,child text) RETURNS boolean LANGUAGE sql IMMUTABLE AS $$
 SELECT baro_delete_owned_before_financial_remark(parent,child) OR
  (parent IN ('InvoiceDraft','ShippingChargeDraft') AND child='LocalAiFinancialRemark');
$$;
DO $$ BEGIN
 IF to_regprocedure('baro_record_usage_track()') IS NOT NULL THEN
  DROP TRIGGER IF EXISTS "LocalAiFinancialRemark_record_usage_track" ON "LocalAiFinancialRemark";
  CREATE TRIGGER "LocalAiFinancialRemark_record_usage_track" AFTER INSERT OR UPDATE ON "LocalAiFinancialRemark" FOR EACH ROW EXECUTE FUNCTION baro_record_usage_track();
 END IF;
END $$;
CREATE OR REPLACE FUNCTION baro_enqueue_financial_remarks() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE company INTEGER; source TEXT; draft TEXT; charge TEXT; invoice TEXT; expense INTEGER; ledger TEXT; change_id TEXT; document JSONB;
BEGIN
 IF TG_TABLE_NAME='InvoiceDraft' THEN company:=NEW."sellerOrgId";draft:=NEW.id;document:=NEW.content;
 ELSIF TG_TABLE_NAME='Invoice' THEN company:=NEW."sellerOrgId";invoice:=NEW.id;document:=NEW.snapshot;
 ELSIF TG_TABLE_NAME='ExpenseRequest' THEN company:=NEW."orgId";expense:=NEW.id;document:=to_jsonb(NEW);
 ELSIF TG_TABLE_NAME='BankLedgerDocument' THEN company:=NEW."orgId";ledger:=NEW.id;document:=to_jsonb(NEW);
 ELSIF TG_TABLE_NAME='BankLedgerEntry' THEN
  IF NEW."documentId" IS NULL AND btrim(COALESCE(NEW.purpose,''))<>'' THEN
   INSERT INTO "LocalAiFinancialRemark"("orgId","ledgerEntryId","sourceText","sourceHash") VALUES(NEW."orgId",NEW.id,NEW.purpose,md5(NEW.purpose)) ON CONFLICT DO NOTHING;
  END IF;
  RETURN NEW;
 ELSIF TG_TABLE_NAME='ChangeApprovalRequest' THEN
  FOR source IN SELECT * FROM baro_current_approval_texts('CHANGE_APPROVAL',NEW.id,NEW."orgId") LOOP
   INSERT INTO "LocalAiRemark"("orgId","changeRequestId","sourceText","sourceHash") VALUES(NEW."orgId",NEW.id,source,md5(source)) ON CONFLICT DO NOTHING;
  END LOOP;
  RETURN NEW;
 ELSE company:=NEW."orgId";charge:=NEW.id;document:=to_jsonb(NEW); END IF;
 FOR source IN SELECT * FROM baro_financial_remark_texts(document) LOOP
  IF invoice IS NOT NULL OR expense IS NOT NULL OR ledger IS NOT NULL THEN
   INSERT INTO "LocalAiRemark"("orgId","invoiceId","expenseRequestId","ledgerDocumentId","sourceText","sourceHash") VALUES(company,invoice,expense,ledger,source,md5(source)) ON CONFLICT DO NOTHING;
  ELSE
   INSERT INTO "LocalAiFinancialRemark"("orgId","invoiceDraftId","shippingChargeId","sourceText","sourceHash") VALUES(company,draft,charge,source,md5(source)) ON CONFLICT DO NOTHING;
  END IF;
 END LOOP;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS "InvoiceDraft_financial_translations" ON "InvoiceDraft";
CREATE TRIGGER "InvoiceDraft_financial_translations" AFTER INSERT OR UPDATE OF content ON "InvoiceDraft" FOR EACH ROW EXECUTE FUNCTION baro_enqueue_financial_remarks();
DROP TRIGGER IF EXISTS "Invoice_financial_translations" ON "Invoice";
CREATE TRIGGER "Invoice_financial_translations" AFTER INSERT OR UPDATE OF snapshot ON "Invoice" FOR EACH ROW EXECUTE FUNCTION baro_enqueue_financial_remarks();
DROP TRIGGER IF EXISTS "ShippingChargeDraft_financial_translations" ON "ShippingChargeDraft";
CREATE TRIGGER "ShippingChargeDraft_financial_translations" AFTER INSERT OR UPDATE OF remark ON "ShippingChargeDraft" FOR EACH ROW EXECUTE FUNCTION baro_enqueue_financial_remarks();
DROP TRIGGER IF EXISTS "ExpenseRequest_financial_translations" ON "ExpenseRequest";
CREATE TRIGGER "ExpenseRequest_financial_translations" AFTER INSERT OR UPDATE OF remark ON "ExpenseRequest" FOR EACH ROW EXECUTE FUNCTION baro_enqueue_financial_remarks();
DROP TRIGGER IF EXISTS "BankLedgerDocument_financial_translations" ON "BankLedgerDocument";
CREATE TRIGGER "BankLedgerDocument_financial_translations" AFTER INSERT OR UPDATE OF remark ON "BankLedgerDocument" FOR EACH ROW EXECUTE FUNCTION baro_enqueue_financial_remarks();
DROP TRIGGER IF EXISTS "BankLedgerEntry_financial_translations" ON "BankLedgerEntry";
CREATE TRIGGER "BankLedgerEntry_financial_translations" AFTER INSERT OR UPDATE OF purpose ON "BankLedgerEntry" FOR EACH ROW EXECUTE FUNCTION baro_enqueue_financial_remarks();
DROP TRIGGER IF EXISTS "ChangeApprovalRequest_financial_translations" ON "ChangeApprovalRequest";
CREATE TRIGGER "ChangeApprovalRequest_financial_translations" AFTER INSERT OR UPDATE ON "ChangeApprovalRequest" FOR EACH ROW WHEN (NEW.menu IN ('EXPENSE','INVOICE','BANK_LEDGER')) EXECUTE FUNCTION baro_enqueue_financial_remarks();
-- User requested every saved financial remark. Enqueue only current sources;
-- never rewrite originals, issued snapshots or existing translation results.
DO $$ DECLARE source TEXT; row RECORD; BEGIN
 FOR row IN SELECT id,"sellerOrgId" AS company,content FROM "InvoiceDraft" LOOP
  FOR source IN SELECT * FROM baro_financial_remark_texts(row.content) LOOP
   INSERT INTO "LocalAiFinancialRemark"("orgId","invoiceDraftId","sourceText","sourceHash") VALUES(row.company,row.id,source,md5(source)) ON CONFLICT DO NOTHING;
  END LOOP;
 END LOOP;
 FOR row IN SELECT c.id,c."orgId" AS company,CASE WHEN i."chargeId" IS NULL THEN c.remark ELSE COALESCE(i.snapshot->>'remark','') END AS remark FROM "ShippingChargeDraft" c LEFT JOIN "ShippingSettlementIssue" i ON i."chargeId"=c.id AND i."orgId"=c."orgId" LOOP
  IF btrim(COALESCE(row.remark,''))<>'' THEN INSERT INTO "LocalAiFinancialRemark"("orgId","shippingChargeId","sourceText","sourceHash") VALUES(row.company,row.id,row.remark,md5(row.remark)) ON CONFLICT DO NOTHING; END IF;
 END LOOP;
 FOR row IN SELECT id,"sellerOrgId" AS company,snapshot FROM "Invoice" WHERE to_jsonb("Invoice")->>'deletedAt' IS NULL LOOP
  FOR source IN SELECT * FROM baro_financial_remark_texts(row.snapshot) LOOP
   INSERT INTO "LocalAiRemark"("orgId","invoiceId","sourceText","sourceHash") VALUES(row.company,row.id,source,md5(source)) ON CONFLICT DO NOTHING;
  END LOOP;
 END LOOP;
 FOR row IN SELECT id,"orgId" AS company,remark FROM "ExpenseRequest" WHERE to_jsonb("ExpenseRequest")->>'deletedAt' IS NULL LOOP
  IF btrim(COALESCE(row.remark,''))<>'' THEN INSERT INTO "LocalAiRemark"("orgId","expenseRequestId","sourceText","sourceHash") VALUES(row.company,row.id,row.remark,md5(row.remark)) ON CONFLICT DO NOTHING; END IF;
 END LOOP;
 FOR row IN SELECT id,"orgId" AS company,remark FROM "BankLedgerDocument" LOOP
  IF btrim(COALESCE(row.remark,''))<>'' THEN INSERT INTO "LocalAiRemark"("orgId","ledgerDocumentId","sourceText","sourceHash") VALUES(row.company,row.id,row.remark,md5(row.remark)) ON CONFLICT DO NOTHING; END IF;
 END LOOP;
 FOR row IN SELECT id,"orgId" AS company,purpose FROM "BankLedgerEntry" WHERE "documentId" IS NULL LOOP
  IF btrim(COALESCE(row.purpose,''))<>'' THEN INSERT INTO "LocalAiFinancialRemark"("orgId","ledgerEntryId","sourceText","sourceHash") VALUES(row.company,row.id,row.purpose,md5(row.purpose)) ON CONFLICT DO NOTHING; END IF;
 END LOOP;
 FOR row IN SELECT id,"orgId" AS company FROM "ChangeApprovalRequest" WHERE menu IN ('EXPENSE','INVOICE','BANK_LEDGER') LOOP
  FOR source IN SELECT * FROM baro_current_approval_texts('CHANGE_APPROVAL',row.id,row.company) LOOP
   INSERT INTO "LocalAiRemark"("orgId","changeRequestId","sourceText","sourceHash") VALUES(row.company,row.id,source,md5(source)) ON CONFLICT DO NOTHING;
  END LOOP;
 END LOOP;
END $$;
