-- Owner-requested bank-name-only correction. Preserve the original document,
-- selected account IDs, beneficiary, account number, currency and every amount.
CREATE TABLE IF NOT EXISTS "InvoiceBankNameCorrection" (
 "runKey" text NOT NULL,
 "documentType" text NOT NULL CHECK("documentType" IN ('Invoice','InvoiceDraft')),
 "documentId" text NOT NULL,
 "orgId" integer NOT NULL REFERENCES "Organization"(id) ON DELETE RESTRICT,
 "beforeDocument" jsonb NOT NULL,
 "afterDocument" jsonb NOT NULL,
 "createdAt" timestamp(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 PRIMARY KEY("runKey","documentType","documentId")
);
CREATE OR REPLACE FUNCTION baro_invoice_bank_name_audit_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION 'INVOICE_BANK_NAME_AUDIT_IMMUTABLE'; END $$;
DROP TRIGGER IF EXISTS "InvoiceBankNameCorrection_immutable" ON "InvoiceBankNameCorrection";
CREATE TRIGGER "InvoiceBankNameCorrection_immutable" BEFORE UPDATE OR DELETE ON "InvoiceBankNameCorrection" FOR EACH ROW EXECUTE FUNCTION baro_invoice_bank_name_audit_guard();
DO $$ BEGIN
 IF to_regprocedure('baro_record_usage_track()') IS NOT NULL THEN
  DROP TRIGGER IF EXISTS "InvoiceBankNameCorrection_record_usage_track" ON "InvoiceBankNameCorrection";
  CREATE TRIGGER "InvoiceBankNameCorrection_record_usage_track" AFTER INSERT ON "InvoiceBankNameCorrection" FOR EACH ROW EXECUTE FUNCTION baro_record_usage_track();
 END IF;
END $$;

CREATE OR REPLACE FUNCTION pg_temp.invoice_full_bank_snapshot(original jsonb, owner_id integer, account_id text) RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE full_name text; names integer;
BEGIN
 IF jsonb_typeof(original) IS DISTINCT FROM 'object' OR nullif(original->>'accountNumber','') IS NULL OR nullif(original->>'currencyCode','') IS NULL THEN RETURN original; END IF;
 SELECT min(btrim(a."bankName")),count(DISTINCT btrim(a."bankName")) INTO full_name,names
 FROM "OrganizationBankAccount" a JOIN "Currency" c ON c.id=a."currencyId"
 WHERE a."orgId"=owner_id AND a."entityId"=owner_id AND a."accountKind"='BANK'
 AND (account_id IS NULL OR a.id=account_id)
 AND regexp_replace(a."accountNumber",'[[:space:]-]','','g')=regexp_replace(original->>'accountNumber','[[:space:]-]','','g')
 AND c.code=original->>'currencyCode' AND btrim(a."bankName")<>'' AND a."bankName" !~ E'[\n\r]';
 IF names=1 THEN RETURN jsonb_set(original,'{bankName}',to_jsonb(full_name)); END IF;
 RETURN original;
END $$;

CREATE OR REPLACE FUNCTION pg_temp.invoice_full_bank_fields(original jsonb, owner_id integer, primary_id text) RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE result jsonb:=original; old_bank jsonb; new_bank jsonb; selections jsonb; i integer;
 block text; line text; changed_block text; changed_text text:=''; prefix text; old_name text; chosen text; account record; matches text[]; out_lines text[]; out_blocks text[]:=ARRAY[]::text[]; separator text;
BEGIN
 IF jsonb_typeof(original) IS DISTINCT FROM 'object' THEN RETURN original; END IF;
 IF jsonb_typeof(original->'bankAccounts')='array' THEN
  selections:=original->'bankAccounts';
  FOR i IN 0..jsonb_array_length(selections)-1 LOOP
   old_bank:=selections->i->'snapshot';new_bank:=pg_temp.invoice_full_bank_snapshot(old_bank,owner_id,selections->i->>'id');
   IF new_bank IS DISTINCT FROM old_bank THEN selections:=jsonb_set(selections,ARRAY[i::text,'snapshot'],new_bank); END IF;
  END LOOP;
  result:=jsonb_set(result,'{bankAccounts}',selections);
 END IF;
 old_bank:=original->'bankAccountSnapshot';new_bank:=pg_temp.invoice_full_bank_snapshot(old_bank,owner_id,coalesce(original->>'bankAccountId',primary_id));
 IF new_bank IS DISTINCT FROM old_bank THEN result:=jsonb_set(result,'{bankAccountSnapshot}',new_bank); END IF;
 IF jsonb_typeof(original->'bank')='string' AND original->>'bank'<>'' THEN
  -- Retain free-form and legacy line layout; replace only an identified bank
  -- name in a block containing the same account number AND currency.
  separator:=CASE WHEN strpos(original->>'bank',E'\r\n\r\n')>0 THEN E'\r\n\r\n' ELSE E'\n\n' END;
  FOREACH block IN ARRAY string_to_array(original->>'bank',separator) LOOP
   out_lines:=ARRAY[]::text[];
   FOREACH line IN ARRAY string_to_array(block,E'\n') LOOP
    prefix:=substring(line from '^\s*Bank Name:\s*');
    old_name:=CASE WHEN prefix IS NOT NULL THEN btrim(substr(line,length(prefix)+1),E' \t\r') ELSE split_part(line,' / ',1) END;
    matches:=ARRAY[]::text[];
    FOR account IN SELECT a."bankName",a."accountNumber",c.code FROM "OrganizationBankAccount" a JOIN "Currency" c ON c.id=a."currencyId" WHERE a."orgId"=owner_id AND a."entityId"=owner_id AND a."accountKind"='BANK' AND a."bankName"<>'' AND a."accountNumber"<>'' LOOP
     IF strpos(block,account."accountNumber")>0 AND strpos(block,account.code)>0 AND (prefix IS NOT NULL OR left(line,length(old_name)+3)=old_name||' / ') THEN matches:=array_append(matches,account."bankName"); END IF;
    END LOOP;
    SELECT min(name) INTO chosen FROM (SELECT DISTINCT unnest(matches) AS name) names HAVING count(*)=1;
    IF chosen IS NOT NULL AND chosen !~ E'[\n\r]' AND old_name<>chosen THEN
     line:=CASE WHEN prefix IS NOT NULL THEN prefix||chosen||CASE WHEN right(line,1)=E'\r' THEN E'\r' ELSE '' END ELSE chosen||substr(line,length(old_name)+1) END;
    END IF;
    out_lines:=array_append(out_lines,line);
   END LOOP;
   out_blocks:=array_append(out_blocks,array_to_string(out_lines,E'\n'));
  END LOOP;
  changed_text:=array_to_string(out_blocks,separator);
  IF changed_text IS DISTINCT FROM original->>'bank' THEN result:=jsonb_set(result,'{bank}',to_jsonb(changed_text)); END IF;
 END IF;
 RETURN result;
END $$;

DO $$ DECLARE source record; before_doc jsonb; after_doc jsonb; fields jsonb; changed integer:=0; guard record;
BEGIN
 LOCK TABLE "OrganizationBankAccount" IN SHARE MODE;
 LOCK TABLE "Invoice","InvoiceDraft" IN SHARE ROW EXCLUSIVE MODE;
 CREATE TEMP TABLE invoice_bank_name_guards ON COMMIT DROP AS
 SELECT c.relname AS table_name,t.tgname,t.tgenabled FROM pg_trigger t JOIN pg_class c ON c.oid=t.tgrelid
 WHERE c.relname IN ('Invoice','InvoiceDraft') AND c.relnamespace='public'::regnamespace AND NOT t.tgisinternal;
 FOR guard IN SELECT * FROM invoice_bank_name_guards WHERE tgenabled<>'D' LOOP EXECUTE format('ALTER TABLE %I DISABLE TRIGGER %I',guard.table_name,guard.tgname); END LOOP;
 FOR source IN
  SELECT 'Invoice' AS kind,i.id,i."sellerOrgId" AS org_id,i."bankAccountId" AS bank_id,i.snapshot AS document FROM "Invoice" i JOIN "Organization" o ON o.id=i."sellerOrgId" WHERE upper(o.code)='BARO' AND o."ownerOrgId" IS NULL
  UNION ALL
  SELECT 'InvoiceDraft',i.id,i."sellerOrgId",i."bankAccountId",i.content FROM "InvoiceDraft" i JOIN "Organization" o ON o.id=i."sellerOrgId" WHERE upper(o.code)='BARO' AND o."ownerOrgId" IS NULL
 LOOP
  before_doc:=source.document;fields:=pg_temp.invoice_full_bank_fields(before_doc->'fields',source.org_id,source.bank_id);
  after_doc:=CASE WHEN fields IS DISTINCT FROM before_doc->'fields' THEN jsonb_set(before_doc,'{fields}',fields) ELSE before_doc END;
  IF after_doc IS DISTINCT FROM before_doc THEN
   INSERT INTO "InvoiceBankNameCorrection"("runKey","documentType","documentId","orgId","beforeDocument","afterDocument") VALUES('20261222060000',source.kind,source.id,source.org_id,before_doc,after_doc);
   IF source.kind='Invoice' THEN UPDATE "Invoice" SET snapshot=after_doc WHERE id=source.id AND snapshot=before_doc;
   -- Keep an already-issued draft's issue key stable: incrementing it would
   -- turn an issuance retry into a new invoice. Unissued edits become stale.
   ELSE UPDATE "InvoiceDraft" d SET content=after_doc,revision=d.revision+CASE WHEN EXISTS(SELECT 1 FROM "Invoice" issued WHERE issued."sellerOrgId"=d."sellerOrgId" AND issued."clientKey"=d.id||':'||d.revision::text) THEN 0 ELSE 1 END,"updatedAt"=CURRENT_TIMESTAMP WHERE d.id=source.id AND d.content=before_doc; END IF;
   IF NOT FOUND THEN RAISE EXCEPTION 'INVOICE_BANK_NAME_SOURCE_CHANGED'; END IF;
   changed:=changed+1;
  END IF;
 END LOOP;
 FOR guard IN SELECT * FROM invoice_bank_name_guards WHERE tgenabled<>'D' LOOP EXECUTE format('ALTER TABLE %I ENABLE %sTRIGGER %I',guard.table_name,CASE guard.tgenabled WHEN 'A' THEN 'ALWAYS ' WHEN 'R' THEN 'REPLICA ' ELSE '' END,guard.tgname); END LOOP;
 IF EXISTS(SELECT 1 FROM invoice_bank_name_guards g JOIN pg_class c ON c.relname=g.table_name AND c.relnamespace='public'::regnamespace JOIN pg_trigger t ON t.tgrelid=c.oid AND t.tgname=g.tgname WHERE t.tgenabled<>g.tgenabled) THEN RAISE EXCEPTION 'INVOICE_BANK_NAME_GUARD_RESTORE_FAILED'; END IF;
 RAISE NOTICE 'Invoice bank names corrected: % document(s); originals journaled, guards restored',changed;
END $$;
CREATE OR REPLACE FUNCTION baro_invoice_bank_full_names_ready() RETURNS boolean LANGUAGE sql IMMUTABLE AS $$ SELECT true $$;
