-- New invoice edits use the same issuance authority as CREATE. Preserve the
-- UPDATE identity and all other guards, including the original pending receipts.
DO $migration$
DECLARE
 definition text := pg_get_functiondef('baro_change_request_guard()'::regprocedure);
 old_check text := $old$baro_approval_snapshot_matches(NEW."orgId",NEW.menu,NEW.operation,NEW.policy->'config')$old$;
 new_check text := $new$baro_approval_snapshot_matches(NEW."orgId",NEW.menu,CASE WHEN NEW.menu='INVOICE' AND NEW.operation='UPDATE' THEN 'CREATE' ELSE NEW.operation END,NEW.policy->'config')$new$;
BEGIN
 IF position(new_check in definition)=0 THEN
  IF position(old_check in definition)=0 THEN RAISE EXCEPTION 'INVOICE_REISSUE_GUARD_MISSING'; END IF;
  EXECUTE replace(definition,old_check,new_check);
 END IF;
END $migration$;

CREATE OR REPLACE FUNCTION baro_invoice_reissue_authority_ready() RETURNS boolean LANGUAGE sql STABLE AS $$
 SELECT position($marker$NEW.menu='INVOICE' AND NEW.operation='UPDATE' THEN 'CREATE'$marker$ in pg_get_functiondef('baro_change_request_guard()'::regprocedure))>0
$$;
