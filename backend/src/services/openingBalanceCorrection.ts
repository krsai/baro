import {randomUUID} from 'node:crypto';
import {createHttpError} from '../utils/http';
import {retryEditTransaction} from '../utils/editRevision';
import {openingAdmin,openingSum} from './accountingOpening';
import {ledgerDate,ledgerScale4,ledgerMoney,validateLedgerMoney} from './bankLedger';

export async function withOpeningCorrections(db:any,orgId:number,items:any[],asOf?:string):Promise<any[]>{
 const ids=items.filter(row=>row.kind==='OPENING').map(row=>row.id);
 if(!ids.length)return items;
 const events=await db.$queryRawUnsafe(`SELECT "openingItemId",amount::text,reason,"effectiveDate",revision FROM "AccountingOpeningCorrection" WHERE "orgId"=$1 AND "openingItemId"=ANY($2::text[]) AND ($3::text IS NULL OR "effectiveDate"<=$3) ORDER BY revision`,orgId,ids,asOf||null);
 return items.map(row=>{
  const original=row.sourceAmount??row.amount;
  const own=events.filter((event:any)=>event.openingItemId===row.id);
  if(!own.length)return row.sourceAmount===undefined?row:{...row,amount:original,correctionAmount:'0',correctionNotes:[]};
  const reduced=own.reduce((sum:bigint,event:any)=>sum+ledgerScale4(event.amount),0n);
  return {...row,sourceAmount:String(original),correctionAmount:ledgerMoney(reduced,row.currencyCode),correctionNotes:own.map((event:any)=>event.reason),amount:ledgerMoney(ledgerScale4(original)-reduced,row.currencyCode)};
 });
}

// Explicit administrative correction. No cash entry, invoice or original amount is rewritten.
export async function correctOpeningBalance(db:any,orgId:number,actorId:number,id:string,body:any){
 if(!body||typeof body!=='object'||typeof body.reason!=='string')throw createHttpError(400,'OPENING_INVALID_INPUT');
 const revision=body.revision,key=body.clientKey,reason=body.reason.trim(),date=ledgerDate(body.effectiveDate);
 if(!Number.isSafeInteger(revision)||revision<0||typeof key!=='string'||!key||key.length>100||typeof reason!=='string'||!reason||reason.length>1000)throw createHttpError(400,'OPENING_INVALID_INPUT');
 return retryEditTransaction(db,async(tx:any)=>{
  await openingAdmin(tx,orgId,actorId);
  await tx.$queryRawUnsafe('SELECT id FROM "Organization" WHERE id=$1 FOR UPDATE',orgId);
  await tx.$queryRawUnsafe('SELECT id FROM "AccountingOpeningItem" WHERE id=$1 AND "orgId"=$2 FOR UPDATE',id,orgId);
  const item=await tx.accountingOpeningItem.findFirst({where:{id,orgId,kind:'OPENING',voidedAt:null},include:{allocations:{where:{entry:{voidedAt:null}}}}});
  if(!item)throw createHttpError(409,'OPENING_SOURCE_CHANGED');
  const amount=validateLedgerMoney(body.amount,item.currencyCode);
  if(ledgerScale4(amount)<=0n)throw createHttpError(400,'OPENING_INVALID_INPUT');
  const old=await tx.$queryRawUnsafe(`SELECT *,amount::text AS amount FROM "AccountingOpeningCorrection" WHERE "orgId"=$1 AND "clientKey"=$2`,orgId,key);
  if(old[0]){
   const previous=old[0];
   if(previous.openingItemId!==id||previous.actorId!==actorId||previous.revision!==revision+1||ledgerScale4(previous.amount)!==ledgerScale4(amount)||previous.reason!==reason||previous.effectiveDate!==date)throw createHttpError(409,'LEDGER_RETRY_CONFLICT');
   return previous;
  }
  const current=await withOpeningCorrections(tx,orgId,[item]);
  if(ledgerScale4(current[0].amount)-openingSum(item.allocations)!==ledgerScale4(body.expectedRemaining))throw createHttpError(409,'OPENING_SOURCE_CHANGED');
  const eventId=randomUUID();
  await tx.$executeRawUnsafe(`INSERT INTO "AccountingOpeningCorrection" (id,"orgId","openingItemId",revision,"clientKey",amount,reason,"effectiveDate","actorId") VALUES ($1,$2,$3,$4,$5,$6::numeric,$7,$8,$9)`,eventId,orgId,id,revision+1,key,amount,reason,date,actorId);
  return {id:eventId,openingItemId:id,amount,revision:revision+1};
 });
}
