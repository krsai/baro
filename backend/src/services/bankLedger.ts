import {withOpeningCorrections} from './openingBalanceCorrection';
import {invoiceWriteOffRemaining} from './ledgerWriteOff';
import {linkedLedgerEvidence} from './linkedLedgerEvidence';
import {changeOpeningCashSchedule} from './openingCashSchedule';
import {validateAttachmentEvidence} from './evidenceAttachments';
import {normalizeDocumentEvidence} from './documentEvidence';
import {ledgerReferenceDetails} from './ledgerReferences';
import {invoiceCurrencyAmount,mixedInvoiceRemaining} from './invoiceCurrencies';
import {invoiceEvidenceAccounting} from './invoiceAccounting';
import {prepareLedgerMaterial} from './materialItems';
import {Prisma} from '@prisma/client';
import {companyRoleFeatures} from '../utils/companyRoleAccess';
import {ledgerTaxInput,ledgerTaxSnapshot} from './ledgerVat';
import {searchPayrollEvidence,importLockedPayrollPayables} from './payrollPayables';
import {readAccountingOpeningHistory} from './accountingOpeningHistory';
import {readAccountingOpening,voidAccountingOpening,openingSum,invoiceOpeningRemaining} from './accountingOpening';
import {expensePaymentScheduleStatus} from './expensePaymentSchedule';
import {companyNameCodeSearch} from './companySearch';
import {counterpartyInput,entryCounterparty,resolveLedgerCounterparty,ledgerCounterpartyOptions,attachLedgerCounterpartyNames} from './ledgerCounterparty';
import {requireLedgerAdjustmentAccess} from './ledgerAdjustmentAccess';
import {reconcileLedgerBalances} from './ledgerBalance';
import {listLedgerChanges,acknowledgeLedgerChange} from './ledgerChanges';
import {createHash,randomUUID} from 'node:crypto';
import {createHttpError} from '../utils/http';
import {retryEditTransaction} from '../utils/editRevision';
import {resolveEvidence,approvalState,approveExpense,listExpenseApprovalInbox,attachExpenseApprovalStates} from './bankEvidence';
import {legacyExpenseNumber,formerDocumentIds} from './documentNumber';
import {loadAccountOverview} from './accountOverview';
import {withWriteOffCodes,requireWriteOffCode,accountingCodeId,ledgerAccountingCode,bankFeeAccountingCode} from './accountingCode';
import {readLedgerEdit} from './bankLedgerEdit';
import {listApprovalOverview} from './approvalOverview';
import {attachLedgerActorNames} from './ledgerActors';
import {loadReferenceExchangeRates} from './referenceExchangeRates';

