import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {randomUUID} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {changeApprovalFixture,seedChangeApproval} from './helpers/change-approval-fixture.mjs';
const require=createRequire(import.meta.url);
const {saveFreight}=require('../backend/dist/services/freightOperations');
const {saveShippingCharge,deleteShippingCharge}=require('../backend/dist/services/shippingRequests');
const {issueShippingSettlement}=require('../backend/dist/services/shippingSettlementIssue');
const {saveInvoiceDraft}=require('../backend/dist/services/invoiceDraftStore');

test('draft deletion enforces version, company and document locks, retries and prevents resurrection',async()=>{
 const f=await changeApprovalFixture();try{
  const db=f.db,s=await seedChangeApproval(db),org=s.company.id,actor=s.people.admin.id;
  const job=await saveFreight(db,org,actor,'jobs',{clientKey:randomUUID(),customerId:s.vendor.id,mode:'ROAD'});
  await db.$executeRawUnsafe('UPDATE "FreightJob" SET version=version+1,"receiptStatus"=\'ACCEPTED\' WHERE id=$1',job.id);
  const make=async()=>{const input={id:randomUUID(),direction:'SALES',partyId:s.vendor.id,billId:null,description:'Freight',chargeDate:'2026-12-08',quantityUnit:'CBM',currencyCode:'USD',quantity:'2',unitPrice:'10',amount:'20',remark:'Keep audit'};await saveShippingCharge(db,org,actor,job.id,input);return input;};
  const charge=await make();
  await assert.rejects(db.$executeRawUnsafe('DELETE FROM "ShippingChargeSettlement" WHERE "chargeId"=$1',charge.id),/SHIPPING_SETTLEMENT_IMMUTABLE/);
  await assert.rejects(db.$executeRawUnsafe('DELETE FROM "ShippingChargeDraft" WHERE id=$1',charge.id),/SHIPPING_HISTORY_IMMUTABLE/);
  await assert.rejects(deleteShippingCharge(db,org,actor,job.id,charge.id,{version:2}),/SHIPPING_CHANGED/);
  await assert.rejects(deleteShippingCharge(db,s.other.id,actor,job.id,charge.id,{version:1}),/ACTIVE_EMPLOYEE_REQUIRED/);
  const result=await deleteShippingCharge(db,org,actor,job.id,charge.id,{version:1});
  assert.deepEqual(await deleteShippingCharge(db,org,actor,job.id,charge.id,{version:1}),result);
  assert.equal((await db.$queryRawUnsafe('SELECT id FROM "ShippingChargeDraft" WHERE id=$1',charge.id)).length,0);
  assert.equal((await db.$queryRawUnsafe('SELECT "chargeId" FROM "ShippingChargeSettlement" WHERE "chargeId"=$1',charge.id)).length,0);
  assert.equal((await db.$queryRawUnsafe('SELECT id FROM "FreightAudit" WHERE entity=\'charge-deletions\' AND "sourceId"=$1',charge.id)).length,1);
  await assert.rejects(saveShippingCharge(db,org,actor,job.id,charge),/SHIPPING_CHARGE_DELETED/);
  const issued=await make();await issueShippingSettlement(db,org,actor,job.id,issued.id,{clientKey:randomUUID(),version:1});
  await assert.rejects(deleteShippingCharge(db,org,actor,job.id,issued.id,{version:1}),/SHIPPING_CHARGE_DOCUMENT_LINKED/);
  const linked=await make();await saveInvoiceDraft(db,org,'actor',{clientKey:randomUUID(),documentKind:'GENERAL',shippingChargeId:linked.id,shippingChargeVersion:1,buyerOrgId:s.vendor.id,orders:[],basis:null,currency:'USD',fields:{number:'',date:'2026-12-08',expectedCollectionDate:'2026-12-10',seller:{name:'Seller'},buyer:{name:'Buyer'},notes:''},percentages:{},settlements:{},lines:[{key:randomUUID(),transactionCodeId:s.code.id,description:'Freight',unit:'CBM',quantity:'2',unitPrice:'10',vatRate:'0',remark:''}]});
  await assert.rejects(deleteShippingCharge(db,org,actor,job.id,linked.id,{version:1}),/SHIPPING_CHARGE_DOCUMENT_LINKED/);
  const sql=readFileSync('backend/prisma/migrations/20261208040000_shipping_charge_draft_delete/migration.sql','utf8');await f.pg.exec(sql);await f.pg.exec(sql);
  const next=await make();assert.equal((await deleteShippingCharge(db,org,actor,job.id,next.id,{version:1})).deleted,true);
 }finally{await f.close();}
});
