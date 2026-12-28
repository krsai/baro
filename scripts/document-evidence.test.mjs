import {readyEvidence} from './helpers/ready-evidence.mjs';
import {validDocumentEvidence,documentEvidence} from '../frontend/src/utils/documentEvidence.mjs';
import {approvalLineEvidenceText} from '../frontend/src/utils/approvalPresentation.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createRequire} from 'node:module';
import {readFileSync} from 'node:fs';
import {changeApprovalFixture,seedChangeApproval,seedStagedLedgerApproval} from './helpers/change-approval-fixture.mjs';
const require=createRequire(import.meta.url);
const {requestChangeApproval,decideChangeApproval}=require('../backend/dist/services/changeApprovals');
const {readLedgerEdit}=require('../backend/dist/services/bankLedgerEdit');
const {registerExpenseRequest}=require('../backend/dist/services/expenseRequest');
const {normalizeDocumentEvidence,storedDocumentEvidence}=require('../backend/dist/services/documentEvidence');

test('verified legacy absence markers do not become files and real references stay intact',()=>{
 const marker={details:{evidenceFile:'KHÔNG CÓ',reference:'KHÔNG CÓ'}};
 const before=JSON.stringify(marker);
 for(const read of [storedDocumentEvidence,documentEvidence]){
  assert.deepEqual(read({},[marker]),[]);
  assert.deepEqual(read({},[{details:{evidenceFile:' không có ',reference:''}}]),[]);
  for(const file of [{details:{evidenceFile:'C:/KHÔNG CÓ.pdf',reference:'KHÔNG CÓ'}},{details:{evidenceFile:'KHÔNG CÓ',reference:'ACTUAL-REFERENCE'}}])assert.equal(read({},[file]).length,1);
  const saved=[{path:'KHÔNG CÓ',reference:'ACTUAL-REFERENCE'}];
  assert.deepEqual(read({evidenceFiles:saved},[marker]),saved);
 }
 assert.equal(approvalLineEvidenceText(marker,[]),'');
 assert.equal(JSON.stringify(marker),before,'Historical original must not be rewritten');
});

test('document evidence preserves historical originals and accepts explicit local paths',()=>{
 const legacy=[{details:{evidenceFile:'old.pdf',reference:'INV-1'}},{details:{evidenceFile:'old.pdf',reference:'INV-1'}}];
 const saved=storedDocumentEvidence({},legacy);assert.equal(saved.length,1);
 assert.deepEqual(normalizeDocumentEvidence(saved,saved),saved);
 assert.throws(()=>normalizeDocumentEvidence([{path:'X',reference:''}]),/LEDGER_FILE_REQUIRED/);
 for(const value of [[],[{...saved[0],path:'C:/Changed.pdf'}],[{...saved[0],reference:'Changed'}]])assert.throws(()=>normalizeDocumentEvidence(value,saved),/LEGACY_EVIDENCE_READ_ONLY/);
 const allocated=[{...saved[0],sourceId:randomUUID(),allocationAmount:'20'}];assert.deepEqual(normalizeDocumentEvidence(allocated,allocated),allocated);assert.throws(()=>normalizeDocumentEvidence([{...allocated[0],allocationAmount:'10'}],allocated),/LEGACY_EVIDENCE_READ_ONLY/);
 assert.equal(validDocumentEvidence(saved,saved),true);assert.equal(validDocumentEvidence(saved),false);assert.equal(validDocumentEvidence([],saved),false);
 for(const path of ['C:/receipt.pdf','\\\\server\\share\\file.pdf','/evidence/file.pdf','https://example.test/proof.pdf'])assert.deepEqual(normalizeDocumentEvidence([{path,reference:''}]),[{path,reference:''}]);
 assert.throws(()=>normalizeDocumentEvidence([saved[0],saved[0]],saved),/LEDGER_FILE_REQUIRED/);
 assert.deepEqual(storedDocumentEvidence({evidenceFiles:[]},legacy),[]);
});
test('new direct-evidence ledger documents are rejected while expenses may precede evidence',async()=>{
 const f=await changeApprovalFixture({registration:true});try{
 const db=f.db,s=await seedStagedLedgerApproval(db),org=s.company.id;
 const bank=(extra={})=>({entryKind:'BANK',accountId:s.account.id,transactionDate:'2026-11-05',direction:'IN',amount:'10',remark:'Received',purpose:'Received',evidenceType:'FILE',evidenceNumber:'',accountingCodeId:s.code.id,counterparty:{kind:'PARTNER',id:s.vendor.id},clientKey:randomUUID(),...extra});
 const evidenceFiles=await Promise.all([readyEvidence(db,org,s.people.admin.id,'BANK_LEDGER'),readyEvidence(db,org,s.people.admin.id,'BANK_LEDGER')]);
 evidenceFiles.push({path:'C:/Evidence/local.pdf',reference:'LOCAL-1'});
 const payload={documentVersion:1,evidenceFiles,schemaVersion:2,accountingCodeVersion:1,clientKey:randomUUID(),rows:[bank(),bank({amount:'20'})]};
 const input={menu:'BANK_LEDGER',operation:'CREATE',sourceKind:'batch',sourceId:payload.clientKey,payload,clientKey:randomUUID(),selection:{step1EmployeeId:s.people.junior.id,step2EmployeeId:s.people.lead.id}};
 await assert.rejects(requestChangeApproval(db,org,s.people.drafter.id,input),/LEDGER_INVALID_EVIDENCE/);
 assert.equal(await db.bankLedgerDocument.count(),0);
 assert.equal(await db.bankLedgerEntry.count(),0);
 const expense=await db.$transaction(tx=>registerExpenseRequest(tx,org,s.people.junior.id,{approvalSelection:{requestReason:'Approve expense'},partnerOrgId:s.vendor.id,remark:'Pending signed evidence',scheduledPaymentDate:'2026-12-15',automaticRequestDate:true,clientKey:randomUUID(),evidenceFiles:[],items:[{transactionCodeId:s.code.id,currency:'USD',quantity:'1',unitPrice:'10',vatRate:'0',details:{}}]}));
 assert.deepEqual(expense.evidenceFiles,[]);
 assert.equal(expense.items.length,1);
 }finally{await f.close();}
});

