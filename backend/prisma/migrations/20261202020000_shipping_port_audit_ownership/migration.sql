-- A port's own immutable management receipt is not a freight/business use.
-- Keep all existing RecordUsage receipts, business FKs and audit guards intact.
DO $$ BEGIN
 IF to_regprocedure('baro_delete_owned_before_shipping_port_audit(text,text)') IS NULL THEN
  ALTER FUNCTION baro_delete_owned(text,text) RENAME TO baro_delete_owned_before_shipping_port_audit;
 END IF;
END $$;
CREATE OR REPLACE FUNCTION baro_delete_owned(parent text,child text) RETURNS boolean LANGUAGE sql IMMUTABLE AS $$
 SELECT (parent='ShippingPort' AND child='ShippingPortChange')
   OR baro_delete_owned_before_shipping_port_audit(parent,child);
$$;
-- Rollback: use a compatible app, retaining port originals, immutable audit and
-- existing usage receipts. Restoring the previous ownership function blocks
-- further soft deletions but does not remove any records.
