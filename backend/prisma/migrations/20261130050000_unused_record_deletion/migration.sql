-- Ordinary records are unused-only. Domain approval/void workflows keep their
-- own existing DB guards; there is no global bypass flag or force-delete mode.
CREATE TABLE IF NOT EXISTS "RecordUsage" (
 "tableName" text NOT NULL, "recordKey" jsonb NOT NULL,
 "sourceTable" text NOT NULL, "recordedAt" timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY("tableName","recordKey")
);
CREATE OR REPLACE FUNCTION baro_delete_tables() RETURNS text[] LANGUAGE sql IMMUTABLE AS $$
 SELECT ARRAY['Organization','OrgRelationship','Employee','EmployeeGrade','AttrRole','AttrColor','AttrCategory','AttrProcess',
 'ProcessMasterOption','PartnerRole','SettingServiceDefault','OutsourcingServiceType','SettingTransactionCodeDefault',
 'TransactionCodeBase','TransactionCode','ExpenseUnit','CodeItemType','Style','StyleProcess','StyleProcessStandard',
 'WorkOrder','WorkOrderItem','AssignmentCard','AssignmentPlan','WorkLog','WorkRecord','OutsourcedWorkRecord',
 'PayrollSnapshot','InventoryVariant','MaterialItem','Warehouse','InvoiceDraft','ShippingPort','ShippingPreset','FreightBill',
 'ExpenseRequest','PartnerTransactionCost','AttendanceEntry','SalaryItemRate','OrganizationHoliday','CustomerSalesPrice','CustomerSalesPriceList'];
$$;
CREATE OR REPLACE FUNCTION baro_delete_owned(parent text,child text) RETURNS boolean LANGUAGE sql IMMUTABLE AS $$
 SELECT (parent,child) IN (
 ('Organization','OrganizationOutsourcingServiceType'),('Organization','PartnerClassification'),('Organization','OrganizationBankAccount'),
 ('PartnerClassification','PartnerClassificationIndustry'),
 ('SettingServiceDefault','OutsourcingServiceType'),('SettingServiceDefault','SettingTransactionCodeDefault'),
 ('SettingServiceDefault','TransactionCodeBase'),('SettingServiceDefault','AccountingCodeIndustry'),('OutsourcingServiceType','TransactionCode'),
 ('SettingTransactionCodeDefault','TransactionCode'),('TransactionCodeBase','TransactionCode'),('TransactionCodeBase','SettingTransactionCodeDefault'),
 ('TransactionCodeBase','AccountingCodeIndustry'),('ProcessMasterOption','ProcessMasterOptionRelation'),
 ('Style','StyleProcess'),('Style','StyleProcessVersion'),('Style','CustomerSalesPriceList'),('StyleProcess','StyleProcessStandard'),('StyleProcess','StyleProcessComponent'),
 ('CustomerSalesPriceList','CustomerSalesPrice'),('WorkOrder','WorkOrderItem'),('WorkOrder','AssignmentCard'),
 ('WorkLog','WorkRecord'),('WorkLog','OutsourcedWorkRecord'),('WorkLog','WorkLogWorkerReview'),
 ('InvoiceDraft','InvoiceDraftLine'),('InvoiceDraft','InvoiceDraftOrder'),
 ('AssignmentPlan','AssignmentProgressSync'),
 ('ExpenseRequest','PartnerTransactionCost'),('ExpenseRequest','ExpenseRequestApprovalStep'),('ExpenseRequest','ExpenseRequestAudit'),
 ('ExpenseRequest','ExpenseApprovalDecision'),('ExpenseRequest','ExpenseDeletionRequest'),('ExpenseRequest','ChangeApprovalRequest'),
 ('ExpenseRequest','ExpensePaymentSchedule'),('ExpenseRequest','EvidenceAttachmentLink'),('ChangeApprovalRequest','ChangeApprovalDecision'),
 ('PartnerTransactionCost','ExpenseCostProcess'),('PartnerTransactionCost','ExpenseItemReference'),('PartnerTransactionCost','ExpensePaymentSchedule'));
