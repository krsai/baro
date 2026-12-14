import {withDocumentNumbers} from './helpers/document-number-fixture.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { loadExpenseEditorSource, expenseEditorForm, saveExpenseEditor, registerExpenseEditorRoutes } = require('../backend/dist/services/expenseRequestEditor.js');

test('editor restores multiple process references as one monetary line, including inactive historical references',()=>{
 const processes=[{id:50,processName:'Sew',isActive:false},{id:51,processName:'Finish',isActive:true}];
 const cost={id:'sewing-cost',linkTarget:'STYLE',workOrderId:30,styleId:40,styleProcessId:null,quantity:2,unitPrice:'100',amount:'200',transactionDate:'2026-10-29',partnerOrgId:11,style:{id:40,name:'Shirt'},workOrder:{id:30},processLinks:processes.map(styleProcess=>({styleProcessId:styleProcess.id,styleProcess}))};
 const form=expenseEditorForm({kind:'cost',id:cost.id,document:null,record:null,costs:[cost]});
 assert.equal(form.items.length,1);assert.equal(form.items[0].unitPrice,'100');assert.equal(form.items[0].quantity,'2');
 assert.deepEqual(form.items[0].styleProcessIds,[50,51]);assert.deepEqual(form.items[0].preservedReferences.style.styleProcesses,processes);
 assert.equal(form.items[0].productionLinked,false);assert.equal(form.items[0].enabled.process,true);
});

