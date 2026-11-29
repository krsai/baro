-- Additive, opt-in source tracking. No historical document is rewritten.
CREATE TABLE IF NOT EXISTS "EvidenceSource" (
 id TEXT PRIMARY KEY, "orgId" INTEGER NOT NULL, "createdByEmployeeId" INTEGER NOT NULL,
 path TEXT NOT NULL, reference TEXT NOT NULL DEFAULT '', "identityKey" TEXT NOT NULL,
 currency TEXT NOT NULL, total NUMERIC(24,4) NOT NULL, used NUMERIC(24,4) NOT NULL DEFAULT 0,
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 CONSTRAINT "EvidenceSource_scope_key" UNIQUE(id,"orgId"),
 CONSTRAINT "EvidenceSource_identity_key" UNIQUE("orgId","identityKey"),
 CONSTRAINT "EvidenceSource_org_fkey" FOREIGN KEY("orgId") REFERENCES "Organization"(id) ON DELETE RESTRICT,
 CONSTRAINT "EvidenceSource_actor_fkey" FOREIGN KEY("createdByEmployeeId","orgId") REFERENCES "Employee"(id,"orgId") ON DELETE RESTRICT,
 CONSTRAINT "EvidenceSource_values_check" CHECK(currency IN ('KRW','VND','USD') AND total>0 AND used>=0 AND used<=total AND length(path) BETWEEN 1 AND 500)
);
CREATE TABLE IF NOT EXISTS "EvidenceSourceUse" (
 "sourceId" TEXT NOT NULL, "orgId" INTEGER NOT NULL, "requestId" INTEGER NOT NULL, amount NUMERIC(24,4) NOT NULL CHECK(amount>0),
 PRIMARY KEY("sourceId","requestId"),
 CONSTRAINT "EvidenceSourceUse_source_fkey" FOREIGN KEY("sourceId","orgId") REFERENCES "EvidenceSource"(id,"orgId") ON DELETE RESTRICT,
 CONSTRAINT "EvidenceSourceUse_request_fkey" FOREIGN KEY("requestId","orgId") REFERENCES "ExpenseRequest"(id,"orgId") ON DELETE RESTRICT
);
-- Also install constraints when an empty schema was prepared from Prisma first.
DO $$ BEGIN
 IF NOT EXISTS(SELECT 1 FROM pg_constraint WHERE conname='EvidenceSource_org_fkey') THEN ALTER TABLE "EvidenceSource" ADD CONSTRAINT "EvidenceSource_org_fkey" FOREIGN KEY("orgId") REFERENCES "Organization"(id) ON DELETE RESTRICT; END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_constraint WHERE conname='EvidenceSource_actor_fkey') THEN ALTER TABLE "EvidenceSource" ADD CONSTRAINT "EvidenceSource_actor_fkey" FOREIGN KEY("createdByEmployeeId","orgId") REFERENCES "Employee"(id,"orgId") ON DELETE RESTRICT; END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_constraint WHERE conname='EvidenceSource_values_check') THEN ALTER TABLE "EvidenceSource" ADD CONSTRAINT "EvidenceSource_values_check" CHECK(currency IN ('KRW','VND','USD') AND total>0 AND used>=0 AND used<=total AND length(path) BETWEEN 1 AND 500); END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_constraint WHERE conname='EvidenceSourceUse_source_fkey') THEN ALTER TABLE "EvidenceSourceUse" ADD CONSTRAINT "EvidenceSourceUse_source_fkey" FOREIGN KEY("sourceId","orgId") REFERENCES "EvidenceSource"(id,"orgId") ON DELETE RESTRICT; END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_constraint WHERE conname='EvidenceSourceUse_request_fkey') THEN ALTER TABLE "EvidenceSourceUse" ADD CONSTRAINT "EvidenceSourceUse_request_fkey" FOREIGN KEY("requestId","orgId") REFERENCES "ExpenseRequest"(id,"orgId") ON DELETE RESTRICT; END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_constraint WHERE conname='EvidenceSourceUse_amount_check') THEN ALTER TABLE "EvidenceSourceUse" ADD CONSTRAINT "EvidenceSourceUse_amount_check" CHECK(amount>0); END IF;
