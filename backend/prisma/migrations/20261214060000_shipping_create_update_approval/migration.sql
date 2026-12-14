-- Add settings without changing existing transport records or pending decisions.
INSERT INTO "SystemSetting"(key,value,"updatedAt")
SELECT 'APPROVAL_DEFAULT:SHIPPING:'||operation,jsonb_build_object('revision',1,
 'sourceOrgId',coalesce((SELECT (value->>'sourceOrgId')::integer FROM "SystemSetting" WHERE key='APPROVAL_DEFAULT:SHIPPING:DELETE'),
  (SELECT min(id) FROM "Organization" WHERE "isActive"),0),
 'policy',jsonb_build_object('version',2,'synchronized',true,'drafterRoles',jsonb_build_array('ADMIN','OPERATOR','ACCOUNTANT'),
  'drafterScope',jsonb_build_object('role','ALL','gradeId',NULL),'stages','[]'::jsonb)),now()
FROM (VALUES('CREATE'),('UPDATE')) operations(operation) ON CONFLICT(key) DO NOTHING;

ALTER TABLE "ChangeApprovalRequest" DROP CONSTRAINT IF EXISTS "ChangeApprovalRequest_state_check";
ALTER TABLE "ChangeApprovalRequest" ADD CONSTRAINT "ChangeApprovalRequest_state_check" CHECK(
 menu IN ('EXPENSE','BANK_LEDGER','INVOICE','SHIPPING') AND operation IN ('CREATE','UPDATE','DELETE')
 AND (operation='CREATE' AND (menu='BANK_LEDGER' AND "sourceKind"='batch' OR menu='INVOICE' AND "sourceKind"='invoiceDraft'
  OR menu='SHIPPING' AND "sourceKind"='shippingDraft')
  AND num_nonnulls("expenseRequestId","ledgerEntryId","legacyCostId","legacyRecordId","invoiceId")=0
 OR operation<>'CREATE' AND (num_nonnulls("expenseRequestId","ledgerEntryId","legacyCostId","legacyRecordId","invoiceId")=1
  OR menu='SHIPPING' AND "sourceKind"='shipping' AND num_nonnulls("expenseRequestId","ledgerEntryId","legacyCostId","legacyRecordId","invoiceId")=0
   AND "beforeSnapshot"->'shipping'->>'id'="sourceId"
  OR menu='INVOICE' AND "sourceKind"='invoice' AND "invoiceId" IS NULL AND "beforeSnapshot"->'invoice'->>'id'="sourceId"))
 AND length(reason)<=1000 AND (operation<>'DELETE' OR length(trim(reason))>0)
 AND status IN ('PENDING','APPROVED','REJECTED')
 AND (status='PENDING' AND "decidedAt" IS NULL AND "appliedAt" IS NULL AND "decidedByEmployeeId" IS NULL
 OR status='APPROVED' AND "decidedAt" IS NOT NULL AND "appliedAt" IS NOT NULL AND "decidedByEmployeeId" IS NOT NULL
 OR status='REJECTED' AND "decidedAt" IS NOT NULL AND "decidedByEmployeeId" IS NOT NULL AND "appliedAt" IS NULL));

DO $$ DECLARE definition text; BEGIN
 definition:=pg_get_functiondef('baro_change_request_guard()'::regprocedure);
 IF position('NEW.menu<>''SHIPPING''' in definition)=0 THEN
  definition:=replace(definition,'AND NEW.menu<>''INVOICE'' AND','AND NEW.menu<>''INVOICE'' AND NEW.menu<>''SHIPPING'' AND');
  IF position('NEW.menu<>''SHIPPING''' in definition)=0 THEN RAISE EXCEPTION 'shipping registration guard extension missing'; END IF;
  EXECUTE definition;
 END IF;
 definition:=pg_get_functiondef('baro_shipping_no_line(jsonb,integer,integer)'::regprocedure);
 definition:=replace(definition,'policy->>''operation''=''DELETE''','policy->>''operation'' IN (''CREATE'',''UPDATE'',''DELETE'')');
 EXECUTE definition;
END $$;

