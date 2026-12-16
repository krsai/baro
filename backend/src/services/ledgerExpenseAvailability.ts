import {approvalState} from './bankEvidence';
import {ledgerScale4,validateLedgerMoney} from './bankLedger';
import {documentOpeningAmount} from './accountingOpening';
import {ledgerEvidenceExceeded} from './ledgerEvidenceIssue';
import {createHttpError} from '../utils/http';
const fail=(code:string,status=400):never=>{throw createHttpError(status,code);};
// A submission-time check, without creating or reserving any ledger allocation.
// The final posting transaction still revalidates the actual remaining balance.
export async function assertLedgerExpenseAvailable(db:any,orgId:number,body:any,currency:string,reserved:Map<string,bigint>,excludedEntryIds:string[]=[]){
 if(body.evidenceType!=='EXPENSE')return;
 const rows=body.expenseItems;
 if(body.direction!=='OUT'||!Array.isArray(rows)||!rows.length||rows.length>50)fail('LEDGER_INVALID_EVIDENCE');
 const ids=rows.map((row:any)=>row?.itemId);
 if(ids.some((id:any)=>typeof id!=='string')||new Set(ids).size!==ids.length)fail('LEDGER_INVALID_EVIDENCE');
 const costs=await db.partnerTransactionCost.findMany({where:{orgId,id:{in:ids}}});
 if(costs.length!==ids.length||costs.some((cost:any)=>!cost.expenseRequestId||cost.currency!==currency||body.expenseRequestId!==undefined&&cost.expenseRequestId!==body.expenseRequestId))fail('LEDGER_INVALID_EVIDENCE');
 const requestIds=[...new Set<number>(costs.map((cost:any)=>cost.expenseRequestId))].sort((a,b)=>a-b),states=new Map();
 for(const id of requestIds){
  await db.$queryRawUnsafe('SELECT id FROM "ExpenseRequest" WHERE id=$1 AND "orgId"=$2 FOR UPDATE',id,orgId);
  const state=await approvalState(db,orgId,id);if(!state.approved)fail('LEDGER_EXPENSE_NOT_APPROVED');
  if(body.expenseVersion!==undefined&&state.version!==body.expenseVersion)fail('EXPENSE_REQUEST_CHANGED',409);states.set(id,state);
 }
 const schedules=await db.expensePaymentSchedule.findMany({where:{orgId,requestId:{in:requestIds},expenseItemId:{in:ids},active:true}});
 const schedule=body.paymentScheduleId?schedules.find((item:any)=>item.id===body.paymentScheduleId&&item.currency===currency):null;
 if((schedules.length||body.paymentScheduleId)&&(!schedule||requestIds.length!==1||ids.length!==1||ids[0]!==schedule.expenseItemId))fail('INVALID_EXPENSE_PAYMENT_SCHEDULE');
 for(const row of rows){
  const cost=costs.find((cost:any)=>cost.id===row.itemId),requested=ledgerScale4(validateLedgerMoney(row.amount,currency));
  const used=await db.bankLedgerEvidenceAllocation.findMany({where:{orgId,expenseItemId:cost.id,entry:{voidedAt:null},...(excludedEntryIds.length?{entryId:{notIn:excludedEntryIds}}:{})}});
  const paid=used.reduce((sum:bigint,item:any)=>sum+ledgerScale4(item.amount),0n),opening=await documentOpeningAmount(db,orgId,{expenseItemId:cost.id});
  const key='expense:'+cost.id,totalRequested=(reserved.get(key)||0n)+requested,state=states.get(cost.expenseRequestId);
  const source={documentType:'EXPENSE' as const,documentId:cost.expenseRequestId,documentNumber:state.managementNumber,itemId:cost.id,itemLine:cost.expenseRequestLine,description:cost.description,rowClientKey:body.clientKey};
  if(paid+opening+totalRequested>ledgerScale4(cost.amount))throw ledgerEvidenceExceeded(currency,source,ledgerScale4(cost.amount),paid,totalRequested,opening);
  if(schedule){
   const schedulePaid=used.filter((item:any)=>item.paymentScheduleId===schedule.id).reduce((sum:bigint,item:any)=>sum+ledgerScale4(item.amount),0n),scheduleKey='schedule:'+schedule.id,scheduleRequested=(reserved.get(scheduleKey)||0n)+requested;
   if(schedulePaid+scheduleRequested>ledgerScale4(schedule.amount))throw ledgerEvidenceExceeded(currency,{...source,paymentScheduleId:schedule.id},ledgerScale4(schedule.amount),schedulePaid,scheduleRequested);
   reserved.set(scheduleKey,scheduleRequested);
  }
  reserved.set(key,totalRequested);
 }
}
