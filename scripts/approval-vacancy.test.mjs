import {appLedgerRow} from './helpers/app-ledger-evidence.mjs';
import {postDocumentLedgerEntry} from './helpers/document-ledger-fixture.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createRequire} from 'node:module';
import {changeApprovalFixture,seedChangeApproval} from './helpers/change-approval-fixture.mjs';
const require=createRequire(import.meta.url);
const {flexibleApprovalStages}=require('../backend/dist/services/flexibleApprovalStages');
const {requestChangeApproval,decideChangeApproval,listChangeApprovals}=require('../backend/dist/services/changeApprovals');
const {registerExpenseRequest}=require('../backend/dist/services/expenseRequest');
const {approveExpense,approvalState}=require('../backend/dist/services/bankEvidence');
const {approvalReviewDetail,listApprovalReviews}=require('../backend/dist/services/approvalReview');
const {saveApprovalActionBatch}=require('../backend/dist/services/approvalActions');
const {defaultApprovalSettings}=require('../backend/dist/services/expenseApproval');
const {postLedgerEntry}=require('../backend/dist/services/bankLedger');
const {readLedgerEdit}=require('../backend/dist/services/bankLedgerEdit');
const {previewChangeApproval}=require('../backend/dist/services/changeApprovals');
const {previewLedgerRegistration}=require('../backend/dist/services/ledgerRegistration');
const {accountReportToday}=require('../backend/dist/services/accountOverview');

async function lowestDrafter(db,s,role='ACCOUNTANT'){
 const orgId=s.company.id,setId=(await db.employeeGrade.findUnique({where:{id:s.people.junior.gradeId}})).setId;
 const grade=await db.employeeGrade.create({data:{orgId,setId,code:'TRAINEE',name:'Trainee',nameKo:'Trainee',nameEn:'Trainee',nameVi:'Trainee',sortOrder:-1}});
 return db.employee.create({data:{orgId,name:'Trainee drafter',orgRole:role,status:'ACTIVE',gradeId:grade.id}});
}

test('legacy final administrator falls back to the highest active lower grade and restores after hiring without changing policy',async()=>{
 const f=await changeApprovalFixture({registration:true});try{
  const db=f.db,s=await seedChangeApproval(db),org=s.company.id;
  const {resolveApprovalRules}=require('../backend/dist/services/approvalRules');
  const {Prisma}=require('../backend/node_modules/@prisma/client');
  await db.employee.update({where:{id:s.people.admin.id},data:{gradeId:s.people.junior.gradeId}});
  const config={version:2,kind:'EXPENSE',rules:[{id:'final-admin',name:'Final administrator',drafterRole:'ALL',drafterGradeId:null,currency:'USD',min:'0',max:null,stages:[{role:'ADMIN',gradeId:s.people.senior.gradeId,gradeMatch:'EXACT'}]}]};
  const original=JSON.stringify(config),drafter=s.people.junior;
  const resolve=()=>resolveApprovalRules(db,org,drafter,new Map([['USD',new Prisma.Decimal('10')]]),config,{},true);
  const fallback=await resolve();assert.equal(fallback.complete,true);assert.deepEqual(fallback.ids,[s.people.admin.id]);
  assert.equal(fallback.policy.vacancy.requestedGradeId,s.people.senior.gradeId);assert.equal(fallback.policy.vacancy.effectiveGradeId,s.people.junior.gradeId);
  const hire=await db.employee.create({data:{orgId:org,name:'New senior administrator',status:'ACTIVE',orgRole:'ADMIN',gradeId:s.people.lead.gradeId}});
  const restored=await resolve();assert.equal(restored.complete,true);assert.deepEqual(restored.ids,[hire.id]);assert.equal(restored.policy.vacancy,undefined);
  await db.employee.update({where:{id:hire.id},data:{status:'SUSPENDED'}});
  assert.deepEqual((await resolve()).ids,[s.people.admin.id]);
  await db.employee.update({where:{id:s.people.admin.id},data:{status:'SUSPENDED'}});
  assert.equal((await resolve()).complete,false,'no active administrator must still block approval');
  assert.equal(JSON.stringify(config),original);assert.deepEqual(fallback.ids,[s.people.admin.id],'previously resolved snapshots remain unchanged');
 }finally{await f.close();}
});