END $$;
CREATE OR REPLACE FUNCTION baro_evidence_source_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'EVIDENCE_SOURCE_IMMUTABLE'; END IF;
 IF TG_OP='UPDATE' AND (pg_trigger_depth()<2 OR (to_jsonb(NEW)-'used') IS DISTINCT FROM (to_jsonb(OLD)-'used')) THEN RAISE EXCEPTION 'EVIDENCE_SOURCE_IMMUTABLE'; END IF;
 IF TG_OP='INSERT' AND (NEW.used<>0 OR NOT EXISTS(SELECT 1 FROM "Employee" WHERE id=NEW."createdByEmployeeId" AND "orgId"=NEW."orgId" AND status='ACTIVE')) THEN RAISE EXCEPTION 'EVIDENCE_SOURCE_SCOPE'; END IF;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS "EvidenceSource_guard" ON "EvidenceSource";
CREATE TRIGGER "EvidenceSource_guard" BEFORE INSERT OR UPDATE OR DELETE ON "EvidenceSource" FOR EACH ROW EXECUTE FUNCTION baro_evidence_source_guard();
CREATE OR REPLACE FUNCTION baro_evidence_use_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE sid TEXT; oid INTEGER; delta NUMERIC;
BEGIN
 IF pg_trigger_depth()<2 THEN RAISE EXCEPTION 'EVIDENCE_SOURCE_IMMUTABLE'; END IF;
 IF TG_OP='INSERT' THEN sid=NEW."sourceId";oid=NEW."orgId";delta=NEW.amount;
 ELSIF TG_OP='DELETE' THEN sid=OLD."sourceId";oid=OLD."orgId";delta=-OLD.amount;
 ELSE RAISE EXCEPTION 'EVIDENCE_SOURCE_IMMUTABLE'; END IF;
 UPDATE "EvidenceSource" SET used=used+delta WHERE id=sid AND "orgId"=oid AND used+delta BETWEEN 0 AND total;
 IF NOT FOUND THEN RAISE EXCEPTION 'EVIDENCE_SOURCE_EXCEEDED'; END IF;
 IF TG_OP='DELETE' THEN RETURN OLD; END IF; RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS "EvidenceSourceUse_guard" ON "EvidenceSourceUse";
CREATE TRIGGER "EvidenceSourceUse_guard" BEFORE INSERT OR UPDATE OR DELETE ON "EvidenceSourceUse" FOR EACH ROW EXECUTE FUNCTION baro_evidence_use_guard();
CREATE OR REPLACE FUNCTION baro_expense_evidence_uses() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE item JSONB; source "EvidenceSource";
BEGIN
 -- Stable lock ordering, including removed sources, protects concurrent split registrations.
 PERFORM 1 FROM "EvidenceSource" s WHERE s."orgId"=NEW."orgId" AND
 (s.id IN (SELECT "sourceId" FROM "EvidenceSourceUse" WHERE "requestId"=NEW.id AND "orgId"=NEW."orgId") OR
 s.id IN (SELECT value->>'sourceId' FROM jsonb_array_elements(COALESCE(NEW."evidenceFiles",'[]'::jsonb)))) ORDER BY s.id FOR UPDATE;
 DELETE FROM "EvidenceSourceUse" WHERE "requestId"=NEW.id AND "orgId"=NEW."orgId";
 IF NEW."deletedAt" IS NOT NULL THEN RETURN NEW; END IF;
 IF EXISTS(SELECT 1 FROM jsonb_array_elements(COALESCE(NEW."evidenceFiles",'[]'::jsonb)) f JOIN "EvidenceSource" s ON s."orgId"=NEW."orgId" AND s."createdAt"<=NEW."createdAt" AND
 (s.path=f->>'path' OR EXISTS(SELECT 1 FROM "EvidenceAttachment" a JOIN "EvidenceAttachment" b ON b.sha256=a.sha256 AND b."orgId"=a."orgId" WHERE a."orgId"=NEW."orgId" AND a.id=split_part(s.path,'/',3) AND b.id=split_part(f->>'path','/',3)))
 WHERE f->>'sourceId' IS DISTINCT FROM s.id) THEN RAISE EXCEPTION 'EVIDENCE_SOURCE_SCOPE'; END IF;
 FOR item IN SELECT value FROM jsonb_array_elements(COALESCE(NEW."evidenceFiles",'[]'::jsonb)) WHERE value ? 'sourceId' ORDER BY value->>'sourceId' LOOP
  SELECT * INTO source FROM "EvidenceSource" WHERE id=item->>'sourceId' AND "orgId"=NEW."orgId";
  IF NOT FOUND OR source.path IS DISTINCT FROM item->>'path' OR COALESCE(item->>'allocationAmount','') !~ '^[0-9]{1,20}(\.[0-9]{1,4})?$' OR (item->>'allocationAmount')::numeric<=0 THEN RAISE EXCEPTION 'EVIDENCE_SOURCE_SCOPE'; END IF;
  INSERT INTO "EvidenceSourceUse"("sourceId","orgId","requestId",amount) VALUES(source.id,NEW."orgId",NEW.id,(item->>'allocationAmount')::numeric);
 END LOOP;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS "ExpenseRequest_evidence_uses" ON "ExpenseRequest";