// Internal lower bound only; new accounts have no user-defined opening period.
export const LEDGER_ZERO_START='0001-01-01';
const fail=(code:string,status=400):never=>{throw createHttpError(status,code);};
const text=(value:any,max:number)=>typeof value==='string'&&value.trim()&&value.trim().length<=max?value.trim():fail('LEDGER_INVALID_INPUT');
const ledgerRemark=(value:any)=>typeof value==='string'&&value.trim().length<=1000?value.trim():fail('LEDGER_INVALID_INPUT');
export const ledgerDate=(value:any)=>{
  if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(value))return fail('LEDGER_INVALID_DATE');
  const date=new Date(`${value}T00:00:00.000Z`);
  if(!Number.isFinite(date.getTime())||date.toISOString().slice(0,10)!==value)return fail('LEDGER_INVALID_DATE');
  return value;
};
const currency=(value:any)=>['USD','VND','KRW'].includes(value)?value:fail('LEDGER_INVALID_CURRENCY');
const ledgerToday=()=>new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Ho_Chi_Minh',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
const digits=(code:string)=>code==='USD'?2:0;
const raw=(value:any)=>typeof value?.toFixed==='function'&&typeof value!=='number'?value.toFixed(4):String(value);
export const ledgerScale4=(value:any):bigint=>{
  const s=raw(value);
  if(!/^-?\d+(\.\d{1,4})?$/.test(s))return fail('LEDGER_INVALID_AMOUNT');
  const negative=s.startsWith('-'),[whole,fraction='']=s.replace(/^-/,'').split('.');
  return (negative?-1n:1n)*(BigInt(whole!)*10000n+BigInt(fraction.padEnd(4,'0')));
};
export const ledgerMoney=(value:bigint,code:string)=>{
  const negative=value<0n,absolute=(negative?-value:value).toString().padStart(5,'0'),n=digits(code);
  return `${negative?'-':''}${absolute.slice(0,-4)}${n?'.'+absolute.slice(-4,-4+n):''}`;
};
export const validateLedgerMoney=(value:any,code:string,opening=false)=>{
  if(typeof value!=='string'||value.length>30||!new RegExp(`^${opening?'-?':''}\\d{1,20}${digits(code)?'(\\.\\d{1,2})?':''}$`).test(value))return fail('LEDGER_INVALID_AMOUNT');
  const minor=ledgerScale4(value);
  if(!opening&&minor<=0n)return fail('LEDGER_INVALID_AMOUNT');
  return ledgerMoney(minor,code);
};
const clientKey=(value:any)=>/^[0-9a-f-]{36}$/i.test(String(value))?String(value):fail('LEDGER_INVALID_CLIENT_KEY');
const delta=(rows:any[])=>rows.reduce((sum:bigint,row:any)=>sum+(row.direction==='IN'?1n:-1n)*ledgerScale4(row._sum.amount||'0'),0n);
const sums=(db:any,where:any)=>db.bankLedgerEntry.groupBy({by:['direction'],where:{...where,voidedAt:null},_sum:{amount:true}});
export async function saveLedgerAccount(db:any,orgId:number,actor:string,body:any){
  const code=currency(body.currencyCode),key=clientKey(body.clientKey);
  const data={orgId,clientKey:key,bankName:text(body.bankName,120),accountNumber:text(body.accountNumber,100),accountHolder:text(body.accountHolder,160),currencyCode:code,openingDate:ledgerDate(body.openingDate),openingBalance:validateLedgerMoney(body.openingBalance,code,true)};
  if(data.openingDate>ledgerToday())return fail('LEDGER_FUTURE_DATE');
  return retryEditTransaction(db,async(tx:any)=>{
    const previous=await tx.bankLedgerAccount.findUnique({where:{orgId_clientKey:{orgId,clientKey:key}}});
    if(previous){
      if(Object.entries(data).some(([field,value])=>field==='openingBalance'?ledgerScale4(previous[field])!==ledgerScale4(value):previous[field]!==value))return fail('LEDGER_RETRY_CONFLICT',409);
      return previous;
    }
    if(await tx.bankLedgerAccount.findFirst({where:{orgId,bankName:data.bankName,accountNumber:data.accountNumber,currencyCode:code}}))return fail('LEDGER_ACCOUNT_EXISTS',409);
    return tx.bankLedgerAccount.create({data:{...data,createdBy:actor}});
  });
}
export async function postLedgerEntry(db:any,orgId:number,actor:string,accountId:string,body:any){return retryEditTransaction(db,tx=>postLedgerEntryInTransaction(tx,orgId,actor,accountId,body));}
// Input, VAT and evidence use gross amounts. Only the bank movement is net.
export function ledgerDiscount(row:any,currency:string){
 if(row.discountAmount===undefined)return 0n;
 if(!['EXPENSE','INVOICE'].includes(row.evidenceType)||row.counterparty?.kind==='ACCOUNT')return fail('LEDGER_INVALID_SETTLEMENT');
 const discount=ledgerScale4(validateLedgerMoney(row.discountAmount,currency));
 if(discount>=ledgerScale4(validateLedgerMoney(row.amount,currency)))return fail('LEDGER_INVALID_AMOUNT');
 return discount;
}
export async function postLedgerEntryInTransaction(tx:any,orgId:number,actor:string,accountId:string,body:any,settlement?:{fee:string,writeOff:string,revisesEntryId?:string|undefined,internalTransferSourceId?:string,documentId?:string,documentPosition?:number}){
    if(body.evidenceType==='BANK_FEE')body={...body,accountingCodeId:(await bankFeeAccountingCode(tx,orgId)).id};
    if(body.counterparty?.kind==='ACCOUNT'&&!body.evidenceNumber)body={...body,evidenceNumber:'IBT:'+body.clientKey};
    let account=await tx.bankLedgerAccount.findFirst({where:{id:accountId,orgId}});
    if(!account&&accountId.startsWith('entity:')){
      const masterId=accountId.slice(7);
      await tx.$queryRawUnsafe('SELECT id FROM "Organization" WHERE id=$1 FOR UPDATE',orgId);
      const master=await tx.organizationBankAccount.findFirst({where:{id:masterId,orgId,entityId:orgId},include:{currency:true}});
      if(!master)return fail('LEDGER_ACCOUNT_NOT_FOUND',404);
      account=await tx.bankLedgerAccount.findFirst({where:{orgId,entityAccountId:masterId,currencyCode:master.currency.code}});
      if(!account){
        const openingDate=LEDGER_ZERO_START,openingBalance='0';
        account=await tx.bankLedgerAccount.create({data:{orgId,entityAccountId:masterId,clientKey:randomUUID(),bankName:master.bankName,accountNumber:master.accountNumber,accountHolder:master.accountHolder,currencyCode:master.currency.code,openingDate,openingBalance,createdBy:actor}});
      }
    }
    if(!account)return fail('LEDGER_ACCOUNT_NOT_FOUND',404);
    const transactionDate=ledgerDate(body.transactionDate);
    if(transactionDate>ledgerToday())return fail('LEDGER_FUTURE_DATE');
    if(transactionDate<account.openingDate)return fail('LEDGER_BEFORE_OPENING');
    if(!['IN','OUT'].includes(body.direction))return fail('LEDGER_INVALID_DIRECTION');
    let transferAmount:string|undefined;
    if(body.counterparty?.kind==='ACCOUNT'&&(!body.evidenceType||body.evidenceType==='FILE')){
      await tx.$queryRawUnsafe('SELECT id FROM "OrganizationBankAccount" WHERE id=$1 AND "orgId"=$2 FOR SHARE',body.counterparty.id,orgId);
      const target=await tx.organizationBankAccount.findFirst({where:{id:body.counterparty.id,orgId,entityId:orgId,isActive:true},include:{currency:true}});
      if(!target)return fail('LEDGER_COUNTERPARTY_INVALID');
      if(body.transferCurrencyCode!==undefined&&body.transferCurrencyCode!==target.currency.code)return fail('LEDGER_TRANSFER_CURRENCY_CHANGED');
      transferAmount=validateLedgerMoney(body.transferAmount??(target.currency.code===account.currencyCode?body.amount:undefined),target.currency.code);
      if(target.currency.code===account.currencyCode&&ledgerScale4(transferAmount)!==ledgerScale4(body.amount))return fail('LEDGER_TRANSFER_AMOUNT_MISMATCH');
    }else if(body.transferAmount!==undefined)return fail('LEDGER_TRANSFER_EVIDENCE_INVALID');
    body=await invoiceEvidenceAccounting(tx,orgId,body,account.currencyCode);
    const codeId=accountingCodeId(body.accountingCodeId);
    if(body.evidenceType==='EXPENSE'&&Object.keys(ledgerTaxInput(body)).length)return fail('LEDGER_INVALID_VAT');
    const generatedPurpose=codeId!==null&&body.evidenceType!=='ADJUSTMENT'&&(body.remark===undefined||ledgerRemark(body.remark)==='');
    const purpose=body.remark!==undefined?(body.evidenceType==='ADJUSTMENT'?text(body.remark,1000):ledgerRemark(body.remark)):generatedPurpose?'':text(body.purpose,1000);
    const noncash=settlement&&body.direction==='IN'&&body.evidenceType==='INVOICE'&&ledgerScale4(settlement.fee)===0n&&ledgerScale4(settlement.writeOff)>0n&&/^0+(\.0+)?$/.test(String(body.amount));
    if(noncash&&Object.keys(ledgerTaxInput(body)).length)return fail('LEDGER_INVALID_VAT');
    const data:any={orgId,accountId:account.id,clientKey:clientKey(body.clientKey),transactionDate,direction:body.direction,amount:validateLedgerMoney(body.amount,account.currencyCode,Boolean(noncash)),...await ledgerTaxSnapshot(tx,orgId,codeId,body,account.currencyCode),purpose,...(codeId===null?{}:{accountingCodeId:codeId})};
    const gross=data.amount,discount=ledgerDiscount(body,account.currencyCode);
    if(discount){
      if(!settlement)return fail('LEDGER_INVALID_SETTLEMENT');
      data.discountAmount=ledgerMoney(discount,account.currencyCode);
      data.amount=ledgerMoney(ledgerScale4(gross)-discount,account.currencyCode);
    }
    const previous=await tx.bankLedgerEntry.findUnique({where:{orgId_clientKey:{orgId,clientKey:data.clientKey}},include:{ledgerDocument:true,managementIdentity:{select:{managementNumber:true}},bankFeeParent:true,allocations:true}});
    if(previous){
      if(ledgerScale4(previous.discountAmount||'0')!==discount)return fail('LEDGER_RETRY_CONFLICT',409);
      if(ledgerScale4(previous.internalTransferAmount||'0')!==ledgerScale4(transferAmount||'0'))return fail('LEDGER_RETRY_CONFLICT',409);
      const requestedParty=counterpartyInput(body.counterparty),savedParty=entryCounterparty(previous);
      if(requestedParty&&(!savedParty||requestedParty.kind!==savedParty.kind||requestedParty.id!==savedParty.id))return fail('LEDGER_COUNTERPARTY_MISMATCH');
      if((body.materialItemId||null)!==(previous.materialItemId??null)||(body.materialVariantId??null)!==(previous.materialItemSnapshot?.variantId??null))return fail('LEDGER_RETRY_CONFLICT',409);
      if((previous.accountingCodeId??null)!==codeId)return fail('LEDGER_RETRY_CONFLICT',409);
      if(generatedPurpose)data.purpose=previous.purpose;
      if((previous.subtotal!=null)!==('subtotal' in data)||Object.entries(data).some(([field,value])=>['amount','discountAmount','subtotal','vatRate','vatAmount'].includes(field)?!new Prisma.Decimal(previous[field]).eq(value as any):previous[field]!==value))return fail('LEDGER_RETRY_CONFLICT',409);
      const type=body.evidenceType||'FILE',fee=validateLedgerMoney(settlement?.fee||body.bankFee||'0',account.currencyCode,true),loss=settlement?.writeOff||'0';
      const requested=type==='EXPENSE'?(body.expenseItems||[]).map((r:any)=>`${r.itemId}:${ledgerScale4(r.amount)}:${body.paymentScheduleId||''}`).sort():[];
      const saved=type==='EXPENSE'?(previous.allocations||[]).map((r:any)=>`${r.expenseItemId}:${ledgerScale4(r.amount)}:${r.paymentScheduleId||''}`).sort():[];
      if((previous.revisesEntryId||null)!==(settlement?.revisesEntryId||null)||(previous.createdBy&&previous.createdBy!==actor)||(previous.settlementMode||'LEGACY')!==(settlement?'ROWS':'LEGACY')||ledgerScale4(previous.writeOffAmount||'0')!==ledgerScale4(loss)||(previous.evidenceType||'FILE')!==type||ledgerScale4(previous.bankFee||'0')!==ledgerScale4(fee)||JSON.stringify(requested)!==JSON.stringify(saved)||(['NONE','FILE','INVOICE','OPENING','PAYROLL'].includes(type)&&previous.evidenceNumber!==String(body.evidenceType==='PAYROLL'?body.payrollItemId:body.evidenceType==='OPENING'?body.openingItemId:body.evidenceNumber||'').trim()))return fail('LEDGER_RETRY_CONFLICT',409);
      return previous;
    }
    if(codeId!==null){const selected=await ledgerAccountingCode(tx,orgId,codeId,body.direction);if(generatedPurpose)data.purpose=selected.description;}
    if(settlement?.documentId&&(body.evidenceType||'FILE')==='FILE'&&body.counterparty?.kind!=='ACCOUNT'){
     const document=await tx.bankLedgerDocument.findFirst({where:{id:settlement.documentId,orgId}});
     if(!document||!Array.isArray(document.evidenceFiles)||!document.evidenceFiles.length)return fail('LEDGER_FILE_REQUIRED');
     body={...body,evidenceNumber:document.evidenceFiles[0].path};
    }
    if(!settlement?.revisesEntryId&&(body.evidenceType||'FILE')==='FILE'&&body.counterparty?.kind!=='ACCOUNT')return fail('LEDGER_INVALID_EVIDENCE');
    const evidence=await resolveEvidence(tx,orgId,account,{...body,comparisonSourceEntryId:settlement?.revisesEntryId,amount:gross,bankFee:settlement?.fee||body.bankFee,writeOffAmount:settlement?.writeOff||'0'},Boolean(settlement?.documentId));
    const {allocations,openingItemId,payrollItemId,...fields}=evidence as any;
    const party=await resolveLedgerCounterparty(tx,orgId,account,body,allocations);
    const priorMaterial=settlement?.revisesEntryId?await tx.bankLedgerEntry.findFirst({where:{id:settlement.revisesEntryId,orgId}}):undefined;
    const material=await prepareLedgerMaterial(tx,orgId,body,priorMaterial);
    const entry=await tx.bankLedgerEntry.create({data:{...(settlement?.documentId?{documentId:settlement.documentId,documentPosition:settlement.documentPosition??null}:{}),...material,...data,...fields,...party,...(transferAmount?{internalTransferAmount:transferAmount}:{}),...(settlement?{settlementMode:'ROWS',...(settlement.revisesEntryId?{revisesEntryId:settlement.revisesEntryId}:{}),...(settlement.internalTransferSourceId?{internalTransferSourceId:settlement.internalTransferSourceId}:{})}:{}),createdBy:actor,...(allocations.length?{allocations:{create:allocations.map((row:any)=>({...row,orgId}))}}:{})}});
    if(payrollItemId)await tx.payrollPayableAllocation.create({data:{orgId,entryId:entry.id,payrollItemId,amount:data.amount}});
    if(openingItemId)await tx.accountingOpeningAllocation.create({data:{orgId,entryId:entry.id,openingItemId,amount:data.amount}});
    if(party.counterpartyAccountId&&!settlement?.internalTransferSourceId){
      if(ledgerScale4(fields.bankFee||'0')!==0n||ledgerScale4(settlement?.writeOff||'0')!==0n)return fail('LEDGER_TRANSFER_EVIDENCE_INVALID');
      const old=settlement?.revisesEntryId?await tx.bankLedgerEntry.findFirst({where:{id:settlement.revisesEntryId,orgId}}):null;
      const oldPeer=old?await tx.bankLedgerEntry.findFirst({where:{orgId,...(old.internalTransferSourceId?{id:old.internalTransferSourceId}:{internalTransferSourceId:old.id})}}):null;
      await postLedgerEntryInTransaction(tx,orgId,actor,'entity:'+party.counterpartyAccountId,{clientKey:randomUUID(),transactionDate,direction:body.direction==='OUT'?'IN':'OUT',amount:transferAmount,transferAmount:data.amount,accountingCodeId:codeId,remark:data.purpose,evidenceType:'FILE',evidenceNumber:fields.evidenceNumber,counterparty:{kind:'ACCOUNT',id:account.entityAccountId}},{fee:'0',writeOff:'0',...(settlement?.documentId?{documentId:settlement.documentId}:{}),internalTransferSourceId:entry.id,...(oldPeer?{revisesEntryId:oldPeer.id}:{})});
    }
    return entry;
}
export async function listLedgerAccounts(db:any,orgId:number){return retryEditTransaction(db,tx=>readLedgerAccounts(tx,orgId));}
export async function readLedgerAccounts(tx:any,orgId:number,asOf?:string,beforeTransactions=false){
    const accounts=await tx.bankLedgerAccount.findMany({where:{orgId},include:{entityAccount:true},orderBy:[{createdAt:'asc'},{id:'asc'}]});
    const masters=await tx.organizationBankAccount.findMany({where:{orgId,entityId:orgId},include:{currency:true},orderBy:[{sortOrder:'asc'},{createdAt:'asc'},{id:'asc'}]});
    const totals=await tx.bankLedgerEntry.groupBy({by:['accountId','direction'],where:{orgId,voidedAt:null,...(asOf?(beforeTransactions?{OR:[{transactionDate:{lt:asOf}},{transactionDate:asOf,evidenceType:'ADJUSTMENT'}]}:{transactionDate:{lte:asOf}}):{})},_sum:{amount:true}});
    const result=accounts.map((account:any)=>({...account,displayName:account.entityAccount?.displayName,accountKind:account.entityAccount?.accountKind||'BANK',sortOrder:account.entityAccount?.sortOrder??0,openingBalance:ledgerMoney(ledgerScale4(account.openingBalance),account.currencyCode),currentBalance:ledgerMoney((!asOf||account.openingDate<=asOf?ledgerScale4(account.openingBalance):0n)+delta(totals.filter((row:any)=>row.accountId===account.id)),account.currencyCode)}));
    for(const master of masters)if(!accounts.some((a:any)=>a.entityAccountId===master.id&&a.currencyCode===master.currency.code))result.push({...master,id:'entity:'+master.id,currencyCode:master.currency.code,openingDate:LEDGER_ZERO_START,openingBalance:'0',currentBalance:'0',setupRequired:true} as any);
    return result.sort((a:any,b:any)=>a.sortOrder-b.sortOrder||new Date(a.createdAt).getTime()-new Date(b.createdAt).getTime()||a.id.localeCompare(b.id));
}
export async function listLedgerEntries(db:any,orgId:number,accountId:string,query:any){
  const start=ledgerDate(query.start),end=ledgerDate(query.end),page=Number(query.page||0);
  if(start>end||!Number.isSafeInteger(page)||page<0||page>100000)return fail('LEDGER_INVALID_RANGE');
  return retryEditTransaction(db,async(tx:any)=>{
    const account=await tx.bankLedgerAccount.findFirst({where:{id:accountId,orgId}});
    if(!account)return fail('LEDGER_ACCOUNT_NOT_FOUND',404);
    const scope={orgId,accountId};
    const rows=await withWriteOffCodes(tx,orgId,await tx.bankLedgerEntry.findMany({where:{...scope,transactionDate:{gte:start,lte:end}},orderBy:[{transactionDate:'asc'},{evidenceType:'asc'},{createdAt:'asc'},{id:'asc'}],skip:page*100,take:101,include:{ledgerDocument:true,managementIdentity:{select:{managementNumber:true}},bankFeeParent:true,allocations:{include:{expenseItem:{select:{id:true,expenseRequestLine:true,transactionCode:{select:{id:true,code:true,nameKo:true,nameEn:true,nameVi:true}}}}}},internalTransferMirror:{select:{id:true}},accountingCode:{select:{id:true,code:true,nameKo:true,nameEn:true,nameVi:true,base:{include:{expenseType:true}}}},settlementLines:{orderBy:{createdAt:'asc'},include:{accountingCode:{select:{id:true,code:true,nameKo:true,nameEn:true,nameVi:true,base:{include:{expenseType:true}}}}}}}}));
    const allTotals=await sums(tx,scope),periodTotals=await sums(tx,{...scope,transactionDate:{gte:start,lte:end}});
    const first=rows[0];
    const prefix=first?{OR:[{transactionDate:{lt:first.transactionDate}},{transactionDate:first.transactionDate,evidenceType:{lt:first.evidenceType}},{transactionDate:first.transactionDate,evidenceType:first.evidenceType,createdAt:{lt:first.createdAt}},{transactionDate:first.transactionDate,evidenceType:first.evidenceType,createdAt:first.createdAt,id:{lt:first.id}}]}:{transactionDate:{lt:start}};
    const carry=await sums(tx,{...scope,...prefix});
    let balance=ledgerScale4(account.openingBalance)+delta(carry);
    const result=rows.slice(0,100).map((row:any)=>{
      if(!row.voidedAt)balance+=(row.direction==='IN'?1n:-1n)*ledgerScale4(row.amount);
      return {...row,amount:ledgerMoney(ledgerScale4(row.amount),account.currencyCode),balance:ledgerMoney(balance,account.currencyCode)};
    });
    return {account:{...account,openingBalance:ledgerMoney(ledgerScale4(account.openingBalance),account.currencyCode)},rows:result,page,hasMore:rows.length>100,
      currentBalance:ledgerMoney(ledgerScale4(account.openingBalance)+delta(allTotals),account.currencyCode),
      totalIn:ledgerMoney(ledgerScale4(periodTotals.find((row:any)=>row.direction==='IN')?._sum.amount||'0'),account.currencyCode),
      totalOut:ledgerMoney(ledgerScale4(periodTotals.find((row:any)=>row.direction==='OUT')?._sum.amount||'0'),account.currencyCode)};
  });
}
export async function postLedgerBatch(db:any,orgId:number,actor:string,body:any){
 if(body.accountingCodeVersion!==undefined&&body.accountingCodeVersion!==1)return fail('LEDGER_INVALID_BATCH');
 if(Array.isArray(body.rows)&&body.rows.some((row:any)=>row?.entryKind!==undefined))return postLedgerSettlementBatch(db,orgId,actor,body);
 const key=clientKey(body.clientKey),rows=body.rows;
 if(!Array.isArray(rows)||!rows.length||rows.length>50||rows.some((r:any)=>!r||typeof r.accountId!=='string'||r.accountId.length>100||(r.expenseItems!==undefined&&!Array.isArray(r.expenseItems))))return fail('LEDGER_INVALID_BATCH');
 const keys=rows.map((row:any)=>clientKey(row.clientKey));
 if(new Set(keys).size!==keys.length)return fail('LEDGER_INVALID_BATCH');
 // UI-only labels never identify financial records or change retry identity.
 const canonical=rows.map((r:any)=>({...(r.counterparty===undefined?{}:{counterparty:counterpartyInput(r.counterparty)}),...(r.transferAmount===undefined?{}:{transferAmount:r.transferAmount}),...(r.transferCurrencyCode===undefined?{}:{transferCurrencyCode:r.transferCurrencyCode}),...(r.materialItemId!==undefined?{materialItemId:r.materialItemId,...(r.materialVariantId===undefined?{}:{materialVariantId:r.materialVariantId,materialVariantRevision:r.materialVariantRevision})}:{}),...ledgerTaxInput(r),accountId:r.accountId,clientKey:r.clientKey,transactionDate:r.transactionDate,direction:r.direction,amount:r.amount,purpose:r.purpose,...(r.remark===undefined?{}:{remark:ledgerRemark(r.remark)}),evidenceType:r.evidenceType||'FILE',...(r.evidenceType==='OPENING'?{openingItemId:r.openingItemId}:{}),...(r.evidenceType==='PAYROLL'?{payrollItemId:r.payrollItemId}:{}),evidenceNumber:r.evidenceNumber||'',bankFee:r.bankFee||'0',...(r.paymentScheduleId?{paymentScheduleId:r.paymentScheduleId}:{}),expenseItems:(r.expenseItems||[]).map((i:any)=>({...ledgerTaxInput(i),itemId:i.itemId,amount:i.amount})),...(r.accountingCodeId===undefined&&body.accountingCodeVersion===undefined?{}:{accountingCodeId:accountingCodeId(r.accountingCodeId,body.accountingCodeVersion===1)})}));
 const requestHash=createHash('sha256').update(JSON.stringify(canonical)).digest('hex');
 return retryEditTransaction(db,async(tx:any)=>{
  await tx.$queryRawUnsafe('SELECT id FROM "Organization" WHERE id=$1 FOR UPDATE',orgId);
  const previous=await tx.bankLedgerBatch.findUnique({where:{orgId_clientKey:{orgId,clientKey:key}}});
  if(previous){if(previous.requestHash!==requestHash||previous.createdBy!==actor)return fail('LEDGER_RETRY_CONFLICT',409);return {entryIds:previous.entryIds};}
  const entryIds:string[]=[];
  for(const [index,row] of rows.entries()){
   try{entryIds.push((await postLedgerEntryInTransaction(tx,orgId,actor,row.accountId,row)).id);}
   catch(error:any){error.message=`LEDGER_ROW:${index+1}:${error.message}`;throw error;}
  }
  await tx.bankLedgerBatch.create({data:{orgId,clientKey:key,requestHash,entryIds,createdBy:actor}});
  return {entryIds};
 },60000);
}
export async function postLedgerSettlementBatch(db:any,orgId:number,actor:string,body:any,transaction?:any,revisesEntryId?:string){
 if(body.accountingCodeVersion!==undefined&&body.accountingCodeVersion!==1)return fail('LEDGER_INVALID_BATCH');
 const key=clientKey(body.clientKey),rows=body.rows;
 if(body.documentVersion!==undefined&&body.documentVersion!==1)return fail('LEDGER_INVALID_BATCH');
 if(!Array.isArray(rows)||!rows.length||rows.length>50)return fail('LEDGER_INVALID_BATCH');
 const normalized:any[]=rows.map((r:any)=>{
  if(!r||!['BANK','FEE','WRITEOFF'].includes(r.entryKind))return fail('LEDGER_INVALID_SETTLEMENT');
  const base={...(r.feeForClientKey?{feeForClientKey:clientKey(r.feeForClientKey)}:{}),...(r.materialItemId!==undefined?{materialItemId:r.materialItemId}:{}),...(r.materialVariantId===undefined?{}:{materialVariantId:r.materialVariantId,materialVariantRevision:r.materialVariantRevision}),...ledgerTaxInput(r),clientKey:clientKey(r.clientKey),entryKind:r.entryKind,amount:r.amount,purpose:r.entryKind==='BANK'&&r.accountingCodeId&&r.evidenceType!=='ADJUSTMENT'?'':r.purpose,...(r.entryKind==='BANK'&&r.remark!==undefined?{remark:ledgerRemark(r.remark)}:{}),...(r.accountingCodeId===undefined&&body.accountingCodeVersion===undefined?{}:{accountingCodeId:accountingCodeId(r.accountingCodeId,body.accountingCodeVersion===1&&r.evidenceType!=='BANK_FEE'&&r.entryKind==='BANK')})};
  if(r.entryKind!=='BANK'){if(Object.keys(ledgerTaxInput(r)).length)return fail('LEDGER_INVALID_VAT');return {...base,parentClientKey:clientKey(r.parentClientKey)};}
  if(typeof r.accountId!=='string'||r.accountId.length>100||r.bankFee&&ledgerScale4(r.bankFee)!==0n||r.writeOffAmount&&ledgerScale4(r.writeOffAmount)!==0n)return fail('LEDGER_INVALID_SETTLEMENT');
  if(r.expenseItems!==undefined&&!Array.isArray(r.expenseItems))return fail('LEDGER_INVALID_SETTLEMENT');
  return {...base,...(r.discountAmount===undefined?{}:{discountAmount:r.discountAmount}),...(r.counterparty===undefined?{}:{counterparty:counterpartyInput(r.counterparty)}),...(r.transferAmount===undefined?{}:{transferAmount:r.transferAmount}),...(r.transferCurrencyCode===undefined?{}:{transferCurrencyCode:r.transferCurrencyCode}),accountId:r.accountId,transactionDate:r.transactionDate,direction:r.direction,evidenceType:r.evidenceType||'FILE',...(r.evidenceType==='OPENING'?{openingItemId:r.openingItemId}:{}),...(r.evidenceType==='PAYROLL'?{payrollItemId:r.payrollItemId}:{}),evidenceNumber:r.evidenceNumber||'',expenseRequestId:r.expenseRequestId,expenseVersion:r.expenseVersion,...(r.paymentScheduleId?{paymentScheduleId:r.paymentScheduleId}:{}),expenseItems:(r.expenseItems||[]).map((i:any)=>({...ledgerTaxInput(i),itemId:i.itemId,amount:i.amount}))};
 });
 if(new Set(normalized.map((r:any)=>r.clientKey)).size!==rows.length)return fail('LEDGER_INVALID_BATCH');
 const parents=normalized.filter((r:any)=>r.entryKind==='BANK');
 if(!parents.length||normalized.some((r:any)=>r.entryKind!=='BANK'&&!parents.some((p:any)=>p.clientKey===r.parentClientKey)))return fail('LEDGER_INVALID_SETTLEMENT');
 const requestHash=createHash('sha256').update(JSON.stringify({settlementVersion:1,...(body.documentVersion===1?{documentVersion:1,evidenceFiles:body.evidenceFiles}:{}),...(revisesEntryId?{revisesEntryId}:{}),rows:normalized,...(body.accountingCodeVersion===undefined?{}:{accountingCodeVersion:body.accountingCodeVersion})})).digest('hex');
 const linked=parents.filter((r:any)=>r.feeForClientKey);
 if(linked.some((fee:any)=>fee.evidenceType!=='BANK_FEE'||!parents.some((p:any)=>p.clientKey===fee.feeForClientKey&&p.evidenceType!=='BANK_FEE'&&p.evidenceType!=='ADJUSTMENT'&&p.accountId===fee.accountId&&p.transactionDate===fee.transactionDate)))return fail('LEDGER_INVALID_SETTLEMENT');
 const run=async(tx:any)=>{
  await tx.$queryRawUnsafe('SELECT id FROM "Organization" WHERE id=$1 FOR UPDATE',orgId);
  const previous=await tx.bankLedgerBatch.findUnique({where:{orgId_clientKey:{orgId,clientKey:key}}});
  if(previous){if(previous.requestHash!==requestHash||previous.createdBy!==actor)return fail('LEDGER_RETRY_CONFLICT',409);return {entryIds:previous.entryIds};}
  if(new Set(linked.map((fee:any)=>fee.feeForClientKey)).size!==linked.length)return fail('LEDGER_INVALID_SETTLEMENT');
  const old=revisesEntryId?await tx.bankLedgerEntry.findFirst({where:{id:revisesEntryId,orgId},include:{ledgerDocument:true}}):null;
  if(old?.documentId&&body.documentVersion!==1)return fail('LEDGER_INVALID_BATCH');
  const evidenceFiles=body.documentVersion===1?normalizeDocumentEvidence(body.evidenceFiles,old?.ledgerDocument?.evidenceFiles||(old?.evidenceType==='FILE'&&!old.evidenceNumber?.startsWith('IBT:')?[{path:old.evidenceNumber,reference:''}]:[])):undefined;
  await validateAttachmentEvidence(tx,orgId,evidenceFiles,'BANK_LEDGER');
  const document=evidenceFiles?await tx.bankLedgerDocument.create({data:{orgId,managementNumber:'',transactionDate:parents[0].transactionDate,remark:parents[0].remark||parents[0].purpose||'',evidenceFiles,createdBy:actor}}):null;
  const entryIds:string[]=[],posted=new Map<string,any>();
  for(const parent of [...parents.filter((r:any)=>!r.feeForClientKey),...linked]){
   const children=normalized.filter((r:any)=>r.parentClientKey===parent.clientKey);
   try{
    let account=await tx.bankLedgerAccount.findFirst({where:{id:parent.accountId,orgId}});
    if(!account&&parent.accountId.startsWith('entity:')){const master=await tx.organizationBankAccount.findFirst({where:{id:parent.accountId.slice(7),orgId,entityId:orgId},include:{currency:true}});if(master)account={currencyCode:master.currency.code};}
    if(!account)return fail('LEDGER_ACCOUNT_NOT_FOUND',404);
    let fee=0n,loss=0n;
    for(const child of children){
     if(!['INVOICE','EXPENSE'].includes(parent.evidenceType)||child.entryKind==='WRITEOFF'&&parent.evidenceType!=='INVOICE')return fail('LEDGER_INVALID_SETTLEMENT');
     child.amount=validateLedgerMoney(child.amount,account.currencyCode);
     if(child.entryKind==='FEE')child.accountingCodeId=(await bankFeeAccountingCode(tx,orgId)).id;
     if(child.entryKind==='WRITEOFF'&&!child.accountingCodeId)child.accountingCodeId=(await requireWriteOffCode(tx,orgId)).id;
     const selected=child.accountingCodeId?await ledgerAccountingCode(tx,orgId,child.accountingCodeId,'OUT'):null;
     child.purpose=text(child.purpose?.trim()||(child.entryKind==='FEE'?selected?.description:''),1000);
     if(child.entryKind==='FEE')fee+=ledgerScale4(child.amount);else loss+=ledgerScale4(child.amount);
    }
    if(/^0+(\.0+)?$/.test(String(parent.amount))&&children.some((child:any)=>child.entryKind!=='WRITEOFF'))return fail('LEDGER_INVALID_SETTLEMENT');
    const entry=await postLedgerEntryInTransaction(tx,orgId,actor,parent.accountId,parent,{fee:ledgerMoney(fee,account.currencyCode),writeOff:ledgerMoney(loss,account.currencyCode),...(document?{documentId:document.id,documentPosition:entryIds.length}:{}),revisesEntryId:parent===parents[0]?revisesEntryId:undefined});
    entryIds.push(entry.id);posted.set(parent.clientKey,entry);
    if(parent.feeForClientKey){const root=posted.get(parent.feeForClientKey);if(!root)return fail('LEDGER_INVALID_SETTLEMENT');await tx.bankLedgerFeeLink.create({data:{orgId,parentEntryId:root.id,feeEntryId:entry.id}});}
    for(const child of children)await tx.bankLedgerSettlementLine.create({data:{orgId,entryId:entry.id,clientKey:child.clientKey,kind:child.entryKind,amount:child.amount,purpose:child.purpose,...(child.accountingCodeId?{accountingCodeId:child.accountingCodeId}:{}),createdBy:actor}});
   }catch(error:any){error.message=`LEDGER_ROW:${normalized.indexOf(parent)+1}:${error.message}`;throw error;}
  }
  await tx.bankLedgerBatch.create({data:{orgId,clientKey:key,requestHash,entryIds,createdBy:actor}});
  return {entryIds};
 };
 return transaction?run(transaction):retryEditTransaction(db,run,60000);
}
export async function listLedgerActivity(db:any,orgId:number,query:any){
 const start=ledgerDate(query.start),end=ledgerDate(query.end),page=Number(query.page||0),selected=String(query.accountId||'');
 if(start>end||!Number.isSafeInteger(page)||page<0||page>100000)return fail('LEDGER_INVALID_RANGE');
 return retryEditTransaction(db,async(tx:any)=>{
  const accounts=await readLedgerAccounts(tx,orgId);
  const selectedAccount=selected?accounts.find((a:any)=>a.id===selected||(a.entityAccountId&&selected==='entity:'+a.entityAccountId)):null;
  if(selected&&!selectedAccount)return fail('LEDGER_ACCOUNT_NOT_FOUND',404);
  const selectedAccountId=selectedAccount?.id||'';
  const totals=await tx.bankLedgerEntry.groupBy({by:['accountId','direction'],where:{orgId,voidedAt:null,transactionDate:{gte:start,lte:end}},_sum:{amount:true}});
  const summary=accounts.map((account:any)=>({...account,totalIn:ledgerMoney(ledgerScale4(totals.find((r:any)=>r.accountId===account.id&&r.direction==='IN')?._sum.amount||'0'),account.currencyCode),totalOut:ledgerMoney(ledgerScale4(totals.find((r:any)=>r.accountId===account.id&&r.direction==='OUT')?._sum.amount||'0'),account.currencyCode)}));
  const search=String(query.search||'').trim();if(search.length>200)return fail('LEDGER_INVALID_RANGE');
  const matchingActors=search?await tx.employee.findMany({where:{orgId,name:{contains:search,mode:'insensitive'}},select:{email:true}}):[];
  const contains={contains:search,mode:'insensitive'};
  const searchScope=search?{OR:[{managementIdentity:{is:{managementNumber:contains}}},{ledgerDocument:{is:{managementNumber:contains}}},{counterpartyName:contains},{purpose:contains},{evidenceNumber:contains},{createdBy:contains},{createdBy:{in:matchingActors.map((row:any)=>row.email).filter(Boolean)}},{account:{OR:[{bankName:contains},{accountNumber:contains},{currencyCode:contains},{entityAccount:{displayName:contains}}]}},{accountingCode:{OR:[{code:contains},{nameKo:contains},{nameEn:contains},{nameVi:contains},{base:{OR:[{code:contains},{nameKo:contains},{nameEn:contains},{nameVi:contains}]}}]}}]}:{};
  const rows=await withWriteOffCodes(tx,orgId,await tx.bankLedgerEntry.findMany({where:{orgId,...searchScope,...(String(query.includeVoided)==='0'?{voidedAt:null}:{}),...(selectedAccountId?{accountId:selectedAccountId}:{}),transactionDate:{gte:start,lte:end}},orderBy:[{transactionDate:'desc'},{evidenceType:'desc'},{createdAt:'desc'},{id:'desc'}],skip:page*100,take:101,include:{ledgerDocument:true,managementIdentity:{select:{managementNumber:true}},bankFeeParent:true,allocations:{where:{orgId}},internalTransferMirror:{select:{id:true}},accountingCode:{select:{id:true,code:true,nameKo:true,nameEn:true,nameVi:true,base:{include:{expenseType:true}}}},settlementLines:{orderBy:{createdAt:'asc'},include:{accountingCode:{select:{id:true,code:true,nameKo:true,nameEn:true,nameVi:true,base:{include:{expenseType:true}}}}}}}}));
  const expenseIds=[...new Set<string>(rows.slice(0,100).flatMap((row:any)=>row.allocations.map((allocation:any)=>allocation.expenseItemId).filter(Boolean)))];
  const expenses=expenseIds.length?await tx.partnerTransactionCost.findMany({where:{orgId,id:{in:expenseIds}},select:{id:true,expenseRequestLine:true,description:true,transactionCode:{include:{base:{include:{expenseType:true}}}}}}):[];
  const expenseById=new Map(expenses.map((item:any)=>[item.id,item]));
  for(const row of rows)row.allocations=row.allocations.map((allocation:any)=>({...allocation,expenseItem:expenseById.get(allocation.expenseItemId)||null}));
  const pending=rows.length?await tx.changeApprovalRequest.findMany({where:{orgId,menu:'BANK_LEDGER',status:'PENDING',ledgerEntryId:{in:rows.slice(0,100).flatMap((row:any)=>[row.id,row.bankFeeParent?.parentEntryId,row.internalTransferSourceId,row.internalTransferMirror?.id].filter(Boolean))}},select:{ledgerEntryId:true}}):[];
  // Calculate each balance in ledger order, then return the page newest first.
  const references=await ledgerReferenceDetails(tx,orgId,rows.slice(0,100));
  const chronologicalRows=rows.slice(0,100).reverse();
  const balances=new Map<string,bigint>();
  const searchedBalances=new Map<string,bigint>();
  for(const row of chronologicalRows)if(search||!balances.has(row.accountId)){
   const account=accounts.find((a:any)=>a.id===row.accountId);
   if(!account)return fail('LEDGER_ACCOUNT_NOT_FOUND',404);
   const prefix={OR:[{transactionDate:{lt:row.transactionDate}},{transactionDate:row.transactionDate,evidenceType:{lt:row.evidenceType}},{transactionDate:row.transactionDate,evidenceType:row.evidenceType,createdAt:{lt:row.createdAt}},{transactionDate:row.transactionDate,evidenceType:row.evidenceType,createdAt:row.createdAt,id:{lt:row.id}}]};
   const balance=ledgerScale4(account.openingBalance)+delta(await sums(tx,{orgId,accountId:row.accountId,...prefix}));
   if(search)searchedBalances.set(row.id,balance);else balances.set(row.accountId,balance);
  }
  const result=chronologicalRows.map((row:any)=>{
   const account=accounts.find((a:any)=>a.id===row.accountId);let balance=search?searchedBalances.get(row.id)!:balances.get(row.accountId)!;
   if(!row.voidedAt)balance+=(row.direction==='IN'?1n:-1n)*ledgerScale4(row.amount);balances.set(row.accountId,balance);
   return {...row,...references.get(row.id),changePending:pending.some((request:any)=>[row.id,row.bankFeeParent?.parentEntryId,row.internalTransferSourceId,row.internalTransferMirror?.id].includes(request.ledgerEntryId)),currencyCode:account.currencyCode,accountName:account.displayName||[account.bankName,account.accountNumber].filter(Boolean).join(' / '),amount:ledgerMoney(ledgerScale4(row.amount),account.currencyCode),balance:ledgerMoney(balance,account.currencyCode)};
  });
  const currencyTotals=[...new Set<string>(summary.map((a:any)=>a.currencyCode))].map(code=>{
   const same=summary.filter((a:any)=>a.currencyCode===code),sum=(field:string)=>ledgerMoney(same.reduce((s:bigint,a:any)=>s+ledgerScale4(a[field]),0n),code);
   return {currencyCode:code,totalIn:sum('totalIn'),totalOut:sum('totalOut'),currentBalance:sum('currentBalance')};
  });
  return {accounts:summary,currencyTotals,rows:await attachLedgerCounterpartyNames(tx,orgId,await attachLedgerActorNames(tx,orgId,result.reverse())),selectedAccountId,page,hasMore:rows.length>100};
 });
}
export async function listInvoiceWriteOffs(db:any,orgId:number){
 const lines=await db.bankLedgerSettlementLine.findMany({
  where:{orgId,kind:'WRITEOFF',entry:{orgId,voidedAt:null,evidenceType:'INVOICE'}},
  select:{id:true,amount:true,purpose:true,entry:{select:{documentId:true,transactionDate:true,evidenceNumber:true,counterpartyOrg:{select:{name:true}},account:{select:{currencyCode:true}}}}},
  orderBy:[{entry:{transactionDate:'desc'}},{id:'desc'}]
 });
 const totals=new Map<string,bigint>();
 const rows=lines.map(({id,amount,purpose,entry}:any)=>{
  const currency=entry.account.currencyCode,value=ledgerScale4(amount);
  totals.set(currency,(totals.get(currency)??0n)+value);
  return {id,documentId:entry.documentId,date:entry.transactionDate,invoice:entry.evidenceNumber,party:entry.counterpartyOrg?.name,currency,amount:ledgerMoney(value,currency),reason:purpose};
 });
 return {rows,totals:Array.from(totals,([currency,value])=>({currency,amount:ledgerMoney(value,currency)}))};
}

