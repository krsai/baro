import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url),{searchLedgerEvidence}=require('../backend/dist/services/bankLedger.js');
test('expense candidates scan beyond pending recent requests before applying the display limit',async()=>{
 const skips=[];
 const recent=Array.from({length:30},(_,index)=>({id:100+index,version:1,approvalSteps:[{position:1,employeeId:10}],items:[]}));
 const target={id:25,version:1,managementNumber:'EXP-2026-000025',partnerOrgId:11,partner:{name:'HKD NGUYEN TRAN DAT'},approvalSteps:[{position:1,employeeId:10}],items:[{id:'electricity',expenseRequestLine:1,amount:'6775950'},{id:'water',expenseRequestLine:2,amount:'275000'}]};
 const db={expenseRequest:{findMany:async({where,skip,take,orderBy})=>{assert.equal(where.orgId,7);assert.equal(where.items.some.currency,'VND');assert.equal(take,30);assert.deepEqual(orderBy,[{requestDate:'desc'},{id:'desc'}]);skips.push(skip);return skip===0?recent:[target];},findFirst:async()=>target},expenseApprovalDecision:{findMany:async()=>[{requestId:25,version:1,position:1,employeeId:10,decision:'APPROVED'}]},bankLedgerEvidenceAllocation:{findMany:async()=>[]},accountingOpeningItem:{findMany:async()=>[]},expensePaymentSchedule:{findMany:async()=>[]}};
 const result=await searchLedgerEvidence(db,7,{type:'EXPENSE',currencyCode:'VND',search:''});
 assert.deepEqual(skips,[0,30]);assert.equal(result.documents.length,1);assert.equal(result.documents[0].remaining,'7050950');assert.equal(result.documents[0].items.length,2);
});
test('invoice search scopes issuer, currency and issued status and subtracts only active document allocations',async()=>{
 const db={accountingOpeningItem:{findMany:async()=>[]},invoice:{findMany:async({where,take})=>{assert.equal(where.sellerOrgId,7);assert.deepEqual(where.AND[0].OR,[{currencyCode:'USD'},{currencyCode:'MIX',generalLines:{some:{currencyCode:'USD'}}}]);assert.equal(where.status,'ISSUED');assert.ok(['INV',''].includes(where.OR[0].invoiceNumber.contains));assert.equal(take,30);return [{id:'one',invoiceNumber:'INV-1',total:'1000',buyer:{name:'Buyer'}},{id:'paid',invoiceNumber:'INV-2',total:'100'}];}},bankLedgerEvidenceAllocation:{findMany:async({where})=>{assert.equal(where.orgId,7);assert.equal(where.entry.voidedAt,null);return [{invoiceId:'one',amount:'990'},{invoiceId:'paid',amount:'100'}];}}};
 const result=await searchLedgerEvidence(db,7,{type:'INVOICE',currencyCode:'USD',search:' INV '});assert.equal(result.documents.length,1);assert.equal(result.documents[0].remaining,'10.00');
 assert.equal((await searchLedgerEvidence(db,7,{type:'INVOICE',currencyCode:'USD',search:''})).documents.length,1);await assert.rejects(searchLedgerEvidence(db,7,{type:'FILE',currencyCode:'USD',search:'x'}),/INVALID_EVIDENCE/);
});
test('expense search only returns the approved current version and remaining same-currency item amounts',async()=>{
 const requests=[{id:1,version:1,createdByEmployeeId:99,managementNumber:'EXP-1',requestDate:'2026-10-30',partner:{name:'Vendor'},items:[{id:'c',expenseRequestLine:1,description:'Cost',amount:'100'}],approvalSteps:[{position:1,employeeId:10}]},{id:2,version:2,createdByEmployeeId:99,approvalSteps:[{position:1,employeeId:10}],items:[]}];
 const db={accountingOpeningItem:{findMany:async()=>[]},expensePaymentSchedule:{findMany:async()=>[]},expenseRequest:{findMany:async({where,include})=>{assert.equal(where.orgId,7);assert.equal(include.items.where.currency,'USD');return requests;},findFirst:async({where})=>requests.find(r=>r.id===where.id)},expenseApprovalDecision:{findMany:async()=>[{requestId:1,version:1,position:1,employeeId:10,decision:'APPROVED'}]},bankLedgerEvidenceAllocation:{findMany:async()=>[{expenseItemId:'c',amount:'25'}]}};
 const initial=await searchLedgerEvidence(db,7,{type:'EXPENSE',currencyCode:'USD',search:''});assert.equal(initial.documents.length,1);const result=await searchLedgerEvidence(db,7,{type:'EXPENSE',currencyCode:'USD',search:'Vendor'});assert.equal(result.documents.length,1);assert.equal(result.documents[0].version,1);assert.equal(result.documents[0].remaining,'75.00');assert.equal(result.documents[0].items[0].id,'c');
});

