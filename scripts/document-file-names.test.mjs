import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createRequire} from 'node:module';
import {changeApprovalFixture,seedChangeApproval} from './helpers/change-approval-fixture.mjs';
import {documentFileName,issuedFileName} from '../frontend/src/utils/documentFileName.mjs';
test('issued document exports share the same safe stem',()=>{
 assert.equal(issuedFileName('BARO-INV-2606001','INV','PDF'),'BARO-INV-2606001-INV-01.pdf');
 assert.equal(issuedFileName('BARO-INV-2606001','INV','xlsx'),'BARO-INV-2606001-INV-01.xlsx');
 assert.equal(documentFileName('A/B:1','pdf'),'A_B_1.pdf');
 assert.equal(documentFileName('NUL','pdf'),'_NUL.pdf');
 assert.throws(()=>documentFileName('A','../pdf'));
});
const require=createRequire(import.meta.url);
const {registerOrderInstructions,attachInstructions}=require('../backend/dist/services/orderInstructions');
const {saveFreight}=require('../backend/dist/services/freightOperations');
const {saveShippingTradeDocument}=require('../backend/dist/services/shippingTradeDocuments');
const {jobDetail}=require('../backend/dist/services/freightJobs');
const {readBillAnalyses}=require('../backend/dist/services/localAiBills');

test('backfill and subsequent uploads preserve original bytes, PO, JOB and tenant boundaries',async()=>{
 let seed,order,job,doc,sql;
 const original=Buffer.from('%PDF-1.4 signed original').toString('base64');
 const file={name:'원본 최종.PDF',mimeType:'application/pdf',base64:original};
 const f=await changeApprovalFixture({beforeMigration:async({db},m)=>{
  if(m.version!=='20261230010000_document_file_names')return;
  sql=m.sql;
  seed=await seedChangeApproval(db);
  const orgId=seed.company.id,actor=seed.people.admin.id;
  order=await db.workOrder.create({data:{orgId,sellerOrgId:orgId,orderId:randomUUID(),orderNumber:'PO-77',createdAt:new Date('2026-05-31T18:00:00Z')}});
  await db.$executeRawUnsafe(`INSERT INTO "OrderInstruction"(id,"orgId","employeeId","workOrderId","fileName",mime,content,status)
    VALUES('old',$1,$2,$3,$4,'application/pdf',decode($5,'base64'),'ATTACHED')`,orgId,actor,order.id,file.name,original);
  job=await saveFreight(db,orgId,actor,'jobs',{clientKey:randomUUID(),customerId:seed.vendor.id,mode:'SEA',data:{origin:'HANOI',destination:'BUSAN',shipper:'SENDER',consignee:'BUYER'}});
  doc=await saveShippingTradeDocument(db,orgId,actor,job.id,{clientKey:randomUUID(),version:job.version,kind:'PACKING_LIST',sourceMode:'FILE',file});
 }});
 try{
  const {db}=f,orgId=seed.company.id,actor=seed.people.admin.id;
  const routes={};
  registerOrderInstructions({post:(p,h)=>routes[p]=h,get:(p,h)=>routes[p]=h},db,async req=>({orgId:req.orgId||orgId,actor}));
  const run=async(path,req)=>{let result;await routes['/orders/instructions/'+path](req,{setHeader(){},json:x=>{result=x;}});return result;};
  const list=()=>run('files',{query:{order:order.id}});
  const [old]=await list();
  assert.equal(old.fileName,'TEST-ORD-2606001-WIS-01.pdf');
  assert.equal(old.originalFileName,file.name);
  assert.equal((await run('files/:id',{params:{id:old.id}})).base64,original);
  assert.deepEqual(await run('files',{orgId:seed.other.id,query:{order:order.id}}),[]);
  assert.equal((await db.workOrder.findUnique({where:{id:order.id}})).orderNumber,'PO-77');
  const uploaded=await run('upload',{body:{fileName:file.name,base64:original}});
  await attachInstructions(db,order,orgId,actor,[uploaded.id]);
  await attachInstructions(db,order,orgId,actor,[uploaded.id],true);
  const verify=async()=>{
   assert.deepEqual((await list()).map(x=>x.fileName),[old.fileName,'TEST-ORD-2606001-WIS-02.pdf']);
   const detail=await jobDetail(db,orgId,actor,job.id);
   const saved=detail.documents.find(d=>d.id===doc.id);
   assert.equal(saved.fileName,job.number+'-PKL-01.pdf');
   assert.equal(saved.conversionFileName,job.number+'-CNV-01.pdf');
   const ref=(await readBillAnalyses(db,orgId,actor,job.id)).rows.find(x=>x.id===doc.id);
   assert.equal(ref.fileName,saved.fileName);
   assert.equal(ref.originalFileName,file.name);
   const [row]=await db.$queryRawUnsafe('SELECT snapshot FROM "FreightDocument" WHERE id=$1',doc.id);
   assert.equal(row.snapshot.tradeDocument.file.base64,original);
  };
  await verify();
  const registry=()=>db.$queryRawUnsafe('SELECT * FROM "DocumentName" ORDER BY "orgId",source,"sourceId"');
  const before=await registry();
  assert.equal(before.filter(row=>row.source==='EvidenceAttachment').length,2);
  assert.equal(before.filter(row=>row.source==='OrderInstruction').length,2);
  await f.pg.exec(sql);
  await verify();
  assert.deepEqual(await registry(),before);
  const next=await db.workOrder.create({data:{orgId,sellerOrgId:orgId,orderId:randomUUID(),orderNumber:'PO-78',createdAt:order.createdAt}});
  const [row]=await db.$queryRawUnsafe("SELECT baro_document_name($1::int,'WorkOrder',$2) AS name",orgId,String(next.id));
  assert.equal(row.name,'TEST-ORD-2606002');
 }finally{await f.close();}
});
