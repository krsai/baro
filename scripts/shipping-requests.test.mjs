import {classifyLogistics} from './helpers/logistics-classification.mjs';
import {readyEvidence} from './helpers/ready-evidence.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {randomUUID} from 'node:crypto';
import {changeApprovalFixture,seedChangeApproval} from './helpers/change-approval-fixture.mjs';
const require=createRequire(import.meta.url);
const {submitShippingRequest,actOnShippingRequest,listShippingRequests,readShippingRequest,saveShippingCharge,shippingCharges,shareShippingDocument,registerShippingRequestRoutes}=require('../backend/dist/services/shippingRequests');
const {saveFreight,issueFreightDocument,freightDetail}=require('../backend/dist/services/freightOperations');
const {saveJobBill,jobDetail}=require('../backend/dist/services/freightJobs');
test('one owner job from submission through receipt; actual Prisma types, privacy, revisions, retry and financial isolation',async()=>{
 const f=await changeApprovalFixture();try{
  const db=f.db,s=await seedChangeApproval(db),customerOrg=s.company.id,employee=s.people.admin.id,forwarder=s.other.id;
  await db.organization.update({where:{id:customerOrg},data:{type:'MANUFACTURER'}});
  const set=await db.employeeGradeSet.create({data:{orgId:forwarder,code:'F',name:'Forwarder'}});
  const grade=await db.employeeGrade.create({data:{orgId:forwarder,setId:set.id,code:'F',name:'Admin',nameKo:'Admin',nameEn:'Admin',nameVi:'Admin',sortOrder:0}});
  const admin=await db.employee.create({data:{orgId:forwarder,gradeId:grade.id,name:'Forwarder admin',orgRole:'ADMIN',status:'ACTIVE'}});
  await db.companyPartnerLink.create({data:{orgId:customerOrg,entityId:s.vendor.id,targetOrgId:forwarder,createdByEmployeeId:employee,matchMethod:'SELECTED'}});
  const local=await db.organization.create({data:{name:'Forwarder local customer',type:'MATERIAL_SUPPLIER',ownerOrgId:forwarder}});
  await db.companyPartnerLink.create({data:{orgId:forwarder,entityId:local.id,targetOrgId:customerOrg,createdByEmployeeId:admin.id,matchMethod:'SELECTED'}});
  const financial=async()=>Promise.all(['BankLedgerEntry','ExpenseRequest','PartnerTransactionCost','Invoice'].map(table=>db.$queryRawUnsafe(`SELECT coalesce(jsonb_agg(to_jsonb(t)),'[]'::jsonb) rows FROM "${table}" t`)));
  const before=await financial();
  const stops=[
   {id:'pack',kind:'PACKING_CENTER',place:'Incheon Export Packing Center',after:'ORIGIN_DOOR',arrangedBy:'CUSTOMER',pickup:'CUSTOMER_DELIVERS'},
   {id:'cfs',kind:'CFS',place:'Incheon CFS',after:'ORIGIN_DOOR'}
  ];
  const input={clientKey:randomUUID(),forwarderOrgId:forwarder,mode:'SEA',data:{incoterms:'CIP',shipmentType:'FCL',origin:'Sungwon Factory, Korea',destination:'Hanoi Factory, Vietnam',shipper:'SUNGWON INDUSTRY',consignee:'Buyer',cargo:'Garments',quantity:'12',weightKg:'30',cbm:'0.5',workScope:{start:'ORIGIN_DOOR',end:'DESTINATION_DOOR',stops}}};
  await assert.rejects(submitShippingRequest(db,customerOrg,employee,{...input,clientKey:randomUUID(),data:{...input.data,origin:'한글 주소'}}),/SHIPPING_ENGLISH_REQUIRED/);
  for(const incoterms of [undefined, null, '', 'UNKNOWN'])await assert.rejects(submitShippingRequest(db,customerOrg,employee,{...input,clientKey:randomUUID(),data:{...input.data,incoterms}}),/SHIPPING_INCOTERMS_REQUIRED/);
  await assert.rejects(submitShippingRequest(db,customerOrg,employee,{...input,clientKey:randomUUID(),mode:'AIR',data:{...input.data,shipmentType:'AIR',incoterms:'FOB'}}),/SHIPPING_INCOTERMS_REQUIRED/);
  const sent=await submitShippingRequest(db,customerOrg,employee,input);
  assert.equal(sent.ownerOrgId,forwarder);assert.equal(sent.receiptStatus,'PENDING');
  assert.equal((await submitShippingRequest(db,customerOrg,employee,input)).id,sent.id);
  await assert.rejects(submitShippingRequest(db,customerOrg,employee,{...input,data:{...input.data,cargo:'Changed'}}),/SHIPPING_CHANGED/);
  let job=(await db.$queryRawUnsafe('SELECT * FROM "FreightJob" WHERE id=$1',sent.id))[0];
  assert.equal(job.orgId,forwarder);assert.equal(job.createdByEmployeeId,null);assert.equal(job.requestCreatedByEmployeeId,employee);assert.equal(job.customerId,local.id);
  assert.equal((await listShippingRequests(db,forwarder,admin.id))[0].id,sent.id);
  assert.equal((await listShippingRequests(db,customerOrg,employee))[0].id,sent.id);
  await assert.rejects(saveJobBill(db,forwarder,admin.id,sent.id,{id:randomUUID(),kind:'MASTER',number:'Pending BL'}),/SHIPPING_NOT_ACCEPTED/);
  for(const incoterms of [undefined,null,'','UNKNOWN'])await assert.rejects(actOnShippingRequest(db,customerOrg,employee,sent.id,{action:'EDIT',version:1,mode:'SEA',data:{...input.data,incoterms}}),/SHIPPING_INCOTERMS_REQUIRED/);
  await actOnShippingRequest(db,customerOrg,employee,sent.id,{action:'EDIT',version:1,mode:'SEA',data:{...input.data,workScope:{start:'ORIGIN_DOOR',end:'DESTINATION_DOOR'},cargo:'Updated garments'}});
  await assert.rejects(actOnShippingRequest(db,forwarder,admin.id,sent.id,{action:'ACCEPT',version:1}),/SHIPPING_CHANGED/);
  await actOnShippingRequest(db,forwarder,admin.id,sent.id,{action:'ACCEPT',version:2});
  await actOnShippingRequest(db,forwarder,admin.id,sent.id,{action:'ACCEPT',version:2});
  job=(await db.$queryRawUnsafe('SELECT * FROM "FreightJob" WHERE id=$1',sent.id))[0];
  assert.equal(job.id,sent.id);assert.equal(job.receiptStatus,'ACCEPTED');assert.equal(job.version,3);
  await assert.rejects(actOnShippingRequest(db,customerOrg,employee,sent.id,{action:'EDIT',version:3,mode:'SEA',data:input.data}),/SHIPPING_ACCESS_DENIED/);
  await saveFreight(db,forwarder,admin.id,'jobs',{...job,clientKey:randomUUID(),status:'BOOKED',data:{...job.data,remark:'PRIVATE COST',margin:900,eta:'2026-12-01'}},job.id);
  const {saveJobOperationDetails}=require('../backend/dist/services/freightJobWorkflow');
  const current=await readShippingRequest(db,forwarder,admin.id,job.id);
  const requested=await readShippingRequest(db,customerOrg,employee,job.id);
  await assert.rejects(jobDetail(db,customerOrg,employee,job.id),/FREIGHT_NOT_FOUND/);
  assert.deepEqual(requested.request.data.workScope.stops,stops);
  assert.equal(Object.hasOwn(requested,'routeStops'),false);
  assert.equal(requested.current.data.eta,'2026-12-01');
  for(const key of ['remark','margin','customer','stagePartners','operationEdit'])assert.equal(requested.current.data[key],undefined);
  const pickupPartner=await db.organization.create({data:{name:'Korean Pickup Forwarder',type:'LOGISTICS_PROVIDER',ownerOrgId:forwarder}});
  await classifyLogistics(db,forwarder,pickupPartner.id);
  const assigned=await saveJobOperationDetails(db,forwarder,admin.id,job.id,{
   requestId:randomUUID(),version:current.version,fields:{stagePartners:{pickup:pickupPartner.id}}
  });
  assert.deepEqual(assigned.stagePartners,{pickup:pickupPartner.id});
  const task=await db.freightTransportTask.findFirstOrThrow({where:{jobId:job.id,orgId:forwarder,kind:'PICKUP'}});
  assert.equal(task.partnerId,pickupPartner.id);
  const afterAssignment=await readShippingRequest(db,customerOrg,employee,job.id);
  assert.deepEqual(afterAssignment.request,requested.request);
  assert.equal(Object.hasOwn(afterAssignment,'routeStops'),false);
  assert.equal(Object.hasOwn(afterAssignment,'stagePartners'),false);
  assert.equal((await shippingCharges(db,forwarder,admin.id,job.id)).rows.length,0);
  assert.deepEqual(await financial(),before);
  const handover={origin:{kind:'CFS',place:'Incheon consolidation depot',charge:'CUSTOMER'}};
  const confirmedStops=[{...stops[1],arrangedBy:'FORWARDER',pickup:'CUSTOMER_DELIVERS'}];
  const work={requestId:randomUUID(),version:assigned.version,fields:{confirmedHandover:handover,routeStops:confirmedStops}};
  const amended=await saveJobOperationDetails(db,forwarder,admin.id,job.id,work);
  assert.equal((await saveJobOperationDetails(db,forwarder,admin.id,job.id,work)).version,amended.version);
  const customerView=await readShippingRequest(db,customerOrg,employee,job.id);
  assert.deepEqual(customerView.routeStops,confirmedStops);
  assert.deepEqual(customerView.request,requested.request);
  assert.equal(Object.hasOwn(customerView,'stagePartners'),false);
  assert.equal(customerView.routeStopsMode,current.mode);assert.equal(customerView.routeStopsService,current.service);
  await assert.rejects(saveFreight(db,forwarder,admin.id,'jobs',{...amended,clientKey:randomUUID(),data:{...amended.data,workScope:{start:'ORIGIN_TERMINAL',end:'DESTINATION_TERMINAL',stops:[]}}},job.id),/SHIPPING_CONFIRMED_STOPS_OUTSIDE_SCOPE/);
  await saveJobOperationDetails(db,forwarder,admin.id,job.id,{requestId:randomUUID(),version:amended.version,fields:{routeStops:[]}});
  assert.deepEqual((await readShippingRequest(db,customerOrg,employee,job.id)).routeStops,[]);
  assert.deepEqual(customerView.confirmedHandover,handover);assert.deepEqual(customerView.request.data.workScope,input.data.workScope);
  assert.equal(customerView.data,undefined);assert.equal(customerView.events,undefined);assert.equal(customerView.shared,null);assert.equal(customerView.request.data.cargo,'Updated garments');
  const latest=(await db.$queryRawUnsafe('SELECT * FROM "FreightJob" WHERE id=$1',sent.id))[0];
  await saveJobOperationDetails(db,forwarder,admin.id,job.id,{requestId:randomUUID(),version:latest.version,fields:{workScope:{...latest.data.workScope,stops:[]}}});
  const unified=await readShippingRequest(db,customerOrg,employee,job.id);
  assert.equal(unified.scopeChanged,true);assert.deepEqual(unified.current.data.workScope.stops,[]);
  assert.deepEqual(unified.request,requested.request);assert.equal(unified.shared,null);
  assert.equal((await listShippingRequests(db,customerOrg,employee)).find(row=>row.id===job.id).scopeChanged,true);
  job=(await db.$queryRawUnsafe('SELECT * FROM "FreightJob" WHERE id=$1',sent.id))[0];
  await actOnShippingRequest(db,forwarder,admin.id,job.id,{action:'PUBLISH',version:job.version});
  const shared=await readShippingRequest(db,customerOrg,employee,job.id);
  assert.equal(shared.shared.status,'BOOKED');assert.equal(shared.shared.data.eta,'2026-12-01');assert.equal(shared.shared.data.remark,undefined);assert.equal(shared.shared.data.customer,undefined);
  await saveJobBill(db,forwarder,admin.id,job.id,{id:randomUUID(),kind:'MASTER',number:'BL-1'});
  const line={evidenceFiles:[await readyEvidence(db,forwarder,admin.id)],id:randomUUID(),direction:'SALES',description:'Ocean freight draft',currencyCode:'USD',amount:'99999999999999999999.9999'};
  await saveShippingCharge(db,forwarder,admin.id,job.id,line);
  await saveShippingCharge(db,forwarder,admin.id,job.id,line);
  const charges=await shippingCharges(db,forwarder,admin.id,job.id);
  assert.equal(charges.rows.length,1);assert.equal(charges.rows[0].amount,line.amount);
  await assert.rejects(shippingCharges(db,customerOrg,employee,job.id),/SHIPPING_ACCESS_DENIED/);
  await assert.rejects(saveShippingCharge(db,customerOrg,employee,job.id,line),/SHIPPING_ACCESS_DENIED/);
  await assert.rejects(saveShippingCharge(db,forwarder,admin.id,job.id,{...line,amount:'1e2'}),/SHIPPING_INVALID/);
  await assert.rejects(saveShippingCharge(db,forwarder,admin.id,job.id,{...line,amount:'1.5',version:99}),/SHIPPING_CHANGED/);
  const source=await freightDetail(db,forwarder,admin.id,'jobs',job.id);
  const doc=await issueFreightDocument(db,forwarder,admin.id,'jobs',job.id,{kind:'AN',clientKey:randomUUID(),version:source.version,revision:source.revision});
  assert.equal((await readShippingRequest(db,customerOrg,employee,job.id)).documents.length,0);
  await shareShippingDocument(db,forwarder,admin.id,job.id,{documentId:doc.id});
  await shareShippingDocument(db,forwarder,admin.id,job.id,{documentId:doc.id});
  const published=await readShippingRequest(db,customerOrg,employee,job.id);
  assert.equal(published.documents.length,1);assert.equal(published.documents[0].snapshot.snapshot.source.data.remark,undefined);
  assert.equal(published.documents[0].snapshot.snapshot.source.audit,undefined);
  await assert.rejects(shareShippingDocument(db,customerOrg,employee,job.id,{documentId:doc.id}),/SHIPPING_ACCESS_DENIED/);
  await assert.rejects(shareShippingDocument(db,forwarder,admin.id,job.id,{documentId:'unknown'}),/SHIPPING_NOT_FOUND/);
  const received=await saveFreight(db,forwarder,admin.id,'jobs',{clientKey:randomUUID(),mode:'AIR',service:'GENERAL',houseStatus:'NONE',customerId:local.id,status:'DRAFT',data:{origin:'HAN',destination:'ICN'} });
  assert.equal(received.receiptStatus,'ACCEPTED');assert.equal(received.requesterOrgId,customerOrg);assert.equal(received.requestCreatedByOrgId,forwarder);
  await assert.rejects(shareShippingDocument(db,forwarder,admin.id,received.id,{documentId:doc.id}),/SHIPPING_NOT_FOUND/);
  const history=await db.$queryRawUnsafe('SELECT * FROM "ShippingRequestEvent" WHERE "jobId"=$1 ORDER BY version',sent.id);
  assert.equal(history[0].actorOrgId,customerOrg);assert.equal(history[2].actorOrgId,forwarder);
  await assert.rejects(db.$executeRawUnsafe('DELETE FROM "ShippingRequestEvent" WHERE id=$1',history[0].id),/SHIPPING_HISTORY_IMMUTABLE/);
  await assert.rejects(db.$executeRawUnsafe('DELETE FROM "FreightJob" WHERE id=$1',sent.id),/SHIPPING_DELETE_BLOCKED|SHIPPING_APPROVAL_REQUIRED/);
  await assert.rejects(readShippingRequest(db,customerOrg,s.people.junior.id,'unknown'),/SHIPPING_NOT_FOUND/);
  await assert.rejects(readShippingRequest(db,forwarder,employee,sent.id),/ACTIVE_EMPLOYEE_REQUIRED/);
  const routes=new Map();let policy={MANUFACTURER:{ADMIN:[]}},context={organization:{id:customerOrg,type:'MANUFACTURER'},employee:{orgRole:'ADMIN'}};
  registerShippingRequestRoutes({delete:(path,fn)=>routes.set('delete:'+path,fn),get:(path,fn)=>routes.set('get:'+path,fn),post:(path,fn)=>routes.set('post:'+path,fn)},db,{requireOrgRole:async()=>context,actorId:()=>context.organization.id===customerOrg?employee:context.organization.type==='BRAND'?brandActor.id:admin.id,loadPolicy:async()=>({policy})});
  await assert.rejects(routes.get('get:/shipping-requests')({},{json:()=>{}}),/SHIPPING_ACCESS_DENIED/);
  policy={MANUFACTURER:{ADMIN:['SHIPPING_REQUEST']}};let listed;
  await routes.get('get:/shipping-requests')({},{json:value=>{listed=value;}});assert.equal(listed.length,2);
  context={organization:{id:forwarder,type:'SERVICE'},employee:{orgRole:'ADMIN'}};policy={SERVICE:{ADMIN:['CUSTOMER']}};
  await assert.rejects(routes.get('get:/shipping-requests')({},{json:()=>{}}),/SHIPPING_ACCESS_DENIED/);
  await db.employee.update({where:{id:admin.id},data:{status:'SUSPENDED'}});
  await assert.rejects(listShippingRequests(db,forwarder,admin.id),/ACTIVE_EMPLOYEE_REQUIRED/);
  assert.deepEqual(await financial(),before);
  await db.employee.update({where:{id:admin.id},data:{status:'ACTIVE'}});
  const brandOrg=await db.organization.create({data:{type:'BRAND',name:'Brand requester'}});
  const brandSet=await db.employeeGradeSet.create({data:{orgId:brandOrg.id,code:'B',name:'Brand'}}),brandGrade=await db.employeeGrade.create({data:{orgId:brandOrg.id,setId:brandSet.id,code:'B',name:'Admin',nameKo:'Admin',nameEn:'Admin',nameVi:'Admin',sortOrder:0}});
  const brandActor=await db.employee.create({data:{orgId:brandOrg.id,gradeId:brandGrade.id,name:'Brand admin',orgRole:'ADMIN',status:'ACTIVE'}});
  const brandCustomer=await db.organization.create({data:{name:'Local brand customer',type:'MATERIAL_SUPPLIER',ownerOrgId:forwarder}});await db.companyPartnerLink.create({data:{orgId:forwarder,entityId:brandCustomer.id,targetOrgId:brandOrg.id,createdByEmployeeId:admin.id,matchMethod:'SELECTED'}});
  const brand=await submitShippingRequest(db,brandOrg.id,brandActor.id,{...input,clientKey:randomUUID(),mode:'AIR',data:{...input.data,cargoSchemaVersion:1,shipmentType:'AIR',transportService:'EXPRESS',customerRole:'shipper',shipperParty:{name:'Brand',id:99999,internalCost:99},weightKg:'20',packages:[{quantity:'2',lengthM:'1',widthM:'0.5',heightM:'0.25'}]}});
  const brandJob=(await db.$queryRawUnsafe('SELECT * FROM "FreightJob" WHERE id=$1',brand.id))[0];assert.equal(brandJob.service,'EXPRESS');assert.equal(brandJob.customerId,brandCustomer.id);assert.equal(brandJob.data.shipperId,brandCustomer.id);assert.equal(brandJob.data.cbm,'0.250000');assert.equal(brandJob.data.shipperParty.id,undefined);
  context={organization:{id:brandOrg.id,type:'BRAND'},employee:{orgRole:'ADMIN'}};policy={BRAND:{ADMIN:[]}};await assert.rejects(routes.get('get:/shipping-requests')({},{json:()=>{}}),/SHIPPING_ACCESS_DENIED/);
  policy={BRAND:{ADMIN:['SHIPPING_REQUEST']}};await routes.get('get:/shipping-requests')({},{json:value=>{listed=value;}});assert.equal(listed.some(row=>row.id===brand.id),true);
  const pickupData={...input.data,origin:'',routeLocations:{DESTINATION_DOOR:input.data.destination},cargoSchemaVersion:1,outOfGauge:false,containers:[{size:'20',type:'DC',count:'1'}]};
  const submitPickup=data=>submitShippingRequest(db,customerOrg,employee,{...input,clientKey:randomUUID(),data});
  for(const routeStops of [
   [],[stops[1]],[{...stops[0],place:'  '}],[{...stops[0],after:'ORIGIN_TERMINAL'}]
  ])await assert.rejects(submitPickup({...pickupData,workScope:{...pickupData.workScope,stops:routeStops}}),/SHIPPING_ROUTE_REQUIRED/);
  await assert.rejects(submitPickup({...pickupData,destination:'',routeLocations:{}}),/SHIPPING_ROUTE_REQUIRED/);
  await assert.rejects(submitPickup({...pickupData,routeLocations:undefined,workScope:{...pickupData.workScope,stops:[]}}),/TRANSPORT_REQUIRED/);
  const depotOnly=await submitPickup(pickupData);
  const depotRequest=await readShippingRequest(db,customerOrg,employee,depotOnly.id);
  assert.deepEqual(depotRequest.request.data.workScope.stops,stops);
  assert.equal(depotRequest.request.data.origin||'','');
  assert.equal(depotRequest.request.data.routeLocations?.ORIGIN_DOOR||'','');
  const accepted=await actOnShippingRequest(db,forwarder,admin.id,depotOnly.id,{action:'ACCEPT',version:depotRequest.version});
  const depotWork=await saveJobOperationDetails(db,forwarder,admin.id,depotOnly.id,{
   requestId:randomUUID(),version:accepted.version,fields:{stagePartners:{pickup:pickupPartner.id}}
  });
  assert.equal(depotWork.stagePartners.pickup,pickupPartner.id);
  assert.deepEqual((await readShippingRequest(db,customerOrg,employee,depotOnly.id)).request,depotRequest.request);
  assert.deepEqual(await financial(),before);
 }finally{await f.close();}
});

