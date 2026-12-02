// Exact-source evidence provenance. Never writes or prints document text/paths.
const {createHash}=require('node:crypto');
const assert=require('node:assert/strict');
const digest=value=>createHash('sha256').update(JSON.stringify(value??null)).digest('hex');
function evidenceFields(value,prefix='',out=[]){
 if(!value||typeof value!=='object')return out;
 for(const [key,item] of Object.entries(value)){
  const field=prefix?`${prefix}.${key}`:key;
  if(['evidenceFiles','evidenceFile','evidenceNumber','reference'].includes(key)){
   out.push({field,digest:digest(item),empty:item==null||item===''||Array.isArray(item)&&!item.length,
    containsNoneMarker:/không có/i.test(JSON.stringify(item).normalize('NFC'))});
  }else if(item&&typeof item==='object')evidenceFields(item,field,out);
 }
 return out;
}
async function auditExpenseEvidence(db,orgId,changeRequestId){
 assert.ok(Number.isSafeInteger(orgId)&&orgId>0,'INVALID_COMPANY');
 assert.match(changeRequestId,/^[a-f0-9-]{36}$/i);
 return db.$transaction(async tx=>{
  await tx.$executeRawUnsafe('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY');
  const change=await tx.changeApprovalRequest.findFirst({where:{id:changeRequestId,orgId,menu:'EXPENSE'},
   select:{id:true,sourceKind:true,sourceId:true,expenseRequestId:true,createdAt:true,requestedByEmployeeId:true,beforeSnapshot:true,payload:true,status:true}});
  assert.ok(change,'CHANGE_NOT_FOUND');
  // Resolve only real source FKs. Never search by amount, vendor or filename.
  let requestId=change.expenseRequestId;
  if(!requestId&&change.sourceKind==='cost'){
   const cost=await tx.partnerTransactionCost.findFirst({where:{id:change.sourceId,orgId},select:{expenseRequestId:true}});
   requestId=cost?.expenseRequestId;
  }
  assert.ok(requestId,'NO_LINKED_EXPENSE_REQUEST');
  const document=await tx.expenseRequest.findFirst({where:{id:requestId,orgId},
   select:{id:true,version:true,createdAt:true,createdByEmployeeId:true,evidenceFiles:true,
    items:{select:{id:true,expenseRequestLine:true,evidenceNumber:true,details:true}}}});
  assert.ok(document,'EXPENSE_NOT_FOUND');
  const history=await tx.expenseRequestAudit.findMany({where:{orgId,requestId},orderBy:[{version:'asc'},{createdAt:'asc'}],
   select:{id:true,actorId:true,version:true,action:true,createdAt:true,beforeSnapshot:true,afterSnapshot:true}});
  const links=await tx.evidenceAttachmentLink.findMany({where:{orgId,OR:[{expenseRequestId:requestId},{changeRequestId}]},
   select:{id:true,attachmentId:true,expenseRequestId:true,changeRequestId:true,createdAt:true,
    attachment:{select:{status:true,purpose:true,createdByEmployeeId:true,createdAt:true,readyAt:true}}}});
  const usages=await tx.evidenceSourceUse.findMany({where:{orgId,requestId},select:{sourceId:true}});
  const sources=usages.length?await tx.evidenceSource.findMany({where:{orgId,id:{in:usages.map(row=>row.sourceId)}},
   select:{id:true,path:true,reference:true,createdByEmployeeId:true,createdAt:true}}):[];
  return {orgId,changeRequestId,requestId,version:document.version,
   current:{createdAt:document.createdAt,createdByEmployeeId:document.createdByEmployeeId,
    displayOrigin:Array.isArray(document.evidenceFiles)?'document.evidenceFiles':'legacy.items',fields:evidenceFields(document)},
   change:{status:change.status,createdAt:change.createdAt,requestedByEmployeeId:change.requestedByEmployeeId,
    before:evidenceFields(change.beforeSnapshot),proposed:evidenceFields(change.payload)},
   history:history.map(({beforeSnapshot,afterSnapshot,...row})=>({...row,before:evidenceFields(beforeSnapshot),after:evidenceFields(afterSnapshot)})),
   attachmentLinks:links,sources:sources.map(({path,reference,...row})=>({...row,evidenceDigest:digest({path,reference})})),
   correctionApplied:false};
 },{timeout:30000});
}
async function main(){
 require('dotenv').config({path:require('node:path').join(__dirname,'../.env'),quiet:true});
 const url=process.env.DIRECT_URL||process.env.DATABASE_URL;
 assert.ok(url,'NO_DATABASE_CONNECTION');
 require('../src/config/databaseTargetGuard').assertSafeApplicationDatabaseEnv(process.env);
 const {PrismaClient}=require('@prisma/client');
 const db=new PrismaClient({datasourceUrl:url});
 try{console.log(JSON.stringify(await auditExpenseEvidence(db,Number(process.argv[2]),process.argv[3]),null,2));}
 finally{await db.$disconnect();}
}
if(require.main===module)main().catch(()=>{console.error('[expense-evidence-audit] Inspection failed; no data was changed.');process.exitCode=1;});
module.exports={auditExpenseEvidence,evidenceFields};
