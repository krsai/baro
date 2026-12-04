import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createRequire} from 'node:module';
import {readFileSync} from 'node:fs';
import {changeApprovalFixture,seedChangeApproval} from './helpers/change-approval-fixture.mjs';
import {currentExpenseInput,postDocumentLedgerEntry,readyEvidence} from './helpers/ready-evidence.mjs';
import {expenseEvidenceOnlyChange} from '../frontend/src/utils/expenseRequest.mjs';
const require=createRequire(import.meta.url);
const {registerExpenseRequest}=require('../backend/dist/services/expenseRequest');
const {loadExpenseEditorSource,expenseEditorRevision}=require('../backend/dist/services/expenseRequestEditor');
const {requestChangeApproval,decideChangeApproval,listChangeApprovals,previewChangeApproval}=require('../backend/dist/services/changeApprovals');
const {linkedLedgerEvidence}=require('../backend/dist/services/linkedLedgerEvidence');
const {approvalState}=require('../backend/dist/services/bankEvidence');
const plain=value=>JSON.parse(JSON.stringify(value));

test('paid evidence changes reach the approval inbox and only approval changes files, never costs or ledger rows',async()=>{
 const f=await changeApprovalFixture({registration:true}),db=f.db;
 try{
  const s=await seedChangeApproval(db),org=s.company.id,author=s.people.admin;
  await db.employeeGrade.create({data:{orgId:org,setId:(await db.employeeGrade.findUnique({where:{id:author.gradeId}})).setId,code:'HIGHER',name:'Higher',nameKo:'Higher',nameEn:'Higher',nameVi:'Higher',sortOrder:99}});
  const reviewer=await db.employee.create({data:{orgId:org,name:'Evidence reviewer',email:'reviewer@test',orgRole:'ADMIN',gradeId:author.gradeId,status:'ACTIVE'}});
  const doc=await db.$transaction(tx=>registerExpenseRequest(tx,org,author.id,currentExpenseInput(s,{clientKey:randomUUID(),partnerOrgId:s.vendor.id,remark:'old lower-case remark',automaticRequestDate:true,items:[{transactionCodeId:s.code.id,currency:'USD',quantity:'2.2',unitPrice:'10',vatRate:'0',details:{}}]})));
  const item=doc.items[0];
  const payment=await postDocumentLedgerEntry(db,s,org,author.email,s.account.id,{clientKey:randomUUID(),transactionDate:'2026-11-16',direction:'OUT',amount:'10',purpose:'Partial payment',accountingCodeId:s.code.id,evidenceType:'EXPENSE',expenseRequestId:doc.id,expenseVersion:doc.version,expenseItems:[{itemId:item.id,amount:'10'}],counterparty:{kind:'PARTNER',id:s.vendor.id}});
  const source=await loadExpenseEditorSource(db,org,'request',String(doc.id));assert.equal(source.document.bankReconciled,true);
  const costsBefore=plain(await db.partnerTransactionCost.findMany({where:{orgId:org,expenseRequestId:doc.id}}));
  const ledgerBefore=plain(await db.bankLedgerEntry.findMany({where:{orgId:org}}));
  const allocationsBefore=plain(await db.bankLedgerEvidenceAllocation.findMany({where:{orgId:org}}));
  const newProof=await readyEvidence(db,org,author.id);
  const payload={evidenceOnly:true,evidenceFiles:[newProof],clientKey:randomUUID(),revision:expenseEditorRevision(source),version:doc.version};
  const input={menu:'EXPENSE',operation:'UPDATE',sourceKind:'request',sourceId:String(doc.id),reason:'Replace the receipt after review',clientKey:randomUUID(),payload,selection:{changeAdminEmployeeId:reviewer.id}};
  await assert.rejects(requestChangeApproval(db,org,author.id,{...input,clientKey:randomUUID(),payload:{...payload,remark:'Changed purpose'}}),/CHANGE_INVALID_PAYLOAD/);
  await assert.rejects(requestChangeApproval(db,s.other.id,author.id,input),/ACTIVE_EMPLOYEE_REQUIRED/);
  const request=await requestChangeApproval(db,org,author.id,input);
  assert.equal(request.status,'PENDING','an administrator below the highest grade must submit an evidence change');assert.equal(request.policy.autoApproved,false);
  assert.ok((await listChangeApprovals(db,org,reviewer.id)).some(row=>row.id===request.id));
  assert.deepEqual((await db.expenseRequest.findUnique({where:{id:doc.id}})).evidenceFiles,doc.evidenceFiles);
  assert.deepEqual((await linkedLedgerEvidence(db,org,author.id,{entryId:payment.id,expenseItemIds:JSON.stringify([item.id])})).documents[0].files,doc.evidenceFiles);
  await assert.rejects(db.$transaction(async tx=>{
   await tx.$queryRawUnsafe("SELECT set_config('baro.change_request_id',$1,true),set_config('baro.change_approver',$2,true),set_config('baro.expense_editor_org',$3,true),set_config('baro.expense_editor_actor',$4,true),set_config('baro.expense_editor_key',$5,true)",request.id,String(reviewer.id),String(org),String(author.id),`EXPENSE_REQUEST_EDIT:${org}:forged`);
   await tx.expenseRequest.update({where:{id:doc.id},data:{evidenceFiles:[newProof],version:2,updatedAt:new Date(),updatedByEmployeeId:author.id}});
  }),/EXPENSE_ALREADY_RECONCILED|EXPENSE_EVIDENCE_APPROVAL_REQUIRED/,'a pending dashboard request cannot authorize an immediate swap');
  await assert.rejects(decideChangeApproval(db,org,author.id,request.id,{decision:'APPROVED'}),/CHANGE_APPROVER_REQUIRED/);
  const before=await db.expenseRequestAudit.findFirst({where:{requestId:doc.id,version:1}});
  const approved=await decideChangeApproval(db,org,reviewer.id,request.id,{decision:'APPROVED'});assert.equal(approved.status,'APPROVED');
  const saved=await db.expenseRequest.findUnique({where:{id:doc.id}});assert.equal(saved.version,2);assert.equal(saved.remark,doc.remark);assert.deepEqual(saved.evidenceFiles,[newProof]);
  assert.deepEqual(plain(await db.partnerTransactionCost.findMany({where:{orgId:org,expenseRequestId:doc.id}})),costsBefore);
  assert.deepEqual(plain(await db.bankLedgerEntry.findMany({where:{orgId:org}})),ledgerBefore);
  assert.deepEqual(plain(await db.bankLedgerEvidenceAllocation.findMany({where:{orgId:org}})),allocationsBefore);
  assert.deepEqual(plain(await db.expenseRequestAudit.findUnique({where:{id:before.id}})),plain(before));
  assert.equal((await approvalState(db,org,doc.id)).approved,true);
  assert.deepEqual((await linkedLedgerEvidence(db,org,author.id,{entryId:payment.id,expenseItemIds:JSON.stringify([item.id])})).documents[0].files,[newProof]);
  await decideChangeApproval(db,org,reviewer.id,request.id,{decision:'APPROVED'});assert.equal((await db.expenseRequest.findUnique({where:{id:doc.id}})).version,2);
  assert.equal((await requestChangeApproval(db,org,author.id,input)).id,request.id,'same request nonce reuses the result');
  const current=await loadExpenseEditorSource(db,org,'request',String(doc.id)),next={...payload,evidenceFiles:[await readyEvidence(db,org,author.id)],clientKey:randomUUID(),revision:expenseEditorRevision(current),version:2};
  const rejected=await requestChangeApproval(db,org,author.id,{...input,clientKey:randomUUID(),payload:next});await decideChangeApproval(db,org,reviewer.id,rejected.id,{decision:'REJECTED',reason:'Keep the existing receipt'});
  assert.deepEqual((await db.expenseRequest.findUnique({where:{id:doc.id}})).evidenceFiles,[newProof]);
  const failing=await requestChangeApproval(db,org,author.id,{...input,clientKey:randomUUID(),payload:next});
  await f.pg.exec(`CREATE FUNCTION reject_evidence_amendment() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'FORCED_EVIDENCE_FAILURE'; END $$; CREATE TRIGGER test_evidence_failure BEFORE UPDATE ON "ExpenseRequest" FOR EACH ROW EXECUTE FUNCTION reject_evidence_amendment();`);
  await assert.rejects(decideChangeApproval(db,org,reviewer.id,failing.id,{decision:'APPROVED'}),/FORCED_EVIDENCE_FAILURE/);
  assert.equal((await db.changeApprovalRequest.findUnique({where:{id:failing.id}})).status,'PENDING');assert.equal((await db.expenseRequest.findUnique({where:{id:doc.id}})).version,2);
  assert.deepEqual(plain(await db.bankLedgerEntry.findMany({where:{orgId:org}})),ledgerBefore);
  await f.pg.exec('DROP TRIGGER test_evidence_failure ON "ExpenseRequest"; DROP FUNCTION reject_evidence_amendment();');
  await decideChangeApproval(db,org,reviewer.id,failing.id,{decision:'APPROVED'});assert.equal((await db.expenseRequest.findUnique({where:{id:doc.id}})).version,3);
  const sql=readFileSync('backend/prisma/migrations/20261204030000_expense_evidence_approval/migration.sql','utf8');await f.pg.exec(sql);await f.pg.exec(sql);
 }finally{await f.close();}
});

