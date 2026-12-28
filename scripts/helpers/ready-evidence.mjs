import {randomUUID,createHash} from 'node:crypto';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
export async function readyEvidence(db,orgId,actorId,purpose='EXPENSE'){
 const id=randomUUID(),fileName=id+'.pdf';
 await db.evidenceAttachment.create({data:{id,orgId,createdByEmployeeId:actorId,purpose,originalFileName:fileName,contentType:'application/pdf',byteSize:10,sha256:createHash('sha256').update(id).digest('hex'),storageRoot:'https://nas.example.test/'+orgId,storageKey:fileName,status:'READY',readyAt:new Date()}});
 return {path:'/nas-evidence/'+id+'/'+fileName,reference:''};
}

// Current entry-form fixture for tests of another domain (dimensions, payment,
// attributes, schedules). Legacy-evidence rejection tests submit raw inputs.
export function currentExpenseInput(seed,input){
 if(!seed.expenseEvidence)throw Error('Missing ready expense evidence fixture');
 return {...input,scheduledPaymentDate:input.scheduledPaymentDate===undefined?'2026-12-15':input.scheduledPaymentDate,remark:input.remark??'Expense regression',evidenceFiles:input.evidenceFiles??[seed.expenseEvidence],items:input.items.map(item=>{
  const {evidenceFile,...details}=item.details||{};
  return {...item,details};
 })};
}

export async function postDocumentLedgerEntry(db,seed,orgId,actor,accountId,input){
 if(!seed.ledgerEvidence)throw Error('Missing ready ledger evidence fixture');
 const result=await postDocumentLedgerBatch(db,seed,orgId,actor,{documentVersion:1,schemaVersion:2,accountingCodeVersion:1,clientKey:input.clientKey,evidenceFiles:[seed.ledgerEvidence],rows:[{entryKind:'BANK',remark:input.purpose??(input.evidenceType==='EXPENSE'?undefined:'Ledger regression'),...input,accountId}]});
 return db.bankLedgerEntry.findUnique({where:{id:result.entryIds[0]}});
}

export async function postDocumentLedgerBatch(db,seed,orgId,actor,payload){
 const employee=await db.employee.findFirst({where:{orgId,email:actor,status:'ACTIVE'}});
 if(!employee)throw Error('A ledger fixture must use an actual active employee');
 const {requestChangeApproval,previewChangeApproval,decideChangeApproval}=require('../../backend/dist/services/changeApprovals');
 const input={menu:'BANK_LEDGER',operation:'CREATE',reason:'Record bank transfer',sourceKind:'batch',sourceId:payload.clientKey,clientKey:payload.clientKey,payload};
 const preview=await previewChangeApproval(db,orgId,employee.id,input);
 const selection=Object.fromEntries((preview.preview.stages||[]).filter(stage=>stage.key).map(stage=>[stage.key+'EmployeeId',stage.employeeId||stage.candidates?.find(person=>person.id!==employee.id)?.id]));
 let request=await requestChangeApproval(db,orgId,employee.id,{...input,selection});
 if(request.status==='PENDING')for(const stage of request.policy.resolvedStages)request=await decideChangeApproval(db,orgId,stage.employeeId,request.id,{decision:'APPROVED'});
 if(request.status!=='APPROVED'||!request.result?.entryIds?.length)throw Error('Ledger fixture approval did not complete');
 return {entryIds:request.result.entryIds};
}
