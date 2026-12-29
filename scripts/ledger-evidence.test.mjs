import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {randomUUID} from 'node:crypto';
import {PGlite} from '@electric-sql/pglite';
import {postDocumentLedgerEntry} from './helpers/document-ledger-fixture.mjs';
const require=createRequire(import.meta.url);
const {resolveEvidence,approveExpense}=require('../backend/dist/services/bankEvidence.js');
const {readLedgerAccounts,postLedgerSettlementBatch,listLedgerActivity}=require('../backend/dist/services/bankLedger.js');
const {replaceLedgerEntry:replaceEntry,deleteLedgerEntry}=require('../backend/dist/services/bankLedgerEdit.js');
const attachment={id:'11111111-1111-4111-8111-111111111111',orgId:1,status:'READY',purpose:'BANK_LEDGER',originalFileName:'scan.pdf'};
const proof={path:`/nas-evidence/${attachment.id}/scan.pdf`,reference:'Receipt'};
const documentBatch=body=>({...body,schemaVersion:2,documentVersion:1,evidenceFiles:body.evidenceFiles??[proof],rows:body.rows.map(row=>({entryKind:'BANK',...row}))});
const postLedgerBatch=async(db,org,actor,body)=>{await db.fixtureFinancialRows?.(body.rows);return postLedgerSettlementBatch(db,org,actor,documentBatch(body));};
const postLedgerEntry=(db,org,actor,account,body)=>postDocumentLedgerEntry(db,org,actor,account,body,proof);
const replaceLedgerEntry=async(db,org,actor,id,body)=>{await db.fixtureFinancialRows?.(body.rows);return replaceEntry(db,org,actor,id,documentBatch(body));};
const {listApprovalOverview}=require('../backend/dist/services/approvalOverview.js');
const {reconcileLedgerBalances}=require('../backend/dist/services/ledgerBalance.js');
async function fixture(){
 const db=new PGlite();await db.exec("SET TIME ZONE 'UTC'");
 await db.exec(`CREATE TABLE "Organization"(id INT PRIMARY KEY,name TEXT,"ownerOrgId" INT,"isActive" BOOL DEFAULT true,"createdAt" TIMESTAMP DEFAULT now());INSERT INTO "Organization"(id) VALUES(1),(2);INSERT INTO "Organization"(id,name,"ownerOrgId","isActive") VALUES(3,'Party A',1,true),(4,'Party B',2,true);
 CREATE TABLE "Employee"(id INT,"orgId" INT,status TEXT,"orgRole" TEXT,UNIQUE(id,"orgId"));INSERT INTO "Employee" VALUES(10,1,'ACTIVE','ADMIN'),(11,1,'ACTIVE','ACCOUNTANT');
 CREATE TABLE "ExpenseRequest"(id INT,"orgId" INT,version INT,UNIQUE(id,"orgId"));INSERT INTO "ExpenseRequest" VALUES(1,1,1);
 CREATE TABLE "ExpenseRequestApprovalStep"(id TEXT,"orgId" INT,"requestId" INT,position INT,"employeeId" INT);INSERT INTO "ExpenseRequestApprovalStep" VALUES('s1',1,1,1,10),('s2',1,1,2,11);
 CREATE TABLE "Invoice"(id TEXT PRIMARY KEY,"sellerOrgId" INT,status TEXT,"currencyCode" TEXT,total NUMERIC,"invoiceNumber" TEXT);INSERT INTO "Invoice" VALUES('i1',1,'ISSUED','USD',10000,'INV-1'),('i2',2,'ISSUED','USD',10000,'INV-2');
 CREATE TABLE "PartnerTransactionCost"(id TEXT PRIMARY KEY,"orgId" INT,"expenseRequestId" INT,"expenseRequestLine" INT,currency TEXT,amount NUMERIC,description TEXT);INSERT INTO "PartnerTransactionCost" VALUES('c1',1,1,1,'USD',100,'Expense');
 CREATE TABLE "TransactionCode"(id INT PRIMARY KEY,"ownerOrgId" INT,code TEXT,"nameEn" TEXT,"nameKo" TEXT,"nameVi" TEXT,"isActive" BOOLEAN,"baseId" INT,"taxTreatmentId" INT DEFAULT 1,"createdAt" TIMESTAMP DEFAULT now());
 INSERT INTO "TransactionCode"(id,"ownerOrgId",code,"nameEn","isActive") VALUES(100,1,'GENE','General',true),(101,1,'BNFE','Fee',true),(102,2,'GENE','Other company',true),(103,1,'OLDE','Inactive',false),(904,1,'BDEE','Bad Debt Expense',true);`);
 await db.exec('ALTER TABLE "Invoice" ADD COLUMN "buyerOrgId" INT DEFAULT 3; ALTER TABLE "PartnerTransactionCost" ADD COLUMN "partnerOrgId" INT DEFAULT 3,ADD COLUMN "payeeEmployeeId" INT;');
 await db.exec(await readFile('backend/prisma/migrations/20261027160100_bank_ledger/migration.sql','utf8'));
 await db.exec('ALTER TABLE "BankLedgerEntry" ADD COLUMN "counterpartyOrgId" INT,ADD COLUMN "counterpartyEmployeeId" INT,ADD COLUMN "counterpartyAccountId" TEXT,ADD COLUMN "counterpartyName" TEXT;');
 await db.exec('ALTER TABLE "BankLedgerEntry" ADD COLUMN "expenseComparison" JSONB,ADD COLUMN "internalTransferSourceId" TEXT,ADD COLUMN "internalTransferAmount" NUMERIC;');
 // Old transactions are preserved without rewriting their evidence.
 await db.exec(`INSERT INTO "BankLedgerAccount"(id,"orgId","clientKey","bankName","accountNumber","accountHolder","currencyCode","openingDate","openingBalance","createdBy") VALUES('a',1,'a','B','001','C','USD','2026-01-01',0,'actor');
 INSERT INTO "BankLedgerEntry"(id,"orgId","accountId","clientKey","transactionDate",direction,amount,purpose,"evidenceNumber","createdBy") VALUES('old',1,'a','old','2026-01-01','IN',1,'Legacy','old-ref','actor');`);
 await db.exec(await readFile('backend/prisma/migrations/20261027210000_ledger_evidence/migration.sql','utf8'));
 await db.exec(await readFile('backend/prisma/migrations/20261027210100_ledger_evidence_delete/migration.sql','utf8'));
 await db.exec(await readFile('backend/prisma/migrations/20261027220000_ledger_batch/migration.sql','utf8'));
 await db.exec('ALTER TABLE "ExpenseRequest" ADD COLUMN "createdByEmployeeId" integer; CREATE TABLE "ExpenseRequestAudit" ("requestId" integer,"orgId" integer,version integer,"afterSnapshot" jsonb);');
 await db.exec(await readFile('backend/prisma/migrations/20261028090000_expense_approval_settings/migration.sql','utf8'));
 await db.exec(await readFile('backend/prisma/migrations/20261030150000_ledger_settlement_lines/migration.sql','utf8'));
 await db.exec(await readFile('backend/prisma/migrations/20261030190000_ledger_entry_revisions/migration.sql','utf8'));
 await db.exec(`CREATE TABLE "ExpenseType"(id INT PRIMARY KEY,"isActive" BOOL);INSERT INTO "ExpenseType" VALUES(1,true);
 CREATE TABLE "TransactionCodeBase"(id INT PRIMARY KEY,"expenseTypeId" INT,"isActive" BOOL);INSERT INTO "TransactionCodeBase" VALUES(1,1,true);
 CREATE TABLE "TaxTreatment"(id INT PRIMARY KEY);INSERT INTO "TaxTreatment" VALUES(1);
 CREATE TABLE "SettingTransactionCodeDefault"("baseId" INT,"taxTreatmentId" INT,"isActive" BOOL,"isEnabled" BOOL);INSERT INTO "SettingTransactionCodeDefault" VALUES(1,1,true,true);
 UPDATE "TransactionCode" SET "baseId"=1;`);
 // Minimal SQL adapter for document posting. Full approval/document triggers
 // are exercised by the Prisma registration and document-evidence suites.
 await db.exec(`CREATE TABLE "BankLedgerDocument"(id TEXT PRIMARY KEY,"orgId" INT NOT NULL,"managementNumber" TEXT,"transactionDate" TEXT,remark TEXT,"evidenceFiles" JSONB,"createdBy" TEXT,"createdAt" TIMESTAMP DEFAULT now(),UNIQUE(id,"orgId"));
 ALTER TABLE "BankLedgerEntry" ADD COLUMN "documentId" TEXT,ADD COLUMN "documentPosition" INT,
 ADD FOREIGN KEY("documentId","orgId") REFERENCES "BankLedgerDocument"(id,"orgId");`);
 await db.exec(await readFile('backend/prisma/migrations/20261030220000_ledger_accounting_codes/migration.sql','utf8'));
 return db;
}
const entry=(id,type,amount,fee=0,direction='IN',reference='evidence.pdf')=>`INSERT INTO "BankLedgerEntry"(id,"orgId","accountId","clientKey","transactionDate",direction,amount,purpose,"evidenceNumber","createdBy","evidenceType","bankFee") VALUES('${id}',1,'a','${id}','2026-01-02','${direction}',${amount},'Reason','${reference}','actor','${type}',${fee});`;

