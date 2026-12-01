-- Additive translation targets. Never rewrite application text or approval snapshots.
CREATE UNIQUE INDEX IF NOT EXISTS "ExpenseDeletionRequest_translation_scope" ON "ExpenseDeletionRequest"(id,"orgId");
ALTER TABLE "LocalAiRemark" ADD COLUMN IF NOT EXISTS "workTimeRequestId" TEXT,
 ADD COLUMN IF NOT EXISTS "expenseDeletionRequestId" TEXT,
 ADD COLUMN IF NOT EXISTS "inventoryRequestId" TEXT,
 ADD COLUMN IF NOT EXISTS "materialRequestId" TEXT;
DO $$ DECLARE item record; BEGIN
 FOR item IN SELECT * FROM (VALUES
  ('workTimeRequestId','WorkTimeRequest'),('expenseDeletionRequestId','ExpenseDeletionRequest'),
  ('inventoryRequestId','InventoryApprovalRequest'),('materialRequestId','MaterialRegistrationRequest')) AS targets(col,tbl)
 LOOP
  IF NOT EXISTS(SELECT 1 FROM pg_constraint WHERE conname='LocalAiRemark_'||item.col||'_scope') THEN
   EXECUTE format('ALTER TABLE "LocalAiRemark" ADD CONSTRAINT %I FOREIGN KEY(%I,"orgId") REFERENCES %I(id,"orgId") ON DELETE RESTRICT','LocalAiRemark_'||item.col||'_scope',item.col,item.tbl);
  END IF;
  EXECUTE format('CREATE UNIQUE INDEX IF NOT EXISTS %I ON "LocalAiRemark"(%I,"sourceHash")','LocalAiRemark_'||item.col||'_source',item.col);
 END LOOP;
END $$;
ALTER TABLE "LocalAiRemark" DROP CONSTRAINT "LocalAiRemark_target_check";
ALTER TABLE "LocalAiRemark" ADD CONSTRAINT "LocalAiRemark_target_check" CHECK(num_nonnulls("expenseRequestId","invoiceId","ledgerDocumentId","changeRequestId","workTimeRequestId","expenseDeletionRequestId","inventoryRequestId","materialRequestId","testKey")=1);
CREATE OR REPLACE FUNCTION baro_local_ai_history_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'LOCAL_AI_HISTORY_PRESERVED'; END IF;
 IF (to_jsonb(NEW)-ARRAY['status','translations','model','errorCode','attempts','leaseToken','leaseUntil','completedAt']) IS DISTINCT FROM (to_jsonb(OLD)-ARRAY['status','translations','model','errorCode','attempts','leaseToken','leaseUntil','completedAt']) THEN RAISE EXCEPTION 'LOCAL_AI_SOURCE_IMMUTABLE'; END IF;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS "LocalAiRemark_history" ON "LocalAiRemark";
CREATE TRIGGER "LocalAiRemark_history" BEFORE DELETE OR UPDATE ON "LocalAiRemark" FOR EACH ROW EXECUTE FUNCTION baro_local_ai_history_guard();

