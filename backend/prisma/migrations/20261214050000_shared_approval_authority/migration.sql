-- New requests use configured role/grade authority for every operation.
-- Existing requests, decisions, settings and document snapshots are untouched.
CREATE OR REPLACE FUNCTION baro_configured_stage_authority(company integer,actor integer,stage jsonb,vacancy jsonb DEFAULT NULL)
RETURNS boolean LANGUAGE sql STABLE AS $$
 SELECT coalesce(EXISTS(
  SELECT 1 FROM "Employee" e
  LEFT JOIN "EmployeeGrade" own ON own.id=e."gradeId" AND own."orgId"=company
  LEFT JOIN "EmployeeGradeSet" gs ON gs.id=own."setId" AND gs."orgId"=company
  LEFT JOIN "EmployeeGrade" required ON required.id=(stage->>'gradeId')::integer AND required."orgId"=company
  LEFT JOIN "EmployeeGradeSet" rs ON rs.id=required."setId" AND rs."orgId"=company
  WHERE e.id=actor AND e."orgId"=company AND e.status='ACTIVE' AND NOT e."approvalExcluded"
   AND NOT baro_approval_payroll_excluded(company,actor)
   AND baro_company_role_matches(e."orgRole"::text,stage->>'role')
   AND (stage->>'gradeId' IS NULL OR own."isActive" AND gs."isActive" AND required."isActive" AND rs."isActive"
    AND own."setId"=required."setId" AND (own."sortOrder">=required."sortOrder" OR
     vacancy->>'reason'='NO_ACTIVE_AT_OR_ABOVE' AND e."orgRole"::text=stage->>'role'
     AND NOT EXISTS(SELECT 1 FROM "Employee" other JOIN "EmployeeGrade" g ON g.id=other."gradeId"
      JOIN "EmployeeGradeSet" s ON s.id=g."setId"
      WHERE other."orgId"=company AND other.status='ACTIVE' AND NOT other."approvalExcluded"
       AND NOT baro_approval_payroll_excluded(company,other.id) AND g."isActive" AND s."isActive"
       AND g."setId"=own."setId" AND baro_company_role_matches(other."orgRole"::text,stage->>'role')
       AND (g."sortOrder">=required."sortOrder" OR other."orgRole"::text=stage->>'role' AND g."sortOrder">own."sortOrder"))))
 ),false)
$$;

CREATE OR REPLACE FUNCTION baro_final_drafter_allowed(policy jsonb,company integer,actor integer)
RETURNS boolean LANGUAGE sql STABLE AS $$
 SELECT coalesce(policy->>'exemptionReason'='FINAL_DRAFTER' AND policy->>'autoApproved'='true'
  AND policy->>'drafterId'=actor::text AND jsonb_array_length(policy->'resolvedStages')=1
  AND policy->'resolvedStages'->0->>'employeeId'=actor::text
  AND baro_configured_stage_authority(company,actor,policy->'finalDrafterStage',policy->'vacancy')
  AND (policy->'finalDrafterStage'=policy->'config'->'registrationStages'->-1
   OR policy->'finalDrafterStage'=policy->'config'->'stages'->-1
   OR EXISTS(SELECT 1 FROM jsonb_array_elements(coalesce(policy->'config'->'rules','[]'::jsonb)) rule
    WHERE policy->'ruleIds' @> jsonb_build_array(rule->>'id') AND policy->'finalDrafterStage'=rule->'stages'->-1)),false)
$$;

CREATE OR REPLACE FUNCTION baro_configured_approval_line_allowed(policy jsonb,company integer,actor integer)
RETURNS boolean LANGUAGE plpgsql STABLE AS $$
DECLARE configured jsonb:=policy->'config'->'stages'; stage jsonb; resolved jsonb; idx integer; position integer:=0;
BEGIN
 IF jsonb_typeof(configured) IS DISTINCT FROM 'array' THEN RETURN false; END IF;
 IF policy->>'autoApproved'='true' THEN RETURN baro_final_drafter_allowed(policy,company,actor); END IF;
 IF jsonb_array_length(configured)=0 THEN RETURN baro_shipping_no_line(policy,company,actor); END IF;
 IF coalesce(policy->>'noApprovalRequired','false')<>'false' OR coalesce(policy->>'exempt','false')<>'false'
  OR coalesce(policy->>'highestSelfDeletion','false')<>'false' THEN RETURN false; END IF;
 FOR idx IN 0..jsonb_array_length(configured)-1 LOOP
  stage:=configured->idx;
  IF coalesce(policy->'skipped','[]'::jsonb) ? ('step'||(idx+1)) THEN
   IF idx=jsonb_array_length(configured)-1 OR NOT (
    baro_configured_stage_authority(company,actor,stage)
    OR baro_configured_stage_authority(company,(policy->'resolvedStages'->-1->>'employeeId')::integer,stage,
     CASE WHEN stage->>'role'=configured->-1->>'role' THEN policy->'vacancy' ELSE NULL END)
     AND (stage->>'role'=configured->-1->>'role' OR policy->'resolvedStages'->-1->>'role'='ADMIN')
     AND NOT EXISTS(SELECT 1 FROM "Employee" other WHERE other."orgId"=company
      AND other.id<>actor AND other.id<>(policy->'resolvedStages'->-1->>'employeeId')::integer
      AND NOT EXISTS(SELECT 1 FROM jsonb_array_elements(policy->'resolvedStages') WITH ORDINALITY prior(value,n)
       WHERE prior.n<=position AND prior.value->>'employeeId'=other.id::text)
      AND baro_configured_stage_authority(company,other.id,stage))
   ) THEN RETURN false; END IF;
   CONTINUE;
  END IF;
  resolved:=policy->'resolvedStages'->position;
  IF resolved IS NULL OR resolved->>'employeeId'=actor::text
   OR NOT baro_configured_stage_authority(company,(resolved->>'employeeId')::integer,stage,
    CASE WHEN idx=jsonb_array_length(configured)-1 THEN policy->'vacancy' ELSE NULL END)
  THEN RETURN false; END IF;
  position:=position+1;
 END LOOP;
 RETURN position>0 AND position=jsonb_array_length(policy->'resolvedStages');