test('expense requests by an accountant escalate and skip vacant intermediate grades while retaining administrator approval',async()=>{
 const f=await changeApprovalFixture({registration:true});try{
  const db=f.db,s=await seedChangeApproval(db),org=s.company.id;
  const config={...defaultApprovalSettings(),version:2,kind:'EXPENSE',revision:0,drafterScope:{role:'ALL',gradeId:null},rules:[{id:'expense-vacancy',name:'Expense approval',currency:'USD',min:'0',max:null,drafterRole:'ALL',drafterGradeId:null,stages:[{role:'ACCOUNTANT',gradeId:s.people.senior.gradeId,gradeMatch:'EXACT'},{role:'ADMIN',gradeId:null,gradeMatch:'ANY'}]}]};
  await saveApprovalActionBatch(db,org,s.people.admin.id,[{menu:'EXPENSE',operation:'CREATE',settings:config}]);
  const {resolveExpenseApproval}=require('../backend/dist/services/expenseApproval');
  const items=[{transactionCodeId:s.code.id,currency:'USD',quantity:'1',unitPrice:'10',vatRate:'0',details:{reference:'EXPENSE'}}];
  await db.employee.update({where:{id:s.people.senior.id},data:{status:'SUSPENDED'}});
  assert.deepEqual((await resolveExpenseApproval(db,org,s.people.junior.id,items,{},true,config)).ids,[s.people.lead.id,s.people.admin.id]);
  await db.employee.update({where:{id:s.people.lead.id},data:{status:'SUSPENDED'}});
  const preview=await resolveExpenseApproval(db,org,s.people.junior.id,items,{},true,config);
  assert.equal(preview.complete,true);assert.deepEqual(preview.ids,[s.people.admin.id]);assert.ok(preview.policy.skipped.includes('step1'));
  const request=await db.$transaction(tx=>registerExpenseRequest(tx,org,s.people.junior.id,{evidenceFiles:[s.expenseEvidence],remark:'Fixture expense',approvalSelection:{requestReason:'Approve expense'},partnerOrgId:s.vendor.id,scheduledPaymentDate:'2026-12-15',automaticRequestDate:true,clientKey:randomUUID(),items}));
  assert.equal((await approvalState(db,org,request.id,s.people.admin.id)).canApprove,true);
  const result=await approveExpense(db,org,s.people.admin.id,request.id,1,'APPROVED');assert.equal(result.approved,true);
  await db.employee.update({where:{id:s.people.admin.id},data:{status:'SUSPENDED'}});
  assert.equal((await resolveExpenseApproval(db,org,s.people.junior.id,items,{},true,config)).complete,false);
 }finally{await f.close();}
});

