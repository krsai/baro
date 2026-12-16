import assert from 'node:assert/strict';
import test from 'node:test';
import {ledgerInputIssue} from '../frontend/src/utils/ledgerInputIssue.mjs';
test('inline bank fee requires amount and code, without recipient or evidence; regular cash keeps its evidence checks',()=>{
 const accounts=[{id:'bank',currencyCode:'USD'}];
 const main={clientKey:'main',entryKind:'BANK',accountId:'bank',direction:'IN',amount:'16100.75',accountingCodeId:7,evidenceType:'FILE',counterparty:{kind:'PARTNER',id:11},evidenceNumber:'/receipts/receipt.pdf'};
 const fee={clientKey:'fee',entryKind:'BANK',feeForClientKey:'main',accountId:'bank',direction:'OUT',amount:'8.86',accountingCodeId:9,evidenceType:'BANK_FEE',evidenceNumber:''};
 assert.equal(ledgerInputIssue([main,fee],accounts,[]),null);
 assert.deepEqual(ledgerInputIssue([main,{...fee,amount:''}],accounts,[]),{field:'amount',index:1,rowNumber:1,fee:true});
 assert.equal(ledgerInputIssue([main,{...fee,accountingCodeId:''}],accounts,[]).field,'code');
 assert.equal(ledgerInputIssue([{...main,evidenceNumber:''},fee],accounts,[]).field,'evidence');
 assert.equal(ledgerInputIssue([{...main,evidenceNumber:'   '},fee],accounts,[]).field,'evidence');
 for(const evidenceType of ['INVOICE','EXPENSE','OPENING','PAYROLL']){
  for(const document of [null,{}, {id:''}])assert.equal(ledgerInputIssue([{...main,evidenceType,document}],accounts,[]).field,'document');
 }
 assert.equal(ledgerInputIssue([{...main,counterparty:null},fee],accounts,[]).field,'counterparty');
 assert.equal(ledgerInputIssue([main,fee,{...main,clientKey:'second',amount:''}],accounts,[]).rowNumber,2);
 assert.equal(ledgerInputIssue([main,{...fee,accountId:'foreign'}],accounts,[]).field,'account');
});

test('expense input checks use item IDs, preserve equal-price distinct items and catch repeated selections before submitting',()=>{
 const accounts=[{id:'bank',currencyCode:'VND'}];
 const doc={id:1,items:[{id:'cic',remaining:'141642'},{id:'thc',remaining:'141642'}]};
 const row={clientKey:'one',entryKind:'BANK',accountId:'bank',direction:'OUT',amount:'283284',accountingCodeId:7,evidenceType:'EXPENSE',document:doc,expenseItems:doc.items.map(item=>({itemId:item.id,amount:item.remaining}))};
 const original=structuredClone(row);assert.equal(ledgerInputIssue([row],accounts,[]),null);assert.deepEqual(row,original);
 const repeated={...row,clientKey:'two',amount:'141642',expenseItems:[{itemId:'cic',amount:'141642'}]};
 const issue=ledgerInputIssue([row,repeated],accounts,[]);assert.equal(issue.field,'allocationBalance');assert.equal(issue.index,1);
 assert.equal(ledgerInputIssue([{...row,document:{...doc,items:doc.items.map(item=>({...item,remaining:item.id==='cic'?'0':item.remaining}))}}],accounts,[]).field,'allocationBalance');
 const first={...row,expenseItems:[{itemId:'cic',amount:'70000'}]},second={...repeated,expenseItems:[{itemId:'cic',amount:'71642'}]};
 assert.equal(ledgerInputIssue([first,second],accounts,[]),null);
});
