import {createHttpError} from '../utils/http';
import {editTransaction,STALE_EDIT} from '../utils/editRevision';
import {assertUnusedRecord} from './deletionPolicy';

export async function deleteUnusedWorkLog(db:any,orgId:number,actorId:number,id:number,updatedAt:unknown){
 if(!Number.isSafeInteger(id)||id<=0||typeof updatedAt!=='string'||!Number.isFinite(Date.parse(updatedAt)))throw createHttpError(400,'DELETE_VERSION_REQUIRED');
 return editTransaction(db,async tx=>{
  if(!await tx.employee.findFirst({where:{id:actorId,orgId,status:'ACTIVE',orgRole:{in:['ADMIN','OPERATOR','ACCOUNTANT']}},select:{id:true}}))throw createHttpError(403,'ACTIVE_EMPLOYEE_REQUIRED');
  const source=await tx.workLog.findFirst({where:{id,orgId},select:{id:true,updatedAt:true}});
  if(!source)throw createHttpError(404,'work log not found');
  if(Date.parse(updatedAt)!==source.updatedAt.getTime())throw createHttpError(409,STALE_EDIT);
  await assertUnusedRecord(tx,'WorkLog',id,orgId);
  const removed=await tx.workLog.deleteMany({where:{id,orgId,updatedAt:source.updatedAt}});
  if(removed.count!==1)throw createHttpError(409,STALE_EDIT);
  return {id,deleted:true};
 });
}
