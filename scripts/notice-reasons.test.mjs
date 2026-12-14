import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {explainNotice,shippingDeletionReason} from '../frontend/src/utils/noticeReason.mjs';
import {changeApprovalError,changeApprovalText} from '../frontend/src/constants/changeApprovals.js';

test('notice reasons use verified facts, keep unknown causes explicit and preserve detailed guidance',()=>{
 for(const language of ['ko','en','vi']){
  const fallback={ko:'저장하지 못했습니다.',en:'Could not save.',vi:'Không thể lưu.'}[language];
  const error={status:409,code:'SHIPPING_DELETE_BLOCKED',details:{shippingDeletionIssue:{version:1,reasons:[{kind:'DN',count:2},{kind:'CN',count:1}]}}};
  const result=shippingDeletionReason(error,language);
  assert.ok(result.includes('(2)'));assert.ok(result.includes('DN'));assert.ok(result.includes('CN'));assert.equal(changeApprovalError(error,changeApprovalText[language]),result);
  assert.notEqual(explainNotice({status:403},fallback,language),fallback);
  const unknown=explainNotice(new Error('UNMAPPED_FAILURE'),fallback,language);assert.notEqual(unknown,fallback);
  assert.ok(!unknown.includes('UNMAPPED_FAILURE'));assert.ok(!unknown.includes('403'));
  assert.equal(explainNotice({status:409},'Payroll is locked for December. Ask an administrator to unlock it first.',language),'Payroll is locked for December. Ask an administrator to unlock it first.');
  const network=explainNotice(new TypeError('Failed to fetch'),fallback,language);assert.notEqual(network,unknown);
  assert.equal(explainNotice({},result,language),result,'do not append a second generic explanation');
  assert.equal(explainNotice({status:500},'',language),'');assert.equal(explainNotice({},true,language),true);
  assert.ok(!explainNotice({status:500,message:'SELECT secret FROM private'},fallback,language).includes('SELECT'));
 }
 const unknown=explainNotice({},'Could not save.','en');assert.match(unknown,/exact cause is unknown/);
 assert.match(explainNotice({},'Please check.','en'),/exact cause is unknown/);
 assert.match(explainNotice({status:409},'Could not save.','en'),/did not provide the specific business reason/);
 assert.match(explainNotice(new TypeError('Failed to fetch'),'Could not save.','en'),/retry the same request/);
});

test('HTTP error middleware retains verified shipping blockers without exposing exception internals',()=>{
 const require=createRequire(import.meta.url),{apiErrorHandler}=require('../backend/dist/middleware/apiErrorHandler');
 const issue={version:1,reasons:[{kind:'BL',count:2}]};
 const error=Object.assign(new Error('SHIPPING_DELETE_BLOCKED'),{status:409,shippingDeletionIssue:issue,privateDetail:'never publish'});
 let status,payload;const response={status:value=>{status=value;return response;},json:value=>{payload=value;return response;}};
 apiErrorHandler(error,{},response,()=>{});assert.equal(status,409);assert.deepEqual(payload,{error:'SHIPPING_DELETE_BLOCKED',shippingDeletionIssue:issue});
});
