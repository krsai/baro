import {createHttpError} from '../utils/http';
import {transportSnapshot} from './transportExchange';
import {automaticApprovalCandidate,canDraftApprovalPolicy} from './approvalDrafterScope';
import {approvalCandidateDb} from './approvalParticipation';

export async function shippingDeletionSource(db:any,orgId:number,id:string,lock=false){
 const [row]=await db.$queryRawUnsafe('SELECT * FROM "FreightJob" WHERE id=$1 AND ("orgId"=$2 OR "requesterOrgId"=$2)'+(lock?' FOR UPDATE':''),id,orgId);
 if(!row)throw createHttpError(404,'SHIPPING_NOT_FOUND');
 if((row.requestCreatedByOrgId??row.orgId)!==orgId)throw createHttpError(403,'SHIPPING_ACCESS_DENIED');
 if(!['PENDING','ACCEPTED','REJECTED'].includes(row.receiptStatus)||row.status!=='DRAFT'||!(await db.$queryRawUnsafe('SELECT baro_shipping_unused($1) AS unused',id))[0].unused)throw createHttpError(409,'SHIPPING_DELETE_BLOCKED');
 return {row,snapshot:{shipping:{id:row.id,number:row.number,version:row.version,receiptStatus:row.receiptStatus,...transportSnapshot(row)}}};
}

// An explicitly saved empty line completes on submission by an eligible drafter.
// A configured line still requires every separate approver.
export async function shippingDeletionLine(db:any,orgId:number,drafter:any,config:any,selection:any={}){
 if(!await canDraftApprovalPolicy(db,orgId,drafter,config))throw createHttpError(403,'EXPENSE_DRAFTER_NOT_ALLOWED');
 if(!Array.isArray(config.stages))throw createHttpError(400,'SHIPPING_APPROVAL_REQUIRED');
 if(!config.stages.length&&!(config.revision>0))throw createHttpError(400,'SHIPPING_APPROVAL_REQUIRED');
 if(!config.stages.length)return {ids:[],stages:[],drafter,complete:true,policy:{config,exempt:false,noApprovalRequired:true,exemptionReason:'NO_APPROVAL_REQUIRED',autoApproved:false,highestSelfDeletion:false,menu:'SHIPPING',operation:'DELETE',requestedByRole:drafter.orgRole,requestedByGradeId:drafter.gradeId??null,resolvedStages:[]}};
 const stages=[],ids:number[]=[],resolvedStages=[];
 const candidatesDb=approvalCandidateDb(db);
 for(const [index,stage] of config.stages.entries()){
  const eligibleIds=await db.$queryRaw`SELECT e.id FROM "Employee" e WHERE e."orgId"=${orgId} AND NOT e."approvalExcluded" AND e.id<>${drafter.id} AND baro_inventory_stage_eligible(${orgId}::integer,e.id,${JSON.stringify(stage)}::jsonb)`;
  const eligible=await candidatesDb.employee.findMany({where:{orgId,status:'ACTIVE',id:{in:eligibleIds.map((row:any)=>row.id),notIn:[drafter.id,...ids]},approvalExcluded:false},include:{grade:{include:{set:true}}},orderBy:[{name:'asc'},{id:'asc'}]});
  const key='step'+(index+1),chosen=selection[key+'EmployeeId']??automaticApprovalCandidate(eligible,stage.role)?.id;
  const person=eligible.find((row:any)=>row.id===chosen);
  if(person){ids.push(person.id);resolvedStages.push({employeeId:person.id,role:person.orgRole,gradeId:person.gradeId});}
  const grade=stage.gradeId?await db.employeeGrade.findFirst({where:{id:stage.gradeId,orgId,isActive:true,set:{isActive:true}}}):null;
  stages.push({...stage,key,employeeId:person?.id??null,name:person?.name,candidates:eligible,requiredGrade:grade,...(stage.gradeMatch==='MINIMUM'?{gradeId:null,minimumGradeId:stage.gradeId}:{}),invalid:Boolean(chosen&&!person)});
 }
 return {ids,stages,drafter,complete:stages.every(stage=>stage.employeeId),policy:{config,exempt:false,noApprovalRequired:false,autoApproved:false,highestSelfDeletion:false,menu:'SHIPPING',operation:'DELETE',requestedByRole:drafter.orgRole,requestedByGradeId:drafter.gradeId??null,resolvedStages}};
}
