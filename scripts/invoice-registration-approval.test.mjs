import {paymentAccountsFields} from '../frontend/src/utils/invoicePaymentAccount.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createRequire} from 'node:module';
import {readFileSync} from 'node:fs';
import {changeApprovalFixture,seedChangeApproval} from './helpers/change-approval-fixture.mjs';
import {combineInvoiceSources} from '../frontend/src/utils/invoiceDraft.mjs';
const require=createRequire(import.meta.url);
const {saveInvoiceDraft}=require('../backend/dist/services/invoiceDraftStore');
const {invoiceEditRevision}=require('../backend/dist/services/invoiceEdit');
const {requestChangeApproval,decideChangeApproval,previewChangeApproval}=require('../backend/dist/services/changeApprovals');
const {saveApprovalActionBatch}=require('../backend/dist/services/approvalActions');
const {approvalReviewDetail}=require('../backend/dist/services/approvalReview');
const {registerInvoiceDraftRoutes}=require('../backend/dist/routes/invoiceDraft.routes');
const {invoiceWorkflowIndex,invoiceWorkflowPendingRows,invoiceDraftReview}=require('../backend/dist/services/invoiceFinancialWorkflow');

test('legacy invoice issue/update HTTP handlers cannot bypass approval',async()=>{
 const routes=new Map(),app=Object.fromEntries(['get','post','put','delete'].map(method=>[method,(path,handler)=>routes.set(method+' '+path,handler)]));
 registerInvoiceDraftRoutes(app,{db:new Proxy({},{get(){throw Error('Direct invoice write attempted');}}),requireAccess:async()=>({organization:{id:1}}),actor:()=> 'actor'});
 for(const path of ['post /invoices/drafts/:id/issue','put /invoices/issued/:id']){
  const response={status(code){this.code=code;return this;},json(body){this.body=body;return this;}};
  await routes.get(path)({params:{id:'invoice'},body:{}},response);assert.equal(response.code,409);assert.equal(response.body.error,'INVOICE_APPROVAL_REQUIRED');
 }
});

