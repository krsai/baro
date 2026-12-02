-- Definition management events belong to the definition; they are not stock use.
-- Preserve all historical RecordUsage, stock, movement and financial references.
DO $$ BEGIN
 IF to_regprocedure('baro_delete_owned_before_inventory_variant_audit(text,text)') IS NULL THEN
  ALTER FUNCTION baro_delete_owned(text,text) RENAME TO baro_delete_owned_before_inventory_variant_audit;
 END IF;
END $$;
CREATE OR REPLACE FUNCTION baro_delete_owned(parent text,child text) RETURNS boolean LANGUAGE sql IMMUTABLE AS $$
 SELECT (parent='InventoryVariant' AND child='InventoryVariantEvent')
   OR baro_delete_owned_before_inventory_variant_audit(parent,child);
$$;
-- Rollback with a compatible app; retain definitions, immutable events and usage.
