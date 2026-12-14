import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const {requestChangeApproval,decideChangeApproval}=require('../../backend/dist/services/changeApprovals');
const {approvalActionSettings,saveApprovalActionBatch}=require('../../backend/dist/services/approvalActions');

export async function approveShippingDeletion(db,orgId,actorId,id,{version}){
 if(!await db.employee.findFirst({where:{id:actorId,orgId,status:'ACTIVE'}}))throw new Error('ACTIVE_EMPLOYEE_REQUIRED');
 const {shippingDeletionSource}=require('../../backend/dist/services/shippingDeletionApproval');
 if(!await db.changeApprovalRequest.findUnique({where:{orgId_clientKey:{orgId,clientKey:'delete-'+id+'-'+version}}}))await shippingDeletionSource(db,orgId,id);
 const clientKey='delete-'+id+'-'+version;
 const previous=await db.changeApprovalRequest.findUnique({where:{orgId_clientKey:{orgId,clientKey}}});
 if(previous?.status==='APPROVED')return previous.result;
 let approver=await db.employee.findFirst({where:{orgId,status:'ACTIVE',orgRole:'ADMIN',id:{not:actorId}},orderBy:{id:'asc'}});
 if(!approver)approver=await db.employee.create({data:{orgId,status:'ACTIVE',orgRole:'ADMIN',name:'Separate deletion administrator',gradeId:(await db.employee.findUnique({where:{id:actorId}})).gradeId}});
 const current=(await approvalActionSettings(db,orgId,'SHIPPING','DELETE')).value;
 if(!current.stages?.length)await saveApprovalActionBatch(db,orgId,actorId,[{menu:'SHIPPING',operation:'DELETE',settings:{revision:current.revision,drafterRoles:['ADMIN','OPERATOR','ACCOUNTANT'],stages:[{role:'ADMIN',gradeId:null,gradeMatch:'ANY'}]}}]);
 const request=await requestChangeApproval(db,orgId,actorId,{clientKey,menu:'SHIPPING',operation:'DELETE',sourceKind:'shipping',sourceId:id,version,reason:'Unused duplicate shipment',selection:{step1EmployeeId:approver.id}});
 return request.status==='APPROVED'?request.result:(await decideChangeApproval(db,orgId,approver.id,request.id,{decision:'APPROVED'})).result;
}
