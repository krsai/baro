import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createRequire} from 'node:module';
import {changeApprovalFixture,seedChangeApproval} from './helpers/change-approval-fixture.mjs';
const require=createRequire(import.meta.url);
const {reconcileLedgerBalances}=require('../backend/dist/services/ledgerBalance');
const {correctOpeningBalance,withOpeningCorrections}=require('../backend/dist/services/openingBalanceCorrection');
const {ledgerScale4}=require('../backend/dist/services/bankLedger');
const {postLedgerEntryInTransaction,searchLedgerEvidence}=require('../backend/dist/services/bankLedger');
const {readAccountingOpeningHistory}=require('../backend/dist/services/accountingOpeningHistory');
const {readLedgerEdit}=require('../backend/dist/services/bankLedgerEdit');
const {requestChangeApproval,decideChangeApproval}=require('../backend/dist/services/changeApprovals');
const {outstandingReport,cashPlanRows}=require('../backend/dist/services/accountOverview');

test('opening correction removes only the erroneous residual while preserving cash, source and allocation history',async()=>{
 const f=await changeApprovalFixture();try{
  const db=f.db,s=await seedChangeApproval(db),org=s.company.id,actor=s.people.admin.id,scope={orgId:org,actorId:actor,actor:s.people.admin.email};
  await reconcileLedgerBalances(db,scope,{clientKey:randomUUID(),balanceDate:'2026-12-01',reason:'Opening receivable',accounts:[],openingRows:[{kind:'OPENING',side:'AR',currencyCode:'USD',amount:'10395.60',scheduledDate:'2026-12-15',accountingCodeId:s.code.id,counterparty:{kind:'PARTNER',id:s.vendor.id}}]});
  const item=await db.accountingOpeningItem.findFirst({where:{orgId:org}});
  await db.$transaction(tx=>postLedgerEntryInTransaction(tx,org,scope.actor,s.account.id,{clientKey:randomUUID(),transactionDate:'2026-12-07',direction:'IN',amount:'5167.90',purpose:'Actual receipt',evidenceType:'OPENING',openingItemId:item.id,accountingCodeId:s.code.id,counterparty:{kind:'PARTNER',id:s.vendor.id}}));
  const read=()=>db.bankLedgerEntry.findMany({where:{orgId:org},include:{openingAllocations:true,account:true}}),before=await read();
  const body={revision:0,clientKey:randomUUID(),amount:'5227.70',expectedRemaining:'5227.70',effectiveDate:'2026-12-22',reason:'Received before system management; incorrect opening residual'};
  await assert.rejects(correctOpeningBalance(db,org,s.people.junior.id,item.id,body),/ADMIN_REQUIRED/);
  await assert.rejects(correctOpeningBalance(db,s.other.id,actor,item.id,body),/ADMIN_REQUIRED/);
  await assert.rejects(correctOpeningBalance(db,org,actor,item.id,{...body,expectedRemaining:'1'}),/SOURCE_CHANGED/);
  await assert.rejects(correctOpeningBalance(db,org,actor,item.id,{...body,amount:'5227.71'}),/EXCEEDS_REMAINING/);
  for(const malformed of [null,undefined,{}, {...body,reason:7}])await assert.rejects(correctOpeningBalance(db,org,actor,item.id,malformed),/OPENING_INVALID_INPUT/);
  for(const amount of ['0','-1','1.001','NaN'])await assert.rejects(correctOpeningBalance(db,org,actor,item.id,{...body,amount}),/INVALID_AMOUNT/);
  for(const effectiveDate of ['2026-11-30','2999-12-22','2026-02-30'])await assert.rejects(correctOpeningBalance(db,org,actor,item.id,{...body,effectiveDate}),/INVALID/);
  const foreignSet=await db.employeeGradeSet.create({data:{orgId:s.other.id,code:'FOREIGN',name:'Foreign grades'}});
  const foreignGrade=await db.employeeGrade.create({data:{orgId:s.other.id,setId:foreignSet.id,code:'ADMIN',name:'Admin',nameKo:'Admin',nameEn:'Admin',nameVi:'Admin',sortOrder:0}});
  const foreign=await db.employee.create({data:{orgId:s.other.id,gradeId:foreignGrade.id,name:'Other admin',email:'other-admin@example.test',orgRole:'ADMIN',status:'ACTIVE'}});
  await assert.rejects(correctOpeningBalance(db,s.other.id,foreign.id,item.id,body),/SOURCE_CHANGED/);
  assert.equal((await withOpeningCorrections(db,s.other.id,[item]))[0].correctionAmount,undefined);
  const event=await correctOpeningBalance(db,org,actor,item.id,body);
  assert.equal((await correctOpeningBalance(db,org,actor,item.id,body)).id,event.id);
  await assert.rejects(correctOpeningBalance(db,org,actor,item.id,{...body,reason:'Other'}),/RETRY_CONFLICT/);
  assert.deepEqual(await read(),before);assert.deepEqual(await db.accountingOpeningItem.findUnique({where:{id:item.id}}),item);
  const sources=await db.accountingOpeningItem.findMany({where:{orgId:org},include:{allocations:true}});
  const [current]=await withOpeningCorrections(db,org,sources,'2026-12-22');
  assert.deepEqual(await withOpeningCorrections(db,org,[current],'2026-12-22'),[current]);
  const reopenedHistorical=(await withOpeningCorrections(db,org,[current],'2026-12-21'))[0];assert.equal(reopenedHistorical.amount,'10395.6');
  const edit=await readLedgerEdit(db,org,before[0].id);assert.equal(edit.document.amount,'5167.90');assert.equal(edit.document.remaining,'5167.90');assert.equal(edit.document.sourceAmount,'10395.6');
  assert.equal(current.amount,'5167.90');assert.equal(current.sourceAmount,'10395.6');assert.equal(current.correctionAmount,'5227.70');
  assert.equal(outstandingReport([],[],[],[current]).receivableRows.length,0);assert.deepEqual(cashPlanRows([],[],[],[current],[],[]),[]);
  assert.equal((await withOpeningCorrections(db,org,sources,'2026-12-21'))[0].amount.toString(),'10395.6');
  const history=await readAccountingOpeningHistory(db,org,actor,{});assert.equal(history.rows[0].amount,'10395.6');assert.equal(history.rows[0].remaining,'0.00');assert.match(history.rows[0].reason,/incorrect opening residual/);
  const candidates=await searchLedgerEvidence(db,org,{type:'OPENING',currencyCode:'USD',direction:'IN',search:''});assert.equal(candidates.documents.length,0);
  await assert.rejects(db.$transaction(tx=>postLedgerEntryInTransaction(tx,org,scope.actor,s.account.id,{clientKey:randomUUID(),transactionDate:'2026-12-22',direction:'IN',amount:'0.01',purpose:'Over-allocation',evidenceType:'OPENING',openingItemId:item.id,accountingCodeId:s.code.id,counterparty:{kind:'PARTNER',id:s.vendor.id}})),/EXCEEDS_DOCUMENT/);
  await assert.rejects(db.$executeRawUnsafe('UPDATE "AccountingOpeningCorrection" SET reason=$1 WHERE id=$2','Forged',event.id),/IMMUTABLE/);
  await assert.rejects(db.$executeRawUnsafe('DELETE FROM "AccountingOpeningCorrection" WHERE id=$1',event.id),/IMMUTABLE/);
  await assert.rejects(correctOpeningBalance(db,org,actor,item.id,{...body,revision:1,clientKey:randomUUID(),amount:'0.01',expectedRemaining:'0'}),/EXCEEDS_REMAINING/);
  assert.deepEqual(await read(),before);
  const countBefore=await db.$queryRawUnsafe('SELECT count(*)::integer AS count FROM "AccountingOpeningCorrection"');
  const deletion=await requestChangeApproval(db,org,s.people.junior.id,{menu:'BANK_LEDGER',operation:'DELETE',sourceKind:'ledger',sourceId:before[0].id,payload:{},reason:'Reverse real receipt for regression',clientKey:randomUUID()});
  let decision=await decideChangeApproval(db,org,s.people.senior.id,deletion.id,{decision:'APPROVED'});
  for(const next of [s.people.lead,s.people.admin])if(decision.status==='PENDING')decision=await decideChangeApproval(db,org,next.id,deletion.id,{decision:'APPROVED'});
  assert.equal(decision.status,'APPROVED');assert.ok((await db.bankLedgerEntry.findUnique({where:{id:before[0].id}})).voidedAt);
  const afterVoid=await db.accountingOpeningItem.findMany({where:{id:item.id,orgId:org},include:{allocations:{where:{entry:{voidedAt:null}}}}});
  const [afterCorrection]=await withOpeningCorrections(db,org,afterVoid,'2026-12-22');
  assert.equal(outstandingReport([],[],[],[afterCorrection]).outstandingTotals[0].receivable,'5167.90');
  assert.deepEqual(await db.$queryRawUnsafe('SELECT count(*)::integer AS count FROM "AccountingOpeningCorrection"'),countBefore);
  assert.deepEqual(await db.accountingOpeningItem.findUnique({where:{id:item.id}}),item);
 }finally{await f.close();}
});

