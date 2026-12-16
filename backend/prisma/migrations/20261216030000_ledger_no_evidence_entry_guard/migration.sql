CREATE OR REPLACE FUNCTION baro_ledger_no_evidence_policy_valid(entry "BankLedgerEntry") RETURNS boolean LANGUAGE plpgsql AS $$ BEGIN
 IF (
  length(trim(COALESCE(entry."evidenceNumber",''))) NOT BETWEEN 1 AND 500
  OR entry."counterpartyOrgId" IS NULL
  OR entry."counterpartyEmployeeId" IS NOT NULL OR entry."counterpartyAccountId" IS NOT NULL
  OR entry."noEvidencePolicy" IS NULL
  OR entry."noEvidencePolicy"->>'partyId' IS DISTINCT FROM entry."counterpartyOrgId"::text
  OR entry."noEvidencePolicy"->>'reason' IS DISTINCT FROM entry."evidenceNumber"
  OR jsonb_typeof(entry."noEvidencePolicy"->'industries') IS DISTINCT FROM 'array'
 ) THEN RETURN false; END IF;
 IF jsonb_array_length(entry."noEvidencePolicy"->'industries')=0 THEN RETURN false; END IF;
 RETURN true;
END $$;
CREATE OR REPLACE FUNCTION baro_ledger_evidence_entry_guard() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 IF TG_OP='UPDATE' THEN
 IF (to_jsonb(NEW)-'voidedAt'-'voidedBy'-'voidReason') IS DISTINCT FROM (to_jsonb(OLD)-'voidedAt'-'voidedBy'-'voidReason') OR OLD."voidedAt" IS NOT NULL THEN RAISE EXCEPTION 'LEDGER_ENTRY_IMMUTABLE'; END IF;RETURN NEW; END IF;
 IF NEW."evidenceType" NOT IN ('FILE','INVOICE','EXPENSE','ADJUSTMENT','BANK_FEE','OPENING','PAYROLL','NONE') OR NEW."bankFee"<0 OR length(trim(NEW.purpose))=0 THEN RAISE EXCEPTION 'LEDGER_INVALID_EVIDENCE'; END IF;
 IF NEW."evidenceType"='FILE' AND length(trim(NEW."evidenceNumber")) NOT BETWEEN 1 AND 500 THEN RAISE EXCEPTION 'LEDGER_FILE_REQUIRED'; END IF;
 IF NEW."evidenceType" IN ('FILE','ADJUSTMENT','BANK_FEE','OPENING','PAYROLL','NONE') AND NEW."bankFee"<>0 THEN RAISE EXCEPTION 'LEDGER_INVALID_EVIDENCE'; END IF;
 IF NEW."evidenceType"='NONE' AND NOT baro_ledger_no_evidence_policy_valid(NEW) THEN RAISE EXCEPTION 'LEDGER_INVALID_EVIDENCE'; END IF;
 RETURN NEW;
END $$;