test('shipping migration preserves pre-existing transport rows, document snapshots, audits and financial records',async()=>{
 let previous,jobId;
 const f=await changeApprovalFixture({beforeMigration:async(f,migration)=>{
  if(migration.version!=='20261108030000_shipping_request_jobs')return;
  const s=await seedChangeApproval(f.db),org=s.company.id,actor=s.people.admin.id;
  // Historical seed predates the common allocator; keep its original JOB label.
  const historicalDb={employee:f.db.employee,$transaction:(run,options)=>f.db.$transaction(tx=>run({...tx,$queryRawUnsafe:(sql,...args)=>sql.includes('baro_allocate_document_number')?Promise.resolve([{number:'JOB-000001'}]):tx.$queryRawUnsafe(sql,...args)}),options)};
  const job=await saveFreight(historicalDb,org,actor,'jobs',{clientKey:randomUUID(),mode:'AIR',service:'GENERAL',houseStatus:'NONE',customerId:s.vendor.id,status:'DRAFT',data:{origin:'HAN',destination:'ICN',remark:'Existing internal note'}});jobId=job.id;
  // Current read services exclude deletion tombstones; the historical schema
  // predates that helper. Supply only this read predicate for the seed phase.
  await f.pg.exec('CREATE OR REPLACE FUNCTION baro_shipping_active(text) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT true $$');
  // No removal events existed in this schema. Drop the temporary read view
  // before applying the actual migrations, including the removal table.
  await f.pg.exec(`CREATE TEMP VIEW "ShippingDocumentRemoval" AS SELECT NULL::integer "orgId", NULL::text "sourceKind", NULL::text "sourceId" WHERE false`);
  const source=await freightDetail(f.db,org,actor,'jobs',job.id);
  await issueFreightDocument(f.db,org,actor,'jobs',job.id,{kind:'AN',clientKey:randomUUID(),version:source.version,revision:source.revision});
  await f.pg.exec('DROP VIEW pg_temp."ShippingDocumentRemoval"');
  previous=await Promise.all(['FreightJob','FreightDocument','FreightAudit','BankLedgerEntry','ExpenseRequest','Invoice','TransportExchange'].map(table=>f.db.$queryRawUnsafe(`SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY id),'[]'::jsonb) rows FROM "${table}" t`)));
 }});try{
  const after=await Promise.all(['FreightJob','FreightDocument','FreightAudit','BankLedgerEntry','ExpenseRequest','Invoice','TransportExchange'].map(table=>f.db.$queryRawUnsafe(`SELECT coalesce(jsonb_agg(${table==='FreightJob'?"to_jsonb(t)-ARRAY['receiptStatus','requesterOrgId','requestCreatedByOrgId','requestCreatedByEmployeeId','requestSnapshot','sharedSnapshot','originPortCode','destinationPortCode']":"to_jsonb(t)"} ORDER BY id),'[]'::jsonb) rows FROM "${table}" t`)));
  assert.deepEqual(after,previous);
  const row=(await f.db.$queryRawUnsafe('SELECT "receiptStatus","requesterOrgId" FROM "FreightJob" WHERE id=$1',jobId))[0];assert.equal(row.receiptStatus,'ACCEPTED');assert.equal(row.requesterOrgId,null);
 }finally{await f.close();}
});

