-- READ ONLY. Scope: BARO / BARO-EXP-2612003 from the reported screen.
-- One JSON result contains the actual item IDs, linked payments and approval rows.
BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY;
SET LOCAL statement_timeout = '20s';
WITH target AS (
 SELECT r.id,r."orgId",r."managementNumber",r.version,r."requestDate",r."partnerOrgId",p.name AS "payee",r.remark
 FROM "ExpenseRequest" r JOIN "Organization" o ON o.id=r."orgId"
 LEFT JOIN "Organization" p ON p.id=r."partnerOrgId"
 WHERE o.code='BARO' AND o."ownerOrgId" IS NULL AND r."managementNumber"='BARO-EXP-2612003'
), target_cost_ids AS (
 SELECT c.id,c."orgId" FROM "PartnerTransactionCost" c JOIN target t ON t.id=c."expenseRequestId" AND t."orgId"=c."orgId"
), related_approvals AS (
 SELECT DISTINCT a.id,a."orgId" FROM "ChangeApprovalRequest" a JOIN target t ON t."orgId"=a."orgId"
 CROSS JOIN LATERAL jsonb_array_elements(COALESCE(a.payload->'rows','[]'::jsonb)) bank(value)
 CROSS JOIN LATERAL jsonb_array_elements(COALESCE(bank.value->'expenseItems','[]'::jsonb)) item(value)
 JOIN target_cost_ids c ON c.id=item.value->>'itemId' AND c."orgId"=a."orgId" WHERE a.menu='BANK_LEDGER'
), related_documents AS (
 SELECT DISTINCT r.id,r."orgId",r."managementNumber",r.version,r."requestDate",r."partnerOrgId",r.remark
 FROM "ExpenseRequest" r JOIN target t ON t."orgId"=r."orgId"
 WHERE r.id=t.id OR EXISTS(
  SELECT 1 FROM "ChangeApprovalRequest" a JOIN related_approvals matched ON matched.id=a.id AND matched."orgId"=a."orgId"
  CROSS JOIN LATERAL jsonb_array_elements(COALESCE(a.payload->'rows','[]'::jsonb)) bank(value)
  CROSS JOIN LATERAL jsonb_array_elements(COALESCE(bank.value->'expenseItems','[]'::jsonb)) item(value)
  JOIN "PartnerTransactionCost" c ON c.id=item.value->>'itemId' AND c."orgId"=a."orgId"
  WHERE c."expenseRequestId"=r.id AND r."orgId"=a."orgId"
 )
), approval_headers AS (
 SELECT a.id,a.status,a.operation,a.reason,u.name AS "requestedBy",v.name AS "decidedBy",
 to_char(a."createdAt" AT TIME ZONE 'UTC' AT TIME ZONE 'Asia/Ho_Chi_Minh','YYYY-MM-DD HH24:MI:SS') AS "submittedAtVietnam",
 to_char(a."decidedAt" AT TIME ZONE 'UTC' AT TIME ZONE 'Asia/Ho_Chi_Minh','YYYY-MM-DD HH24:MI:SS') AS "decidedAtVietnam",
 to_char(a."appliedAt" AT TIME ZONE 'UTC' AT TIME ZONE 'Asia/Ho_Chi_Minh','YYYY-MM-DD HH24:MI:SS') AS "appliedAtVietnam"
 FROM "ChangeApprovalRequest" a JOIN related_approvals matched ON matched.id=a.id AND matched."orgId"=a."orgId"
 LEFT JOIN "Employee" u ON u.id=a."requestedByEmployeeId" AND u."orgId"=a."orgId"
 LEFT JOIN "Employee" v ON v.id=a."decidedByEmployeeId" AND v."orgId"=a."orgId"
), costs AS (
 SELECT c.id,c."orgId",c."expenseRequestId",r."managementNumber" AS "expenseNumber",c."expenseRequestLine" AS line,c."transactionCodeId",code.code,
 c.description,c.currency,c.subtotal,c."vatRate",c."vatAmount",c.amount,
 COALESCE((SELECT sum(a.amount) FROM "BankLedgerEvidenceAllocation" a JOIN "BankLedgerEntry" e ON e.id=a."entryId" AND e."orgId"=a."orgId" WHERE a."orgId"=c."orgId" AND a."expenseItemId"=c.id AND e."voidedAt" IS NULL),0) AS "activeAllocatedAmount",
 COALESCE((SELECT sum(b.amount) FROM "AccountingOpeningItem" b WHERE b."orgId"=c."orgId" AND b."expenseItemId"=c.id AND b."voidedAt" IS NULL),0) AS "openingAmount"
 FROM "PartnerTransactionCost" c JOIN related_documents r ON r.id=c."expenseRequestId" AND r."orgId"=c."orgId"
 LEFT JOIN "TransactionCode" code ON code.id=c."transactionCodeId" AND code."ownerOrgId"=c."orgId"
), payments AS (
 SELECT c.id AS "expenseItemId",c."expenseNumber",c.line,c.code AS "expenseCode",a.id AS "allocationId",a.amount AS "allocationAmount",a."requestVersion",a."paymentScheduleId",
 e.id AS "entryId",e."documentId",COALESCE(d."managementNumber",n."managementNumber") AS "ledgerNumber",e."transactionDate",e.amount AS "entryAmount",e."counterpartyName",e."purpose",e."createdBy",
 to_char(e."createdAt" AT TIME ZONE 'UTC' AT TIME ZONE 'Asia/Ho_Chi_Minh','YYYY-MM-DD HH24:MI:SS') AS "postedAtVietnam",
 e."voidedAt",e."revisesEntryId",d."changeRequestId" AS "postingApprovalId"
 FROM costs c JOIN "BankLedgerEvidenceAllocation" a ON a."expenseItemId"=c.id AND a."orgId"=c."orgId"
 JOIN "BankLedgerEntry" e ON e.id=a."entryId" AND e."orgId"=a."orgId"
 LEFT JOIN "BankLedgerDocument" d ON d.id=e."documentId" AND d."orgId"=e."orgId"
 LEFT JOIN "BankLedgerManagementNumber" n ON n."entryId"=e.id AND n."orgId"=e."orgId"
), approval_rows AS (
 SELECT r.id AS "approvalId",r.status,r.operation,r.reason,r."ledgerEntryId",u.name AS "requestedBy",
 to_char(r."createdAt" AT TIME ZONE 'UTC' AT TIME ZONE 'Asia/Ho_Chi_Minh','YYYY-MM-DD HH24:MI:SS') AS "submittedAtVietnam",
 bank.ordinality AS "bankRowNumber",bank.value->>'clientKey' AS "rowClientKey",bank.value->>'expenseRequestId' AS "selectedRequestId",bank.value->>'expenseVersion' AS "selectedVersion",
 bank.value->>'accountingCodeId' AS "parentCodeId",item.value->>'itemId' AS "expenseItemId",item.value->>'amount' AS "requestedAmount",c."expenseNumber",c.line,c.code AS "actualExpenseCode",c.description,
 c.amount AS "expenseAmount",c."activeAllocatedAmount",c."openingAmount",c.amount-c."activeAllocatedAmount"-c."openingAmount" AS "remainingNow",
 sum((item.value->>'amount')::numeric) OVER(PARTITION BY r.id,c.id) AS "sameItemTotalInRequest",
 count(*) OVER(PARTITION BY r.id,c.id) AS "sameItemOccurrencesInRequest"
 FROM "ChangeApprovalRequest" r JOIN target t ON t."orgId"=r."orgId"
 LEFT JOIN "Employee" u ON u.id=r."requestedByEmployeeId" AND u."orgId"=r."orgId"
 CROSS JOIN LATERAL jsonb_array_elements(COALESCE(r.payload->'rows','[]'::jsonb)) WITH ORDINALITY bank(value,ordinality)
 CROSS JOIN LATERAL jsonb_array_elements(COALESCE(bank.value->'expenseItems','[]'::jsonb)) item(value)
 JOIN costs c ON c.id=item.value->>'itemId' AND c."orgId"=r."orgId"
 WHERE r.menu='BANK_LEDGER'
)
SELECT jsonb_build_object(
 'checkedAtVietnam',to_char(now() AT TIME ZONE 'Asia/Ho_Chi_Minh','YYYY-MM-DD HH24:MI:SS'),
 'documentFound',EXISTS(SELECT 1 FROM target),
 'document',(SELECT to_jsonb(t) FROM target t LIMIT 1),
 'relatedDocuments',COALESCE((SELECT jsonb_agg(to_jsonb(d) ORDER BY d.id) FROM related_documents d),'[]'::jsonb),
 'costItems',COALESCE((SELECT jsonb_agg(to_jsonb(c)||jsonb_build_object('remainingNow',c.amount-c."activeAllocatedAmount"-c."openingAmount") ORDER BY c."expenseRequestId",c.line,c.id) FROM costs c),'[]'::jsonb),
 'existingPayments',COALESCE((SELECT jsonb_agg(to_jsonb(p) ORDER BY p.line,p."postedAtVietnam",p."entryId") FROM payments p),'[]'::jsonb),
 'approvalHeaders',COALESCE((SELECT jsonb_agg(to_jsonb(a) ORDER BY a."submittedAtVietnam") FROM approval_headers a),'[]'::jsonb),
 'approvalRows',COALESCE((SELECT jsonb_agg(to_jsonb(a) ORDER BY a."submittedAtVietnam",a."approvalId",a."bankRowNumber",a.line) FROM approval_rows a),'[]'::jsonb)
) AS "readOnlyAudit";
COMMIT;
