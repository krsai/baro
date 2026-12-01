import {createHttpError} from '../utils/http';

export const partnerStages=['pickup','exportCustoms','originHandling','mainCarriage','destinationHandling','importCustoms','delivery','packing'] as const;
const taskId=(jobId:string,stage:string)=>jobId+':service:'+stage;

export async function jobStagePartners(db:any,orgId:number,jobId:string){
 const rows=await db.freightTransportTask.findMany({where:{orgId,jobId,id:{in:partnerStages.map(stage=>taskId(jobId,stage))},partnerId:{not:null}},select:{id:true,partnerId:true}});
 return Object.fromEntries(rows.map((row:any)=>[row.id.slice((jobId+':service:').length),row.partnerId]));
}

export async function assignJobStagePartners(tx:any,orgId:number,jobId:string,assignments:Record<string,number>){
 const current=await jobStagePartners(tx,orgId,jobId);
 for(const stage of partnerStages){
  const partnerId=assignments[stage]??null;
  if(partnerId===(current[stage]??null))continue;
  const id=taskId(jobId,stage);
  const task=await tx.freightTransportTask.findFirst({where:{id,orgId,jobId},select:{status:true}});
  if(task&&task.status!=='PLANNED')throw createHttpError(409,'FREIGHT_CHANGED');
  await tx.freightTransportTask.upsert({where:{id},create:{id,orgId,jobId,kind:stage==='pickup'?'PICKUP':stage==='delivery'?'DELIVERY':'OTHER',partnerId},update:{partnerId}});
 }
}