async function expenseBalances(db:any,orgId:number,itemIds:string[],excluded:string[]=[]){
 const applied=new Map<string,bigint>();
 if(!itemIds.length)return applied;
 const expenseItemId={in:itemIds};
 const select={expenseItemId:true,amount:true};
 const [payments,openings]=await Promise.all([
  db.bankLedgerEvidenceAllocation.findMany({where:{orgId,expenseItemId,entry:{voidedAt:null,...(excluded.length?{id:{notIn:excluded}}:{})}},select}),
  db.accountingOpeningItem.findMany({where:{orgId,voidedAt:null,expenseItemId},select}),
 ]);
 for(const row of [...payments,...openings]){
  applied.set(row.expenseItemId,(applied.get(row.expenseItemId)??0n)+ledgerScale4(row.amount));
 }
 return applied;
}
export async function searchLedgerEvidence(db:any,orgId:number,query:any){
 let excluded:string[]=[];
 if(query.editingEntryId){
  const source=await db.bankLedgerEntry.findFirst({where:{id:String(query.editingEntryId),orgId,voidedAt:null},select:{id:true,documentId:true}});
  if(!source)return fail('LEDGER_ENTRY_CHANGED');
  excluded=source.documentId?(await db.bankLedgerEntry.findMany({where:{orgId,documentId:source.documentId,voidedAt:null},select:{id:true}})).map((row:any)=>row.id):[source.id];
 }
 const codes=query.currencyCode?[currency(query.currencyCode)]:['USD','VND','KRW'];
 const results=await Promise.all(codes.map(async(code)=>{
  const result=await searchLedgerEvidenceCurrency(db,orgId,{...query,currencyCode:code},excluded);
  return result.documents.map((row:any)=>({...row,currencyCode:code,selectionKey:[query.type,row.id,code].join(':'),direction:query.type==='INVOICE'?'IN':query.type==='OPENING'?(row.side==='AR'?'IN':'OUT'):'OUT'}));
 }));
 return {documents:results.flat()};
}
async function searchLedgerEvidenceCurrency(db:any,orgId:number,query:any,excluded:string[]){
 const code=currency(query.currencyCode),search=String(query.search||'').trim(),type=query.type;
 if(type==='PAYROLL')return searchPayrollEvidence(db,orgId,query,excluded);
 if(!['INVOICE','EXPENSE','OPENING'].includes(type)||search.length>200)return fail('LEDGER_INVALID_EVIDENCE');
 if(type==='OPENING'){
  const items=await db.accountingOpeningItem.findMany({where:{orgId,kind:'OPENING',voidedAt:null,currencyCode:code,...(query.direction?{side:query.direction==='IN'?'AR':'AP'}:{}),OR:[{reason:{contains:search,mode:'insensitive'}},{party:companyNameCodeSearch(orgId,search)},{employee:{OR:[{name:{contains:search,mode:'insensitive'}},{employeeNo:{contains:search,mode:'insensitive'}}]}},{accountingCode:{code:{contains:search,mode:'insensitive'}}}]},include:{party:{select:{name:true}},employee:{select:{name:true}},accountingCode:true,allocations:{where:{entry:{voidedAt:null,...(excluded.length?{id:{notIn:excluded}}:{})}}}}});
  return {documents:(await withOpeningCorrections(db,orgId,items)).map((r:any)=>({id:r.id,reference:[r.accountingCode?.code,r.reason].filter(Boolean).join(' / '),payee:r.party?.name||r.employee?.name||'',counterparty:r.partyOrgId?{kind:'PARTNER',id:r.partyOrgId,name:r.party?.name}:{kind:'EMPLOYEE',id:r.employeeId,name:r.employee?.name},accountingCodeId:r.accountingCodeId,side:r.side,amount:String(r.amount),remaining:ledgerMoney(ledgerScale4(r.amount)-openingSum(r.allocations),code)})).filter((r:any)=>ledgerScale4(r.remaining)>0n)};
 }
 if(type==='INVOICE'){
  const documents:any[]=[];
  for(let skip=0;documents.length<30;skip+=30){
  const invoices=await db.invoice.findMany({where:{sellerOrgId:orgId,status:'ISSUED',AND:[{OR:[{currencyCode:code},{currencyCode:'MIX',generalLines:{some:{currencyCode:code}}}]}],OR:[{invoiceNumber:{contains:search,mode:'insensitive'}},{snapshot:{path:['fields','number'],string_contains:search,mode:'insensitive'}},{buyer:companyNameCodeSearch(orgId,search)},{snapshot:{path:['fields','buyer','name'],string_contains:search,mode:'insensitive'}},{snapshot:{path:['fields','buyer','code'],string_contains:search,mode:'insensitive'}}]},select:{id:true,invoiceNumber:true,buyerOrgId:true,transactionCodeId:true,snapshot:true,total:true,rootInvoiceId:true,credits:{where:{voidedAt:null},select:{amount:true}},receivableAdded:true,issuedAt:true,buyer:{select:{name:true}}},orderBy:[{issuedAt:'desc'},{id:'desc'}],skip,take:30});
  if(!invoices.length)break;
  const invoiceId={in:invoices.map((row:any)=>row.id)};
  const [used,openings]=await Promise.all([
   db.bankLedgerEvidenceAllocation.findMany({where:{orgId,invoiceId,entry:{voidedAt:null,...(excluded.length?{id:{notIn:excluded}}:{})}}}),
   db.accountingOpeningItem.findMany({where:{orgId,invoiceId,voidedAt:null},select:{invoiceId:true,amount:true}}),
  ]);
  documents.push(...(await Promise.all(invoices.map(async(row:any)=>{const adjustment=openingSum(openings.filter((item:any)=>item.invoiceId===row.id));const remaining=row.snapshot?.currencyCode==='MIX'?ledgerScale4(await mixedInvoiceRemaining(db,orgId,{...row,currencyCode:'MIX'},code,excluded)):adjustment>0n?(await invoiceOpeningRemaining(db,orgId,row)).remaining+(excluded.length?(await db.bankLedgerEvidenceAllocation.findMany({where:{orgId,invoiceId:row.id,entryId:{in:excluded},entry:{voidedAt:null,account:{currencyCode:code}}}})).reduce((sum:bigint,a:any)=>sum+ledgerScale4(a.amount),0n):0n):ledgerScale4(invoiceCurrencyAmount({...row,currencyCode:code},code))-used.filter((a:any)=>a.invoiceId===row.id).reduce((sum:bigint,a:any)=>sum+ledgerScale4(a.amount),0n);return {id:row.id,accountingCodeId:row.transactionCodeId,vatRate:row.transactionCodeId?String(row.snapshot?.fields?.vatRate??'0'):null,reference:row.invoiceNumber,date:row.issuedAt,payee:row.buyer?.name||'',counterparty:{kind:'PARTNER',id:row.buyerOrgId,name:row.buyer?.name||''},amount:ledgerMoney(ledgerScale4(invoiceCurrencyAmount({...row,currencyCode:code},code)),code),remaining:ledgerMoney(String(query.writeOffOnly)==='1'?await invoiceWriteOffRemaining(db,orgId,row,code,excluded).then(ledgerScale4):remaining,code)};}))).filter((row:any)=>ledgerScale4(row.remaining)>0n));
  if(invoices.length<30)break;
  }
  return {documents:documents.slice(0,30)};
 }
 const legacy=/^EXP-(\d{1,10})$/i.exec(search);
 const documents:any[]=[];
 const formerIds=(await formerDocumentIds(db,orgId,'ExpenseRequest',search)).map(Number).filter(Number.isSafeInteger);
 for(let skip=0;documents.length<30;skip+=30){
 const requests=await db.expenseRequest.findMany({where:{orgId,deletedAt:null,items:{some:{currency:code}},...(search?{OR:[{managementNumber:{contains:search,mode:'insensitive'}},{id:{in:formerIds}},{partner:{name:{contains:search,mode:'insensitive'}}},{payeeEmployee:{name:{contains:search,mode:'insensitive'}}},...(legacy?[{id:Number(legacy[1]),managementNumber:null}]:[])]}:{})},include:{createdByEmployee:{select:{id:true,name:true,orgId:true,orgRole:true,status:true}},approvalSteps:{orderBy:{position:'asc'}},partner:{select:{name:true}},payeeEmployee:{select:{name:true}},items:{where:{currency:code},include:{transactionCode:{include:{base:{include:{expenseType:true}}}}},orderBy:{expenseRequestLine:'asc'}}},orderBy:[{requestDate:'desc'},{id:'desc'}],skip,take:30});
 const approved=(await attachExpenseApprovalStates(db,orgId,requests)).filter((row:any)=>row.approval.approved);
 const itemIds=approved.flatMap((row:any)=>row.items.map((item:any)=>item.id));
 const [applied,schedules]=await Promise.all([
  expenseBalances(db,orgId,itemIds,excluded),
  expensePaymentScheduleStatus(db,orgId,approved.map((row:any)=>row.id),excluded),
 ]);
 for(const request of approved){
  const items=(await Promise.all(request.items.map(async(item:any)=>({id:item.id,line:item.expenseRequestLine,description:item.description,materialItemId:item.materialItemId,materialItemSnapshot:item.materialItemSnapshot,subtotal:item.subtotal==null?null:String(item.subtotal),vatRate:item.vatRate==null?null:String(item.vatRate),vatAmount:item.vatAmount==null?null:String(item.vatAmount),accountingCode:item.transactionCode,amount:ledgerMoney(ledgerScale4(item.amount),code),remaining:ledgerMoney(ledgerScale4(item.amount)-(applied.get(item.id)??0n),code)})))).filter((item:any)=>ledgerScale4(item.remaining)>0n);
  const paymentSchedule=schedules.filter((row:any)=>row.requestId===request.id&&row.currency===code);
  if(items.length)documents.push({paymentSchedule,id:request.id,version:request.version,remark:request.remark,reference:request.managementNumber||legacyExpenseNumber(request.id),date:request.requestDate,payee:request.partner?.name||request.payeeEmployee?.name||'',counterparty:request.payeeEmployeeId?{kind:'EMPLOYEE',id:request.payeeEmployeeId,name:request.payeeEmployee?.name||''}:{kind:'PARTNER',id:request.partnerOrgId,name:request.partner?.name||''},items,amount:ledgerMoney(request.items.reduce((sum:bigint,item:any)=>sum+ledgerScale4(item.amount),0n),code),remaining:ledgerMoney(items.reduce((sum:bigint,item:any)=>sum+ledgerScale4(item.remaining),0n),code)});
 }
 if(requests.length<30)break;
 }
 return {documents:documents.slice(0,30)};
}
export function registerBankLedgerRoutes(app:any,db:any,gates:any){
  const access=async(req:any,res:any,feature='BANK_LEDGER')=>{
    const context=await gates.requireOrgRole(req,res,{allowedRoles:feature==='ACCOUNT_OVERVIEW'?['ADMIN','ACCOUNTANT','OPERATOR','WORKER']:['ADMIN','ACCOUNTANT']});
    if(!context)return null;
    if(feature==='ACCOUNT_OVERVIEW'&&(!['ADMIN','ACCOUNTANT','OPERATOR','WORKER'].includes(context.employee?.orgRole)||!Number.isSafeInteger(context.employee?.id))){res.status(403).json({error:'LEDGER_ACCESS_DENIED'});return null;}
    {
      const policy=(await gates.loadPolicy()).policy;
      if(!companyRoleFeatures(policy,context.organization.type,context.employee?.orgRole).includes(feature)){res.status(403).json({error:'LEDGER_ACCESS_DENIED'});return null;}
    }
    return {orgId:context.organization.id,actor:context.requesterEmail,actorId:context.employee?.id,role:context.employee?.orgRole};
  };
  app.get('/bank-ledger/counterparties',async(req:any,res:any)=>{const scope=await access(req,res);if(!scope)return;if(!scope.actorId||!await db.employee.findFirst({where:{id:scope.actorId,orgId:scope.orgId,status:'ACTIVE',orgRole:{in:['ADMIN','ACCOUNTANT']}}}))return fail('LEDGER_ACCESS_DENIED',403);res.json(await ledgerCounterpartyOptions(db,scope.orgId));});
  app.get('/bank-ledger/accounts',async(req:any,res:any)=>{const scope=await access(req,res);if(scope){const date=req.query.balanceDate===undefined?undefined:ledgerDate(req.query.balanceDate);res.json({accounts:date?await retryEditTransaction(db,tx=>readLedgerAccounts(tx,scope.orgId,date,true)):await listLedgerAccounts(db,scope.orgId)});}});
  app.get('/bank-ledger/opening',async(req:any,res:any)=>{const scope=await access(req,res);if(!scope)return;res.json(await readAccountingOpening(db,scope.orgId,scope.actorId,req.query));});
  app.get('/bank-ledger/opening/history',async(req:any,res:any)=>{const scope=await access(req,res);if(!scope)return;res.json(await readAccountingOpeningHistory(db,scope.orgId,scope.actorId,req.query));});
  app.post('/bank-ledger/opening/:id/schedule',async(req:any,res:any)=>{const scope=await access(req,res);if(!scope)return;res.json(await changeOpeningCashSchedule(db,scope.orgId,scope.actorId,req.params.id,req.body));});
  app.post('/bank-ledger/opening/:id/void',async(req:any,res:any)=>{const scope=await access(req,res);if(!scope)return;res.json(await voidAccountingOpening(db,scope.orgId,scope.actorId,req.params.id,req.body.reason));});
  app.post('/bank-ledger/balance-adjustments',async(req:any,res:any)=>{const scope=await access(req,res);if(!scope)return;if(scope.role!=='ADMIN'||!scope.actorId)return fail('LEDGER_ADJUSTMENT_ADMIN_REQUIRED',403);res.json(await reconcileLedgerBalances(db,scope,req.body));});
  app.post('/bank-ledger/changes/:entryId/acknowledge',async(req:any,res:any)=>{const scope=await access(req,res);if(scope)res.json(await acknowledgeLedgerChange(db,scope.orgId,scope.actorId,req.params.entryId));});
  app.get('/bank-ledger/changes',async(req:any,res:any)=>{const scope=await access(req,res);if(scope)res.json(await listLedgerChanges(db,scope.orgId,req.query));});
  app.get('/bank-ledger/overview',async(req:any,res:any)=>{const scope=await access(req,res,'ACCOUNT_OVERVIEW');if(scope)res.json(await loadAccountOverview(db,scope.orgId,req.query));});
  app.get('/bank-ledger/exchange-rates',async(req:any,res:any)=>{const scope=await access(req,res,'ACCOUNT_OVERVIEW');if(scope){try{res.json(await loadReferenceExchangeRates(db));}catch{res.status(503).json({error:'EXCHANGE_RATES_UNAVAILABLE'});}}});
  app.get('/bank-ledger/entries/:entryId',async(req:any,res:any)=>{const scope=await access(req,res);if(scope)res.json(await readLedgerEdit(db,scope.orgId,req.params.entryId));});
  app.put('/bank-ledger/entries/:entryId',async(req:any,res:any)=>{const scope=await access(req,res);if(scope){await requireLedgerAdjustmentAccess(db,scope,req.body,req.params.entryId);res.status(409).json({error:'CHANGE_APPROVAL_REQUIRED'});}});
  app.delete('/bank-ledger/entries/:entryId',async(req:any,res:any)=>{const scope=await access(req,res);if(scope){await requireLedgerAdjustmentAccess(db,scope,null,req.params.entryId);res.status(409).json({error:'CHANGE_APPROVAL_REQUIRED'});}});
  app.get('/bank-ledger/entries',async(req:any,res:any)=>{const scope=await access(req,res);if(scope)res.json(await listLedgerActivity(db,scope.orgId,req.query));});
  app.post('/bank-ledger/entries/batch',async(req:any,res:any)=>{const scope=await access(req,res);if(scope)res.status(409).json({error:'CHANGE_APPROVAL_REQUIRED'});});
  app.post('/bank-ledger/accounts',async(req:any,res:any)=>{const scope=await access(req,res);if(scope)res.status(410).json({error:'REGISTER_ACCOUNT_IN_BUSINESS'});});
  app.post('/bank-ledger/payroll/import',async(req:any,res:any)=>{const scope=await access(req,res);if(scope)res.json(await importLockedPayrollPayables(db,scope.orgId,scope.actorId,req.body));});
  app.get('/bank-ledger/evidence/linked',async(req:any,res:any)=>{const scope=await access(req,res);if(scope){res.setHeader('Cache-Control','no-store');res.json(await linkedLedgerEvidence(db,scope.orgId,scope.actorId,req.query));}});
  app.get('/bank-ledger/write-offs',async(req:any,res:any)=>{
    const scope=await access(req,res);
    if(scope)res.json(await listInvoiceWriteOffs(db,scope.orgId));
  });
  app.get('/bank-ledger/evidence/search',async(req:any,res:any)=>{const scope=await access(req,res);if(scope)res.json(await searchLedgerEvidence(db,scope.orgId,req.query));});
  app.get('/bank-ledger/evidence/expenses',async(req:any,res:any)=>{
    const scope=await access(req,res);if(!scope)return;
    const code=currency(req.query.currencyCode),search=String(req.query.search||'').trim();
    const legacy=/^EXP-(\d{1,10})$/i.exec(search);
    if(!search||search.length>200)return res.json({items:[]});
    const formerIds=(await formerDocumentIds(db,scope.orgId,'ExpenseRequest',search,true)).map(Number).filter(Number.isSafeInteger);
    const document=await db.expenseRequest.findFirst({where:{orgId:scope.orgId,OR:[{id:{in:formerIds}},{managementNumber:{equals:search,mode:'insensitive'}},...(legacy?[{id:Number(legacy[1]),managementNumber:null}]:[])]},select:{id:true}});
    if(!document)return res.json({items:[]});
    const requestId=document.id,state=await approvalState(db,scope.orgId,requestId);
    if(!state.approved)return fail('LEDGER_EXPENSE_NOT_APPROVED');
    const items=await db.partnerTransactionCost.findMany({where:{orgId:scope.orgId,expenseRequestId:requestId,currency:code},orderBy:{expenseRequestLine:'asc'}});
    const applied=await expenseBalances(db,scope.orgId,items.map((item:any)=>item.id));
    const result=items.map((item:any)=>({id:item.id,line:item.expenseRequestLine,description:item.description,materialItemId:item.materialItemId,materialItemSnapshot:item.materialItemSnapshot,amount:ledgerMoney(ledgerScale4(item.amount),code),remaining:ledgerMoney(ledgerScale4(item.amount)-(applied.get(item.id)??0n),code)}));
    res.json({items:result});
  });
  for(const method of ['get','post'])app[method]('/expense-requests/:requestId/approval',async(req:any,res:any)=>{
    const auth=await gates.requireOrgRole(req,res,{allowedRoles:['ADMIN','OPERATOR','ACCOUNTANT']});if(!auth)return;
    const requestId=Number(req.params.requestId),actorId=auth.employee?.id;
    if(!Number.isSafeInteger(requestId)||requestId<=0)return fail('LEDGER_INVALID_INPUT');
    if(!actorId)return fail('LEDGER_ACCESS_DENIED',403);
    res.json(method==='get'?await approvalState(db,auth.organization.id,requestId,actorId):await approveExpense(db,auth.organization.id,actorId,requestId,req.body.version,req.body.decision||'APPROVED',req.body.reason));
  });
  app.get('/expense-approval-inbox',async(req:any,res:any)=>{
    const auth=await gates.requireOrgRole(req,res,{allowedRoles:['ADMIN','OPERATOR','ACCOUNTANT']});if(!auth)return;
    const actorId=auth.employee?.id;if(!actorId)return fail('LEDGER_ACCESS_DENIED',403);
    res.json(await listExpenseApprovalInbox(db,auth.organization.id,actorId,String(req.query.view||'pending')));
  });
  app.get('/expense-approval-overview',async(req:any,res:any)=>{const auth=await gates.requireOrgRole(req,res,{allowedRoles:['ADMIN','OPERATOR','ACCOUNTANT']});if(!auth)return;const actorId=auth.employee?.id;if(!actorId)return fail('LEDGER_ACCESS_DENIED',403);res.json(await listApprovalOverview(db,auth.organization.id,actorId,req.query));});
  app.get('/bank-ledger/accounts/:accountId/entries',async(req:any,res:any)=>{const scope=await access(req,res);if(scope)res.json(await listLedgerEntries(db,scope.orgId,req.params.accountId,req.query));});
  app.post('/bank-ledger/accounts/:accountId/entries',async(req:any,res:any)=>{const scope=await access(req,res);if(scope)res.status(409).json({error:'CHANGE_APPROVAL_REQUIRED'});});
  app.post('/bank-ledger/accounts/:accountId/entries/:entryId/void',async(req:any,res:any)=>{const scope=await access(req,res);if(scope)res.status(409).json({error:'CHANGE_APPROVAL_REQUIRED'});});

}
