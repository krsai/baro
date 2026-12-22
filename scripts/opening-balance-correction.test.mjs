import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createRequire} from 'node:module';
import {changeApprovalFixture,seedChangeApproval} from './helpers/change-approval-fixture.mjs';
const require=createRequire(import.meta.url);
const {reconcileLedgerBalances}=require('../backend/dist/services/ledgerBalance');
const {correctOpeningBalance,withOpeningCorrections}=require('../backend/dist/services/openingBalanceCorrection');
const {postLedgerEntryInTransaction,searchLedgerEvidence}=require('../backend/dist/services/bankLedger');
const {readAccountingOpeningHistory}=require('../backend/dist/services/accountingOpeningHistory');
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
  const event=await correctOpeningBalance(db,org,actor,item.id,body);
  assert.equal((await correctOpeningBalance(db,org,actor,item.id,body)).id,event.id);
  await assert.rejects(correctOpeningBalance(db,org,actor,item.id,{...body,reason:'Other'}),/RETRY_CONFLICT/);
  assert.deepEqual(await read(),before);assert.deepEqual(await db.accountingOpeningItem.findUnique({where:{id:item.id}}),item);
  const sources=await db.accountingOpeningItem.findMany({where:{orgId:org},include:{allocations:true}});
  const [current]=await withOpeningCorrections(db,org,sources,'2026-12-22');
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
 }finally{await f.close();}
});
