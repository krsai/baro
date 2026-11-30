-- Shipment dimensions may have zero ordered quantity. Keep the actual source item FK and snapshots.
CREATE OR REPLACE FUNCTION baro_order_shipping_numeric(order_id INTEGER) RETURNS BOOLEAN LANGUAGE sql STABLE AS $$
 SELECT EXISTS(SELECT 1 FROM "WorkOrderItem" i CROSS JOIN LATERAL jsonb_object_keys(CASE WHEN jsonb_typeof(i."sizeQuantities")='object' THEN i."sizeQuantities" ELSE '{}'::jsonb END) k WHERE i."workOrderId"=order_id AND k=ANY(ARRAY['100','110','120','130','140','150','160','170','180','190','200']))
$$;
CREATE OR REPLACE FUNCTION baro_order_shipping_size_allowed(order_id INTEGER, size_code TEXT) RETURNS BOOLEAN LANGUAGE sql STABLE AS $$
 SELECT CASE WHEN baro_order_shipping_numeric(order_id) THEN size_code=ANY(ARRAY['100','110','120','130','140','150','160','170','180','190','200']) ELSE size_code=ANY(ARRAY['XS','S','M','L','XL','2XL','3XL','4XL','FREE']) END
$$;
-- Record actual shipments independently of order targets, production and invoices.
-- Historical policies and all existing records/snapshots are preserved.
CREATE OR REPLACE FUNCTION baro_order_shipment_guard_v3() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE cell JSONB; item "WorkOrderItem"%ROWTYPE;
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'SHIPPING_HISTORY_IMMUTABLE'; END IF;
 PERFORM id FROM "WorkOrder" WHERE id=NEW."workOrderId" AND "orgId"=NEW."orgId" AND COALESCE("sellerOrgId","orgId")=NEW."orgId" FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'SHIPPING_ORDER_SCOPE'; END IF;
 IF TG_OP='UPDATE' THEN
  IF (to_jsonb(NEW)-ARRAY['cancelledAt','cancelledByEmployeeId','cancellationReason','version']) IS DISTINCT FROM (to_jsonb(OLD)-ARRAY['cancelledAt','cancelledByEmployeeId','cancellationReason','version']) OR OLD."cancelledAt" IS NOT NULL OR NEW."cancelledAt" IS NULL OR NEW.version<>OLD.version+1 OR NOT baro_order_shipping_actor(NEW."orgId",NEW."cancelledByEmployeeId") THEN RAISE EXCEPTION 'SHIPPING_HISTORY_IMMUTABLE'; END IF;
  RETURN NEW;
 END IF;
 IF NOT baro_order_shipping_actor(NEW."orgId",NEW."createdByEmployeeId") OR NEW."cancelledAt" IS NOT NULL THEN RAISE EXCEPTION 'SHIPPING_ACCESS_DENIED'; END IF;
 IF NEW."shipmentDate"!~'^\d{4}-\d{2}-\d{2}$' OR to_char(NEW."shipmentDate"::date,'YYYY-MM-DD')<>NEW."shipmentDate" THEN RAISE EXCEPTION 'SHIPPING_INVALID_DATE'; END IF;
 IF (SELECT count(*) FROM jsonb_array_elements(NEW.lines))<>(SELECT count(DISTINCT (c->>'itemId',c->>'gender',c->>'size')) FROM jsonb_array_elements(NEW.lines) c) THEN RAISE EXCEPTION 'SHIPPING_INVALID_LINES'; END IF;
 FOR cell IN SELECT * FROM jsonb_array_elements(NEW.lines) LOOP
  IF NOT COALESCE(cell->>'itemId'~'^[1-9][0-9]*$',false) OR NOT COALESCE(cell->>'quantity'~'^[1-9][0-9]*$',false) OR COALESCE(length(cell->>'size'),0) NOT BETWEEN 1 AND 80 THEN RAISE EXCEPTION 'SHIPPING_INVALID_LINES'; END IF;
  SELECT * INTO item FROM "WorkOrderItem" WHERE id=(cell->>'itemId')::integer AND "workOrderId"=NEW."workOrderId";
  IF NOT FOUND THEN RAISE EXCEPTION 'SHIPPING_INVALID_LINES'; END IF;
  IF COALESCE(cell->>'gender','') NOT IN ('M','W','U') OR (baro_order_shipping_numeric(NEW."workOrderId") AND cell->>'gender'<>'U') OR (jsonb_typeof(item."sizeQuantities"->(cell->>'size')) IS DISTINCT FROM 'number' AND NOT baro_order_shipping_size_allowed(NEW."workOrderId",cell->>'size')) THEN RAISE EXCEPTION 'SHIPPING_INVALID_LINES'; END IF;
  IF (cell->>'quantity')::bigint>2147483647 THEN RAISE EXCEPTION 'SHIPPING_INVALID_LINES'; END IF;
 END LOOP;
 RETURN NEW;
END $$;
DROP TRIGGER "OrderShipment_guard" ON "OrderShipment";
CREATE TRIGGER "OrderShipment_guard" BEFORE INSERT OR UPDATE OR DELETE ON "OrderShipment" FOR EACH ROW EXECUTE FUNCTION baro_order_shipment_guard_v3();
CREATE OR REPLACE FUNCTION baro_order_shipping_item_guard_v3() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE cell JSONB;
BEGIN
 PERFORM id FROM "WorkOrder" WHERE id=OLD."workOrderId" FOR UPDATE;
 IF NOT EXISTS(SELECT 1 FROM "OrderShipment" s CROSS JOIN LATERAL jsonb_array_elements(s.lines) c WHERE s."workOrderId"=OLD."workOrderId" AND s."cancelledAt" IS NULL AND c->>'itemId'=OLD.id::text) THEN IF TG_OP='DELETE' THEN RETURN OLD; ELSE RETURN NEW; END IF; END IF;
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'SHIPPING_ORDER_ITEM_IN_USE'; END IF;
 IF ROW(NEW."workOrderId",NEW."styleId",NEW."colorId",NEW.gender) IS DISTINCT FROM ROW(OLD."workOrderId",OLD."styleId",OLD."colorId",OLD.gender) THEN RAISE EXCEPTION 'SHIPPING_ORDER_ITEM_IN_USE'; END IF;
 FOR cell IN SELECT c FROM "OrderShipment" s CROSS JOIN LATERAL jsonb_array_elements(s.lines) c WHERE s."workOrderId"=OLD."workOrderId" AND s."cancelledAt" IS NULL AND c->>'itemId'=OLD.id::text LOOP
  IF jsonb_typeof(NEW."sizeQuantities"->(cell->>'size')) IS DISTINCT FROM 'number' AND (jsonb_typeof(OLD."sizeQuantities"->(cell->>'size'))='number' OR NOT baro_order_shipping_size_allowed(NEW."workOrderId",cell->>'size')) THEN RAISE EXCEPTION 'SHIPPING_ORDER_ITEM_IN_USE'; END IF;
 END LOOP;
 RETURN NEW;
END $$;
DROP TRIGGER "WorkOrderItem_shipping_guard" ON "WorkOrderItem";
CREATE TRIGGER "WorkOrderItem_shipping_guard" BEFORE UPDATE OR DELETE ON "WorkOrderItem" FOR EACH ROW EXECUTE FUNCTION baro_order_shipping_item_guard_v3();
CREATE INDEX IF NOT EXISTS "OrderShipment_recording_date_idx" ON "OrderShipment"("orgId","workOrderId","shipmentDate" DESC,"createdAt" DESC);
