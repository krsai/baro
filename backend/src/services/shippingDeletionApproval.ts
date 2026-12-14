import {assertShippingDeletable} from './shippingDeletionReasons';
import {createHttpError} from '../utils/http';
import {transportSnapshot} from './transportExchange';
import {canDraftApprovalPolicy} from './approvalDrafterScope';
import {flexibleApprovalStages} from './flexibleApprovalStages';

export async function shippingDeletionSource(db:any,orgId:number,id:string,lock=false){
 const [row]=await db.$queryRawUnsafe('SELECT * FROM "FreightJob" WHERE id=$1 AND ("orgId"=$2 OR "requesterOrgId"=$2)'+(lock?' FOR UPDATE':''),id,orgId);
 if(!row)throw createHttpError(404,'SHIPPING_NOT_FOUND');
 if((row.requestCreatedByOrgId??row.orgId)!==orgId)throw createHttpError(403,'SHIPPING_ACCESS_DENIED');
 await assertShippingDeletable(db,row,orgId);
 return {row,snapshot:{shipping:{id:row.id,number:row.number,version:row.version,receiptStatus:row.receiptStatus,...transportSnapshot(row)}}};
}

// Use the same role/grade authority resolver as financial and inventory approvals.
export async function shippingApprovalLine(db:any,orgId:number,drafter:any,config:any,selection:any={},operation='DELETE'){
 if(!await canDraftApprovalPolicy(db,orgId,drafter,config))throw createHttpError(403,'EXPENSE_DRAFTER_NOT_ALLOWED');
 if(!Array.isArray(config.stages))throw createHttpError(400,'SHIPPING_APPROVAL_REQUIRED');
 if(!config.stages.length&&!(config.revision>0))throw createHttpError(400,'SHIPPING_APPROVAL_REQUIRED');
 const resolved=await flexibleApprovalStages(db,orgId,drafter,config.stages,selection,true);
 const automatic='exemptionReason' in resolved.policy&&resolved.policy.exemptionReason==='FINAL_DRAFTER';
 const stages=automatic?[{key:'final-self',role:drafter.orgRole,gradeId:drafter.gradeId,employeeId:drafter.id,name:drafter.name,candidates:[drafter]}]:resolved.stages;
 return {...resolved,ids:automatic?[drafter.id]:resolved.ids,stages,drafter,policy:{...resolved.policy,config,drafterId:drafter.id,exempt:false,autoApproved:automatic,highestSelfDeletion:false,menu:'SHIPPING',operation,requestedByRole:drafter.orgRole,requestedByGradeId:drafter.gradeId??null,resolvedStages:automatic?[{employeeId:drafter.id,role:drafter.orgRole,gradeId:drafter.gradeId}]:resolved.policy.resolvedStages}};
}
export const shippingDeletionLine=shippingApprovalLine;