test('accounting migration preserves legacy purpose and restricts new classifications to active company codes',async()=>{
 const db=await fixture();try{
  await db.exec(`INSERT INTO "TransactionCode"(id,"ownerOrgId","baseId","taxTreatmentId","isActive") VALUES(7,1,1,1,true),(8,2,1,1,true),(9,1,1,1,false);`);
  const sql=await readFile('backend/prisma/migrations/20261030220000_ledger_accounting_codes/migration.sql','utf8');await db.exec(sql);await db.exec(sql);
  assert.deepEqual((await db.query('SELECT purpose,"accountingCodeId",amount::text FROM "BankLedgerEntry" WHERE id=\'old\'')).rows,[{purpose:'Legacy',accountingCodeId:null,amount:'1.0000'}]);
  const coded=(id,code)=>entry(id,'FILE',10).replace('"bankFee")','"bankFee","accountingCodeId")').replace("'FILE',0);",`'FILE',0,${code});`);
  await db.exec(coded('valid',7));
  await assert.rejects(db.exec(coded('foreign',8)),/ACCOUNTING_CODE_INVALID|foreign key/);
  await assert.rejects(db.exec(coded('inactive',9)),/ACCOUNTING_CODE_INVALID/);
  await assert.rejects(db.exec('UPDATE "BankLedgerEntry" SET "accountingCodeId"=8 WHERE id=\'valid\''),/immutable|append|UPDATE/i);
  await db.exec('UPDATE "SettingTransactionCodeDefault" SET "isEnabled"=false');
  await assert.rejects(db.exec(coded('disabled',7)),/ACCOUNTING_CODE_INVALID/);
  assert.equal((await db.query('SELECT sum(amount)::text total FROM "BankLedgerEntry"')).rows[0].total,'11.0000');
 }finally{await db.close();}
});
test('SQL accepts accountant exemption only for the exact saved drafter and version',async()=>{
 const db=await fixture();
 const allocation=`INSERT INTO "BankLedgerEvidenceAllocation"(id,"entryId","orgId","expenseItemId","requestVersion",amount) VALUES('exempt-a','exempt',1,'c1',1,50);`;
 try{
   await db.exec('DELETE FROM "ExpenseRequestApprovalStep"; UPDATE "ExpenseRequest" SET "createdByEmployeeId"=11;');
   await rejectTx(db,entry('exempt','EXPENSE',50,0,'OUT')+allocation,/LEDGER_EXPENSE_NOT_APPROVED/);
   await db.exec(`INSERT INTO "ExpenseRequestAudit" VALUES(1,1,1,'{"approvalPolicy":{"drafterId":11,"exempt":true}}');`);
   await db.exec('BEGIN;'+entry('exempt','EXPENSE',50,0,'OUT')+allocation+'COMMIT;');
 }finally{await db.close();}
});
test('administrator final authority completes only the active original company author without bypassing saved approval lines',async()=>{
 const db=await fixture();try{
  await db.exec(await readFile('backend/prisma/migrations/20261030120000_expense_approval_rejection/migration.sql','utf8'));
  const sql=await readFile('backend/prisma/migrations/20261030170000_admin_drafter_final_authority/migration.sql','utf8');await db.exec(sql);await db.exec(sql);
  await db.exec(`UPDATE "ExpenseRequest" SET "createdByEmployeeId"=10`);
  const exempt=async(org=1,version=1)=>(await db.query(`SELECT baro_expense_approval_exempt(1,$1,$2) AS allowed`,[org,version])).rows[0].allowed;
  assert.equal(await exempt(),false,'saved approvers still have to act');
  await db.exec('DELETE FROM "ExpenseRequestApprovalStep"');assert.equal(await exempt(),true);
  assert.equal(await exempt(2),false);assert.equal(await exempt(1,2),false);
  await db.exec(`UPDATE "Employee" SET status='INACTIVE' WHERE id=10`);assert.equal(await exempt(),false);
  await db.exec(`UPDATE "Employee" SET status='ACTIVE',"orgRole"='ACCOUNTANT' WHERE id=10`);assert.equal(await exempt(),false);
  await db.exec(`UPDATE "Employee" SET "orgRole"='ADMIN' WHERE id=10`);
  await db.exec(`BEGIN;${entry('own-admin','EXPENSE',50,0,'OUT')}INSERT INTO "BankLedgerEvidenceAllocation"(id,"entryId","orgId","expenseItemId","requestVersion",amount) VALUES('own-admin-a','own-admin',1,'c1',1,50);COMMIT;`);
  assert.equal((await db.query(`SELECT count(*)::int AS n FROM "ExpenseApprovalDecision"`)).rows[0].n,0,'final authority does not fabricate approval decisions');
 }finally{await db.close();}
});
test('SQL rejects new approval decisions from operators even when a historical step names them',async()=>{
 const db=await fixture();try{
   await db.exec(`UPDATE "Employee" SET "orgRole"='OPERATOR' WHERE id=10;`);
   await assert.rejects(db.exec(`INSERT INTO "ExpenseApprovalDecision" VALUES('operator',1,1,1,1,10,now())`),/INVALID_EXPENSE_APPROVERS/);
 }finally{await db.close();}
});
async function rejectTx(db,sql,pattern){try{await assert.rejects(db.exec(`BEGIN;${sql}COMMIT;`),pattern);}finally{await db.exec('ROLLBACK');}}
test('rejection migration preserves approvals, requires reasons and prevents later decisions or payment until a new version',async()=>{
 const db=await fixture();try{
  await db.exec(`UPDATE "ExpenseRequest" SET "createdByEmployeeId"=99; INSERT INTO "ExpenseApprovalDecision" VALUES('prior',1,1,1,1,10,now());`);
  const sql=await readFile('backend/prisma/migrations/20261030120000_expense_approval_rejection/migration.sql','utf8');await db.exec(sql);await db.exec(sql);
  assert.deepEqual((await db.query(`SELECT decision,reason FROM "ExpenseApprovalDecision" WHERE id='prior'`)).rows,[{decision:'APPROVED',reason:null}]);
  const decide=(id,position,employee,decision,reason)=>`INSERT INTO "ExpenseApprovalDecision"(id,"orgId","requestId",version,position,"employeeId",decision,reason) VALUES('${id}',1,1,1,${position},${employee},'${decision}',${reason});`;
  for(const reason of ['NULL',"'   '","repeat('x',1001)"])await assert.rejects(db.exec(decide('bad',2,11,'REJECTED',reason)),/ExpenseApprovalDecision_result_check/);
  await db.exec(decide('rejected',2,11,'REJECTED',"'Incorrect invoice'"));
  await assert.rejects(db.exec(decide('later',2,11,'APPROVED','NULL')),/NOT_YOUR_TURN/);
  await assert.rejects(db.exec(`UPDATE "ExpenseApprovalDecision" SET reason='changed' WHERE id='rejected'`),/EVIDENCE_APPEND_ONLY/);
  await assert.rejects(db.exec(`DELETE FROM "ExpenseApprovalDecision" WHERE id='rejected'`),/EVIDENCE_APPEND_ONLY/);
  const allocation=`INSERT INTO "BankLedgerEvidenceAllocation"(id,"entryId","orgId","expenseItemId","requestVersion",amount) VALUES('rejected-a','rejected-pay',1,'c1',1,50);`;
  await rejectTx(db,entry('rejected-pay','EXPENSE',50,0,'OUT')+allocation,/LEDGER_EXPENSE_NOT_APPROVED/);
  await db.exec(`UPDATE "ExpenseRequest" SET version=2 WHERE id=1;`);
  await assert.rejects(db.exec(decide('stale',1,10,'APPROVED','NULL')),/NOT_YOUR_TURN/);
  await db.exec(`INSERT INTO "ExpenseApprovalDecision"(id,"orgId","requestId",version,position,"employeeId") VALUES('new-1',1,1,2,1,10),('new-2',1,1,2,2,11);`);
  await db.exec('BEGIN;'+entry('rejected-pay','EXPENSE',50,0,'OUT')+allocation.replace("'c1',1,50","'c1',2,50")+'COMMIT;');
  assert.equal((await db.query(`SELECT reason FROM "ExpenseApprovalDecision" WHERE id='rejected'`)).rows[0].reason,'Incorrect invoice');
 }finally{await db.close();}
});
test('database keeps old evidence, requires file evidence, and permits reasoned balance adjustments',async()=>{
 const db=await fixture();try{
  assert.deepEqual((await db.query(`SELECT amount::text,"evidenceNumber","evidenceType" FROM "BankLedgerEntry" WHERE id='old'`)).rows,[{amount:'1.0000',evidenceNumber:'old-ref',evidenceType:'FILE'}]);
  await assert.rejects(db.exec(entry('missing','FILE',10,0,'IN','')),/LEDGER_FILE_REQUIRED/);
  await db.exec(`INSERT INTO "PartnerTransactionCost"(id,"orgId",currency,amount) VALUES('unlinked',1,'USD',10);DELETE FROM "PartnerTransactionCost" WHERE id='unlinked';`);assert.equal((await db.query(`SELECT count(*)::int AS n FROM "PartnerTransactionCost" WHERE id='unlinked'`)).rows[0].n,0);
  await db.exec(entry('file','FILE',10));await db.exec(entry('adjust','ADJUSTMENT',5,0,'OUT',''));
  await assert.rejects(db.exec(`UPDATE "BankLedgerEntry" SET amount=999 WHERE id='file'`),/LEDGER_ENTRY_IMMUTABLE/);
 }finally{await db.close();}
});
test('invoice net receipt plus fee can match partially; missing allocations, other company and over-allocation fail',async()=>{
 const db=await fixture();try{
  await db.exec(`BEGIN;${entry('receipt','INVOICE',9980,20)}INSERT INTO "BankLedgerEvidenceAllocation"(id,"entryId","orgId","invoiceId",amount) VALUES('m1','receipt',1,'i1',10000);COMMIT;`);
  await rejectTx(db,entry('missing','INVOICE',1),/LEDGER_ALLOCATION_MISMATCH/);
  await rejectTx(db,`${entry('foreign','INVOICE',1)}INSERT INTO "BankLedgerEvidenceAllocation"(id,"entryId","orgId","invoiceId",amount) VALUES('m2','foreign',1,'i2',1);`,/foreign key/);
  await rejectTx(db,`${entry('over','INVOICE',1)}INSERT INTO "BankLedgerEvidenceAllocation"(id,"entryId","orgId","invoiceId",amount) VALUES('m3','over',1,'i1',1);`,/LEDGER_EXCEEDS_DOCUMENT/);
  await db.exec(`UPDATE "BankLedgerEntry" SET "voidedAt"=now(),"voidedBy"='actor',"voidReason"='wrong' WHERE id='receipt'`);
  await db.exec(`BEGIN;${entry('partial','INVOICE',4980,20)}INSERT INTO "BankLedgerEvidenceAllocation"(id,"entryId","orgId","invoiceId",amount) VALUES('m4','partial',1,'i1',5000);COMMIT;`);
 }finally{await db.close();}
});
test('expense item requires sequential approvals for current version, checks allocation and locks reconciled content',async()=>{
 const db=await fixture();const allocation=`INSERT INTO "BankLedgerEvidenceAllocation"(id,"entryId","orgId","expenseItemId","requestVersion",amount) VALUES('x','expense',1,'c1',1,50);`;
 try{
  await rejectTx(db,entry('expense','EXPENSE',51,1,'OUT')+allocation,/LEDGER_EXPENSE_NOT_APPROVED/);
  await assert.rejects(db.exec(`INSERT INTO "ExpenseApprovalDecision" VALUES('d2',1,1,1,2,11,now())`),/EXPENSE_APPROVAL_NOT_YOUR_TURN/);
  await db.exec(`INSERT INTO "ExpenseApprovalDecision" VALUES('d1',1,1,1,1,10,now()),('d2',1,1,1,2,11,now())`);
  await rejectTx(db,entry('expense','EXPENSE',100,1,'OUT')+allocation,/LEDGER_ALLOCATION_MISMATCH/);
  await db.exec('BEGIN;'+entry('expense','EXPENSE',51,1,'OUT')+allocation+'COMMIT;');
  await assert.rejects(db.exec(`UPDATE "PartnerTransactionCost" SET amount=90 WHERE id='c1'`),/EXPENSE_ALREADY_RECONCILED/);
  await assert.rejects(db.exec(`UPDATE "ExpenseRequest" SET version=2 WHERE id=1`),/EXPENSE_ALREADY_RECONCILED/);
  await assert.rejects(db.exec(`DELETE FROM "ExpenseApprovalDecision"`),/EVIDENCE_APPEND_ONLY/);
  await db.exec(`UPDATE "BankLedgerEntry" SET "voidedAt"=now(),"voidedBy"='actor',"voidReason"='wrong' WHERE id='expense';UPDATE "ExpenseRequest" SET version=2 WHERE id=1;`);
  await rejectTx(db,entry('expense2','EXPENSE',50,0,'OUT')+allocation.replaceAll("'expense'","'expense2'").replace("'x'","'x2'"),/LEDGER_EXPENSE_NOT_APPROVED/);
 }finally{await db.close();}
});
test('service validates invoice scope, actual receipt and fees without forcing full settlement',async()=>{
 const invoices=[{id:'i',sellerOrgId:1,invoiceNumber:'INV-1',status:'ISSUED',currencyCode:'USD',total:'10000'}];
 const tx={accountingOpeningItem:{findMany:async()=>[]},$queryRawUnsafe:async()=>[],invoice:{findFirst:async({where})=>invoices.find(i=>Object.entries(where).every(([k,v])=>k==='OR'?v.some(clause=>clause.currencyCode===i.currencyCode):i[k]===v))},bankLedgerEvidenceAllocation:{findMany:async()=>[]}};
 const body={evidenceType:'INVOICE',direction:'IN',evidenceNumber:'INV-1',amount:'4980',bankFee:'20'};
 const result=await resolveEvidence(tx,1,{currencyCode:'USD'},body);assert.equal(result.allocations[0].amount,'5000.00');
 await assert.rejects(resolveEvidence(tx,2,{currencyCode:'USD'},body),/INVOICE_NOT_FOUND/);
 await assert.rejects(resolveEvidence(tx,1,{currencyCode:'VND'},body),/INVOICE_NOT_FOUND/);
 await assert.rejects(resolveEvidence(tx,1,{currencyCode:'USD'},{...body,amount:'10000'}),/EXCEEDS_DOCUMENT/);
});
test('first transaction initializes an owned business account at zero without opening inputs, and retries keep one transaction',async()=>{
 let account=null,row=null;let creates=0;
 const tx={accountingOpeningItem:{findMany:async()=>[]},$queryRawUnsafe:async()=>[],organizationBankAccount:{findFirst:async({where})=>where.entityId===1&&where.orgId===1?{id:'master',currency:{code:'USD'},bankName:'',accountNumber:'',accountHolder:''}:null},bankLedgerAccount:{findFirst:async({where})=>account&&where.orgId===account.orgId&&(!where.id||where.id===account.id)&&(!where.entityAccountId||where.entityAccountId===account.entityAccountId)?account:null,create:async({data})=>account={id:'ledger',...data}},bankLedgerEntry:{findUnique:async()=>row,create:async({data})=>{creates++;return row={id:'entry',...data};}}};tx.$transaction=async fn=>fn(tx);
 const receipts=[],documents=[];
 tx.bankLedgerBatch={findUnique:async({where})=>receipts.find(receipt=>receipt.orgId===where.orgId_clientKey.orgId&&receipt.clientKey===where.orgId_clientKey.clientKey)||null,create:async({data})=>{receipts.push(data);return data;}};
 tx.bankLedgerDocument={create:async({data})=>{const document={id:randomUUID(),...data};documents.push(document);return document;},findFirst:async({where})=>documents.find(document=>document.id===where.id&&document.orgId===where.orgId)||null};
 tx.evidenceAttachment={findFirst:async({where})=>Object.entries(where).every(([key,value])=>attachment[key]===value)?attachment:null};
 tx.bankLedgerEntry.findFirst=async({where})=>row&&row.id===where.id&&row.orgId===where.orgId?row:null;
 tx.organization={findFirst:async()=>({id:3,name:'Vendor',ownerOrgId:1,isActive:true})};
 tx.invoice={findFirst:async({where})=>where.sellerOrgId===1&&(!where.invoiceNumber||where.invoiceNumber==='INV-BOOT')?{id:'invoice-boot',sellerOrgId:1,buyerOrgId:3,status:'ISSUED',currencyCode:'USD',invoiceNumber:'INV-BOOT',total:'1000'}:null};tx.bankLedgerEvidenceAllocation={findMany:async()=>[]};
 const body={clientKey:'11111111-1111-4111-8111-111111111111',transactionDate:'2026-01-02',direction:'IN',amount:'10',purpose:'Received',evidenceNumber:'INV-BOOT',evidenceType:'INVOICE',bankFee:'0',counterparty:{kind:'PARTNER',id:3}};
 await postLedgerEntry(tx,1,'actor','entity:master',body);await postLedgerEntry(tx,1,'actor','entity:master',body);assert.equal(creates,1);assert.equal(account.openingBalance,'0');
 await assert.rejects(postLedgerEntry(tx,2,'actor','entity:master',body),/ACCOUNT_NOT_FOUND/);
 await assert.rejects(postLedgerEntry(tx,1,'actor','entity:master',{...body,evidenceNumber:'/evidence/different.pdf'}),/RETRY_CONFLICT/);
});
test('approval service uses active employee identity and only the designated next approver',async()=>{
 const decisions=[],request={id:1,orgId:1,version:1,approvalSteps:[{id:'s1',position:1,employeeId:10},{id:'s2',position:2,employeeId:11}]};
 const tx={accountingOpeningItem:{findMany:async()=>[]},$queryRawUnsafe:async()=>[],employee:{findFirst:async({where})=>[10,11].includes(where.id)?where:null},expenseRequest:{findFirst:async()=>request},expenseApprovalDecision:{findMany:async()=>decisions,create:async({data})=>{decisions.push(data);return data;}}};tx.$transaction=async fn=>fn(tx);
 await assert.rejects(approveExpense(tx,1,11,1,1),/NOT_YOUR_TURN/);await assert.rejects(approveExpense(tx,1,99,1,1),/ACCESS_DENIED/);
 assert.equal((await approveExpense(tx,1,10,1,1)).approved,false);await approveExpense(tx,1,10,1,1);assert.equal(decisions.length,1);assert.equal((await approveExpense(tx,1,11,1,1)).approved,true);
 await assert.rejects(approveExpense(tx,1,10,1,2),/REQUEST_CHANGED/);
});

