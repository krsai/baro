-- Shipment contacts belong to the saved one-off document. Retire the live
-- master linkage without deleting document snapshots, historical references
-- or permanent usage/audit receipts created by an earlier deployment.
DROP TRIGGER IF EXISTS "FreightJob_party_references" ON "FreightJob";
DROP TRIGGER IF EXISTS "FreightJobPartyReference_record_usage_track" ON "FreightJobPartyReference";
ALTER TABLE "FreightJobPartyReference" DROP CONSTRAINT IF EXISTS "FreightJobPartyReference_entity_fkey";
CREATE OR REPLACE FUNCTION baro_shipping_contact_snapshots_ready() RETURNS boolean LANGUAGE sql STABLE AS $$
 SELECT NOT EXISTS(SELECT 1 FROM pg_trigger WHERE tgrelid='"FreightJob"'::regclass AND tgname='FreightJob_party_references' AND tgenabled IN ('O','A'))
 AND NOT EXISTS(SELECT 1 FROM pg_constraint WHERE conrelid='"FreightJobPartyReference"'::regclass AND conname='FreightJobPartyReference_entity_fkey');
$$;
-- Rollback must keep snapshot-based reads. Do not reactivate live contact
-- projection or discard the saved copies and prior usage history.
