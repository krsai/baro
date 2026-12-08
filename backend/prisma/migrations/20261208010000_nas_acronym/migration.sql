-- Add NAS once without rewriting existing dictionary entries or document snapshots.
DO $$ DECLARE before_value jsonb; after_value jsonb; BEGIN
 IF EXISTS(SELECT 1 FROM "SystemSetting" WHERE key='TEXT_ACRONYMS_AUDIT:nas-v1') THEN RETURN; END IF;
 SELECT value INTO before_value FROM "SystemSetting" WHERE key='TEXT_ACRONYMS:1' FOR UPDATE;
 IF before_value IS NULL THEN RETURN; END IF;
 IF EXISTS(SELECT 1 FROM jsonb_array_elements(coalesce(before_value->'entries','[]'::jsonb)) entry WHERE upper(entry->>'acronym')='NAS') THEN RETURN; END IF;
 after_value:=before_value||jsonb_build_object('revision',coalesce((before_value->>'revision')::integer,0)+1,'entries',coalesce(before_value->'entries','[]'::jsonb)||'[{"acronym":"NAS","expansion":"Network Attached Storage","meaning":"네트워크 연결 저장장치","meaningKo":"네트워크 연결 저장장치","meaningEn":"Network Attached Storage","meaningVi":"Thiết bị lưu trữ kết nối mạng"}]'::jsonb);
 INSERT INTO "SystemSetting"(key,value,"updatedAt") VALUES('TEXT_ACRONYMS_AUDIT:nas-v1',jsonb_build_object('baseRevision',coalesce((before_value->>'revision')::integer,0),'actor','migration:20261208010000_nas_acronym','before',before_value,'after',after_value),CURRENT_TIMESTAMP);
 UPDATE "SystemSetting" SET value=after_value,"updatedAt"=CURRENT_TIMESTAMP WHERE key='TEXT_ACRONYMS:1';
END $$;