// Real SQL transactions exercise rollback, scoped paging, exact sums and retry receipts.
function ledgerDatabase(pg){
 const q=async(sql,args=[])=> (await pg.query(sql,args)).rows;
 const whereSql=(where,values)=>Object.entries(where||{}).map(([key,value])=>{
  if(key==='OR')return '('+value.map(branch=>whereSql(branch,values)).join(' OR ')+')';
  if(value===null)return `"${key}" IS NULL`;
  if(value&&typeof value==='object'&&!(value instanceof Date))return Object.entries(value).map(([op,v])=>{values.push(v);return `"${key}" ${{lt:'<',lte:'<=',gt:'>',gte:'>='}[op]} $${values.length}`;}).join(' AND ');
  values.push(value);return `"${key}"=$${values.length}`;
 }).join(' AND ')||'TRUE';
 const dates=row=>{if(!row)return null;const {__createdAt,...rest}=row;return {...rest,createdAt:new Date(__createdAt.replace(' ','T')+'Z')};};
 const model=table=>({
  findFirst:async({where,include})=>{const args=[];const row=dates((await q(`SELECT *,"createdAt"::text AS "__createdAt" FROM "${table}" WHERE ${whereSql(where,args)} LIMIT 1`,args))[0]);if(row&&include?.ledgerDocument)row.ledgerDocument=row.documentId?await model('BankLedgerDocument').findFirst({where:{id:row.documentId,orgId:row.orgId}}):null;return row;},
  findUnique:async({where,include})=>{const row=await model(table).findFirst({where:Object.values(where)[0]});if(row&&include?.allocations)row.allocations=await q(`SELECT * FROM "BankLedgerEvidenceAllocation" WHERE "entryId"=$1`,[row.id]);return row;},
  findMany:async({where,orderBy=[],skip=0,take,include})=>{const args=[],order=orderBy.map(o=>{const [key,dir]=Object.entries(o)[0];return `"${key}" ${dir}`;}).join(',');return Promise.all((await q(`SELECT *,"createdAt"::text AS "__createdAt" FROM "${table}" WHERE ${whereSql(where,args)} ${order?'ORDER BY '+order:''} OFFSET ${skip} ${take?'LIMIT '+take:''}`,args)).map(dates).map(async row=>{if(table==='BankLedgerEntry'&&include?.allocations)row.allocations=await q('SELECT * FROM \"BankLedgerEvidenceAllocation\" WHERE \"entryId\"=$1',[row.id]);return row;}));},
  create:async({data})=>{const {allocations,...fields}=data,row={id:randomUUID(),...fields},keys=Object.keys(row);const values=keys.map(key=>['entryIds','evidenceFiles','expenseComparison'].includes(key)?JSON.stringify(row[key]):row[key]);const saved=(await q(`INSERT INTO "${table}"(${keys.map(k=>'"'+k+'"').join(',')}) VALUES(${keys.map((_,i)=>'$'+(i+1)).join(',')}) RETURNING *`,values))[0];for(const allocation of allocations?.create||[])await model('BankLedgerEvidenceAllocation').create({data:{...allocation,entryId:saved.id}});return saved;},
  update:async({where,data})=>{const values=Object.values(data),sets=Object.keys(data).map((key,index)=>`"${key}"=$${index+1}`).join(',');return (await q(`UPDATE "${table}" SET ${sets} WHERE ${whereSql(where,values)} RETURNING *`,values))[0];},
  groupBy:async({by,where})=>{const args=[],fields=by.map(k=>'"'+k+'"').join(',');return (await q(`SELECT ${fields},sum(amount)::text AS total FROM "${table}" WHERE ${whereSql(where,args)} GROUP BY ${fields}`,args)).map(({total,...row})=>({...row,_sum:{amount:total}}));}
 });
 const db={bankLedgerFeeLink:{findFirst:async()=>null,findMany:async()=>[]},partnerTransactionCost:model('PartnerTransactionCost'),accountingOpeningItem:{findMany:async()=>[]},expensePaymentSchedule:{findMany:async()=>[]},changeApprovalRequest:{findMany:async()=>[],findFirst:async()=>null},organization:model('Organization'),transactionCode:{findFirst:async args=>{const row=await model('TransactionCode').findFirst(args.where.base?{where:{ownerOrgId:args.where.ownerOrgId,code:args.where.code||'BNFE',isActive:true}}:args);return row?{...row,systemDefaultId:1,taxTreatment:{code:'VAT',suffix:'E'},base:{cashDirection:'OUT',code:row.code.slice(0,3),nameEn:row.nameEn,isActive:true,expenseType:{nameEn:'Expense',isActive:true},variants:[{id:1,taxTreatmentId:row.taxTreatmentId,isActive:true,isEnabled:true}]}}:null;}},bankLedgerAccount:model('BankLedgerAccount'),bankLedgerEntry:model('BankLedgerEntry'),bankLedgerBatch:model('BankLedgerBatch'),bankLedgerSettlementLine:model('BankLedgerSettlementLine'),organizationBankAccount:{findMany:async()=>[]},$queryRawUnsafe:async(sql,...args)=>q(sql,args)};
 // Financial evidence is real fixture data, including both approval decisions.
 db.invoice={findFirst:async({where})=>(await q('SELECT * FROM "Invoice"')).find(row=>Object.entries(where).every(([k,v])=>k==='OR'?v.some(c=>c.currencyCode===row.currencyCode):row[k]===v))||null,findMany:async({where})=>(await q('SELECT * FROM "Invoice"')).filter(row=>row.sellerOrgId===where.sellerOrgId&&(!where.id?.in||where.id.in.includes(row.id)))};
 db.partnerTransactionCost={findFirst:async({where})=>(await q('SELECT * FROM "PartnerTransactionCost"')).find(row=>row.id===where.id&&row.orgId===where.orgId)||null,findMany:async({where})=>(await q('SELECT * FROM "PartnerTransactionCost"')).filter(row=>row.orgId===where.orgId&&(!where.id?.in||where.id.in.includes(row.id)))};
 db.expenseRequest={findFirst:async({where})=>{const row=(await q('SELECT * FROM "ExpenseRequest" WHERE id=$1 AND "orgId"=$2',[where.id,where.orgId]))[0];return row?{...row,approvalSteps:await q('SELECT * FROM "ExpenseRequestApprovalStep" WHERE "requestId"=$1 ORDER BY position',[row.id])}:null;}};
 db.expenseApprovalDecision={findMany:async({where})=>q('SELECT * FROM "ExpenseApprovalDecision" WHERE "requestId"=$1 AND "orgId"=$2 AND version=$3',[where.requestId,where.orgId,where.version])};
 db.bankLedgerEvidenceAllocation={findMany:async({where})=>{const values=[where.orgId],filters=['a."orgId"=$1','e."voidedAt" IS NULL'];for(const key of ['invoiceId','expenseItemId'])if(where[key]){values.push(where[key]);filters.push(`a."${key}"=$${values.length}`);}return q('SELECT a.* FROM "BankLedgerEvidenceAllocation" a JOIN "BankLedgerEntry" e ON e.id=a."entryId" WHERE '+filters.join(' AND '),values);}};
 db.fixtureFinancialRows=async rows=>{for(const row of rows){
  if(row.evidenceType==='INVOICE'&&row.evidenceNumber.startsWith('fixture:')){const account=(await q('SELECT "currencyCode" FROM "BankLedgerAccount" WHERE id=$1',[row.accountId]))[0];if(account)await q(`INSERT INTO "Invoice"(id,"sellerOrgId",status,"currencyCode",total,"invoiceNumber","buyerOrgId") VALUES($1,1,'ISSUED',$2,1000000,$1,3) ON CONFLICT DO NOTHING`,[row.evidenceNumber,account.currencyCode]);}
  if(row.evidenceType==='EXPENSE'&&row.expenseItems?.[0]?.itemId.startsWith('fixture:')){const id=row.expenseItems[0].itemId;if((await q('SELECT id FROM "PartnerTransactionCost" WHERE id=$1',[id])).length)continue;const requestId=(await q('SELECT least(coalesce(min(id),0),0)-1 AS id FROM "ExpenseRequest"'))[0].id;await q('INSERT INTO "ExpenseRequest"(id,"orgId",version) VALUES($1,1,1)',[requestId]);for(const [position,employee] of [[1,10],[2,11]]){await q('INSERT INTO "ExpenseRequestApprovalStep"(id,"orgId","requestId",position,"employeeId") VALUES($1,1,$2,$3,$4)',[randomUUID(),requestId,position,employee]);await q('INSERT INTO "ExpenseApprovalDecision"(id,"orgId","requestId",version,position,"employeeId","createdAt") VALUES($1,1,$2,1,$3,$4,now())',[randomUUID(),requestId,position,employee]);}await q(`INSERT INTO "PartnerTransactionCost"(id,"orgId","expenseRequestId","expenseRequestLine",currency,amount,description,"partnerOrgId") VALUES($1,1,$2,1,'USD',$3,'Fixture payment',3)`,[id,requestId,row.amount]);}
 }};
 // Identity enrichment is a boundary double in this historical minimal schema.
 db.bankLedgerDocument=model('BankLedgerDocument');
 db.evidenceAttachment={findFirst:async({where})=>Object.entries(where).every(([key,value])=>attachment[key]===value)?attachment:null};
 // The dedicated ledger-counterparty-names test verifies its company/FK query.
 const organizationFindMany=db.organization.findMany;
 db.organization.findMany=async args=>args.where?.id?.in
  ?(await q('SELECT id,name FROM "Organization" WHERE id=ANY($1::int[]) AND "ownerOrgId"=$2',[args.where.id.in,args.where.OR[0].ownerOrgId]))
  :organizationFindMany(args);
 db.companyPartnerLink={findMany:async()=>[]};db.companyIdentityLink={findMany:async()=>[]};
 const rawQuery=db.$queryRawUnsafe;
 db.$queryRawUnsafe=async(sql,...args)=>sql.includes('FROM "PartnerContact"')||sql.includes('LEFT JOIN "CompanyProfileDefault"')?[]:rawQuery(sql,...args);
 db.$transaction=async run=>{await pg.exec('BEGIN ISOLATION LEVEL SERIALIZABLE');try{const result=await run(db);await pg.exec('COMMIT');return result;}catch(error){await pg.exec('ROLLBACK');throw error;}};
 return db;
}
// Newly posted file evidence uses full paths; historical SQL fixtures below retain their originals.
const batchRow=(extra={})=>{const clientKey=randomUUID(),out=extra.direction==='OUT';return {clientKey,accountId:'a',transactionDate:'2026-01-02',direction:'IN',amount:'10',purpose:'Receipt',remark:'Receipt',evidenceType:out?'EXPENSE':'INVOICE',counterparty:null,evidenceNumber:out?'':'fixture:'+clientKey,...(out?{expenseItems:[{itemId:'fixture:'+clientKey,amount:extra.amount||'10'}]}:{}),...extra};};

