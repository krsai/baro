import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {randomUUID} from 'node:crypto';
import {changeApprovalFixture,seedChangeApproval} from './helpers/change-approval-fixture.mjs';
const require=createRequire(import.meta.url);
const {outstandingReport}=require('../backend/dist/services/accountOverview');
const {invoiceFamilyBalance,attachInvoiceBankReceipts}=require('../backend/dist/services/invoiceSettlement');
const {registerInvoiceDraftRoutes}=require('../backend/dist/routes/invoiceDraft.routes');
const {saveInvoiceDraft}=require('../backend/dist/services/invoiceDraftStore');
const {issueInvoiceDraft}=require('../backend/dist/services/invoiceIssueStore');
const {requestChangeApproval,decideChangeApproval}=require('../backend/dist/services/changeApprovals');

test('invoice receivable and opening receivable remain visible separately while their partner total stays unchanged',()=>{
 const invoice={id:'new',buyerOrgId:3,buyer:{name:'URIDEUL'},currencyCode:'USD',status:'ISSUED',invoiceNumber:'BARO-INV-2611002',issuedAt:'2026-11-27T04:37:57Z',receivableAdded:'780',credits:[],payments:[]};
 const opening={id:'opening',kind:'OPENING',side:'AR',partyOrgId:3,party:invoice.buyer,currencyCode:'USD',amount:'10395.6',balanceDate:'2026-12-01',reason:'26AW1 opening balance',allocations:[]};
 const result=outstandingReport([invoice],[],[],[opening]);
 assert.equal(result.receivables[0].balance,'11175.60');
 assert.equal(result.outstandingTotals[0].receivable,'11175.60');
 assert.deepEqual(result.receivableRows.map(row=>[row.source,row.number,row.balance]),[['INVOICE','BARO-INV-2611002','780.00'],['OPENING',null,'10395.60']]);
 assert.equal(result.receivableRows[1].reason,opening.reason);
 assert.equal(outstandingReport([{...invoice,issuedAt:new Date('2026-11-26T18:00:00Z')}],[],[]).receivableRows[0].date,'2026-11-27');
 const revised={...invoice,id:'revision',rootInvoiceId:invoice.id,invoiceNumber:'REVISION'};
 const settled=outstandingReport([{...invoice,status:'SUPERSEDED'},revised],[],[{invoiceId:invoice.id,amount:'780'}]);
 assert.deepEqual(settled.receivableRows,[],'bank receipt on the original settles the revision family once');
});

test('linked receipts replace rather than add to legacy receipts, independently for mixed currencies',()=>{
 const invoice={id:'invoice',status:'ISSUED',currencyCode:'KRW',receivableAdded:'590000',credits:[],payments:[{kind:'RECEIPT',amount:'590000'}],bankReceipts:[{currencyCode:'KRW',amount:'150000'},{currencyCode:'KRW',amount:'440000'}]};
 assert.equal(invoiceFamilyBalance([invoice],invoice.id).receivedAmount,'590000.0000');
 assert.equal(invoiceFamilyBalance([invoice],invoice.id).balanceKind,'SETTLED');
 const mixed={...invoice,currencyCode:'MIX',snapshot:{currencyTotals:[{currencyCode:'KRW',receivableAdded:'590000'},{currencyCode:'USD',receivableAdded:'780'}]},payments:[{kind:'RECEIPT',currencyCode:'KRW',amount:'590000'}]};
 const balances=invoiceFamilyBalance([mixed],mixed.id).currencyBalances;
 assert.deepEqual(balances.map(row=>[row.currencyCode,row.receivedAmount,row.balanceKind]),[['KRW','590000.0000','SETTLED'],['USD','0.0000','DUE']]);
});