-- Keep the existing deletion guard for saved historical policies and blockers.
CREATE OR REPLACE FUNCTION baro_shipping_deletion_approval_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_TABLE_NAME='FreightJob' THEN RAISE EXCEPTION 'SHIPPING_APPROVAL_REQUIRED'; END IF;
 IF NEW.menu<>'SHIPPING' THEN RETURN NEW; END IF;
 IF NEW.operation NOT IN ('CREATE','UPDATE','DELETE') OR NEW."sourceKind"<>(CASE WHEN NEW.operation='CREATE' THEN 'shippingDraft' ELSE 'shipping' END)
 THEN RAISE EXCEPTION 'SHIPPING_APPROVAL_REQUIRED'; END IF;
 IF TG_OP<>'INSERT' THEN RETURN NEW; END IF;
 IF NOT baro_policy_drafter_matches(NEW."orgId",NEW."requestedByEmployeeId",NEW.policy->'config')
  OR NOT baro_approval_snapshot_matches(NEW."orgId",'SHIPPING',NEW.operation,NEW.policy->'config')
  OR NOT baro_configured_approval_line_allowed(NEW.policy,NEW."orgId",NEW."requestedByEmployeeId")
 THEN RAISE EXCEPTION 'SHIPPING_APPROVAL_REQUIRED'; END IF;
 IF NEW.operation='CREATE' THEN
  IF NEW.payload->'input'->>'clientKey' IS DISTINCT FROM NEW."sourceId" OR NEW."sourceVersion" IS NOT NULL
   OR coalesce(NEW.payload->>'entry','') NOT IN ('CUSTOMER','FORWARDER')
   OR jsonb_typeof(NEW."beforeSnapshot"->'proposedShipping') IS DISTINCT FROM 'object'
   OR EXISTS(SELECT 1 FROM "FreightJob" j WHERE NEW.payload->>'entry'='FORWARDER' AND j."orgId"=NEW."orgId" AND j."clientKey"=NEW."sourceId"
    OR NEW.payload->>'entry'='CUSTOMER' AND j."requesterOrgId"=NEW."orgId" AND j."clientKey"='shipping:'||NEW."orgId"||':'||NEW."sourceId")
  THEN RAISE EXCEPTION 'CHANGE_INVALID_SOURCE'; END IF;
 ELSE
  PERFORM 1 FROM "FreightJob" j WHERE j.id=NEW."sourceId" AND j.version=NEW."sourceVersion" AND baro_shipping_active(j.id)
   AND (NEW.operation='DELETE' AND coalesce(j."requestCreatedByOrgId",j."orgId")=NEW."orgId" AND baro_shipping_financial_blockers(j.id)='[]'::jsonb
    OR NEW.operation='UPDATE' AND (NEW.payload->>'entry'='FORWARDER' AND j."orgId"=NEW."orgId"
     OR NEW.payload->>'entry'='CUSTOMER' AND (j."requesterOrgId"=NEW."orgId" OR j."orgId"=NEW."orgId") AND j."receiptStatus"='PENDING')) FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'CHANGE_SOURCE_CHANGED'; END IF;
 END IF;
 RETURN NEW;
END $$;

CREATE OR REPLACE FUNCTION baro_shipping_deletion_applied_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE r "ChangeApprovalRequest"; job "FreightJob";
BEGIN
 SELECT * INTO r FROM "ChangeApprovalRequest" WHERE id=NEW.id;
 IF r.menu<>'SHIPPING' OR r.status<>'APPROVED' THEN RETURN NULL; END IF;
 IF r.operation='DELETE' THEN
  IF r.result->>'deleted' IS DISTINCT FROM 'true' OR r.result->>'id' IS DISTINCT FROM r."sourceId"
   OR NOT EXISTS(SELECT 1 FROM "ShippingJobDeletion" d WHERE d."jobId"=r."sourceId" AND d."requestId"=r.id
    AND d."requestOrgId"=r."orgId" AND d."sourceVersion"=r."sourceVersion") THEN RAISE EXCEPTION 'CHANGE_NOT_APPLIED'; END IF;
 ELSE
  SELECT * INTO job FROM "FreightJob" WHERE id=r.result->>'id' AND baro_shipping_active(id);
  IF NOT FOUND OR coalesce(r.payload->>'entry','') NOT IN ('CUSTOMER','FORWARDER') OR r.payload->>'entry'='FORWARDER' AND job."orgId"<>r."orgId"
   OR r.payload->>'entry'='CUSTOMER' AND (job."requesterOrgId" IS DISTINCT FROM r."orgId" AND (r.operation='CREATE' OR job."orgId"<>r."orgId"))
   OR r.operation='CREATE' AND (job."clientKey" IS DISTINCT FROM (CASE WHEN r.payload->>'entry'='CUSTOMER'
    THEN 'shipping:'||r."orgId"||':'||r."sourceId" ELSE r."sourceId" END)
    OR job."requestCreatedByOrgId" IS NOT NULL AND job."requestCreatedByOrgId"<>r."orgId"
    OR r.payload->>'entry'='FORWARDER' AND job."createdByEmployeeId" IS DISTINCT FROM r."requestedByEmployeeId"
    OR r.payload->>'entry'='CUSTOMER' AND (job."requestCreatedByEmployeeId" IS DISTINCT FROM r."requestedByEmployeeId"
     OR job."orgId" IS DISTINCT FROM (r.payload->'input'->>'forwarderOrgId')::integer))
   OR r.operation='UPDATE' AND (job.id<>r."sourceId" OR job.version<>r."sourceVersion"+1)
  THEN RAISE EXCEPTION 'CHANGE_NOT_APPLIED'; END IF;
 END IF;
 RETURN NULL;
END $$;

CREATE OR REPLACE FUNCTION baro_shipping_write_approval_ready() RETURNS boolean LANGUAGE sql STABLE AS $$
 SELECT position('shippingDraft' in pg_get_functiondef('baro_shipping_deletion_approval_guard()'::regprocedure))>0
  AND position('NEW.menu<>''SHIPPING''' in pg_get_functiondef('baro_change_request_guard()'::regprocedure))>0
$$;
