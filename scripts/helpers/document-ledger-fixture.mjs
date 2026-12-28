import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const {postLedgerEntry,postLedgerSettlementBatch}=require('../../backend/dist/services/bankLedger');
const {requestChangeApproval,decideChangeApproval}=require('../../backend/dist/services/changeApprovals');

// External file transactions enter through the document API; internal transfers
// and app evidence keep their own posting contracts.
export async function postDocumentLedgerEntry(db,orgId,actor,accountId,body,evidence){
 if(body.evidenceType==='ADJUSTMENT')return postLedgerEntry(db,orgId,actor,accountId,body);
 if(!db.changeApprovalRequest&&((body.evidenceType||'FILE')!=='FILE'||body.counterparty?.kind==='ACCOUNT'||!body.evidenceNumber))return postLedgerEntry(db,orgId,actor,accountId,body);
 const file=(body.evidenceType||'FILE')==='FILE'&&body.counterparty?.kind!=='ACCOUNT';
 const payload={schemaVersion:2,clientKey:body.clientKey,...(file?{documentVersion:1,evidenceFiles:[evidence]}:{}),rows:[{...body,entryKind:'BANK',accountId}]};
 let result;
 if(db.changeApprovalRequest){
  const people=await db.employee.findMany({where:{orgId,status:'ACTIVE'},include:{grade:true},orderBy:{id:'asc'}});
  const author=people.find(person=>person.email===actor)||people.find(person=>person.orgRole==='ADMIN');
  const accountants=people.filter(person=>person.orgRole==='ACCOUNTANT'&&person.id!==author.id);
  let request=await requestChangeApproval(db,orgId,author.id,{menu:'BANK_LEDGER',operation:'CREATE',reason:'Record payment',sourceKind:'batch',sourceId:body.clientKey,clientKey:body.clientKey,payload,selection:{step1EmployeeId:accountants[0]?.id,step2EmployeeId:accountants.at(-1)?.id}});
  for(const stage of request.policy.resolvedStages||[])if(request.status!=='APPROVED')request=await decideChangeApproval(db,orgId,stage.employeeId,request.id,{decision:'APPROVED'});
  result=request.result;
 }else result=await postLedgerSettlementBatch(db,orgId,actor,payload);
 return db.bankLedgerEntry.findFirst({where:{id:result.entryIds[0],orgId}});
}
