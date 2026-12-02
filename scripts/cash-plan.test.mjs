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

test('daily cash plan preserves calendar spacing, same-day flows and the earliest minimum',()=>{
 const data={asOf:'2026-12-02',currencyTotals:[{currencyCode:'USD',currentBalance:'100.00'}],cashPlan:[
  {direction:'IN',amount:'50.25',currencyCode:'USD',date:'2026-12-15',reference:'INV-1'},
  {direction:'OUT',amount:'20.10',currencyCode:'USD',date:'2026-12-15',reference:'EXP-1'},
  {direction:'OUT',amount:'30.15',currencyCode:'USD',date:'2026-12-20'},
  {direction:'IN',amount:'900',currencyCode:'USD',date:'2027-01-03'},
 ]};
 const plan=buildCashPlan(data,'USD');
 assert.equal(plan.points.length,32);
 assert.equal(plan.points[13].date,'2026-12-15');
 assert.equal(plan.points[12].balance,'100.00');
 assert.equal(plan.points[13].balance,'130.15');
 assert.equal(plan.points[13].incoming,'50.25');
 assert.equal(plan.points[13].outgoing,'20.10');
 assert.deepEqual(plan.schedule.map(row=>row.date),['2026-12-15','2026-12-20']);
 assert.deepEqual(plan.schedule[0].references,['INV-1','EXP-1']);
 assert.equal(plan.closing,'100.00');
 assert.equal(plan.minimum.date,'2026-12-02');
 data.cashPlan=[];
 const empty=buildCashPlan(data,'USD');
 assert.equal(empty.schedule.length,0);
 assert.deepEqual(empty.minimum,{date:'2026-12-02',balance:'100.00'});
});

test('funding deadline uses the first shortfall, separately from peak funding and a positive monthly closing',()=>{
 const data={asOf:'2026-12-02',currencyTotals:[{currencyCode:'USD',currentBalance:'100.00'}],cashPlan:[
  {direction:'OUT',currencyCode:'USD',amount:'130',date:'2026-12-05'},
  {direction:'OUT',currencyCode:'USD',amount:'50',date:'2026-12-10'},
  {direction:'IN',currencyCode:'USD',amount:'200',date:'2026-12-15'},
 ]};
 const plan=buildCashPlan(data,'USD');
 assert.equal(plan.firstShortfall.date,'2026-12-05');assert.equal(plan.firstShortfall.balance,'-30.00');
 assert.equal(plan.minimum.date,'2026-12-10');assert.equal(plan.funding,'80.00');assert.equal(plan.closing,'120.00');
 data.cashPlan[2].date='2026-12-03';assert.equal(buildCashPlan(data,'USD').firstShortfall,null);
 data.currencyTotals[0].currentBalance='-10.00';const negative=buildCashPlan(data,'USD');assert.equal(negative.firstShortfall.date,data.asOf);assert.equal(negative.firstShortfall.balance,'-10.00');
 data.currencyTotals[0].currencyCode='VND';assert.equal(buildCashPlan(data,'USD').firstShortfall,null);
});
