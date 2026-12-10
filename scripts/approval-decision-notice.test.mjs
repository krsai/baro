import test from 'node:test';
import assert from 'node:assert/strict';
import {approvalDecisionNotice,approvalWaitingNotice} from '../frontend/src/utils/approvalDecisionNotice.mjs';

test('waiting notice names the pending approver in this request',()=>{
 for(const language of ['ko','en','vi']){
  const line=[{state:'APPROVED',person:{name:'Earlier'}},{state:'REQUESTED',person:{name:'Uyen'}},{state:'WAITING',person:{name:'Final'}}];
  assert.match(approvalWaitingNotice(line,language),/Uyen/);
  assert.doesNotMatch(approvalWaitingNotice(line,language),/Earlier|Final/);
  assert.ok(approvalWaitingNotice([],language));
 }
});

test('approval notices distinguish current-stage eligibility without replacing unknown server reasons',()=>{
 const codes=['ALREADY_PROCESSED','APPROVAL_EXCLUDED','SELF_APPROVAL_NOT_ALLOWED','WAITING_FOR_PREVIOUS_STAGE','NOT_ASSIGNED_APPROVER','APPROVER_ROLE_CHANGED','APPROVER_GRADE_CHANGED'];
 for(const language of ['ko','en','vi']){
  const messages=codes.map(code=>approvalDecisionNotice(code,language,'fallback'));
  assert.equal(new Set(messages).size,codes.length);
  assert.ok(messages.every(message=>message&&message!=='fallback'));
  assert.equal(approvalDecisionNotice('UNKNOWN',language,'fallback'),'fallback');
 }
 assert.match(approvalDecisionNotice('WAITING_FOR_PREVIOUS_STAGE','ko'),/앞 단계/);
 assert.match(approvalDecisionNotice('SELF_APPROVAL_NOT_ALLOWED','ko'),/본인이 신청/);
});
