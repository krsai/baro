ALTER TABLE "OrderShipment" ADD COLUMN IF NOT EXISTS "isFinal" boolean NOT NULL DEFAULT false;
CREATE UNIQUE INDEX IF NOT EXISTS "OrderShipment_one_active_final" ON "OrderShipment"("orgId","workOrderId") WHERE "isFinal" AND "cancelledAt" IS NULL;
CREATE TABLE IF NOT EXISTS "InvoiceSettlementCredit" (
 "invoiceId" text NOT NULL,"orgId" integer NOT NULL,"creditId" text NOT NULL UNIQUE,
 PRIMARY KEY("invoiceId","creditId"),
 FOREIGN KEY("invoiceId","orgId") REFERENCES "Invoice"(id,"sellerOrgId") ON DELETE RESTRICT,
 FOREIGN KEY("creditId") REFERENCES "InvoiceCredit"(id) ON DELETE RESTRICT
);
CREATE OR REPLACE FUNCTION baro_order_final_shipment_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 PERFORM id FROM "WorkOrder" WHERE id=NEW."workOrderId" AND "orgId"=NEW."orgId" FOR UPDATE;
 IF TG_OP='INSERT' AND EXISTS(SELECT 1 FROM "OrderShipment" WHERE "orgId"=NEW."orgId" AND "workOrderId"=NEW."workOrderId" AND "isFinal" AND "cancelledAt" IS NULL) THEN RAISE EXCEPTION 'SHIPPING_ALREADY_FINAL'; END IF;
 IF TG_OP='UPDATE' AND EXISTS(SELECT 1 FROM "Invoice" i JOIN "InvoiceOrder" o ON o."invoiceId"=i.id WHERE i."sellerOrgId"=NEW."orgId" AND o."workOrderId"=NEW."workOrderId" AND i.status='ISSUED' AND i.snapshot->'fields'->>'billingMode'='FINAL_SHIPMENT') THEN RAISE EXCEPTION 'SHIPPING_FINAL_INVOICE_LINKED'; END IF;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS "OrderShipment_final_guard" ON "OrderShipment";
CREATE TRIGGER "OrderShipment_final_guard" BEFORE INSERT OR UPDATE ON "OrderShipment" FOR EACH ROW EXECUTE FUNCTION baro_order_final_shipment_guard();
CREATE OR REPLACE FUNCTION baro_invoice_settlement_credit_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP<>'INSERT' THEN RAISE EXCEPTION 'INVOICE_SETTLEMENT_IMMUTABLE'; END IF;
 IF NOT EXISTS(SELECT 1 FROM "InvoiceCredit" c JOIN "Invoice" prior ON prior.id=c."invoiceId" JOIN "Invoice" current ON current.id=NEW."invoiceId" JOIN "InvoiceOrder" co ON co.id=c."invoiceOrderId" JOIN "InvoiceOrder" fo ON fo."invoiceId"=current.id AND fo."workOrderId"=co."workOrderId" WHERE c.id=NEW."creditId" AND prior."sellerOrgId"=NEW."orgId" AND current."sellerOrgId"=NEW."orgId" AND prior."buyerOrgId"=current."buyerOrgId" AND prior."currencyCode"=current."currencyCode" AND current.snapshot->'fields'->>'billingMode'='FINAL_SHIPMENT') THEN RAISE EXCEPTION 'INVOICE_SETTLEMENT_SCOPE'; END IF;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS "InvoiceSettlementCredit_guard" ON "InvoiceSettlementCredit";
CREATE TRIGGER "InvoiceSettlementCredit_guard" BEFORE INSERT OR UPDATE OR DELETE ON "InvoiceSettlementCredit" FOR EACH ROW EXECUTE FUNCTION baro_invoice_settlement_credit_guard();
CREATE OR REPLACE FUNCTION baro_invoice_final_credit_immutable() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF EXISTS(SELECT 1 FROM "InvoiceSettlementCredit" WHERE "creditId"=OLD.id) THEN RAISE EXCEPTION 'INVOICE_FINAL_SETTLEMENT_IMMUTABLE'; END IF;
 IF TG_OP='DELETE' THEN RETURN OLD; END IF;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS "InvoiceCredit_final_immutable" ON "InvoiceCredit";
CREATE TRIGGER "InvoiceCredit_final_immutable" BEFORE UPDATE OR DELETE ON "InvoiceCredit" FOR EACH ROW EXECUTE FUNCTION baro_invoice_final_credit_immutable();
