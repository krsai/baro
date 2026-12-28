import {currentExpenseInput,postDocumentLedgerEntry,readyEvidence} from './helpers/ready-evidence.mjs';
import test from 'node:test';
import {expenseCodeCorrectionInput} from '../frontend/src/utils/ledgerExpenseCodeCorrection.mjs';
import {seedExpenseVariant} from './helpers/expense-variant-fixture.mjs';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createRequire} from 'node:module';
import {changeApprovalFixture,seedChangeApproval} from './helpers/change-approval-fixture.mjs';
const require=createRequire(import.meta.url);
const {registerExpenseRequest}=require('../backend/dist/services/expenseRequest');
const {loadExpenseEditorSource,expenseEditorRevision,expenseEditorForm}=require('../backend/dist/services/expenseRequestEditor');
const {requestChangeApproval,decideChangeApproval}=require('../backend/dist/services/changeApprovals');

test('paid code edit replaces payment atomically, preserves money/history, rejects financial edits and retries once',async()=>{
 const f=await changeApprovalFixture({registration:true}),db=f.db;
 try{
  const s=await seedChangeApproval(db),org=s.company.id,author=s.people.admin.id;
  // Exercise the real approval translation triggers alongside financial guards.
  await db.$executeRawUnsafe('INSERT INTO "SystemLocalAiConnection" (id,"tokenHash") VALUES (1,$1)', 'expense-regression');
  // Original approved admin expense; a second administrator submits the correction.
  const editor=await db.employee.create({data:{orgId:org,name:'Editor',email:'editor@test',orgRole:'ADMIN',gradeId:s.people.lead.gradeId,status:'ACTIVE'}});
  const approver=await db.employee.create({data:{orgId:org,name:'Approver',email:'approver@test',orgRole:'ADMIN',gradeId:s.people.admin.gradeId,status:'ACTIVE'}});
  const installment=randomUUID();
  const doc=await db.$transaction(tx=>registerExpenseRequest(tx,org,author,currentExpenseInput(s,{remark:'Expense purpose',partnerOrgId:s.vendor.id,requestDate:'2026-11-16',clientKey:randomUUID(),items:[{transactionCodeId:s.code.id,currency:'USD',quantity:'1',unitPrice:'100',vatRate:'0',details:{reference:'REF',evidenceFile:'old.pdf'},paymentSchedule:[{id:installment,label:'Advance',scheduledDate:'2026-11-16',currency:'USD',amount:'40'},{id:randomUUID(),label:'Balance',scheduledDate:'2026-11-20',currency:'USD',amount:'60'}]}]})));
  const source=await loadExpenseEditorSource(db,org,'request',String(doc.id));
  const names={nameKo:'Correction',nameEn:'Correction',nameVi:'Correction'};
  const base=await db.transactionCodeBase.findUnique({where:{id:s.code.baseId}});
  const correctedBase=await db.transactionCodeBase.create({data:{code:'FIX',...names,entryMode:'GENERAL',serviceTypeId:base.serviceTypeId,expenseTypeId:base.expenseTypeId}});
  const variant=await db.settingTransactionCodeDefault.create({data:{code:'FIXE',...names,serviceTypeId:base.serviceTypeId,baseId:correctedBase.id,taxTreatmentId:s.code.taxTreatmentId}});
  const correctedCode=await db.transactionCode.create({data:{code:'FIXE',...names,ownerOrgId:org,serviceTypeId:s.code.serviceTypeId,baseId:correctedBase.id,taxTreatmentId:s.code.taxTreatmentId,systemDefaultId:variant.id}});
  const newProof=await readyEvidence(db,org,editor.id);
  const payload={...expenseEditorForm(source),clientKey:randomUUID(),items:expenseEditorForm(source).items.map(i=>({...i,transactionCodeId:correctedCode.id,quantity:'2',unitPrice:'50',details:{...i.details}}))};
  const change=await requestChangeApproval(db,org,editor.id,{menu:'EXPENSE',operation:'UPDATE',sourceKind:'request',sourceId:String(doc.id),reason:'Correct code',clientKey:randomUUID(),payload,selection:{changeAdminEmployeeId:approver.id}});
  // Existing pending edits must remain approvable when a payment arrives later.
  // Use the real approved registration flow for the payment.
  const {requestChangeApproval:request}=require('../backend/dist/services/changeApprovals');
  const bank={documentVersion:1,evidenceFiles:[],schemaVersion:2,accountingCodeVersion:1,clientKey:randomUUID(),rows:[{entryKind:'BANK',remark:'Expense payment',clientKey:randomUUID(),accountId:s.account.id,transactionDate:'2026-11-16',direction:'OUT',amount:'40',accountingCodeId:s.code.id,evidenceType:'EXPENSE',paymentScheduleId:installment,expenseItems:[{itemId:doc.items[0].id,amount:'40'}],counterparty:{kind:'PARTNER',id:s.vendor.id}}]};
  // Historical payments predate comparison snapshots. Seed SQL NULL while
  // keeping every actual approval, allocation and database guard enabled.
  const historicalDb=new Proxy(db,{get(target,key){
   if(key!=='$transaction')return target[key];
   return (run,options)=>target.$transaction(tx=>run(new Proxy(tx,{get(target,key){
    if(key!=='bankLedgerEntry')return target[key];
    return {...target.bankLedgerEntry,create:args=>target.bankLedgerEntry.create({...args,data:{...args.data,expenseComparison:require('../backend/node_modules/@prisma/client').Prisma.DbNull}})};
   }})),options);
  }});
  const registration=await request(historicalDb,org,author,{reason:'Approve payment',menu:'BANK_LEDGER',operation:'CREATE',sourceKind:'batch',sourceId:bank.clientKey,payload:bank,selection:{step1EmployeeId:s.people.junior.id,step2EmployeeId:s.people.lead.id},clientKey:randomUUID()});
  if(registration.status==='PENDING'){await decideChangeApproval(historicalDb,org,s.people.junior.id,registration.id,{decision:'APPROVED'});await decideChangeApproval(historicalDb,org,s.people.lead.id,registration.id,{decision:'APPROVED'});}
  const original=await db.bankLedgerEntry.findFirst({where:{orgId:org,voidedAt:null}});assert.ok(original);
  const paid=await loadExpenseEditorSource(db,org,'request',String(doc.id));assert.equal(paid.document.bankReconciled,true);assert.equal(expenseEditorRevision(paid),payload.revision);
  await assert.rejects(request(db,org,editor.id,{menu:'EXPENSE',operation:'UPDATE',sourceKind:'request',sourceId:String(doc.id),reason:'Mixed correction',clientKey:randomUUID(),payload:{...payload,evidenceFiles:[newProof],clientKey:randomUUID()}}),/PAID_EXPENSE_EVIDENCE_LOCKED/);
  const {inspectExpenseChange}=require('../backend/scripts/audit-expense-change');
  const diagnosis=await db.$transaction(async tx=>{await tx.$executeRawUnsafe('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY');return inspectExpenseChange(tx,await tx.changeApprovalRequest.findUnique({where:{id:change.id}}));});
  assert.equal(diagnosis.expenseRevisionMatches,true);assert.equal(diagnosis.payloadRevisionMatches,true);assert.equal(diagnosis.versionMatches,true);assert.equal(diagnosis.requesterActive,true);assert.equal(diagnosis.requesterRoleMatches,true);assert.equal(diagnosis.requesterGradeMatches,true);assert.deepEqual(diagnosis.changedCostFields,[]);assert.ok(diagnosis.changedDocumentFields.includes('bankReconciled'));assert.equal((await db.changeApprovalRequest.findUnique({where:{id:change.id}})).status,'PENDING');
  const reports=await require('../backend/scripts/diagnose-expense-approval').diagnose(db,org);
  assert.equal(reports.find(report=>report.requestId===change.id).correctionEligible,true);
  const done=await decideChangeApproval(db,org,approver.id,change.id,{decision:'APPROVED'});assert.equal(done.status,'APPROVED');
  assert.ok((await require('../backend/dist/services/approvalTranslations').readApprovalTranslations(db,org,'CHANGE_APPROVAL',change.id)).length);
  assert.equal((await db.$queryRawUnsafe('SELECT "expenseComparison" IS NULL AS absent FROM "BankLedgerEntry" WHERE "revisesEntryId"=$1',original.id))[0].absent,true);
  const after=await loadExpenseEditorSource(db,org,'request',String(doc.id));assert.equal(after.document.version,2);assert.deepEqual(after.document.evidenceFiles,doc.evidenceFiles);assert.equal(String(after.costs[0].amount),'100');assert.equal(String(after.costs[0].quantity),'2');assert.equal(String(after.costs[0].unitPrice),'50');
  const replacement=await db.bankLedgerEntry.findFirst({where:{orgId:org,voidedAt:null}});assert.ok(original.documentId);assert.equal(replacement.documentId,original.documentId);assert.equal(replacement.documentPosition,original.documentPosition);assert.equal(await db.bankLedgerDocument.count(),1);assert.equal(replacement.revisesEntryId,original.id);assert.equal(String(replacement.amount),'40');assert.equal(replacement.accountId,original.accountId);assert.equal(replacement.transactionDate,original.transactionDate);assert.equal(replacement.accountingCodeId,correctedCode.id);assert.equal(after.costs[0].transactionCodeId,correctedCode.id);assert.equal((await db.bankLedgerEntry.findUnique({where:{id:original.id}})).accountingCodeId,s.code.id);
  assert.equal((await db.bankLedgerEvidenceAllocation.findFirst({where:{entryId:replacement.id}})).paymentScheduleId,installment);
  assert.ok((await db.bankLedgerEntry.findUnique({where:{id:original.id}})).voidedAt);assert.equal((await db.$queryRawUnsafe('SELECT * FROM "PaidExpenseCorrection"')).length,1);
  assert.equal(replacement.createdBy,editor.email);assert.equal((await db.bankLedgerEntry.findUnique({where:{id:original.id}})).voidedBy,approver.email);
  await decideChangeApproval(db,org,approver.id,change.id,{decision:'APPROVED'});assert.equal(await db.bankLedgerEntry.count({where:{orgId:org}}),2);
  const next={...expenseEditorForm(after),clientKey:randomUUID(),items:expenseEditorForm(after).items.map(i=>({...i,unitPrice:'101'}))};
  await assert.rejects(requestChangeApproval(db,org,editor.id,{menu:'EXPENSE',operation:'UPDATE',sourceKind:'request',sourceId:String(doc.id),reason:'Change amount',clientKey:randomUUID(),payload:next}),/PAID_EXPENSE_CORRECTION_ONLY/);
  await assert.rejects(db.$executeRawUnsafe('DELETE FROM "PaidExpenseCorrection"'),/IMMUTABLE/);
  const retryPayload={...expenseEditorForm(after),clientKey:randomUUID(),items:expenseEditorForm(after).items.map(i=>({...i,details:{...i.details}}))};
  const retry=await requestChangeApproval(db,org,editor.id,{menu:'EXPENSE',operation:'UPDATE',sourceKind:'request',sourceId:String(doc.id),reason:'Correct code again',clientKey:randomUUID(),payload:retryPayload,selection:{changeAdminEmployeeId:approver.id}});
  await f.pg.exec(`CREATE FUNCTION reject_test_replacement() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'FORCED_REPLACEMENT_FAILURE'; END $$; CREATE TRIGGER test_replacement BEFORE INSERT ON "BankLedgerEntry" FOR EACH ROW EXECUTE FUNCTION reject_test_replacement();`);
  await assert.rejects(decideChangeApproval(db,org,approver.id,retry.id,{decision:'APPROVED'}),/FORCED_REPLACEMENT_FAILURE/);
  assert.equal((await db.changeApprovalRequest.findUnique({where:{id:retry.id}})).status,'PENDING');assert.equal((await db.expenseRequest.findUnique({where:{id:doc.id}})).version,2);assert.equal((await db.bankLedgerEntry.findUnique({where:{id:replacement.id}})).voidedAt,null);assert.equal((await db.$queryRawUnsafe('SELECT * FROM "PaidExpenseCorrection"')).length,1);
  await f.pg.exec('DROP TRIGGER test_replacement ON "BankLedgerEntry"; DROP FUNCTION reject_test_replacement();');
  await decideChangeApproval(db,org,approver.id,retry.id,{decision:'APPROVED'});assert.equal((await db.expenseRequest.findUnique({where:{id:doc.id}})).version,3);
 }finally{await f.close();}
});

