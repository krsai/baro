-- Existing percentages are not declarations that billing has ended.
ALTER TABLE "InvoiceOrder" ADD COLUMN IF NOT EXISTS "billingComplete" boolean NOT NULL DEFAULT false;
CREATE INDEX IF NOT EXISTS "InvoiceOrder_workOrderId_billingComplete_idx" ON "InvoiceOrder"("workOrderId","billingComplete");

CREATE OR REPLACE FUNCTION baro_order_billing_completion_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE source "WorkOrder"%ROWTYPE; document "Invoice"%ROWTYPE;
BEGIN
 IF NEW."workOrderId" IS NULL THEN
  IF NEW."billingComplete" THEN RAISE EXCEPTION 'INVOICE_SOURCE_CHANGED'; END IF;
  RETURN NEW;
 END IF;
 SELECT * INTO source FROM "WorkOrder" WHERE id=NEW."workOrderId" FOR UPDATE;
 SELECT * INTO document FROM "Invoice" WHERE id=NEW."invoiceId";
 IF NEW."billingComplete" AND (source.id IS NULL OR source."orderId"<>NEW."sourceOrderId"
  OR source."sellerOrgId" IS DISTINCT FROM document."sellerOrgId" OR source."buyerOrgId" IS DISTINCT FROM document."buyerOrgId")
 THEN RAISE EXCEPTION 'INVOICE_SOURCE_CHANGED'; END IF;
 IF document.status='ISSUED' AND EXISTS(
  SELECT 1 FROM "InvoiceOrder" o JOIN "Invoice" i ON i.id=o."invoiceId"
  WHERE o."workOrderId"=source.id AND o."billingComplete" AND i.status='ISSUED'
   AND i."sellerOrgId"=source."sellerOrgId" AND i."buyerOrgId"=source."buyerOrgId"
   AND o."sourceOrderId"=source."orderId" AND i.id<>document.id
   AND COALESCE(i."rootInvoiceId",i.id)<>COALESCE(document."rootInvoiceId",document.id)
 ) THEN RAISE EXCEPTION 'INVOICE_ORDER_BILLING_COMPLETE'; END IF;
 IF NEW."billingComplete" AND EXISTS(
  SELECT 1 FROM "InvoiceOrder" o JOIN "Invoice" i ON i.id=o."invoiceId"
  WHERE o."workOrderId"=source.id AND i.status='ISSUED' AND i."sellerOrgId"=document."sellerOrgId"
   AND i."sequenceNumber">document."sequenceNumber"
 ) THEN RAISE EXCEPTION 'INVOICE_REVISION_REVERSE_ORDER_REQUIRED'; END IF;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS "InvoiceOrder_billing_completion_guard" ON "InvoiceOrder";
CREATE TRIGGER "InvoiceOrder_billing_completion_guard" BEFORE INSERT OR UPDATE ON "InvoiceOrder"
 FOR EACH ROW EXECUTE FUNCTION baro_order_billing_completion_guard();