test('payables, unpaid balances, local currency precision and large USD amounts remain exact across multiple corrections',async()=>{
 const f=await changeApprovalFixture();try{
  const db=f.db,s=await seedChangeApproval(db),org=s.company.id,actor=s.people.admin.id,scope={orgId:org,actorId:actor,actor:s.people.admin.email};
  const cases=[{side:'AP',currencyCode:'USD',amount:'100.00',first:'30.00',last:'50.00',paid:'20.00'},{side:'AR',currencyCode:'VND',amount:'1000001',first:'1000000',last:'1',paid:'0'},{side:'AP',currencyCode:'KRW',amount:'10001',first:'10000',last:'1',paid:'0'},{side:'AR',currencyCode:'USD',amount:'9007199254740993.99',first:'9007199254740993.98',last:'0.01',paid:'0'}];
  for(const row of cases){
   const key=randomUUID();
   await reconcileLedgerBalances(db,scope,{clientKey:key,balanceDate:'2026-12-01',reason:'Precision fixture',accounts:[],openingRows:[{kind:'OPENING',side:row.side,currencyCode:row.currencyCode,amount:row.amount,scheduledDate:'2026-12-15',accountingCodeId:s.code.id,counterparty:{kind:'PARTNER',id:s.vendor.id}}]});
   const item=await db.accountingOpeningItem.findFirst({where:{orgId:org,batchKey:key}});
   if(row.paid!=='0')await db.$transaction(tx=>postLedgerEntryInTransaction(tx,org,scope.actor,s.account.id,{clientKey:randomUUID(),transactionDate:'2026-12-07',direction:'OUT',amount:row.paid,purpose:'Payment',evidenceType:'OPENING',openingItemId:item.id,accountingCodeId:s.code.id,counterparty:{kind:'PARTNER',id:s.vendor.id}}));
   const expectedRemaining=row.paid!=='0'?'80.00':row.amount;
   const base={revision:0,clientKey:randomUUID(),amount:row.first,expectedRemaining,effectiveDate:'2026-12-21',reason:'First correction'};
   await correctOpeningBalance(db,org,actor,item.id,base);
   await correctOpeningBalance(db,org,actor,item.id,{...base,revision:1,clientKey:randomUUID(),amount:row.last,expectedRemaining:row.last,effectiveDate:'2026-12-22',reason:'Final correction'});
   const raw=await db.accountingOpeningItem.findFirst({where:{id:item.id},include:{allocations:{where:{entry:{voidedAt:null}}}}});
   const [effective]=await withOpeningCorrections(db,org,[raw],'2026-12-22');
   assert.equal(ledgerScale4(effective.amount),ledgerScale4(row.paid));assert.deepEqual(cashPlanRows([],[],[],[effective],[],[]),[]);
   assert.deepEqual(outstandingReport([],[],[],[effective]).outstandingTotals,[]);
   assert.deepEqual(await db.accountingOpeningItem.findUnique({where:{id:item.id}}),item);
   if(row.currencyCode!=='USD')await assert.rejects(correctOpeningBalance(db,org,actor,item.id,{...base,revision:2,clientKey:randomUUID(),amount:'0.01',expectedRemaining:'0'}),/INVALID_AMOUNT/);
  }
 }finally{await f.close();}
});