function harness() {
  let state = { references:[], documents: [], costs: [], audits: [], extraLogs: [], records: [
    { id: 78, orgId: 1, workLogId: 77, outsourcingPartnerId: 11, quantity: 170, outsourceUnitPrice: '3000', styleId: 40, styleProcessId: 50, assignmentPlanId: 60, createdByEmployeeId: 21 },
    { id: 79, orgId: 1, workLogId: 77, outsourcingPartnerId: 12, quantity: 850, outsourceUnitPrice: '3000', styleId: 40, styleProcessId: 50, assignmentPlanId: 60, createdByEmployeeId: 22 },
  ], log: { id: 77, displayDate: '2026-07-31', coverageStartDate: '2026-07-01', coverageEndDate: '2026-07-31' },
    plan: { id: 60, orgId: 1, styleId: 40, workOrderId: 30, factoryId: 1, isCompleted: false }, finalLocked: false, payrollLocked: false };
  const client = s => {
    const order = () => ({ id: 30, orderNumber: 'L17-1', invoiceFinalLockedAt: s.finalLocked ? new Date() : null });
    const record = r => r && ({ ...r, workLog: r.workLogId===77?s.log:s.extraLogs.find(log=>log.id===r.workLogId), style: { id: 40, name: 'Shirt', code: 'AM02058' }, styleProcess: { id: 50, processName: 'Buttonhole' }, outsourcingPartner: { id: r.outsourcingPartnerId, name: 'Vendor' }, assignmentPlan: { ...s.plan, workOrder: order() } });
    const cost = r => r && ({ ...r, referenceLinks:s.references.filter(ref=>ref.costId===r.id), outsourcedWorkRecord: record(s.records.find(x=>x.id===r.outsourcedWorkRecordId)), workOrder: r.workOrderId ? order() : null, partner: { id: r.partnerOrgId, name: 'Vendor' } });
    const document = r => r && ({ ...r,...(s.schedules?{paymentSchedule:s.schedules.filter(row=>row.requestId===r.id&&row.active)}:{}), partner: { id: r.partnerOrgId, name: 'Vendor' }, createdByEmployee: { id: r.createdByEmployeeId, name: 'Author' }, items: s.costs.filter(x=>x.expenseRequestId===r.id).sort((a,b)=>a.expenseRequestLine-b.expenseRequestLine).map(cost) });
    const matches = (r,w) => Object.entries(w).every(([k,v])=>r[k]===v);
    return withDocumentNumbers({expensePaymentSchedule:{findFirst:async()=>null,findUnique:async({where})=>(s.schedules||[]).find(row=>row.id===where.id)||null,updateMany:async({where,data:patch})=>{for(const row of s.schedules||[])if(row.orgId===where.orgId&&row.requestId===where.requestId&&row.active)Object.assign(row,patch);},update:async({where,data:patch})=>Object.assign(s.schedules.find(row=>row.id===where.id),patch),create:async({data:row})=>{(s.schedules||=[]).push(row);return row;}},bankLedgerEvidenceAllocation:{findFirst:async()=>null},
      evidenceAttachment: {findFirst:async({where})=>where.id==='11111111-1111-4111-8111-111111111111'&&where.orgId===1&&where.status==='READY'&&where.purpose==='EXPENSE'?{id:where.id,originalFileName:'supplier.pdf'}:null},
      expenseCodeLinkPolicy:{findUnique:async({where})=>({target:where.orgId_baseId.baseId===2?'PROCESS':'NONE',auditId:null})},
      organizationBankAccount: {findFirst:async()=>({id:"test-bank"})},
      employee: {findFirst:async({where})=>({id:where.id,orgId:where.orgId,status:'ACTIVE',orgRole:'ACCOUNTANT',gradeId:1,grade:{code:'CL2',isActive:true,set:{isActive:true}}})},
      factory: { findMany: async()=>[{id:1,managementStartDate:'2026-04-01'}], findFirst: async()=>({id:1,managementStartDate:'2026-04-01'}) },
      systemSetting: {findUnique:async({where})=>where.key.startsWith('EXPENSE_APPROVAL_POLICY:')?{value:{limits:{VND:{senior:'20000000',lead:'100000000'},USD:{senior:'1000',lead:'5000'},KRW:{senior:'1000000',lead:'5000000'}},seniorGradeId:1,leadGradeId:2}}:null},
      expenseRequestAudit: {findFirst:async({where})=>s.audits.find(row=>row.orgId===where.orgId&&row.requestId===where.requestId&&row.version===where.version)||null,findMany:async({where,take})=>s.audits.filter(a=>a.orgId===where.orgId&&a.requestId===where.requestId&&(!where.version||a.version<where.version.lt)).sort((a,b)=>b.version-a.version).slice(0,take), findUnique: async({where})=>s.audits.find(x=>x.orgId===where.orgId_clientKey.orgId&&x.clientKey===where.orgId_clientKey.clientKey) || null, create: async({data})=>{s.audits.push(structuredClone(data));return data;} },
      expenseRequest: {
        findFirst: async({where})=>document(s.documents.find(r=>matches(r,where))),
        create: async({data})=>{const row={id:s.documents.length+1,version:1,...data};s.documents.push(row);return row;},
        update: async({where,data})=>{const row=s.documents.find(r=>r.id===where.id);return Object.assign(row,{...data,version:row.version+(data.version?.increment||0)});},
      },
      expenseItemReference:{deleteMany:async({where})=>{s.references=s.references.filter(ref=>ref.costId!==where.costId||ref.orgId!==where.orgId);},createMany:async({data})=>{s.references.push(...data);}},
      partnerTransactionCost: {
        findMany:async({where})=>s.costs.filter(row=>matches(row,where)),
        findUnique:async({where})=>cost(s.costs.find(row=>row.id===where.id)),
        findFirst: async({where})=>cost(s.costs.find(r=>matches(r,where))),
        create: async({data})=>{const row={id:`cost-${s.costs.length+1}`,...JSON.parse(JSON.stringify(data))};s.costs.push(row);return cost(row);},
        update: async({where,data})=>cost(Object.assign(s.costs.find(r=>r.id===where.id),JSON.parse(JSON.stringify(data)))),
        updateMany: async({where,data})=>{s.costs.filter(r=>matches(r,where)).forEach(r=>Object.assign(r,data));},
        delete: async({where})=>{s.costs=s.costs.filter(r=>r.id!==where.id);},
      },
      outsourcedWorkRecord: { findFirst: async({where})=>record(s.records.find(r=>matches(r,where))), update: async({where,data})=>Object.assign(s.records.find(r=>r.id===where.id),JSON.parse(JSON.stringify(data))),
        create:async({data})=>{const row={id:Math.max(...s.records.map(r=>r.id))+1,...JSON.parse(JSON.stringify(data))};s.records.push(row);return row;} },
      workLog: {create:async({data})=>{const row={id:100+s.extraLogs.length,...data};s.extraLogs.push(row);return row;}},
      transactionCode: { findFirst: async({where})=>({id:where.id,isActive:true,baseId:where.id===8?2:1,serviceTypeId:4,taxTreatmentId:3,vatEnabled:false,taxTreatment:{code:'EXEMPT',suffix:'E'},serviceType:{id:4},
        base:{isActive:true,code:'BTH',expenseType:{isActive:true},variants:[{id:2,taxTreatmentId:3,isActive:true,isEnabled:true}],entryMode:where.id===8?'PROCESS':'LOGISTICS',orderInput:'OPTIONAL',styleInput:'OPTIONAL',processInput:'OPTIONAL',requiredFields:[]}}) },
      organization: { findFirst: async()=>({id:11,name:'Vendor'}),findUnique:async()=>({id:11,name:'Vendor'}) },
      workOrder: {findMany:async()=>[order()], findFirst: async({where})=>where.invoiceFinalLockedAt ? (s.finalLocked?order():null) : order() },
      styleProcess: { findFirst: async()=>({id:50}) },
      workOrderItem: { findFirst: async()=>({id:1}) },
      assignmentPlan: { findFirst: async()=>s.plan,findMany:async()=>[{...s.plan,id:61,isCompleted:false,ctReviewRequired:false,assignmentCtSnapshot:{processes:[{styleProcessId:50}]},assignmentStSnapshot:{processes:[{styleProcessId:50}]}}] },
      payrollSnapshot: { findFirst: async()=>s.payrollLocked?{id:1}:null },
      $queryRaw: async()=>[], $queryRawUnsafe: async()=>[],
    },s);
  };
  return { state:()=>state, client:()=>client(state), change:patch=>Object.assign(state,patch), source:()=>loadExpenseEditorSource(client(state),1,'legacy','78'),
    save:async(body,kind='legacy',id='78',org=1,actorId=20,approvedChange)=>{const draft=structuredClone(state);const result=await saveExpenseEditor(client(draft),org,actorId,kind,id,body,undefined,approvedChange);state=draft;return result;} };
}
async function input(db) {
  const form=expenseEditorForm(await db.source());
  return {...form,scheduledPaymentDate:'2026-12-15',remark:'July buttonhole cost',clientKey:'edit-command-001',items:form.items.map(item=>({...item,details:{...item.details,reference:'REF-001'},transactionCodeId:8}))};
}

