import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {randomUUID} from 'node:crypto';
import {changeApprovalFixture,seedChangeApproval} from './helpers/change-approval-fixture.mjs';
const require=createRequire(import.meta.url);
const {approvalActionSettings,saveApprovalActionBatch}=require('../backend/dist/services/approvalActions');
const {previewChangeApproval,requestChangeApproval,decideChangeApproval}=require('../backend/dist/services/changeApprovals');
const body=s=>({clientKey:randomUUID(),customerId:s.vendor.id,mode:'SEA',service:'GENERAL',data:{incoterms:'FCA',cargoSchemaVersion:1,shipmentType:'FCL',outOfGauge:false,origin:'Factory',destination:'Buyer',cargo:'Garments',shipperId:s.vendor.id,shipperParty:{name:'Vendor'},consigneeParty:{name:'Buyer'},customerRole:'shipper',workScope:{start:'ORIGIN_DOOR',end:'DESTINATION_DOOR'},routeLocations:{ORIGIN_DOOR:'Factory',DESTINATION_DOOR:'Buyer'}}});
const input=(value,id,entry='FORWARDER')=>({clientKey:randomUUID(),menu:'SHIPPING',operation:id?'UPDATE':'CREATE',sourceKind:id?'shipping':'shippingDraft',sourceId:id||value.clientKey,...(id?{version:value.version,reason:'Correct transport details'}:{reason:'Book transport'}),payload:{entry,input:value}});
async function configure(db,s,operation,stages){const current=(await approvalActionSettings(db,s.company.id,'SHIPPING',operation)).value;return saveApprovalActionBatch(db,s.company.id,s.people.admin.id,[{menu:'SHIPPING',operation,settings:{revision:current.revision,drafterRoles:['ADMIN','ACCOUNTANT','OPERATOR'],drafterScope:{role:'ALL',gradeId:null},stages}}]);}

