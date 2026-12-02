import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {buildCashPlan} from '../frontend/src/utils/cashPlan.mjs';
const require=createRequire(import.meta.url),{cashPlanRows}=require('../backend/dist/services/accountOverview.js');
test('partial receipts, credits, split payments and undated obligations remain exact',()=>{
 const invoices=[{id:1,status:'ISSUED',currencyCode:'VND',receivableAdded:'1000',credits:[{amount:'100'}],snapshot:{fields:{expectedCollectionDate:'2026-12-15'}}}];
 const requests=[{id:2,scheduledPaymentDate:'2026-12-20',items:[{id:'i',amount:'800',currency:'VND'}]}];
 const allocations=[{invoiceId:1,amount:'200',entry:{account:{currencyCode:'VND'}}},{expenseItemId:'i',paymentScheduleId:'s2',amount:'100'}];
 const schedules=[{id:'s1',expenseItemId:'i',amount:'300',scheduledDate:'2026-12-10',position:1},{id:'s2',expenseItemId:'i',amount:'500',scheduledDate:'2027-01-10',position:2}];
 const rows=cashPlanRows(invoices,requests,allocations,[],[],schedules);
 assert.deepEqual(rows.map(r=>[r.direction,r.amount,r.date]),[['IN','700','2026-12-15'],['OUT','300','2026-12-10'],['OUT','400','2027-01-10']]);
 const plan=buildCashPlan({asOf:'2026-12-02',currencyTotals:[{currencyCode:'VND',currentBalance:'100'}],cashPlan:rows},'VND');
 assert.equal(plan.end,'2027-01-02');assert.equal(plan.closing,'500');assert.equal(plan.minimum.balance,'-200');assert.equal(plan.funding,'200');
});
test('month end, overdue, missing dates and missing FX do not invent funds',()=>{
 const data={asOf:'2026-01-31',currencyTotals:[{currencyCode:'VND',currentBalance:'100'}],cashPlan:[{direction:'IN',amount:'999',currencyCode:'VND',date:'2026-01-01'},{direction:'OUT',amount:'60',currencyCode:'VND',date:null}]};
 const plan=buildCashPlan(data,'VND');assert.equal(plan.end,'2026-02-28');assert.equal(plan.closing,'100');assert.equal(plan.exceptions[0].incoming,'999');assert.equal(plan.exceptions[1].outgoing,'60');
 data.cashPlan.push({direction:'IN',amount:'1',currencyCode:'USD',date:'2026-02-01'});assert.equal(buildCashPlan(data,'VND').minimum,null);
});
