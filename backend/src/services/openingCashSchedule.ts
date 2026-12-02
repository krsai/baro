import {randomUUID} from 'node:crypto';
import {retryEditTransaction} from '../utils/editRevision';
import {createHttpError} from '../utils/http';
import {openingAdmin} from './accountingOpening';
import {requiredCashScheduleDate} from './cashSchedule';

export async function changeOpeningCashSchedule(db:any,orgId:number,actorId:number,id:string,body:any){
 const date=requiredCashScheduleDate(body.scheduledDate),revision=body.revision,key=body.clientKey;
 if(!Number.isSafeInteger(revision)||revision<0||typeof key!=='string'||!key||key.length>100)throw createHttpError(400,'OPENING_INVALID_INPUT');
 return retryEditTransaction(db,async(tx:any)=>{
  await openingAdmin(tx,orgId,actorId);
  await tx.$queryRawUnsafe('SELECT id FROM "AccountingOpeningItem" WHERE id=$1 AND "orgId"=$2 FOR UPDATE',id,orgId);
  const previous=await tx.openingCashScheduleEvent.findUnique({where:{orgId_clientKey:{orgId,clientKey:key}}});
  if(previous){if(previous.openingItemId!==id||previous.scheduledDate!==date||previous.revision!==revision+1||previous.actorId!==actorId)throw createHttpError(409,'OPENING_SOURCE_CHANGED');return previous;}
  const item=await tx.accountingOpeningItem.findFirst({where:{id,orgId,kind:'OPENING',voidedAt:null}});
  if(!item)throw createHttpError(409,'OPENING_SOURCE_CHANGED');
  const latest=await tx.openingCashScheduleEvent.findFirst({where:{orgId,openingItemId:id},orderBy:{revision:'desc'}});
  if((latest?.revision||0)!==revision)throw createHttpError(409,'OPENING_SOURCE_CHANGED');
  return tx.openingCashScheduleEvent.create({data:{id:randomUUID(),orgId,openingItemId:id,revision:revision+1,scheduledDate:date,actorId,origin:'USER',clientKey:key}});
 });
}
