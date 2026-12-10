import {createHttpError} from '../utils/http';

const identity=(row:any)=>JSON.stringify([row.workerId,row.styleId,row.styleProcessId,row.assignmentPlanId]);

// Editing a quantity must not delete and recreate a previously used source row.
// Real removals still use the existing immutable usage / FK deletion policy.
export async function saveWorkRecordEdits(tx:any,orgId:number,workLogId:number,rows:any[]){
 const [log]=await tx.$queryRaw`SELECT id,"factoryId","workDate" FROM "WorkLog" WHERE id=${workLogId} AND "orgId"=${orgId} FOR UPDATE`;
 if(!log)throw createHttpError(404,'work log not found');
 const snapshots=await tx.$queryRaw`SELECT id,"isProvisional" FROM "PayrollSnapshot" WHERE "orgId"=${orgId} AND "factoryId"=${log.factoryId} AND month=${String(log.workDate).slice(0,7)} FOR UPDATE`;
 if(snapshots.some((row:any)=>!row.isProvisional))throw createHttpError(409,'payroll locked');
 const existing=await tx.workRecord.findMany({where:{orgId,workLogId},orderBy:{id:'asc'}});
 const available=new Map<string,any[]>();
 for(const row of existing){const key=identity(row);available.set(key,[...(available.get(key)||[]),row]);}
 const retained:number[]=[];
 for(const {sourceRecordId,...row} of rows){
  const previous=sourceRecordId?existing.find((item:any)=>item.id===sourceRecordId):available.get(identity(row))?.find((item:any)=>!retained.includes(item.id));
  if(sourceRecordId&&(!previous||retained.includes(previous.id)))throw createHttpError(409,'work record source changed');
  if(previous){
   retained.push(previous.id);
   await tx.workRecord.update({where:{id:previous.id},data:row});
  }else await tx.workRecord.create({data:row});
 }
 const removed=existing.filter((row:any)=>!retained.includes(row.id)).map((row:any)=>row.id);
 if(removed.length)await tx.workRecord.deleteMany({where:{orgId,workLogId,id:{in:removed}}});
}
