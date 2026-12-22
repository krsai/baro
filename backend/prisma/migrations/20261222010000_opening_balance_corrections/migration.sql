-- Corrections reduce an opening balance without rewriting its original or cash receipts.
CREATE TABLE "AccountingOpeningCorrection" (
 id TEXT PRIMARY KEY,"orgId" INTEGER NOT NULL,"openingItemId" TEXT NOT NULL,
 revision INTEGER NOT NULL,"clientKey" TEXT NOT NULL,amount DECIMAL(24,4) NOT NULL,
 reason TEXT NOT NULL,"effectiveDate" TEXT NOT NULL,"actorId" INTEGER NOT NULL,
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 CONSTRAINT "AccountingOpeningCorrection_item_fkey" FOREIGN KEY("openingItemId","orgId") REFERENCES "AccountingOpeningItem"(id,"orgId") ON DELETE RESTRICT,
 CONSTRAINT "AccountingOpeningCorrection_actor_fkey" FOREIGN KEY("actorId","orgId") REFERENCES "Employee"(id,"orgId") ON DELETE RESTRICT,
 CONSTRAINT "AccountingOpeningCorrection_request_key" UNIQUE("orgId","clientKey"),
 CONSTRAINT "AccountingOpeningCorrection_revision_key" UNIQUE("openingItemId","orgId",revision),
 CONSTRAINT "AccountingOpeningCorrection_values_check" CHECK(amount>0 AND revision>0 AND length(trim(reason)) BETWEEN 1 AND 1000 AND length("clientKey") BETWEEN 1 AND 100)
);
CREATE FUNCTION baro_opening_correction_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE item "AccountingOpeningItem"; used DECIMAL(24,4); reduced DECIMAL(24,4); latest INTEGER;
BEGIN
 IF TG_OP<>'INSERT' THEN RAISE EXCEPTION 'OPENING_CORRECTION_IMMUTABLE'; END IF;
 SELECT * INTO item FROM "AccountingOpeningItem" WHERE id=NEW."openingItemId" AND "orgId"=NEW."orgId" FOR UPDATE;
 IF item.id IS NULL OR item.kind<>'OPENING' OR item."voidedAt" IS NOT NULL OR item."replacesItemId" IS NOT NULL
  OR item."invoiceId" IS NOT NULL OR item."expenseItemId" IS NOT NULL OR item."payrollItemId" IS NOT NULL
  OR EXISTS(SELECT 1 FROM "AccountingOpeningItem" WHERE "replacesItemId"=item.id) THEN RAISE EXCEPTION 'OPENING_SOURCE_CHANGED'; END IF;
 IF NOT EXISTS(SELECT 1 FROM "Employee" WHERE id=NEW."actorId" AND "orgId"=NEW."orgId" AND status='ACTIVE' AND "orgRole"='ADMIN') THEN RAISE EXCEPTION 'LEDGER_ADJUSTMENT_ADMIN_REQUIRED'; END IF;
 IF NEW.amount<>round(NEW.amount,CASE WHEN item."currencyCode"='USD' THEN 2 ELSE 0 END) THEN RAISE EXCEPTION 'OPENING_INVALID_INPUT'; END IF;
 IF NEW."effectiveDate" !~ '^\d{4}-\d{2}-\d{2}$' OR to_char(NEW."effectiveDate"::date,'YYYY-MM-DD')<>NEW."effectiveDate"
  OR NEW."effectiveDate"<item."balanceDate" OR NEW."effectiveDate">to_char(now() AT TIME ZONE 'Asia/Ho_Chi_Minh','YYYY-MM-DD') THEN RAISE EXCEPTION 'OPENING_INVALID_INPUT'; END IF;
 SELECT coalesce(sum(amount),0),coalesce(max(revision),0) INTO reduced,latest FROM "AccountingOpeningCorrection" WHERE "openingItemId"=item.id AND "orgId"=item."orgId";
 IF NEW.revision<>latest+1 THEN RAISE EXCEPTION 'OPENING_SOURCE_CHANGED'; END IF;
 SELECT coalesce(sum(a.amount),0) INTO used FROM "AccountingOpeningAllocation" a JOIN "BankLedgerEntry" e ON e.id=a."entryId" AND e."orgId"=a."orgId" WHERE a."openingItemId"=item.id AND a."orgId"=item."orgId" AND e."voidedAt" IS NULL;
 IF NEW.amount+reduced+used>item.amount THEN RAISE EXCEPTION 'OPENING_CORRECTION_EXCEEDS_REMAINING'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER "AccountingOpeningCorrection_guard" BEFORE INSERT OR UPDATE OR DELETE ON "AccountingOpeningCorrection" FOR EACH ROW EXECUTE FUNCTION baro_opening_correction_guard();
CREATE TRIGGER "AccountingOpeningCorrection_record_usage_track" AFTER INSERT OR UPDATE ON "AccountingOpeningCorrection" FOR EACH ROW EXECUTE FUNCTION baro_record_usage_track();

-- Preserve the original allocation guard and additionally enforce corrected principal.
CREATE FUNCTION baro_opening_corrected_allocation_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE principal DECIMAL(24,4); used DECIMAL(24,4); reduced DECIMAL(24,4);
BEGIN
 SELECT amount INTO principal FROM "AccountingOpeningItem" WHERE id=NEW."openingItemId" AND "orgId"=NEW."orgId" FOR UPDATE;
 SELECT coalesce(sum(amount),0) INTO reduced FROM "AccountingOpeningCorrection" WHERE "openingItemId"=NEW."openingItemId" AND "orgId"=NEW."orgId";
 SELECT coalesce(sum(a.amount),0) INTO used FROM "AccountingOpeningAllocation" a JOIN "BankLedgerEntry" e ON e.id=a."entryId" AND e."orgId"=a."orgId" WHERE a."openingItemId"=NEW."openingItemId" AND a."orgId"=NEW."orgId" AND e."voidedAt" IS NULL;
 IF used+NEW.amount>principal-reduced THEN RAISE EXCEPTION 'LEDGER_EXCEEDS_DOCUMENT'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER "AccountingOpeningCorrection_allocation_guard" BEFORE INSERT ON "AccountingOpeningAllocation" FOR EACH ROW EXECUTE FUNCTION baro_opening_corrected_allocation_guard();
