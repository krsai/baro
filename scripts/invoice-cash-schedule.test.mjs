import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {randomUUID} from 'node:crypto';
import {changeApprovalFixture,seedChangeApproval} from './helpers/change-approval-fixture.mjs';
const require=createRequire(import.meta.url);
const {saveInvoiceDraft,normalizeInvoiceDraftContent}=require('../backend/dist/services/invoiceDraftStore');
const {issueInvoiceDraft}=require('../backend/dist/services/invoiceIssueStore');
const {updateIssuedInvoice,invoiceEditRevision}=require('../backend/dist/services/invoiceEdit');
const {postLedgerEntryInTransaction}=require('../backend/dist/services/bankLedger');
const {reconcileLedgerBalances}=require('../backend/dist/services/ledgerBalance');
const {requestChangeApproval}=require('../backend/dist/services/changeApprovals');
const {cashPlanRows}=require('../backend/dist/services/accountOverview');
const {invoiceCollectionDate}=require('../backend/dist/services/invoiceCashSchedule');
const migration=require('../backend/scripts/migrate-entity-profiles').migrations().find(row=>row.version==='20261202050000_invoice_cash_schedule');

test('all companies: unpaid issued invoices get December 15 without rewriting money, receipts or issued snapshots',async()=>{
 let s,org,general,draft,originals,paid,partial,settled,cancelled,sewing,mixed;
 const f=await changeApprovalFixture({beforeMigration:async(f,m)=>{
  if(m.version!==migration.version)return;
  const db=f.db;s=await seedChangeApproval(db);org=s.company.id;
  const factory=await db.organization.create({data:{name:'Sewing manufacturer',code:'SEW',country:'VN',type:'MANUFACTURER'}});
  const make=(number,patch={})=>db.invoice.create({data:{pricingBasis:'MANUFACTURING_SERVICE_PRICE',sellerOrgId:org,buyerOrgId:s.vendor.id,invoiceNumber:number,clientKey:randomUUID(),sequenceNumber:Number(number.split('-').at(-1)),currencyCode:'USD',subtotal:'100',total:'100',receivableAdded:'100',issuedBy:s.people.admin.email,issuedAt:new Date('2026-11-01T00:00:00Z'),snapshot:{fields:{date:'2026-11-01',expectedCollectionDate:'2027-01-05'}},...patch}});
  sewing=await make('ORDER-1',{sellerOrgId:factory.id,snapshot:{fields:{date:'2026-11-01'}}});
  paid=await make('ORDER-2');partial=await make('ORDER-3');settled=await make('ORDER-4');cancelled=await make('ORDER-5',{status:'CANCELLED'});
  for(const [invoice,amount] of [[paid,'100'],[partial,'40']])await db.$transaction(tx=>postLedgerEntryInTransaction(tx,org,s.people.admin.email,s.account.id,{clientKey:randomUUID(),transactionDate:'2026-11-02',direction:'IN',amount,purpose:'Actual invoice receipt',evidenceType:'INVOICE',evidenceNumber:invoice.invoiceNumber,accountingCodeId:s.code.id,counterparty:{kind:'PARTNER',id:s.vendor.id}}));
  await reconcileLedgerBalances(db,{orgId:org,actorId:s.people.admin.id,actor:s.people.admin.email},{clientKey:randomUUID(),balanceDate:'2026-11-05',reason:'Already settled',accounts:[],openingRows:[{kind:'SETTLED',side:'AR',sourceId:settled.id,expectedRemaining:'100.00'}]});
  const fields={number:'',date:'2026-11-01',expectedCollectionDate:'2027-01-01',seller:{name:s.company.name},buyer:{name:s.vendor.name},notes:''};
  draft=await saveInvoiceDraft(db,org,s.people.admin.email,{clientKey:randomUUID(),documentKind:'GENERAL',buyerOrgId:s.vendor.id,orders:[],currency:'USD',fields,lines:[{key:randomUUID(),transactionCodeId:s.code.id,description:'Service',unit:'pcs',quantity:'1',unitPrice:'100',vatRate:'0'}]});
  general=await issueInvoiceDraft(db,org,s.people.admin.email,draft.id,draft.revision);
  const mixedDraft=await saveInvoiceDraft(db,org,s.people.admin.email,{clientKey:randomUUID(),documentKind:'GENERAL',buyerOrgId:s.vendor.id,orders:[],currency:'USD',fields,lines:[{key:randomUUID(),transactionCodeId:s.code.id,description:'USD service',unit:'pcs',quantity:'1',unitPrice:'100',vatRate:'0',currencyCode:'USD'},{key:randomUUID(),transactionCodeId:s.code.id,description:'VND service',unit:'pcs',quantity:'1',unitPrice:'2000',vatRate:'0',currencyCode:'VND'}]});
  mixed=await issueInvoiceDraft(db,org,s.people.admin.email,mixedDraft.id,mixedDraft.revision);
  originals=await db.invoice.findMany({orderBy:{id:'asc'}});
 }});
 try{
  const {db}=f;
  assert.deepEqual(await db.invoice.findMany({orderBy:{id:'asc'}}),originals);
  const events=await db.invoiceCashScheduleEvent.findMany();assert.equal(events.length,4);
  for(const invoice of [sewing,partial,general,mixed])assert.equal(events.find(row=>row.invoiceId===invoice.id)?.scheduledDate,'2026-12-15');
  for(const invoice of [paid,settled,cancelled])assert.equal(events.some(row=>row.invoiceId===invoice.id),false);
  assert.ok(events.every(row=>row.origin==='BACKFILL'&&row.actorId===null));
  const current=await db.invoice.findUnique({where:{id:general.id},include:{cashScheduleEvents:{orderBy:{revision:'desc'},take:1}}});
  assert.equal(invoiceCollectionDate(current),'2026-12-15');assert.equal(current.snapshot.fields.expectedCollectionDate,'2027-01-01');
  assert.equal(cashPlanRows([{...current,credits:[]}],[],[],[],[],[])[0].date,'2026-12-15');
  const edit={...draft.content,clientKey:randomUUID(),editRevision:invoiceEditRevision(current),fields:{...current.snapshot.fields,number:current.invoiceNumber,expectedCollectionDate:'2026-12-20'}};
  await assert.rejects(updateIssuedInvoice(db,org,s.people.admin.id,s.people.admin.email,general.id,{...edit,clientKey:randomUUID(),editRevision:invoiceEditRevision(originals.find(row=>row.id===general.id))}),/STALE_EDIT/);
  const saved=await updateIssuedInvoice(db,org,s.people.admin.id,s.people.admin.email,general.id,edit);
  const refreshed=await db.invoice.findUnique({where:{id:general.id},include:{cashScheduleEvents:{orderBy:{revision:'desc'},take:1}}});assert.equal(saved.editRevision,invoiceEditRevision(refreshed));
  assert.equal((await updateIssuedInvoice(db,org,s.people.admin.id,s.people.admin.email,general.id,edit)).editRevision,saved.editRevision);
  const after=await db.invoiceCashScheduleEvent.findMany({where:{invoiceId:general.id},orderBy:{revision:'asc'}});
  assert.deepEqual(after.map(row=>row.scheduledDate),['2026-12-15','2026-12-20']);assert.equal(after[1].actorId,s.people.admin.id);
  await f.pg.exec(migration.sql);assert.equal(await db.invoiceCashScheduleEvent.count(),5);
  await assert.rejects(db.invoiceCashScheduleEvent.update({where:{id:after[1].id},data:{scheduledDate:'2026-12-25'}}),/INVOICE_SCHEDULE_IMMUTABLE/);
  await assert.rejects(db.invoiceCashScheduleEvent.delete({where:{id:after[1].id}}),/INVOICE_SCHEDULE_IMMUTABLE/);
  const deletion=await requestChangeApproval(db,org,s.people.admin.id,{menu:'INVOICE',operation:'DELETE',sourceKind:'invoice',sourceId:general.id,reason:'Unlinked invoice removal',clientKey:randomUUID()});
  assert.equal(deletion.status,'APPROVED');assert.equal(await db.invoice.findUnique({where:{id:general.id}}),null);
  assert.equal(await db.invoiceCashScheduleEvent.count({where:{sourceId:general.id,invoiceId:null}}),2);
 }finally{await f.close();}
});

test('order and general billing both require a real settlement date',()=>{
 for(const kind of ['ORDER','GENERAL'])for(const date of [undefined,null,'','2026-02-30']){
  const body={documentKind:kind,buyerOrgId:1,orders:kind==='ORDER'?[{orderId:'order',sourceUpdatedAt:'2026-11-01T00:00:00Z'}]:[],basis:'MANUFACTURING_SERVICE_PRICE',currency:'USD',fields:{seller:{},buyer:{},expectedCollectionDate:date},lines:kind==='ORDER'?[{key:randomUUID(),quantity:'1'}]:[{key:randomUUID(),transactionCodeId:1,description:'Service',quantity:'1',unitPrice:'100',vatRate:'0',unit:'pcs'}]};
  assert.throws(()=>normalizeInvoiceDraftContent(body),/INVALID_CASH_SCHEDULE_DATE/);
 }
});