$$;
CREATE OR REPLACE FUNCTION baro_delete_key(target regclass,value jsonb) RETURNS jsonb LANGUAGE sql STABLE AS $$
 SELECT coalesce(jsonb_object_agg(a.attname,value->a.attname),'{}'::jsonb)
 FROM pg_index i CROSS JOIN LATERAL unnest(i.indkey) k(num)
 JOIN pg_attribute a ON a.attrelid=i.indrelid AND a.attnum=k.num
 WHERE i.indrelid=target AND i.indisprimary;
$$;
CREATE OR REPLACE FUNCTION baro_delete_self_used(kind text,value jsonb) RETURNS boolean LANGUAGE sql IMMUTABLE AS $$
 SELECT CASE kind
 WHEN 'AssignmentPlan' THEN coalesce((value->>'isCompleted')::boolean,false) OR
  coalesce((value->>'qcPassedTotal')::numeric,0)>0 OR
  value->>'completedAt' IS NOT NULL OR value->>'productionCompletedAt' IS NOT NULL OR value->>'closedAt' IS NOT NULL
 WHEN 'WorkOrder' THEN value->>'confirmationStatus'='CONFIRMED' OR value->>'status' NOT IN ('EDITING','ORDER_RECEIVED') OR value->>'invoiceFinalLockedAt' IS NOT NULL
 WHEN 'PayrollSnapshot' THEN NOT coalesce((value->>'isProvisional')::boolean,false)
 ELSE false END;
$$;
CREATE OR REPLACE FUNCTION baro_record_delete_usage(target regclass,value jsonb,visited text[] DEFAULT '{}') RETURNS boolean LANGUAGE plpgsql AS $$
DECLARE fk record; child record; found boolean; identity jsonb; kind text; tag text;
BEGIN
 SELECT relname INTO kind FROM pg_class WHERE oid=target;
 identity:=baro_delete_key(target,value);tag:=kind||':'||identity::text;
 IF tag=ANY(visited) THEN RETURN false; END IF;
 IF baro_delete_self_used(kind,value) OR EXISTS(SELECT 1 FROM "RecordUsage" WHERE "tableName"=kind AND "recordKey"=identity) THEN RETURN true; END IF;
 IF kind='FreightBill' AND EXISTS(SELECT 1 FROM "FreightDocument" WHERE "orgId"=(value->>'orgId')::integer AND (snapshot->'source'->'bill'->>'id'=value->>'id' OR snapshot->'source'->'master'->>'id'=value->>'id')) THEN RETURN true; END IF;
 IF kind IN ('WorkLog','AttendanceEntry') AND EXISTS(SELECT 1 FROM "PayrollSnapshot" WHERE "orgId"=(value->>'orgId')::integer AND "factoryId"=(value->>'factoryId')::integer AND month=left(value->>'workDate',7) AND "lockedAt">=(value->>'createdAt')::timestamp) THEN RETURN true; END IF;
 IF kind='OrganizationHoliday' AND EXISTS(SELECT 1 FROM "PayrollSnapshot" WHERE "orgId"=(value->>'orgId')::integer AND month=left(value->>'holidayDate',7) AND "lockedAt">=(value->>'createdAt')::timestamp) THEN RETURN true;END IF;
 IF kind IN ('WorkRecord','OutsourcedWorkRecord') AND EXISTS(SELECT 1 FROM "WorkLog" l WHERE l.id=(value->>'workLogId')::integer AND l."orgId"=(value->>'orgId')::integer AND
  (EXISTS(SELECT 1 FROM "RecordUsage" u WHERE u."tableName"='WorkLog' AND u."recordKey"=jsonb_build_object('id',l.id)) OR EXISTS(SELECT 1 FROM "PayrollSnapshot" p WHERE p."orgId"=l."orgId" AND p."factoryId"=l."factoryId" AND p.month=left(l."workDate",7)))) THEN RETURN true; END IF;
 FOR fk IN
  SELECT f.conrelid,n.nspname,c.relname,
   string_agg(format('c.%I=($1->>%L)::%s',a.attname,b.attname,format_type(a.atttypid,a.atttypmod)),' AND ' ORDER BY k.ordinality) AS predicate
  FROM pg_constraint f JOIN pg_class c ON c.oid=f.conrelid JOIN pg_namespace n ON n.oid=c.relnamespace
  CROSS JOIN LATERAL unnest(f.conkey,f.confkey) WITH ORDINALITY k(src,dst,ordinality)
  JOIN pg_attribute a ON a.attrelid=f.conrelid AND a.attnum=k.src
  JOIN pg_attribute b ON b.attrelid=f.confrelid AND b.attnum=k.dst
  WHERE f.contype='f' AND f.confrelid=target GROUP BY f.oid,f.conrelid,n.nspname,c.relname
 LOOP
  IF baro_delete_owned(kind,fk.relname) THEN
   -- Lock owned children before looking through them, including SetNull edges.
   FOR child IN EXECUTE format('SELECT to_jsonb(c) AS value FROM %I.%I c WHERE %s FOR UPDATE',fk.nspname,fk.relname,fk.predicate) USING value LOOP
    IF baro_record_delete_usage(fk.conrelid,child.value,visited||tag) THEN RETURN true; END IF;
   END LOOP;
  ELSE
   EXECUTE format('SELECT EXISTS(SELECT 1 FROM %I.%I c WHERE %s)',fk.nspname,fk.relname,fk.predicate) INTO found USING value;
   IF found THEN RETURN true; END IF;
  END IF;
 END LOOP;
 RETURN false;