test('highest admin code correction follows allocated expense FKs for every partial payment and rolls back automatic failures',async()=>{
 const f=await changeApprovalFixture({registration:true}),db=f.db;
 try{
  const s=await seedChangeApproval(db),org=s.company.id,actor=s.people.admin;
  const {saveApprovalActionBatch}=require('../backend/dist/services/approvalActions');
  await saveApprovalActionBatch(db,org,actor.id,[{menu:'BANK_LEDGER',operation:'CREATE',settings:{revision:0,drafterScope:{role:'ALL',gradeId:null},registrationStages:[{role:'ADMIN',gradeMatch:'ANY',gradeId:null}]}}]);
  const names={nameKo:'Correction',nameEn:'Correction',nameVi:'Correction'};
  const base=await db.transactionCodeBase.findUnique({where:{id:s.code.baseId}});
  const codes=[];
  for(const prefix of ['OLD','NEW']){
   const next=await db.transactionCodeBase.create({data:{code:prefix,...names,entryMode:'GENERAL',serviceTypeId:base.serviceTypeId,expenseTypeId:base.expenseTypeId}});
   const variant=await db.settingTransactionCodeDefault.create({data:{code:prefix+'E',...names,serviceTypeId:base.serviceTypeId,baseId:next.id,taxTreatmentId:s.code.taxTreatmentId}});
   codes.push(await db.transactionCode.create({data:{code:prefix+'E',...names,ownerOrgId:org,serviceTypeId:s.code.serviceTypeId,baseId:next.id,taxTreatmentId:s.code.taxTreatmentId,systemDefaultId:variant.id}}));
  }
  const doc=await db.$transaction(tx=>registerExpenseRequest(tx,org,actor.id,currentExpenseInput(s,{remark:'Expense purpose',partnerOrgId:s.vendor.id,automaticRequestDate:true,clientKey:randomUUID(),items:[{transactionCodeId:s.code.id,currency:'USD',quantity:'1',unitPrice:'100',vatRate:'0',details:{reference:'REF',evidenceFile:'receipt.pdf'}}]})));
  const originals=[];
  for(const amount of ['40','60']){
   const bank={documentVersion:1,evidenceFiles:[s.ledgerEvidence],schemaVersion:2,accountingCodeVersion:1,clientKey:randomUUID(),rows:[{entryKind:'BANK',clientKey:randomUUID(),accountId:s.account.id,transactionDate:'2026-11-16',direction:'OUT',amount,remark:'Partial payment: balance due later',purpose:'Partial payment',accountingCodeId:codes[0].id,evidenceType:'EXPENSE',expenseRequestId:doc.id,expenseVersion:doc.version,expenseItems:[{itemId:doc.items[0].id,amount}],counterparty:{kind:'PARTNER',id:s.vendor.id}}]};
   const registered=await requestChangeApproval(db,org,actor.id,{menu:'BANK_LEDGER',operation:'CREATE',sourceKind:'batch',sourceId:bank.clientKey,payload:bank,clientKey:randomUUID()});
   assert.equal(registered.status,'APPROVED');originals.push(await db.bankLedgerEntry.findUnique({where:{orgId_clientKey:{orgId:org,clientKey:bank.rows[0].clientKey}}}));
  }
  const source=await loadExpenseEditorSource(db,org,'request',String(doc.id));
  const payload={...expenseEditorForm(source),clientKey:randomUUID(),items:expenseEditorForm(source).items.map(i=>({...i,transactionCodeId:codes[1].id}))};
  const {ledgerEntryRevision}=require('../backend/dist/services/bankLedgerEdit');
  const documentEntries=await require('../backend/dist/services/ledgerDocument').ledgerDocumentEntries(db,org,originals[0].documentId);
  const input={...expenseCodeCorrectionInput(expenseEditorForm(source),doc.items[0].id,codes[1].id,randomUUID(),{entryId:originals[0].id,revision:ledgerEntryRevision({...originals[0],documentEntries})}),reason:'Correct accounting code on linked documents',clientKey:randomUUID()};
  await assert.rejects(requestChangeApproval(db,org,actor.id,{...input,clientKey:randomUUID(),payload:{...input.payload,ledgerCodeOrigin:{...input.payload.ledgerCodeOrigin,revision:'stale'}}}),/CHANGE_SOURCE_CHANGED/);
  await assert.rejects(requestChangeApproval(db,org,actor.id,{...input,clientKey:randomUUID(),payload:{...input.payload,ledgerCodeOrigin:{...input.payload.ledgerCodeOrigin,itemId:'other-item'}}}),/CHANGE_SOURCE_CHANGED/);
  await f.pg.exec(`CREATE FUNCTION reject_auto_replacement() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'AUTO_REPLACEMENT_FAILURE'; END $$; CREATE TRIGGER auto_replacement BEFORE INSERT ON "BankLedgerEntry" FOR EACH ROW EXECUTE FUNCTION reject_auto_replacement();`);
  await assert.rejects(requestChangeApproval(db,org,actor.id,input),/AUTO_REPLACEMENT_FAILURE/);
  assert.equal(await db.changeApprovalRequest.count({where:{clientKey:input.clientKey}}),0);
  assert.equal((await db.expenseRequest.findUnique({where:{id:doc.id}})).version,1);
  assert.equal(await db.bankLedgerEntry.count({where:{orgId:org,voidedAt:null}}),2);
  assert.equal((await db.$queryRawUnsafe('SELECT * FROM "PaidExpenseCorrection"')).length,0);
  await f.pg.exec('DROP TRIGGER auto_replacement ON "BankLedgerEntry"; DROP FUNCTION reject_auto_replacement();');
  const done=await requestChangeApproval(db,org,actor.id,input);
  assert.equal(done.status,'APPROVED');assert.equal(done.policy.autoApproved,true);
  assert.equal(done.result.entryReplacements.length,2);
  const after=await loadExpenseEditorSource(db,org,'request',String(doc.id));
  assert.equal(after.costs[0].id,doc.items[0].id);assert.equal(after.costs[0].transactionCodeId,codes[1].id);assert.equal(after.document.version,2);
  const active=await db.bankLedgerEntry.findMany({where:{orgId:org,voidedAt:null},include:{allocations:true}});
  assert.equal(active.length,2);
  for(const old of originals){
   const next=active.find(e=>e.revisesEntryId===old.id);assert.ok(next);
   assert.equal(next.accountingCodeId,codes[1].id);assert.equal(next.amount.toString(),old.amount.toString());assert.equal(next.accountId,old.accountId);assert.equal(next.transactionDate,old.transactionDate);
   assert.equal(next.allocations[0].expenseItemId,doc.items[0].id);assert.equal(next.allocations[0].requestVersion,2);
   const archived=await db.bankLedgerEntry.findUnique({where:{id:old.id}});assert.ok(archived.voidedAt);assert.equal(archived.accountingCodeId,codes[0].id);
  }
  assert.equal((await requestChangeApproval(db,org,actor.id,input)).id,done.id);
  assert.equal(await db.bankLedgerEntry.count({where:{orgId:org}}),4);
  const currentForm=expenseEditorForm(await loadExpenseEditorSource(db,org,'request',String(doc.id)));
  const replacedInput={...expenseCodeCorrectionInput(currentForm,doc.items[0].id,codes[0].id,randomUUID(),input.payload.ledgerCodeOrigin),reason:'Attempt stale payment correction',clientKey:randomUUID()};
  await assert.rejects(requestChangeApproval(db,org,actor.id,replacedInput),/CHANGE_PAYMENT_REPLACED/);
  assert.equal((await db.$queryRawUnsafe('SELECT * FROM "PaidExpenseCorrection"')).length,2);
  // A payment spanning two newly different codes has no unique representative.
  // Reject it atomically rather than silently copying the first item's code.
  const mixed=await db.$transaction(tx=>registerExpenseRequest(tx,org,actor.id,currentExpenseInput(s,{remark:'Expense purpose',partnerOrgId:s.vendor.id,automaticRequestDate:true,clientKey:randomUUID(),items:[1,2].map(()=>({transactionCodeId:s.code.id,currency:'USD',quantity:'1',unitPrice:'50',vatRate:'0',details:{reference:'MIX',evidenceFile:'receipt.pdf'}}))})));
  const mixedBank={schemaVersion:2,accountingCodeVersion:1,clientKey:randomUUID(),rows:[{entryKind:'BANK',remark:'Expense payment',clientKey:randomUUID(),accountId:s.account.id,transactionDate:'2026-11-16',direction:'OUT',amount:'60',accountingCodeId:s.code.id,evidenceType:'EXPENSE',expenseItems:mixed.items.map(i=>({itemId:i.id,amount:'30'})),counterparty:{kind:'PARTNER',id:s.vendor.id}}]};
  await requestChangeApproval(db,org,actor.id,{menu:'BANK_LEDGER',operation:'CREATE',sourceKind:'batch',sourceId:mixedBank.clientKey,payload:mixedBank,clientKey:randomUUID()});
  const mixedSource=await loadExpenseEditorSource(db,org,'request',String(mixed.id)),mixedForm=expenseEditorForm(mixedSource);
  await assert.rejects(requestChangeApproval(db,org,actor.id,{menu:'EXPENSE',operation:'UPDATE',sourceKind:'request',sourceId:String(mixed.id),reason:'Ambiguous codes',clientKey:randomUUID(),payload:{...mixedForm,clientKey:randomUUID(),items:mixedForm.items.map((i,index)=>({...i,transactionCodeId:codes[index].id}))}}),/PAID_EXPENSE_CORRECTION_COMPLEX/);
  assert.equal((await db.expenseRequest.findUnique({where:{id:mixed.id}})).version,1);
  assert.equal(await db.bankLedgerEntry.count({where:{orgId:org,voidedAt:null}}),3);
  assert.equal((await db.$queryRawUnsafe('SELECT * FROM "PaidExpenseCorrection"')).length,2);
  const redistributed={...mixedForm,clientKey:randomUUID(),items:mixedForm.items.map((line,index)=>({...line,quantity:'2',unitPrice:index?'30':'20'}))};
  const edit={menu:'EXPENSE',operation:'UPDATE',sourceKind:'request',sourceId:String(mixed.id),reason:'Correct quantities and distribute amounts',clientKey:randomUUID(),payload:redistributed};
  await assert.rejects(requestChangeApproval(db,org,actor.id,{...edit,clientKey:randomUUID(),payload:{...redistributed,items:redistributed.items.map((line,index)=>({...line,unitPrice:index?'40':'10'}))}}),/PAID_EXPENSE_CORRECTION_MISMATCH/);
  const adjusted=await requestChangeApproval(db,org,actor.id,edit);assert.equal(adjusted.status,'APPROVED');
  const adjustedSource=await loadExpenseEditorSource(db,org,'request',String(mixed.id));
  assert.deepEqual(adjustedSource.costs.map(c=>String(c.amount)),['40','60']);
  const adjustedPayment=await db.bankLedgerEntry.findFirst({where:{orgId:org,voidedAt:null,allocations:{some:{expenseItemId:mixed.items[0].id}}},include:{allocations:true}});
  assert.equal(String(adjustedPayment.amount),'60');assert.deepEqual(adjustedPayment.allocations.map(a=>String(a.amount)),['30','30']);
  assert.equal((await requestChangeApproval(db,org,actor.id,edit)).id,adjusted.id);
 }finally{await f.close();}
});

