-- SQL-managed quotation originals. No historical business records are rewritten.
CREATE TABLE IF NOT EXISTS "FreightQuotation" (
 id TEXT PRIMARY KEY,
 "orgId" INTEGER NOT NULL REFERENCES "Organization"(id) ON DELETE RESTRICT,
 version INTEGER NOT NULL DEFAULT 1,
 status TEXT NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT','CONFIRMED','LINKED','CANCELLED')),
 title TEXT NOT NULL,
 data JSONB NOT NULL,
 snapshot JSONB,
 "jobId" TEXT,
 "createdByEmployeeId" INTEGER NOT NULL,
 "updatedByEmployeeId" INTEGER NOT NULL,
 "lastKey" TEXT NOT NULL,
 "lastHash" TEXT NOT NULL,
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 UNIQUE(id,"orgId"),
 CONSTRAINT "FreightQuotation_actor_scope_fkey" FOREIGN KEY ("createdByEmployeeId","orgId") REFERENCES "Employee"(id,"orgId") ON DELETE RESTRICT,
 CONSTRAINT "FreightQuotation_editor_scope_fkey" FOREIGN KEY ("updatedByEmployeeId","orgId") REFERENCES "Employee"(id,"orgId") ON DELETE RESTRICT,
 CONSTRAINT "FreightQuotation_job_scope_fkey" FOREIGN KEY ("jobId","orgId") REFERENCES "FreightJob"(id,"orgId") ON DELETE RESTRICT,
 CHECK ((status='DRAFT' AND snapshot IS NULL) OR (status<>'DRAFT' AND snapshot IS NOT NULL))
);
CREATE TABLE IF NOT EXISTS "FreightQuotationParty" (
 "quotationId" TEXT NOT NULL,
 "orgId" INTEGER NOT NULL,
 "partyId" INTEGER NOT NULL REFERENCES "Organization"(id) ON DELETE RESTRICT,
 PRIMARY KEY("quotationId","partyId"),
 FOREIGN KEY ("quotationId","orgId") REFERENCES "FreightQuotation"(id,"orgId") ON DELETE RESTRICT
);
CREATE TABLE IF NOT EXISTS "FreightQuotationEvent" (
 id TEXT PRIMARY KEY,
 "quotationId" TEXT NOT NULL,
 "orgId" INTEGER NOT NULL,
 version INTEGER NOT NULL,
 "actorId" INTEGER NOT NULL,
 "before" JSONB,
 "after" JSONB NOT NULL,
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 UNIQUE("quotationId",version),
 FOREIGN KEY ("quotationId","orgId") REFERENCES "FreightQuotation"(id,"orgId") ON DELETE RESTRICT,
 FOREIGN KEY ("actorId","orgId") REFERENCES "Employee"(id,"orgId") ON DELETE RESTRICT
);
CREATE INDEX IF NOT EXISTS "FreightQuotation_company_idx" ON "FreightQuotation"("orgId","updatedAt");
CREATE OR REPLACE FUNCTION baro_quotation_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'QUOTATION_ORIGINAL_RETAINED'; END IF;
 IF TG_TABLE_NAME<>'FreightQuotation' THEN RAISE EXCEPTION 'QUOTATION_HISTORY_IMMUTABLE'; END IF;
 IF NEW.id<>OLD.id OR NEW."orgId"<>OLD."orgId" OR NEW."createdByEmployeeId"<>OLD."createdByEmployeeId" OR NEW."createdAt"<>OLD."createdAt" OR NEW.version<>OLD.version+1 THEN RAISE EXCEPTION 'QUOTATION_IDENTITY_IMMUTABLE'; END IF;
 IF OLD.status<>'DRAFT' AND (NEW.data IS DISTINCT FROM OLD.data OR NEW.title<>OLD.title OR NEW.snapshot IS DISTINCT FROM OLD.snapshot OR OLD.status IN ('LINKED','CANCELLED') OR NEW.status NOT IN ('LINKED','CANCELLED')) THEN RAISE EXCEPTION 'QUOTATION_CONFIRMED_IMMUTABLE'; END IF;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS "FreightQuotation_preserve" ON "FreightQuotation";
CREATE TRIGGER "FreightQuotation_preserve" BEFORE UPDATE OR DELETE ON "FreightQuotation" FOR EACH ROW EXECUTE FUNCTION baro_quotation_guard();
DROP TRIGGER IF EXISTS "FreightQuotationParty_preserve" ON "FreightQuotationParty";
CREATE TRIGGER "FreightQuotationParty_preserve" BEFORE UPDATE OR DELETE ON "FreightQuotationParty" FOR EACH ROW EXECUTE FUNCTION baro_quotation_guard();
DROP TRIGGER IF EXISTS "FreightQuotationEvent_preserve" ON "FreightQuotationEvent";
CREATE TRIGGER "FreightQuotationEvent_preserve" BEFORE UPDATE OR DELETE ON "FreightQuotationEvent" FOR EACH ROW EXECUTE FUNCTION baro_quotation_guard();
-- New business FKs participate in the common immutable use ledger.
DROP TRIGGER IF EXISTS "FreightQuotation_record_usage_track" ON "FreightQuotation";
CREATE TRIGGER "FreightQuotation_record_usage_track" AFTER INSERT OR UPDATE ON "FreightQuotation" FOR EACH ROW EXECUTE FUNCTION baro_record_usage_track();
DROP TRIGGER IF EXISTS "FreightQuotationParty_record_usage_track" ON "FreightQuotationParty";
CREATE TRIGGER "FreightQuotationParty_record_usage_track" AFTER INSERT OR UPDATE ON "FreightQuotationParty" FOR EACH ROW EXECUTE FUNCTION baro_record_usage_track();
DROP TRIGGER IF EXISTS "FreightQuotationEvent_record_usage_track" ON "FreightQuotationEvent";
CREATE TRIGGER "FreightQuotationEvent_record_usage_track" AFTER INSERT OR UPDATE ON "FreightQuotationEvent" FOR EACH ROW EXECUTE FUNCTION baro_record_usage_track();