END $$;
CREATE OR REPLACE FUNCTION baro_assert_unused_record(kind text,record_id text,company integer DEFAULT NULL) RETURNS boolean LANGUAGE plpgsql AS $$
DECLARE target regclass; value jsonb;
BEGIN
 IF NOT kind=ANY(baro_delete_tables()) THEN RAISE EXCEPTION 'DELETE_POLICY_UNDECLARED'; END IF;
 target:=to_regclass(format('public.%I',kind));
 IF target IS NULL THEN RAISE EXCEPTION 'DELETE_POLICY_SCHEMA_MISSING'; END IF;
 EXECUTE format('SELECT to_jsonb(p) FROM %s p WHERE %I::text=$1 FOR UPDATE',target,CASE WHEN kind='ShippingPort' THEN 'code' ELSE 'id' END) INTO value USING record_id;
 IF value IS NULL THEN RETURN true; END IF;
 IF company IS NOT NULL AND coalesce(value->>'orgId',value->>'ownerOrgId',value->>'sellerOrgId') IS DISTINCT FROM company::text THEN RAISE EXCEPTION 'DELETE_POLICY_SCOPE'; END IF;
 IF baro_record_delete_usage(target,value) THEN RAISE EXCEPTION 'RECORD_DELETE_IN_USE' USING ERRCODE='P0001'; END IF;
 RETURN true;
END $$;
CREATE OR REPLACE FUNCTION baro_unused_delete_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP='UPDATE' AND NOT (to_jsonb(OLD)->>'deletedAt' IS NULL AND to_jsonb(NEW)->>'deletedAt' IS NOT NULL) THEN RETURN NEW; END IF;
 IF TG_OP='UPDATE' THEN
  PERFORM baro_assert_unused_record(TG_TABLE_NAME,coalesce(to_jsonb(OLD)->>'id',to_jsonb(OLD)->>'code'),NULL);
  RETURN NEW;
 END IF;
 IF baro_record_delete_usage(TG_RELID,to_jsonb(OLD)) THEN RAISE EXCEPTION 'RECORD_DELETE_IN_USE'; END IF;
 IF TG_OP='DELETE' THEN RETURN OLD; END IF;RETURN NEW;