END $$;

CREATE OR REPLACE FUNCTION baro_shipping_deletion_approval_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_TABLE_NAME='FreightJob' THEN RAISE EXCEPTION 'SHIPPING_APPROVAL_REQUIRED'; END IF;
 IF NEW.menu<>'SHIPPING' THEN RETURN NEW; END IF;
 IF NEW.operation<>'DELETE' OR NEW."sourceKind"<>'shipping' THEN RAISE EXCEPTION 'SHIPPING_APPROVAL_REQUIRED'; END IF;
 IF TG_OP<>'INSERT' THEN RETURN NEW; END IF;
 IF NOT baro_policy_drafter_matches(NEW."orgId",NEW."requestedByEmployeeId",NEW.policy->'config')
  OR NOT baro_approval_snapshot_matches(NEW."orgId",'SHIPPING','DELETE',NEW.policy->'config')
  OR NOT baro_configured_approval_line_allowed(NEW.policy,NEW."orgId",NEW."requestedByEmployeeId")
 THEN RAISE EXCEPTION 'SHIPPING_APPROVAL_REQUIRED'; END IF;
 PERFORM 1 FROM "FreightJob" j WHERE j.id=NEW."sourceId" AND j.version=NEW."sourceVersion"
  AND coalesce(j."requestCreatedByOrgId",j."orgId")=NEW."orgId" AND baro_shipping_active(j.id)
  AND baro_shipping_financial_blockers(j.id)='[]'::jsonb FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'SHIPPING_DELETE_BLOCKED'; END IF;
 RETURN NEW;
END $$;

CREATE OR REPLACE FUNCTION baro_shipping_archive_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE job "FreightJob"; receipt "ChangeApprovalRequest";
BEGIN
 IF TG_OP<>'INSERT' THEN RAISE EXCEPTION 'SHIPPING_DELETION_IMMUTABLE'; END IF;
 SELECT * INTO job FROM "FreightJob" WHERE id=NEW."jobId" FOR UPDATE;
 IF NOT FOUND OR job."orgId"<>NEW."orgId" OR job.version<>NEW."sourceVersion"
  OR coalesce(job."requestCreatedByOrgId",job."orgId")<>NEW."requestOrgId"
  OR baro_shipping_financial_blockers(job.id)<>'[]'::jsonb THEN RAISE EXCEPTION 'SHIPPING_DELETE_BLOCKED'; END IF;
 SELECT * INTO receipt FROM "ChangeApprovalRequest" WHERE id=NEW."requestId" AND id=current_setting('baro.change_request_id',true)
  AND "orgId"=NEW."requestOrgId" AND menu='SHIPPING' AND operation='DELETE' AND "sourceKind"='shipping'
  AND "sourceId"=job.id AND "sourceVersion"=job.version AND status='APPROVED'
  AND "decidedByEmployeeId"=NEW."deletedByEmployeeId"
  AND "decidedByEmployeeId"::text=current_setting('baro.change_approver',true);
 IF NOT FOUND OR NOT EXISTS(SELECT 1 FROM "Employee" e WHERE e.id=NEW."deletedByEmployeeId"
  AND e."orgId"=NEW."requestOrgId" AND e.status='ACTIVE' AND NOT e."approvalExcluded"
  AND NOT baro_approval_payroll_excluded(e."orgId",e.id))
  OR (receipt."requestedByEmployeeId"=receipt."decidedByEmployeeId"
   AND NOT (baro_final_drafter_allowed(receipt.policy,receipt."orgId",receipt."requestedByEmployeeId")
    OR baro_shipping_no_line(receipt.policy,receipt."orgId",receipt."requestedByEmployeeId")))
  OR receipt.policy->>'shippingAdminApprovalRequired'='true' AND NOT EXISTS(
   SELECT 1 FROM "Employee" e WHERE e.id=NEW."deletedByEmployeeId" AND e."orgRole"='ADMIN'
    AND e.id<>receipt."requestedByEmployeeId")
 THEN RAISE EXCEPTION 'SHIPPING_APPROVAL_REQUIRED'; END IF;
 SELECT coalesce(jsonb_agg(to_jsonb(b) ORDER BY b.id),'[]'::jsonb) INTO NEW."billSnapshots" FROM "FreightBill" b
 WHERE b."orgId"=job."orgId" AND (b."jobId"=job.id OR EXISTS(SELECT 1 FROM "FreightJobMaster" l
  WHERE l."jobId"=job.id AND l."masterBillId"=b.id AND l."orgId"=job."orgId" AND l."deletedAt" IS NULL));
 RETURN NEW;
END $$;
