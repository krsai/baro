import test from 'node:test';
import assert from 'node:assert/strict';
import {ledgerApprovalSource} from '../frontend/src/utils/approvalFinancialSource.mjs';
import {ledgerExpenseRows,ledgerRowNeedsReview} from '../frontend/src/utils/ledgerExpenseRows.mjs';

test('ledger registration source preserves every submitted row, child, remark, amount and company account snapshot',()=>{
 const payload={rows:[{clientKey:'bank',entryKind:'BANK',accountId:'a',transactionDate:'2026-12-07',direction:'OUT',amount:'15000000',subtotal:'15000000',vatRate:'0',vatAmount:'0',remark:'Chuyển khoản Nội Bộ',counterparty:{kind:'ACCOUNT',id:9}},{clientKey:'fee',parentClientKey:'bank',entryKind:'FEE',amount:'1000',purpose:'Bank fee'}]};
 const source={accounts:[{accountId:'a',masterId:7,name:'MB(VND)',currency:'VND'}],rows:[{...payload.rows[0],counterparty:{kind:'ACCOUNT',id:9,name:'TCB(VND)',currencyCode:'VND'}}]};
 const original=structuredClone({source,payload}),form=ledgerApprovalSource(source,payload);
 assert.equal(form.rows.length,2);assert.equal(form.rows[0].amount,'15000000');assert.equal(form.rows[0].counterparty.name,'TCB(VND)');assert.equal(form.rows[1].purpose,'Bank fee');assert.equal(form.remark,'Chuyển khoản Nội Bộ');assert.equal(form.accounts[0].displayName,'MB(VND)');assert.deepEqual({source,payload},original);
});

test('ledger review follows allocation identities through expanded and collapsed expense projections',()=>{
 const entry={id:'bank',evidenceType:'EXPENSE',expenseItems:[{allocationId:'allocation-a',itemId:'cost-a',line:1,accountingCode:{id:7,code:'SAME'}},{allocationId:'allocation-b',itemId:'cost-b',line:2,accountingCode:{id:7,code:'SAME'}}]};
 const original=structuredClone(entry),form=ledgerApprovalSource({entry}),views=ledgerExpenseRows(form.rows);
 assert.deepEqual(views.map(({row,item})=>ledgerRowNeedsReview(row,item,'allocation-b')),[false,true]);
 assert.deepEqual(views.map(({row,item})=>ledgerRowNeedsReview(row,item,'SAME')),[false,false]);
 assert.deepEqual(views.map(({row,item})=>ledgerRowNeedsReview(row,item,'missing')),[false,false]);
 const repeated=ledgerExpenseRows([{...entry,entryKind:'BANK',expenseItems:[entry.expenseItems[0],{...entry.expenseItems[1],itemId:'cost-a'}]}]);
 assert.deepEqual(repeated.map(({row,item})=>ledgerRowNeedsReview(row,item,'allocation-b')),[false,true]);
 const single=ledgerExpenseRows(ledgerApprovalSource({entry:{...entry,expenseItems:[entry.expenseItems[1]]}}).rows)[0];
 assert.equal(single.item,null);assert.equal(ledgerRowNeedsReview(single.row,single.item,'allocation-b'),true);
 assert.equal(ledgerRowNeedsReview(single.row,single.item,'allocation-a'),false);
 assert.equal(ledgerRowNeedsReview(single.row,single.item,'cost-b'),true);
 assert.equal(ledgerRowNeedsReview({id:'bank'},null,'fee',[{id:'fee'}]),true);
 assert.equal(ledgerRowNeedsReview({id:'settlement'},null,'settlement'),true);
 assert.equal(ledgerRowNeedsReview({id:'bank'},null,null),false);
 assert.deepEqual(entry,original);
});

test('editing source never substitutes proposed rows/accounts for the original ledger; linked fees are displayed once',()=>{
 const fee={id:'fee',accountId:'old',amount:'10',direction:'OUT',purpose:'Original fee'};
 const entry={id:'old-row',accountId:'old',transactionDate:'2026-10-01',amount:'100.00',direction:'OUT',counterpartyName:'Original recipient',purpose:'Original note',bankFeeLinks:[{fee}]};
 const source={entry:{...entry,documentEntries:[entry,fee,{id:'mirror',internalTransferSourceId:'old-row',amount:'100.00'}]},account:{name:'Original bank',currencyCode:'USD'},proposedRows:[{clientKey:'new',accountId:'changed',amount:'999'}],proposedAccounts:[{accountId:'changed',name:'Changed bank',currency:'KRW'}]};
 const before=structuredClone(source),form=ledgerApprovalSource(source,{rows:source.proposedRows});
 assert.deepEqual(form.rows.map(row=>row.amount),['100.00','10']);assert.equal(form.accounts[0].displayName,'Original bank');assert.equal(form.rows[0].counterparty.name,'Original recipient');assert.equal(form.remark,'Original note');assert.deepEqual(source,before);
});