END $$;
CREATE OR REPLACE FUNCTION baro_record_usage_track() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE fk record; value jsonb; old_value jsonb; parent record; identity jsonb; price_source jsonb;
BEGIN
 value:=to_jsonb(NEW);IF TG_OP='UPDATE' THEN old_value:=to_jsonb(OLD);END IF;
 -- Receipt of a real business reference survives later unlinking and cancellation.
 FOR fk IN
  SELECT f.confrelid,c.relname,
   array_agg(a.attname ORDER BY k.ordinality) AS cols,
   string_agg(format('p.%I=($1->>%L)::%s',b.attname,a.attname,format_type(b.atttypid,b.atttypmod)),' AND ' ORDER BY k.ordinality) AS predicate
  FROM pg_constraint f JOIN pg_class c ON c.oid=f.confrelid
  CROSS JOIN LATERAL unnest(f.conkey,f.confkey) WITH ORDINALITY k(src,dst,ordinality)
  JOIN pg_attribute a ON a.attrelid=f.conrelid AND a.attnum=k.src
  JOIN pg_attribute b ON b.attrelid=f.confrelid AND b.attnum=k.dst
  WHERE f.contype='f' AND f.conrelid=TG_RELID AND c.relname=ANY(baro_delete_tables())
  GROUP BY f.oid,f.confrelid,c.relname
 LOOP
  IF baro_delete_owned(fk.relname,TG_TABLE_NAME) THEN CONTINUE; END IF;
  IF TG_OP='UPDATE' AND NOT EXISTS(SELECT 1 FROM unnest(fk.cols) col WHERE value->col IS DISTINCT FROM old_value->col) THEN CONTINUE; END IF;
  FOR parent IN EXECUTE format('SELECT to_jsonb(p) AS value FROM %s p WHERE %s FOR KEY SHARE',fk.confrelid::regclass,fk.predicate) USING value LOOP
   IF parent.value->>'deletedAt' IS NOT NULL THEN RAISE EXCEPTION 'RECORD_DELETE_IN_USE';END IF;
   identity:=baro_delete_key(fk.confrelid,parent.value);
   INSERT INTO "RecordUsage"("tableName","recordKey","sourceTable") VALUES(fk.relname,identity,TG_TABLE_NAME) ON CONFLICT DO NOTHING;
  END LOOP;
 END LOOP;
 IF TG_TABLE_NAME=ANY(baro_delete_tables()) AND baro_delete_self_used(TG_TABLE_NAME,value) THEN
  INSERT INTO "RecordUsage"("tableName","recordKey","sourceTable") VALUES(TG_TABLE_NAME,baro_delete_key(TG_RELID,value),'CONFIRMED') ON CONFLICT DO NOTHING;
 END IF;
 -- InvoiceLine.priceId is an explicit stored source ID, even in installations
 -- predating its FK. Never infer a price source from a name or amount.
 IF TG_TABLE_NAME='InvoiceLine' AND value->>'priceId' IS NOT NULL AND (TG_OP='INSERT' OR value->'priceId' IS DISTINCT FROM old_value->'priceId') THEN
  SELECT to_jsonb(p) INTO price_source FROM "CustomerSalesPrice" p JOIN "CustomerSalesPriceList" l ON l.id=p."salesPriceListId" JOIN "Invoice" i ON i.id=NEW."invoiceId"
   WHERE p.id=NEW."priceId" AND l."manufacturerOrgId"=i."sellerOrgId" AND l."brandOrgId"=i."buyerOrgId" FOR KEY SHARE OF p;
  IF NOT FOUND THEN RAISE EXCEPTION 'INVOICE_SOURCE_CHANGED';END IF;
  INSERT INTO "RecordUsage"("tableName","recordKey","sourceTable") VALUES('CustomerSalesPrice',baro_delete_key('"CustomerSalesPrice"'::regclass,price_source),'InvoiceLine') ON CONFLICT DO NOTHING;
 END IF;
 IF TG_TABLE_NAME='PayrollSnapshot' AND (TG_OP='INSERT' OR (value->'data',value->'lockedAt') IS DISTINCT FROM (old_value->'data',old_value->'lockedAt')) THEN
  FOR parent IN SELECT 'WorkLog' AS kind,to_jsonb(l) AS value FROM "WorkLog" l WHERE l."orgId"=NEW."orgId" AND l."factoryId"=NEW."factoryId" AND left(l."workDate",7)=NEW.month LOOP
   INSERT INTO "RecordUsage"("tableName","recordKey","sourceTable") VALUES(parent.kind,baro_delete_key('"WorkLog"'::regclass,parent.value),'PayrollSnapshot') ON CONFLICT DO NOTHING;
  END LOOP;
  FOR parent IN SELECT to_jsonb(a) AS value FROM "AttendanceEntry" a WHERE a."orgId"=NEW."orgId" AND a."factoryId"=NEW."factoryId" AND left(a."workDate",7)=NEW.month LOOP
   INSERT INTO "RecordUsage"("tableName","recordKey","sourceTable") VALUES('AttendanceEntry',baro_delete_key('"AttendanceEntry"'::regclass,parent.value),'PayrollSnapshot') ON CONFLICT DO NOTHING;
  END LOOP;
  FOR parent IN SELECT to_jsonb(h) AS value FROM "OrganizationHoliday" h WHERE h."orgId"=NEW."orgId" AND left(h."holidayDate",7)=NEW.month LOOP
   INSERT INTO "RecordUsage"("tableName","recordKey","sourceTable") VALUES('OrganizationHoliday',baro_delete_key('"OrganizationHoliday"'::regclass,parent.value),'PayrollSnapshot') ON CONFLICT DO NOTHING;
  END LOOP;
 END IF;
 IF (TG_TABLE_NAME='PayrollSnapshot' AND (TG_OP='INSERT' OR (value->'data',value->'lockedAt') IS DISTINCT FROM (old_value->'data',old_value->'lockedAt'))) OR
    (TG_TABLE_NAME='SalarySystemVersion' AND (TG_OP='INSERT' OR value->'snapshot' IS DISTINCT FROM old_value->'snapshot')) THEN
  FOR parent IN SELECT to_jsonb(r) AS value FROM "SalaryItemRate" r WHERE r."orgId"=(value->>'orgId')::integer AND r."factoryId"=(value->>'factoryId')::integer AND
   (TG_TABLE_NAME='SalarySystemVersion' AND value->'snapshot'->'rates' @> jsonb_build_array(jsonb_build_object('id',r.id)) OR
    TG_TABLE_NAME='PayrollSnapshot' AND EXISTS(SELECT 1 FROM jsonb_array_elements(CASE WHEN jsonb_typeof(value->'data')='array' THEN value->'data' ELSE '[]'::jsonb END) e WHERE e->>'gradeId'=r."gradeId"::text AND e->>'payType'=r."payType" AND
     (e->>'salarySystemVersionId' IS NULL OR EXISTS(SELECT 1 FROM "SalarySystemVersion" v WHERE v.id::text=e->>'salarySystemVersionId' AND v."orgId"=r."orgId" AND v."factoryId"=r."factoryId" AND v.snapshot->'rates' @> jsonb_build_array(jsonb_build_object('id',r.id)))))) LOOP
   INSERT INTO "RecordUsage"("tableName","recordKey","sourceTable") VALUES('SalaryItemRate',baro_delete_key('"SalaryItemRate"'::regclass,parent.value),TG_TABLE_NAME) ON CONFLICT DO NOTHING;
  END LOOP;
 END IF;

 RETURN NEW;
