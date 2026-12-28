import {appLedgerRow} from './helpers/app-ledger-evidence.mjs';
import test from 'node:test';import assert from 'node:assert/strict';import {createRequire} from 'node:module';import {randomUUID} from 'node:crypto';import {readFileSync} from 'node:fs';
import {changeApprovalFixture,seedChangeApproval,seedStagedLedgerApproval} from './helpers/change-approval-fixture.mjs';
const require=createRequire(import.meta.url),{postLedgerSettlementBatch,readLedgerAccounts}=require('../backend/dist/services/bankLedger'),{readLedgerEdit,voidLedgerPairApproved,deleteLedgerEntry}=require('../backend/dist/services/bankLedgerEdit');
const {requestChangeApproval,decideChangeApproval,previewChangeApproval}=require('../backend/dist/services/changeApprovals');

test('BNFE fees retain scoped parent FKs, cash amounts, approvals, edit grouping and atomic deletion',async()=>{
 const f=await changeApprovalFixture({registration:true});try{
  const db=f.db,s=await seedStagedLedgerApproval(db),org=s.company.id;
  await db.transactionCodeBase.update({where:{id:s.code.baseId},data:{code:'BNF'}});
  const main=await appLedgerRow(db,s,{entryKind:'BANK',clientKey:randomUUID(),accountId:s.account.id,transactionDate:'2026-11-10',direction:'OUT',amount:'100',remark:'Original bank payment',accountingCodeId:s.code.id,counterparty:{kind:'PARTNER',id:s.vendor.id},expenseItems:[]});
  const fee={entryKind:'BANK',clientKey:randomUUID(),feeForClientKey:main.clientKey,accountId:s.account.id,transactionDate:main.transactionDate,direction:'OUT',amount:'2',remark:'Original bank payment',evidenceType:'BANK_FEE',evidenceNumber:'',expenseItems:[]};
  const payload={documentVersion:1,evidenceFiles:[s.ledgerEvidence],schemaVersion:2,accountingCodeVersion:1,clientKey:randomUUID(),rows:[main,fee]};
  const request=await requestChangeApproval(db,org,s.people.drafter.id,{menu:'BANK_LEDGER',operation:'CREATE',reason:'Record bank transfer',sourceKind:'batch',sourceId:payload.clientKey,clientKey:randomUUID(),selection:{step1EmployeeId:s.people.junior.id,step2EmployeeId:s.people.lead.id},payload});
  assert.equal(await db.bankLedgerEntry.count(),0);
  let approved;for(const stage of request.policy.resolvedStages)approved=await decideChangeApproval(db,org,stage.employeeId,request.id,{decision:'APPROVED'});
  const [parentId,feeId]=approved.result.entryIds;
  const savedFee=await db.bankLedgerEntry.findUnique({where:{id:feeId}});assert.equal(savedFee.accountingCodeId,s.code.id);assert.equal(String(savedFee.amount),'2');
  const link=await db.bankLedgerFeeLink.findUnique({where:{feeEntryId:feeId}});assert.equal(link.parentEntryId,parentId);assert.equal(link.orgId,org);
  const source=await readLedgerEdit(db,org,parentId),fromFee=await readLedgerEdit(db,org,feeId);assert.equal(fromFee.id,parentId);assert.equal(source.bankFees.length,1);assert.equal(source.bankFees[0].amount,'2');
  assert.equal((await readLedgerAccounts(db,org)).find(row=>row.id===s.account.id).currentBalance,'-102.00');
  const retry=await postLedgerSettlementBatch(db,org,s.people.drafter.email,payload);assert.deepEqual(retry.entryIds,approved.result.entryIds);assert.equal(await db.bankLedgerEntry.count(),2);
  await assert.rejects(db.bankLedgerFeeLink.update({where:{feeEntryId:feeId},data:{parentEntryId:feeId}}),/immutable/);
  await assert.rejects(db.bankLedgerEntry.update({where:{id:parentId},data:{voidedAt:new Date(),voidedBy:'actor',voidReason:'Unpaired deletion'}}));
  const nextMain={...main,discountAmount:'10',clientKey:randomUUID()},nextFee={...fee,clientKey:randomUUID(),amount:'3',feeForClientKey:nextMain.clientKey};
  const next={...payload,clientKey:randomUUID(),rows:[nextMain,nextFee]};
  const update=await requestChangeApproval(db,org,s.people.junior.id,{menu:'BANK_LEDGER',operation:'UPDATE',reason:'Correct recorded details',sourceKind:'ledger',sourceId:parentId,revision:source.revision,clientKey:randomUUID(),selection:{seniorEmployeeId:s.people.senior.id,leadEmployeeId:s.people.lead.id},payload:next});
  const blockedDeletion=id=>({menu:'BANK_LEDGER',operation:'DELETE',sourceKind:'ledger',sourceId:id,clientKey:randomUUID(),reason:'Must wait for pending edit',payload:{}});
  for(const id of [parentId,feeId]){
   await assert.rejects(previewChangeApproval(db,org,s.people.junior.id,blockedDeletion(id)),/CHANGE_UPDATE_PENDING/);
   await assert.rejects(requestChangeApproval(db,org,s.people.junior.id,blockedDeletion(id)),/CHANGE_UPDATE_PENDING/);
   await assert.rejects(deleteLedgerEntry(db,org,s.people.junior.email,id,'Must wait for pending edit'),/CHANGE_UPDATE_PENDING/);
  }
  assert.equal((await db.bankLedgerEntry.findUnique({where:{id:parentId}})).voidedAt,null);
  assert.equal((await db.bankLedgerEntry.findUnique({where:{id:feeId}})).voidedAt,null);
  let changed;for(const [index,stage] of update.policy.resolvedStages.entries()){
   changed=await decideChangeApproval(db,org,stage.employeeId,update.id,{decision:'APPROVED'});
   if(index<update.policy.resolvedStages.length-1)await assert.rejects(previewChangeApproval(db,org,s.people.junior.id,blockedDeletion(parentId)),/CHANGE_UPDATE_PENDING/);
  }
  assert.equal(await db.bankLedgerEntry.count({where:{voidedAt:null}}),2);assert.ok((await db.bankLedgerEntry.findUnique({where:{id:feeId}})).voidedAt);
  const discounted=await db.bankLedgerEntry.findFirst({where:{clientKey:nextMain.clientKey},include:{allocations:true}});
  assert.equal(String(discounted.amount),'90');
  assert.equal(String(discounted.discountAmount),'10');
  assert.equal(String(discounted.allocations[0].amount),'100');
  assert.equal((await readLedgerEdit(db,org,discounted.id)).amount,'100.00');
  assert.equal((await readLedgerAccounts(db,org)).find(row=>row.id===s.account.id).currentBalance,'-93.00');
  const edited=await readLedgerEdit(db,org,changed.result.entryIds[0]);assert.equal(edited.bankFees[0].amount,'3');assert.equal(edited.drafter.id,s.people.junior.id);
  const deletion=await requestChangeApproval(db,org,s.people.junior.id,{menu:'BANK_LEDGER',operation:'DELETE',sourceKind:'ledger',sourceId:edited.id,revision:edited.revision,clientKey:randomUUID(),selection:{seniorEmployeeId:s.people.senior.id,leadEmployeeId:s.people.lead.id},reason:'Delete both original and fee',payload:{}});
  for(const stage of deletion.policy.resolvedStages)await decideChangeApproval(db,org,stage.employeeId,deletion.id,{decision:'APPROVED'});
  assert.equal(await db.bankLedgerEntry.count({where:{voidedAt:null}}),0);assert.equal(await db.bankLedgerEntry.count(),4);assert.equal(await db.bankLedgerFeeLink.count(),2);
  assert.equal((await readLedgerAccounts(db,org)).find(row=>row.id===s.account.id).currentBalance,'0.00');
  const wrong={...payload,clientKey:randomUUID(),rows:[{...main,clientKey:randomUUID()},{...fee,clientKey:randomUUID()}]};
  await assert.rejects(postLedgerSettlementBatch(db,org,s.people.admin.email,wrong),/LEDGER_INVALID_SETTLEMENT/);
  await f.pg.exec(readFileSync('backend/prisma/migrations/20261113030000_bank_fee_bnf_link/migration.sql','utf8'));assert.equal(await db.bankLedgerEntry.count(),4);
  const vnd=await db.currency.upsert({where:{code:'VND'},create:{code:'VND',name:'Vietnam dong'},update:{}});
  const target=await db.organizationBankAccount.create({data:{orgId:org,entityId:org,currencyId:vnd.id,bankName:'VND bank',accountNumber:'002',accountHolder:'Company',createdByEmployeeId:s.people.admin.id,updatedByEmployeeId:s.people.admin.id}});
  const fxNames={nameKo:'Exchange',nameEn:'Exchange',nameVi:'Exchange'};
  const feeBase=await db.transactionCodeBase.findUnique({where:{id:s.code.baseId}});
  const fxBase=await db.transactionCodeBase.create({data:{code:'FXC',...fxNames,entryMode:'GENERAL',serviceTypeId:feeBase.serviceTypeId}});
  const fxVariant=await db.settingTransactionCodeDefault.create({data:{code:'FXCE',...fxNames,serviceTypeId:feeBase.serviceTypeId,baseId:fxBase.id,taxTreatmentId:s.code.taxTreatmentId}});
  const fxCode=await db.transactionCode.create({data:{code:'FXCE',...fxNames,ownerOrgId:org,serviceTypeId:s.code.serviceTypeId,baseId:fxBase.id,taxTreatmentId:s.code.taxTreatmentId,systemDefaultId:fxVariant.id}});
  const fx={...main,evidenceType:'FILE',expenseItems:[],accountingCodeId:fxCode.id,clientKey:randomUUID(),counterparty:{kind:'ACCOUNT',id:target.id},transferAmount:'2500000',transferCurrencyCode:'VND',evidenceNumber:''},fxFee={...fee,clientKey:randomUUID(),feeForClientKey:fx.clientKey};
  const fxPayload={...payload,clientKey:randomUUID(),rows:[fx,fxFee]};
  const fxRequest=await requestChangeApproval(db,org,s.people.drafter.id,{menu:'BANK_LEDGER',operation:'CREATE',reason:'Record bank transfer',sourceKind:'batch',sourceId:fxPayload.clientKey,clientKey:randomUUID(),selection:{step1EmployeeId:s.people.junior.id,step2EmployeeId:s.people.lead.id},payload:fxPayload});
  let fxResult;for(const stage of fxRequest.policy.resolvedStages)fxResult=await decideChangeApproval(db,org,stage.employeeId,fxRequest.id,{decision:'APPROVED'});
  const fxId=fxResult.result.entryIds[0],mirror=await db.bankLedgerEntry.findFirst({where:{internalTransferSourceId:fxId}}),fromMirror=await readLedgerEdit(db,org,mirror.id);assert.equal(fromMirror.id,fxId);assert.equal(fromMirror.bankFees.length,1);
  const pendingFx=await requestChangeApproval(db,org,s.people.junior.id,{menu:'BANK_LEDGER',operation:'UPDATE',sourceKind:'ledger',sourceId:fxId,revision:fromMirror.revision,clientKey:randomUUID(),reason:'Review currency transfer',selection:{seniorEmployeeId:s.people.senior.id,leadEmployeeId:s.people.lead.id},payload:{...fxPayload,clientKey:randomUUID()}});
  for(const id of [fxId,mirror.id,fxResult.result.entryIds[1]]){
   await assert.rejects(previewChangeApproval(db,org,s.people.junior.id,blockedDeletion(id)),/CHANGE_UPDATE_PENDING/);
   await assert.rejects(deleteLedgerEntry(db,org,s.people.junior.email,id,'Pending transfer edit'),/CHANGE_UPDATE_PENDING/);
  }
  await decideChangeApproval(db,org,pendingFx.policy.resolvedStages[0].employeeId,pendingFx.id,{decision:'REJECTED',reason:'Keep current transfer'});
  const fxDelete=await requestChangeApproval(db,org,s.people.junior.id,{menu:'BANK_LEDGER',operation:'DELETE',sourceKind:'ledger',sourceId:mirror.id,revision:fromMirror.revision,clientKey:randomUUID(),selection:{seniorEmployeeId:s.people.senior.id,leadEmployeeId:s.people.lead.id},reason:'Delete currency pair and bank fee',payload:{}});
  assert.equal(fxDelete.ledgerEntryId,fxId);for(const stage of fxDelete.policy.resolvedStages)await decideChangeApproval(db,org,stage.employeeId,fxDelete.id,{decision:'APPROVED'});
  assert.equal(await db.bankLedgerEntry.count({where:{voidedAt:null}}),0);assert.ok((await readLedgerAccounts(db,org)).every(row=>Number(row.currentBalance)===0));
  const receipt=await appLedgerRow(db,s,{entryKind:'BANK',accountId:s.account.id,clientKey:randomUUID(),transactionDate:main.transactionDate,direction:'IN',accountingCodeId:s.code.id,counterparty:main.counterparty,amount:'100',subtotal:'100',vatRate:'0',vatAmount:'0',discountAmount:'10',remark:'Discounted receipt'},{documentAmount:'100'});
  const incoming={...payload,clientKey:randomUUID(),rows:[receipt]};
  const submitReceipt=payload=>requestChangeApproval(db,org,s.people.drafter.id,{menu:'BANK_LEDGER',operation:'CREATE',reason:'Record bank transfer',sourceKind:'batch',sourceId:payload.clientKey,clientKey:randomUUID(),selection:{step1EmployeeId:s.people.junior.id,step2EmployeeId:s.people.lead.id},payload});
  for(const discountAmount of ['100','0','-1','10.001']){
   await assert.rejects(submitReceipt({...incoming,rows:[{...receipt,discountAmount}]}),/LEDGER_INVALID_AMOUNT/);
  }
  const charge={...fee,feeForClientKey:receipt.clientKey,clientKey:randomUUID()};
  await assert.rejects(submitReceipt({...incoming,rows:[receipt,charge,{...charge,clientKey:randomUUID()}]}),/LEDGER_INVALID_SETTLEMENT/);
  const approval=await submitReceipt(incoming);
  let result;
  for(const stage of approval.policy.resolvedStages)result=(await decideChangeApproval(db,org,stage.employeeId,approval.id,{decision:'APPROVED'})).result;
  const paid=await db.bankLedgerEntry.findUnique({where:{id:result.entryIds[0]},include:{allocations:true}});
  assert.deepEqual([paid.amount,paid.subtotal,paid.discountAmount,paid.allocations[0].amount].map(String),['90','100','10','100']);
  assert.deepEqual((await postLedgerSettlementBatch(db,org,s.people.drafter.email,incoming)).entryIds,result.entryIds);
 }finally{await f.close()}
});
