-- Keep immutable links/snapshots and external numbers intact. Each allocation
-- survives removals so another file can never inherit a deleted file's name.
CREATE TABLE IF NOT EXISTS "DocumentNameCounter" (
 "orgId" integer NOT NULL, prefix text NOT NULL, n bigint NOT NULL,
 PRIMARY KEY ("orgId",prefix)
);
CREATE TABLE IF NOT EXISTS "DocumentName" (
 "orgId" integer NOT NULL, source text NOT NULL, "sourceId" text NOT NULL,
 name text NOT NULL, PRIMARY KEY ("orgId",source,"sourceId"),
 UNIQUE ("orgId",name)
);

CREATE OR REPLACE FUNCTION baro_document_name(company integer, origin text, key_id text)
RETURNS text LANGUAGE sql STABLE AS $$
 SELECT name FROM "DocumentName" WHERE "orgId"=company AND source=origin AND "sourceId"=key_id
$$;

CREATE OR REPLACE FUNCTION baro_reserve_name(company integer, origin text, key_id text,
 base text, category text, suffix text DEFAULT NULL) RETURNS text LANGUAGE plpgsql AS $$
DECLARE stem text; result text; serial text; width integer;
BEGIN
 SELECT name INTO result FROM "DocumentName" WHERE "orgId"=company AND source=origin AND "sourceId"=key_id;
 IF FOUND THEN RETURN result; END IF;
 IF base IS NULL OR trim(base)='' THEN RAISE EXCEPTION 'NAMING_PARENT_MISSING'; END IF;
 stem=left(regexp_replace(trim(base),'[^A-Za-z0-9_-]+','_','g'),190);
 IF suffix IS NULL THEN width=3;
 ELSE
  IF category IS NULL OR category !~ '^[A-Z]{3}$' THEN RAISE EXCEPTION 'INVALID_DOCUMENT_FILE_CODE'; END IF;
  width=2;
  stem=stem||'-'||category||'-';
  suffix=coalesce(lower(substring(suffix from '\.([a-zA-Z0-9]{1,12})$')),'bin');
 END IF;
 INSERT INTO "DocumentNameCounter" VALUES(company,stem,1)
 ON CONFLICT ("orgId",prefix) DO UPDATE SET n="DocumentNameCounter".n+1 RETURNING n::text INTO serial;
 result=stem||lpad(serial,greatest(width,length(serial)),'0')||coalesce('.'||suffix,'');
 INSERT INTO "DocumentName" VALUES(company,origin,key_id,result)
 ON CONFLICT ("orgId",source,"sourceId") DO NOTHING;
 SELECT name INTO result FROM "DocumentName" WHERE "orgId"=company AND source=origin AND "sourceId"=key_id;
 RETURN result;
END $$;

