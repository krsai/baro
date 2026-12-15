ALTER TABLE "OrderShipment" ADD COLUMN IF NOT EXISTS "transportReference" text NOT NULL DEFAULT '';
ALTER TABLE "OrderShipment" DROP CONSTRAINT IF EXISTS "OrderShipment_check";
ALTER TABLE "OrderShipment" DROP CONSTRAINT IF EXISTS "OrderShipment_state_check";
ALTER TABLE "OrderShipment" ADD CONSTRAINT "OrderShipment_state_check" CHECK(("cancelledAt" IS NULL AND "cancelledByEmployeeId" IS NULL AND "cancellationReason" IS NULL AND version>=1) OR ("cancelledAt" IS NOT NULL AND "cancelledByEmployeeId" IS NOT NULL AND length(trim("cancellationReason")) BETWEEN 1 AND 1000 AND version>=2));
ALTER TABLE "OrderShipment" DROP CONSTRAINT IF EXISTS "OrderShipment_transport_reference_check";
ALTER TABLE "OrderShipment" ADD CONSTRAINT "OrderShipment_transport_reference_check" CHECK(length("transportReference")<=200);
CREATE TABLE IF NOT EXISTS "OrderShipmentFinalEvent" (
 id text PRIMARY KEY,"orgId" integer NOT NULL,"workOrderId" integer NOT NULL,"shipmentId" text NOT NULL,
 "clientKey" text NOT NULL,"requestHash" text NOT NULL,"sourceVersion" integer NOT NULL,
 "beforeFinal" boolean NOT NULL,"afterFinal" boolean NOT NULL,"actorId" integer NOT NULL,"createdAt" timestamptz NOT NULL DEFAULT now(),
 UNIQUE("orgId","clientKey"),
 FOREIGN KEY("shipmentId") REFERENCES "OrderShipment"(id) ON DELETE RESTRICT,
 FOREIGN KEY("workOrderId","orgId") REFERENCES "WorkOrder"(id,"orgId") ON DELETE RESTRICT,
 FOREIGN KEY("actorId","orgId") REFERENCES "Employee"(id,"orgId") ON DELETE RESTRICT
);
CREATE OR REPLACE FUNCTION baro_order_shipment_final_event_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP<>'INSERT' THEN RAISE EXCEPTION 'SHIPPING_HISTORY_IMMUTABLE'; END IF;
 PERFORM id FROM "WorkOrder" WHERE id=NEW."workOrderId" AND "orgId"=NEW."orgId" FOR UPDATE;
 IF NOT baro_order_shipping_actor(NEW."orgId",NEW."actorId") OR NOT EXISTS(SELECT 1 FROM "OrderShipment" WHERE id=NEW."shipmentId" AND "orgId"=NEW."orgId" AND "workOrderId"=NEW."workOrderId" AND version=NEW."sourceVersion" AND "isFinal"=NEW."beforeFinal" AND "cancelledAt" IS NULL) OR NEW."beforeFinal"=NEW."afterFinal" THEN RAISE EXCEPTION 'SHIPPING_CHANGED'; END IF;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS "OrderShipmentFinalEvent_guard" ON "OrderShipmentFinalEvent";
CREATE TRIGGER "OrderShipmentFinalEvent_guard" BEFORE INSERT OR UPDATE OR DELETE ON "OrderShipmentFinalEvent" FOR EACH ROW EXECUTE FUNCTION baro_order_shipment_final_event_guard();
CREATE OR REPLACE FUNCTION baro_order_shipment_final_change_allowed(before_row "OrderShipment",after_row "OrderShipment") RETURNS boolean LANGUAGE sql STABLE AS $$
 SELECT (to_jsonb(after_row)-ARRAY['isFinal','version'])=(to_jsonb(before_row)-ARRAY['isFinal','version'])
 AND after_row.version=before_row.version+1 AND before_row."isFinal"<>after_row."isFinal"
 AND EXISTS(SELECT 1 FROM "OrderShipmentFinalEvent" e WHERE e.id=current_setting('baro.shipment_final_event',true) AND e."shipmentId"=before_row.id AND e."orgId"=before_row."orgId" AND e."sourceVersion"=before_row.version AND e."beforeFinal"=before_row."isFinal" AND e."afterFinal"=after_row."isFinal")
$$;
DO $$ DECLARE definition text; BEGIN
 definition:=pg_get_functiondef('baro_order_shipment_guard_v3()'::regprocedure);
 IF position('baro_order_shipment_final_change_allowed' in definition)=0 THEN
  definition:=replace(definition,'IF TG_OP=''UPDATE'' THEN','IF TG_OP=''UPDATE'' THEN IF baro_order_shipment_final_change_allowed(OLD,NEW) THEN RETURN NEW; END IF;');EXECUTE definition;
 END IF;
END $$;
CREATE OR REPLACE FUNCTION baro_order_final_shipment_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 PERFORM id FROM "WorkOrder" WHERE id=NEW."workOrderId" AND "orgId"=NEW."orgId" FOR UPDATE;
 IF TG_OP='INSERT' AND NEW.version<>1 THEN RAISE EXCEPTION 'SHIPPING_CHANGED'; END IF;
 IF TG_OP='UPDATE' AND baro_order_shipment_final_change_allowed(OLD,NEW) THEN RETURN NEW; END IF;
 IF TG_OP='INSERT' AND EXISTS(SELECT 1 FROM "OrderShipment" WHERE "orgId"=NEW."orgId" AND "workOrderId"=NEW."workOrderId" AND "isFinal" AND "cancelledAt" IS NULL) THEN RAISE EXCEPTION 'SHIPPING_ALREADY_FINAL'; END IF;
 IF TG_OP='UPDATE' AND EXISTS(SELECT 1 FROM "Invoice" i JOIN "InvoiceOrder" o ON o."invoiceId"=i.id WHERE i."sellerOrgId"=NEW."orgId" AND o."workOrderId"=NEW."workOrderId" AND i.status='ISSUED' AND i.snapshot->'fields'->>'billingMode'='FINAL_SHIPMENT') THEN RAISE EXCEPTION 'SHIPPING_FINAL_INVOICE_LINKED'; END IF;
 RETURN NEW;
END $$;
CREATE OR REPLACE FUNCTION baro_order_shipment_final_event_complete() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF NOT EXISTS(SELECT 1 FROM "OrderShipment" WHERE id=NEW."shipmentId" AND "orgId"=NEW."orgId" AND version=NEW."sourceVersion"+1 AND "isFinal"=NEW."afterFinal" AND "cancelledAt" IS NULL) THEN RAISE EXCEPTION 'SHIPPING_CHANGED'; END IF;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS "OrderShipmentFinalEvent_complete" ON "OrderShipmentFinalEvent";
CREATE CONSTRAINT TRIGGER "OrderShipmentFinalEvent_complete" AFTER INSERT ON "OrderShipmentFinalEvent" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION baro_order_shipment_final_event_complete();
DROP TRIGGER IF EXISTS "OrderShipmentFinalEvent_record_usage_track" ON "OrderShipmentFinalEvent";
CREATE TRIGGER "OrderShipmentFinalEvent_record_usage_track" AFTER INSERT OR UPDATE ON "OrderShipmentFinalEvent" FOR EACH ROW EXECUTE FUNCTION baro_record_usage_track();
