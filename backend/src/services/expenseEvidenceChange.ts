import {createHttpError} from '../utils/http';
import {expenseEditorForm,expenseEditorRevision,loadExpenseEditorSource} from './expenseRequestEditor';
import {normalizeDocumentEvidence,storedDocumentEvidence} from './documentEvidence';
import {validateAttachmentEvidence} from './evidenceAttachments';
import {replaceExpenseApprovers} from './expenseApproval';
import {companyBusinessTimeZone} from './serviceCompany';
import {loadManagementPeriod,assertManagedDate} from '../factories/factoryManagementStart';

const json=(value:any)=>value===undefined?undefined:JSON.parse(JSON.stringify(value));
const canonical=(value:any):any=>Array.isArray(value)?value.map(canonical):value&&typeof value==='object'?Object.fromEntries(Object.keys(value).sort().map(key=>[key,canonical(value[key])])):value;
const same=(a:any,b:any)=>JSON.stringify(canonical(json(a)))===JSON.stringify(canonical(json(b)));
const fail=(code='CHANGE_INVALID_PAYLOAD'):never=>{throw createHttpError(409,code);};

// Financial values for review come from the real source, never from a file-change request.
export function expenseEvidencePayload(source:any,body:any){
 if(!source.document||body?.evidenceOnly!==true||!Array.isArray(body.evidenceFiles)||!body.evidenceFiles.length)fail();
 if(source.costs.some((cost:any)=>cost.workOrder?.invoiceFinalLockedAt||cost.outsourcedWorkRecord?.assignmentPlan?.workOrder?.invoiceFinalLockedAt))fail('ORDER_FINALLY_LOCKED');
 const form=expenseEditorForm(source);
 const expected:any={partnerOrgId:form.partnerOrgId,payeeEmployeeId:form.payeeEmployeeId,remark:form.remark,requestDate:form.requestDate,scheduledPaymentDate:form.scheduledPaymentDate||null,
  items:form.items.map((item:any)=>({itemId:item.itemId,...(item.sourceRecordId?{sourceRecordId:item.sourceRecordId}:{}),transactionCodeId:item.transactionCodeId,description:item.description,
   currency:item.currency,quantity:item.quantity,unitPrice:item.unitPrice,vatRate:item.vatRate,
   materialItemId:item.materialItemId||null,materialVariantId:item.materialItemSnapshot?.variantId??null,materialVariantRevision:item.materialItemSnapshot?.variantRevision??null,
   itemOwnerOrgId:item.itemOwnerOrgId||null,itemCustomerId:item.itemCustomerId||null,itemTypeId:item.itemTypeId||null,unitId:item.unitId||null,
   workOrderId:item.workOrderId||null,styleId:item.styleId||null,styleProcessId:item.styleProcessId||null,styleProcessIds:item.styleProcessIds||[],assignmentPlanId:item.assignmentPlanId||null,
   linkedOrderIds:item.linkedOrderIds||[],linkedStyles:item.linkedStyles||[],paymentSchedule:item.paymentSchedule||[],details:item.details||{}}))};
 const metadata=['evidenceOnly','evidenceFiles','clientKey','revision','version'];
 for(const key of Object.keys(body))if(!metadata.includes(key)&&(!(key in expected)||!same(body[key],expected[key])))fail();
 if(body.revision!==expenseEditorRevision(source)||body.version!==source.document.version)fail('CHANGE_SOURCE_CHANGED');
 if(!/^[\w-]{8,64}$/.test(body.clientKey||''))fail('INVALID_TRANSACTION_KEY');
 const files=normalizeDocumentEvidence(body.evidenceFiles,storedDocumentEvidence(source.document,source.costs),true);
 if(same(files,storedDocumentEvidence(source.document,source.costs)))fail('CHANGE_NO_CHANGES');
 return {...expected,evidenceOnly:true,evidenceFiles:files,clientKey:body.clientKey,revision:body.revision,version:body.version};
}

// Final change approval owns the existing Serializable transaction and source locks.
// Only header evidence/version and actual current-version approval receipts are written.
export async function saveExpenseEvidenceApproved(tx:any,orgId:number,change:any,source:any,approval:any){
 const body=expenseEvidencePayload(source,change.payload),doc=source.document;
 assertManagedDate(doc.requestDate,(await loadManagementPeriod(tx,orgId)).startDate);
 await validateAttachmentEvidence(tx,orgId,body.evidenceFiles,'EXPENSE');
 const company=await tx.organization.findUnique({where:{id:orgId},select:{type:true,country:true}});
 const key=`EXPENSE_REQUEST_EDIT:${orgId}:CHANGE_${change.id}`,actorId=change.requestedByEmployeeId;
 await tx.$queryRawUnsafe("SELECT set_config('baro.expense_editor_org',$1,true),set_config('baro.expense_editor_actor',$2,true),set_config('baro.expense_editor_key',$3,true),set_config('baro.expense_editor_timezone',$4,true)",String(orgId),String(actorId),key,companyBusinessTimeZone(company));
 const before=json(source);
 const saved=await tx.expenseRequest.update({where:{id:doc.id},data:{evidenceFiles:body.evidenceFiles,version:{increment:1},updatedAt:new Date(),updatedByEmployeeId:actorId}});
 await replaceExpenseApprovers(tx,orgId,doc.id,approval.ids,doc.approvalSteps||[]);
 const after=await loadExpenseEditorSource(tx,orgId,'request',String(doc.id));
 await tx.expenseRequestAudit.create({data:{orgId,requestId:doc.id,actorId,version:saved.version,action:'UPDATE',clientKey:key,inputHash:change.requestHash,beforeSnapshot:before,afterSnapshot:json({...after,approvalPolicy:{...approval.policy,evidenceOnly:true,drafterId:doc.createdByEmployeeId}})}});
 for(const [index,employeeId] of approval.ids.entries())await tx.expenseApprovalDecision.create({data:{orgId,requestId:doc.id,version:saved.version,position:index+1,employeeId,decision:'APPROVED'}});
 return {requestId:doc.id,evidenceOnly:true};
}
