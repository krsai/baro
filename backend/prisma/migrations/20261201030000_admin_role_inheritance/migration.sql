-- ADMIN can perform a company role's function with the same grade condition.
-- Existing employee assignments, decisions and issued snapshots are untouched.
CREATE OR REPLACE FUNCTION baro_company_role_matches(actual text,required text)
RETURNS boolean LANGUAGE sql IMMUTABLE AS $$
 SELECT coalesce(actual IN ('ADMIN','ACCOUNTANT','OPERATOR','WORKER') AND (actual=required OR actual='ADMIN' AND required IN ('ADMIN','ACCOUNTANT','OPERATOR','WORKER')),false)
$$;

DO $roles$ DECLARE definition text; updated text; BEGIN
 definition:=pg_get_functiondef('baro_inventory_stage_eligible(integer,integer,jsonb)'::regprocedure);
 updated:=replace(definition,'e."orgRole"::text=stage->>''role''',
  'baro_company_role_matches(e."orgRole"::text,stage->>''role'')');
 IF position('baro_company_role_matches' IN updated)=0 THEN RAISE EXCEPTION 'inventory stage role check not found'; END IF;
 IF updated<>definition THEN EXECUTE updated; END IF;

 definition:=pg_get_functiondef('baro_final_drafter_allowed(jsonb,integer,integer)'::regprocedure);
 updated:=replace(definition,'e.status=''ACTIVE'' AND e."orgRole"::text=policy->''finalDrafterStage''->>''role''',
  'e.status=''ACTIVE'' AND baro_company_role_matches(e."orgRole"::text,policy->''finalDrafterStage''->>''role'')');
 -- Inheriting a role must not grant an administrator a lower vacancy grade.
 updated:=replace(updated,'policy->''vacancy''->>''reason''=''NO_ACTIVE_AT_OR_ABOVE'' AND NOT EXISTS',
  'policy->''vacancy''->>''reason''=''NO_ACTIVE_AT_OR_ABOVE'' AND e."orgRole"::text=policy->''finalDrafterStage''->>''role'' AND NOT EXISTS');
 IF position('baro_company_role_matches' IN updated)=0 THEN RAISE EXCEPTION 'final drafter role check not found'; END IF;
 IF updated<>definition THEN EXECUTE updated; END IF;

 definition:=pg_get_functiondef('baro_approval_effective(integer,text,text,boolean)'::regprocedure);
 updated:=replace(definition,
  'SELECT count(*),min(id) INTO n,chosen FROM "Employee" WHERE "orgId"=company AND baro_inventory_stage_eligible(company,id,stage); IF n<>1 THEN chosen:=0; END IF;',
  'SELECT count(*) FILTER (WHERE "orgRole"::text=stage->>''role''),min(id) FILTER (WHERE "orgRole"::text=stage->>''role'') INTO n,chosen FROM "Employee" WHERE "orgId"=company AND baro_inventory_stage_eligible(company,id,stage);
   IF n<>1 THEN SELECT count(*),min(id) INTO n,chosen FROM "Employee" WHERE "orgId"=company AND baro_inventory_stage_eligible(company,id,stage); END IF;
   IF n<>1 THEN chosen:=0; END IF;');
 IF position('FILTER (WHERE "orgRole"::text=stage' IN updated)=0 THEN RAISE EXCEPTION 'work time stage candidate check not found'; END IF;
 IF updated<>definition THEN EXECUTE updated; END IF;
END $roles$;
