import {createHttpError} from '../utils/http';

export async function payrollExcludedApprovers(db:any,ids:number[]){
 if(!ids.length||typeof db.$queryRawUnsafe!=='function')return new Set<number>();
 const rows=await db.$queryRawUnsafe('SELECT id FROM "Employee" WHERE id=ANY($1::integer[]) AND baro_approval_payroll_excluded("orgId",id)',ids);
 return new Set<number>(rows.map((row:any)=>row.id));
}

// Only approval candidate reads are filtered. Requesters and ordinary employee
// reads retain their existing company and feature permissions.
export function approvalCandidateDb(db:any):any{
 if(db.approvalCandidatesFiltered)return db;
 const wrap=(delegate:any)=>new Proxy(delegate,{get(target,key){
  if(key==='findMany')return async(args:any={})=>{
   const rows=await target.findMany({...args,...(args.select?{select:{...args.select,id:true,approvalExcluded:true}}:{})});
   const excluded=await payrollExcludedApprovers(db,rows.map((row:any)=>row.id));
   return rows.filter((row:any)=>row.approvalExcluded!==true&&!excluded.has(row.id)).map((row:any)=>{
    if(!args.select)return row;
    const selected={...row};if(!args.select.approvalExcluded)delete selected.approvalExcluded;if(!args.select.id)delete selected.id;return selected;
   });
  };
  return Reflect.get(target,key,target);
 }});
 const employee=wrap(db.employee),authority=wrap(db.authorityEmployee||db.employee);
 return new Proxy(db,{get(target,key){if(key==='approvalCandidatesFiltered')return true;if(key==='employee')return employee;if(key==='authorityEmployee')return authority;return Reflect.get(target,key,target);}});
}
export async function approvalParticipant(db:any,orgId:number,employeeId:number){
 if(!Number.isSafeInteger(employeeId)||employeeId<=0)return false;
 const row=await db.employee.findFirst({where:{id:employeeId,orgId,status:'ACTIVE'},select:{id:true,approvalExcluded:true}});
 return Boolean(row)&&row.approvalExcluded!==true&&!(await payrollExcludedApprovers(db,[employeeId])).has(employeeId);
}
export async function readApprovalParticipation(db:any,orgId:number){
 const rows=await db.employee.findMany({where:{orgId,status:{notIn:['PENDING','REJECTED']}},select:{id:true,name:true,employeeNo:true,status:true,orgRole:true,approvalExcluded:true,approvalParticipationRevision:true},orderBy:[{name:'asc'},{id:'asc'}]});
 const payrollExcluded=await payrollExcludedApprovers(db,rows.map((row:any)=>row.id));
 return {employees:rows.map((row:any)=>({id:row.id,name:row.name,employeeNo:row.employeeNo,status:row.status,orgRole:row.orgRole,excluded:row.approvalExcluded||payrollExcluded.has(row.id),automaticExcluded:payrollExcluded.has(row.id),revision:row.approvalParticipationRevision}))};
}
export async function requireApprovalParticipationManager(db:any,orgId:number,actorId:number){
 const rows=await db.$queryRawUnsafe('SELECT baro_approval_participation_manager($1::integer,$2::integer) AS allowed',orgId,actorId);
 if(rows[0]?.allowed!==true)throw createHttpError(403,'ACTIVE_EMPLOYEE_REQUIRED');
}
export async function saveApprovalParticipation(db:any,orgId:number,actorId:number,input:any){
 const rows=input?.changes;
 if(!Array.isArray(rows)||!rows.length||rows.length>500||new Set(rows.map((row:any)=>row?.id)).size!==rows.length||rows.some((row:any)=>!Number.isSafeInteger(row?.id)||row.id<=0||typeof row.excluded!=='boolean'||!Number.isSafeInteger(row.revision)||row.revision<0))throw createHttpError(400,'APPROVAL_PARTICIPATION_INVALID');
 await db.$transaction(async(tx:any)=>{
  await tx.$queryRawUnsafe('SELECT id FROM "Organization" WHERE id=$1 FOR UPDATE',orgId);
  await requireApprovalParticipationManager(tx,orgId,actorId);
  await tx.$queryRawUnsafe("SELECT set_config('baro.approval_participation_actor',$1,true)",String(actorId));
  for(const row of rows){
   const found=await tx.employee.findFirst({where:{id:row.id,orgId,status:{notIn:['PENDING','REJECTED']}}});
   if(!found)throw createHttpError(400,'APPROVAL_PARTICIPATION_INVALID');
   if(!row.excluded&&(await payrollExcludedApprovers(tx,[row.id])).has(row.id))throw createHttpError(409,'APPROVAL_PAYROLL_EXCLUDED');
   // A retry after an uncertain response must not duplicate audit events.
   if(found.approvalParticipationRevision===row.revision+1&&found.approvalExcluded===row.excluded){
    const receipt=await tx.$queryRawUnsafe('SELECT "actorId" FROM "ApprovalParticipationEvent" WHERE "orgId"=$1 AND "employeeId"=$2 AND revision=$3',orgId,row.id,found.approvalParticipationRevision);
    if(receipt[0]?.actorId===actorId)continue;
   }
   if(found.approvalParticipationRevision!==row.revision)throw createHttpError(409,'APPROVAL_PARTICIPATION_CHANGED');
   if(found.approvalExcluded===row.excluded)continue;
   await tx.employee.update({where:{id:row.id,orgId,approvalParticipationRevision:row.revision},data:{approvalExcluded:row.excluded,approvalParticipationRevision:{increment:1}}});
  }
 },{isolationLevel:'Serializable'});
 return readApprovalParticipation(db,orgId);
}
