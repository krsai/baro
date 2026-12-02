-- Restore explicit shipment management targets. Keep historical records and policies.
CREATE OR REPLACE FUNCTION baro_order_shipment_target_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 PERFORM id FROM "WorkOrder" WHERE id=NEW."workOrderId" AND "orgId"=NEW."orgId" FOR UPDATE;
 IF EXISTS(SELECT 1 FROM "OrderShippingPolicy" p WHERE p."orgId"=NEW."orgId" AND p."workOrderId"=NEW."workOrderId" AND p.excluded) THEN
  RAISE EXCEPTION 'SHIPPING_MANAGEMENT_EXCLUDED';
 END IF;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS "OrderShipment_target_guard" ON "OrderShipment";
CREATE TRIGGER "OrderShipment_target_guard" BEFORE INSERT ON "OrderShipment" FOR EACH ROW EXECUTE FUNCTION baro_order_shipment_target_guard();
