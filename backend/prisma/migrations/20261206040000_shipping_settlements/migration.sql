-- Separate settlement metadata preserves legacy bill-bound charge semantics.
CREATE TABLE IF NOT EXISTS "ShippingChargeSettlement" (
 "chargeId" TEXT PRIMARY KEY,
 "orgId" INTEGER NOT NULL,
 "jobId" TEXT NOT NULL,
 "number" BIGSERIAL UNIQUE NOT NULL,
 "targetBillId" TEXT REFERENCES "FreightBill"(id) ON DELETE RESTRICT,
 CONSTRAINT "ShippingChargeSettlement_charge_fkey" FOREIGN KEY ("chargeId","orgId","jobId") REFERENCES "ShippingChargeDraft"(id,"orgId","jobId") ON DELETE RESTRICT
);
CREATE INDEX IF NOT EXISTS "ShippingChargeSettlement_target_idx" ON "ShippingChargeSettlement"("targetBillId","orgId");
CREATE OR REPLACE FUNCTION baro_shipping_settlement_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE charge "ShippingChargeDraft";
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'SHIPPING_SETTLEMENT_IMMUTABLE'; END IF;
 SELECT * INTO charge FROM "ShippingChargeDraft" WHERE id=NEW."chargeId" AND "orgId"=NEW."orgId" AND "jobId"=NEW."jobId" FOR UPDATE;
 IF charge.id IS NULL OR charge."billId" IS NOT NULL THEN RAISE EXCEPTION 'SHIPPING_BILL_SCOPE'; END IF;
 IF TG_OP='UPDATE' THEN
  IF (NEW."chargeId",NEW."orgId",NEW."jobId",NEW.number) IS DISTINCT FROM (OLD."chargeId",OLD."orgId",OLD."jobId",OLD.number) THEN RAISE EXCEPTION 'SHIPPING_SETTLEMENT_IMMUTABLE'; END IF;
  IF EXISTS(SELECT 1 FROM "ShippingChargeFinancialLink" WHERE "chargeId"=NEW."chargeId" AND ("invoiceDraftId" IS NOT NULL OR "invoiceId" IS NOT NULL OR "expenseRequestId" IS NOT NULL)) THEN RAISE EXCEPTION 'SHIPPING_CHARGE_DOCUMENT_LINKED'; END IF;
 END IF;
 IF NEW."targetBillId" IS NOT NULL THEN
  PERFORM id FROM "FreightBill" b WHERE b.id=NEW."targetBillId" AND b."orgId"=NEW."orgId" AND b."deletedAt" IS NULL AND (b."jobId"=NEW."jobId" OR b.kind='MASTER' AND EXISTS(SELECT 1 FROM "FreightJobMaster" l WHERE l."masterBillId"=b.id AND l."jobId"=NEW."jobId" AND l."orgId"=NEW."orgId" AND l."deletedAt" IS NULL)) FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'SHIPPING_BILL_SCOPE'; END IF;
 END IF;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS "ShippingChargeSettlement_guard" ON "ShippingChargeSettlement";
CREATE TRIGGER "ShippingChargeSettlement_guard" BEFORE INSERT OR UPDATE OR DELETE ON "ShippingChargeSettlement" FOR EACH ROW EXECUTE FUNCTION baro_shipping_settlement_guard();
CREATE OR REPLACE FUNCTION baro_shipping_settlement_bill_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF (NEW."deletedAt" IS NOT NULL OR (NEW.id,NEW."orgId",NEW."jobId") IS DISTINCT FROM (OLD.id,OLD."orgId",OLD."jobId")) AND EXISTS(SELECT 1 FROM "ShippingChargeSettlement" WHERE "targetBillId"=OLD.id) THEN RAISE EXCEPTION 'SHIPPING_BILL_HAS_CHARGES'; END IF;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS "FreightBill_settlement_guard" ON "FreightBill";
CREATE TRIGGER "FreightBill_settlement_guard" BEFORE UPDATE ON "FreightBill" FOR EACH ROW EXECUTE FUNCTION baro_shipping_settlement_bill_guard();
CREATE OR REPLACE FUNCTION baro_shipping_settlement_master_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP='DELETE' OR NEW."deletedAt" IS NOT NULL OR (NEW."jobId",NEW."orgId",NEW."masterBillId") IS DISTINCT FROM (OLD."jobId",OLD."orgId",OLD."masterBillId") THEN
  IF EXISTS(SELECT 1 FROM "ShippingChargeSettlement" WHERE "targetBillId"=OLD."masterBillId" AND "jobId"=OLD."jobId" AND "orgId"=OLD."orgId") THEN RAISE EXCEPTION 'FREIGHT_BILL_HAS_CHARGES'; END IF;
 END IF;
 IF TG_OP='DELETE' THEN RETURN OLD; END IF;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS "FreightJobMaster_settlement_guard" ON "FreightJobMaster";
CREATE TRIGGER "FreightJobMaster_settlement_guard" BEFORE UPDATE OR DELETE ON "FreightJobMaster" FOR EACH ROW EXECUTE FUNCTION baro_shipping_settlement_master_guard();
DROP TRIGGER IF EXISTS "ShippingChargeSettlement_record_usage_track" ON "ShippingChargeSettlement";
CREATE TRIGGER "ShippingChargeSettlement_record_usage_track" AFTER INSERT OR UPDATE ON "ShippingChargeSettlement" FOR EACH ROW EXECUTE FUNCTION baro_record_usage_track();
