import {randomUUID} from 'node:crypto';
import {createHttpError} from '../utils/http';
import {publishWorkspaceChange} from './workspaceEvents';

export const SHARED_APPROVAL_KEY='APPROVAL_SHARED_COMPANIES:v1';
export const ALL_APPROVAL_KEY='APPROVAL_ALL_COMPANIES:v1';
export async function sharedApprovalCompanies(db:any){
 const all=await db.systemSetting.findUnique({where:{key:ALL_APPROVAL_KEY}});
 if(all?.value?.enabled===true){
  const rows=await db.employee.findMany({where:{status:'ACTIVE'},select:{orgId:true},distinct:['orgId']});
  return rows.map((row:any)=>row.orgId).filter((id:number)=>Number.isSafeInteger(id)&&id>0);
 }
 const row=await db.systemSetting.findUnique({where:{key:SHARED_APPROVAL_KEY}});
 // Never infer a company from its display name or accept a caller-provided target list.
 return row?.value?.orgIds?.length===2&&row.value.orgIds.includes(1)&&row.value.orgIds.includes(1845)?[1,1845]:[];
}
export async function isSharedApprovalCompany(db:any,orgId:number){
 const all=await db.systemSetting.findUnique({where:{key:ALL_APPROVAL_KEY}});
 if(all?.value?.enabled===true)return Number.isSafeInteger(orgId)&&orgId>0;
 return (await sharedApprovalCompanies(db)).includes(orgId);
}
export async function notifySharedApprovalSettings(tx:any){
 const orgIds=await sharedApprovalCompanies(tx);if(!orgIds.length)return;
 const topics=['approval-settings','expense-approval-settings','work-time-policy'];
 for(const orgId of orgIds)await publishWorkspaceChange(tx,{id:randomUUID(),orgId,topics});
 await publishWorkspaceChange(tx,{id:randomUUID(),orgId:0,systemOnly:true,topics:['approval-settings']});
}
export async function saveSharedApprovalFromLocal(tx:any,orgId:number,menu:string,operation:string,actorId:number,localKey:string){
 if(!await isSharedApprovalCompany(tx,orgId))return false;
 await tx.$queryRawUnsafe('SELECT pg_advisory_xact_lock(2026112008)::text');
 if(!await tx.employee.findFirst({where:{id:actorId,orgId,status:'ACTIVE',orgRole:'ADMIN'}}))throw createHttpError(403,'ACTIVE_EMPLOYEE_REQUIRED');
 const key=`APPROVAL_DEFAULT:${menu}:${operation}`;
 const [previous,local]=await Promise.all([tx.systemSetting.findUnique({where:{key}}),tx.systemSetting.findUnique({where:{key:localKey}})]);
 if(!previous||!local||local.value.revision!==previous.value.revision+1)throw createHttpError(409,'APPROVAL_SETTINGS_CHANGED');
 const [portable]=await tx.$queryRaw`SELECT baro_approval_portable(${JSON.stringify(local.value)}::jsonb,${orgId}::integer) AS policy`;
 const value={revision:local.value.revision,sourceOrgId:orgId,policy:portable.policy};
 await tx.systemSetting.create({data:{key:key+':REV:'+value.revision,value:{actorId,sourceOrgId:orgId,before:previous.value,after:value},updatedByEmployeeId:actorId}});
 await tx.systemSetting.update({where:{key},data:{value,updatedByEmployeeId:actorId}});
 await notifySharedApprovalSettings(tx);
 return true;
}