test('only an actual evidence-only draft takes the dedicated change path',()=>{
 const original={evidenceFiles:[{path:'old'}],remark:'original',items:[{quantity:'2.2',unitPrice:'10',vatRate:'0',transactionCodeId:1}]};
 const snapshot=JSON.stringify(original),next={...original,evidenceFiles:[{path:'new'}]};
 assert.equal(expenseEvidenceOnlyChange(JSON.stringify(next),snapshot),true);
 assert.equal(expenseEvidenceOnlyChange(snapshot,snapshot),false);
 for(const patch of [{remark:'changed'},{items:[{...original.items[0],quantity:'3'}]},{items:[{...original.items[0],transactionCodeId:2}]}])assert.equal(expenseEvidenceOnlyChange(JSON.stringify({...next,...patch}),snapshot),false);
});

test('a paid expense with completed original approval steps keeps its old signatures and receives new evidence approval receipts',async()=>{
 const f=await changeApprovalFixture({registration:true}),db=f.db;
 try{
  const s=await seedChangeApproval(db),org=s.company.id,author=s.people.junior,editor=s.people.admin;
  const reviewer=await db.employee.create({data:{orgId:org,name:'Independent reviewer',orgRole:'ADMIN',gradeId:editor.gradeId,status:'ACTIVE'}});
  const input=currentExpenseInput(s,{clientKey:randomUUID(),partnerOrgId:s.vendor.id,automaticRequestDate:true,remark:'Original purpose',items:[{transactionCodeId:s.code.id,currency:'USD',quantity:'1',unitPrice:'100',vatRate:'0',details:{}}]});
  const preview=await require('../backend/dist/services/expenseApproval').resolveExpenseApproval(db,org,author.id,input.items,undefined,true);
  input.approvalSelection=Object.fromEntries(preview.stages.map(stage=>[stage.key+'EmployeeId',stage.employeeId||stage.candidates.find(person=>person.id!==author.id)?.id]));
  const doc=await db.$transaction(tx=>registerExpenseRequest(tx,org,author.id,input));assert.ok(doc.approvalSteps.length);
  for(const step of doc.approvalSteps)await require('../backend/dist/services/bankEvidence').approveExpense(db,org,step.employeeId,doc.id,1);
  await postDocumentLedgerEntry(db,s,org,editor.email,s.account.id,{clientKey:randomUUID(),transactionDate:'2026-11-16',direction:'OUT',amount:'100',purpose:'Paid expense',accountingCodeId:s.code.id,evidenceType:'EXPENSE',expenseItems:[{itemId:doc.items[0].id,amount:'100'}],counterparty:{kind:'PARTNER',id:s.vendor.id}});
  const history=plain(await db.expenseApprovalDecision.findMany({where:{orgId:org,requestId:doc.id,version:1},orderBy:{position:'asc'}}));
  await db.employeeGrade.create({data:{orgId:org,setId:(await db.employeeGrade.findUnique({where:{id:editor.gradeId}})).setId,code:'HIGHER',name:'Higher',nameKo:'Higher',nameEn:'Higher',nameVi:'Higher',sortOrder:99}});
  const source=await loadExpenseEditorSource(db,org,'request',String(doc.id));
  const request=await requestChangeApproval(db,org,editor.id,{menu:'EXPENSE',operation:'UPDATE',sourceKind:'request',sourceId:String(doc.id),clientKey:randomUUID(),reason:'Correct original supporting file',selection:{changeAdminEmployeeId:reviewer.id},payload:{evidenceOnly:true,evidenceFiles:[await readyEvidence(db,org,editor.id)],clientKey:randomUUID(),revision:expenseEditorRevision(source),version:1}});
  assert.equal(request.status,'PENDING');await decideChangeApproval(db,org,reviewer.id,request.id,{decision:'APPROVED'});
  assert.deepEqual(plain(await db.expenseApprovalDecision.findMany({where:{orgId:org,requestId:doc.id,version:1},orderBy:{position:'asc'}})),history);
  assert.equal((await approvalState(db,org,doc.id)).approved,true);assert.equal(await db.bankLedgerEntry.count({where:{orgId:org}}),1);
 }finally{await f.close();}
});