const {srRoutes,claimSr,finishSr,purgeSr}=require('../backend/dist/services/srAnalysis');
const {saveJobBill}=require('../backend/dist/services/freightJobs');
const containers=n=>[{size:'40',type:'HQ',count:String(n)}];
test('SR originals follow approval, retain their scope and bind once',async()=>{
 const f=await changeApprovalFixture();
 try{
  const db=f.db,s=await seedChangeApproval(db),org=s.company.id,author=s.people.junior.id,admin=s.people.admin.id;
  await configure(db,s,'CREATE',[{role:'ADMIN',gradeId:null,gradeMatch:'ANY'}]);
  const routes={};srRoutes((method,path,fn)=>routes[method]=fn,db);
  async function upload(kind,number){
   const {id}=await routes.post({orgId:org,actorId:author},{body:{fileName:kind+'.pdf',mime:'application/pdf',base64:Buffer.from('%PDF-1.7 '+number).toString('base64')}});
   const task=await claimSr(db,org);
   await finishSr(db,id,{leaseToken:task.leaseToken,result:{kind,number,cargo:'Garments',containers:containers(1)}},async()=>{});
   return {id,role:kind};
  }
  const staged=await routes.post({orgId:org,actorId:author},{body:{deferred:true,fileName:'later.xlsx',mime:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',base64:Buffer.from([80,75,3,4,1]).toString('base64')}});
  assert.equal(await claimSr(db,org),null);
  const later=input(body(s));later.payload.input.data.containers=containers(1);
  later.payload.srDocuments=[{id:staged.id,role:'HOUSE'}];
  const waiting=await requestChangeApproval(db,org,author,later);
  assert.equal((await db.$queryRawUnsafe('SELECT id FROM "LocalAiBillImport"')).length,0);
  const refs=[await upload('HOUSE','H-1'),await upload('MASTER','M-1'),await upload('PACKING','PL-1'),await upload('INVOICE','CI-1')];
  const proposal=()=>{const v=input(body(s));v.payload.input.data.containers=containers(1);v.payload.srDocuments=refs;return v;};
  await assert.rejects(previewChangeApproval(db,org,admin,proposal()),/SR_DOCUMENT/);
  const submission=proposal();
  const pending=await requestChangeApproval(db,org,author,submission);
  assert.equal(pending.status,'PENDING');
  await assert.rejects(requestChangeApproval(db,org,author,proposal()),/SR_DOCUMENT_DUPLICATE/);
  await db.$executeRawUnsafe(`UPDATE "SrAnalysis" SET "createdAt"=now()-interval '2 hours'`);
  await purgeSr(db);
  assert.equal((await db.$queryRawUnsafe('SELECT id FROM "FreightJob"')).length,0);
  const approved=await decideChangeApproval(db,org,admin,pending.id,{decision:'APPROVED'});
  const job=approved.result;
  const registered=(await decideChangeApproval(db,org,admin,waiting.id,{decision:'APPROVED'})).result;
  assert.ok(registered.number);
  const [queuedFile]=await db.$queryRawUnsafe('SELECT * FROM "LocalAiBillImport" WHERE id=$1',staged.id);
  assert.equal(queuedFile.jobId,registered.id);
  assert.equal(queuedFile.status,'PENDING');
  assert.equal(queuedFile.kind,'HOUSE');

  const bills=await db.$queryRawUnsafe('SELECT * FROM "FreightBill" WHERE "jobId"=$1 ORDER BY kind',job.id);
  assert.equal(bills.length,2);
  assert.equal(bills[0].masterId,bills[1].id);
  assert.equal(bills[0].data.sourceImportId,refs[0].id);
  assert.equal((await db.$queryRawUnsafe('SELECT kind FROM "FreightDocument" WHERE "jobId"=$1',job.id)).length,2);
  assert.equal((await requestChangeApproval(db,org,author,submission)).id,pending.id);
  const read=async()=> (await db.$queryRawUnsafe('SELECT * FROM "FreightJob" WHERE id=$1',job.id))[0];
  const {enqueueBillAnalysis,claimBillAnalysis,completeBillAnalysis,readBillAnalyses}=require('../backend/dist/services/localAiBills');
  const uploadId=randomUUID();
  await enqueueBillAnalysis(db,org,author,job.id,{id:uploadId,fileName:'extra.pdf',mime:'application/pdf',base64:Buffer.from('%PDF-1.7 extra').toString('base64'),kind:'HOUSE',masterId:bills[1].id,autoRegister:true});
  let task=await claimBillAnalysis(db,org);
  while(task&&(task.kind==='REFERENCE'||task.id==='bill:'+staged.id)){
   if(task.id==='bill:'+staged.id){
    await completeBillAnalysis(db,staged.id,{leaseToken:task.leaseToken,result:{number:'H-LATER',issuer:'',data:{cargo:'Goods'}}});
    task=await claimBillAnalysis(db,org);
    continue;
   }
   await completeBillAnalysis(db,task.id.slice(5),{leaseToken:task.leaseToken,errorCode:'BL_ANALYSIS_FAILED'});
   task=await claimBillAnalysis(db,org);
  }
  assert.equal(task.id,'bill:'+uploadId);
  const reviewed=await readBillAnalyses(db,org,author,registered.id);
  assert.equal(reviewed.rows.find(row=>row.id===staged.id).result.number,'H-LATER');
  await completeBillAnalysis(db,uploadId,{leaseToken:task.leaseToken,result:{number:'H-AI',issuer:'Issuer',data:{containers:containers(3)}}});
  const tracked=async()=> (await readBillAnalyses(db,org,author,job.id)).rows.some(x=>x.id===uploadId);
  assert.ok(await tracked());
  const revised=await read();
  assert.equal(revised.data.containerCount,'4');
  const exclude={exclude:true,jobVersion:revised.version,version:1};
  await assert.rejects(saveJobBill(db,org,author,job.id,{...exclude,jobVersion:0},uploadId,true),/FREIGHT_CHANGED/);
  await saveJobBill(db,org,author,job.id,exclude,uploadId,true);
  await saveJobBill(db,org,author,job.id,exclude,uploadId,true);
  assert.equal((await read()).data.containerCount,'1');
  assert.equal(await tracked(),false);
  assert.ok((await db.$queryRawUnsafe('SELECT base64 FROM "LocalAiBillImport" WHERE id=$1',uploadId))[0].base64);
  const extra=await saveJobBill(db,org,author,job.id,{id:randomUUID(),kind:'HOUSE',masterId:bills[1].id,number:'H-2',data:{containers:containers(2)}});
  assert.deepEqual((await read()).data.containers,containers(3));
  assert.equal((await read()).requestSnapshot.data.containerCount,'3');
  const edited=await saveJobBill(db,org,author,job.id,{...extra,data:{containers:containers(4)}},extra.id);
  assert.deepEqual((await read()).data.workDetails.containers,containers(5));
  await saveJobBill(db,org,author,job.id,edited,extra.id,true);
  assert.deepEqual((await read()).data.containers,containers(1));
  refs[0]=await upload('HOUSE','H-1');
  refs.splice(1);
  const info=await routes.get({orgId:org,actorId:author},{params:{id:refs[0].id}});
  assert.equal(info.match.id,job.id);
  const duplicateInvoice=await upload('INVOICE','CI-1');
  const notice=await routes.get({orgId:org,actorId:author},{params:{id:duplicateInvoice.id}});
  assert.equal(notice.match.id,job.id);
  await assert.rejects(requestChangeApproval(db,org,author,proposal()),/SR_DOCUMENT_DUPLICATE/);
  refs.splice(0,1,await upload('HOUSE','H-3'),await upload('MASTER','M-1'),duplicateInvoice);
  const other=await requestChangeApproval(db,org,author,proposal());
  const second=await decideChangeApproval(db,org,admin,other.id,{decision:'APPROVED'});
  const [otherHouse]=await db.$queryRawUnsafe('SELECT * FROM "FreightBill" WHERE "jobId"=$1',second.result.id);
  assert.equal(otherHouse.masterId,bills[1].id);
  await saveJobBill(db,org,author,second.result.id,{...otherHouse,masterId:null},otherHouse.id);
  const {changeJobMasterLink}=require('../backend/dist/services/freightMasterLinks');
  await changeJobMasterLink(db,org,author,second.result.id,bills[1].id,{version:second.result.version,requestId:randomUUID()},true);
  assert.equal((await readBillAnalyses(db,org,author,second.result.id)).rows.some(x=>x.kind==='MASTER'),false);
  assert.ok((await readBillAnalyses(db,org,author,job.id)).rows.some(x=>x.kind==='MASTER'));
  assert.equal((await db.$queryRawUnsafe(`SELECT id FROM "FreightBill" WHERE kind='MASTER'`)).length,1);
  const {jobDetail}=require('../backend/dist/services/freightJobs');
  const master=bills[1],house=bills[0];
  const removal=async b=>saveJobBill(db,org,author,job.id,{exclude:true,version:b.version,jobVersion:(await read()).version},b.id,true);
  await assert.rejects(removal(master),/FREIGHT_MASTER_HAS_HOUSES/);
  await removal(house);
  await removal(master);
  await removal(master);
  assert.equal((await jobDetail(db,org,author,job.id)).bills.length,0);
  await assert.rejects(saveJobBill(db,org,author,job.id,{...house,version:house.version+1},house.id),/FREIGHT_NOT_FOUND/);
  assert.equal((await db.$queryRawUnsafe('SELECT id FROM "FreightBill" WHERE id=$1 AND "deletedAt" IS NULL',house.id)).length,1);
 }finally{await f.close();}
});
test('customer documents bind on forwarder acceptance only',async()=>{
 const f=await changeApprovalFixture();try{
  const db=f.db,s=await seedChangeApproval(db),org=s.company.id,admin=s.people.admin.id,author=s.people.junior.id,forwarder=s.other.id;
  await db.organization.update({where:{id:org},data:{type:'MANUFACTURER'}});
  const set=await db.employeeGradeSet.create({data:{orgId:forwarder,code:'FORWARDER',name:'Forwarder grades'}});
  const grade=await db.employeeGrade.create({data:{orgId:forwarder,setId:set.id,code:'ADMIN',name:'Admin',nameKo:'Admin',nameEn:'Admin',nameVi:'Admin',sortOrder:1}});
  const operator=await db.employee.create({data:{orgId:forwarder,gradeId:grade.id,name:'Forwarder',orgRole:'ADMIN',status:'ACTIVE'}});
  await db.companyPartnerLink.create({data:{orgId:org,entityId:s.vendor.id,targetOrgId:forwarder,createdByEmployeeId:admin,matchMethod:'SELECTED'}});
  const local=await db.organization.create({data:{name:'Forwarder customer',type:'MATERIAL_SUPPLIER',ownerOrgId:forwarder}});
  await db.companyPartnerLink.create({data:{orgId:forwarder,entityId:local.id,targetOrgId:org,createdByEmployeeId:operator.id,matchMethod:'SELECTED'}});
  for(const op of ['CREATE','UPDATE'])await configure(db,s,op,[{role:'ADMIN',gradeId:null,gradeMatch:'ANY'}]);
  const value={clientKey:randomUUID(),forwarderOrgId:forwarder,mode:'ROAD',data:{origin:'Factory',destination:'Buyer',shipper:'Sender',consignee:'Buyer',cargo:'Garments',workScope:{start:'ORIGIN_DOOR',end:'DESTINATION_DOOR'}}};

  const routes={};srRoutes((method,path,fn)=>routes[method]=fn,db);
  const {id}=await routes.post({orgId:org,actorId:author},{body:{fileName:'h.pdf',mime:'application/pdf',base64:Buffer.from('%PDF-1.7 customer').toString('base64')}});
  const task=await claimSr(db,org);
  await finishSr(db,id,{leaseToken:task.leaseToken,result:{kind:'HOUSE',number:'CUSTOMER-HBL'}},async()=>{});
  const submission=input(value,null,'CUSTOMER');
  submission.payload.srDocuments=[{id,role:'HOUSE'}];
  const queued=await requestChangeApproval(db,org,author,submission);
  const {result:job}=await decideChangeApproval(db,org,admin,queued.id,{decision:'APPROVED'});
  assert.equal((await db.$queryRawUnsafe('SELECT id FROM "FreightBill"')).length,0);
  await db.$executeRawUnsafe(`UPDATE "SrAnalysis" SET "createdAt"=now()-interval '2 hours'`);
  await purgeSr(db);
  const {actOnShippingRequest}=require('../backend/dist/services/shippingRequests');
  await actOnShippingRequest(db,forwarder,operator.id,job.id,{action:'ACCEPT',version:job.version});
  const bills=await db.$queryRawUnsafe('SELECT * FROM "FreightBill" WHERE "jobId"=$1',job.id);
  assert.equal(bills.length,1);assert.equal(bills[0].orgId,forwarder);assert.equal(bills[0].number,'CUSTOMER-HBL');
 }finally{await f.close();}
});