-- Extract only free-text remarks/reasons, including nested request snapshots and decisions.
CREATE OR REPLACE FUNCTION baro_approval_text_values(value jsonb) RETURNS SETOF text LANGUAGE plpgsql IMMUTABLE AS $$
DECLARE item record; element jsonb; BEGIN
 IF jsonb_typeof(value)='object' THEN
  FOR item IN SELECT * FROM jsonb_each(value) LOOP
   IF lower(item.key) IN ('remark','remarks','reason','decisionreason','rejectreason','rejectionreason','notes','note','memo') AND jsonb_typeof(item.value)='string' AND btrim(item.value #>> '{}')<>'' THEN
    RETURN NEXT item.value #>> '{}';
   ELSIF jsonb_typeof(item.value) IN ('object','array') THEN RETURN QUERY SELECT * FROM baro_approval_text_values(item.value); END IF;
  END LOOP;
 ELSIF jsonb_typeof(value)='array' THEN
  FOR element IN SELECT * FROM jsonb_array_elements(value) LOOP RETURN QUERY SELECT * FROM baro_approval_text_values(element); END LOOP;
 END IF;
END $$;
CREATE OR REPLACE FUNCTION baro_current_approval_texts(kind text,target text,company integer) RETURNS SETOF text LANGUAGE plpgsql STABLE AS $$
DECLARE document jsonb; BEGIN
 CASE kind
 WHEN 'EXPENSE_REQUEST' THEN
  SELECT jsonb_build_object('remark',r.remark,'decisions',(SELECT jsonb_agg(to_jsonb(d)) FROM "ExpenseApprovalDecision" d WHERE d."requestId"=r.id AND d."orgId"=company AND d.version=r.version)) INTO document FROM "ExpenseRequest" r WHERE r.id::text=target AND r."orgId"=company;
 WHEN 'CHANGE_APPROVAL' THEN
  SELECT to_jsonb(r)||jsonb_build_object('decisions',(SELECT jsonb_agg(to_jsonb(d)) FROM "ChangeApprovalDecision" d WHERE d."requestId"=r.id AND d."orgId"=company)) INTO document FROM "ChangeApprovalRequest" r WHERE r.id=target AND r."orgId"=company;
 WHEN 'EXPENSE_DELETION' THEN SELECT to_jsonb(r) INTO document FROM "ExpenseDeletionRequest" r WHERE r.id=target AND r."orgId"=company;
 WHEN 'WORK_TIME' THEN
  SELECT jsonb_build_object('reason',r.reason,'decisions',(SELECT jsonb_agg(to_jsonb(d)) FROM "WorkTimeDecision" d WHERE d."requestId"=r.id AND d."orgId"=company)) INTO document FROM "WorkTimeRequest" r WHERE r.id=target AND r."orgId"=company;
 WHEN 'INVENTORY' THEN
  SELECT to_jsonb(r)||jsonb_build_object('movement',(SELECT jsonb_build_object('remark',m.remark) FROM "InventoryMovement" m WHERE m.id=r."movementId" AND m."orgId"=company)) INTO document FROM "InventoryApprovalRequest" r WHERE r.id=target AND r."orgId"=company;
 WHEN 'MATERIAL' THEN
  SELECT to_jsonb(r)||jsonb_build_object('decisions',(SELECT jsonb_agg(to_jsonb(s.decision)) FROM "MaterialRegistrationStep" s WHERE s."requestId"=r.id AND s."orgId"=company)) INTO document FROM "MaterialRegistrationRequest" r WHERE r.id=target AND r."orgId"=company;
 ELSE RETURN;
 END CASE;
 RETURN QUERY SELECT DISTINCT * FROM baro_approval_text_values(document);
END $$;
CREATE OR REPLACE FUNCTION baro_enqueue_all_approval_texts() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE data jsonb:=to_jsonb(NEW); kind text:=TG_ARGV[0]; col text:=TG_ARGV[1]; target text; source text; BEGIN
 target:=data->>(CASE WHEN TG_ARGV[2]='child' THEN 'requestId' ELSE 'id' END);
 IF NOT EXISTS(SELECT 1 FROM "SystemLocalAiConnection" WHERE id=1 AND enabled) THEN RETURN NEW; END IF;
 target:=CASE WHEN TG_ARGV[2]='child' THEN data->>'requestId' ELSE data->>'id' END;
 FOR source IN SELECT * FROM baro_current_approval_texts(kind,target,(data->>'orgId')::integer) LOOP
  IF col='expenseRequestId' THEN
   INSERT INTO "LocalAiRemark"("orgId","expenseRequestId","sourceText","sourceHash") VALUES((data->>'orgId')::integer,target::integer,source,md5(source)) ON CONFLICT DO NOTHING;
  ELSE
   EXECUTE format('INSERT INTO "LocalAiRemark"("orgId",%I,"sourceText","sourceHash") VALUES($1,$2,$3,md5($3)) ON CONFLICT DO NOTHING',col) USING (data->>'orgId')::integer,target,source;
  END IF;
 END LOOP;
 RETURN NEW;
END $$;
DO $$ DECLARE item record; BEGIN
 FOR item IN SELECT * FROM (VALUES
  ('ExpenseRequest','EXPENSE_REQUEST','expenseRequestId','parent'),('ExpenseApprovalDecision','EXPENSE_REQUEST','expenseRequestId','child'),
  ('ChangeApprovalRequest','CHANGE_APPROVAL','changeRequestId','parent'),('ChangeApprovalDecision','CHANGE_APPROVAL','changeRequestId','child'),
  ('ExpenseDeletionRequest','EXPENSE_DELETION','expenseDeletionRequestId','parent'),
  ('WorkTimeRequest','WORK_TIME','workTimeRequestId','parent'),('WorkTimeDecision','WORK_TIME','workTimeRequestId','child'),
  ('InventoryApprovalRequest','INVENTORY','inventoryRequestId','parent'),
  ('MaterialRegistrationRequest','MATERIAL','materialRequestId','parent'),('MaterialRegistrationStep','MATERIAL','materialRequestId','child')) AS targets(tbl,kind,col,relation)
 LOOP
  EXECUTE format('DROP TRIGGER IF EXISTS %I ON %I',item.tbl||'_all_translations',item.tbl);
  EXECUTE format('CREATE TRIGGER %I AFTER INSERT OR UPDATE ON %I FOR EACH ROW EXECUTE FUNCTION baro_enqueue_all_approval_texts(%L,%L,%L)',item.tbl||'_all_translations',item.tbl,item.kind,item.col,item.relation);
 END LOOP;
END $$;