test('temporary highest-admin evidence maintenance automatically approves once without changing the paid ledger',async()=>{
 const f=await changeApprovalFixture({registration:true}),db=f.db;
 try{
  const s=await seedChangeApproval(db),org=s.company.id,author=s.people.admin;
  const doc=await db.$transaction(tx=>registerExpenseRequest(tx,org,author.id,currentExpenseInput(s,{clientKey:randomUUID(),partnerOrgId:s.vendor.id,remark:'Evidence maintenance',automaticRequestDate:true,items:[{transactionCodeId:s.code.id,currency:'USD',quantity:'1',unitPrice:'10',vatRate:'0',details:{}}]})));
  await postDocumentLedgerEntry(db,s,org,author.email,s.account.id,{clientKey:randomUUID(),transactionDate:'2026-11-16',direction:'OUT',amount:'10',purpose:'Payment',accountingCodeId:s.code.id,evidenceType:'EXPENSE',expenseRequestId:doc.id,expenseVersion:1,expenseItems:[{itemId:doc.items[0].id,amount:'10'}],counterparty:{kind:'PARTNER',id:s.vendor.id}});
  const before=plain(await db.bankLedgerEntry.findMany({where:{orgId:org}})),source=await loadExpenseEditorSource(db,org,'request',String(doc.id)),proof=await readyEvidence(db,org,author.id);
  const input={menu:'EXPENSE',operation:'UPDATE',sourceKind:'request',sourceId:String(doc.id),reason:'Temporary evidence maintenance',clientKey:randomUUID(),payload:{evidenceOnly:true,evidenceFiles:[proof],clientKey:randomUUID(),revision:expenseEditorRevision(source),version:1}};
  // A configured final-admin stage has no other eligible signer: the highest
  // drafter must resolve automatically rather than search for their own name.
  const {saveApprovalActionBatch}=require('../backend/dist/services/approvalActions');
  await saveApprovalActionBatch(db,org,author.id,[{menu:'EXPENSE',operation:'UPDATE',settings:{...s.config,revision:0,drafterScope:{role:'ALL',gradeId:null},registrationStages:[{role:'ADMIN',gradeMatch:'MINIMUM',gradeId:author.gradeId}]}}]);
  const review=await previewChangeApproval(db,org,author.id,input);
  assert.equal(review.preview.complete,true);assert.equal(review.policy.autoApproved,true);
  assert.deepEqual(review.preview.ids,[author.id]);
  const result=await requestChangeApproval(db,org,author.id,input);
  assert.equal(result.status,'APPROVED');assert.equal(result.policy.autoApproved,true);assert.equal(result.policy.evidenceMaintenance,true);
  assert.deepEqual((await db.expenseRequest.findUnique({where:{id:doc.id}})).evidenceFiles,[proof]);
  assert.deepEqual(plain(await db.bankLedgerEntry.findMany({where:{orgId:org}})),before);
  assert.equal((await requestChangeApproval(db,org,author.id,input)).id,result.id);
  assert.equal((await db.expenseRequest.findUnique({where:{id:doc.id}})).version,2);
  assert.equal(await db.changeApprovalDecision.count({where:{requestId:result.id}}),1);
  const migration=readFileSync('backend/prisma/migrations/20261204040000_expense_evidence_maintenance/migration.sql','utf8');await f.pg.exec(migration);await f.pg.exec(migration);
  assert.equal((await approvalState(db,org,doc.id)).approved,true);
 }finally{await f.close();}
});
