-- Only an explicitly saved empty line permits immediate submission approval.
-- Retain immutable requests, source/version checks and the deletion receipt.
CREATE OR REPLACE FUNCTION baro_shipping_no_line(policy jsonb,company integer,actor integer)
RETURNS boolean LANGUAGE sql STABLE AS $$
 SELECT coalesce(policy->>'menu'='SHIPPING' AND policy->>'operation'='DELETE'
  AND policy->>'noApprovalRequired'='true' AND policy->>'exemptionReason'='NO_APPROVAL_REQUIRED'
  AND policy->'config'->'stages'='[]'::jsonb AND policy->'resolvedStages'='[]'::jsonb
  AND (policy->'config'->>'revision')::numeric>0
  AND coalesce(policy->>'autoApproved','false')='false'
  AND coalesce(policy->>'highestSelfDeletion','false')='false'
  AND coalesce(policy->>'exempt','false')='false'
  AND EXISTS(SELECT 1 FROM "Employee" e WHERE e.id=actor AND e."orgId"=company AND e.status='ACTIVE'
   AND e."orgRole"::text=policy->>'requestedByRole' AND e."orgRole"::text IN('ADMIN','ACCOUNTANT','OPERATOR')
   AND (e."orgRole"='ADMIN' OR policy->'config'->'drafterRoles' ? e."orgRole"::text))
  AND baro_policy_drafter_matches(company,actor,policy->'config'),false)
$$;
CREATE OR REPLACE FUNCTION baro_shipping_deletion_approval_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_TABLE_NAME='FreightJob' THEN
  IF NOT EXISTS(SELECT 1 FROM "ChangeApprovalRequest" r WHERE r.id=current_setting('baro.change_request_id',true)
   AND r.menu='SHIPPING' AND r.operation='DELETE' AND r.status='APPROVED' AND r."sourceId"=OLD.id
   AND r."sourceVersion"=OLD.version AND r."orgId"=COALESCE(OLD."requestCreatedByOrgId",OLD."orgId")
   AND r."decidedByEmployeeId"::text=current_setting('baro.change_approver',true)
   AND (r."requestedByEmployeeId"<>r."decidedByEmployeeId" OR baro_shipping_no_line(r.policy,r."orgId",r."requestedByEmployeeId")))
  THEN RAISE EXCEPTION 'SHIPPING_APPROVAL_REQUIRED'; END IF;
  RETURN OLD;
 END IF;
 IF NEW.menu<>'SHIPPING' THEN RETURN NEW; END IF;
 IF NEW.operation<>'DELETE' OR NEW."sourceKind"<>'shipping' THEN RAISE EXCEPTION 'SHIPPING_APPROVAL_REQUIRED'; END IF;
 IF NOT baro_shipping_no_line(NEW.policy,NEW."orgId",NEW."requestedByEmployeeId") THEN
  IF COALESCE(NEW.policy->>'autoApproved','false')<>'false' OR COALESCE(NEW.policy->>'highestSelfDeletion','false')<>'false'
   OR COALESCE(NEW.policy->>'noApprovalRequired','false')<>'false' OR COALESCE(NEW.policy->>'exempt','false')<>'false'
   OR COALESCE(jsonb_array_length(NEW.policy->'resolvedStages'),0)=0
   OR EXISTS(SELECT 1 FROM jsonb_array_elements(NEW.policy->'resolvedStages') s WHERE s->>'employeeId'=NEW."requestedByEmployeeId"::text)
  THEN RAISE EXCEPTION 'SHIPPING_APPROVAL_REQUIRED'; END IF;
  IF TG_OP='INSERT' AND (COALESCE(jsonb_array_length(NEW.policy->'config'->'stages'),0)=0
   OR jsonb_array_length(NEW.policy->'config'->'stages')<>jsonb_array_length(NEW.policy->'resolvedStages')
   OR EXISTS(SELECT 1 FROM jsonb_array_elements(NEW.policy->'resolvedStages') WITH ORDINALITY s(value,n)
    WHERE NOT baro_inventory_stage_eligible(NEW."orgId",(s.value->>'employeeId')::integer,NEW.policy->'config'->'stages'->(s.n::integer-1))))
  THEN RAISE EXCEPTION 'SHIPPING_APPROVAL_REQUIRED'; END IF;
 END IF;
 IF TG_OP='INSERT' AND (NOT baro_policy_drafter_matches(NEW."orgId",NEW."requestedByEmployeeId",NEW.policy->'config')
  OR NOT baro_approval_snapshot_matches(NEW."orgId",'SHIPPING','DELETE',NEW.policy->'config')
  OR NOT EXISTS(SELECT 1 FROM "FreightJob" j WHERE j.id=NEW."sourceId" AND j.version=NEW."sourceVersion"
   AND COALESCE(j."requestCreatedByOrgId",j."orgId")=NEW."orgId" AND j.status='DRAFT'
   AND j."receiptStatus" IN ('PENDING','ACCEPTED','REJECTED') AND baro_shipping_unused(j.id)))
 THEN RAISE EXCEPTION 'SHIPPING_DELETE_BLOCKED'; END IF;
 RETURN NEW;
END $$;
-- Child/history deletion must accept the very same immediate approval receipt.
DO $$ DECLARE definition text; BEGIN
 definition:=pg_get_functiondef('baro_shipping_delete_allowed(text)'::regprocedure);
 IF position('baro_shipping_no_line' in definition)=0 THEN
  definition:=replace(definition,'AND r."requestedByEmployeeId"<>e.id)',
   'AND (r."requestedByEmployeeId"<>e.id OR baro_shipping_no_line(r.policy,r."orgId",e.id)))');
  EXECUTE definition;
 END IF;
END $$;
