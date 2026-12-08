-- Delete only unissued, unlinked drafts in the explicit service transaction.
CREATE OR REPLACE FUNCTION baro_shipping_charge_delete_allowed(charge_id text) RETURNS boolean LANGUAGE sql STABLE AS $$
 SELECT EXISTS(
  SELECT 1 FROM "ShippingChargeDraft" c
  JOIN "FreightJob" j ON j.id=c."jobId" AND j."orgId"=c."orgId"
  JOIN "Employee" e ON e."orgId"=c."orgId" AND e.id::text=current_setting('baro.charge_delete_actor',true)
  WHERE c.id=charge_id AND c.id=current_setting('baro.charge_delete_id',true)
   AND c.version::text=current_setting('baro.charge_delete_version',true)
   AND c."orgId"::text=current_setting('baro.charge_delete_org',true)
   AND e.status::text='ACTIVE' AND e."orgRole"::text IN('ADMIN','ACCOUNTANT','OPERATOR')
   AND j."receiptStatus"='ACCEPTED' AND j.status<>'CANCELLED' AND c."billId" IS NULL
   AND NOT EXISTS(SELECT 1 FROM "ShippingSettlementIssue" i WHERE i."chargeId"=c.id)
   AND NOT EXISTS(SELECT 1 FROM "ShippingChargeFinancialLink" l WHERE l."chargeId"=c.id)
 )
$$;
DO $$
DECLARE definition text;
BEGIN
 SELECT pg_get_functiondef('baro_shipping_charge_guard()'::regprocedure) INTO definition;
 IF position('baro_shipping_charge_delete_allowed' in definition)=0 THEN
  definition:=replace(definition,'IF TG_OP=''DELETE'' THEN RAISE EXCEPTION ''SHIPPING_HISTORY_IMMUTABLE''; END IF;',
   'IF TG_OP=''DELETE'' THEN IF baro_shipping_charge_delete_allowed(OLD.id) THEN RETURN OLD; END IF; RAISE EXCEPTION ''SHIPPING_HISTORY_IMMUTABLE''; END IF;');
  EXECUTE definition;
 END IF;
 SELECT pg_get_functiondef('baro_shipping_settlement_guard()'::regprocedure) INTO definition;
 IF position('baro_shipping_charge_delete_allowed' in definition)=0 THEN
  definition:=replace(definition,'IF TG_OP=''DELETE'' THEN RAISE EXCEPTION ''SHIPPING_SETTLEMENT_IMMUTABLE''; END IF;',
   'IF TG_OP=''DELETE'' THEN IF baro_shipping_charge_delete_allowed(OLD."chargeId") THEN RETURN OLD; END IF; RAISE EXCEPTION ''SHIPPING_SETTLEMENT_IMMUTABLE''; END IF;');
  EXECUTE definition;
 END IF;
END $$;
