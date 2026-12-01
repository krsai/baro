-- One SYSTEM-managed NAS connector; document translations remain tenant scoped.
CREATE TABLE IF NOT EXISTS "SystemLocalAiConnection" (
 id INTEGER PRIMARY KEY CHECK (id=1),
 "tokenHash" TEXT NOT NULL UNIQUE,
 enabled BOOLEAN NOT NULL DEFAULT true,
 "lastSeenAt" TIMESTAMP(3),
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
ALTER TABLE "LocalAiRemark" DROP CONSTRAINT IF EXISTS "LocalAiRemark_orgId_fkey";
ALTER TABLE "LocalAiRemark" ALTER COLUMN "orgId" DROP NOT NULL;
ALTER TABLE "LocalAiRemark" ADD COLUMN IF NOT EXISTS "changeRequestId" TEXT;
DO $$ BEGIN
 IF NOT EXISTS(SELECT 1 FROM pg_constraint WHERE conname='LocalAiRemark_company_fkey') THEN
  ALTER TABLE "LocalAiRemark" ADD CONSTRAINT "LocalAiRemark_company_fkey" FOREIGN KEY("orgId") REFERENCES "Organization"(id) ON DELETE RESTRICT;
  ALTER TABLE "LocalAiRemark" ADD CONSTRAINT "LocalAiRemark_change_scope_fkey" FOREIGN KEY("changeRequestId","orgId") REFERENCES "ChangeApprovalRequest"(id,"orgId") ON DELETE RESTRICT;
  ALTER TABLE "LocalAiRemark" ADD CONSTRAINT "LocalAiRemark_company_required" CHECK("orgId" IS NOT NULL OR "testKey" IS NOT NULL);
 END IF;
END $$;
ALTER TABLE "LocalAiRemark" DROP CONSTRAINT IF EXISTS "LocalAiRemark_target_check";
ALTER TABLE "LocalAiRemark" ADD CONSTRAINT "LocalAiRemark_target_check" CHECK(num_nonnulls("expenseRequestId","invoiceId","ledgerDocumentId","changeRequestId","testKey")=1);
CREATE UNIQUE INDEX IF NOT EXISTS "LocalAiRemark_change_source_key" ON "LocalAiRemark"("changeRequestId","sourceHash");
CREATE OR REPLACE FUNCTION baro_enqueue_remark_translation() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE company INTEGER; source TEXT; expense INTEGER; invoice TEXT; ledger TEXT; change_id TEXT;
BEGIN
 IF TG_TABLE_NAME='Invoice' THEN
  company:=NEW."sellerOrgId"; source:=NEW.snapshot #>> '{fields,notes}'; invoice:=NEW.id;
 ELSIF TG_TABLE_NAME='ExpenseRequest' THEN
  company:=NEW."orgId"; source:=NEW.remark; expense:=NEW.id;
 ELSIF TG_TABLE_NAME='ChangeApprovalRequest' THEN
  company:=NEW."orgId"; source:=NEW.reason; change_id:=NEW.id;
 ELSE
  company:=NEW."orgId"; source:=NEW.remark; ledger:=NEW.id;
 END IF;
 IF source IS NULL OR btrim(source)='' THEN RETURN NEW; END IF;
 IF EXISTS(SELECT 1 FROM "SystemLocalAiConnection" WHERE id=1 AND enabled) THEN
  INSERT INTO "LocalAiRemark"("orgId","sourceText","sourceHash","expenseRequestId","invoiceId","ledgerDocumentId","changeRequestId")
  VALUES(company,source,md5(source),expense,invoice,ledger,change_id) ON CONFLICT DO NOTHING;
 END IF;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS "ChangeApprovalRequest_translation_queue" ON "ChangeApprovalRequest";
CREATE TRIGGER "ChangeApprovalRequest_translation_queue" AFTER INSERT OR UPDATE OF reason ON "ChangeApprovalRequest" FOR EACH ROW EXECUTE FUNCTION baro_enqueue_remark_translation();