test('SR Incoterms are mandatory on create and edit without changing the saved revision',async()=>{
 const f=await changeApprovalFixture();try{
  const db=f.db,s=await seedChangeApproval(db),customerOrg=s.company.id,employee=s.people.admin.id,forwarder=s.other.id;
  await db.organization.update({where:{id:customerOrg},data:{type:'MANUFACTURER'}});
  const set=await db.employeeGradeSet.create({data:{orgId:forwarder,code:'F',name:'Forwarder'}});
  const grade=await db.employeeGrade.create({data:{orgId:forwarder,setId:set.id,code:'F',name:'Admin',nameKo:'Admin',nameEn:'Admin',nameVi:'Admin',sortOrder:0}});
  const admin=await db.employee.create({data:{orgId:forwarder,gradeId:grade.id,name:'Forwarder admin',orgRole:'ADMIN',status:'ACTIVE'}});
  await db.companyPartnerLink.create({data:{orgId:customerOrg,entityId:s.vendor.id,targetOrgId:forwarder,createdByEmployeeId:employee,matchMethod:'SELECTED'}});
  const local=await db.organization.create({data:{name:'Forwarder local customer',type:'MATERIAL_SUPPLIER',ownerOrgId:forwarder}});
  await db.companyPartnerLink.create({data:{orgId:forwarder,entityId:local.id,targetOrgId:customerOrg,createdByEmployeeId:admin.id,matchMethod:'SELECTED'}});
  const input={clientKey:randomUUID(),forwarderOrgId:forwarder,mode:'SEA',data:{incoterms:'CIP',shipmentType:'FCL',origin:'Sungwon Factory, Korea',destination:'Hanoi Factory, Vietnam',shipper:'SUNGWON INDUSTRY',consignee:'Buyer',cargo:'Garments',quantity:'12',weightKg:'30',cbm:'0.5',workScope:{start:'ORIGIN_DOOR',end:'DESTINATION_DOOR'}}};
  for(const incoterms of [undefined,null,'','UNKNOWN'])await assert.rejects(submitShippingRequest(db,customerOrg,employee,{...input,clientKey:randomUUID(),data:{...input.data,incoterms}}),/SHIPPING_INCOTERMS_REQUIRED/);
  for(const [mode,transportService] of [['ROAD','GENERAL'],['AIR','EXPRESS']]){
   const data={...input.data,incoterms:undefined,shipmentType:mode,transportService};
   const door=await submitShippingRequest(db,customerOrg,employee,{...input,clientKey:randomUUID(),mode,data});
   await actOnShippingRequest(db,customerOrg,employee,door.id,{action:'EDIT',version:1,mode,data:{...data,cargo:'New Goods'}});
   const actual=(await db.$queryRawUnsafe('SELECT version,service FROM "FreightJob" WHERE id=$1',door.id))[0];
   assert.equal(actual.version,2);assert.equal(actual.service,transportService);
  }
  const saved=await submitShippingRequest(db,customerOrg,employee,input);
  for(const incoterms of [undefined,null,'','UNKNOWN'])await assert.rejects(actOnShippingRequest(db,customerOrg,employee,saved.id,{action:'EDIT',version:1,mode:'SEA',data:{...input.data,incoterms}}),/SHIPPING_INCOTERMS_REQUIRED/);
  const row=(await db.$queryRawUnsafe('SELECT version,data FROM "FreightJob" WHERE id=$1',saved.id))[0];assert.equal(row.version,1);assert.equal(row.data.incoterms,'CIP');
  assert.equal((await submitShippingRequest(db,customerOrg,employee,input)).id,saved.id);
 }finally{await f.close();}
});