CREATE TRIGGER "ExpenseRequest_evidence_uses" AFTER INSERT OR UPDATE OF "evidenceFiles","deletedAt" ON "ExpenseRequest" FOR EACH ROW EXECUTE FUNCTION baro_expense_evidence_uses();
CREATE OR REPLACE FUNCTION baro_evidence_use_totals() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE rid INTEGER; oid INTEGER; requests INTEGER[];
BEGIN
 IF TG_TABLE_NAME='ExpenseRequest' THEN requests=ARRAY[NEW.id];oid=NEW."orgId";
 ELSIF TG_OP='DELETE' THEN requests=ARRAY[OLD."expenseRequestId"];oid=OLD."orgId";
 ELSIF TG_OP='UPDATE' THEN requests=ARRAY[OLD."expenseRequestId",NEW."expenseRequestId"];oid=NEW."orgId";
 ELSE requests=ARRAY[NEW."expenseRequestId"];oid=NEW."orgId"; END IF;
 FOREACH rid IN ARRAY requests LOOP
 IF rid IS NULL OR NOT EXISTS(SELECT 1 FROM "EvidenceSourceUse" WHERE "requestId"=rid AND "orgId"=oid) THEN CONTINUE; END IF;
 IF EXISTS(
  SELECT 1 FROM
  (SELECT s.currency,sum(u.amount) amount FROM "EvidenceSourceUse" u JOIN "EvidenceSource" s ON s.id=u."sourceId" AND s."orgId"=u."orgId" WHERE u."requestId"=rid AND u."orgId"=oid GROUP BY s.currency) a
  FULL JOIN (SELECT currency,sum(amount) amount FROM "PartnerTransactionCost" WHERE "expenseRequestId"=rid AND "orgId"=oid GROUP BY currency) b USING(currency)
  WHERE a.amount IS DISTINCT FROM b.amount
 ) THEN RAISE EXCEPTION 'EVIDENCE_SOURCE_TOTAL_MISMATCH'; END IF;
 END LOOP;
 RETURN NULL;
END $$;
DROP TRIGGER IF EXISTS "ExpenseRequest_evidence_totals" ON "ExpenseRequest";
CREATE CONSTRAINT TRIGGER "ExpenseRequest_evidence_totals" AFTER INSERT OR UPDATE ON "ExpenseRequest" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION baro_evidence_use_totals();
DROP TRIGGER IF EXISTS "Cost_evidence_totals" ON "PartnerTransactionCost";
CREATE CONSTRAINT TRIGGER "Cost_evidence_totals" AFTER INSERT OR UPDATE OR DELETE ON "PartnerTransactionCost" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION baro_evidence_use_totals();
-- Rollback: stop split writes, retain registry, uses, document JSON and audit snapshots.