const approvedExpense=()=>({id:42,version:1,managementNumber:'EXP-42',partnerOrgId:11,partner:{name:'Supplier'},approvalSteps:[{position:1,employeeId:10}],items:[{id:'cost',expenseRequestLine:1,amount:'100'}]});
const expenseDb=(overrides={})=>({expenseRequest:{findMany:async()=>[approvedExpense()],findFirst:async()=>approvedExpense()},expenseApprovalDecision:{findMany:async()=>[{requestId:42,version:1,position:1,employeeId:10,decision:'APPROVED'}]},bankLedgerEvidenceAllocation:{findMany:async()=>[]},accountingOpeningItem:{findMany:async()=>[]},expensePaymentSchedule:{findMany:async()=>[]},...overrides});
test('document-first search needs neither account nor currency and keeps mixed currency selections distinct',async()=>{
 const currencies=[];const db=expenseDb({expenseRequest:{findMany:async({where})=>{currencies.push(where.items.some.currency);return [approvedExpense()];},findFirst:async()=>approvedExpense()}});
 const result=await searchLedgerEvidence(db,7,{type:'EXPENSE',search:''});
 assert.deepEqual(currencies.sort(),['KRW','USD','VND']);assert.equal(result.documents.length,3);assert.equal(new Set(result.documents.map(row=>row.selectionKey)).size,3);assert.ok(result.documents.every(row=>row.direction==='OUT'));
});
test('edit search restores this document allocations but continues subtracting other payments',async()=>{
 const db=expenseDb({bankLedgerEntry:{findFirst:async({where})=>{assert.deepEqual(where,{id:'root',orgId:7,voidedAt:null});return {id:'root',documentId:'doc'};},findMany:async({where})=>{assert.deepEqual(where,{orgId:7,documentId:'doc',voidedAt:null});return [{id:'root'},{id:'second'}];}},bankLedgerEvidenceAllocation:{findMany:async({where})=>{assert.deepEqual(where.entry.id,{notIn:['root','second']});return [{expenseItemId:'cost',amount:'30'}];}}});
 const result=await searchLedgerEvidence(db,7,{type:'EXPENSE',currencyCode:'VND',editingEntryId:'root'});
 assert.equal(result.documents[0].remaining,'70');
});
test('edit search cannot restore another company document or accept caller supplied exclusions',async()=>{
 await assert.rejects(searchLedgerEvidence({bankLedgerEntry:{findFirst:async({where})=>{assert.equal(where.orgId,7);return null;}}},7,{type:'EXPENSE',editingEntryId:'foreign'}),/LEDGER_ENTRY_CHANGED/);
 const db=expenseDb({bankLedgerEvidenceAllocation:{findMany:async({where})=>{assert.equal(where.entry.id,undefined);return [{expenseItemId:'cost',amount:'100'}];}}});
 assert.deepEqual((await searchLedgerEvidence(db,7,{type:'EXPENSE',currencyCode:'VND',excluded:['foreign']})).documents,[]);
});

test('a page of expenses reads schedules once and keeps payments and opening amounts separate',async()=>{
 const ids=Array.from({length:30},(_,i)=>i+1);
 let reads=0;
 const db=expenseDb({
  expenseRequest:{findMany:async()=>ids.map(id=>({...approvedExpense(),id,items:[{id:'item'+id,amount:'100'}]}))},
  expenseApprovalDecision:{findMany:async()=>ids.map(requestId=>({requestId,version:1,position:1,employeeId:10,decision:'APPROVED'}))},
  expensePaymentSchedule:{findMany:async({where})=>{
   reads++;assert.deepEqual(where,{orgId:7,requestId:{in:ids},active:true});
   return ids.map(requestId=>({requestId,id:'s'+requestId,currency:'USD',amount:'100'}));
  }},
  accountingOpeningItem:{findMany:async()=>[{expenseItemId:'item2',amount:'17'}]},
  bankLedgerEvidenceAllocation:{findMany:async({where})=>where.paymentScheduleId
   ? [{paymentScheduleId:'s1',entry:{transactionDate:'2026-11-01'},amount:'10'}]
   : [{expenseItemId:'item1',amount:'10'}]},
 });
 const {documents}=await searchLedgerEvidence(db,7,{type:'EXPENSE',currencyCode:'USD'});
 assert.equal(reads,1);assert.equal(documents.length,30);
 for(const doc of documents){
  assert.deepEqual(doc.paymentSchedule.map(s=>s.requestId),[doc.id]);
  assert.equal(doc.paymentSchedule[0].remaining,doc.id===1?'90':'100');
  assert.equal(doc.remaining,doc.id===1?'90.00':doc.id===2?'83.00':'100.00');
 }
});
test('installment candidates restore only the edited document payments in both item and schedule balances',async()=>{
 const db=expenseDb({bankLedgerEntry:{findFirst:async()=>({id:'root',documentId:'doc'}),findMany:async()=>[{id:'root'},{id:'second'}]},expensePaymentSchedule:{findMany:async()=>[{id:'schedule',requestId:42,currency:'USD',amount:'100'}]},bankLedgerEvidenceAllocation:{findMany:async({where})=>{if(where.paymentScheduleId){assert.deepEqual(where.entryId,{notIn:['root','second']});return [{paymentScheduleId:'schedule',amount:'30',entryId:'other',entry:{transactionDate:'2026-11-01'}}];}return [{expenseItemId:'cost',amount:'30'}];}}});
 const result=await searchLedgerEvidence(db,7,{type:'EXPENSE',currencyCode:'USD',editingEntryId:'root'});
 assert.equal(result.documents[0].paymentSchedule[0].remaining,'70');assert.equal(result.documents[0].remaining,'70.00');
});
test('mixed invoice availability excludes all rows of the edited document while preserving other payments',async()=>{
 const {mixedInvoiceRemaining}=require('../backend/dist/services/invoiceCurrencies.js');
 const db={invoice:{findMany:async()=>[{id:'invoice',payments:[{amount:'10',kind:'PAYMENT'}]}]},bankLedgerEvidenceAllocation:{findMany:async({where})=>{assert.deepEqual(where.entryId,{notIn:['first','second']});assert.equal(where.orgId,7);assert.equal(where.entry.account.currencyCode,'USD');return [{amount:'20'}];}}};
 assert.equal(await mixedInvoiceRemaining(db,7,{id:'invoice',snapshot:{currencyTotals:[{currencyCode:'USD',total:'100'}]}},'USD',['first','second']),'70');
});
