-- Noncash losses reuse the existing immutable ledger, invoice allocations,
-- settlement lines, approval receipts and reversal path. Never invent cash.
ALTER TABLE "BankLedgerEntry" DROP CONSTRAINT IF EXISTS "BankLedgerEntry_amount_check";
ALTER TABLE "BankLedgerEntry" ADD CONSTRAINT "BankLedgerEntry_amount_check" CHECK (
 amount>0 OR (amount=0 AND "settlementMode"='ROWS' AND "evidenceType"='INVOICE'
 AND direction='IN' AND "bankFee"=0 AND "writeOffAmount">0 AND "internalTransferAmount" IS NULL
 AND subtotal IS NULL AND "vatRate" IS NULL AND "vatAmount" IS NULL)
);
CREATE OR REPLACE FUNCTION baro_invoice_standalone_writeoff_ready() RETURNS boolean LANGUAGE sql IMMUTABLE AS $$ SELECT true $$;
