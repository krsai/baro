import {approveShippingDeletion as deleteRejectedShippingRequest} from './helpers/shipping-deletion-approval.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {readFileSync} from 'node:fs';
import {changeApprovalFixture,seedChangeApproval} from './helpers/change-approval-fixture.mjs';
const require=createRequire(import.meta.url),policy=require('../backend/src/config/deletionPolicy.json');
const {assertUnusedRecord}=require('../backend/dist/services/deletionPolicy');
const {deleteUnusedWorkLog}=require('../backend/dist/services/workLogDeletion');
const {actOnShippingRequest}=require('../backend/dist/services/shippingRequests');
const {saveFreight}=require('../backend/dist/services/freightOperations');
const {saveJobBill}=require('../backend/dist/services/freightJobs');
const {randomUUID}=await import('node:crypto');
const blocked=/RECORD_DELETE_IN_USE/;
test('shared unused-only policy protects actual records and preserves scoped shipment deletion',async t=>{
 let f;try{f=await changeApprovalFixture();}catch(e){throw Error('fixture: '+e.message);}
 const db=f.db;
 try{
  const s=await seedChangeApproval(db),org=s.company.id;
  await t.test('every ordinary table has an enabled guard and new references have a usage tracker',async()=>{
   const rows=await db.$queryRawUnsafe('SELECT tgname AS name FROM pg_trigger WHERE NOT tgisinternal AND tgenabled<>\'D\'');
   const names=new Set(rows.map(row=>row.name));for(const name of policy.ordinary)assert.ok(names.has(name+'_unused_delete_guard'),name);
   const missing=await db.$queryRawUnsafe(`SELECT DISTINCT c.relname FROM pg_constraint fk JOIN pg_class p ON p.oid=fk.confrelid JOIN pg_class c ON c.oid=fk.conrelid WHERE fk.contype='f' AND p.relname=ANY(baro_delete_tables()) AND NOT EXISTS(SELECT 1 FROM pg_trigger WHERE tgrelid=c.oid AND tgname=c.relname||'_record_usage_track' AND tgenabled<>'D')`);
   assert.deepEqual(missing,[]);
  });
  await t.test('unused settings delete; use is retained after employees move and cannot be erased',async()=>{
   const free=await db.attrRole.create({data:{orgId:org,code:'UNUSED',name:'Unused'}});await db.attrRole.delete({where:{id:free.id}});
   const role=await db.attrRole.create({data:{orgId:org,code:'USED',name:'Used'}});
   await db.employee.update({where:{id:s.people.junior.id},data:{roleId:role.id}});
   await assert.rejects(db.attrRole.delete({where:{id:role.id}}),blocked);
   await db.employee.update({where:{id:s.people.junior.id},data:{roleId:null}});
   await assert.rejects(db.attrRole.delete({where:{id:role.id}}),blocked);
   await assert.rejects(db.$executeRawUnsafe('DELETE FROM "RecordUsage" WHERE "tableName"=\'AttrRole\''),/RECORD_USAGE_IMMUTABLE/);
  });
  await t.test('unused work logs require the same company, current actor and reviewed version',async()=>{
   const factory=await db.factory.create({data:{orgId:org,name:'Work log factory'}});
   const log=await db.workLog.create({data:{orgId:org,factoryId:factory.id,displayDate:'2026-11-05'}});
   await assert.rejects(deleteUnusedWorkLog(db,org,s.people.admin.id,log.id,undefined),e=>e.status===400);
   await assert.rejects(deleteUnusedWorkLog(db,s.other.id,s.people.admin.id,log.id,log.updatedAt.toISOString()),e=>e.status===403);
   await db.workLog.update({where:{id:log.id},data:{note:'Changed',updatedAt:new Date(log.updatedAt.getTime()+1000)}});
   await assert.rejects(deleteUnusedWorkLog(db,org,s.people.admin.id,log.id,log.updatedAt.toISOString()),/STALE_EDIT/);
   const current=await db.workLog.findUnique({where:{id:log.id}});await deleteUnusedWorkLog(db,org,s.people.admin.id,log.id,current.updatedAt.toISOString());
   const used=await db.workLog.create({data:{orgId:org,factoryId:factory.id,displayDate:'2026-11-06'}});
   const snapshot=await db.payrollSnapshot.create({data:{orgId:org,factoryId:factory.id,month:'2026-11',data:[],isProvisional:true,lockedAt:new Date(),lockedBy:'test'}});
   await assert.rejects(deleteUnusedWorkLog(db,org,s.people.admin.id,used.id,used.updatedAt.toISOString()),blocked);
   await db.payrollSnapshot.delete({where:{id:snapshot.id}});
   await assert.rejects(deleteUnusedWorkLog(db,org,s.people.admin.id,used.id,used.updatedAt.toISOString()),blocked);
   assert.ok(await db.workLog.findUnique({where:{id:used.id}}));
  });
  await t.test('invoice source prices retain real usage even without a priceId foreign key',async()=>{
   const priceOrg=(await db.organization.create({data:{name:'Price seller',code:'PRCE',type:'MANUFACTURER'}})).id;
   const set=await db.quantityBucketSet.create({data:{orgId:priceOrg,name:'Deletion test'}});
   const version=await db.quantityBucketSetVersion.create({data:{orgId:priceOrg,quantityBucketSetId:set.id,versionNumber:1}});
   const entry=await db.quantityBucketEntry.create({data:{orgId:priceOrg,quantityBucketSetVersionId:version.id,bucketQuantity:1}});
   const relationship=await db.orgRelationship.create({data:{manufacturerOrgId:priceOrg,brandOrgId:s.vendor.id,salesBucketSetVersionId:version.id}});
   const style=await db.style.create({data:{orgId:priceOrg,customerOrgId:s.vendor.id,code:'PRICE-USE',name:'Price source'}});
   const list=await db.customerSalesPriceList.create({data:{manufacturerOrgId:priceOrg,brandOrgId:s.vendor.id,orgRelationshipId:relationship.id,styleId:style.id,currencyId:s.currency.id,quantityBucketSetVersionId:version.id,pricingBasis:'MANUFACTURING_SERVICE_PRICE'}});
   const price=await db.customerSalesPrice.create({data:{salesPriceListId:list.id,quantityBucketEntryId:entry.id,quantityBucketSetVersionId:version.id,unitPrice:'100'}});
   const order=await db.workOrder.create({data:{orgId:priceOrg,sellerOrgId:priceOrg,buyerOrgId:s.vendor.id,orderId:randomUUID(),orderNumber:randomUUID(),totalQuantity:1,workOrderItems:{create:[{styleId:style.id,totalQuantity:1,sizeQuantities:{S:1}}]}},include:{workOrderItems:{include:{style:true,color:true}}}});
   const invoice=await db.invoice.create({data:{sellerOrgId:priceOrg,buyerOrgId:s.vendor.id,invoiceNumber:'PRICE-TEST',pricingBasis:'MANUFACTURING_SERVICE_PRICE',clientKey:randomUUID(),sequenceNumber:1,currencyCode:'USD',subtotal:'100',total:'100',snapshot:{},issuedBy:'test'}});
   const invoiceOrder=await db.invoiceOrder.create({data:{invoiceId:invoice.id,workOrderId:order.id,sourceOrderId:order.orderId,sourceOrderNumber:order.orderNumber,sourceUpdatedAt:order.updatedAt,billingPercentage:'100',basisAmount:'100',billedAmount:'100',installmentNumber:1}});
   await db.invoiceLine.create({data:{invoiceId:invoice.id,invoiceOrderId:invoiceOrder.id,sourceItemId:order.workOrderItems[0].id,lineKey:randomUUID(),styleCode:style.code,styleName:style.name,description:'Source price',color:'',gender:'',size:'S',quantity:1,bucketQuantity:1,unitPrice:'100',amount:'100',priceId:price.id,remark:'',adjustmentReason:'',hsCode:'',origin:''}});
   assert.equal((await db.invoiceLine.findFirst({where:{invoiceId:invoice.id}})).priceId,price.id);
   await assert.rejects(db.customerSalesPrice.delete({where:{id:price.id}}),blocked);
   await assert.rejects(db.customerSalesPriceList.delete({where:{id:list.id}}),blocked);
   assert.equal(await db.customerSalesPrice.count({where:{id:price.id}}),1);
  });
  await t.test('cascades and SetNull do not turn independent usage into permission to delete',async()=>{
   const color=await db.attrColor.create({data:{code:'USED-COLOR',name:'Used'}});
   await f.pg.exec('CREATE TABLE "DeleteTestReference"(id serial PRIMARY KEY,"colorId" integer REFERENCES "AttrColor"(id) ON DELETE SET NULL)');
   assert.equal((await db.$queryRawUnsafe('SELECT baro_delete_policy_ready() AS ready'))[0].ready,false,'a new FK source must install its history tracker before startup');
   await db.$executeRawUnsafe('INSERT INTO "DeleteTestReference"("colorId") VALUES($1)',color.id);
   await assert.rejects(db.attrColor.delete({where:{id:color.id}}),blocked);
   assert.equal((await db.$queryRawUnsafe('SELECT "colorId" FROM "DeleteTestReference"'))[0].colorId,color.id);
   await f.pg.exec('DROP TABLE "DeleteTestReference"');
   assert.equal((await db.$queryRawUnsafe('SELECT baro_delete_policy_ready() AS ready'))[0].ready,true);
  });
  await t.test('unused document-owned input rows can be deleted but a confirmed order cannot',async()=>{
   const order=await db.workOrder.create({data:{orgId:org,orderId:randomUUID(),orderNumber:'UNUSED',sellerOrgId:org,buyerOrgId:s.vendor.id}});
   await db.workOrderItem.create({data:{workOrderId:order.id}});
   await db.workOrder.delete({where:{id:order.id}});assert.equal(await db.workOrderItem.count({where:{workOrderId:order.id}}),0);
   const used=await db.workOrder.create({data:{orgId:org,orderId:randomUUID(),orderNumber:'CONFIRMED',sellerOrgId:org,buyerOrgId:s.vendor.id,confirmationStatus:'CONFIRMED'}});
   await db.workOrder.update({where:{id:used.id},data:{confirmationStatus:'PLANNED'}});
   await assert.rejects(db.workOrder.delete({where:{id:used.id}}),blocked);
  });
  await t.test('company prechecks cannot inspect a foreign record and failed bulk deletion rolls back',async()=>{
   const foreign=await db.attrRole.create({data:{orgId:s.other.id,code:'FOREIGN',name:'Foreign'}});
   await assert.rejects(db.$transaction(tx=>assertUnusedRecord(tx,'AttrRole',foreign.id,org)),/DELETE_POLICY_SCOPE/);
   const free=await db.attrRole.create({data:{orgId:org,code:'BULK-FREE',name:'Free'}});
   await assert.rejects(db.attrRole.deleteMany({where:{orgId:org}}),blocked);
   assert.ok(await db.attrRole.findUnique({where:{id:free.id}}));
  });
  await t.test('received unused jobs delete after approval, preserve audit snapshots and need no reject button',async()=>{
   const make=()=>saveFreight(db,org,s.people.admin.id,'jobs',{clientKey:randomUUID(),mode:'SEA',service:'GENERAL',customerId:s.vendor.id,houseStatus:'NONE',status:'DRAFT',data:{origin:'Busan',destination:'Hai Phong',shipper:'Sender',consignee:'Receiver',cargo:'Fabric'}});
   const job=await make();assert.equal(job.receiptStatus,'ACCEPTED');
   const before=await db.$queryRawUnsafe('SELECT * FROM "FreightAudit" WHERE "sourceId"=$1',job.id);
   const events=await db.$queryRawUnsafe('SELECT * FROM "ShippingRequestEvent" WHERE "jobId"=$1',job.id);
   await assert.rejects(actOnShippingRequest(db,org,s.people.admin.id,job.id,{action:'REJECT',version:job.version}),/SHIPPING_INVALID/);
   await deleteRejectedShippingRequest(db,org,s.people.admin.id,job.id,{version:job.version});
   assert.equal((await db.$queryRawUnsafe('SELECT id FROM "FreightJob" WHERE id=$1',job.id)).length,1);
   assert.ok(await db.shippingJobDeletion.findUnique({where:{jobId:job.id}}));
   assert.deepEqual(await db.$queryRawUnsafe('SELECT * FROM "FreightAudit" WHERE "sourceId"=$1',job.id),before);
   const retained=await db.$queryRawUnsafe('SELECT * FROM "ShippingRequestEvent" WHERE "jobId"=$1',job.id);
   assert.deepEqual(retained,events);
   const withBill=await make();await saveJobBill(db,org,s.people.admin.id,withBill.id,{id:randomUUID(),kind:'MASTER',number:'IN-USE'});
   await deleteRejectedShippingRequest(db,org,s.people.admin.id,withBill.id,{version:withBill.version});
   const deletedWithBill=await db.shippingJobDeletion.findUniqueOrThrow({where:{jobId:withBill.id}});assert.equal(deletedWithBill.billSnapshots.length,1);
   const foreignJob=await make();await assert.rejects(deleteRejectedShippingRequest(db,s.other.id,s.people.admin.id,foreignJob.id,{version:foreignJob.version}),/FREIGHT_ACCESS_DENIED|SHIPPING_ACCESS_DENIED|FREIGHT_ACTOR_REQUIRED|ACTIVE_EMPLOYEE_REQUIRED/);
  });
  await t.test('migration retry preserves immutable usage receipts and all business identities',async()=>{
   const before=await db.$queryRawUnsafe('SELECT * FROM "RecordUsage" ORDER BY "tableName","recordKey"::text');
   await f.pg.exec(readFileSync('backend/prisma/migrations/20261130050000_unused_record_deletion/migration.sql','utf8'));
   assert.deepEqual(await db.$queryRawUnsafe('SELECT * FROM "RecordUsage" ORDER BY "tableName","recordKey"::text'),before);
  });
 }finally{await f.close();}
});
