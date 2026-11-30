-- SQL-managed queue: translation never mutates a business document or an issued snapshot.
CREATE TABLE IF NOT EXISTS "LocalAiConnection" (
 "orgId" INTEGER PRIMARY KEY REFERENCES "Organization"(id) ON DELETE RESTRICT,
 "actorId" INTEGER NOT NULL,
 "tokenHash" TEXT NOT NULL UNIQUE,
 enabled BOOLEAN NOT NULL DEFAULT true,
 "lastSeenAt" TIMESTAMP(3),
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 CONSTRAINT "LocalAiConnection_actor_scope_fkey" FOREIGN KEY ("actorId","orgId") REFERENCES "Employee"(id,"orgId") ON DELETE RESTRICT
);
CREATE TABLE IF NOT EXISTS "LocalAiRemark" (
 id TEXT PRIMARY KEY DEFAULT md5(random()::text || clock_timestamp()::text),
 "orgId" INTEGER NOT NULL REFERENCES "LocalAiConnection"("orgId") ON DELETE RESTRICT,
 "expenseRequestId" INTEGER,
 "invoiceId" TEXT,
 "ledgerDocumentId" TEXT,
 "testKey" TEXT UNIQUE,
 "sourceText" TEXT NOT NULL,
 "sourceHash" TEXT NOT NULL,
 translations JSONB,
 status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','PROCESSING','READY','FAILED')),
 attempts INTEGER NOT NULL DEFAULT 0,
 "leaseToken" TEXT,
 "leaseUntil" TIMESTAMP(3),
 "errorCode" TEXT,
 model TEXT,
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 "completedAt" TIMESTAMP(3),
 CONSTRAINT "LocalAiRemark_target_check" CHECK (num_nonnulls("expenseRequestId","invoiceId","ledgerDocumentId","testKey")=1),
 CONSTRAINT "LocalAiRemark_source_check" CHECK (length("sourceText") BETWEEN 1 AND 5000 AND "sourceHash"=md5("sourceText")),
 CONSTRAINT "LocalAiRemark_expense_scope_fkey" FOREIGN KEY ("expenseRequestId","orgId") REFERENCES "ExpenseRequest"(id,"orgId") ON DELETE RESTRICT,
 CONSTRAINT "LocalAiRemark_invoice_scope_fkey" FOREIGN KEY ("invoiceId","orgId") REFERENCES "Invoice"(id,"sellerOrgId") ON DELETE RESTRICT,
 CONSTRAINT "LocalAiRemark_ledger_scope_fkey" FOREIGN KEY ("ledgerDocumentId","orgId") REFERENCES "BankLedgerDocument"(id,"orgId") ON DELETE RESTRICT,
 UNIQUE ("expenseRequestId","sourceHash"), UNIQUE ("invoiceId","sourceHash"), UNIQUE ("ledgerDocumentId","sourceHash")
);
CREATE INDEX IF NOT EXISTS "LocalAiRemark_queue_idx" ON "LocalAiRemark"("orgId",status,"createdAt");
CREATE OR REPLACE FUNCTION baro_enqueue_remark_translation() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE company INTEGER; source TEXT; expense INTEGER; invoice TEXT; ledger TEXT;
BEGIN
 IF TG_TABLE_NAME='Invoice' THEN
  company:=NEW."sellerOrgId"; source:=NEW.snapshot #>> '{fields,notes}'; invoice:=NEW.id;
 ELSIF TG_TABLE_NAME='ExpenseRequest' THEN
  company:=NEW."orgId"; source:=NEW.remark; expense:=NEW.id;
 ELSE
  company:=NEW."orgId"; source:=NEW.remark; ledger:=NEW.id;
 END IF;
 IF source IS NULL OR btrim(source)='' THEN RETURN NEW; END IF;
 IF EXISTS(SELECT 1 FROM "LocalAiConnection" c JOIN "Employee" e ON e.id=c."actorId" AND e."orgId"=c."orgId" WHERE c."orgId"=company AND c.enabled AND e.status='ACTIVE' AND e."orgRole"='ADMIN') THEN
  INSERT INTO "LocalAiRemark"("orgId","sourceText","sourceHash","expenseRequestId","invoiceId","ledgerDocumentId")
  VALUES(company,source,md5(source),expense,invoice,ledger) ON CONFLICT DO NOTHING;
 END IF;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS "ExpenseRequest_translation_queue" ON "ExpenseRequest";
CREATE TRIGGER "ExpenseRequest_translation_queue" AFTER INSERT OR UPDATE OF remark ON "ExpenseRequest" FOR EACH ROW EXECUTE FUNCTION baro_enqueue_remark_translation();
DROP TRIGGER IF EXISTS "Invoice_translation_queue" ON "Invoice";
CREATE TRIGGER "Invoice_translation_queue" AFTER INSERT OR UPDATE OF snapshot ON "Invoice" FOR EACH ROW EXECUTE FUNCTION baro_enqueue_remark_translation();
DROP TRIGGER IF EXISTS "LedgerDocument_translation_queue" ON "BankLedgerDocument";
CREATE TRIGGER "LedgerDocument_translation_queue" AFTER INSERT OR UPDATE OF remark ON "BankLedgerDocument" FOR EACH ROW EXECUTE FUNCTION baro_enqueue_remark_translation();
