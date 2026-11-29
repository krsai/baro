import test from 'node:test';
import assert from 'node:assert/strict';
import {ledgerFlowPreservesEvidence,selectLedgerFlowEndpoint} from '../frontend/src/utils/ledgerFlow.mjs';
import {loadSourceBindings} from './helpers/source-bindings.mjs';
const accounts=[{id:'a',entityAccountId:1,currencyCode:'USD'},{id:'b',entityAccountId:2,currencyCode:'USD'},{id:'c',entityAccountId:3,currencyCode:'VND'}];
const row={accountId:'a',direction:'OUT',evidenceType:'EXPENSE',counterparty:{kind:'PARTNER',id:10},document:{id:20},expenseItems:[{itemId:30,amount:'10'}],paymentScheduleId:'schedule'};
test('reselecting the same party or changing a same-currency account retains linked evidence',()=>{
 for(const [side,value] of [['to',{kind:'PARTNER',id:10}],['from',{kind:'ACCOUNT',id:2,currencyCode:'USD'}]]){
  const patch=selectLedgerFlowEndpoint(row,accounts,side,value);
  assert.equal(ledgerFlowPreservesEvidence(row,patch,accounts),true);
  const next={...row,...patch};assert.deepEqual(next.document,row.document);assert.deepEqual(next.expenseItems,row.expenseItems);assert.equal(next.paymentScheduleId,'schedule');
 }
});
test('actual party, currency or direction changes require evidence revalidation',()=>{
 for(const patch of [{counterparty:{kind:'PARTNER',id:11}},{counterparty:{kind:'EMPLOYEE',id:10}},{accountId:'c'},{direction:'IN'},{counterparty:null}])assert.equal(ledgerFlowPreservesEvidence(row,patch,accounts),false);
});
test('reselecting the same document version preserves payment allocations and installment',()=>{
 const updates=[];
 const {selectDocument}=loadSourceBindings('frontend/src/pages/App/BankLedgerEntry.jsx',['selectDocument'],{
  edit:(key,patch)=>updates.push({key,patch}),resetEvidence:()=>{throw Error('Unexpected evidence reset');},
 });
 const document={id:20,version:3,reference:'EXP-20'};
 selectDocument({...row,clientKey:'main',document},document);
 assert.deepEqual(updates,[{key:'main',patch:{document}}]);
});

test('document-first draft preserves source and amount when its matching account is subsequently chosen',()=>{
 const draft={...row,accountId:'',amount:'100',document:{id:20,currencyCode:'VND'}};
 const patch=selectLedgerFlowEndpoint(draft,accounts,'from',{kind:'ACCOUNT',id:3,currencyCode:'VND'});
 assert.equal(patch.accountId,'c');assert.equal('amount' in patch,false);assert.equal(ledgerFlowPreservesEvidence(draft,patch,accounts),true);
 const wrong=selectLedgerFlowEndpoint(draft,accounts,'from',{kind:'ACCOUNT',id:1,currencyCode:'USD'});
 assert.equal(wrong.amount,'');assert.equal(ledgerFlowPreservesEvidence(draft,wrong,accounts),false);
});

function documentSelection(rows,documents,{locked=false}={}){
 let state=rows,mutations=0;const selected=[];
 const {applyEvidenceDocuments}=loadSourceBindings('frontend/src/pages/App/BankLedgerEntry.jsx',['isEmptyEvidenceRow','newRow','applyEvidenceDocuments'],{rows,accounts,locked,attachmentBusy:false,activeRef:{current:true},today:()=> '2026-11-29',mutate:fn=>{mutations++;state=fn(state);},selectDocument:(row,document)=>selected.push({row,document})});
 applyEvidenceDocuments('EXPENSE',documents);return {state,selected,mutations};
}
const emptyDraft={clientKey:'blank',entryKind:'BANK',evidenceType:'FILE',accountId:'',amount:''};
const vndDocument={id:42,currencyCode:'VND',direction:'OUT',remaining:'100'};
test('header evidence selection preserves an incompatible account draft and adds source rows without overwriting it',()=>{
 const draft={...emptyDraft,accountId:'a'};const result=documentSelection([draft],[vndDocument]);
 assert.equal(result.state.length,2);assert.deepEqual(result.state[0],draft);assert.equal(result.selected[0].row.accountId,'');assert.equal(result.selected[0].row.direction,'OUT');
});
test('multiple source documents reuse the blank row once and retain distinct target rows',()=>{
 const result=documentSelection([emptyDraft],[vndDocument,{...vndDocument,id:43,currencyCode:'USD'}]);
 assert.equal(result.state.length,2);assert.equal(result.selected.length,2);assert.equal(result.selected[0].row.clientKey,'blank');assert.notEqual(result.selected[1].row.clientKey,'blank');
});
test('over-capacity selection is rejected before any draft is mutated and save locks remain effective',()=>{
 const rows=Array.from({length:49},(_,index)=>({...emptyDraft,clientKey:String(index),amount:'10'}));
 const result=documentSelection(rows,[vndDocument,{...vndDocument,id:43}]);assert.equal(result.mutations,0);assert.equal(result.selected.length,0);
 assert.equal(documentSelection([emptyDraft],[vndDocument],{locked:true}).mutations,0);
});
