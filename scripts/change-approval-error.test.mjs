import test from 'node:test';
import assert from 'node:assert/strict';
import {changeApprovalText,changeApprovalError} from '../frontend/src/constants/changeApprovals.js';
import {bankLedgerMessages} from '../frontend/src/constants/bankLedgerMessages.js';

test('approval failures preserve the failed ledger row and localized validation reason',()=>{
 for(const language of ['ko','en','vi']){
  const t=changeApprovalText[language];
  const excess=changeApprovalError({message:'LEDGER_ROW:1:LEDGER_EXCEEDS_DOCUMENT'},t);
  assert.ok(excess.includes('1: '));assert.ok(excess.includes(bankLedgerMessages[language].errors.LEDGER_EXCEEDS_DOCUMENT));assert.notEqual(excess,t.error);
  assert.ok(changeApprovalError({message:'LEDGER_ROW:11:LEDGER_INVALID_VAT'},t).includes(t.LEDGER_INVALID_VAT));
  assert.equal(changeApprovalError({message:'CHANGE_SOURCE_CHANGED'},t),t.changed);
  assert.equal(changeApprovalError({message:'unrecognized internal details'},t),t.error);
 }
});