END $$;

-- Receipt is not operational use. No reject/unlock step is needed to delete an
-- unused DRAFT shipment. Source ownership and real downstream history still apply.
CREATE OR REPLACE FUNCTION baro_shipping_unused(job_id text) RETURNS boolean LANGUAGE sql STABLE AS $$
 SELECT NOT baro_shipping_has_dependents(job_id)
 AND NOT EXISTS(SELECT 1 FROM "FreightAudit" a WHERE a."sourceId"=job_id AND a.entity IN ('jobs','progress') AND
  (coalesce(a."before"->>'status','DRAFT')<>'DRAFT' OR coalesce(a."after"->>'status','DRAFT')<>'DRAFT' OR a."after"->'data'->'operations'->'tasks' IS NOT NULL AND a."after"->'data'->'operations'->'tasks'<>'[]'::jsonb))
 AND NOT EXISTS(SELECT 1 FROM "ShippingRequestEvent" WHERE "jobId"=job_id AND action='PUBLISHED');
$$;
CREATE OR REPLACE FUNCTION baro_shipping_delete_allowed(job_id text) RETURNS boolean LANGUAGE sql STABLE AS $$
 SELECT EXISTS(SELECT 1 FROM "FreightJob" j JOIN "Employee" e ON e.id=NULLIF(current_setting('baro.shipping_actor_id',true),'')::integer
 AND e."orgId"=COALESCE(j."requestCreatedByOrgId",j."orgId") JOIN "Organization" o ON o.id=e."orgId" AND o."isActive"
 WHERE j.id=job_id AND j."receiptStatus" IN ('PENDING','ACCEPTED','REJECTED') AND j.status='DRAFT'
 AND e.status::text='ACTIVE' AND e."orgRole"::text IN ('ADMIN','OPERATOR','ACCOUNTANT')
 AND e."orgId"=NULLIF(current_setting('baro.shipping_actor_org',true),'')::integer
 AND j.version=NULLIF(current_setting('baro.shipping_delete_version',true),'')::integer
 AND j.id=NULLIF(current_setting('baro.shipping_delete_job',true),'') AND baro_shipping_unused(j.id));
