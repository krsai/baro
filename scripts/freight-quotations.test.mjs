import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {readFileSync} from 'node:fs';
import {randomUUID} from 'node:crypto';
import {changeApprovalFixture,seedChangeApproval} from './helpers/change-approval-fixture.mjs';
import {quotationHtml} from '../frontend/src/utils/quotationPrint.mjs';
import {canAccessPath} from '../frontend/src/utils/accessControl.js';
import {sanitizeRoleAccessPolicy} from '../frontend/src/utils/roleAccessPolicyCore.mjs';
const require=createRequire(import.meta.url);
const {quotationData,saveQuotation,quotationDetail,customerQuotation}=require('../backend/dist/services/freightQuotations');
const migration=readFileSync('backend/prisma/migrations/20261130070000_business_quotations/migration.sql','utf8');
const input=(partyId,vendorId)=>({mode:'SEA',origin:'Haiphong',destination:'Busan',cargo:'Garments',validUntil:'2026-12-31',internalMemo:'PRIVATE_MEMO',lines:[{id:randomUUID(),direction:'AP',partyId:vendorId,description:'PRIVATE_PURCHASE',currency:'USD',quantity:'3',unitPrice:'0.1',taxRate:'10'},{id:randomUUID(),direction:'AR',partyId,description:'Ocean freight',currency:'USD',quantity:'3',unitPrice:'0.2',taxRate:'10'},{id:randomUUID(),direction:'AR',partyId:vendorId,description:'OTHER_CUSTOMER_LINE',currency:'VND',quantity:'1',unitPrice:'1000',taxRate:'0'}]});

test('quotation totals keep exact decimals and never combine currencies',()=>{
 const data=quotationData(input(2,3));assert.equal(data.totals.USD.purchase,'0.3');assert.equal(data.totals.USD.sales,'0.6');assert.equal(data.totals.USD.margin,'0.3');assert.equal(data.totals.USD.salesTotal,'0.66');assert.equal(data.totals.VND.margin,'1000');
 const large=quotationData({...data,lines:[{...data.lines[0],quantity:'999999999999.9999',unitPrice:'999999999999.9999',taxRate:'0'}]});assert.equal(large.totals.USD.purchase,'999999999999999800000000.00000001');
 assert.equal(quotationData({...data,cbm:'0.000001',cbmFormula:'=0.01*0.01*0.01'}).cbm,'0.000001');
 assert.throws(()=>quotationData({...data,cbm:'1',cbmFormula:'=2*2*2'}));
 for(const invalid of [{mode:'OTHER'},{validUntil:'2026-02-30'},{lines:[{...data.lines[0],quantity:'-1'}]},{lines:[data.lines[0],data.lines[0]]},{lines:[{...data.lines[0],taxRate:'101'}]}])assert.throws(()=>quotationData({...data,...invalid}));
});

test('independent quotation menus inherit existing grants once and preserve explicit denials',()=>{
 const migrated=sanitizeRoleAccessPolicy({__schemaVersion:21,MANUFACTURER:{OPERATOR:['CUSTOMER']},SERVICE:{OPERATOR:['FREIGHT']}});
 assert.ok(migrated.MANUFACTURER.OPERATOR.includes('LABOR_QUOTATION'));assert.ok(migrated.SERVICE.OPERATOR.includes('FREIGHT_QUOTATION'));
 const current=sanitizeRoleAccessPolicy({__schemaVersion:22,MANUFACTURER:{OPERATOR:['CUSTOMER']},SERVICE:{OPERATOR:['FREIGHT']}});
 assert.equal(current.MANUFACTURER.OPERATOR.includes('LABOR_QUOTATION'),false);assert.equal(current.SERVICE.OPERATOR.includes('FREIGHT_QUOTATION'),false);
 for(const type of ['MANUFACTURER','SERVICE','BRAND'])for(const role of ['ADMIN','OPERATOR','WORKER']){
  const auth={isAuthenticated:true,accessProfile:{entryType:'ORG',orgType:type,orgRole:role,accessPolicy:{__schemaVersion:22,[type]:{[role]:['LABOR_QUOTATION','FREIGHT_QUOTATION']}}}};
  assert.equal(canAccessPath('/labor-quotation',auth),type==='MANUFACTURER'&&role!=='WORKER');
  assert.equal(canAccessPath('/freight-quotations',auth),type==='SERVICE'&&role!=='WORKER');
 }
});