test('target balance reconciliation appends exact differences atomically, including zero/negative targets and safe retries',async()=>{
 const pg=await fixture(),db=ledgerDatabase(pg);try{
  await pg.exec(`INSERT INTO "TransactionCode"(id,"ownerOrgId",code,"nameEn","isActive","baseId","taxTreatmentId") VALUES(104,1,'FADE','Funds adjustment',true,1,1);`);
  db.employee={findFirst:async({where})=>(await pg.query('SELECT id FROM "Employee" WHERE id=$1 AND "orgId"=$2 AND status=$3 AND "orgRole"=$4',[where.id,where.orgId,where.status,where.orgRole])).rows[0]};
  await pg.exec(`INSERT INTO "BankLedgerAccount"(id,"orgId","clientKey","bankName","accountNumber","accountHolder","currencyCode","openingDate","openingBalance","createdBy") VALUES('vnd',1,'vnd','B','002','C','VND','2026-01-01',0,'actor'),('krw',1,'krw','B','003','C','KRW','2026-01-01',0,'actor');`);
  const scope={orgId:1,actorId:10,actor:'admin@example.com'},body={clientKey:randomUUID(),reason:'Bank reconciliation',accounts:[{accountId:'a',currencyCode:'USD',expectedBalance:'1.00',targetBalance:'1000.25'},{accountId:'vnd',currencyCode:'VND',expectedBalance:'0',targetBalance:'0'},{accountId:'krw',currencyCode:'KRW',expectedBalance:'0',targetBalance:'-10'}]};
  const result=await reconcileLedgerBalances(db,scope,body);assert.equal(result.entryIds.length,2);
  const rows=(await pg.query('SELECT "accountId",direction,amount::text,purpose,"evidenceType","accountingCodeId","createdBy","transactionDate" FROM "BankLedgerEntry" WHERE id=ANY($1::text[]) ORDER BY "accountId"',[result.entryIds])).rows;
  assert.deepEqual(rows.map(row=>[row.accountId,row.direction,row.amount]),[['a','IN','999.2500'],['krw','OUT','10.0000']]);assert.ok(rows.every(row=>row.purpose===body.reason&&row.evidenceType==='ADJUSTMENT'&&row.accountingCodeId===104&&row.createdBy===scope.actor));
  const today=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Ho_Chi_Minh',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());assert.ok(rows.every(row=>row.transactionDate===today));
  assert.deepEqual(await reconcileLedgerBalances(db,scope,body),result);
  await assert.rejects(reconcileLedgerBalances(db,scope,{...body,reason:'Changed retry'}),/RETRY_CONFLICT/);
  const count=async()=>Number((await pg.query('SELECT count(*) AS n FROM "BankLedgerEntry"')).rows[0].n),before=await count();
  // A later stale account must roll back the entire request, including an earlier valid one.
  await assert.rejects(reconcileLedgerBalances(db,scope,{...body,clientKey:randomUUID(),accounts:[{accountId:'a',currencyCode:'USD',expectedBalance:'1000.25',targetBalance:'0'},{accountId:'krw',currencyCode:'KRW',expectedBalance:'0',targetBalance:'5'}]}),/BALANCE_CHANGED/);assert.equal(await count(),before);
  const zero={...body,clientKey:randomUUID(),accounts:[{accountId:'a',currencyCode:'USD',expectedBalance:'1000.25',targetBalance:'0'}]};await reconcileLedgerBalances(db,scope,zero);
  assert.deepEqual(await reconcileLedgerBalances(db,scope,body),result,'a successful retry must not reset later balances');
  const noop={...body,clientKey:randomUUID(),accounts:[{accountId:'a',currencyCode:'USD',expectedBalance:'0',targetBalance:'0'}]};assert.deepEqual(await reconcileLedgerBalances(db,scope,noop),{entryIds:[]});assert.deepEqual(await reconcileLedgerBalances(db,scope,noop),{entryIds:[]});
  for(const actorId of [11,999])await assert.rejects(reconcileLedgerBalances(db,{...scope,actorId},body),/ADMIN_REQUIRED/);
  await pg.exec('UPDATE "Employee" SET status=\'INACTIVE\' WHERE id=10');await assert.rejects(reconcileLedgerBalances(db,scope,body),/ADMIN_REQUIRED/);await pg.exec('UPDATE "Employee" SET status=\'ACTIVE\' WHERE id=10');
  await assert.rejects(reconcileLedgerBalances(db,{...scope,orgId:2},body),/ADMIN_REQUIRED/);
  for(const account of [{...noop.accounts[0],accountId:'foreign'},{...noop.accounts[0],currencyCode:'VND'}])await assert.rejects(reconcileLedgerBalances(db,scope,{...noop,clientKey:randomUUID(),accounts:[account]}),/ACCOUNT_NOT_FOUND/);
  await assert.rejects(reconcileLedgerBalances(db,scope,{...noop,accounts:[noop.accounts[0],noop.accounts[0]]}),/INVALID_BATCH/);
  for(const targetBalance of ['1.001','NaN','1e2'])await assert.rejects(reconcileLedgerBalances(db,scope,{...noop,accounts:[{...noop.accounts[0],targetBalance}]}),/INVALID_AMOUNT/);
 }finally{await pg.close();}
});
test('classification backfill permits only whitelisted adjustment codes and preserves every financial field',async()=>{
 const pg=await fixture();try{
  const {classificationGuard}=require('../backend/scripts/setup-funds-adjustment.js');
  const id=randomUUID();await pg.query(`INSERT INTO "BankLedgerEntry"(id,"orgId","accountId","clientKey","transactionDate",direction,amount,purpose,"evidenceNumber","evidenceType","createdBy") VALUES($1,1,'a',$1,'2026-01-01','IN',10,'balancing','','ADJUSTMENT','krsailer82@gmail.com')`,[id]);
  const original=(await pg.query(`SELECT pg_get_functiondef('baro_ledger_evidence_entry_guard()'::regprocedure) AS definition`)).rows[0].definition;
  await pg.exec(classificationGuard(original,[{id,orgId:1,codeId:100}]));
  for(const change of ['amount=11','purpose=\'Changed\'','"orgId"=2'])await assert.rejects(pg.query(`UPDATE "BankLedgerEntry" SET "accountingCodeId"=100,${change} WHERE id=$1`,[id]),/IMMUTABLE/);
  await assert.rejects(pg.query(`UPDATE "BankLedgerEntry" SET "accountingCodeId"=101 WHERE id=$1`,[id]),/IMMUTABLE/);
  await pg.query(`UPDATE "BankLedgerEntry" SET "accountingCodeId"=100 WHERE id=$1`,[id]);
  assert.equal(Number((await pg.query(`SELECT amount FROM "BankLedgerEntry" WHERE id=$1`,[id])).rows[0].amount),10);
  await pg.exec(original);await assert.rejects(pg.query(`UPDATE "BankLedgerEntry" SET "accountingCodeId"=101 WHERE id=$1`,[id]),/IMMUTABLE/);
 }finally{await pg.close();}
});