$$;
ALTER TABLE "ShippingRequestEvent" ALTER COLUMN "jobId" DROP NOT NULL;
ALTER TABLE "ShippingRequestEvent" ADD COLUMN IF NOT EXISTS "sourceJobId" text;
CREATE OR REPLACE FUNCTION baro_shipping_event_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP='DELETE' AND EXISTS(SELECT 1 FROM "FreightJob" WHERE id=OLD."jobId" AND "receiptStatus"='REJECTED') AND baro_shipping_delete_allowed(OLD."jobId") THEN RETURN OLD;END IF;
 IF TG_OP='UPDATE' AND OLD."jobId" IS NOT NULL AND NEW."jobId" IS NULL AND NEW."sourceJobId"=coalesce(OLD."sourceJobId",OLD."jobId")
  AND (to_jsonb(NEW)-ARRAY['jobId','sourceJobId'])=(to_jsonb(OLD)-ARRAY['jobId','sourceJobId']) AND baro_shipping_delete_allowed(OLD."jobId") THEN RETURN NEW;END IF;
 IF TG_OP<>'INSERT' THEN RAISE EXCEPTION 'SHIPPING_HISTORY_IMMUTABLE';END IF;
 NEW."sourceJobId":=NEW."jobId";
 IF NOT EXISTS(SELECT 1 FROM "FreightJob" j JOIN "Employee" e ON e.id=NEW."actorId" AND e."orgId"=NEW."actorOrgId" AND e.status::text='ACTIVE'
 WHERE j.id=NEW."jobId" AND j."orgId"=NEW."orgId" AND j.version=NEW.version AND NEW."actorOrgId" IN(j."orgId",j."requesterOrgId")) THEN RAISE EXCEPTION 'SHIPPING_ACTOR_REQUIRED';END IF;
 RETURN NEW;
END $$;
CREATE OR REPLACE FUNCTION baro_record_usage_immutable() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION 'RECORD_USAGE_IMMUTABLE';END $$;
CREATE OR REPLACE FUNCTION baro_freight_audit_delete_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF NOT EXISTS(SELECT 1 FROM "FreightJob" WHERE id=OLD."sourceId" AND "orgId"=OLD."orgId" AND "receiptStatus"='REJECTED') OR NOT baro_shipping_delete_allowed(OLD."sourceId") THEN RAISE EXCEPTION 'FREIGHT_HISTORY_IMMUTABLE';END IF;
 RETURN OLD;
END $$;
DROP TRIGGER IF EXISTS "FreightAudit_retain_unused_delete_guard" ON "FreightAudit";
CREATE TRIGGER "FreightAudit_retain_unused_delete_guard" BEFORE DELETE ON "FreightAudit" FOR EACH ROW EXECUTE FUNCTION baro_freight_audit_delete_guard();
DROP TRIGGER IF EXISTS "RecordUsage_immutable" ON "RecordUsage";
CREATE TRIGGER "RecordUsage_immutable" BEFORE UPDATE OR DELETE ON "RecordUsage" FOR EACH ROW EXECUTE FUNCTION baro_record_usage_immutable();

