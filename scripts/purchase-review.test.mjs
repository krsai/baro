import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createRequire} from 'node:module';
import {changeApprovalFixture,seedChangeApproval} from './helpers/change-approval-fixture.mjs';
import {classifyLogistics} from './helpers/logistics-classification.mjs';
import {readyEvidence} from './helpers/ready-evidence.mjs';
import {stageCheck,proposedRow,samePayments,payable} from '../frontend/src/utils/purchaseReview.mjs';
const require=createRequire(import.meta.url);
const {enqueuePurchase,readPurchase,claimPurchase,finishPurchase,invoiceWarnings,checkPayments}=require('../backend/dist/services/purchaseReview');
const {saveShippingCharge}=require('../backend/dist/services/shippingRequests');
const line={description:'Freight',quantity:'2',quantityUnit:'kg',unitPrice:'10',priceCurrency:'USD',currencyCode:'USD',net:'20',vatRate:'0',vat:'0',vatCurrency:'USD',rate:'',stage:'pickup',evidence:'Freight 2 x USD 10'};
const result={supplier:'Vendor',number:'INV-25',bill:'',chargeDate:'2026-11-29',remark:'',lines:[line],payments:[{currencyCode:'USD',total:'20',evidence:'USD 20'}]};
test('sea boundaries, assignment, exchange, VAT and independent payment totals',()=>{
 const ctx={mode:'SEA',start:'MAIN_CARRIAGE',end:'MAIN_CARRIAGE',partners:{mainCarriage:[5]}};
 assert.equal(stageCheck(ctx,'originHandling',5),'outside');
 assert.equal(stageCheck(ctx,'destinationHandling',5),'outside');
 assert.equal(stageCheck(ctx,'mainCarriage',5),'match');
 assert.equal(stageCheck({...ctx,services:{mainCarriage:{scope:'NOT_OUR_SCOPE'}}},'mainCarriage',5),'outside');
 assert.equal(stageCheck(ctx,'mainCarriage',8),'other');
 assert.equal(stageCheck({...ctx,partners:{}},'mainCarriage',5),'missing');
 assert.deepEqual(invoiceWarnings(result),[]);
 const fx={...line,currencyCode:'VND',net:'500000',rate:'25000',vatRate:'8',vatCurrency:'VND',vat:'40000'};
 assert.deepEqual(invoiceWarnings({...result,lines:[fx],payments:[{currencyCode:'VND',total:'540000'}]}),[]);
 assert.equal(proposedRow({...line,rate:'25500',vatCurrency:'VND'},['USD','VND'],[{currencyCode:'VND'}]).currencyCode,'');
 assert.equal(proposedRow(fx,['VND']).unitPrice,'');
 assert.equal(proposedRow({...line,currencyCode:'$'},['USD']).currencyCode,'');
 assert.ok(invoiceWarnings({...result,lines:[{...fx,rate:'',vat:'0'}]}).length>=3);
 const entries=[{...line,amount:'20'},{...fx,amount:'500000'}];
 const totals=payable(entries);
 assert.equal(samePayments(totals,[...result.payments,{currencyCode:'VND',total:'540000'}]),true);
 checkPayments(entries,totals);
 assert.throws(()=>checkPayments(entries,[{currencyCode:'VND',total:'540020'}]),/PURCHASE_TOTAL/);
});
test('purchase queue, immutable reviewer, manual override, retries and duplicate prevention',async()=>{
 const f=await changeApprovalFixture();
 try{
  const db=f.db,s=await seedChangeApproval(db),org=s.company.id,actor=s.people.admin.id;
  const job=await require('../backend/dist/services/freightOperations').saveFreight(db,org,actor,'jobs',{clientKey:randomUUID(),customerId:s.vendor.id,mode:'ROAD',data:{incoterms:'FCA'}});
  await db.$executeRawUnsafe(`UPDATE "FreightJob" SET version=version+1,"receiptStatus"='ACCEPTED' WHERE id=$1`,job.id);
  await classifyLogistics(db,org,s.vendor.id);
  const current=await require('../backend/dist/services/freightJobs').jobDetail(db,org,actor,job.id);
  await require('../backend/dist/services/freightJobWorkflow').saveJobOperationDetails(db,org,actor,job.id,{version:current.version,requestId:randomUUID(),fields:{stagePartnerIds:{pickup:[s.vendor.id]}}});
  const [saved]=await db.$queryRawUnsafe('SELECT * FROM "FreightJob" WHERE id=$1',job.id);
  const file=await readyEvidence(db,org,actor),attachmentId=file.path.split('/')[2],base64=Buffer.from(attachmentId).toString('base64');
  const run=async chargeId=>{
   const id=randomUUID();
   await enqueuePurchase(db,saved,actor,{id,chargeId,attachmentId,base64});
   assert.equal(await claimPurchase(db,org+999),null);
   const task=await claimPurchase(db,org);
   assert.equal(task.id,'purchase:'+id);
   assert.equal(task.base64,base64);
   await assert.rejects(finishPurchase(db,id,{leaseToken:'bad',result},()=>{}),/LEASE/);
   await finishPurchase(db,id,{leaseToken:task.leaseToken,result},o=>assert.equal(o,org));
   await assert.rejects(readPurchase(db,org,job.id,actor+999,id,chargeId,attachmentId),/NOT_FOUND/);
   assert.equal((await readPurchase(db,org,job.id,actor,id,chargeId,attachmentId)).status,'READY');
   return id;
  };
  const id=randomUUID(),firstId=await run(id),middle=await run(id),last=await run(id),row=randomUUID();
  const input={id,direction:'PURCHASE',partyId:s.vendor.id,billId:null,description:'Freight',chargeDate:result.chargeDate,quantityUnit:'kg',evidenceFiles:[file],currencyCode:'USD',quantity:'2',unitPrice:'11',amount:'22',
   entryLines:[{id:row,transactionCodeId:s.code.id,description:'Freight',quantity:'2',unitPrice:'11',quantityUnit:'kg',currencyCode:'USD',vatRate:'0'}],
   purchaseReview:{id:last,firstId,previousIds:[row],previous:[],choices:{[row]:{unitPrice:'first',description:middle}},confirmed:true,number:result.number,payments:result.payments}};
  const save=()=>saveShippingCharge(db,org,actor,job.id,input);
  await assert.rejects(save(),/PURCHASE_TOTAL/);
  assert.equal((await db.$queryRawUnsafe('SELECT id FROM "ShippingChargeDraft" WHERE id=$1',id)).length,0);
  input.purchaseReview.payments=[{currencyCode:'USD',total:'22'}];
  await save();await save();
  const [audit]=await db.$queryRawUnsafe('SELECT * FROM "PurchaseReview" WHERE id=$1',last);
  assert.equal(audit.decision.actorId,actor);
  assert.ok(audit.confirmedAt&&audit.decision.name);
  assert.equal(audit.decision.choices[row].unitPrice,'manual');
  assert.equal(audit.decision.choices[row].description,middle);
  assert.equal(audit.decision.first.lines[0].unitPrice,'10');
  assert.equal(audit.decision.lines[0].unitPrice,'11');
  await assert.rejects(db.$executeRawUnsafe('UPDATE "PurchaseReview" SET decision=NULL WHERE id=$1',last));
  input.id=randomUUID();input.purchaseReview.id=input.purchaseReview.firstId=await run(input.id);
  await assert.rejects(save(),/PURCHASE_DUPLICATE/);
 }finally{await f.close();}
});
