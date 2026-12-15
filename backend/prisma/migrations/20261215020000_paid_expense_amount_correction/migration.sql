-- Approved material selection validates the new unit through baro_paid_material_selection_matches.
CREATE OR REPLACE FUNCTION baro_paid_expense_complete_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE old_entry "BankLedgerEntry"%ROWTYPE; new_entry "BankLedgerEntry"%ROWTYPE; r "ChangeApprovalRequest"%ROWTYPE; doc "ExpenseRequest"%ROWTYPE; old_rows JSONB; new_rows JSONB;
BEGIN
 SELECT * INTO old_entry FROM "BankLedgerEntry" WHERE id=NEW."originalEntryId" AND "orgId"=NEW."orgId";
 SELECT * INTO new_entry FROM "BankLedgerEntry" WHERE id=NEW."replacementEntryId" AND "orgId"=NEW."orgId";
 SELECT * INTO r FROM "ChangeApprovalRequest" WHERE id=NEW."changeRequestId" AND "orgId"=NEW."orgId";
 SELECT * INTO doc FROM "ExpenseRequest" WHERE id=r."expenseRequestId" AND "orgId"=r."orgId";
 IF (doc."partnerOrgId",doc."payeeEmployeeId",doc."requestDate",doc."scheduledPaymentDate",doc.remark) IS DISTINCT FROM
 ((r."beforeSnapshot"->'document'->>'partnerOrgId')::integer,(r."beforeSnapshot"->'document'->>'payeeEmployeeId')::integer,r."beforeSnapshot"->'document'->>'requestDate',r."beforeSnapshot"->'document'->>'scheduledPaymentDate',r."beforeSnapshot"->'document'->>'remark')
 OR (SELECT count(*) FROM "PartnerTransactionCost" WHERE "expenseRequestId"=doc.id AND "orgId"=doc."orgId")<>jsonb_array_length(r."beforeSnapshot"->'costs')
 THEN RAISE EXCEPTION 'PAID_EXPENSE_CORRECTION_MISMATCH'; END IF;
 IF new_entry.id IS NULL OR old_entry."voidedAt" IS NULL OR new_entry."voidedAt" IS NOT NULL OR new_entry."revisesEntryId" IS DISTINCT FROM old_entry.id OR doc.version<>r."sourceVersion"+1
 OR (to_jsonb(old_entry)-ARRAY['id','clientKey','createdAt','createdBy','revisesEntryId','voidedAt','voidedBy','voidReason','accountingCodeId']) IS DISTINCT FROM
    (to_jsonb(new_entry)-ARRAY['id','clientKey','createdAt','createdBy','revisesEntryId','voidedAt','voidedBy','voidReason','accountingCodeId']) THEN RAISE EXCEPTION 'PAID_EXPENSE_CORRECTION_MISMATCH'; END IF;
 SELECT jsonb_agg(to_jsonb(a)-ARRAY['id','entryId','requestVersion'] ORDER BY a."expenseItemId") INTO old_rows FROM "BankLedgerEvidenceAllocation" a WHERE a."entryId"=old_entry.id AND a."orgId"=NEW."orgId";
 SELECT jsonb_agg(to_jsonb(a)-ARRAY['id','entryId','requestVersion'] ORDER BY a."expenseItemId") INTO new_rows FROM "BankLedgerEvidenceAllocation" a WHERE a."entryId"=new_entry.id AND a."orgId"=NEW."orgId";
 IF old_rows IS DISTINCT FROM new_rows THEN RAISE EXCEPTION 'PAID_EXPENSE_CORRECTION_MISMATCH'; END IF;
 IF new_entry."accountingCodeId" IS NOT NULL AND NOT EXISTS(SELECT 1 FROM "BankLedgerEvidenceAllocation" a JOIN "PartnerTransactionCost" c ON c.id=a."expenseItemId" AND c."orgId"=a."orgId" WHERE a."entryId"=new_entry.id AND a."orgId"=NEW."orgId" AND c."transactionCodeId"=new_entry."accountingCodeId") THEN RAISE EXCEPTION 'PAID_EXPENSE_CORRECTION_MISMATCH'; END IF;
 IF EXISTS(SELECT 1 FROM jsonb_array_elements(r."beforeSnapshot"->'costs') b
  LEFT JOIN "PartnerTransactionCost" c ON c.id=b->>'id' AND c."orgId"=r."orgId"
  WHERE c.id IS NULL OR (c.currency,c."partnerOrgId",c."payeeEmployeeId") IS DISTINCT FROM
  (b->>'currency',(b->>'partnerOrgId')::integer,(b->>'payeeEmployeeId')::integer)
  OR (jsonb_build_array(c."materialItemId",c."materialItemSnapshot",c."itemOwnerOrgId",c."itemOwnerSnapshot",c."itemCustomerId",c."itemTypeId",c."itemAttributeSnapshot",c."unitId") IS DISTINCT FROM jsonb_build_array(b->'materialItemId',b->'materialItemSnapshot',b->'itemOwnerOrgId',b->'itemOwnerSnapshot',b->'itemCustomerId',b->'itemTypeId',b->'itemAttributeSnapshot',b->'unitId')) AND NOT EXISTS(SELECT 1 FROM jsonb_array_elements(r.payload->'items') p WHERE p->>'itemId'=c.id AND baro_paid_material_selection_matches(c.id,r."orgId",p))
  OR (c."workOrderId",c."styleId",c."styleProcessId",c."outsourcedWorkRecordId",c."transactionDate") IS DISTINCT FROM
  ((b->>'workOrderId')::integer,(b->>'styleId')::integer,(b->>'styleProcessId')::integer,(b->>'outsourcedWorkRecordId')::integer,b->>'transactionDate')
  OR COALESCE(c.details,'{}'::jsonb)-(CASE WHEN EXISTS(SELECT 1 FROM jsonb_array_elements(r.payload->'items') p WHERE p->>'itemId'=c.id AND baro_paid_material_selection_matches(c.id,r."orgId",p)) THEN ARRAY['reference','evidenceFile','length','width','height'] ELSE ARRAY['reference','evidenceFile'] END) IS DISTINCT FROM COALESCE(b->'details','{}'::jsonb)-(CASE WHEN EXISTS(SELECT 1 FROM jsonb_array_elements(r.payload->'items') p WHERE p->>'itemId'=c.id AND baro_paid_material_selection_matches(c.id,r."orgId",p)) THEN ARRAY['reference','evidenceFile','length','width','height'] ELSE ARRAY['reference','evidenceFile'] END)
  OR NOT EXISTS(SELECT 1 FROM jsonb_array_elements(r.payload->'items') p WHERE p->>'itemId'=c.id AND (p->>'transactionCodeId')::integer=c."transactionCodeId"
    AND btrim(COALESCE(p->'details'->>'reference',''))=COALESCE(c.details->>'reference','') AND btrim(COALESCE(p->'details'->>'evidenceFile',''))=COALESCE(c.details->>'evidenceFile','')))
 THEN RAISE EXCEPTION 'PAID_EXPENSE_CORRECTION_MISMATCH'; END IF;
 IF EXISTS(
  SELECT currency,sum(delta) FROM (
   SELECT c.currency,c.amount AS delta FROM "PartnerTransactionCost" c WHERE c."orgId"=r."orgId" AND c."expenseRequestId"=doc.id
   UNION ALL SELECT b->>'currency',-(b->>'amount')::numeric FROM jsonb_array_elements(r."beforeSnapshot"->'costs') b
  ) totals GROUP BY currency HAVING sum(delta)<>0
 ) OR EXISTS(
  SELECT 1 FROM "PartnerTransactionCost" c WHERE c."orgId"=r."orgId" AND c."expenseRequestId"=doc.id
  AND c.amount < (SELECT coalesce(sum(a.amount),0) FROM "BankLedgerEvidenceAllocation" a JOIN "BankLedgerEntry" e ON e.id=a."entryId" AND e."orgId"=a."orgId" WHERE a."expenseItemId"=c.id AND a."orgId"=c."orgId" AND e."voidedAt" IS NULL)
 ) THEN RAISE EXCEPTION 'PAID_EXPENSE_CORRECTION_MISMATCH'; END IF;
 RETURN NEW;
END $$;


CREATE OR REPLACE FUNCTION baro_paid_expense_amount_correction_ready() RETURNS boolean LANGUAGE sql IMMUTABLE AS $$ SELECT true $$;
