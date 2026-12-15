import {createHash} from 'node:crypto';
import {createHttpError} from '../utils/http';
import {expensePayeeIds} from './expensePayee';
import {registerExpenseRequest} from './expenseRequest';

export async function registerBulkExpenseRequests(tx:any,orgId:number,actorId:number,body:any,appendQuantityRemark?:any){
 const fail=(code:string):never=>{throw createHttpError(400,code);};
 if(typeof body?.clientKey!=='string'||!/^[-\w]{8,64}$/.test(body.clientKey))fail('INVALID_TRANSACTION_KEY');
 if(!Array.isArray(body.entries)||!body.entries.length||body.entries.length>50)fail('EXPENSE_REQUEST_ITEMS_REQUIRED');
 if(body.shippingChargeId||body.managementNumber||body.evidenceFiles?.some((file:any)=>file.sourceId))fail('BULK_EXPENSE_INVALID_SOURCE');
 const prefix='bulk-'+createHash('sha256').update(body.clientKey).digest('hex').slice(0,40)+'-';
 const entries=body.entries.map((entry:any,index:number)=>{
  const payee=expensePayeeIds(entry),identity=payee.payeeEmployeeId?'E'+payee.payeeEmployeeId:'P'+payee.partnerOrgId;
  if(!entry.item||!Number.isSafeInteger(entry.item.transactionCodeId))fail('INVALID_EXPENSE_REQUEST_ITEM');
  return {entry,payee,identity,key:index===0?body.clientKey:prefix+createHash('sha256').update(identity).digest('hex').slice(0,16)};
 });
 const keys=entries.map((row:any)=>row.key);
 if(new Set(entries.map((row:any)=>row.identity)).size!==keys.length)fail('BULK_EXPENSE_DUPLICATE_PAYEE');
 if(new Set(entries.map((row:any)=>row.entry.item.transactionCodeId)).size!==1)fail('BULK_EXPENSE_SINGLE_CODE_REQUIRED');
 await tx.$queryRawUnsafe('SELECT pg_advisory_xact_lock($1::integer,hashtext($2::text))::text',orgId,prefix);
 const previous=await tx.expenseRequest.findMany({where:{orgId,OR:[{clientKey:body.clientKey},{clientKey:{startsWith:prefix}}]},select:{clientKey:true,createdByEmployeeId:true}});
 if(previous.length&&(previous.length!==entries.length||previous.some((row:any)=>!keys.includes(row.clientKey)||row.createdByEmployeeId!==actorId)))throw createHttpError(409,'EXPENSE_REQUEST_RETRY_MISMATCH');
 const documents=[];
 for(const {entry,payee,key} of entries){
  documents.push(await registerExpenseRequest(tx,orgId,actorId,{...body,entries:undefined,...payee,clientKey:key,automaticRequestDate:true,approvalSelection:entry.approvalSelection,items:[entry.item]},appendQuantityRemark));
  // Validate this document's deferred receipts while its audit context is live.
  // The enclosing transaction still rolls back the whole batch on any failure.
  await tx.$executeRawUnsafe('SET CONSTRAINTS ALL IMMEDIATE');
  await tx.$executeRawUnsafe('SET CONSTRAINTS ALL DEFERRED');
 }
 return {documents};
}
