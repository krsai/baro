import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {changeApprovalFixture,seedChangeApproval} from './helpers/change-approval-fixture.mjs';
const require=createRequire(import.meta.url),{correctedRow,changes,correct,inspect}=require('../backend/scripts/lib/human-text-maintenance');
const address='26-3, EONJU-RO 170-GIL, GANGNAM-GU, SEOUL, REPUBLIC OF KOREA',canonical='26-3, Eonju-Ro 170-Gil, Gangnam-Gu, Seoul, Republic Of Korea';
test('stored correction separates company/person/address/port codes and preserves monetary, identity and file values',()=>{
 const orgs=new Map([[1,{id:1,partyKind:'CORPORATE'}],[2,{id:2,partyKind:'INDIVIDUAL'}]]);
 const p={name:'THE SAN',address,contactName:'KIM HYUK',phone:'+82 0216000329',email:'Exact@EXAMPLE.com'},block=[p.name,p.address,[p.contactName,p.phone,p.email].join(' / ')].join('\n');
 const row={id:'job-1',orgId:1,customerId:1,number:'DEXL-JOB-2612001',version:3,data:{shipperId:1,shipperParty:p,shipper:block,workDetails:{shipper:block},origin:address,routeLocations:{ORIGIN_DOOR:address,ORIGIN_TERMINAL:'INCHEON (KRINC)'},routeLocationDetails:{ORIGIN_DOOR:{label:'THE SAN ('+address+')',contactName:'KIM HYUK',phone:p.phone}}},requestSnapshot:{data:{shipperId:1,shipperParty:p,shipper:block}}};
 const next=correctedRow('FreightJob',row,orgs);
 assert.equal(next.data.shipperParty.name,'THE SAN');assert.equal(next.data.shipperParty.address,canonical);assert.equal(next.data.shipperParty.contactName,'Kim Hyuk');
 assert.equal(next.data.shipper,'THE SAN\n'+canonical+'\nKim Hyuk / '+p.phone+' / '+p.email);
 assert.equal(next.data.workDetails.shipper,next.data.shipper);assert.equal(next.requestSnapshot.data.shipper,next.data.shipper);
 assert.equal(next.data.routeLocations.ORIGIN_TERMINAL,'Incheon (KRINC)');assert.equal(next.data.routeLocationDetails.ORIGIN_DOOR.label,'THE SAN ('+canonical+')');
 assert.equal(next.version,row.version);assert.equal(next.number,row.number);assert.ok(changes(row,next).length);
 const invoice={id:'invoice-1',sellerOrgId:1,buyerOrgId:2,snapshot:{fields:{seller:{name:'the san',address,contactName:'AT MAI'},buyer:{name:'AT NGUYỄN VĂN AN',address},bankAccountSnapshot:{bankName:'vcb',accountNumber:'Case-001',accountHolder:'at mai'}},total:'100.00',file:{name:'RAW FILE.PDF',address:'ORIGINAL ADDRESS'}}};
 const fixed=correctedRow('Invoice',invoice,orgs);
 assert.equal(fixed.snapshot.fields.seller.name,'THE SAN');assert.equal(fixed.snapshot.fields.buyer.name,'At Nguyễn Văn An');assert.equal(fixed.snapshot.fields.seller.contactName,'At Mai');assert.equal(fixed.snapshot.fields.bankAccountSnapshot.accountHolder,'AT MAI');
 assert.equal(fixed.snapshot.fields.bankAccountSnapshot.accountNumber,'Case-001');assert.equal(fixed.snapshot.total,'100.00');assert.deepEqual(fixed.snapshot.file,invoice.snapshot.file);
 assert.throws(()=>changes({name:'Original'},{name:'Replacement'}),/TEXT_CASE_NON_CASE_CHANGE/);
 assert.throws(()=>changes({value:1},{value:2}),/TEXT_CASE_NON_CASE_CHANGE/);
 assert.deepEqual(correctedRow('Invoice',fixed,orgs),fixed,'correction is idempotent');
});
test('maintenance fully rolls back rehearsal, journals originals, preserves all other tables/guards, and refuses stale undo',async()=>{
 const f=await changeApprovalFixture();try{
  const db=f.db,s=await seedChangeApproval(db);
  // Seed legacy text through the actual master paths; no disabled guard or fake source IDs.
  await db.organization.update({where:{id:s.company.id},data:{address,representative:'AT MAI'}});
  const before=await db.organization.findUnique({where:{id:s.company.id}}),allBefore=await db.organization.findMany({orderBy:{id:'asc'}});
  assert.ok((await inspect(db)).rows>0);
  const rehearsal=await correct({db});assert.equal(rehearsal.action,'verified-rollback');assert.equal(rehearsal.guardsRestored,true);
  assert.deepEqual(await db.organization.findMany({orderBy:{id:'asc'}}),allBefore);
  assert.equal((await db.$queryRawUnsafe("SELECT to_regclass('\"HumanTextCaseCorrection\"')::text AS name"))[0].name,null);
  await assert.rejects(correct({db,apply:true,expectedPlan:'0'.repeat(64)}),/TEXT_CASE_PLAN_CHANGED/);
  await assert.rejects(correct({db,apply:true,afterUpdates:tx=>tx.employee.update({where:{id:s.people.admin.id},data:{phone:'999'}})}),/TEXT_CASE_UNRELATED_DATA_CHANGED/);
  assert.deepEqual(await db.organization.findMany({orderBy:{id:'asc'}}),allBefore,'unexpected side effects roll back every correction');
  const applied=await correct({db,apply:true,expectedPlan:rehearsal.planHash});assert.equal(applied.unrelatedDataPreserved,true);assert.equal(applied.originalsStored,applied.rows);
  const after=await db.organization.findUnique({where:{id:s.company.id}});assert.equal(after.representative,'At Mai');assert.equal(after.address,canonical);
  assert.equal((await inspect(db)).rows,0);assert.equal((await correct({db,apply:true})).rows,0);
  await assert.rejects(db.$executeRawUnsafe('DELETE FROM "HumanTextCaseCorrection"'),/TEXT_CASE_AUDIT_IMMUTABLE/);
  await correct({db,apply:true,rollbackRunId:applied.runId});assert.deepEqual(await db.organization.findUnique({where:{id:s.company.id}}),before);
  const again=await correct({db,apply:true});await db.organization.update({where:{id:s.company.id},data:{phone:'0123456'}});
  await assert.rejects(correct({db,apply:true,rollbackRunId:again.runId}),/TEXT_CASE_SOURCE_CHANGED|TEXT_CASE_UNRELATED_DATA_CHANGED/);
  assert.equal((await db.organization.findUnique({where:{id:s.company.id}})).phone,'0123456');
 }finally{await f.close();}
});
