// Read-only diagnosis of pending expense approvals. Output contains field names
// and comparison results, never credentials, document text or financial values.
const path=require('node:path');

function changedPaths(before,after,prefix='',result=[]){
 if(JSON.stringify(before)===JSON.stringify(after))return result;
 if(before&&after&&typeof before==='object'&&typeof after==='object'){
  for(const key of [...new Set([...Object.keys(before),...Object.keys(after)])].sort())
   changedPaths(before[key],after[key],prefix?`${prefix}.${key}`:key,result);
 }else result.push(prefix);
 return result;
}

async function inspectExpenseChange(tx,row){
 const {loadExpenseEditorSource,expenseEditorRevision}=require('../dist/services/expenseRequestEditor');
 const {ledgerEntryRevision}=require('../dist/services/bankLedgerEdit');
 const {ledgerDocumentEntries}=require('../dist/services/ledgerDocument');
 const source=await loadExpenseEditorSource(tx,row.orgId,row.sourceKind,row.sourceId);
 const original=row.beforeSnapshot;
 const requester=await tx.employee.findFirst({where:{id:row.requestedByEmployeeId,orgId:row.orgId},select:{status:true,orgRole:true,gradeId:true}});
 const report={id:row.id,status:row.status,sourceKind:row.sourceKind,sourceId:row.sourceId,
  expenseRevisionMatches:expenseEditorRevision(source)===row.revision,
  payloadRevisionMatches:row.payload.revision===row.revision,
  versionMatches:(source.document?.version??null)===row.sourceVersion,
  changedDocumentFields:changedPaths(original.document,JSON.parse(JSON.stringify(source.document))),
  changedCostFields:changedPaths(original.costs,JSON.parse(JSON.stringify(source.costs))),
  requesterActive:requester?.status==='ACTIVE',
  requesterRoleMatches:requester?.orgRole===row.policy.requestedByRole,
  requesterGradeMatches:(requester?.gradeId??null)===row.policy.requestedByGradeId};
 const origin=row.payload.ledgerCodeOrigin;
 if(origin){
  const entry=await tx.bankLedgerEntry.findFirst({where:{id:origin.entryId,orgId:row.orgId},include:{allocations:true,bankFeeLinks:{include:{fee:true}}}});
  report.ledgerOrigin={exists:!!entry,active:!!entry&&!entry.voidedAt,isExpense:entry?.evidenceType==='EXPENSE',
   allocatedItemMatches:!!entry?.allocations.some(a=>a.expenseItemId===origin.itemId),
   expenseItemMatches:source.costs.some(cost=>cost.id===origin.itemId),
   scalarRevisionMatches:!!entry&&ledgerEntryRevision(entry)===origin.revision};
  if(entry?.documentId){
   const entries=await ledgerDocumentEntries(tx,row.orgId,entry.documentId);
   report.ledgerOrigin.documentRevisionMatches=ledgerEntryRevision({...entry,documentEntries:entries})===origin.revision;
  }
 }
 return report;
}

async function audit(){
 require('dotenv').config({path:path.join(__dirname,'../.env'),quiet:true});
 require('../src/config/databaseTargetGuard').assertSafeApplicationDatabaseEnv(process.env);
 if(!process.env.DATABASE_URL&&!process.env.DIRECT_URL)throw Error('NO_DATABASE_CONNECTION');
 const {PrismaClient}=require('@prisma/client');
 const db=new PrismaClient({datasources:{db:{url:process.env.DIRECT_URL||process.env.DATABASE_URL}}});
 try{
  const reports=await db.$transaction(async tx=>{
   await tx.$executeRawUnsafe('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY');
   const id=process.argv[2];
   const rows=await tx.changeApprovalRequest.findMany({where:{menu:'EXPENSE',operation:'UPDATE',...(id?{id}:{status:'PENDING'})},orderBy:{createdAt:'desc'},take:20});
   const results=[];
   for(const row of rows)results.push(await inspectExpenseChange(tx,row));
   return results;
  },{timeout:30000});
  console.log(JSON.stringify(reports,null,2));
 }finally{await db.$disconnect();}
}
if(require.main===module)audit().catch(()=>{console.error('[expense-change-audit] Database inspection failed; no data was changed.');process.exitCode=1;});
module.exports={inspectExpenseChange,changedPaths};
