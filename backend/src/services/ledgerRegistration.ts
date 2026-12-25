import {assertLedgerExpenseAvailable} from './ledgerExpenseAvailability';
import {isInvoiceWriteOffOnly,ledgerApprovalExposure,invoiceWriteOffRemaining} from './ledgerWriteOff';
import {ledgerExpenseCodeSnapshot} from './ledgerExpenseCodeSnapshot';
import {approvalCandidateDb} from './approvalParticipation';
import {validateNoEvidenceCode} from './ledgerNoEvidence';
import {approvalRoleFilter,automaticApprovalCandidate} from './approvalDrafterScope';
import {invoiceByManagementNumber} from './documentNumber';
import {validateAttachmentEvidence} from './evidenceAttachments';
import {normalizeDocumentEvidence,storedDocumentEvidence} from './documentEvidence';
import {validEvidencePath} from '../utils/evidencePath';
import {expensePaymentComparison} from './expensePaymentComparison';
import {invoiceEvidenceAccounting} from './invoiceAccounting';
import {prepareLedgerMaterial} from './materialItems';
import {bankFeeAccountingCode,ledgerAccountingCode} from './accountingCode';
import {ledgerTaxSnapshot,ledgerTaxInput} from './ledgerVat';
import {noApprovalPolicy} from './approvalDefaults';
import {Prisma} from '@prisma/client';
import {createHash} from 'node:crypto';
import {createHttpError} from '../utils/http';
import {resolveLedgerCounterparty,entryCounterparty} from './ledgerCounterparty';
import {validateApprovalRules,resolveApprovalRules} from './approvalRules';
import {defaultApprovalSettings} from './expenseApproval';
import {canSkipApprovalStage} from './approvalStageAuthority';
import {flexibleApprovalStages,hasApprovalGradeVacancy} from './flexibleApprovalStages';
import {validateLedgerMoney,ledgerScale4,ledgerDiscount} from './bankLedger';
const subject={key:'BANK_LEDGER',menuPath:'/bank-ledger',hasAmount:true,enabled:true};
const fail=(code:string):never=>{throw createHttpError(400,code);};
export async function defaultLedgerRegistration(db:any,orgId:number){
 const expense=await db.systemSetting.findUnique({where:{key:`EXPENSE_APPROVAL_POLICY:${orgId}`}});
 const senior=await db.employeeGrade.findFirst({where:{orgId,isActive:true,set:{isActive:true},...(expense?.value?.seniorGradeId?{id:expense.value.seniorGradeId}:{code:'CL2'})},orderBy:{id:'asc'}});
 return {revision:0,drafterScope:{role:'ALL',gradeId:null},registrationStages:[{role:'ACCOUNTANT',gradeId:null,gradeMatch:'ANY'},{role:'ACCOUNTANT',gradeId:senior?.id||null,gradeMatch:'MINIMUM'}]};
}
export async function validateLedgerRegistration(db:any,orgId:number,input:any){
 const scope=input?.drafterScope||{role:'ALL',gradeId:null};
 if(!['ALL','ADMIN','ACCOUNTANT','OPERATOR'].includes(scope.role)||scope.gradeId!=null&&(!Number.isSafeInteger(scope.gradeId)||!await db.employeeGrade.findFirst({where:{id:scope.gradeId,orgId,isActive:true,set:{isActive:true}}})))fail('INVALID_APPROVAL_RULE');
 if(scope.gradeMatch!==undefined&&(!['EXACT','MINIMUM'].includes(scope.gradeMatch)||!scope.gradeId))fail('INVALID_APPROVAL_RULE');
 if(input?.rules!==undefined&&input?.kind==='BANK_LEDGER'){
  if(!Array.isArray(input.rules)||!input.rules.length)fail('INVALID_APPROVAL_RULE');
  return {...(input.stageAuthorityVersion===1?{stageAuthorityVersion:1}:{}),version:2,kind:'BANK_LEDGER',revision:input.revision,drafterScope:scope,limits:defaultApprovalSettings().limits,rules:await validateApprovalRules(db,orgId,input.rules,subject)};
 }
 if(!Array.isArray(input?.registrationStages)||input.registrationStages.length>10)fail('INVALID_APPROVAL_RULE');
 const stages=[];
 for(const stage of input.registrationStages){
  if(!['ADMIN','ACCOUNTANT','OPERATOR'].includes(stage.role)||!['ANY','EXACT','MINIMUM'].includes(stage.gradeMatch))fail('INVALID_APPROVAL_RULE');
  if(stage.gradeMatch!=='ANY'&&(!Number.isSafeInteger(stage.gradeId)||!await db.employeeGrade.findFirst({where:{id:stage.gradeId,orgId,isActive:true,set:{isActive:true}}})))fail('INVALID_APPROVAL_RULE');
  stages.push({role:stage.role,gradeId:stage.gradeMatch==='ANY'?null:stage.gradeId,gradeMatch:stage.gradeMatch});
 }
 return {revision:input.revision,registrationStages:stages,drafterScope:scope};
}
export async function ledgerRegistrationSource(db:any,orgId:number,input:any,previousEntry?:any){
 const payload=input.payload,parents=payload?.rows?.filter((r:any)=>r.entryKind==='BANK');
 if(!parents?.length||payload.rows.length>50||parents.some((r:any)=>r.transactionDate!==parents[0].transactionDate||r.evidenceType==='ADJUSTMENT'))fail('LEDGER_SINGLE_ACCOUNT_REQUIRED');
 const feeParents=parents.map((row:any)=>row.feeForClientKey).filter(Boolean);
 if(new Set(feeParents).size!==feeParents.length)fail('LEDGER_INVALID_SETTLEMENT');
 if(parents.some((fee:any)=>fee.feeForClientKey&&(fee.evidenceType!=='BANK_FEE'||!parents.some((parent:any)=>parent.clientKey===fee.feeForClientKey&&!['BANK_FEE','ADJUSTMENT'].includes(parent.evidenceType)&&parent.accountId===fee.accountId&&parent.transactionDate===fee.transactionDate))))fail('LEDGER_INVALID_SETTLEMENT');
 if(!payload.clientKey||input.sourceId!==payload.clientKey)fail('INVALID_TRANSACTION_KEY');
 if(previousEntry?.documentId&&payload.documentVersion!==1)fail('LEDGER_INVALID_BATCH');
 const priorDocument=previousEntry?.documentId?await db.bankLedgerDocument.findFirst({where:{id:previousEntry.documentId,orgId}}):null;
 const evidenceFiles=payload.documentVersion===1?normalizeDocumentEvidence(payload.evidenceFiles,storedDocumentEvidence(priorDocument,previousEntry?.evidenceType==='FILE'?[previousEntry]:[])):undefined;
  await validateAttachmentEvidence(db,orgId,evidenceFiles,'BANK_LEDGER');
 if(payload.documentVersion!==undefined&&payload.documentVersion!==1)fail('LEDGER_INVALID_BATCH');
 const rows=[],items=[],transferTargets=[],accountSources=[];
 const expenseReservations=new Map<string,bigint>();
 const excludedEntryIds=previousEntry?(previousEntry.documentEntries||[previousEntry]).map((entry:any)=>entry.id).filter(Boolean):[];
 for(const [parentIndex,suppliedRow] of parents.entries()){
 let row=suppliedRow.evidenceType==='BANK_FEE'?{...suppliedRow,accountingCodeId:(await bankFeeAccountingCode(db,orgId)).id}:suppliedRow;
 if(!input.allowIncomplete&&row.evidenceType!=='BANK_FEE'&&(typeof (row.remark??row.purpose)!=='string'||!(row.remark??row.purpose).trim()||(row.remark??row.purpose).length>1000))fail('LEDGER_REMARK_REQUIRED');
 if((row.evidenceType||'FILE')==='FILE'&&row.counterparty?.kind!=='ACCOUNT'&&evidenceFiles===undefined&&row.evidenceNumber)fail('LEGACY_EVIDENCE_READ_ONLY');
 if(!input.allowIncomplete&&(row.evidenceType||'FILE')==='FILE'&&row.counterparty?.kind!=='ACCOUNT'&&(evidenceFiles===undefined?!validEvidencePath(row.evidenceNumber):!evidenceFiles.length))fail('LEDGER_FILE_REQUIRED');
 if(row.evidenceType==='NONE')await validateNoEvidenceCode(db,orgId,row);
 if(!previousEntry&&(row.evidenceType||'FILE')==='FILE'&&row.counterparty?.kind!=='ACCOUNT')fail('LEDGER_INVALID_EVIDENCE');
 const accountId=row.accountId;
 const ledger=await db.bankLedgerAccount.findFirst({where:{id:accountId,orgId}});
 const masterId=ledger?.entityAccountId||String(accountId).replace(/^entity:/,'');
 const master=await db.organizationBankAccount.findFirst({where:{id:masterId,orgId,entityId:orgId,isActive:true},include:{currency:true}});
 if(!master)fail('LEDGER_ACCOUNT_NOT_FOUND');
 const account=ledger||{id:accountId,entityAccountId:master.id,currencyCode:master.currency.code};
 row=await invoiceEvidenceAccounting(db,orgId,row,account.currencyCode);
 accountSources.push({accountId,masterId:master.id,currency:account.currencyCode,name:master.displayName||[master.bankName,master.accountNumber].filter(Boolean).join(' / ')});
  const allocations:any[]=[];
  if(!input.allowIncomplete)await assertLedgerExpenseAvailable(db,orgId,row,account.currencyCode,expenseReservations,excludedEntryIds);
  if(!input.allowIncomplete)await expensePaymentComparison(db,orgId,row,account.currencyCode,parentIndex===0?previousEntry?.id:undefined);
  if(!input.allowIncomplete){ledgerDiscount(row,account.currencyCode);if(row.evidenceType==='EXPENSE'&&Object.keys(ledgerTaxInput(row)).length)fail('LEDGER_INVALID_VAT');await ledgerTaxSnapshot(db,orgId,row.accountingCodeId,row,account.currencyCode);for(const item of row.expenseItems||[]){if(item.subtotal!=null||item.vatRate!=null){const cost=await db.partnerTransactionCost.findFirst({where:{id:item.itemId,orgId},select:{transactionCodeId:true}});if(!cost)fail('LEDGER_INVALID_EVIDENCE');await ledgerTaxSnapshot(db,orgId,cost.transactionCodeId,item,account.currencyCode,true);}}}
  if(row.evidenceType==='INVOICE'){const invoice=await invoiceByManagementNumber(db,orgId,row.evidenceNumber,{select:{id:true}});if(!invoice)fail('LEDGER_INVOICE_NOT_FOUND');allocations.push({invoiceId:invoice.id});}
  if(row.evidenceType==='EXPENSE')for(const item of row.expenseItems||[])allocations.push({expenseItemId:item.itemId});
  const party=input.allowIncomplete&&!row.counterparty&&!allocations.length?{}:await resolveLedgerCounterparty(db,orgId,account,row,allocations);
  const noncash=isInvoiceWriteOffOnly(row,payload.rows);
  if(!/^\d{4}-\d{2}-\d{2}$/.test(row.transactionDate)||!input.allowIncomplete&&(!/^\d+(\.\d{1,4})?$/.test(row.amount)||!new Prisma.Decimal(row.amount).gt(0)&&!noncash))fail('LEDGER_INVALID_AMOUNT');
  if(noncash&&!input.allowIncomplete){
   for(const child of payload.rows.filter((child:any)=>child.parentClientKey===row.clientKey)){
    validateLedgerMoney(child.amount,account.currencyCode);
    if(child.accountingCodeId!=null)await ledgerAccountingCode(db,orgId,child.accountingCodeId,'OUT');
   }
   const invoice=await invoiceByManagementNumber(db,orgId,row.evidenceNumber,{});
   if(!invoice||invoice.status!=='ISSUED'||new Prisma.Decimal(ledgerApprovalExposure(row,payload.rows)).gt(await invoiceWriteOffRemaining(db,orgId,invoice,account.currencyCode,excludedEntryIds,true)))fail('LEDGER_EXCEEDS_DOCUMENT');
   row={...row,document:{id:invoice.id,reference:invoice.invoiceNumber,currencyCode:account.currencyCode}};
  }
  if(row.evidenceType==='PAYROLL'&&!input.allowIncomplete){
   const item=await db.payrollPayableItem.findFirst({where:{id:row.payrollItemId,orgId,voidedAt:null},include:{document:{include:{snapshot:true}}}});
   if(item&&(item.document.snapshot.payableManagementExcluded||item.document.snapshot.evidenceManagementExcluded))fail('PAYROLL_MONTH_MANAGEMENT_EXCLUDED');
   if(!item||item.currencyCode!==account.currencyCode||row.transactionDate<item.document.month+'-01'||row.accountingCodeId!==item.document.accountingCodeId||row.direction!=='OUT'||party.counterpartyEmployeeId!==item.employeeId||party.counterpartyOrgId||party.counterpartyAccountId)fail('PAYROLL_PAYABLE_SOURCE_CHANGED');
  }
  if(row.evidenceType==='OPENING'&&!input.allowIncomplete){
   const opening=await db.accountingOpeningItem.findFirst({where:{id:row.openingItemId,orgId,kind:'OPENING',voidedAt:null}});
   if(!opening||opening.currencyCode!==account.currencyCode||opening.balanceDate>row.transactionDate||opening.accountingCodeId!==row.accountingCodeId||row.direction!==(opening.side==='AR'?'IN':'OUT')||party.counterpartyOrgId!==opening.partyOrgId||party.counterpartyEmployeeId!==opening.employeeId)fail('OPENING_SOURCE_CHANGED');
  }
  let transfer:any={};
  if(party.counterpartyAccountId){
   const target=await db.organizationBankAccount.findFirst({where:{id:party.counterpartyAccountId,orgId,entityId:orgId,isActive:true},include:{currency:true}});
   const currency=target.currency.code,value=row.transferAmount??(currency===account.currencyCode?row.amount:'');
   if(row.transferCurrencyCode!==undefined&&row.transferCurrencyCode!==currency)fail('LEDGER_TRANSFER_CURRENCY_CHANGED');
   transferTargets.push({id:target.id,currency});
   if(!input.allowIncomplete){validateLedgerMoney(value,currency);if(currency===account.currencyCode&&ledgerScale4(value)!==ledgerScale4(row.amount))fail('LEDGER_TRANSFER_AMOUNT_MISMATCH');}
   transfer={transferAmount:value,transferCurrencyCode:currency};
   if(currency!==account.currencyCode)items.push({currency,unitPrice:/^\d+(\.\d{1,4})?$/.test(value)?value:'0',quantity:'1',vatRate:'0'});
  }
  items.push({currency:account.currencyCode,unitPrice:ledgerApprovalExposure(row,payload.rows),quantity:'1',vatRate:'0'});
  const material=input.allowIncomplete&&!row.materialItemId?{}:await prepareLedgerMaterial(db,orgId,row,parentIndex===0?previousEntry:undefined);
  const evidenceItems=row.evidenceType==='EXPENSE'&&row.expenseItems?.length?await db.partnerTransactionCost.findMany({where:{orgId,id:{in:row.expenseItems.map((item:any)=>item.itemId)}},select:{id:true,description:true,expenseRequestLine:true}}):[];
  rows.push({...row,...material,...transfer,counterparty:entryCounterparty(party),...(evidenceItems.length?{expenseItems:row.expenseItems.map((item:any)=>({...item,label:evidenceItems.find((cost:any)=>cost.id===item.itemId)?.description}))}:{})});
 }
 const first=accountSources[0]!,account={id:first.accountId,entityAccountId:first.masterId,currencyCode:first.currency};
 const noncashChildren=payload.rows.filter((child:any)=>child.entryKind==='WRITEOFF'&&parents.some((parent:any)=>parent.clientKey===child.parentClientKey&&isInvoiceWriteOffOnly(parent,payload.rows)));
 const capturedChildren=await Promise.all(noncashChildren.map(async(child:any)=>({...child,accountingCode:child.accountingCodeId==null?null:await db.transactionCode.findFirst({where:{id:child.accountingCodeId,ownerOrgId:orgId},include:{base:true}})})));
 const snapshot={...(evidenceFiles===undefined?{}:{documentVersion:1,evidenceFiles}),account:{name:first.name,currencyCode:first.currency},accounts:accountSources,rows:await ledgerExpenseCodeSnapshot(db,orgId,[...rows,...capturedChildren],true)};
 const revisionAccounts=new Set(accountSources.map(a=>a.accountId)).size===1?{accountId:first.accountId,masterId:first.masterId,currency:first.currency}:{accounts:accountSources.map(({accountId,masterId,currency})=>({accountId,masterId,currency}))};
 const revision=createHash('sha256').update(JSON.stringify({...revisionAccounts,...(transferTargets.length?{transferTargets}:{})})).digest('hex');
 return {menu:'BANK_LEDGER',operation:'CREATE',kind:'batch',id:input.sourceId,version:null,revision,snapshot,entry:{account,evidenceType:'FILE'},items};
}
export async function previewLedgerRegistration(db:any,orgId:number,drafter:any,source:any,config:any,selection:any={}){
 db=approvalCandidateDb(db);
 const currencyTotals=new Map<string,Prisma.Decimal>();for(const item of source.items)currencyTotals.set(item.currency||source.entry.account.currencyCode,(currencyTotals.get(item.currency||source.entry.account.currencyCode)||new Prisma.Decimal(0)).add(item.unitPrice));
 const totals=[...currencyTotals].map(([currency,amount])=>({currency,amount:amount.toString()}));
 if(config.approvalRequired===false||Array.isArray(config.registrationStages)&&config.registrationStages.length===0)return {ids:[],stages:[],complete:true,drafter,policy:{...noApprovalPolicy(config,drafter.id),totals}};
 if(config.version===2&&config.kind==='BANK_LEDGER'){
  const result=await resolveApprovalRules(db,orgId,drafter,currencyTotals,config,selection,true,subject);
  if(!result)fail('APPROVAL_RULE_NOT_FOUND');return result!;
 }
 if(await canSkipApprovalStage(db,orgId,drafter,config.registrationStages[config.registrationStages.length-1],false))return {ids:[],stages:[],complete:true,drafter,policy:{config,drafterId:drafter.id,exempt:true,exemptionReason:'FINAL_DRAFTER',finalDrafterStage:config.registrationStages[config.registrationStages.length-1],resolvedStages:[],skipped:[],totals}};
 if(await hasApprovalGradeVacancy(db,orgId,config.registrationStages)){
  const result=await flexibleApprovalStages(db,orgId,drafter,config.registrationStages,selection,true);
  return {...result,drafter,policy:{...result.policy,config,drafterId:drafter.id,totals}};
 }
 const ids:number[]=[],stages:any[]=[],resolvedStages:any[]=[],skipped:string[]=[],effectiveRegistrationStages:any[]=[];
 for(const [index,stage] of config.registrationStages.entries()){
  if(await canSkipApprovalStage(db,orgId,drafter,stage,index===config.registrationStages.length-1)){skipped.push('step'+(index+1));continue;}
  const grade=stage.gradeId?await db.employeeGrade.findFirst({where:{id:stage.gradeId,orgId,isActive:true,set:{isActive:true}}}):null;
  const pool=stage.gradeMatch!=='ANY'&&!grade?[]:await db.employee.findMany({where:{orgId,status:'ACTIVE',orgRole:approvalRoleFilter(stage.role),...(grade?{grade:stage.gradeMatch==='MINIMUM'?{orgId,setId:grade.setId,sortOrder:{gte:grade.sortOrder},isActive:true,set:{isActive:true}}:{id:grade.id,isActive:true,set:{isActive:true}}}:{})},select:{id:true,name:true,orgRole:true,gradeId:true,grade:{select:{name:true,nameKo:true,nameEn:true,nameVi:true}}},orderBy:[{name:'asc'},{id:'asc'}]});
  const candidates=pool.filter((person:any)=>person.id!==drafter.id&&!ids.includes(person.id));
  const unavailableReason=stage.gradeMatch!=='ANY'&&!grade?'GRADE_NOT_CONFIGURED':candidates.length?null:pool.some((person:any)=>person.id!==drafter.id&&ids.includes(person.id))?'ALREADY_SELECTED':pool.some((person:any)=>person.id===drafter.id)?'DRAFTER_ONLY':'NO_ELIGIBLE';
  const key='step'+(index+1),chosen=candidates.find((p:any)=>p.id===(selection[key+'EmployeeId']??(automaticApprovalCandidate(candidates,stage.role)?.id??null)));
  if(chosen){ids.push(chosen.id);resolvedStages.push({employeeId:chosen.id,role:chosen.orgRole||stage.role,gradeId:chosen.gradeId});}
  stages.push({key,role:stage.role,gradeId:stage.gradeMatch==='EXACT'?stage.gradeId:null,minimumGradeId:stage.gradeMatch==='MINIMUM'?stage.gradeId:null,requiredGrade:grade?{id:grade.id,name:grade.name,nameKo:grade.nameKo,nameEn:grade.nameEn,nameVi:grade.nameVi}:null,gradeMatch:stage.gradeMatch,unavailableReason,employeeId:chosen?.id||null,name:chosen?.name,candidates});
  effectiveRegistrationStages.push(stage);
 }
 return {ids,stages,drafter,complete:ids.length===stages.length,policy:{config,exempt:false,resolvedStages,skipped,effectiveRegistrationStages,totals}};
}
