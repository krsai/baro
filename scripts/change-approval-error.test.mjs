import test from 'node:test';
import assert from 'node:assert/strict';
import {changeApprovalText,changeApprovalError} from '../frontend/src/constants/changeApprovals.js';
import {bankLedgerMessages} from '../frontend/src/constants/bankLedgerMessages.js';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);

test('approval failures preserve the failed ledger row and localized validation reason',()=>{
 for(const language of ['ko','en','vi']){
  const t=changeApprovalText[language];
  const excess=changeApprovalError({message:'LEDGER_ROW:1:LEDGER_EXCEEDS_DOCUMENT'},t);
  assert.ok(excess.includes('1: '));assert.ok(excess.includes(bankLedgerMessages[language].errors.LEDGER_EXCEEDS_DOCUMENT));assert.notEqual(excess,t.error);
  assert.ok(changeApprovalError({message:'LEDGER_ROW:11:LEDGER_INVALID_VAT'},t).includes(t.LEDGER_INVALID_VAT));
  assert.equal(changeApprovalError({message:'CHANGE_SOURCE_CHANGED'},t),t.changed);
  const unknown=changeApprovalError({message:'unrecognized internal details'},t);
  assert.ok(unknown.startsWith(t.error));assert.equal(unknown.includes('unrecognized internal details'),false,'internal details are not exposed');
  assert.ok(unknown.length>t.error.length,'unknown errors explain that no supported reason was provided');
 }
});

test('approval over-allocation explains the actual expense and server-calculated amounts in all languages',()=>{
 const issue={version:1,documentType:'EXPENSE',documentNumber:'BARO-EXP-2612007',itemLine:11,description:'DO fee',currencyCode:'VND',documentAmount:'1049200',allocatedAmount:'1000000',openingAmount:'0',remainingAmount:'49200',requestedAmount:'1049200',excessAmount:'1000000'};
 for(const language of ['ko','en','vi']){
  const message=changeApprovalError({message:'LEDGER_ROW:1:LEDGER_EXCEEDS_DOCUMENT',details:{ledgerEvidenceIssue:issue}},changeApprovalText[language]);
  for(const value of ['BARO-EXP-2612007','#11','DO fee','1,049,200','1,000,000','49,200'])assert.ok(message.includes(value),language+': '+value);
  assert.ok(message.split('\n').length>=8,'details remain readable after a failed decision');
 }
});

test('HTTP error response preserves only the supported ledger diagnostic',()=>{
 const {ledgerEvidenceExceeded}=require('../backend/dist/services/ledgerEvidenceIssue');
 const {apiErrorHandler}=require('../backend/dist/middleware/apiErrorHandler');
 const error=ledgerEvidenceExceeded('USD',{documentType:'EXPENSE',documentId:7,documentNumber:'EXP-7',itemId:'cost-7'},1080000n,1080000n,10000n);
 error.message='LEDGER_ROW:1:'+error.message;
 let status,body;
 const res={status:value=>{status=value;return res;},json:value=>{body=value;return res;}};
 const req={method:'POST',originalUrl:'/change-approval-requests/a/decision',path:'/change-approval-requests/a/decision',headers:{}};
 apiErrorHandler(error,req,res,()=>{});
 assert.equal(status,400);assert.equal(body.error,error.message);assert.equal(body.ledgerEvidenceIssue.excessAmount,'1.00');
 error.message='OTHER_VALIDATION';apiErrorHandler(error,req,res,()=>{});
 assert.equal(body.ledgerEvidenceIssue,undefined,'unrelated validation never exposes attached metadata');
});