test('ledger deletion escalates a vacant intermediate grade, then skips only a real vacancy and still requires the final administrator',async()=>{
 const f=await changeApprovalFixture({registration:true});try{
  const db=f.db,s=await seedChangeApproval(db),org=s.company.id;
  const config={...defaultApprovalSettings(),version:2,kind:'EXPENSE',revision:0,drafterScope:{role:'ALL',gradeId:null},rules:[{id:'delete',name:'Delete approval',currency:'USD',min:'0',max:null,drafterRole:'ALL',drafterGradeId:null,stages:[{role:'ACCOUNTANT',gradeId:s.people.senior.gradeId,gradeMatch:'EXACT'},{role:'ADMIN',gradeId:null,gradeMatch:'ANY'}]}]};
  await saveApprovalActionBatch(db,org,s.people.admin.id,[{menu:'BANK_LEDGER',operation:'DELETE',settings:config}]);
  const key=`APPROVAL_POLICY:BANK_LEDGER:DELETE:${org}`,before=await db.systemSetting.findUnique({where:{key}});
  const entry=await postDocumentLedgerEntry(db,org,'fixture',s.account.id,await appLedgerRow(db,s,{clientKey:randomUUID(),transactionDate:'2026-11-06',direction:'IN',amount:'10',purpose:'Receipt',accountingCodeId:s.code.id,counterparty:{kind:'PARTNER',id:s.vendor.id}}),s.ledgerEvidence);
  const input={menu:'BANK_LEDGER',operation:'DELETE',reason:'Cancel incorrect receipt',sourceKind:'ledger',sourceId:entry.id,clientKey:randomUUID()};
  await db.employee.update({where:{id:s.people.senior.id},data:{status:'SUSPENDED'}});
  const higher=await previewChangeApproval(db,org,s.people.junior.id,input);
  assert.deepEqual(higher.preview.ids,[s.people.lead.id,s.people.admin.id]);
  await db.employee.update({where:{id:s.people.lead.id},data:{status:'SUSPENDED'}});
  const preview=await previewChangeApproval(db,org,s.people.junior.id,input);
  assert.equal(preview.preview.complete,true);assert.deepEqual(preview.preview.ids,[s.people.admin.id]);
  assert.deepEqual(preview.policy.skipped,['step1']);assert.equal(preview.policy.vacantStages,undefined,'the qualified final administrator covers the duplicate role; it is not an empty candidate pool');
  const request=await requestChangeApproval(db,org,s.people.junior.id,input);
  assert.equal((await db.bankLedgerEntry.findUnique({where:{id:entry.id}})).voidedAt,null);
  await assert.rejects(decideChangeApproval(db,org,s.people.junior.id,request.id,{decision:'APPROVED'}),/CHANGE_APPROVER_REQUIRED/);
  await db.employee.update({where:{id:s.people.admin.id},data:{status:'SUSPENDED'}});
  assert.equal((await previewChangeApproval(db,org,s.people.junior.id,input)).preview.complete,false);
  await assert.rejects(requestChangeApproval(db,org,s.people.junior.id,{...input,clientKey:randomUUID()}),/EXPENSE_APPROVER_REQUIRED/);
  await db.employee.update({where:{id:s.people.admin.id},data:{status:'ACTIVE'}});
  await decideChangeApproval(db,org,s.people.admin.id,request.id,{decision:'APPROVED'});
  assert.ok((await db.bankLedgerEntry.findUnique({where:{id:entry.id}})).voidedAt);
  assert.deepEqual((await db.systemSetting.findUnique({where:{key}})).value,before.value);
  const noSelf=await flexibleApprovalStages({authorityEmployee:db.employee,employee:db.employee,employeeGrade:db.employeeGrade,allowIntermediateVacancySkip:true,excludedApprovalIds:[s.people.junior.id]},org,{id:-1,orgRole:'OPERATOR'},[{role:'ACCOUNTANT',gradeId:s.people.junior.gradeId},{role:'ADMIN',gradeMatch:'ANY'}],{},true);
  assert.equal(noSelf.complete,false,'excluding the drafter does not create a vacancy');
 }finally{await f.close();}
});

