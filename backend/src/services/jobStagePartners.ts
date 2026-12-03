import {createHttpError} from '../utils/http';

export const partnerStages=['pickup','exportCustoms','originHandling','mainCarriage','destinationHandling','importCustoms','delivery','packing'] as const;
const taskId=(jobId:string,stage:string)=>jobId+':service:'+stage;

export async function jobStagePartners(db:any,orgId:number,jobId:string){
 const rows=await db.freightTransportTask.findMany({where:{orgId,jobId,id:{in:partnerStages.map(stage=>taskId(jobId,stage))},partnerId:{not:null}},select:{id:true,partnerId:true}});
 const job=(await db.$queryRawUnsafe('SELECT data->\'ownStagePartners\' AS own FROM "FreightJob" WHERE id=$1 AND "orgId"=$2',jobId,orgId))[0];
 return {...Object.fromEntries(partnerStages.filter(stage=>job?.own?.[stage]===true).map(stage=>[stage,orgId])),...Object.fromEntries(rows.map((row:any)=>[row.id.slice((jobId+':service:').length),row.partnerId]))};
}

export async function assignJobStagePartners(tx:any,orgId:number,jobId:string,assignments:Record<string,number>){
 const current=await jobStagePartners(tx,orgId,jobId);
 for(const stage of partnerStages){
  const selected=assignments[stage]??null,partnerId=selected===orgId?null:selected;
  if(selected===(current[stage]??null))continue;
  const id=taskId(jobId,stage);
  const task=await tx.freightTransportTask.findFirst({where:{id,orgId,jobId},select:{status:true}});
  if(task&&task.status!=='PLANNED')throw createHttpError(409,'FREIGHT_CHANGED');
  await tx.freightTransportTask.upsert({where:{id},create:{id,orgId,jobId,kind:stage==='pickup'?'PICKUP':stage==='delivery'?'DELIVERY':'OTHER',partnerId},update:{partnerId}});
 }
}
