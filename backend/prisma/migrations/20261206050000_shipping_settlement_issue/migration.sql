CREATE TABLE IF NOT EXISTS "ShippingSettlementIssue" (
 "chargeId" TEXT PRIMARY KEY,
 "orgId" INTEGER NOT NULL,
 "jobId" TEXT NOT NULL,
 "chargeVersion" INTEGER NOT NULL,
 "clientKey" TEXT NOT NULL,
 "issuedByEmployeeId" INTEGER NOT NULL REFERENCES "Employee"(id) ON DELETE RESTRICT,
 "issuedAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
 snapshot JSONB NOT NULL,
 CONSTRAINT "ShippingSettlementIssue_charge_fkey" FOREIGN KEY ("chargeId","orgId","jobId") REFERENCES "ShippingChargeDraft"(id,"orgId","jobId") ON DELETE RESTRICT,
 CONSTRAINT "ShippingSettlementIssue_retry_key" UNIQUE("orgId","clientKey")
);
CREATE OR REPLACE FUNCTION baro_shipping_settlement_issue_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_TABLE_NAME='ShippingSettlementIssue' THEN
  IF TG_OP<>'INSERT' THEN RAISE EXCEPTION 'SHIPPING_CHARGE_DOCUMENT_LINKED'; END IF;
  PERFORM id FROM "ShippingChargeDraft" WHERE id=NEW."chargeId" FOR UPDATE;
  IF NOT EXISTS(SELECT 1 FROM "ShippingChargeDraft" c JOIN "ShippingChargeSettlement" s ON s."chargeId"=c.id JOIN "FreightJob" j ON j.id=c."jobId" AND j."orgId"=c."orgId" JOIN "Employee" e ON e.id=NEW."issuedByEmployeeId" AND e."orgId"=c."orgId" AND e.status='ACTIVE'
   WHERE c.id=NEW."chargeId" AND c."orgId"=NEW."orgId" AND c."jobId"=NEW."jobId" AND c.version=NEW."chargeVersion" AND c."partyId" IS NOT NULL AND c."billId" IS NULL AND j."receiptStatus"='ACCEPTED' AND j.status<>'CANCELLED') THEN RAISE EXCEPTION 'SHIPPING_CHANGED'; END IF;
 ELSIF EXISTS(SELECT 1 FROM "ShippingSettlementIssue" WHERE "chargeId"=CASE WHEN TG_TABLE_NAME='ShippingChargeDraft' THEN to_jsonb(OLD)->>'id' ELSE to_jsonb(OLD)->>'chargeId' END) THEN
  RAISE EXCEPTION 'SHIPPING_CHARGE_DOCUMENT_LINKED';
 END IF;
 IF TG_OP='DELETE' THEN RETURN OLD; END IF;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS "ShippingSettlementIssue_guard" ON "ShippingSettlementIssue";
CREATE TRIGGER "ShippingSettlementIssue_guard" BEFORE INSERT OR UPDATE OR DELETE ON "ShippingSettlementIssue" FOR EACH ROW EXECUTE FUNCTION baro_shipping_settlement_issue_guard();
DROP TRIGGER IF EXISTS "ShippingChargeDraft_issue_guard" ON "ShippingChargeDraft";
CREATE TRIGGER "ShippingChargeDraft_issue_guard" BEFORE UPDATE OR DELETE ON "ShippingChargeDraft" FOR EACH ROW EXECUTE FUNCTION baro_shipping_settlement_issue_guard();
DROP TRIGGER IF EXISTS "ShippingChargeSettlement_issue_guard" ON "ShippingChargeSettlement";
CREATE TRIGGER "ShippingChargeSettlement_issue_guard" BEFORE UPDATE OR DELETE ON "ShippingChargeSettlement" FOR EACH ROW EXECUTE FUNCTION baro_shipping_settlement_issue_guard();
DROP TRIGGER IF EXISTS "ShippingSettlementIssue_record_usage_track" ON "ShippingSettlementIssue";
CREATE TRIGGER "ShippingSettlementIssue_record_usage_track" AFTER INSERT OR UPDATE ON "ShippingSettlementIssue" FOR EACH ROW EXECUTE FUNCTION baro_record_usage_track();