test('explicit remarks stay separate from code descriptions through batch retry and replacement',async()=>{
 const pg=await fixture(),db=ledgerDatabase(pg);try{
  const row=batchRow({entryKind:'BANK',accountingCodeId:100,purpose:'Ignored code description',remark:'Original bank remark'});
  const body={schemaVersion:2,accountingCodeVersion:1,clientKey:randomUUID(),rows:[row]};
  const original=await postLedgerBatch(db,1,'actor',body),id=original.entryIds[0];
  const read=async id=>(await pg.query('SELECT purpose,"accountingCodeId","voidedAt" FROM "BankLedgerEntry" WHERE id=$1',[id])).rows[0];
  assert.equal((await read(id)).purpose,'Original bank remark');
  await pg.exec(`UPDATE "TransactionCode" SET "nameEn"='Changed catalogue description' WHERE id=100`);
  assert.deepEqual(await postLedgerBatch(db,1,'actor',body),original);
  await assert.rejects(postLedgerBatch(db,1,'actor',{...body,rows:[{...row,remark:'Changed retry remark'}]}),/RETRY_CONFLICT/);
  const replacement=await replaceLedgerEntry(db,1,'actor',id,{...body,clientKey:randomUUID(),rows:[{...row,clientKey:randomUUID(),accountingCodeId:101,remark:'Edited bank remark'}]});
  assert.equal((await read(replacement.entryIds[0])).purpose,'Edited bank remark');assert.equal((await read(replacement.entryIds[0])).accountingCodeId,101);assert.equal((await read(id)).purpose,'Original bank remark');assert.ok((await read(id)).voidedAt);
  // The shared request REMARK is optional; blank preserves code-based descriptions.
  const blank=await postLedgerBatch(db,1,'actor',{...body,clientKey:randomUUID(),rows:[{...row,clientKey:randomUUID(),remark:''}]});
  assert.equal((await read(blank.entryIds[0])).purpose,'Changed catalogue description');
  for(const remark of [null,'x'.repeat(1001)])await assert.rejects(postLedgerBatch(db,1,'actor',{...body,clientKey:randomUUID(),rows:[{...row,clientKey:randomUUID(),remark}]}),/INVALID_INPUT/);
 }finally{await pg.close();}
});
test('approval overview filters date, company, participant and current status in SQL before paging',async()=>{
 const pg=await fixture(),db=ledgerDatabase(pg);try{
  await pg.exec(`ALTER TABLE "Employee" ADD COLUMN "gradeId" INTEGER;
   CREATE TABLE "EmployeeGradeSet"(id INTEGER,"orgId" INTEGER,"isActive" BOOLEAN);
   CREATE TABLE "EmployeeGrade"(id INTEGER,"orgId" INTEGER,"setId" INTEGER,"isActive" BOOLEAN,"sortOrder" INTEGER);
   ALTER TABLE "ExpenseApprovalDecision" ADD COLUMN "actingEmployeeId" INTEGER;`);
  const delegation=await readFile('backend/prisma/migrations/20261106150000_approval_vacancy_delegation/migration.sql','utf8');
  await pg.exec(delegation.match(/CREATE OR REPLACE FUNCTION baro_approval_delegate_allowed[\s\S]*?\$\$;/)[0]);
  await pg.exec(await readFile('backend/prisma/migrations/20261030120000_expense_approval_rejection/migration.sql','utf8'));
  await pg.exec(await readFile('backend/prisma/migrations/20261030170000_admin_drafter_final_authority/migration.sql','utf8'));
  await pg.exec(`ALTER TABLE "ExpenseRequest" ADD COLUMN "deletedAt" TIMESTAMP,ADD COLUMN "requestDate" TEXT,ADD COLUMN "managementNumber" TEXT;UPDATE "ExpenseRequest" SET "requestDate"='2026-10-10',"createdByEmployeeId"=99;
   INSERT INTO "ExpenseRequest"(id,"orgId",version,"createdByEmployeeId","requestDate") VALUES(2,1,1,10,'2026-10-11'),(3,1,1,99,'2026-10-12'),(4,1,1,99,'2026-10-13'),(5,2,1,10,'2026-10-14'),(6,1,1,10,'2025-10-10');
   INSERT INTO "ExpenseRequestApprovalStep" VALUES('3a',1,3,1,10),('3b',1,3,2,11),('4a',1,4,1,10);
   INSERT INTO "ExpenseApprovalDecision"(id,"orgId","requestId",version,position,"employeeId",decision,reason) VALUES('progress',1,3,1,1,10,'APPROVED',NULL),('reject',1,4,1,1,10,'REJECTED','Incorrect');`);
  db.employee={findFirst:async({where})=>(await pg.query(`SELECT * FROM "Employee" WHERE id=$1 AND "orgId"=$2 AND status='ACTIVE'`,[where.id,where.orgId])).rows[0]};
  db.expenseRequest={findMany:async({where})=>{assert.equal(where.orgId,1);return (await pg.query(`SELECT * FROM "ExpenseRequest" WHERE "orgId"=$1 AND id=ANY($2::int[])`,[where.orgId,where.id.in])).rows;}};
  const query={start:'2026-10-01',end:'2026-10-20'};
  let report=await listApprovalOverview(db,1,10,query);assert.equal(report.total,2);assert.deepEqual(report.rows.map(row=>row.status),['IN_REVIEW','REQUESTED']);
  report=await listApprovalOverview(db,1,10,{...query,status:'ALL'});assert.equal(report.total,4);assert.deepEqual(report.rows.map(row=>row.id),[4,3,2,1]);
  report=await listApprovalOverview(db,1,10,{...query,status:'APPROVED'});assert.deepEqual(report.rows.map(row=>row.id),[2]);
  await pg.exec(`UPDATE "ExpenseRequest" SET version=2 WHERE id=3`);report=await listApprovalOverview(db,1,10,query);assert.equal(report.rows[0].status,'REQUESTED');
  await pg.exec(`UPDATE "Employee" SET "orgRole"='OPERATOR' WHERE id=10`);report=await listApprovalOverview(db,1,10,{...query,status:'ALL'});assert.deepEqual(report.rows.map(row=>row.id),[2]);
  await assert.rejects(listApprovalOverview(db,2,10,query),/ACCESS_DENIED/);
  await assert.rejects(listApprovalOverview(db,1,10,{...query,pageSize:1000}),/INVALID_APPROVAL_VIEW/);
 }finally{await pg.close();}
});
test('coded ledger edits replace atomically, preserve history and reject stale, foreign or inactive codes; deletion is audited and retry-safe',async()=>{
 const pg=await fixture(),db=ledgerDatabase(pg);try{
  const row=batchRow({entryKind:'BANK',accountingCodeId:100,purpose:'',amount:'100'}),original=await postLedgerBatch(db,1,'actor',{schemaVersion:2,accountingCodeVersion:1,clientKey:randomUUID(),rows:[row]}),id=original.entryIds[0];
  const body={schemaVersion:2,accountingCodeVersion:1,clientKey:randomUUID(),rows:[{...row,clientKey:randomUUID(),accountingCodeId:101,amount:'150'}]};
  const replacement=await replaceLedgerEntry(db,1,'actor',id,body);assert.deepEqual(await replaceLedgerEntry(db,1,'actor',id,body),replacement);
  const history=(await pg.query(`SELECT amount::text,"voidedAt","revisesEntryId" FROM "BankLedgerEntry" WHERE id IN ($1,$2) ORDER BY amount`,[id,replacement.entryIds[0]])).rows;
  assert.equal(history[0].amount,'100.0000');assert.ok(history[0].voidedAt);assert.equal(history[1].revisesEntryId,id);
  assert.equal((await listLedgerActivity(db,1,{start:'2026-01-01',end:'2026-01-31'})).accounts[0].currentBalance,'151.00');
  await assert.rejects(replaceLedgerEntry(db,1,'actor',id,{...body,clientKey:randomUUID()}),/ENTRY_CHANGED/);
  await assert.rejects(replaceLedgerEntry(db,1,'actor',id,{...body,rows:[{...body.rows[0],amount:'151'}]}),/RETRY_CONFLICT/);
  const nextId=replacement.entryIds[0];
  for(const code of [102,103])await assert.rejects(replaceLedgerEntry(db,1,'actor',nextId,{...body,clientKey:randomUUID(),rows:[{...body.rows[0],clientKey:randomUUID(),accountingCodeId:code}]}),/ACCOUNTING_CODE_INVALID/);
  assert.equal((await pg.query(`SELECT "voidedAt" FROM "BankLedgerEntry" WHERE id=$1`,[nextId])).rows[0].voidedAt,null,'failed replacement restores the active original');
  await assert.rejects(replaceLedgerEntry(db,2,'actor',nextId,body),/NOT_FOUND/);
  await assert.rejects(deleteLedgerEntry(db,1,'actor',nextId,' '),/INVALID_INPUT/);
  const deleted=await deleteLedgerEntry(db,1,'actor',nextId,'Wrong transaction');await deleteLedgerEntry(db,1,'actor',nextId,'Repeated request');assert.equal(deleted.voidReason,'Wrong transaction');
  const visible=await listLedgerActivity(db,1,{start:'2026-01-01',end:'2026-01-31',includeVoided:'0'});assert.equal(visible.rows.length,1);assert.equal(visible.accounts[0].currentBalance,'1.00');
  await assert.rejects(pg.exec(`DELETE FROM "TransactionCode" WHERE id=100`),/foreign key/);
  await assert.rejects(pg.query(`DELETE FROM "BankLedgerEntry" WHERE id=$1`,[id]),/EVIDENCE_APPEND_ONLY/);
 }finally{await pg.close();}
});
test('net receipts and separate fees/write-offs settle invoices exactly without changing cash twice',async()=>{
 const pg=await fixture(),db=ledgerDatabase(pg);try{
  db.invoice={findMany:async({where})=>(await pg.query('SELECT id,"invoiceNumber" FROM "Invoice" WHERE "sellerOrgId"=$1 AND id=ANY($2::text[])',[where.sellerOrgId,where.id.in])).rows,findFirst:async({where})=>(await pg.query(`SELECT * FROM "Invoice" WHERE "sellerOrgId"=$1 AND ${where.id?'id':'"invoiceNumber"'}=$2 AND status='ISSUED' AND "currencyCode"=$3`,[where.sellerOrgId,where.id||where.invoiceNumber,(where.currencyCode||'USD')])).rows[0]};
  db.bankLedgerEvidenceAllocation={findMany:async({where})=>(await pg.query(`SELECT a.* FROM "BankLedgerEvidenceAllocation" a JOIN "BankLedgerEntry" e ON e.id=a."entryId" WHERE a."orgId"=$1 AND a."invoiceId"=$2 AND e."voidedAt" IS NULL`,[where.orgId,where.invoiceId])).rows};
  const main=batchRow({entryKind:'BANK',evidenceType:'INVOICE',evidenceNumber:'INV-1',amount:'990'}),fee={entryKind:'FEE',clientKey:randomUUID(),parentClientKey:main.clientKey,amount:'10',purpose:'Withheld bank fee'},body={clientKey:randomUUID(),rows:[main,fee]};
  const first=await postLedgerBatch(db,1,'actor',body);assert.deepEqual(await postLedgerBatch(db,1,'actor',body),first);
  assert.deepEqual((await pg.query(`SELECT amount::text,"bankFee"::text,"writeOffAmount"::text FROM "BankLedgerEntry" WHERE id=$1`,[first.entryIds[0]])).rows,[{amount:'990.0000',bankFee:'10.0000',writeOffAmount:'0.0000'}]);
  assert.equal((await pg.query(`SELECT amount::text FROM "BankLedgerEvidenceAllocation" WHERE "entryId"=$1`,[first.entryIds[0]])).rows[0].amount,'1000.0000');
  assert.equal((await listLedgerActivity(db,1,{start:'2026-01-01',end:'2026-01-31'})).accounts[0].currentBalance,'991.00');
  await assert.rejects(postLedgerBatch(db,1,'actor',{...body,rows:[main,{...fee,amount:'11'}]}),/RETRY_CONFLICT/);
  const second=batchRow({entryKind:'BANK',evidenceType:'INVOICE',evidenceNumber:'INV-1',amount:'900'}),loss={entryKind:'WRITEOFF',clientKey:randomUUID(),parentClientKey:second.clientKey,amount:'100',purpose:'Customer unable to pay'};
  await postLedgerBatch(db,1,'actor',{clientKey:randomUUID(),rows:[second,loss]});
  await assert.rejects(postLedgerBatch(db,1,'actor',{clientKey:randomUUID(),rows:[second]}),/RETRY_CONFLICT/);
  assert.equal((await pg.query(`SELECT sum(amount)::text AS total FROM "BankLedgerEvidenceAllocation"`)).rows[0].total,'2000.0000');
  assert.equal((await listLedgerActivity(db,1,{start:'2026-01-01',end:'2026-01-31'})).accounts[0].currentBalance,'1891.00');
  await assert.rejects(pg.exec(`UPDATE "BankLedgerSettlementLine" SET amount=99`),/EVIDENCE_APPEND_ONLY/);
  await assert.rejects(pg.query(`INSERT INTO "BankLedgerSettlementLine"(id,"orgId","entryId","clientKey",kind,amount,purpose,"createdBy") VALUES('late',1,$1,'late','FEE',1,'Late fee','actor')`,[first.entryIds[0]]),/ENTRY_IMMUTABLE/);
  const broken=batchRow({entryKind:'BANK',evidenceType:'INVOICE',evidenceNumber:'INV-1'}),before=(await pg.query(`SELECT count(*)::int AS n FROM "BankLedgerEntry"`)).rows[0].n;
  await assert.rejects(postLedgerBatch(db,1,'actor',{clientKey:randomUUID(),rows:[broken,{...loss,clientKey:randomUUID(),parentClientKey:broken.clientKey,purpose:'   '}]}),/INVALID_INPUT/);
  assert.equal((await pg.query(`SELECT count(*)::int AS n FROM "BankLedgerEntry"`)).rows[0].n,before);
  await pg.query(`UPDATE "BankLedgerEntry" SET "voidedAt"=now(),"voidedBy"='actor',"voidReason"='wrong' WHERE id=$1`,[first.entryIds[0]]);
  assert.equal((await db.bankLedgerEvidenceAllocation.findMany({where:{orgId:1,invoiceId:'i1'}})).reduce((sum,row)=>sum+Number(row.amount),0),1000);
 }finally{await pg.close();}
});
test('settlement lines require the same transaction, exact totals, document type and company scope',async()=>{
 const pg=await fixture();try{
  const base=entry('typed','INVOICE',990).replace('"bankFee")','"bankFee","settlementMode")').replace("'INVOICE',0)","'INVOICE',10,'ROWS')");
  const allocation=`INSERT INTO "BankLedgerEvidenceAllocation"(id,"entryId","orgId","invoiceId",amount) VALUES('typed-a','typed',1,'i1',1000);`;
  const child=`INSERT INTO "BankLedgerSettlementLine"(id,"orgId","entryId","clientKey",kind,amount,purpose,"createdBy") VALUES('typed-fee',1,'typed','typed-fee','FEE',10,'Fee','actor');`;
  await rejectTx(pg,base+allocation,/LEDGER_SETTLEMENT_MISMATCH/);
  await rejectTx(pg,base+allocation+child.replace("'FEE',10","'FEE',9"),/LEDGER_SETTLEMENT_MISMATCH/);
  await rejectTx(pg,base+allocation+child.replace("'typed-fee',1,","'typed-fee',2,"),/LEDGER_INVALID_SETTLEMENT/);
  await pg.exec('BEGIN;'+base+allocation+child+'COMMIT;');
  await assert.rejects(pg.exec(child.replaceAll('typed-fee','late-fee')),/LEDGER_ENTRY_IMMUTABLE/);
  await pg.exec(await readFile('backend/prisma/migrations/20261030150000_ledger_settlement_lines/migration.sql','utf8'));
  assert.equal((await pg.query(`SELECT count(*)::int AS n FROM "BankLedgerSettlementLine"`)).rows[0].n,1);
 }finally{await pg.close();}
});