test('installments survive editor reload and approved edits without changing the expense or production identities',async()=>{
 const db=harness(),body=await input(db);
 const {calculateRequestAmounts}=require('../backend/dist/services/transactionRequest.js');
 const item=body.items[0],total=calculateRequestAmounts(item.unitPrice,item.quantity,item.currency,item.vatRate).amount;
 item.paymentSchedule=[{id:'advance-edit-001',label:'Advance',scheduledDate:'2026-11-30',currency:item.currency,amount:'1'},{id:'balance-edit-001',label:'Balance',scheduledDate:'2026-12-10',currency:item.currency,amount:total.sub(1).toFixed(0)}];
 await db.save(body);
 const form=structuredClone(expenseEditorForm(await loadExpenseEditorSource(db.client(),1,'request','1')));
 assert.equal(form.items[0].paymentSchedule.length,2);
 const costId=form.items[0].itemId,recordId=form.items[0].sourceRecordId;
 form.items[0].paymentSchedule[1].scheduledDate='2026-12-11';
 await db.save({...form,clientKey:'schedule-edit-002'},'request','1');
 const after=structuredClone(expenseEditorForm(await loadExpenseEditorSource(db.client(),1,'request','1')));
 assert.equal(after.items[0].itemId,costId);assert.equal(after.items[0].sourceRecordId,recordId);
 assert.equal(after.items[0].paymentSchedule[1].scheduledDate,'2026-12-11');
 assert.equal(db.state().audits.at(-1).beforeSnapshot.document.paymentSchedule[1].scheduledDate,'2026-12-10');
 const before=structuredClone(db.state());
 const invalid={...after,clientKey:'schedule-invalid-003',items:after.items.map(row=>({...row,paymentSchedule:row.paymentSchedule.map((schedule,index)=>({...schedule,amount:index?'1':schedule.amount}))}))};
 await assert.rejects(db.save(invalid,'request','1'),/TOTAL_MISMATCH/);assert.deepEqual(db.state(),before);
});

