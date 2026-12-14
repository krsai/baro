import test from 'node:test';
import assert from 'node:assert/strict';
import {bankAccountWarning,incompleteApprovalWarning,approvalOrderWarning,approvalAmountWarning,approvalConditionWarning,shipmentInputWarning} from '../frontend/src/utils/warningDetails.mjs';
import {explainNotice} from '../frontend/src/utils/noticeReason.mjs';

test('bank warnings identify only missing fields and distinguish cash from bank accounts',()=>{
 const labels={currency:'Currency',bank:'Bank',number:'Account number',holder:'Account holder'};
 const value={accountKind:'BANK',bankName:'Existing bank',accountNumber:'',accountHolder:'',currencyId:1};
 const before=JSON.stringify(value);
 for(const language of ['ko','en','vi']){
  const options={labels,accountName:'Cash name',language};
  const message=bankAccountWarning(value,options);
  assert.ok(message.includes(labels.number)&&message.includes(labels.holder));assert.ok(!message.includes(labels.currency));
  assert.equal(explainNotice({},message,language),message,'a specific local reason must not acquire an unknown-cause disclaimer');
  assert.equal(bankAccountWarning({...value,accountNumber:'123',accountHolder:'Holder'},options),'');
  const cash=bankAccountWarning({accountKind:'CASH',currencyId:1},options);assert.ok(cash.includes('Cash name'));assert.ok(!cash.includes(labels.number));
  assert.ok(bankAccountWarning({...value,accountNumber:'123',accountHolder:'Holder',swiftCode:'BAD'},options).includes('SWIFT'));
 }
 assert.equal(JSON.stringify(value),before);
});

test('approval warnings separate an empty candidate pool from missing selection and invalid selection',()=>{
 const stages=[{role:'ADMIN',employeeId:5,candidates:[{id:5}]},{role:'ACCOUNTANT',employeeId:null,candidates:[]}];
 const before=JSON.stringify(stages);
 for(const language of ['ko','en','vi']){
  const empty=incompleteApprovalWarning(stages,language);assert.ok(empty.includes('2'));assert.ok(!empty.includes('1:'));
  const selectable=incompleteApprovalWarning([{role:'ACCOUNTANT',employeeId:null,candidates:[{id:8}]}],language);
  const invalid=incompleteApprovalWarning([{role:'ACCOUNTANT',employeeId:9,invalid:true,candidates:[{id:8}]}],language);
  assert.notEqual(selectable,empty);assert.notEqual(selectable,invalid);assert.notEqual(invalid,empty);
 }
 assert.equal(JSON.stringify(stages),before);
 const unavailable=unavailableReason=>incompleteApprovalWarning([{role:'ACCOUNTANT',employeeId:null,candidates:[],unavailableReason}],'en');
 assert.match(unavailable('ALREADY_SELECTED'),/already assigned to earlier stages/);
 assert.match(unavailable('DRAFTER_ONLY'),/Self-approval is not allowed/);
 assert.match(unavailable('GRADE_NOT_CONFIGURED'),/grade is not configured or is inactive/);
});

test('amount and shipment warnings follow the failing condition without changing saved values',()=>{
 const rules=[{id:'a',currency:'USD',min:'0',max:'100',stages:[]},{id:'b',currency:'USD',min:'0',max:'90',stages:[]}];
 const before=JSON.stringify(rules);
 for(const language of ['ko','en','vi']){
  assert.ok(approvalOrderWarning(rules,language).includes('USD'));
  assert.ok(approvalAmountWarning('1.5','0','VND',language).includes('VND'));
  assert.notEqual(approvalAmountWarning('1.5','0','VND',language),approvalAmountWarning('1','2','VND',language));
  assert.equal(approvalAmountWarning('1.50','0','USD',language),'');
  assert.ok(approvalConditionWarning(Array.from({length:31},(_,i)=>({id:i,currency:'USD',min:'0',max:String(i+1)})),[],language).includes('30'));
  assert.notEqual(shipmentInputWarning('',[1],language),shipmentInputWarning('2026-12-14',['1.5'],language));
  assert.notEqual(shipmentInputWarning('2026-12-14',[0],language),shipmentInputWarning('2026-12-14',[-1],language));
  assert.equal(shipmentInputWarning('2026-12-14',[0,2],language),'');
 }
 assert.equal(JSON.stringify(rules),before);
 assert.match(explainNotice({status:403},'Check calculation basis','en',{requireReason:true}),/not authorized/);
 assert.match(explainNotice({name:'NotAllowedError'},'Could not copy.','en',{requireReason:true}),/browser/i);
 assert.match(explainNotice({name:'QuotaExceededError'},'Could not save.','en',{requireReason:true}),/storage has reached its quota/);
});
