-- Role inheritance only: retain company, ACTIVE employee, policy snapshot,
-- final approval and inventory application checks in the existing guard.
CREATE OR REPLACE FUNCTION baro_approval_role_allowed(allowed jsonb,actual text)
RETURNS boolean LANGUAGE sql IMMUTABLE AS $$
 SELECT actual='ADMIN' OR coalesce(allowed ? actual,false)
$$;

DO $guard$ DECLARE definition text; updated text; BEGIN
 definition:=pg_get_functiondef('baro_inventory_approval_guard()'::regprocedure);
 updated:=replace(definition,
  'NEW.policy->''config''->''drafterRoles'' ? "orgRole"::text',
  'baro_approval_role_allowed(NEW.policy->''config''->''drafterRoles'',"orgRole"::text)');
 updated:=replace(updated,
  'NEW.policy->''drafterRoles'' ? "orgRole"::text',
  'baro_approval_role_allowed(NEW.policy->''drafterRoles'',"orgRole"::text)');
 IF position('baro_approval_role_allowed' IN updated)=0 THEN
  RAISE EXCEPTION 'inventory drafter role guard not found';
 END IF;
 IF updated<>definition THEN EXECUTE updated; END IF;
END $guard$;