test('another employee edits a draft without replacing its author and records an immutable before/after version',async()=>{
 const db=harness();await db.save(await input(db));
 const original=structuredClone(db.state().audits[0]);
 const form=expenseEditorForm(await loadExpenseEditorSource(db.client(),1,'request','1'));
 const body={...form,clientKey:'other-editor-001',remark:'Changed by another employee',createdByEmployeeId:22,items:form.items.map(item=>({...item,quantity:'171'}))};
 const approvedChange={ids:[],policy:{drafterId:22,changeRequestId:'change-001'}};
 await db.save(body,'request','1',1,22,approvedChange);
 const doc=db.state().documents[0],audit=db.state().audits.at(-1);
 assert.equal(doc.createdByEmployeeId,20);assert.equal(doc.updatedByEmployeeId,22);
 assert.equal(audit.actorId,22);assert.equal(audit.action,'UPDATE');assert.equal(audit.version,2);
 assert.equal(audit.beforeSnapshot.document.createdByEmployeeId,20);assert.equal(audit.afterSnapshot.document.createdByEmployeeId,20);
 assert.equal(audit.beforeSnapshot.costs[0].quantity,'170');assert.equal(audit.afterSnapshot.costs[0].quantity,'171');
 assert.equal(audit.afterSnapshot.document.remark,body.remark);assert.equal(audit.afterSnapshot.approvalPolicy.drafterId,20);
 assert.deepEqual(db.state().audits[0],original);
 await db.save(body,'request','1',1,22,approvedChange);assert.equal(db.state().audits.length,2);
 const next=expenseEditorForm(await loadExpenseEditorSource(db.client(),1,'request','1'));
 const before=structuredClone(db.state());
 await assert.rejects(db.save({...next,clientKey:'forged-drafter-001',approvalSelection:{drafterEmployeeId:22}},'request','1',1,22,approvedChange),/EXPENSE_DRAFTER_FIXED/);
 assert.deepEqual(db.state(),before);
});
test('a legacy file path on a new expense row is rejected and rolls back every item',async()=>{
 const db=harness(),body=await input(db),before=structuredClone(db.state());
 body.items.push({transactionCodeId:7,currency:'USD',description:'Legacy evidence injection',quantity:'2',unitPrice:'1.25',vatRate:'0',details:{evidenceFile:'legacy-evidence.pdf'}});
 await assert.rejects(db.save(body),/LEGACY_EVIDENCE_READ_ONLY/);
 assert.deepEqual(db.state(),before);
});

test('retired history route stays absent and direct edits still require change approval',async()=>{
 const handlers=new Map(),app={get:(p,fn)=>handlers.set('GET '+p,fn),put:(p,fn)=>handlers.set('PUT '+p,fn),post:()=>{}};
 registerExpenseEditorRoutes(app,{}, {requireOrgRole:async()=>({organization:{id:1}}),actorId:()=>20});
 assert.equal(handlers.has('GET /expense-request-editor/:kind/:id/history'),false);
 const res={status(n){this.code=n;return this},json(v){this.value=v;return this}};
 await handlers.get('PUT /expense-request-editor/:kind/:id')({},res);assert.equal(res.code,409);assert.equal(res.value.error,'CHANGE_APPROVAL_REQUIRED');
});

