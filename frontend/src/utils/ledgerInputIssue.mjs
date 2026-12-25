import {allowsCodeNoEvidence} from './ledgerNoEvidence.mjs';
import {validDocumentEvidence} from './documentEvidence.mjs';
import {validEvidencePath} from './evidenceReference.mjs';
import {ledgerTransferCurrency} from './ledgerFlow.mjs';

// BANK_FEE deliberately has no recipient or evidence document. The server
// resolves its company-owned BNFE code again before creating the ledger entry.
export function ledgerInputIssue(rows,accounts,parties,evidenceFiles,previousEvidence=[],codes=[]){
 if(evidenceFiles!==undefined&&!validDocumentEvidence(evidenceFiles,previousEvidence))return {field:'evidence',index:0,rowNumber:1,fee:false};
 const expenseAmounts=new Map();
 const scale=value=>{const match=/^(\d+)(?:\.(\d{1,4}))?$/.exec(String(value??''));return match?BigInt(match[1])*10000n+BigInt((match[2]||'').padEnd(4,'0')):null;};
 for(const [index,row] of rows.entries()){
  let field;
  if(!String(row.amount??'').trim())field='amount';
  else if(row.discountAmount!=null&&(!scale(row.discountAmount)||scale(row.discountAmount)>=scale(row.amount)||scale(row.discountAmount)%(accounts.find(a=>a.id===row.accountId)?.currencyCode==='USD'?100n:10000n)!==0n))field='discount';
  else if(!row.accountingCodeId)field='code';
  else if(row.entryKind==='WRITEOFF'&&!row.purpose?.trim())field='purpose';
  else if(row.entryKind==='BANK'){
   const account=accounts.find(account=>account.id===row.accountId);
   if(!account)field='account';
   else if(row.counterparty?.kind==='ACCOUNT'&&ledgerTransferCurrency(row,accounts,parties)!==account.currencyCode&&!row.transferAmount?.trim())field='transferAmount';
   else if(['FILE','NONE'].includes(row.evidenceType)&&!row.counterparty)field='counterparty';
   else if(row.evidenceType==='NONE'&&(!allowsCodeNoEvidence(codes.find(code=>code.id===row.accountingCodeId),row.counterparty)||!row.evidenceNumber?.trim()||row.evidenceNumber.trim().length>500||/[\r\n]/.test(row.evidenceNumber)))field='noEvidence';
   else if(row.evidenceType==='FILE'&&row.counterparty?.kind!=='ACCOUNT'&&(evidenceFiles===undefined?!validEvidencePath(row.evidenceNumber):!evidenceFiles.length||!validDocumentEvidence(evidenceFiles,previousEvidence)))field='evidence';
   else if(['INVOICE','EXPENSE','OPENING','PAYROLL'].includes(row.evidenceType)&&!row.document?.id)field='document';
   else if(row.evidenceType==='EXPENSE'&&!row.expenseItems?.length)field='allocation';
   else if(row.evidenceType==='EXPENSE'&&row.document?.paymentSchedule?.some(schedule=>row.expenseItems.some(item=>item.itemId===schedule.expenseItemId))&&!row.paymentScheduleId)field='schedule';
  }
  if(!field&&row.entryKind==='BANK'&&row.evidenceType==='EXPENSE'){
   for(const item of row.expenseItems||[]){
    const source=row.document?.items?.find(source=>source.id===item.itemId),amount=scale(item.amount);
    const schedule=row.paymentScheduleId?row.document?.paymentSchedule?.find(schedule=>schedule.id===row.paymentScheduleId):null;
    const available=scale(schedule?.remaining??source?.remaining),key=row.paymentScheduleId?'schedule:'+row.paymentScheduleId:'expense:'+item.itemId;
    if(amount==null)continue;
    const total=(expenseAmounts.get(key)||0n)+amount;expenseAmounts.set(key,total);
    if(available!=null&&total>available){field='allocationBalance';break;}
   }
  }
  if(field){
   const parentKey=row.feeForClientKey||row.parentClientKey;
   const visible=rows.filter(row=>!row.feeForClientKey&&row.entryKind!=='FEE');
   return {field,index,rowNumber:visible.findIndex(item=>item.clientKey===(parentKey||row.clientKey))+1,fee:row.evidenceType==='BANK_FEE'||row.entryKind==='FEE'};
  }
 }
 return null;
}
