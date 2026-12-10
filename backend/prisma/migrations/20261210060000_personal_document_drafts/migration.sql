CREATE TABLE "PersonalDocumentDraft" (
 id TEXT PRIMARY KEY, "orgId" INTEGER NOT NULL REFERENCES "Organization"(id),
 "employeeId" INTEGER NOT NULL REFERENCES "Employee"(id),
 kind TEXT NOT NULL CHECK (kind IN ('EXPENSE','BANK_LEDGER','GENERAL_INVOICE','ORDER_INVOICE')),
 scope TEXT NOT NULL, content JSONB NOT NULL, revision INTEGER NOT NULL DEFAULT 1,
 "mutationId" TEXT NOT NULL, "deletedAt" TIMESTAMP(3),
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 CONSTRAINT "PersonalDocumentDraft_employee_scope" FOREIGN KEY ("employeeId","orgId") REFERENCES "Employee"(id,"orgId")
);
CREATE INDEX "PersonalDocumentDraft_owner" ON "PersonalDocumentDraft" ("orgId","employeeId",kind,scope,"updatedAt");
CREATE TRIGGER "PersonalDocumentDraft_record_usage_track" AFTER INSERT OR UPDATE ON "PersonalDocumentDraft"
 FOR EACH ROW EXECUTE FUNCTION baro_record_usage_track();