for(const existingUnit of [false,true])test(`paid material correction applies the selected unit without changing money (existing unit: ${existingUnit})`,async()=>{
 const f=await changeApprovalFixture({registration:true}),db=f.db;
 try{
  const s=await seedChangeApproval(db),org=s.company.id,actor=s.people.admin;
  const {saveApprovalActionBatch}=require('../backend/dist/services/approvalActions');
  const {systemMaterialOptions}=require('../backend/dist/services/materialItems');
  const {ledgerEntryRevision}=require('../backend/dist/services/bankLedgerEdit');
  await saveApprovalActionBatch(db,org,actor.id,[{menu:'BANK_LEDGER',operation:'CREATE',settings:{revision:0,drafterScope:{role:'ALL',gradeId:null},registrationStages:[{role:'ADMIN',gradeMatch:'ANY',gradeId:null}]}}]);
  const oldUnit=existingUnit?await db.expenseUnit.create({data:{code:'OLDPC',nameEn:'Piece',nameKo:'Piece',nameVi:'Piece'}}):null;
  const doc=await db.$transaction(tx=>registerExpenseRequest(tx,org,actor.id,currentExpenseInput(s,{remark:'Expense purpose',partnerOrgId:s.vendor.id,requestDate:'2026-11-20',clientKey:randomUUID(),items:[{transactionCodeId:s.code.id,currency:'USD',quantity:'10',unitPrice:'10',vatRate:'0',unitId:oldUnit?.id,details:{evidenceFile:'carton.pdf'}}]})));
  const bank={schemaVersion:2,accountingCodeVersion:1,clientKey:randomUUID(),rows:[{entryKind:'BANK',remark:'Expense payment',clientKey:randomUUID(),accountId:s.account.id,transactionDate:'2026-11-20',direction:'OUT',amount:'100',accountingCodeId:s.code.id,evidenceType:'EXPENSE',expenseRequestId:doc.id,expenseVersion:doc.version,expenseItems:[{itemId:doc.items[0].id,amount:'100'}],counterparty:{kind:'PARTNER',id:s.vendor.id}}]};
  const payment=await requestChangeApproval(db,org,actor.id,{menu:'BANK_LEDGER',operation:'CREATE',sourceKind:'batch',sourceId:bank.clientKey,payload:bank,clientKey:randomUUID()});assert.equal(payment.status,'APPROVED');
  const original=await db.bankLedgerEntry.findFirst({where:{orgId:org,voidedAt:null}});
  const oldBase=await db.transactionCodeBase.findUnique({where:{id:s.code.baseId}});
  const base=await db.transactionCodeBase.create({data:{code:'CTN',nameEn:'Carton',nameKo:'Carton',nameVi:'Carton',entryMode:'GENERAL',serviceTypeId:oldBase.serviceTypeId,expenseTypeId:oldBase.expenseTypeId}}),unit=await db.expenseUnit.create({data:{code:'PAIDBOX',nameEn:'Box',nameKo:'박스',nameVi:'Thùng'}});
  await db.accountingCodeIndustry.create({data:{baseId:base.id,systemIndustryId:base.serviceTypeId}});
  await db.settingServiceDefault.update({where:{id:base.serviceTypeId},data:{materialManagement:true}});
  await db.transactionCodeBase.update({where:{id:base.id},data:{materialUnitId:unit.id,materialSettings:{enabled:true,stockFields:['unit'],unitInput:'REQUIRED',colorInput:'HIDDEN',masterInputs:{owner:'REQUIRED',type:'HIDDEN',color:'HIDDEN'}}}});
  const correctedDefault=await db.settingTransactionCodeDefault.create({data:{code:'CTNV',nameEn:'Carton',nameKo:'Carton',nameVi:'Carton',serviceTypeId:base.serviceTypeId,baseId:base.id,taxTreatmentId:s.code.taxTreatmentId}});
  const correctedCode=await db.transactionCode.create({data:{code:'CTNV',nameEn:'Carton',nameKo:'Carton',nameVi:'Carton',ownerOrgId:org,serviceTypeId:s.code.serviceTypeId,baseId:base.id,taxTreatmentId:s.code.taxTreatmentId,systemDefaultId:correctedDefault.id}});
  const [system]=await systemMaterialOptions(db,org,base.id),selection=await seedExpenseVariant(db,s,system.id);
  const [variant]=await db.$queryRaw`SELECT * FROM "InventoryVariant" WHERE id=${selection.materialVariantId}`;
  const master=await db.materialItem.findUnique({where:{id:selection.materialItemId}}),a=variant.attributes;
  const material={...master,data:{...master.data,variantId:variant.id,variantRevision:variant.revision,itemOwnerOrgId:a.owner.id,itemOwnerSnapshot:a.owner,itemTypeId:null,itemAttributeSnapshot:{type:null},color:null,details:{}}};
  const form=expenseEditorForm(await loadExpenseEditorSource(db,org,'request',String(doc.id)));
  const input=expenseCodeCorrectionInput(form,doc.items[0].id,correctedCode.id,randomUUID(),{entryId:original.id,revision:ledgerEntryRevision(original)},material);
  input.payload.items[0].quantity='20';input.payload.items[0].unitPrice='5';
  const result=await requestChangeApproval(db,org,actor.id,{...input,clientKey:randomUUID(),reason:'Link the selected carton item'});assert.equal(result.status,'APPROVED');
  const cost=await db.partnerTransactionCost.findUnique({where:{id:doc.items[0].id}});
  assert.equal(cost.materialItemSnapshot.variantId,variant.id);assert.equal(cost.unitId,unit.id);assert.equal(String(cost.quantity),'20');assert.equal(String(cost.unitPrice),'5');assert.equal(String(cost.amount),'100');assert.equal(String(cost.vatRate),'0');
  const replacement=await db.bankLedgerEntry.findFirst({where:{orgId:org,voidedAt:null}});assert.equal(replacement.revisesEntryId,original.id);assert.equal(String(replacement.amount),'100');assert.deepEqual(replacement.expenseComparison,original.expenseComparison);
  const audit=await db.changeApprovalRequest.findUnique({where:{id:result.id}});assert.equal(audit.beforeSnapshot.costs[0].materialItemId??null,null);assert.equal(audit.beforeSnapshot.costs[0].unitId,oldUnit?.id??null);
  const latest=expenseEditorForm(await loadExpenseEditorSource(db,org,'request',String(doc.id)));
  for(const patch of [{quantity:'11'},{unitId:unit.id+999},{materialVariantId:'forged-variant'},{itemOwnerOrgId:s.other.id}]){
   const invalid={...latest,clientKey:randomUUID(),items:latest.items.map(line=>({...line,...patch}))};
   await assert.rejects(requestChangeApproval(db,org,actor.id,{menu:'EXPENSE',operation:'UPDATE',sourceKind:'request',sourceId:String(doc.id),revision:latest.revision,payload:invalid,reason:'Invalid correction',clientKey:randomUUID()}));
  }
  assert.equal(await db.bankLedgerEntry.count({where:{orgId:org}}),2);
 }finally{await f.close();}
});

