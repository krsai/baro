-- Additive naming receipts. Existing attachment roots, keys and snapshots stay immutable.
CREATE TABLE IF NOT EXISTS "ExpenseEvidenceName" (
 "attachmentId" TEXT PRIMARY KEY,
 "orgId" INTEGER NOT NULL,
 "actorId" INTEGER NOT NULL,
 "documentKey" TEXT NOT NULL,
 "sourceKind" TEXT NOT NULL DEFAULT '',
 "sourceId" TEXT NOT NULL DEFAULT '',
 "managementNumber" TEXT NOT NULL,
 ordinal INTEGER NOT NULL,
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 CONSTRAINT "ExpenseEvidenceName_attachment_fkey" FOREIGN KEY("attachmentId","orgId") REFERENCES "EvidenceAttachment"(id,"orgId") ON DELETE RESTRICT,
 CONSTRAINT "ExpenseEvidenceName_actor_fkey" FOREIGN KEY("actorId","orgId") REFERENCES "Employee"(id,"orgId") ON DELETE RESTRICT,
 CONSTRAINT "ExpenseEvidenceName_ordinal_key" UNIQUE("orgId","managementNumber",ordinal),
 CONSTRAINT "ExpenseEvidenceName_values_check" CHECK(ordinal>0 AND "documentKey" ~ '^[A-Za-z0-9_-]{8,64}$' AND "managementNumber" ~ '^[A-Za-z0-9][A-Za-z0-9_-]{0,199}$' AND "sourceKind" IN('','request','cost','legacy') AND (("sourceKind"='')=("sourceId"='')))
);
CREATE INDEX IF NOT EXISTS "ExpenseEvidenceName_document_idx" ON "ExpenseEvidenceName"("orgId","documentKey");
DROP TRIGGER IF EXISTS "ExpenseEvidenceName_immutable" ON "ExpenseEvidenceName";
CREATE TRIGGER "ExpenseEvidenceName_immutable" BEFORE UPDATE OR DELETE ON "ExpenseEvidenceName" FOR EACH ROW EXECUTE FUNCTION baro_evidence_link_immutable();
DROP TRIGGER IF EXISTS "ExpenseEvidenceName_record_usage_track" ON "ExpenseEvidenceName";
CREATE TRIGGER "ExpenseEvidenceName_record_usage_track" AFTER INSERT OR UPDATE ON "ExpenseEvidenceName" FOR EACH ROW EXECUTE FUNCTION baro_record_usage_track();
-- Rollback: stop named uploads and retain receipts, reserved numbers and all physical files.
