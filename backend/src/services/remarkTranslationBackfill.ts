// Read saved sources and enqueue missing translations only. Never resave documents.
export async function backfillRemarkTranslations(db:any,orgId:number,features:string[],retryFailed=false){
 const targets=[
  {feature:'OUTSOURCING_RECORD',table:'LocalAiRemark',column:'expenseRequestId',query:`SELECT id,"orgId",remark AS source FROM "ExpenseRequest" WHERE "orgId"=$1 AND "deletedAt" IS NULL`},
  {feature:'INVOICE',table:'LocalAiRemark',column:'invoiceId',query:`SELECT i.id,i."sellerOrgId" AS "orgId",s.source FROM "Invoice" i CROSS JOIN LATERAL baro_financial_remark_texts(i.snapshot) s(source) WHERE i."sellerOrgId"=$1 AND i."deletedAt" IS NULL`},
  {feature:'BANK_LEDGER',table:'LocalAiRemark',column:'ledgerDocumentId',query:`SELECT id,"orgId",remark AS source FROM "BankLedgerDocument" WHERE "orgId"=$1`},
  {feature:'INVOICE',table:'LocalAiFinancialRemark',column:'invoiceDraftId',query:`SELECT i.id,i."sellerOrgId" AS "orgId",s.source FROM "InvoiceDraft" i CROSS JOIN LATERAL baro_financial_remark_texts(i.content) s(source) WHERE i."sellerOrgId"=$1`},
  {feature:'BANK_LEDGER',table:'LocalAiFinancialRemark',column:'ledgerEntryId',query:`SELECT id,"orgId",purpose AS source FROM "BankLedgerEntry" WHERE "orgId"=$1 AND "documentId" IS NULL AND "voidedAt" IS NULL`},
  {feature:'FREIGHT',table:'LocalAiFinancialRemark',column:'shippingChargeId',query:`SELECT c.id,c."orgId",CASE WHEN i."chargeId" IS NULL THEN c.remark ELSE COALESCE(i.snapshot->>'remark','') END AS source FROM "ShippingChargeDraft" c LEFT JOIN "ShippingSettlementIssue" i ON i."chargeId"=c.id AND i."orgId"=c."orgId" WHERE c."orgId"=$1`},
 ];
 let queued=0;
 for(const target of targets.filter(row=>features.includes(row.feature))){
  queued+=await db.$executeRawUnsafe(`INSERT INTO "${target.table}"("orgId","${target.column}","sourceText","sourceHash") SELECT DISTINCT "orgId",id,source,md5(source) FROM (${target.query}) saved WHERE length(btrim(source))>0 AND length(source)<=5000 ON CONFLICT ("${target.column}","sourceHash") DO ${retryFailed?`UPDATE SET status='PENDING',attempts=0,"leaseToken"=NULL,"leaseUntil"=NULL,"errorCode"=NULL,"completedAt"=NULL WHERE "${target.table}".status='FAILED' OR ("${target.table}".status='READY' AND NOT baro_remark_translations_valid("${target.table}".translations))`:'NOTHING'}`,orgId);
 }
 return queued;
}
