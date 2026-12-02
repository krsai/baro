import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {randomUUID} from 'node:crypto';
import {changeApprovalFixture,seedChangeApproval} from './helpers/change-approval-fixture.mjs';
const require=createRequire(import.meta.url);
const {listAccountingAlerts,acknowledgeAccountingAlert,accountingAlertKinds}=require('../backend/dist/services/accountingAlerts');
const {readDashboardRecipients,saveDashboardRecipients}=require('../backend/dist/services/dashboardAlertRecipients');

test('missing codes use actual active company ledger entries, independent recipients, permissions and personal acknowledgements',async()=>{
 let s;
 const f=await changeApprovalFixture({registration:true,beforeMigration:async(f,migration)=>{
  if(migration.version!=='20261105060000_ledger_registration_approvals')return;
  s=await seedChangeApproval(f.db);
  // Genuine historical rows predate registration approval and document evidence.
  for(const direction of ['IN','OUT'])await f.db.bankLedgerEntry.create({data:{orgId:s.company.id,accountId:s.account.id,clientKey:randomUUID(),transactionDate:'2026-11-18',direction,amount:'5',purpose:'Historical uncoded transaction',evidenceType:'FILE',evidenceNumber:'uncoded.pdf',counterpartyOrgId:s.vendor.id,counterpartyName:s.vendor.name,createdBy:s.people.admin.email}});
  await f.db.bankLedgerEntry.create({data:{orgId:s.company.id,accountId:s.account.id,clientKey:randomUUID(),transactionDate:'2026-11-18',direction:'OUT',amount:'3',accountingCodeId:s.code.id,purpose:'Historical coded transaction',evidenceType:'FILE',evidenceNumber:'coded.pdf',counterpartyOrgId:s.vendor.id,counterpartyName:s.vendor.name,createdBy:s.people.admin.email}});
 }});try{
  const db=f.db,org=s.company.id,admin=s.people.admin.id;
  const op=await db.employee.create({data:{orgId:org,name:'Ops',orgRole:'OPERATOR',status:'ACTIVE',gradeId:s.people.junior.gradeId}});
  const permissions={ledger:true,expense:false,invoice:false},query={kinds:'UNCODED_LEDGER'};
  let list=await listAccountingAlerts(db,org,admin,permissions,query);
  assert.equal(list.total,2);assert.ok(list.rows.every(row=>row.path.startsWith('/bank-ledger/edit/')&&row.amount==='5'&&row.currencyCode==='USD'));
  assert.deepEqual(new Set(list.rows.map(row=>row.actualDirection)),new Set(['IN','OUT']));
  assert.equal((await listAccountingAlerts(db,org,admin,{...permissions,ledger:false},query)).total,0);
  assert.equal((await listAccountingAlerts(db,s.other.id,admin,permissions,query).catch(()=>({total:0}))).total,0);
  const policy=await saveDashboardRecipients(db,org,admin,{revision:0,uncodedRoles:['OPERATOR']});
  assert.deepEqual(policy.handledRoles,['ADMIN','ACCOUNTANT']);assert.deepEqual(policy.uncodedRoles,['OPERATOR']);
  assert.equal((await listAccountingAlerts(db,org,admin,permissions,query)).total,0);
  await assert.rejects(listAccountingAlerts(db,org,op.id,permissions,query),/ACCESS_DENIED/,'recipient settings never override the administrator-only review widget');
  const final=await saveDashboardRecipients(db,org,admin,{revision:1,uncodedRoles:[]});assert.deepEqual(final.uncodedRoles,[]);
  assert.deepEqual((await readDashboardRecipients(db,org)).handledRoles,['ADMIN','ACCOUNTANT']);
  await assert.rejects(listAccountingAlerts(db,org,op.id,permissions,query),/ACCESS_DENIED/);
  assert.equal(await db.bankLedgerEntry.count({where:{orgId:org,voidedAt:null}}),3,'settings and acknowledgement never rewrite ledger data');
 }finally{await f.close();}
});
test('missing-code kind is ledger-only and uses null FK rather than code names',()=>{
 assert.deepEqual(accountingAlertKinds({sourceKind:'LEDGER',accountingCodeId:null,code:null},null),['UNCODED_LEDGER']);
 assert.deepEqual(accountingAlertKinds({sourceKind:'EXPENSE',accountingCodeId:null,code:null},null),[]);
 assert.deepEqual(accountingAlertKinds({sourceKind:'LEDGER',accountingCodeId:1,code:null},null),[]);
});

test('candidate lookup resolves actual company expense FKs and settlement codes',async()=>{
 const {accountingAlertCandidates}=require('../backend/dist/services/accountingAlerts');
 const make=(id,allocations=[],settlementLines=[])=>({id,evidenceNumber:'DOC-'+id,allocations,settlementLines,amount:'10',transactionDate:'2026-11-19',direction:'OUT',accountingCodeId:null});
 const entries=[make('coded',[{id:'alloc-a',expenseItemId:'a',amount:'4'},{id:'alloc-b',expenseItemId:'b',amount:'6'}]),make('partial',[{id:'alloc-c',expenseItemId:'a',amount:'7'},{id:'alloc-missing',expenseItemId:'missing',amount:'3'}]),make('bare'),make('settled',[],[{id:'line',kind:'FEE',amount:'1',accountingCode:{id:4,base:{cashDirection:'BOTH'}}}])];
 const db={bankLedgerEntry:{findMany:async query=>{assert.equal(query.select.evidenceNumber,true);return entries;}},partnerTransactionCost:{findMany:async query=>{
  assert.equal(query.where.orgId,7);assert.deepEqual(new Set(query.where.id.in),new Set(['a','b','missing']));
  return [{id:'a',transactionCodeId:1,transactionCode:{id:1,base:{cashDirection:'BOTH'}}},{id:'b',transactionCodeId:2,transactionCode:{id:2,base:{cashDirection:'IN'}}}];
 }},changeApprovalRequest:{findMany:async()=>[]}};
 const rows=await accountingAlertCandidates(db,7,{ledger:true});
 assert.equal(rows.find(row=>row.sourceId==='alloc-missing').amount,'3');
 assert.equal(rows.find(row=>row.sourceId==='alloc-missing').reference,'DOC-partial');
 assert.equal(rows.find(row=>row.sourceId==='bare').reference,'DOC-bare');
 assert.ok(rows.some(row=>row.sourceId==='alloc-b'&&row.kind==='DIRECTION'&&row.path==='/bank-ledger/edit/coded'));
 assert.ok(!rows.some(row=>row.sourceId==='line'));
 assert.deepEqual(new Set(rows.filter(row=>row.kind==='UNCODED_LEDGER').map(row=>row.sourceId)),new Set(['alloc-missing','bare','settled']));
});