test('issued list reads actual company-scoped bank evidence including receipts before issue date and ignores voided receipts',async()=>{
 const f=await changeApprovalFixture();try{
  const db=f.db,s=await seedChangeApproval(db),orgId=s.company.id;
  const account=await db.bankLedgerAccount.create({data:{orgId,clientKey:randomUUID(),bankName:'KB',accountNumber:'KRW',accountHolder:'BARO',currencyCode:'KRW',openingDate:'0001-01-01',openingBalance:'0',createdBy:'test'}});
  const draft=await saveInvoiceDraft(db,orgId,'test',{clientKey:randomUUID(),documentKind:'GENERAL',buyerOrgId:s.vendor.id,currency:'KRW',basis:null,orders:[],fields:{expectedCollectionDate:'2026-12-15',date:'2026-11-25',seller:{name:'BARO'},buyer:{name:'THE SAN'}},lines:[150000,440000].map(amount=>({key:randomUUID(),currencyCode:'KRW',transactionCodeId:s.code.id,quantity:'1',unitPrice:String(amount),vatRate:'0',unit:'Pcs',description:'Purchased material',remark:''}))});
  const invoice=await issueInvoiceDraft(db,orgId,'test',draft.id,draft.revision);
  const receipt=async amount=>db.$transaction(async tx=>{
   const entry=await tx.bankLedgerEntry.create({data:{orgId,accountId:account.id,clientKey:randomUUID(),transactionDate:'2026-11-16',direction:'IN',amount,purpose:'Invoice receipt',evidenceType:'INVOICE',evidenceNumber:invoice.invoiceNumber,counterpartyOrgId:s.vendor.id,counterpartyName:s.vendor.name,createdBy:'test'}});
   await tx.bankLedgerEvidenceAllocation.create({data:{orgId,entryId:entry.id,invoiceId:invoice.id,amount}});
   return entry;
  });
  const duplicate=await receipt('100000');
  const deletion=await requestChangeApproval(db,orgId,s.people.junior.id,{menu:'BANK_LEDGER',operation:'DELETE',sourceKind:'ledger',sourceId:duplicate.id,payload:{},reason:'Duplicate',clientKey:randomUUID()});
  for(const stage of deletion.policy.resolvedStages)await decideChangeApproval(db,orgId,stage.employeeId,deletion.id,{decision:'APPROVED'});
  const routes=new Map(),app={get:(path,fn)=>routes.set(path,fn),post(){},put(){},delete(){}};
  registerInvoiceDraftRoutes(app,{db,requireAccess:async()=>({organization:s.company,employee:s.people.admin}),actor:()=> 'test'});
  let result;await routes.get('/invoices/issued')({query:{}},{setHeader(){},json(value){result=value;return this;}});
  assert.equal(result.rows[0].bankReconciled,false,'voided bank links do not count');
  await receipt('150000');
  await routes.get('/invoices/issued')({query:{}},{setHeader(){},json(value){result=value;return this;}});
  assert.equal(result.rows[0].bankReconciled,true,'a partial real receipt is linked');
  assert.equal(result.rows[0].receivedAmount,'150000.0000');
  await receipt('440000');
  await routes.get('/invoices/issued')({query:{}},{setHeader(){},json(value){result=value;return this;}});
  assert.equal(result.rows[0].bankReconciled,true);
  assert.equal(result.rows[0].receivedAmount,'590000.0000');
  assert.equal(result.rows[0].familyBalanceAmount,'0.0000');
  assert.equal(result.rows[0].familyBalanceKind,'SETTLED');
  const allocations=await db.bankLedgerEvidenceAllocation.findMany({where:{orgId,entry:{voidedAt:null}},include:{entry:{include:{account:true}}}});
  const outstanding=outstandingReport([{...invoice,buyer:s.vendor,credits:[],payments:[]}],[],allocations);
  assert.deepEqual(outstanding.receivableRows,[]);
  assert.deepEqual(outstanding.receivables,[]);
  assert.equal(await db.invoicePayment.count(),0,'reading never creates synthetic receipts');
  assert.equal(String((await db.invoice.findUnique({where:{id:invoice.id}})).total),'590000');
  let query;await attachInvoiceBankReceipts({bankLedgerEvidenceAllocation:{findMany:async q=>{query=q;return [];}}},s.other.id,[invoice]);
  assert.equal(query.where.orgId,s.other.id);
  assert.deepEqual(query.where.entry,{voidedAt:null});
 }finally{await f.close();}
});