CREATE OR REPLACE FUNCTION baro_delete_policy_ready() RETURNS boolean LANGUAGE sql STABLE AS $$
 SELECT NOT EXISTS(SELECT 1 FROM unnest(baro_delete_tables()) kind WHERE NOT EXISTS(
  SELECT 1 FROM pg_trigger t JOIN pg_class c ON c.oid=t.tgrelid WHERE c.relnamespace='public'::regnamespace AND c.relname=kind AND t.tgname=kind||'_unused_delete_guard' AND t.tgenabled IN ('O','A')))
 AND NOT EXISTS(SELECT 1 FROM pg_constraint fk JOIN pg_class p ON p.oid=fk.confrelid JOIN pg_class c ON c.oid=fk.conrelid
 WHERE fk.contype='f' AND p.relname=ANY(baro_delete_tables()) AND NOT EXISTS(SELECT 1 FROM pg_trigger t WHERE t.tgrelid=c.oid AND t.tgname=c.relname||'_record_usage_track' AND t.tgenabled IN ('O','A')))
 AND NOT EXISTS(SELECT 1 FROM unnest(ARRAY['ShippingPort','ShippingPreset','FreightBill','ExpenseRequest']) kind WHERE NOT EXISTS(SELECT 1 FROM pg_trigger t JOIN pg_class c ON c.oid=t.tgrelid WHERE c.relnamespace='public'::regnamespace AND c.relname=kind AND t.tgname=kind||'_unused_soft_delete_guard' AND t.tgenabled IN ('O','A')))
 AND EXISTS(SELECT 1 FROM pg_trigger WHERE tgrelid='"RecordUsage"'::regclass AND tgname='RecordUsage_immutable' AND tgenabled IN ('O','A'));
$$;