test('expense fees are included in actual withdrawal, require current approval and do not increase item payments',async()=>{
 const pg=await fixture(),db=ledgerDatabase(pg);try{
  await pg.exec(`UPDATE "ExpenseRequest" SET "createdByEmployeeId"=99; INSERT INTO "ExpenseApprovalDecision" VALUES('pay-1',1,1,1,1,10,now());`);
  db.partnerTransactionCost={findMany:async()=> (await pg.query(`SELECT * FROM "PartnerTransactionCost" WHERE id='c1'`)).rows,findFirst:async()=> (await pg.query(`SELECT * FROM "PartnerTransactionCost" WHERE id='c1'`)).rows[0]};
  db.expenseRequest={findFirst:async()=>{const row=(await pg.query(`SELECT * FROM "ExpenseRequest" WHERE id=1`)).rows[0];return {...row,approvalSteps:(await pg.query(`SELECT * FROM "ExpenseRequestApprovalStep" WHERE "requestId"=1 ORDER BY position`)).rows};}};
  db.expenseApprovalDecision={findMany:async({where})=>(await pg.query(`SELECT * FROM "ExpenseApprovalDecision" WHERE "requestId"=1 AND version=$1`,[where.version])).rows};
  db.bankLedgerEvidenceAllocation={findMany:async({where})=>(await pg.query(`SELECT a.* FROM "BankLedgerEvidenceAllocation" a JOIN "BankLedgerEntry" e ON e.id=a."entryId" WHERE a."expenseItemId"=$1 AND e."voidedAt" IS NULL`,[where.expenseItemId])).rows};
  const main=batchRow({entryKind:'BANK',direction:'OUT',evidenceType:'EXPENSE',evidenceNumber:'',amount:'101',expenseRequestId:1,expenseVersion:1,expenseItems:[{itemId:'c1',amount:'100'}]}),fee={entryKind:'FEE',clientKey:randomUUID(),parentClientKey:main.clientKey,amount:'1',purpose:'Transfer fee'};
  const before=(await pg.query(`SELECT count(*)::int AS n FROM "BankLedgerEntry"`)).rows[0].n;
  await assert.rejects(postLedgerBatch(db,1,'actor',{clientKey:randomUUID(),rows:[batchRow({entryKind:'BANK'}),main,fee]}),/LEDGER_ROW:2:LEDGER_EXPENSE_NOT_APPROVED/);
  assert.equal((await pg.query(`SELECT count(*)::int AS n FROM "BankLedgerEntry"`)).rows[0].n,before,'an unapproved expense rolls back every row');
  await pg.exec(`INSERT INTO "ExpenseApprovalDecision" VALUES('pay-2',1,1,1,2,11,now())`);
  await assert.rejects(postLedgerBatch(db,1,'actor',{clientKey:randomUUID(),rows:[{...main,expenseVersion:2},fee]}),/EXPENSE_REQUEST_CHANGED/);
  await assert.rejects(postLedgerBatch(db,1,'actor',{clientKey:randomUUID(),rows:[main,{...fee,entryKind:'WRITEOFF'}]}),/INVALID_SETTLEMENT/);
  await assert.rejects(postLedgerBatch(db,1,'actor',{clientKey:randomUUID(),rows:[main,{...fee,parentClientKey:randomUUID()}]}),/INVALID_SETTLEMENT/);
  const result=await postLedgerBatch(db,1,'actor',{clientKey:randomUUID(),rows:[main,fee]});
  assert.equal((await pg.query(`SELECT amount::text FROM "BankLedgerEvidenceAllocation" WHERE "entryId"=$1`,[result.entryIds[0]])).rows[0].amount,'100.0000');
  assert.equal((await listLedgerActivity(db,1,{start:'2026-01-01',end:'2026-01-31'})).accounts[0].currentBalance,'-100.00');
 }finally{await pg.close();}
});
test('multi-row save is atomic, receipts prevent changed or duplicate retries, and foreign accounts roll back the whole save',async()=>{
 const pg=await fixture(),db=ledgerDatabase(pg);try{
  await assert.rejects(postLedgerBatch(db,1,'actor',{clientKey:randomUUID(),evidenceFiles:[],rows:[batchRow({evidenceType:'FILE',counterparty:{kind:'PARTNER',id:3},evidenceNumber:'/evidence/scan.pdf'}),batchRow()]}),/LEDGER_ROW:1:LEDGER_FILE_REQUIRED/);
  await assert.rejects(postLedgerBatch(db,1,'actor',{clientKey:randomUUID(),rows:[batchRow(),batchRow({amount:'0'})]}),/LEDGER_ROW:2:LEDGER_INVALID_AMOUNT/);
  assert.equal((await pg.query(`SELECT count(*)::int AS n FROM "BankLedgerEntry"`)).rows[0].n,1);
  assert.equal((await pg.query(`SELECT count(*)::int AS n FROM "BankLedgerBatch"`)).rows[0].n,0);
  const body={clientKey:randomUUID(),rows:[batchRow({evidenceType:'ADJUSTMENT',evidenceNumber:'',amount:'100'}),batchRow({direction:'OUT',amount:'20'})]};
  const first=await postLedgerBatch(db,1,'actor',body);assert.deepEqual(await postLedgerBatch(db,1,'actor',body),first);
  assert.equal((await pg.query(`SELECT count(*)::int AS n FROM "BankLedgerEntry"`)).rows[0].n,3);
  await assert.rejects(postLedgerBatch(db,1,'actor',{...body,rows:[{...body.rows[0],amount:'99'},body.rows[1]]}),/RETRY_CONFLICT/);
  await assert.rejects(postLedgerBatch(db,1,'actor',{clientKey:randomUUID(),rows:[batchRow(),batchRow({accountId:'foreign'})]}),/LEDGER_ROW:2:LEDGER_ACCOUNT_NOT_FOUND/);
  assert.equal((await pg.query(`SELECT count(*)::int AS n FROM "BankLedgerEntry"`)).rows[0].n,3);
  await assert.rejects(pg.exec(`DELETE FROM "BankLedgerBatch"`),/EVIDENCE_APPEND_ONLY/);
 }finally{await pg.close();}
});
test('all-account activity and modal totals keep currencies separate and balances scoped to each account',async()=>{
 const pg=await fixture(),db=ledgerDatabase(pg);try{
  await pg.exec(`INSERT INTO "BankLedgerAccount"(id,"orgId","clientKey","bankName","accountNumber","accountHolder","currencyCode","openingDate","openingBalance","createdBy") VALUES('b',1,'b','B','002','C','USD','2026-01-01',0,'actor'),('c',1,'c','B','003','C','VND','2026-01-01',0,'actor'),('foreign',2,'f','B','f','C','USD','2026-01-01',999,'actor')`);
  await postLedgerBatch(db,1,'actor',{clientKey:randomUUID(),rows:[batchRow({amount:'100'}),batchRow({accountId:'b',direction:'OUT',amount:'5'}),batchRow({accountId:'c',amount:'200'})]});
  const result=await listLedgerActivity(db,1,{start:'2026-01-02',end:'2026-01-02'});assert.equal(result.rows.length,3);assert.equal(result.accounts.length,3);
  assert.equal(result.rows.find(r=>r.accountId==='a').balance,'101.00');assert.equal(result.rows.find(r=>r.accountId==='b').balance,'-5.00');
  assert.equal(result.currencyTotals.find(r=>r.currencyCode==='USD').currentBalance,'96.00');assert.equal(result.currencyTotals.find(r=>r.currencyCode==='VND').currentBalance,'200');
  const filtered=await listLedgerActivity(db,1,{start:'2026-01-02',end:'2026-01-02',accountId:'b'});assert.equal(filtered.rows.length,1);assert.equal(filtered.accounts.length,3);
  await assert.rejects(listLedgerActivity(db,1,{start:'2026-01-02',end:'2026-01-02',accountId:'foreign'}),/ACCOUNT_NOT_FOUND/);
 }finally{await pg.close();}
});
test('all-account pagination includes the prior running balance and voided rows do not affect totals',async()=>{
 const pg=await fixture(),db=ledgerDatabase(pg);try{
  await pg.exec(`INSERT INTO "BankLedgerEntry"(id,"orgId","accountId","clientKey","transactionDate",direction,amount,purpose,"evidenceNumber","createdBy") SELECT 'bulk'||lpad(n::text,3,'0'),1,'a','bulk'||n,'2026-01-02','IN',1,'Batch','scan.pdf','actor' FROM generate_series(1,101) n;UPDATE "BankLedgerEntry" SET "voidedAt"=now(),"voidedBy"='actor',"voidReason"='wrong' WHERE id='bulk001'`);
  const first=await listLedgerActivity(db,1,{start:'2026-01-02',end:'2026-01-02',page:0});
  assert.equal(first.rows.length,100);assert.equal(first.hasMore,true);
  assert.equal(first.rows[0].id,'bulk101');assert.equal(first.rows[0].balance,'101.00');
  assert.equal(first.rows[99].id,'bulk002');assert.equal(first.rows[99].balance,'2.00');
  const result=await listLedgerActivity(db,1,{start:'2026-01-02',end:'2026-01-02',page:1});assert.equal(result.rows.length,1);assert.equal(result.rows[0].id,'bulk001');assert.equal(result.rows[0].balance,'1.00');assert.equal(result.accounts[0].totalIn,'100.00');
 }finally{await pg.close();}
});


