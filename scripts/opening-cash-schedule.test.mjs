import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createRequire} from 'node:module';
import {changeApprovalFixture,seedChangeApproval} from './helpers/change-approval-fixture.mjs';
const require=createRequire(import.meta.url);
const {reconcileLedgerBalances}=require('../backend/dist/services/ledgerBalance');
const {changeOpeningCashSchedule}=require('../backend/dist/services/openingCashSchedule');
const {readAccountingOpeningHistory}=require('../backend/dist/services/accountingOpeningHistory');
const {cashPlanRows}=require('../backend/dist/services/accountOverview');
const {registerExpenseRequest}=require('../backend/dist/services/expenseRequest');
const {currentExpenseInput}=await import('./helpers/ready-evidence.mjs');
const migration=require('../backend/scripts/migrate-entity-profiles').migrations().find(m=>m.version==='20261202040000_opening_cash_schedule');

test('backfill, required dates, audited edits, stale requests, retries and forecast preserve original balances',async()=>{
 let seed,item,scope;
 const f=await changeApprovalFixture({beforeMigration:async(f,m)=>{
  if(m.version!==migration.version)return;
  seed=await seedChangeApproval(f.db);scope={orgId:seed.company.id,actorId:seed.people.admin.id,actor:seed.people.admin.email};
  await reconcileLedgerBalances(f.db,scope,{clientKey:randomUUID(),balanceDate:'2026-11-01',reason:'Prior AR',accounts:[],openingRows:[{kind:'OPENING',side:'AR',currencyCode:'USD',amount:'100',scheduledDate:'2026-12-01',accountingCodeId:seed.code.id,counterparty:{kind:'PARTNER',id:seed.vendor.id}}]});
  item=await f.db.accountingOpeningItem.findFirst({where:{orgId:scope.orgId}});
  await f.db.openingCashScheduleEvent.deleteMany({});
 }});
 try{
  const {db}=f,org=scope.orgId,actor=scope.actorId;
  const original=await db.accountingOpeningItem.findUnique({where:{id:item.id}});
  const old=await db.openingCashScheduleEvent.findFirst({where:{openingItemId:item.id}});
  assert.equal(old.scheduledDate,'2026-12-15');assert.equal(old.origin,'BACKFILL');assert.equal(old.actorId,null);
  const body={revision:1,scheduledDate:'2026-12-20',clientKey:randomUUID()};
  const saved=await changeOpeningCashSchedule(db,org,actor,item.id,body);
  assert.equal(saved.revision,2);assert.equal(saved.actorId,actor);
  assert.equal((await changeOpeningCashSchedule(db,org,actor,item.id,body)).id,saved.id);
  await assert.rejects(changeOpeningCashSchedule(db,org,actor,item.id,{...body,scheduledDate:'2026-12-21'}),/OPENING_SOURCE_CHANGED/);
  await assert.rejects(changeOpeningCashSchedule(db,org,actor,item.id,{...body,clientKey:randomUUID()}),/OPENING_SOURCE_CHANGED/);
  await assert.rejects(changeOpeningCashSchedule(db,org,seed.people.junior.id,item.id,{...body,revision:2,clientKey:randomUUID()}),/LEDGER_ADJUSTMENT_ADMIN_REQUIRED/);
  await assert.rejects(changeOpeningCashSchedule(db,seed.other.id,actor,item.id,body),/LEDGER_ADJUSTMENT_ADMIN_REQUIRED/);
  for(const date of ['',null,'2026-02-30'])await assert.rejects(changeOpeningCashSchedule(db,org,actor,item.id,{...body,scheduledDate:date}),/INVALID_CASH_SCHEDULE_DATE/);
  await assert.rejects(db.openingCashScheduleEvent.update({where:{id:saved.id},data:{scheduledDate:'2026-12-21'}}),/OPENING_SCHEDULE_IMMUTABLE/);
  await f.pg.exec(migration.sql);
  assert.equal(await db.openingCashScheduleEvent.count({where:{openingItemId:item.id}}),2);
  assert.deepEqual(await db.accountingOpeningItem.findUnique({where:{id:item.id}}),original);
  const history=await readAccountingOpeningHistory(db,org,actor,{});
  assert.equal(history.rows[0].scheduledDate,'2026-12-20');assert.equal(history.rows[0].scheduleRevision,2);
  const rows=cashPlanRows([],[],[],[{...original,allocations:[{amount:'25'}],cashScheduleEvents:[saved]}],[],[]);
  assert.equal(rows[0].date,'2026-12-20');assert.equal(rows[0].amount,'75.00');
  await assert.rejects(reconcileLedgerBalances(db,scope,{clientKey:randomUUID(),balanceDate:'2026-11-01',reason:'Missing date',accounts:[],openingRows:[{kind:'OPENING',side:'AP',currencyCode:'USD',amount:'100',accountingCodeId:seed.code.id,counterparty:{kind:'PARTNER',id:seed.vendor.id}}]}),/INVALID_CASH_SCHEDULE_DATE/);
  const input=currentExpenseInput(seed,{partnerOrgId:seed.vendor.id,clientKey:randomUUID(),requestDate:'2026-11-01',scheduledPaymentDate:null,items:[{transactionCodeId:seed.code.id,currency:'USD',quantity:'1',unitPrice:'100',vatRate:'0',details:{}}]});
  await assert.rejects(db.$transaction(tx=>registerExpenseRequest(tx,org,actor,input)),/INVALID_CASH_SCHEDULE_DATE/);
 }finally{await f.close();}
});