test('internal transfer mirrors share the document identity without becoming extra input rows',async()=>{
 const f=await changeApprovalFixture({registration:true});try{
 const db=f.db,s=await seedStagedLedgerApproval(db),org=s.company.id;
 const target=await db.organizationBankAccount.create({data:{orgId:org,entityId:org,currencyId:s.currency.id,bankName:'Second Bank',accountNumber:'002',accountHolder:'Company',createdByEmployeeId:s.people.admin.id,updatedByEmployeeId:s.people.admin.id}});
 const payload={documentVersion:1,evidenceFiles:[],schemaVersion:2,accountingCodeVersion:1,clientKey:randomUUID(),rows:[{entryKind:'BANK',accountId:s.account.id,transactionDate:'2026-11-05',direction:'OUT',amount:'10',remark:'Transfer',purpose:'Transfer',evidenceType:'FILE',evidenceNumber:'',accountingCodeId:s.code.id,counterparty:{kind:'ACCOUNT',id:target.id},clientKey:randomUUID()}]};
 const request=await requestChangeApproval(db,org,s.people.drafter.id,{menu:'BANK_LEDGER',operation:'CREATE',reason:'Record internal transfer',sourceKind:'batch',sourceId:payload.clientKey,payload,clientKey:randomUUID(),selection:{step1EmployeeId:s.people.junior.id,step2EmployeeId:s.people.lead.id}});
 for(const stage of request.policy.resolvedStages)await decideChangeApproval(db,org,stage.employeeId,request.id,{decision:'APPROVED'});
 const rows=await db.bankLedgerEntry.findMany({where:{orgId:org}});assert.equal(rows.length,2);assert.equal(rows[0].documentId,rows[1].documentId);assert.equal(await db.bankLedgerDocument.count(),1);assert.equal(await db.bankLedgerManagementNumber.count(),0);
 const mirror=rows.find(row=>row.internalTransferSourceId);assert.ok(mirror);
 const editor=await readLedgerEdit(db,org,mirror.id);assert.equal(editor.documentRows.length,1);assert.equal(editor.id,mirror.internalTransferSourceId);assert.equal(editor.transferAmount,'10.00');
 }finally{await f.close();}
});

test('legacy row endpoints cannot register arbitrary external paths',async()=>{const {resolveEvidence}=require('../backend/dist/services/bankEvidence');await assert.rejects(resolveEvidence({},1,{currencyCode:'USD'},{evidenceType:'FILE',evidenceNumber:'C:/legacy.pdf',amount:'10',direction:'IN',counterparty:{kind:'PARTNER',id:2}}),/LEGACY_EVIDENCE_READ_ONLY/);});

test('ordinary line edits retain historical evidence when omitted and cannot alter it',()=>{const {preserveLegacyLineEvidence}=require('../backend/dist/services/documentEvidence');const previous={evidenceFile:' \"C:/Legacy.pdf\" ',reference:'Original'};const details={origin:'Changed'};preserveLegacyLineEvidence(details,{origin:'Changed'},previous);assert.equal(details.evidenceFile,previous.evidenceFile);assert.equal(details.reference,'Original');for(const body of [{evidenceFile:''},{evidenceFile:'C:/Other.pdf'},{reference:'Changed'}])assert.throws(()=>preserveLegacyLineEvidence({},body,previous),/LEGACY_EVIDENCE_READ_ONLY/);assert.throws(()=>preserveLegacyLineEvidence({},{evidenceFile:'C:/New.pdf'}),/LEGACY_EVIDENCE_READ_ONLY/);});