-- One catalogue for historical and incoming rows. Only read identifiers and
-- metadata, never copy binary content into the naming tables.
CREATE OR REPLACE VIEW baro_naming_sources AS
 SELECT 'WorkOrder' AS origin,o.id::text AS key_id,o."orgId" AS company,o."createdAt" AS stamp,
 coalesce(nullif(c.code,''),'ORG'||c.id)||'-ORD-'||to_char(o."createdAt" + interval '7 hours','YYMM') AS base,
 'ORD' AS category,NULL::text AS suffix
 FROM "WorkOrder" o JOIN "Organization" c ON c.id=o."orgId"
 UNION ALL
 SELECT 'FreightQuotation',q.id,q."orgId",q."createdAt",
 coalesce(nullif(c.code,''),'ORG'||c.id)||'-QTN-'||to_char(q."createdAt"+interval '7 hours','YYMM'),
 'QTN',NULL::text FROM "FreightQuotation" q JOIN "Organization" c ON c.id=q."orgId"
 UNION ALL
 SELECT 'OrderInstruction',i.id,i."orgId",i."createdAt" AT TIME ZONE 'UTC',
 baro_document_name(o."orgId",'WorkOrder',o.id::text),'WIS',i."fileName"
 FROM "OrderInstruction" i JOIN "WorkOrder" o ON o.id=i."workOrderId"
 UNION ALL
 SELECT 'FreightDocument',d.id,d."orgId",d."createdAt",coalesce(j.number,p.number),
 CASE d.kind WHEN 'COMMERCIAL_INVOICE' THEN 'CIV' WHEN 'PACKING_LIST' THEN 'PKL'
 WHEN 'MASTER_DRAFT' THEN 'MBL' WHEN 'HOUSE_DRAFT' THEN 'HBL' WHEN 'MANIFEST' THEN 'MFT'
 WHEN 'AN' THEN 'ARN' WHEN 'DO' THEN 'DOR' WHEN 'POD' THEN 'POD' ELSE 'DOC' END,
 coalesce(d.snapshot#>>'{tradeDocument,file,name}','document.pdf')
 FROM "FreightDocument" d LEFT JOIN "FreightJob" j ON j.id=d."jobId" AND j."orgId"=d."orgId"
 LEFT JOIN "FreightDispatch" p ON p.id=d."dispatchId" AND p."orgId"=d."orgId"
 UNION ALL
 SELECT 'FreightConversion',d.id,d."orgId",d."createdAt",j.number,'CNV','form.pdf'
 FROM "FreightDocument" d JOIN "FreightJob" j ON j.id=d."jobId" AND j."orgId"=d."orgId"
 WHERE d.snapshot#>>'{tradeDocument,sourceMode}'='FILE'
 UNION ALL
 SELECT 'LocalAiBillImport',b.id,b."orgId",b."createdAt",j.number,
 CASE b.kind WHEN 'MASTER' THEN 'MBL' WHEN 'HOUSE' THEN 'HBL' ELSE 'DOC' END,b."fileName"
 FROM "LocalAiBillImport" b JOIN "FreightJob" j ON j.id=b."jobId" AND j."orgId"=b."orgId"
 WHERE b.kind<>'REFERENCE'
 UNION ALL
 SELECT 'ShippingSettlementIssue',s."chargeId",s."orgId",s."issuedAt" AT TIME ZONE 'UTC',j.number,
 CASE WHEN s.snapshot->>'direction'='PURCHASE' THEN 'CRN' ELSE 'DBN' END,'statement.pdf'
 FROM "ShippingSettlementIssue" s JOIN "FreightJob" j ON j.id=s."jobId" AND j."orgId"=s."orgId"
 UNION ALL
 SELECT 'EvidenceAttachment',a.id,a."orgId",a."createdAt",
 coalesce(nullif(c.code,''),'ORG'||c.id)||CASE a.purpose WHEN 'WORK_REPORT' THEN '-RPT-' WHEN 'SICK_LEAVE' THEN '-SLV-' WHEN 'BANK_LEDGER' THEN '-BNK-' ELSE '-EXP-' END
 ||to_char(a."createdAt"+interval '7 hours','YYMM'),'DOC',a."originalFileName"
 FROM "EvidenceAttachment" a JOIN "Organization" c ON c.id=a."orgId"
 UNION ALL
 SELECT 'SrAnalysis',s.id,s."orgId",s."createdAt" AT TIME ZONE 'UTC',j.number,'SRQ',s."sourceName"
 FROM "SrAnalysis" s JOIN "FreightJob" j ON j.id=s."sourceJobId" AND j."orgId"=s."orgId"
 WHERE s."sourceName" IS NOT NULL;

CREATE OR REPLACE FUNCTION baro_register_document_name() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE target_id text;
BEGIN
 IF TG_TABLE_NAME='ShippingSettlementIssue' THEN target_id=NEW."chargeId";
 ELSE target_id=NEW.id::text; END IF;
 PERFORM baro_reserve_name(company,origin,v.key_id,base,category,suffix)
 FROM baro_naming_sources v WHERE (origin=TG_TABLE_NAME OR (TG_TABLE_NAME='FreightDocument' AND origin='FreightConversion'))
 AND v.key_id=target_id AND company=NEW."orgId";
 RETURN NEW;
END $$;
DO $$
DECLARE t text; item record;
BEGIN
 FOREACH t IN ARRAY ARRAY['WorkOrder','FreightQuotation','OrderInstruction','FreightDocument','LocalAiBillImport','ShippingSettlementIssue','EvidenceAttachment','SrAnalysis'] LOOP
  EXECUTE format('DROP TRIGGER IF EXISTS %I ON %I',t||'_document_name',t);
  EXECUTE format('CREATE TRIGGER %I AFTER INSERT %s ON %I FOR EACH ROW EXECUTE FUNCTION baro_register_document_name()',
   t||'_document_name',CASE t WHEN 'OrderInstruction' THEN 'OR UPDATE OF "workOrderId"' WHEN 'SrAnalysis' THEN 'OR UPDATE OF "sourceJobId"' ELSE '' END,t);
 END LOOP;
 FOR item IN SELECT * FROM baro_naming_sources WHERE origin='WorkOrder' ORDER BY stamp,key_id LOOP
  PERFORM baro_reserve_name(item.company,item.origin,item.key_id,item.base,item.category,item.suffix);
 END LOOP;
 FOR item IN SELECT * FROM baro_naming_sources WHERE origin<>'WorkOrder' ORDER BY stamp,key_id LOOP
  PERFORM baro_reserve_name(item.company,item.origin,item.key_id,item.base,item.category,item.suffix);
 END LOOP;
 IF EXISTS(SELECT 1 FROM baro_naming_sources v WHERE baro_document_name(company,origin,key_id) IS NULL)
 THEN RAISE EXCEPTION 'INCOMPLETE_FILE_NAME_BACKFILL'; END IF;
END $$;

-- A document can refer to an original through multiple approvals. Only use the
-- current, committed business position. A detached receipt keeps its unique name.
CREATE OR REPLACE FUNCTION baro_evidence_name(company integer, attachment text)
RETURNS text LANGUAGE sql STABLE AS $$
 SELECT coalesce(
  (SELECT p."managementNumber"||'-DOC-'||lpad(f.pos::text,2,'0')||'.'||substring(f.item->>'storageKey' from '\.([^.]+)$')
   FROM "ExpenseEvidencePublication" p CROSS JOIN LATERAL jsonb_array_elements(p.files) WITH ORDINALITY f(item,pos)
   WHERE p."orgId"=company AND p.files @> jsonb_build_array(jsonb_build_object('id',attachment)) AND f.item->>'id'=attachment
   ORDER BY p."requestId",f.pos LIMIT 1),
  (SELECT regexp_replace(d."managementNumber",'[^A-Za-z0-9_-]+','_','g')||'-DOC-'||lpad(f.pos::text,2,'0')||'.'||substring(a."storageKey" from '\.([^.]+)$')
   FROM "EvidenceAttachmentLink" l JOIN "BankLedgerDocument" d ON d.id=l."ledgerDocumentId" AND d."orgId"=l."orgId"
   JOIN "EvidenceAttachment" a ON a.id=l."attachmentId" AND a."orgId"=l."orgId"
   CROSS JOIN LATERAL jsonb_array_elements(d."evidenceFiles") WITH ORDINALITY f(item,pos)
   WHERE l."orgId"=company AND l."attachmentId"=attachment AND split_part(f.item->>'path','/',3)=attachment
   ORDER BY l."createdAt",l.id,f.pos LIMIT 1),
  baro_document_name(company,'EvidenceAttachment',attachment))
$$;

-- Track both names through the existing hash-verified NAS publication queue.
-- Only a new worker can mark the new naming version as published.
ALTER TABLE "ExpenseEvidencePublication" ADD COLUMN IF NOT EXISTS "nameVersion" integer NOT NULL DEFAULT 1;
CREATE OR REPLACE FUNCTION baro_expense_name_plan() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 SELECT coalesce(jsonb_agg(DISTINCT entry),'[]') INTO NEW.cleanup FROM (
  SELECT value AS entry FROM jsonb_array_elements(NEW.cleanup)
  UNION ALL
  SELECT jsonb_build_object('root',a->>'storageRoot','key',replace(left(NEW."requestDate",7),'-','/')||'/'||NEW."managementNumber"||'-DOC-'||lpad(pos::text,2,'0')||'.'||substring(a->>'storageKey' from '\.([^.]+)$'),'sha256',a->>'sha256')
  FROM jsonb_array_elements(NEW.files) WITH ORDINALITY f(a,pos)
 ) names;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS "ExpenseEvidencePublication_name_plan" ON "ExpenseEvidencePublication";
CREATE TRIGGER "ExpenseEvidencePublication_name_plan" BEFORE INSERT OR UPDATE OF files ON "ExpenseEvidencePublication"
 FOR EACH ROW EXECUTE FUNCTION baro_expense_name_plan();
UPDATE "ExpenseEvidencePublication" SET files=files
 WHERE "nameVersion"=1 AND jsonb_array_length(files)>0;
ALTER TABLE "ExpenseEvidencePublication" ALTER COLUMN "nameVersion" SET DEFAULT 2;

-- Publish only submitted receipts. Never expose an abandoned upload or an
-- approval draft. The attachment row and the original URL remain immutable.
CREATE TABLE IF NOT EXISTS "EvidenceNamePublication" (
 "orgId" integer NOT NULL, "attachmentId" text NOT NULL, "publishedKey" text,
 "retryAt" timestamptz NOT NULL DEFAULT now(), PRIMARY KEY ("orgId","attachmentId")
);
CREATE OR REPLACE FUNCTION baro_queue_evidence_name() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF NEW."ledgerDocumentId" IS NOT NULL OR NEW."workReportId" IS NOT NULL OR NEW."workTimeRequestId" IS NOT NULL THEN
  INSERT INTO "EvidenceNamePublication"("orgId","attachmentId")
  SELECT NEW."orgId",NEW."attachmentId" FROM "EvidenceAttachment" a
  WHERE a.id=NEW."attachmentId" AND a."orgId"=NEW."orgId" AND a.purpose<>'EXPENSE' AND a.status='READY'
  ON CONFLICT DO NOTHING;
 END IF;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS "EvidenceAttachmentLink_name_plan" ON "EvidenceAttachmentLink";
CREATE TRIGGER "EvidenceAttachmentLink_name_plan" AFTER INSERT ON "EvidenceAttachmentLink"
 FOR EACH ROW EXECUTE FUNCTION baro_queue_evidence_name();
INSERT INTO "EvidenceNamePublication"("orgId","attachmentId")
 SELECT a."orgId",a.id FROM "EvidenceAttachment" a WHERE a.purpose<>'EXPENSE' AND a.status='READY'
 AND EXISTS(SELECT 1 FROM "EvidenceAttachmentLink" l WHERE l."orgId"=a."orgId" AND l."attachmentId"=a.id
  AND (l."ledgerDocumentId" IS NOT NULL OR l."workReportId" IS NOT NULL OR l."workTimeRequestId" IS NOT NULL))
 ON CONFLICT DO NOTHING;