test('older exact-grade policies escalate a vacant accountant grade for new ledger edits without rewriting settings or existing approvals',async()=>{
 const f=await changeApprovalFixture({registration:true});try{
  const db=f.db,s=await seedChangeApproval(db),org=s.company.id,drafter=await lowestDrafter(db,s);
  const config={...defaultApprovalSettings(),version:2,kind:'EXPENSE',revision:0,drafterScope:{role:'ALL',gradeId:null},rules:[{id:'legacy-final',name:'Legacy exact final',currency:'USD',min:'0',max:null,drafterRole:'ALL',drafterGradeId:null,stages:[{role:'ACCOUNTANT',gradeId:s.people.junior.gradeId,gradeMatch:'EXACT'}]}]};
  await saveApprovalActionBatch(db,org,s.people.admin.id,[{menu:'BANK_LEDGER',operation:'UPDATE',settings:config}]);
  const key=`APPROVAL_POLICY:BANK_LEDGER:UPDATE:${org}`,before=await db.systemSetting.findUnique({where:{key}});
  const body=await appLedgerRow(db,s,{clientKey:randomUUID(),transactionDate:'2026-11-06',direction:'IN',amount:'10',purpose:'Receipt',accountingCodeId:s.code.id,counterparty:{kind:'PARTNER',id:s.vendor.id}});
  const entry=await postDocumentLedgerEntry(db,org,'admin@example.test',s.account.id,body,s.ledgerEvidence),loaded=await readLedgerEdit(db,org,entry.id);
  const payload={documentVersion:1,evidenceFiles:[s.ledgerEvidence],schemaVersion:2,accountingCodeVersion:1,clientKey:randomUUID(),rows:[{...body,clientKey:randomUUID(),amount:'15',entryKind:'BANK',accountId:s.account.id}]};
  const input={menu:'BANK_LEDGER',operation:'UPDATE',reason:'Correct recorded details',sourceKind:'ledger',sourceId:entry.id,revision:loaded.revision,payload,clientKey:randomUUID()};
  const occupied=await previewChangeApproval(db,org,drafter.id,input);assert.deepEqual(occupied.preview.ids,[s.people.junior.id]);
  await db.employee.update({where:{id:s.people.junior.id},data:{status:'SUSPENDED'}});
  const preview=await previewChangeApproval(db,org,drafter.id,input);assert.deepEqual(preview.preview.stages[0].candidates.map(p=>p.id).sort(),[s.people.lead.id,s.people.senior.id,s.people.admin.id].sort());
  await assert.rejects(requestChangeApproval(db,org,drafter.id,{...input,selection:{step1EmployeeId:s.people.junior.id}}),/EXPENSE_APPROVER_REQUIRED|INVALID_EXPENSE_APPROVERS/);
  const request=await requestChangeApproval(db,org,drafter.id,{...input,selection:{step1EmployeeId:s.people.senior.id}});
  assert.equal(request.policy.resolvedStages[0].gradeId,s.people.senior.gradeId);assert.equal((await db.bankLedgerEntry.findUnique({where:{id:entry.id}})).voidedAt,null);
  const done=await decideChangeApproval(db,org,s.people.senior.id,request.id,{decision:'APPROVED'});assert.equal(done.status,'APPROVED');assert.equal((await db.bankLedgerEntry.findUnique({where:{id:done.result.entryIds[0]}})).amount.toString(),'15');
  assert.deepEqual((await db.systemSetting.findUnique({where:{key}})).value,before.value);
  const legacy=await previewLedgerRegistration(db,org,drafter,{items:[{currency:'USD',unitPrice:'10'}]},{registrationStages:config.rules[0].stages},{step1EmployeeId:s.people.senior.id});assert.equal(legacy.complete,true);assert.deepEqual(legacy.ids,[s.people.senior.id]);
  const own=await previewLedgerRegistration(db,org,s.people.senior,{items:[{currency:'USD',unitPrice:'10'}]},{registrationStages:config.rules[0].stages});assert.equal(own.policy.exemptionReason,'FINAL_DRAFTER');
 }finally{await f.close();}
});

test('minimum grade candidates, vacancy fallback and final reservation stay inside the active company grade set',async()=>{
 const f=await changeApprovalFixture({registration:true});try{
  const db=f.db,s=await seedChangeApproval(db),org=s.company.id,drafter=await lowestDrafter(db,s);
  await db.employee.update({where:{id:s.people.admin.id},data:{status:'SUSPENDED'}});
  const stages=[{role:'ACCOUNTANT',gradeId:s.people.senior.gradeId},{role:'ACCOUNTANT',gradeId:s.people.lead.gradeId}];
  const first=await flexibleApprovalStages(db,org,drafter,stages,{},true);
  assert.deepEqual(first.stages[0].candidates.map(p=>p.id),[s.people.senior.id]);assert.equal(first.stages[1].employeeId,s.people.lead.id);
  const extra=await db.employee.create({data:{orgId:org,name:'Responsible replacement',status:'ACTIVE',orgRole:'ACCOUNTANT',gradeId:s.people.lead.gradeId}});
  const higher=await flexibleApprovalStages(db,org,drafter,stages,{},true);assert.ok(higher.stages[0].candidates.some(p=>p.id===extra.id));
  await db.employee.updateMany({where:{id:{in:[s.people.lead.id,extra.id]}},data:{status:'SUSPENDED'}});
  const fallback=await flexibleApprovalStages(db,org,drafter,stages,{},true);assert.equal(fallback.stages.length,1);assert.equal(fallback.stages[0].employeeId,s.people.senior.id);assert.equal(fallback.policy.vacancy.effectiveGradeId,s.people.senior.gradeId);
  await db.employee.update({where:{id:s.people.senior.id},data:{status:'SUSPENDED'}});
  const junior=await flexibleApprovalStages(db,org,drafter,stages,{},true);assert.equal(junior.stages.length,1);assert.equal(junior.stages[0].employeeId,s.people.junior.id);
  const self=await flexibleApprovalStages(db,org,s.people.junior,stages,{},true);assert.equal(self.complete,true);assert.equal(self.policy.exempt,true);assert.equal(self.policy.exemptionReason,'FINAL_DRAFTER');assert.equal(self.stages.length,0);
 }finally{await f.close();}
});

