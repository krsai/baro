ALTER TABLE "BankLedgerEntry" ADD COLUMN IF NOT EXISTS "discountAmount" decimal(24,4) NOT NULL DEFAULT 0
 CHECK ("discountAmount"=0 OR ("discountAmount">0 AND amount>0 AND "evidenceType" IN ('EXPENSE','INVOICE') AND "settlementMode"='ROWS'));

-- Keep historical VAT, allocation, and inventory checks. Their basis is gross settlement.
DO $$
DECLARE spec record; definition text;
BEGIN
 FOR spec IN SELECT * FROM (VALUES
  ('baro_ledger_allocation_total()', 'allocated<>NEW.amount+', 'allocated<>NEW.amount+NEW."discountAmount"+'),
  ('baro_ledger_allocation_total()', 'allocated+NEW."bankFee"<>NEW.amount', 'allocated+NEW."bankFee"<>NEW.amount+NEW."discountAmount"'),
  ('baro_expense_payment_guard()', '::numeric+NEW."bankFee"<>NEW.amount', '::numeric+NEW."bankFee"<>NEW.amount+NEW."discountAmount"'),
  ('baro_ledger_registration_guard()', '(p->>''amount'')::numeric=NEW.amount', '(p->>''amount'')::numeric=NEW.amount+NEW."discountAmount" AND coalesce((p->>''discountAmount'')::numeric,0)=NEW."discountAmount"'),
  ('baro_ledger_vat_guard()', 'NEW.amount<>NEW.subtotal', 'NEW.amount+coalesce((to_jsonb(NEW)->>''discountAmount'')::numeric,0)<>NEW.subtotal')
 ) AS changes(fn,previous,replacement) LOOP
  definition:=pg_get_functiondef(spec.fn::regprocedure);
  IF strpos(definition,spec.replacement)=0 THEN
   IF strpos(definition,spec.previous)=0 THEN RAISE EXCEPTION 'Unexpected ledger guard %',spec.fn; END IF;
   EXECUTE replace(definition,spec.previous,spec.replacement);
  END IF;
 END LOOP;
END $$;

CREATE OR REPLACE FUNCTION baro_ledger_discount_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP='UPDATE' AND NEW."discountAmount" IS DISTINCT FROM OLD."discountAmount" THEN RAISE EXCEPTION 'LEDGER_DISCOUNT_IMMUTABLE'; END IF;
 IF NEW."discountAmount"<>0 AND NEW."discountAmount"<>round(NEW."discountAmount",CASE WHEN (SELECT "currencyCode" FROM "BankLedgerAccount" WHERE id=NEW."accountId")='USD' THEN 2 ELSE 0 END) THEN RAISE EXCEPTION 'LEDGER_INVALID_AMOUNT'; END IF;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS "BankLedger_discount_guard" ON "BankLedgerEntry";
CREATE TRIGGER "BankLedger_discount_guard" BEFORE INSERT OR UPDATE ON "BankLedgerEntry" FOR EACH ROW EXECUTE FUNCTION baro_ledger_discount_guard();