DO $$ DECLARE kind text; source record; fk record; parent record; target regclass;
BEGIN
 FOREACH kind IN ARRAY baro_delete_tables() LOOP
  target:=to_regclass(format('public.%I',kind));IF target IS NULL THEN RAISE EXCEPTION 'DELETE_POLICY_SCHEMA_MISSING: %',kind;END IF;
  EXECUTE format('DROP TRIGGER IF EXISTS %I ON %s',kind||'_unused_delete_guard',target);
  EXECUTE format('CREATE TRIGGER %I BEFORE DELETE ON %s FOR EACH ROW EXECUTE FUNCTION baro_unused_delete_guard()',kind||'_unused_delete_guard',target);
  IF kind IN ('ShippingPort','ShippingPreset','FreightBill','ExpenseRequest') THEN
   EXECUTE format('DROP TRIGGER IF EXISTS %I ON %s',kind||'_unused_soft_delete_guard',target);
   EXECUTE format('CREATE TRIGGER %I BEFORE UPDATE ON %s FOR EACH ROW EXECUTE FUNCTION baro_unused_delete_guard()',kind||'_unused_soft_delete_guard',target);
  END IF;
 END LOOP;
 FOR source IN SELECT DISTINCT c.oid,c.relname FROM pg_class c WHERE c.relkind='r' AND c.relnamespace='public'::regnamespace AND
  (c.relname=ANY(baro_delete_tables()) OR EXISTS(SELECT 1 FROM pg_constraint f JOIN pg_class p ON p.oid=f.confrelid WHERE f.contype='f' AND f.conrelid=c.oid AND p.relname=ANY(baro_delete_tables()))) LOOP
  EXECUTE format('DROP TRIGGER IF EXISTS %I ON %s',source.relname||'_record_usage_track',source.oid::regclass);
  EXECUTE format('CREATE TRIGGER %I AFTER INSERT OR UPDATE ON %s FOR EACH ROW EXECUTE FUNCTION baro_record_usage_track()',source.relname||'_record_usage_track',source.oid::regclass);
 END LOOP;
 -- Seed identities from surviving references only; never rewrite original business rows.
 FOR fk IN
  SELECT f.conrelid,f.confrelid,p.relname AS parent_name,c.relname AS child_name,
   string_agg(format('c.%I=p.%I',a.attname,b.attname),' AND ' ORDER BY k.ordinality) AS predicate
  FROM pg_constraint f JOIN pg_class p ON p.oid=f.confrelid JOIN pg_class c ON c.oid=f.conrelid
  CROSS JOIN LATERAL unnest(f.conkey,f.confkey) WITH ORDINALITY k(src,dst,ordinality)
  JOIN pg_attribute a ON a.attrelid=f.conrelid AND a.attnum=k.src
  JOIN pg_attribute b ON b.attrelid=f.confrelid AND b.attnum=k.dst
  WHERE f.contype='f' AND p.relname=ANY(baro_delete_tables()) GROUP BY f.oid,f.conrelid,f.confrelid,p.relname,c.relname
 LOOP
  IF baro_delete_owned(fk.parent_name,fk.child_name) THEN CONTINUE;END IF;
  EXECUTE format('INSERT INTO "RecordUsage"("tableName","recordKey","sourceTable") SELECT DISTINCT $1,baro_delete_key($2,to_jsonb(p)),$3 FROM %s p JOIN %s c ON %s ON CONFLICT DO NOTHING',fk.confrelid::regclass,fk.conrelid::regclass,fk.predicate) USING fk.parent_name,fk.confrelid,fk.child_name;
 END LOOP;
 FOREACH kind IN ARRAY baro_delete_tables() LOOP
  target:=to_regclass(format('public.%I',kind));
  EXECUTE format('INSERT INTO "RecordUsage"("tableName","recordKey","sourceTable") SELECT $1,baro_delete_key($2,to_jsonb(p)),''CONFIRMED'' FROM %s p WHERE baro_delete_self_used($1,to_jsonb(p)) ON CONFLICT DO NOTHING',target) USING kind,target;
 END LOOP;
 INSERT INTO "RecordUsage"("tableName","recordKey","sourceTable")
 SELECT DISTINCT 'WorkLog',baro_delete_key('"WorkLog"'::regclass,to_jsonb(l)),'PayrollSnapshot' FROM "WorkLog" l JOIN "PayrollSnapshot" p
 ON p."orgId"=l."orgId" AND p."factoryId"=l."factoryId" AND p.month=left(l."workDate",7) AND p."lockedAt">=l."createdAt" ON CONFLICT DO NOTHING;
 INSERT INTO "RecordUsage"("tableName","recordKey","sourceTable")
 SELECT DISTINCT 'AttendanceEntry',baro_delete_key('"AttendanceEntry"'::regclass,to_jsonb(a)),'PayrollSnapshot' FROM "AttendanceEntry" a JOIN "PayrollSnapshot" p
 ON p."orgId"=a."orgId" AND p."factoryId"=a."factoryId" AND p.month=left(a."workDate",7) AND p."lockedAt">=a."createdAt" ON CONFLICT DO NOTHING;
 INSERT INTO "RecordUsage"("tableName","recordKey","sourceTable")
 SELECT DISTINCT 'OrganizationHoliday',baro_delete_key('"OrganizationHoliday"'::regclass,to_jsonb(h)),'PayrollSnapshot' FROM "OrganizationHoliday" h JOIN "PayrollSnapshot" p
 ON p."orgId"=h."orgId" AND p.month=left(h."holidayDate",7) AND p."lockedAt">=h."createdAt" ON CONFLICT DO NOTHING;
 INSERT INTO "RecordUsage"("tableName","recordKey","sourceTable")
 SELECT DISTINCT 'SalaryItemRate',baro_delete_key('"SalaryItemRate"'::regclass,to_jsonb(r)),'SalarySystemVersion' FROM "SalaryItemRate" r JOIN "SalarySystemVersion" v
 ON v."orgId"=r."orgId" AND v."factoryId"=r."factoryId" AND v.snapshot->'rates' @> jsonb_build_array(jsonb_build_object('id',r.id)) ON CONFLICT DO NOTHING;
 INSERT INTO "RecordUsage"("tableName","recordKey","sourceTable")
 SELECT DISTINCT 'CustomerSalesPrice',baro_delete_key('"CustomerSalesPrice"'::regclass,to_jsonb(p)),'InvoiceLine' FROM "CustomerSalesPrice" p
 JOIN "CustomerSalesPriceList" l ON l.id=p."salesPriceListId" JOIN "InvoiceLine" line ON line."priceId"=p.id JOIN "Invoice" i ON i.id=line."invoiceId"
 WHERE l."manufacturerOrgId"=i."sellerOrgId" AND l."brandOrgId"=i."buyerOrgId" ON CONFLICT DO NOTHING;
END $$;
