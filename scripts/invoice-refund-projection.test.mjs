import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const {attachInvoiceBankReceipts,invoiceFamilyBalance}=require('../backend/dist/services/invoiceSettlement');
const {outstandingReport,cashPlanRows}=require('../backend/dist/services/accountOverview');
const invoice={id:'bill',buyerOrgId:8,buyer:{name:'Buyer'},status:'ISSUED',currencyCode:'USD',receivableAdded:'100',credits:[],payments:[],invoiceNumber:'INV',snapshot:{fields:{expectedCollectionDate:'2026-12-20'}}};
const cash=(amount,direction,currencyCode='USD')=>({invoiceId:'bill',amount,entry:{direction,account:{currencyCode}}});

test('posted refunds reduce invoice family receipts, including earlier revisions and mixed currencies',async()=>{
 const original={...invoice,status:'SUPERSEDED'},current={...invoice,id:'revision',rootInvoiceId:'bill'};
 let query;
 await attachInvoiceBankReceipts({bankLedgerEvidenceAllocation:{findMany:async value=>{query=value;return [cash('100','IN'),cash('20','OUT'),cash('500','OUT','VND')];}}},7,[original,current]);
 assert.equal(query.select.entry.select.direction,true);
 const balance=invoiceFamilyBalance([original,current],'bill');
 assert.equal(balance.receivedAmount,'80.0000');assert.equal(balance.balanceAmount,'20.0000');assert.equal(balance.balanceKind,'DUE');
 const mixed={...original,status:'ISSUED',currencyCode:'MIX',snapshot:{currencyTotals:[{currencyCode:'USD',receivableAdded:'100'},{currencyCode:'VND',receivableAdded:'500'}]}};
 assert.deepEqual(invoiceFamilyBalance([mixed],'bill').currencyBalances.map(row=>[row.currencyCode,row.receivedAmount]),[['USD','80.0000'],['VND','-500.0000']]);
});

test('refunds reopen receivables and expected collection without changing saved documents',()=>{
 const before=structuredClone(invoice),allocations=[cash('100','IN'),cash('20','OUT'),cash('500','OUT','VND')];
 const report=outstandingReport([invoice],[],allocations);
 assert.equal(report.receivableRows[0].matched,'80.00');assert.equal(report.receivableRows[0].balance,'20.00');
 assert.equal(report.outstandingTotals[0].receivable,'20.00');
 assert.deepEqual(cashPlanRows([invoice],[],allocations,[],[],[]),[{direction:'IN',currencyCode:'USD',amount:'20.00',date:'2026-12-20',reference:'INV'}]);
 assert.deepEqual(invoice,before);
});

test('expected collection retains receipts and refunds linked to an earlier invoice revision',()=>{
 const original={...invoice,status:'SUPERSEDED'},current={...invoice,id:'revision',rootInvoiceId:'bill'};
 const allocations=[cash('100','IN'),cash('20','OUT'),{...cash('999','IN'),invoiceId:'unrelated'}];
 assert.deepEqual(cashPlanRows([original,current],[],allocations,[],[],[]),[{direction:'IN',currencyCode:'USD',amount:'20.00',date:'2026-12-20',reference:'INV'}]);
 assert.deepEqual(cashPlanRows([original,current],[],[cash('100','IN')],[],[],[]),[]);
});