test('real database: draft retry, company isolation, confirmation, private print and guarded shipment link',async()=>{
 const f=await changeApprovalFixture({beforeMigration:async(f,m)=>{if(m.version!=='20261130070000_business_quotations')return;await f.pg.exec('BEGIN');await f.pg.exec(m.sql);await f.pg.exec('ROLLBACK');assert.equal((await f.pg.query('SELECT to_regclass(\'"FreightQuotation"\') IS NULL AS absent')).rows[0].absent,true);}});try{
  const {db,pg}=f,s=await seedChangeApproval(db),orgId=s.company.id,actorId=s.people.admin.id;
  const buyer=await db.organization.create({data:{name:'BUYER',type:'BRAND',ownerOrgId:orgId}});
  const foreign=await db.organization.create({data:{name:'FOREIGN',type:'BRAND',ownerOrgId:s.other.id}});
  const id=randomUUID(),draft={id,clientKey:randomUUID(),title:'Test <quotation>',data:input(buyer.id,s.vendor.id)};
  await pg.exec('BEGIN');await pg.exec(migration);await pg.exec('ROLLBACK');await pg.exec(migration);await pg.exec(migration);
  const first=await saveQuotation(db,orgId,actorId,draft);assert.equal(first.version,1);assert.equal((await saveQuotation(db,orgId,actorId,draft)).version,1);
  await assert.rejects(saveQuotation(db,orgId,actorId,{...draft,title:'Changed with reused key'}),/QUOTATION_KEY_CONFLICT/);
  await assert.rejects(saveQuotation(db,orgId,actorId,{...draft,clientKey:randomUUID(),version:0}),/QUOTATION_CHANGED/);
  await assert.rejects(quotationDetail(db,s.other.id,actorId,id),/ACTIVE_EMPLOYEE_REQUIRED/);
  await assert.rejects(saveQuotation(db,orgId,actorId,{...draft,id:randomUUID(),clientKey:randomUUID(),data:input(foreign.id,s.vendor.id)}),/FREIGHT_PARTY_SCOPE/);
  const confirmed=await saveQuotation(db,orgId,actorId,{...draft,version:1,clientKey:randomUUID(),action:'CONFIRM'});assert.equal(confirmed.status,'CONFIRMED');
  await assert.rejects(saveQuotation(db,orgId,actorId,{...draft,version:2,clientKey:randomUUID()}),/QUOTATION_LOCKED/);
  const published=await quotationDetail(db,orgId,actorId,id);
  assert.match(published.managementNumber,/-QTN-[0-9]{7}$/);
  const customer=customerQuotation(published,buyer.id),raw=JSON.stringify(customer),html=quotationHtml(customer,{title:'Quotation'});
  for(const secret of ['PRIVATE_MEMO','PRIVATE_PURCHASE','OTHER_CUSTOMER_LINE','purchase','margin','internalMemo'])assert.equal(raw.includes(secret),false,secret);
  assert.equal(customer.totals.USD,'0.66');assert.ok(html.includes('Test &lt;quotation&gt;'));assert.ok(!html.includes('Test <quotation>'));
  await assert.rejects(db.$executeRawUnsafe('UPDATE "FreightQuotation" SET title=\'rewrite\',version=version+1 WHERE id=$1',id),/QUOTATION_CONFIRMED_IMMUTABLE/);
  await assert.rejects(db.$executeRawUnsafe('DELETE FROM "FreightQuotationEvent" WHERE "quotationId"=$1',id),/QUOTATION_ORIGINAL_RETAINED/);
  await assert.rejects(db.organization.delete({where:{id:buyer.id}}));
  await assert.rejects(saveQuotation(db,orgId,actorId,{id,version:2,clientKey:randomUUID(),action:'LINK',jobId:randomUUID()}),/QUOTATION_JOB_SCOPE/);
  const job=await db.freightJob.create({data:{id:randomUUID(),orgId,clientKey:randomUUID(),requestHash:'test',number:'TEST-JOB',customerId:buyer.id,mode:'SEA',service:'GENERAL',houseStatus:'NONE',status:'DRAFT',data:{},createdByEmployeeId:actorId,updatedByEmployeeId:actorId}});
  const link={id,version:2,clientKey:randomUUID(),action:'LINK',jobId:job.id};
  const linked=await saveQuotation(db,orgId,actorId,link);assert.equal(linked.jobId,job.id);assert.equal(linked.status,'LINKED');assert.deepEqual(linked.snapshot,confirmed.snapshot);assert.equal((await saveQuotation(db,orgId,actorId,link)).version,3);
  await assert.rejects(db.freightJob.delete({where:{id:job.id}}));
  await assert.rejects(saveQuotation(db,orgId,actorId,{id,version:3,clientKey:randomUUID(),action:'CANCEL',reason:'Cannot cancel linked original'}),/QUOTATION_LOCKED/);
  assert.equal(await db.invoice.count(),0);assert.equal((await db.$queryRawUnsafe('SELECT count(*)::int AS n FROM "ShippingChargeDraft"'))[0].n,0);
  assert.equal((await db.$queryRawUnsafe('SELECT count(*)::int AS n FROM "FreightQuotationEvent" WHERE "quotationId"=$1',id))[0].n,3);
  const second={...draft,id:randomUUID(),clientKey:randomUUID()};await saveQuotation(db,orgId,actorId,second);
  const secondConfirmed=await saveQuotation(db,orgId,actorId,{...second,version:1,clientKey:randomUUID(),action:'CONFIRM'});
  await assert.rejects(saveQuotation(db,orgId,actorId,{id:second.id,version:2,clientKey:randomUUID(),action:'CANCEL',reason:''}),/QUOTATION_CANCEL_REASON/);
  const cancelled=await saveQuotation(db,orgId,actorId,{id:second.id,version:2,clientKey:randomUUID(),action:'CANCEL',reason:'Customer withdrew'});
  assert.equal(cancelled.status,'CANCELLED');assert.deepEqual(cancelled.snapshot,secondConfirmed.snapshot);assert.throws(()=>customerQuotation(cancelled,buyer.id),/QUOTATION_NOT_CONFIRMED/);
  assert.equal((await db.$queryRawUnsafe('SELECT "after"->>\'reason\' AS reason FROM "FreightQuotationEvent" WHERE "quotationId"=$1 AND version=3',second.id))[0].reason,'Customer withdrew');
  await db.systemSetting.upsert({where:{key:'ROLE_ACCESS_POLICY'},create:{key:'ROLE_ACCESS_POLICY',value:{__schemaVersion:22,SERVICE:{ADMIN:['FREIGHT']}}},update:{value:{__schemaVersion:22,SERVICE:{ADMIN:['FREIGHT']}}}});
  await assert.rejects(quotationDetail(db,orgId,actorId,id),/QUOTATION_ACCESS_DENIED/);
 }finally{await f.close();}
});

test('labor quotation APIs require the independent menu and actual manufacturer membership',async()=>{
 const {laborQuotationMiddleware}=require('../backend/dist/services/laborQuotationAccess');
 for(const type of ['MANUFACTURER','SERVICE','BRAND'])for(const allowed of [true,false]){
  let next=false,status,gate;
  const handler=laborQuotationMiddleware({requireOrgRole:async(_req,_res,options)=>{assert.equal(options.allowSystemAdmin,false);return {organization:{type},orgMembership:{role:'ADMIN'}};},canAccess:async value=>{gate=value;return allowed;}});
  await handler({path:'/customers/8/sales-prices',query:{}},{status:v=>{status=v;return {json:()=>{}};}},()=>next=true);
  assert.equal(next,type==='MANUFACTURER'&&allowed);if(next)assert.equal(gate.feature,'LABOR_QUOTATION');else assert.equal(status,403);
 }
});