test('historical editor loads only the selected source FK and never guesses its missing code/tax',async()=>{
  const db=harness(), form=expenseEditorForm(await db.source());
  assert.equal(form.items.length,1);assert.equal(form.items[0].sourceRecordId,78);assert.equal(form.items[0].transactionCodeId,'');
  assert.equal(form.items[0].unitPrice,'3000');assert.equal(form.items[0].quantity,'170');assert.equal(form.partnerOrgId,11);
  assert.equal(form.items[0].preservedReferences.plan.id,60);assert.equal(db.state().documents.length,0);
});
test('editor GET restores the confirmed document approval selection from its current-version audit',async()=>{
 const db=harness();await db.save({...await input(db),approvalSelection:{}});
 const client=db.client(),handlers=new Map();
 client.companyPartnerLink={findMany:async()=>[]};client.companyIdentityLink={findMany:async()=>[]};
 const findDocument=client.expenseRequest.findFirst;
 client.expenseRequest.findFirst=async args=>{
  assert.equal(args.include.partner.select.code,true);
  const document=await findDocument(args);return {...document,partner:{...document.partner,code:'VNDR'}};
 };
 client.expenseRequestAudit.findFirst=async({where})=>db.state().audits.find(row=>row.orgId===where.orgId&&row.requestId===where.requestId&&row.version===where.version);
 registerExpenseEditorRoutes({get:(p,fn)=>handlers.set(p,fn),put:()=>{},post:()=>{}},client,{requireOrgRole:async()=>({organization:{id:1}}),actorId:()=>20});
 let loaded;await handlers.get('/expense-request-editor/:kind/:id')({params:{kind:'request',id:'1'}},{json:value=>{loaded=value;}});
 assert.deepEqual(loaded.approvalSelection,{});assert.equal(loaded.createdByEmployee.id,20);assert.equal(loaded.partner.code,'VNDR');
 const before=structuredClone(db.state());
 await handlers.get('/expense-request-editor/:kind/:id')({params:{kind:'request',id:'1'},query:{view:'source'}},{json:value=>{loaded=value;}});
 assert.equal(loaded.document.id,1);assert.equal(loaded.document.partner.code,'VNDR');
 assert.deepEqual(loaded.costs,loaded.document.items);assert.ok(loaded.costs.length);
 assert.ok(loaded.costs[0].amount!=null);assert.ok(loaded.costs[0].subtotal!=null);
 assert.deepEqual(db.state(),before);
});
test('expense registration stores its number and later edits cannot replace the management identity',async()=>{
 const db=harness();const body={...await input(db),remark:'July expenses\nAdditional remark'};
 await assert.rejects(db.save({...body,managementNumber:'PAY-2026-A'}),/DOCUMENT_NUMBER_AUTOMATIC/);
 await db.save(body);
 const loaded=expenseEditorForm(await db.source());assert.equal(loaded.managementNumber,'EXP-2026-000001');assert.equal(loaded.remark,body.remark);
 await assert.rejects(db.save({...loaded,clientKey:'date-change-001',requestDate:'2026-10-30'}),/EXPENSE_REQUEST_DATE_LOCKED/);
 await assert.rejects(db.save({...loaded,clientKey:'number-change-001',managementNumber:'REPLACED'}),/DOCUMENT_NUMBER_LOCKED/);
 assert.equal(db.state().documents[0].managementNumber,'EXP-2026-000001');
});
test('wrapping and editing legacy production preserves source IDs, original period, author and the other vendor',async()=>{
  const db=harness(), body=await input(db), before=structuredClone(db.state());
  const result=await db.save(body);assert.equal(result.requestId,1);assert.deepEqual(result.assignmentPlanIds,[60]);
  assert.deepEqual(db.state().records,before.records);assert.deepEqual(db.state().log,before.log);
  assert.equal(db.state().costs[0].outsourcedWorkRecordId,78);assert.equal(db.state().documents[0].createdByEmployeeId,20);
  await db.save(body);assert.equal(db.state().documents.length,1);assert.equal(db.state().costs.length,1);assert.equal(db.state().audits.length,1);
  const next=expenseEditorForm(await db.source());next.clientKey='edit-command-002';next.items[0].quantity='171';
  await db.save(next);assert.equal(db.state().costs[0].id,'cost-1');assert.equal(db.state().records[0].id,78);assert.equal(db.state().records[0].quantity,171);
  assert.equal(db.state().records[0].createdByEmployeeId,21);assert.equal(db.state().records[0].updatedByEmployeeId,20);
  assert.deepEqual(db.state().records[1],before.records[1]);assert.deepEqual(db.state().log,before.log);
  assert.equal(db.state().audits[1].beforeSnapshot.costs[0].quantity,'170');
});
test('stale edits, cross-tenant IDs, forged sources and invalid later rows leave no partial financial or production writes',async()=>{
  const db=harness(), body=await input(db), before=structuredClone(db.state());
  await assert.rejects(db.save({...body,revision:'old'}),/CHANGED/);
  await assert.rejects(db.save(body,'legacy','78',2),/NOT_FOUND/);
  await assert.rejects(db.save({...body,items:[{...body.items[0],sourceRecordId:79}]}),/LEGACY_SOURCE_REQUIRED/);
  await assert.rejects(db.save({...body,items:[{...body.items[0],quantity:'171'},{...body.items[0],sourceRecordId:null,unitPrice:'0'}]}),/INVALID_PRICE_OR_QUANTITY/);
  await assert.rejects(db.save({...body,items:[null]}),/INVALID_EXPENSE_REQUEST_HEADER/);
  assert.deepEqual(db.state(),before);
});
test('final invoice lock blocks all edits; completed production and confirmed payroll block production changes',async()=>{
  for(const policy of ['final','completed','payroll']) {
    const db=harness();if(policy==='final')db.change({finalLocked:true});if(policy==='completed')db.state().plan.isCompleted=true;if(policy==='payroll')db.change({payrollLocked:true});
    const body=await input(db);body.items[0].quantity='171';const before=structuredClone(db.state());
    await assert.rejects(db.save(body),policy==='final'?/ORDER_FINALLY_LOCKED/:policy==='completed'?/PRODUCTION_COMPLETED/:/PAYROLL_LOCKED/);
    assert.deepEqual(db.state(),before);
  }
});
test('document and standalone-cost entry points resolve the saved form; item edits and removal preserve business identities',async()=>{
  const db=harness(), body=await input(db);
  body.evidenceFiles=[{path:'/nas-evidence/11111111-1111-4111-8111-111111111111/supplier.pdf',reference:'REF-001'}];
  body.items.push({transactionCodeId:7,currency:'USD',description:'Additional expense',quantity:'2',unitPrice:'1.25',vatRate:'0',details:{reference:'REF-001'}});
  await db.save(body);
  const form=expenseEditorForm(await db.source());assert.equal(form.items.length,2);assert.equal(db.state().documents[0].currency,null);
  const firstId=form.items[0].itemId,secondId=form.items[1].itemId;
  form.clientKey='edit-command-002';form.items[1].unitPrice='2.50';delete form.evidenceFiles;
  await db.save(form,'cost',firstId);assert.equal(db.state().costs[1].id,secondId);assert.equal(db.state().costs[1].amount,'5');
  assert.deepEqual(db.state().documents[0].evidenceFiles,body.evidenceFiles,'an omitted attachment field preserves the document evidence during item edits');
  await assert.rejects(db.save({...form,remark:'Changed retry'},'cost',firstId),/RETRY_MISMATCH/);
  const next=expenseEditorForm(await db.source());next.clientKey='edit-command-003';next.items=next.items.slice(1);
  await db.save(next,'request','1');assert.equal(db.state().costs.length,1);assert.equal(db.state().costs[0].id,secondId);
  assert.equal(db.state().records.length,2);assert.equal(db.state().records[0].id,78);assert.equal(db.state().records[0].quantity,170);
  assert.equal(db.state().documents[0].id,1);assert.equal(db.state().documents[0].currency,'USD');
  assert.equal(db.state().audits.at(-1).beforeSnapshot.costs[0].id,firstId);
});
test('a legacy production source can select a general expense code without deleting or duplicating production',async()=>{
  const db=harness(),body=await input(db),before=structuredClone(db.state().records);
  body.items[0].transactionCodeId=7;
  await db.save(body);
  assert.equal(db.state().costs[0].transactionCodeId,7);assert.equal(db.state().costs[0].outsourcedWorkRecordId,78);
  assert.deepEqual(db.state().records,before);
});
test('a completed legacy process can acquire its first code and share one request with another new process',async()=>{
  const db=harness();db.state().plan.isCompleted=true;
  const before=structuredClone(db.state().records),body=await input(db);
  body.items.push({transactionCodeId:8,currency:'VND',description:'Second process',quantity:'200',unitPrice:'2500',vatRate:'0',workOrderId:30,styleId:40,styleProcessId:50,assignmentPlanId:61,details:{reference:'REF-001'}});
  const result=await db.save(body);
  assert.equal(result.requestId,1);assert.equal(db.state().documents.length,1);assert.equal(db.state().costs.length,2);
  assert.deepEqual(db.state().records.slice(0,2),before);assert.equal(db.state().records[2].id,80);assert.equal(db.state().records[2].assignmentPlanId,61);
  assert.equal(db.state().records[2].quantity,200);assert.equal(db.state().extraLogs.length,1);
  assert.deepEqual(db.state().costs.map(row=>row.expenseRequestId),[1,1]);assert.deepEqual(db.state().costs.map(row=>row.outsourcedWorkRecordId),[78,80]);
  await db.save(body);assert.equal(db.state().records.length,3);assert.equal(db.state().extraLogs.length,1);
});

test('new and ordinary edited requests require an explanatory remark and preserve all state on rejection',async()=>{for(const remark of [undefined,null,'',' \n\t ','x'.repeat(501)]){const db=harness(),body=await input(db),before=structuredClone(db.state());await assert.rejects(db.save({...body,remark}),/INVALID_EXPENSE_REMARK/);assert.deepEqual(db.state(),before);}});