test('pending ledger and expense retain original slots, accept an eligible vacancy signer and audit both identities',async()=>{
 const f=await changeApprovalFixture({registration:true});try{
  const db=f.db,s=await seedChangeApproval(db),org=s.company.id,drafter=await lowestDrafter(db,s,'ADMIN');
  await saveApprovalActionBatch(db,org,s.people.admin.id,[{menu:'BANK_LEDGER',operation:'CREATE',settings:{revision:0,drafterScope:{role:'ALL',gradeId:null},registrationStages:[{role:'ACCOUNTANT',gradeId:s.people.junior.gradeId,gradeMatch:'EXACT'},{role:'ACCOUNTANT',gradeId:s.people.lead.gradeId,gradeMatch:'MINIMUM'}]}}]);
  const bank=await appLedgerRow(db,s,{entryKind:'BANK',accountId:s.account.id,transactionDate:'2026-11-05',direction:'IN',amount:'10',remark:'Received',purpose:'Received',accountingCodeId:s.code.id,counterparty:{kind:'PARTNER',id:s.vendor.id},clientKey:randomUUID()});
  const payload={documentVersion:1,evidenceFiles:[s.ledgerEvidence],schemaVersion:2,accountingCodeVersion:1,clientKey:randomUUID(),rows:[bank]};
  const pending=await requestChangeApproval(db,org,drafter.id,{menu:'BANK_LEDGER',operation:'CREATE',reason:'Record bank transfer',sourceKind:'batch',sourceId:payload.clientKey,payload,clientKey:randomUUID(),selection:{step1EmployeeId:s.people.junior.id,step2EmployeeId:s.people.lead.id}});
  await decideChangeApproval(db,org,s.people.junior.id,pending.id,{decision:'APPROVED'});
  await db.employee.update({where:{id:s.people.lead.id},data:{status:'SUSPENDED'}});
  await assert.rejects(db.changeApprovalDecision.create({data:{orgId:org,requestId:pending.id,position:2,employeeId:s.people.lead.id,actingEmployeeId:s.people.junior.id,decision:'APPROVED'}}),/CHANGE_APPROVER_REQUIRED/,'SQL also rejects a lower delegate while a senior remains');
  await assert.rejects(decideChangeApproval(db,org,s.people.junior.id,pending.id,{decision:'APPROVED'}),/CHANGE_APPROVER_REQUIRED/,'a remaining senior prevents downward fallback');
  await db.employee.update({where:{id:s.people.senior.id},data:{status:'SUSPENDED'}});
  assert.equal((await listChangeApprovals(db,org,s.people.junior.id)).find(r=>r.id===pending.id).canDecide,true);
  const requestDay=new Date(pending.createdAt).getTime(),reviewStart=new Date(requestDay-86400000).toISOString().slice(0,10),reviewEnd=accountReportToday();
  assert.ok((await listApprovalReviews(db,org,s.people.junior.id,{start:reviewStart,end:reviewEnd,status:'ALL'})).rows.some(r=>r.id===pending.id));
  const review=await approvalReviewDetail(db,org,s.people.junior.id,'CHANGE_APPROVAL',pending.id);assert.equal(review.canDecide,true);assert.equal(review.approvalLine[1].person.id,s.people.junior.id);
  const done=await decideChangeApproval(db,org,s.people.junior.id,pending.id,{decision:'APPROVED'});assert.equal(done.status,'APPROVED');assert.deepEqual(done.policy,pending.policy);
  const decisions=await db.changeApprovalDecision.findMany({where:{requestId:pending.id},orderBy:{position:'asc'}});assert.equal(decisions[1].employeeId,s.people.lead.id);assert.equal(decisions[1].actingEmployeeId,s.people.junior.id);assert.equal(decisions[1].delegation.reason,'APPROVER_VACANCY');assert.equal(await db.bankLedgerEntry.count(),1);
  await db.employee.updateMany({where:{id:{in:[s.people.lead.id,s.people.senior.id]}},data:{status:'ACTIVE'}});
  const operator=await db.employee.create({data:{orgId:org,name:'Operator',status:'ACTIVE',orgRole:'OPERATOR',gradeId:s.people.admin.gradeId}});
  const expense=await db.$transaction(tx=>registerExpenseRequest(tx,org,operator.id,{evidenceFiles:[s.expenseEvidence],remark:'Fixture expense',partnerOrgId:s.vendor.id,scheduledPaymentDate:'2026-12-15',automaticRequestDate:true,clientKey:randomUUID(),items:[{transactionCodeId:s.code.id,currency:'USD',quantity:'1',unitPrice:'2000',vatRate:'0',details:{reference:'EXP-VACANCY'}}],approvalSelection:{requestReason:'Approve expense',seniorEmployeeId:s.people.senior.id,leadEmployeeId:s.people.lead.id}}));
  await approveExpense(db,org,s.people.senior.id,expense.id,1,'APPROVED');await db.employee.update({where:{id:s.people.lead.id},data:{status:'SUSPENDED'}});
  assert.equal((await approvalState(db,org,expense.id,s.people.senior.id)).canApprove,true);
  const approved=await approveExpense(db,org,s.people.senior.id,expense.id,1,'APPROVED');assert.equal(approved.approved,true);
  const actual=await db.expenseApprovalDecision.findFirst({where:{requestId:expense.id,position:2}});assert.equal(actual.employeeId,s.people.lead.id);assert.equal(actual.actingEmployeeId,s.people.senior.id);
  const expenseReview=await approvalReviewDetail(db,org,s.people.senior.id,'EXPENSE_REQUEST',String(expense.id));assert.equal(expenseReview.approvalLine[1].person.id,s.people.senior.id);assert.equal(expenseReview.approvalLine[1].originalPerson.id,s.people.lead.id);
  const saved=await saveApprovalActionBatch(db,org,s.people.admin.id,[{menu:'EXPENSE',operation:'CREATE',settings:{...defaultApprovalSettings(),revision:0,kind:'EXPENSE',stageAuthorityVersion:1,drafterScope:{role:'ALL',gradeId:null},rules:[{id:'all',name:'All amounts',currency:'USD',min:'0',max:null,drafterRole:'ALL',drafterGradeId:null,stages:[{role:'ACCOUNTANT',gradeId:null,gradeMatch:'ANY'},{role:'ACCOUNTANT',gradeId:s.people.lead.gradeId,gradeMatch:'MINIMUM'}]}]}}]);
  assert.equal(saved[0].settings.stageAuthorityVersion,1);assert.equal(saved[0].settings.rules[0].stages[0].gradeMatch,'ANY');
  const fresh=await db.$transaction(tx=>registerExpenseRequest(tx,org,operator.id,{evidenceFiles:[s.expenseEvidence],remark:'Fixture expense',partnerOrgId:s.vendor.id,scheduledPaymentDate:'2026-12-15',automaticRequestDate:true,clientKey:randomUUID(),items:[{transactionCodeId:s.code.id,currency:'USD',quantity:'1',unitPrice:'10',vatRate:'0',details:{reference:'EXP-NEW-VACANCY'}}],approvalSelection:{requestReason:'Approve expense',step1EmployeeId:s.people.senior.id,step2EmployeeId:s.people.admin.id}}));
  const freshState=await approvalState(db,org,fresh.id,s.people.senior.id);assert.equal(freshState.steps.length,2);assert.equal(freshState.steps[0].employeeId,s.people.senior.id);assert.equal(freshState.steps[1].employeeId,s.people.admin.id);assert.equal(freshState.canApprove,true);
 }finally{await f.close();}
});
