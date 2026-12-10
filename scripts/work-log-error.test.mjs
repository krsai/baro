import test from 'node:test';
import assert from 'node:assert/strict';
import {isWorkLogPayrollLocked,workLogPayrollLockedMessage} from '../frontend/src/utils/workLogError.mjs';

test('recognizes only payroll lock conflicts, including legacy responses',()=>{
  assert.equal(isWorkLogPayrollLocked({status:409,message:'payroll locked'}),true);
  assert.equal(isWorkLogPayrollLocked({status:409,details:{code:'PAYROLL_LOCKED'}}),true);
  for(const error of [{status:500,message:'payroll locked'},{status:409,message:'work record source changed'},{}])assert.equal(isWorkLogPayrollLocked(error),false);
});
test('all supported languages explain the lock and request administrator unlocking',()=>{
  assert.match(workLogPayrollLockedMessage('ko'),/관리자에게 급여 잠금 해제/);
  assert.match(workLogPayrollLockedMessage('en'),/administrator.*unlock payroll/);
  assert.match(workLogPayrollLockedMessage('vi'),/quản trị viên mở khóa/);
  assert.equal(workLogPayrollLockedMessage('unknown'),workLogPayrollLockedMessage('en'));
});