test('invoice registration and edits require approval, preserve issued snapshots until approval, and retry atomically',async()=>{
 const f=await changeApprovalFixture({registration:true}),db=f.db;
 try{
  const s=await seedChangeApproval(db),org=s.company.id,drafter=s.people.junior.id,approver=s.people.senior.id;
  for(const operation of ['CREATE','UPDATE'])await saveApprovalActionBatch(db,org,s.people.admin.id,[{menu:'INVOICE',operation,settings:{revision:0,kind:'EXPENSE',limits:s.config.limits,drafterScope:{role:'ACCOUNTANT',gradeId:null},rules:[{id:'invoice',name:'Invoice',drafterRole:'ALL',currency:'USD',min:'0',max:null,stages:[{role:'ACCOUNTANT',gradeId:s.people.senior.gradeId,gradeMatch:'EXACT'}]}]}}]);
  const body={clientKey:randomUUID(),documentKind:'GENERAL',buyerOrgId:s.vendor.id,orders:[],basis:null,currency:'USD',fields:{number:'',date:'2026-12-06',expectedCollectionDate:'2026-12-20',seller:{name:'Seller'},buyer:{name:'Buyer'},notes:'Original'},lines:[{key:randomUUID(),transactionCodeId:s.code.id,description:'Original item',quantity:'2',unitPrice:'10',vatRate:'0',unit:'pcs'}],percentages:{},settlements:{}};
  const draft=await saveInvoiceDraft(db,org,'junior@example.test',body);
  const index=options=>invoiceWorkflowIndex(db,org,{page:0,...options});
  assert.deepEqual((await index({origin:'GENERAL'})).map(row=>[row.id,row.status]),[[draft.id,'DRAFT']]);
  const input={clientKey:randomUUID(),menu:'INVOICE',operation:'CREATE',reason:'Issue customer invoice',sourceKind:'invoiceDraft',sourceId:draft.id,payload:{draftRevision:draft.revision}};
  const before=await db.invoice.count();
  const preview=await previewChangeApproval(db,org,drafter,input);assert.equal(preview.preview.complete,true);assert.equal(await db.invoice.count(),before);
  assert.equal(preview.source.snapshot.proposedInvoice.total,'20');
  const request=await requestChangeApproval(db,org,drafter,input);assert.equal(request.status,'PENDING');assert.equal(await db.invoice.count(),before);
  const pendingRows=await invoiceWorkflowPendingRows(db,org,await index({status:'PENDING'}));
  assert.equal(pendingRows[0].id,draft.id);assert.equal(pendingRows[0].currencyTotals[0].total,'20');
  assert.equal((await invoiceDraftReview(db,org,draft.id)).invoice.snapshot.total,'20');
  const listRoutes=new Map(),listApp=Object.fromEntries(['get','post','put','delete'].map(method=>[method,(path,handler)=>listRoutes.set(method+' '+path,handler)]));
  registerInvoiceDraftRoutes(listApp,{db,requireAccess:async()=>({organization:{id:org,name:'Seller'}})});
  let listBody;await listRoutes.get('get /invoices/issued')({query:{includeDrafts:'1',status:'PENDING'}},{setHeader(){},json(body){listBody=body;return this;}});
  assert.equal(listBody.rows.length,1);assert.equal(listBody.rows[0].id,draft.id);assert.equal(listBody.rows[0].receivedAmount,null);
  await assert.rejects(invoiceDraftReview(db,s.other.id,draft.id),/INVOICE_DRAFT_NOT_FOUND/);
  const detail=await approvalReviewDetail(db,org,approver,'CHANGE_APPROVAL',request.id);assert.equal(detail.before.invoice.snapshot.total,'20');
  assert.equal((await requestChangeApproval(db,org,drafter,input)).id,request.id);
  await assert.rejects(previewChangeApproval(db,s.other.id,drafter,input));
  await assert.rejects(decideChangeApproval(db,org,drafter,request.id,{decision:'APPROVED'}),/CHANGE_APPROVER_REQUIRED/);
  const approved=await decideChangeApproval(db,org,approver,request.id,{decision:'APPROVED'});
  assert.equal(approved.status,'APPROVED');assert.equal(await db.invoice.count(),before+1);
  assert.deepEqual((await index({origin:'GENERAL'})).map(row=>[row.id,row.kind]),[[approved.result.id,'ISSUED']]);
  await assert.rejects(invoiceDraftReview(db,org,draft.id),/INVOICE_DRAFT_NOT_FOUND/);
  const invoice=await db.invoice.findUnique({where:{id:approved.result.id},include:{cashScheduleEvents:{orderBy:{revision:'desc'},take:1}}});
  assert.equal(invoice.snapshot.total,'20');
  const edit={...body,clientKey:randomUUID(),editRevision:invoiceEditRevision(invoice),fields:{...body.fields,number:invoice.invoiceNumber,notes:'Corrected'},lines:body.lines.map(row=>({...row,unitPrice:'15'}))};
  const update={clientKey:randomUUID(),menu:'INVOICE',operation:'UPDATE',sourceKind:'invoice',sourceId:invoice.id,reason:'Correct price',payload:edit};
  const change=await requestChangeApproval(db,org,drafter,update);assert.equal(change.status,'PENDING');
  const review=await approvalReviewDetail(db,org,approver,'CHANGE_APPROVAL',change.id);assert.equal(review.before.invoice.snapshot.total,'20');assert.equal(review.after.invoice.snapshot.total,'30');
  assert.equal((await db.invoice.findUnique({where:{id:invoice.id}})).snapshot.total,'20');
  await decideChangeApproval(db,org,approver,change.id,{decision:'REJECTED',reason:'Review'});
  assert.equal((await db.invoice.findUnique({where:{id:invoice.id}})).snapshot.total,'20');
  const next=await requestChangeApproval(db,org,drafter,{...update,clientKey:randomUUID()});
  await decideChangeApproval(db,org,approver,next.id,{decision:'APPROVED'});
  const changed=await db.invoice.findUnique({where:{id:invoice.id}});assert.equal(changed.snapshot.total,'30');assert.equal(changed.invoiceNumber,invoice.invoiceNumber);
  assert.equal((await db.$queryRawUnsafe('SELECT count(*)::int AS count FROM "InvoiceEditEvent" WHERE "invoiceId"=$1',invoice.id))[0].count,1);
  const authorized={...update,reason:'',clientKey:randomUUID(),payload:{...edit,clientKey:randomUUID(),editRevision:invoiceEditRevision(changed),lines:edit.lines.map(line=>({...line,unitPrice:'16'}))}};
  const selfIssued=await requestChangeApproval(db,org,approver,authorized);
  assert.equal(selfIssued.status,'APPROVED');
  assert.equal(selfIssued.policy.exemptionReason,'FINAL_DRAFTER');
  assert.equal((await db.invoice.findUnique({where:{id:invoice.id}})).snapshot.total,'32');
  // Approval is tied to the exact saved draft revision, not the latest draft.
  const d2=await saveInvoiceDraft(db,org,'junior@example.test',{...body,clientKey:randomUUID()});
  const pending=await requestChangeApproval(db,org,drafter,{...input,clientKey:randomUUID(),sourceId:d2.id,payload:{draftRevision:d2.revision}});
  await saveInvoiceDraft(db,org,'junior@example.test',{...body,clientKey:d2.clientKey,revision:d2.revision,fields:{...body.fields,notes:'Changed while pending'}},d2.id);
  await assert.rejects(decideChangeApproval(db,org,approver,pending.id,{decision:'APPROVED'}),/STALE_EDIT|SOURCE_CHANGED/);
  assert.equal((await db.changeApprovalRequest.findUnique({where:{id:pending.id}})).status,'PENDING');
  // The same approval path calculates order invoices and preserves their real FKs.
  await db.transactionCodeBase.update({where:{id:s.code.baseId},data:{code:'CMT'}});
  const work=await db.workOrder.create({data:{orgId:org,orderId:randomUUID(),orderNumber:'APPROVAL-ORDER',sellerOrgId:org,buyerOrgId:s.vendor.id,workOrderItems:{create:{totalQuantity:10}}},include:{workOrderItems:true,buyerOrg:true,sellerOrg:true}});
  const source=require('../backend/dist/services/invoiceSource').buildInvoiceSource(work,[],[],null),combined=combineInvoiceSources([JSON.parse(JSON.stringify(source))]);
  const orderBody={...body,fields:{...body.fields,...paymentAccountsFields([{...s.own,currencyCode:s.currency.code}])},clientKey:randomUUID(),documentKind:'ORDER',basis:'MANUFACTURING_SERVICE_PRICE',orders:combined.orders,lines:combined.lines.map(line=>({...line,quantity:'10',unitPriceOverride:'2'}))};
  const orderDraft=await saveInvoiceDraft(db,org,'junior@example.test',orderBody);
  const orderRequest=await requestChangeApproval(db,org,drafter,{...input,clientKey:randomUUID(),sourceId:orderDraft.id,payload:{draftRevision:orderDraft.revision}});
  const orderApproved=await decideChangeApproval(db,org,approver,orderRequest.id,{decision:'APPROVED'});
  const orderInvoice=await db.invoice.findUnique({where:{id:orderApproved.result.id}}),oldLine=await db.invoiceLine.findFirst({where:{invoiceId:orderInvoice.id}});
  const orderEdit=await requestChangeApproval(db,org,drafter,{...update,clientKey:randomUUID(),sourceId:orderInvoice.id,payload:{...orderBody,clientKey:randomUUID(),editRevision:invoiceEditRevision(orderInvoice),fields:{...orderBody.fields,number:orderInvoice.invoiceNumber},lines:orderBody.lines.map(line=>({...line,unitPriceOverride:'3'}))}});
  await decideChangeApproval(db,org,approver,orderEdit.id,{decision:'APPROVED'});
  assert.equal((await db.invoiceLine.findFirst({where:{invoiceId:orderInvoice.id}})).id,oldLine.id);
  assert.equal(String((await db.invoice.findUnique({where:{id:orderInvoice.id}})).total),'30');
  // Explicit no-approval rules still leave a complete request/application receipt.
  await saveApprovalActionBatch(db,org,s.people.admin.id,[{menu:'INVOICE',operation:'CREATE',settings:{revision:1,kind:'EXPENSE',limits:s.config.limits,drafterScope:{role:'ALL',gradeId:null},rules:[{id:'none',name:'None',drafterRole:'ALL',currency:'USD',min:'0',max:null,stages:[]}]}}]);
  const d3=await saveInvoiceDraft(db,org,'junior@example.test',{...body,clientKey:randomUUID()});
  const automatic=await requestChangeApproval(db,org,drafter,{...input,clientKey:randomUUID(),sourceId:d3.id,payload:{draftRevision:d3.revision}});
  assert.equal(automatic.status,'APPROVED');assert.ok(automatic.result.id);
  // CREATE now grants direct issuance while the separate UPDATE line still requires a senior.
  const original=await db.invoice.findUnique({where:{id:orderInvoice.id}});
  const reissue={...update,reason:'',sourceId:original.id,clientKey:randomUUID(),payload:{...orderBody,fields:original.snapshot.fields,editRevision:invoiceEditRevision(original),clientKey:randomUUID(),lines:orderBody.lines.map(line=>({...line,unitPriceOverride:'3.8'}))}};
  await db.organizationBankAccount.update({where:{id:s.own.id},data:{accountNumber:'DIFFERENT'}});
  await assert.rejects(previewChangeApproval(db,org,drafter,reissue),/INVOICE_BANK_ACCOUNT_CHANGED/);
  await db.organizationBankAccount.update({where:{id:s.own.id},data:{accountNumber:s.own.accountNumber}});
  const checked=await previewChangeApproval(db,org,drafter,reissue);
  assert.equal(checked.policy.noApprovalRequired,true);
  assert.equal(checked.policy.authorityOperation,'CREATE');
  const issuedAgain=await requestChangeApproval(db,org,drafter,reissue);
  assert.equal(issuedAgain.status,'APPROVED');
  assert.equal(issuedAgain.operation,'UPDATE');
  assert.equal((await requestChangeApproval(db,org,drafter,reissue)).id,issuedAgain.id);
  const revised=await db.invoice.findUnique({where:{id:original.id}});
  assert.equal(revised.snapshot.reissueNumber,2);
  assert.equal(revised.invoiceNumber,original.invoiceNumber);
  assert.equal(Number(revised.total),38);
  const keys=Array.from({length:32},()=>randomUUID());
  for(const clientKey of keys)await saveInvoiceDraft(db,org,'junior@example.test',{...body,clientKey,fields:{...body.fields,notes:'Page fixture'},lines:body.lines.map(row=>({...row,description:'PAGE-ONLY-ITEM'}))});
  const pageOne=await index({search:'PAGE-ONLY-ITEM'}),pageTwo=await index({search:'PAGE-ONLY-ITEM',page:1});
  assert.equal(pageOne.length,31);assert.equal(pageTwo.length,2);
  assert.equal(new Set([...pageOne.slice(0,30),...pageTwo].map(row=>row.id)).size,32);
  assert.deepEqual(await index({search:'PAGE-ONLY-ITEM',origin:'ORDER'}),[]);
  assert.deepEqual(await index({search:'PAGE-ONLY-ITEM',status:'ISSUED'}),[]);
  await f.pg.exec(readFileSync('backend/prisma/migrations/20261206010000_invoice_registration_approval/migration.sql','utf8'));
  await f.pg.exec(readFileSync('backend/prisma/migrations/20261223020000_invoice_reissue_authority/migration.sql','utf8'));
  assert.equal((await db.$queryRawUnsafe('SELECT baro_invoice_reissue_authority_ready() AS ready'))[0].ready,true);
  assert.equal((await db.$queryRawUnsafe('SELECT baro_invoice_registration_ready() AS ready'))[0].ready,true);
 }finally{await f.close();}
});