test('dated reconciliation sets start-of-day balance and retains same-day and later cash movements',async()=>{
 const pg=await fixture(),db=ledgerDatabase(pg);try{
  await pg.exec(`INSERT INTO "TransactionCode"(id,"ownerOrgId",code,"nameEn","isActive","baseId","taxTreatmentId") VALUES(104,1,'FADE','Funds adjustment',true,1,1);`);
  db.employee={findMany:async()=>[],findFirst:async({where})=>(await pg.query('SELECT id FROM "Employee" WHERE id=$1 AND "orgId"=$2 AND status=$3 AND "orgRole"=$4',[where.id,where.orgId,where.status,where.orgRole])).rows[0]};
  await postLedgerBatch(db,1,'actor',{clientKey:randomUUID(),rows:[batchRow({amount:'20'}),batchRow({transactionDate:'2026-01-03',direction:'OUT',amount:'5'})]});
  assert.equal((await readLedgerAccounts(db,1,'2026-01-02',true))[0].currentBalance,'1.00');
  const scope={orgId:1,actorId:10,actor:'admin@example.com'},body={clientKey:randomUUID(),balanceDate:'2026-01-02',reason:'Opening actual cash',accounts:[{accountId:'a',currencyCode:'USD',expectedBalance:'1.00',targetBalance:'100.00'}]};
  const result=await reconcileLedgerBalances(db,scope,body);
  assert.equal((await readLedgerAccounts(db,1))[0].currentBalance,'115.00');
  assert.equal((await readLedgerAccounts(db,1,'2026-01-02',true))[0].currentBalance,'100.00');
  const activity=await listLedgerActivity(db,1,{start:'2026-01-02',end:'2026-01-03'});
  assert.equal(activity.rows.at(-1).id,result.entryIds[0]);assert.deepEqual(activity.rows.map(r=>r.balance),['115.00','120.00','100.00']);
  assert.deepEqual(await reconcileLedgerBalances(db,scope,body),result);
  await assert.rejects(reconcileLedgerBalances(db,scope,{...body,clientKey:randomUUID()}),/BALANCE_CHANGED/);
  const again={...body,clientKey:randomUUID(),accounts:[{...body.accounts[0],expectedBalance:'100',targetBalance:'100'}]};assert.deepEqual(await reconcileLedgerBalances(db,scope,again),{entryIds:[]});
  await assert.rejects(reconcileLedgerBalances(db,scope,{...body,balanceDate:'2999-01-01'}),/INVALID_DATE/);
  await assert.rejects(reconcileLedgerBalances(db,scope,{...body,balanceDate:'2026-02-30'}),/INVALID_DATE/);
  await assert.rejects(reconcileLedgerBalances(db,scope,{...body,balanceDate:'2026-01-03'}),/RETRY_CONFLICT/);
 }finally{await pg.close();}
});
