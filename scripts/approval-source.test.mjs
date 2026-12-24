import test from 'node:test';
import assert from 'node:assert/strict';
import {approvalSourcePath} from '../frontend/src/utils/approvalSource.mjs';

test('approval source routes follow original IDs across registration, correction and deletion',()=>{
 assert.equal(approvalSourcePath({menu:'EXPENSE',sourceKind:'request',sourceId:'27'}),'/outsourcing-record/edit/request/27');
 assert.equal(approvalSourcePath({menu:'EXPENSE',sourceKind:'cost',sourceId:'cost-id'}),'/outsourcing-record/edit/cost/cost-id');
 assert.equal(approvalSourcePath({menu:'EXPENSE',requestId:29}),'/outsourcing-record/edit/request/29');
 assert.equal(approvalSourcePath({menu:'EXPENSE',before:{document:{id:30}}},{id:'approval-id',kind:'CHANGE_APPROVAL'}),'/outsourcing-record/edit/request/30');
 assert.equal(approvalSourcePath({menu:'BANK_LEDGER',ledgerEntryId:'entry-id',sourceId:'request-id'}),'/bank-ledger/edit/entry-id');
 assert.equal(approvalSourcePath({menu:'BANK_LEDGER',operation:'UPDATE',sourceKind:'ledger',sourceId:'entry-id'}),'/bank-ledger/edit/entry-id');
 assert.equal(approvalSourcePath({menu:'INVOICE',sourceId:'invoice-id',before:{invoice:{invoiceNumber:'TEST-INV-2612001'}}}),'/invoices/invoice-id');
});

test('uncreated sources never link to a fabricated document or treat a batch key as a ledger ID',()=>{
 assert.equal(approvalSourcePath(null),null);
 assert.equal(approvalSourcePath({menu:'BANK_LEDGER',operation:'CREATE',sourceKind:'batch',sourceId:'client-key'}),null);
 assert.equal(approvalSourcePath({menu:'BANK_LEDGER',operation:'CREATE',result:{entryIds:['created-id']}}),'/bank-ledger/edit/created-id');
 assert.equal(approvalSourcePath({menu:'EXPENSE',sourceKind:'batch',sourceId:'client-key'}),null);
});

test('transport deletion opens the actual source while pending and uses the retained snapshot after deletion',()=>{assert.equal(approvalSourcePath({menu:'SHIPPING',sourceId:'job-1',status:'PENDING'},{},'SERVICE'),'/shipping/job-1');assert.equal(approvalSourcePath({menu:'SHIPPING',sourceId:'job-1',status:'APPROVED'},{},'SERVICE'),null);});
test('transport registration never opens a virtual draft ID and approved edits retain the actual transport link',()=>{assert.equal(approvalSourcePath({menu:'SHIPPING',operation:'CREATE',sourceId:'client-key',status:'PENDING'},{},'SERVICE'),null);assert.equal(approvalSourcePath({menu:'SHIPPING',operation:'CREATE',sourceId:'client-key',status:'APPROVED',result:{id:'actual-job'}},{},'SERVICE'),'/shipping/actual-job');assert.equal(approvalSourcePath({menu:'SHIPPING',operation:'UPDATE',sourceId:'actual-job',status:'APPROVED'},{},'SERVICE'),'/shipping/actual-job');});

test('customer shipping approvals open only the SR dialog for existing records',()=>{
 for(const type of ['MANUFACTURER','BRAND']){
  const path=detail=>approvalSourcePath({menu:'SHIPPING',sourceId:'sr/1',...detail},{},type);
  assert.equal(path({operation:'CREATE'}),null);
  assert.equal(path({operation:'CREATE',result:{id:'sr/2'}}),'/shipping?id=sr%2F2');
  assert.equal(path({operation:'UPDATE'}),'/shipping?id=sr%2F1');
  assert.equal(path({operation:'DELETE',status:'PENDING'}),'/shipping?id=sr%2F1');
  assert.equal(path({operation:'DELETE',status:'APPROVED'}),null);
 }
 assert.equal(approvalSourcePath({menu:'SHIPPING',sourceId:'sr-1'}),null);
});
