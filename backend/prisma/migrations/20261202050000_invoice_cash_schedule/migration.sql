CREATE TABLE IF NOT EXISTS "InvoiceCashScheduleEvent" (
 id TEXT PRIMARY KEY,"orgId" INTEGER NOT NULL,"invoiceId" TEXT,"sourceId" TEXT NOT NULL,
 revision INTEGER NOT NULL,"scheduledDate" TEXT NOT NULL,"actorId" INTEGER,origin TEXT NOT NULL,
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 CONSTRAINT "InvoiceCashScheduleEvent_invoice_fkey" FOREIGN KEY("invoiceId","orgId") REFERENCES "Invoice"(id,"sellerOrgId") ON DELETE RESTRICT,
 CONSTRAINT "InvoiceCashScheduleEvent_actor_fkey" FOREIGN KEY("actorId","orgId") REFERENCES "Employee"(id,"orgId") ON DELETE RESTRICT,
 CONSTRAINT "InvoiceCashScheduleEvent_values_check" CHECK(revision>0 AND origin IN ('BACKFILL','EDIT') AND (origin='BACKFILL' OR "actorId" IS NOT NULL) AND "scheduledDate" ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' AND "scheduledDate">='0001-01-01' AND to_char(to_date("scheduledDate",'YYYY-MM-DD'),'YYYY-MM-DD')="scheduledDate")
);
CREATE UNIQUE INDEX IF NOT EXISTS "InvoiceCashScheduleEvent_sourceId_revision_key" ON "InvoiceCashScheduleEvent"("sourceId",revision);
CREATE INDEX IF NOT EXISTS "InvoiceCashScheduleEvent_invoiceId_orgId_idx" ON "InvoiceCashScheduleEvent"("invoiceId","orgId");
-- Explicitly authorized for every company and both invoice types. Do not rewrite issued snapshots.
DO $$ BEGIN IF to_regprocedure('baro_invoice_cash_schedule_guard()') IS NULL THEN
INSERT INTO "InvoiceCashScheduleEvent"(id,"orgId","invoiceId","sourceId",revision,"scheduledDate",origin)
 SELECT 'invoice-schedule-backfill:'||i.id,i."sellerOrgId",i.id,i.id,1,'2026-12-15','BACKFILL'
 FROM "Invoice" i WHERE i.status='ISSUED'
 AND NOT EXISTS(SELECT 1 FROM "InvoiceCashScheduleEvent" e WHERE e."sourceId"=i.id)
 AND EXISTS(SELECT 1 FROM jsonb_array_elements(CASE WHEN i."currencyCode"='MIX' THEN i.snapshot->'currencyTotals' ELSE jsonb_build_array(jsonb_build_object('currencyCode',i."currencyCode")) END) c
 WHERE coalesce(baro_invoice_currency_amount(i.id,c->>'currencyCode'),0)
 -CASE WHEN i."currencyCode"='MIX' THEN 0 ELSE coalesce((SELECT sum(cr.amount) FROM "InvoiceCredit" cr WHERE cr."invoiceId"=i.id AND cr."voidedAt" IS NULL),0) END
 -coalesce((SELECT sum(a.amount) FROM "BankLedgerEvidenceAllocation" a JOIN "BankLedgerEntry" e ON e.id=a."entryId" AND e."orgId"=a."orgId" JOIN "BankLedgerAccount" b ON b.id=e."accountId" AND b."orgId"=e."orgId" JOIN "Invoice" f ON f.id=a."invoiceId" AND f."sellerOrgId"=a."orgId" WHERE f."sellerOrgId"=i."sellerOrgId" AND coalesce(f."rootInvoiceId",f.id)=coalesce(i."rootInvoiceId",i.id) AND e."voidedAt" IS NULL AND b."currencyCode"=c->>'currencyCode'),0)
 -coalesce((SELECT sum(a.amount) FROM "AccountingOpeningItem" a JOIN "Invoice" f ON f.id=a."invoiceId" AND f."sellerOrgId"=a."orgId" WHERE f."sellerOrgId"=i."sellerOrgId" AND coalesce(f."rootInvoiceId",f.id)=coalesce(i."rootInvoiceId",i.id) AND a."voidedAt" IS NULL AND a."currencyCode"=c->>'currencyCode'),0)>0);
END IF; END $$;
CREATE OR REPLACE FUNCTION baro_invoice_cash_schedule_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE bill "Invoice"; actor INTEGER; prior INTEGER;
BEGIN
 IF TG_OP='UPDATE' AND OLD."invoiceId" IS NOT NULL AND NEW."invoiceId" IS NULL AND (to_jsonb(NEW)-'invoiceId')=(to_jsonb(OLD)-'invoiceId') AND baro_invoice_delete_authorized(OLD."invoiceId",OLD."orgId") THEN RETURN NEW;END IF;
 IF TG_OP<>'INSERT' THEN RAISE EXCEPTION 'INVOICE_SCHEDULE_IMMUTABLE';END IF;
 SELECT * INTO bill FROM "Invoice" WHERE id=NEW."invoiceId" AND "sellerOrgId"=NEW."orgId" FOR UPDATE;
 IF NOT FOUND OR NEW."sourceId"<>bill.id OR bill.status<>'ISSUED' OR NEW.origin<>'EDIT' THEN RAISE EXCEPTION 'INVOICE_SCHEDULE_INVALID';END IF;
 SELECT "actorId" INTO actor FROM "InvoiceEditEvent" WHERE id=current_setting('baro.invoice_edit_event',true) AND "invoiceId"=bill.id AND "orgId"=NEW."orgId" AND "afterSnapshot" IS NULL;
 IF actor IS NULL OR actor<>NEW."actorId" OR NEW."scheduledDate" IS DISTINCT FROM bill.snapshot->'fields'->>'expectedCollectionDate' THEN RAISE EXCEPTION 'INVOICE_SCHEDULE_INVALID';END IF;
 SELECT coalesce(max(revision),0) INTO prior FROM "InvoiceCashScheduleEvent" WHERE "sourceId"=bill.id;
 IF NEW.revision<>prior+1 THEN RAISE EXCEPTION 'INVOICE_SCHEDULE_CHANGED';END IF;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS "InvoiceCashScheduleEvent_guard" ON "InvoiceCashScheduleEvent";
CREATE TRIGGER "InvoiceCashScheduleEvent_guard" BEFORE INSERT OR UPDATE OR DELETE ON "InvoiceCashScheduleEvent" FOR EACH ROW EXECUTE FUNCTION baro_invoice_cash_schedule_guard();
CREATE OR REPLACE FUNCTION baro_invoice_cash_schedule_sync() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE latest "InvoiceCashScheduleEvent"; actor INTEGER; date TEXT;
BEGIN
 IF TG_OP='DELETE' THEN
  IF EXISTS(SELECT 1 FROM "InvoiceCashScheduleEvent" WHERE "invoiceId"=OLD.id AND "orgId"=OLD."sellerOrgId") THEN
   IF NOT baro_invoice_delete_authorized(OLD.id,OLD."sellerOrgId") THEN RAISE EXCEPTION 'INVOICE_DELETE_APPROVAL_REQUIRED';END IF;
   UPDATE "InvoiceCashScheduleEvent" SET "invoiceId"=NULL WHERE "invoiceId"=OLD.id AND "orgId"=OLD."sellerOrgId";
  END IF;RETURN OLD;
 END IF;
 IF NEW.status<>'ISSUED' OR NEW.snapshot->'fields'->>'expectedCollectionDate' IS NOT DISTINCT FROM OLD.snapshot->'fields'->>'expectedCollectionDate' THEN RETURN NEW;END IF;
 SELECT * INTO latest FROM "InvoiceCashScheduleEvent" WHERE "invoiceId"=NEW.id AND "orgId"=NEW."sellerOrgId" ORDER BY revision DESC LIMIT 1;
 IF NOT FOUND THEN RETURN NEW;END IF;
 date:=NEW.snapshot->'fields'->>'expectedCollectionDate';
 IF date IS NOT DISTINCT FROM latest."scheduledDate" THEN RETURN NEW;END IF;
 SELECT "actorId" INTO actor FROM "InvoiceEditEvent" WHERE id=current_setting('baro.invoice_edit_event',true) AND "invoiceId"=NEW.id AND "orgId"=NEW."sellerOrgId" AND "afterSnapshot" IS NULL;
 INSERT INTO "InvoiceCashScheduleEvent"(id,"orgId","invoiceId","sourceId",revision,"scheduledDate","actorId",origin) VALUES('invoice-schedule-edit:'||current_setting('baro.invoice_edit_event',true),NEW."sellerOrgId",NEW.id,NEW.id,latest.revision+1,date,actor,'EDIT');
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS "Invoice_cash_schedule_sync" ON "Invoice";
CREATE TRIGGER "Invoice_cash_schedule_sync" AFTER UPDATE OF snapshot ON "Invoice" FOR EACH ROW EXECUTE FUNCTION baro_invoice_cash_schedule_sync();
DROP TRIGGER IF EXISTS "Invoice_cash_schedule_detach" ON "Invoice";
CREATE TRIGGER "Invoice_cash_schedule_detach" BEFORE DELETE ON "Invoice" FOR EACH ROW EXECUTE FUNCTION baro_invoice_cash_schedule_sync();
DROP TRIGGER IF EXISTS "InvoiceCashScheduleEvent_record_usage_track" ON "InvoiceCashScheduleEvent";
CREATE TRIGGER "InvoiceCashScheduleEvent_record_usage_track" AFTER INSERT OR UPDATE ON "InvoiceCashScheduleEvent" FOR EACH ROW EXECUTE FUNCTION baro_record_usage_track();
