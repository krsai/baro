import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {randomUUID} from 'node:crypto';
import {changeApprovalFixture,seedChangeApproval} from './helpers/change-approval-fixture.mjs';
import {classifyLogistics} from './helpers/logistics-classification.mjs';
const require=createRequire(import.meta.url);
const {shippingListFinancialSummary,shippingListFinancials}=require('../backend/dist/services/shippingListFinancials');

test('list profitability sums actual lines by currency once and computes signed margins without floating point or VAT',()=>{
 const rows=[{direction:'SALES',currencyCode:'USD',amount:'100',entryLines:[{currencyCode:'USD',amount:'100',vatRate:'10'},{currencyCode:'VND',amount:'3000000'}]},{direction:'PURCHASE',currencyCode:'USD',amount:'60'},{direction:'PURCHASE',currencyCode:'VND',amount:'4000000'},{direction:'PURCHASE',currencyCode:'KRW',amount:'5'}];
 assert.deepEqual(shippingListFinancialSummary(rows),{incomplete:false,totals:[{currencyCode:'KRW',sales:'0.0000',purchase:'5.0000',profit:'-5.0000',marginPercent:null},{currencyCode:'USD',sales:'100.0000',purchase:'60.0000',profit:'40.0000',marginPercent:'40.00'},{currencyCode:'VND',sales:'3000000.0000',purchase:'4000000.0000',profit:'-1000000.0000',marginPercent:'-33.33'}]});
 assert.deepEqual(shippingListFinancialSummary([]),{incomplete:false,totals:[]});
 assert.equal(shippingListFinancialSummary([{direction:'SALES',currencyCode:'USD',amount:null}]).incomplete,true);
 assert.equal(shippingListFinancialSummary([{direction:'SALES',currencyCode:'USD',amount:'99999999999999999999.0001'},{direction:'PURCHASE',currencyCode:'USD',amount:'99999999999999999999'}]).totals[0].profit,'0.0001');
});

test('batch totals use the same current invoice-draft projection as settlement detail and never fall back to stale scalar totals',async()=>{
 const calls=[],db={$queryRawUnsafe:async(sql,...args)=>{calls.push(args);return [{jobId:'job',direction:'SALES',currencyCode:'USD',amount:'20',nativeDraftContent:{currency:'USD',fields:{date:'2026-12-22',buyer:{name:'Buyer'}},lines:[{key:'line',description:'Edited draft',quantity:'3',unitPrice:'10',vatRate:'0',currencyCode:'USD'}]}}];},transactionCode:{findMany:async()=>[]}};
 const totals=await shippingListFinancials(db,7,['job','empty']);assert.equal(totals.get('job').totals[0].sales,'30.0000');assert.equal(totals.get('empty').totals.length,0);assert.deepEqual(calls,[[7,['job','empty']]]);
});

test('actual transport listing returns only its company settlements, preserves records and includes draft totals',async()=>{
 const f=await changeApprovalFixture();try{
  const db=f.db,s=await seedChangeApproval(db),org=s.company.id,actor=s.people.admin.id;
  const {saveFreight,listFreight}=require('../backend/dist/services/freightOperations'),{saveJobOperationDetails}=require('../backend/dist/services/freightJobWorkflow'),{saveShippingCharge}=require('../backend/dist/services/shippingRequests');
  const job=await saveFreight(db,org,actor,'jobs',{clientKey:randomUUID(),customerId:s.vendor.id,mode:'ROAD',data:{incoterms:'FCA'}});
  await classifyLogistics(db,org,s.vendor.id);await saveJobOperationDetails(db,org,actor,job.id,{version:job.version,requestId:randomUUID(),fields:{stagePartnerIds:{pickup:[s.vendor.id]}}});
  for(const [direction,amount] of [['SALES','100'],['PURCHASE','60']])await saveShippingCharge(db,org,actor,job.id,{id:randomUUID(),direction,partyId:s.vendor.id,billId:null,description:'Saved settlement',chargeDate:'2026-12-22',currencyCode:'USD',amount});
  const original=await db.$queryRawUnsafe('SELECT * FROM "ShippingChargeDraft" WHERE "orgId"=$1',org),listed=await listFreight(db,org,actor,'jobs');
  assert.equal(listed.rows.find(row=>row.id===job.id).financialSummary.totals[0].profit,'40.0000');
  await assert.rejects(listFreight(db,s.other.id,actor,'jobs'),/ACTIVE_EMPLOYEE_REQUIRED/);
  const otherSet=await db.employeeGradeSet.create({data:{orgId:s.other.id,code:'OTHER',name:'Other grades'}}),otherGrade=await db.employeeGrade.create({data:{orgId:s.other.id,setId:otherSet.id,code:'ADMIN',name:'Admin',nameKo:'Admin',nameEn:'Admin',nameVi:'Admin',sortOrder:0}});
  const otherActor=await db.employee.create({data:{orgId:s.other.id,gradeId:otherGrade.id,name:'Other admin',status:'ACTIVE',orgRole:'ADMIN'}});assert.equal((await listFreight(db,s.other.id,otherActor.id,'jobs')).rows.length,0);
  assert.deepEqual(await db.$queryRawUnsafe('SELECT * FROM "ShippingChargeDraft" WHERE "orgId"=$1',org),original);
 }finally{await f.close();}
});