const {assertPaidExpenseCorrection}=require('../backend/dist/services/paidExpenseCorrection');
function amountFixture(currency='USD'){
 const costs=[1,2].map(id=>({id:String(id),transactionCodeId:1,currency,amount:'100',quantity:'1',unitPrice:'100',vatRate:'0',details:{}}));
 const source={document:{orgId:1},costs};
 const body={items:costs.map(c=>({...c,itemId:c.id}))};
 const allocations=[{expenseItemId:'1',amount:'40'},{expenseItemId:'2',amount:'60'}];
 return {source,body,db:{bankLedgerEvidenceAllocation:{findMany:async()=>allocations}}};
}
test('paid edits preserve per-currency totals, rounded VAT and each partial allocation',async()=>{
 const {source,body,db}=amountFixture();
 body.items[0]={...body.items[0],quantity:'2',unitPrice:'25',vatRate:'20'};
 body.items[1]={...body.items[1],quantity:'2',unitPrice:'70'};
 await assertPaidExpenseCorrection(source,body,db);
 body.items[0].unitPrice='24';await assert.rejects(assertPaidExpenseCorrection(source,body,db),/PAID_EXPENSE_CORRECTION_ONLY/);
 body.items[0]={...body.items[0],quantity:'1',unitPrice:'30',vatRate:'0'};body.items[1].unitPrice='85';
 await assert.rejects(assertPaidExpenseCorrection(source,body,db),/PAID_EXPENSE_CORRECTION_MISMATCH/);
 body.items[0]={...body.items[0],unitPrice:'100',currency:'VND'};body.items[1].unitPrice='50';
 await assert.rejects(assertPaidExpenseCorrection(source,body,db),/PAID_EXPENSE_CORRECTION_ONLY/);
 const vnd=amountFixture('VND');vnd.body.items[0]={...vnd.body.items[0],quantity:'1',unitPrice:'90.9091',vatRate:'10'};
 await assertPaidExpenseCorrection(vnd.source,vnd.body,vnd.db);
});
