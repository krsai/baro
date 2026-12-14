import {createHttpError} from '../utils/http';

export const partnerStages=['pickup','exportCustoms','originHandling','mainCarriage','destinationHandling','importCustoms','delivery','packing'] as const;
const taskId=(jobId:string,stage:string)=>jobId+':service:'+stage;

export async function jobStagePartnerIds(db:any,orgId:number,jobId:string){
 const rows=await db.freightTransportTask.findMany({where:{orgId,jobId,id:{startsWith:jobId+':service:'},partnerId:{not:null}},select:{id:true,partnerId:true},orderBy:{id:'asc'}});
 const job=(await db.$queryRawUnsafe('SELECT data->\'ownStagePartners\' AS own FROM "FreightJob" WHERE baro_shipping_active(id) AND id=$1 AND "orgId"=$2',jobId,orgId))[0];
 const result:Record<string,number[]>={};
 for(const stage of partnerStages){const base=taskId(jobId,stage),ids=rows.filter((row:any)=>row.id===base||row.id.startsWith(base+':partner:')).map((row:any)=>row.partnerId);if(job?.own?.[stage]===true)ids.push(orgId);if(ids.length)result[stage]=[...new Set<number>(ids)];}
 return result;
}
export async function jobStagePartners(db:any,orgId:number,jobId:string){return Object.fromEntries(Object.entries(await jobStagePartnerIds(db,orgId,jobId)).map(([stage,ids])=>[stage,ids[0]]));}

export async function assignJobStagePartners(tx:any,orgId:number,jobId:string,assignments:Record<string,number|number[]>){
 const current=await jobStagePartnerIds(tx,orgId,jobId);
 for(const stage of partnerStages){
  const raw=assignments[stage],selected=raw===undefined?[]:Array.isArray(raw)?raw:[raw];
  if(JSON.stringify([...selected].sort())===JSON.stringify([...(current[stage]||[])].sort()))continue;
  const base=taskId(jobId,stage),tasks=await tx.freightTransportTask.findMany({where:{orgId,jobId,id:{startsWith:base}},select:{id:true,status:true}});
  if(tasks.some((task:any)=>task.status!=='PLANNED'))throw createHttpError(409,'FREIGHT_CHANGED');
  const external=selected.filter(id=>id!==orgId),desired=new Map<string,number|null>([[base,external[0]??null],...external.slice(1).map(id=>[base+':partner:'+id,id] as [string,number])]);
  for(const task of tasks)if(!desired.has(task.id))await tx.freightTransportTask.update({where:{id:task.id},data:{partnerId:null}});
  for(const [id,partnerId] of desired)await tx.freightTransportTask.upsert({where:{id},create:{id,orgId,jobId,kind:stage==='pickup'?'PICKUP':stage==='delivery'?'DELIVERY':'OTHER',partnerId},update:{partnerId}});
 }
}

export async function jobPurchasePartnerIds(db:any,orgId:number,jobId:string){return [...new Set(Object.values(await jobStagePartnerIds(db,orgId,jobId)).flat())];}
export async function assertJobPurchasePartner(db:any,orgId:number,jobId:string,partyId:number|null){
 if(!partyId||!(await jobPurchasePartnerIds(db,orgId,jobId)).includes(partyId))throw createHttpError(400,'SHIPPING_PURCHASE_PARTNER_REQUIRED');
}
