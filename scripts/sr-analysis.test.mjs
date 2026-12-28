import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {prismaPGlite} from './helpers/prisma-pglite.mjs';
import {srCandidates,fillSr} from '../frontend/src/utils/srDraft.mjs';
import {purgeSr,srRoutes,claimSr,finishSr,srResult} from '../backend/dist/services/srAnalysis.js';
const master=srResult({kind:'MASTER',shipper:'Forwarder',consignee:'Agent',weightKg:'7000',origin:'Busan'});
const house={...srResult({kind:'HOUSE',shipper:'Factory',consignee:'Store',weightKg:'600'}),role:'HOUSE',name:'h.pdf'};
test('Master never supplies parties or consolidated totals. House works in either order',()=>{
 assert.deepEqual(master.data,{origin:'Busan'});
 assert.deepEqual(srCandidates([master]),{});
 for(const list of [[master,house],[house,master]]){
  const r=srCandidates(list);
  assert.equal(r.shipper[0].value,'Factory');assert.equal(r.consignee[0].value,'Store');
  assert.equal(r.weightKg[0].value,'600');
 }
});
test('Direct requires confirmation and is incompatible with other bills',()=>{
 const bl={...house,kind:'BL',role:''};
 assert.equal(srCandidates([bl]),null);
 bl.role='DIRECT';
 assert.equal(srCandidates([bl]).shipper[0].value,'Factory');
 for(const f of [master,house,{kind:'MIXED'},bl])assert.equal(srCandidates([bl,f]),null);
 assert.equal(srCandidates([house,house]),null);
});
test('commercial parties ignored, conflicting gross weights kept with source',()=>{
 const inv={...srResult({kind:'INVOICE',shipper:'Seller',consignee:'Buyer',weightKg:'610',customerId:5}),name:'i.pdf'};
 assert.deepEqual(inv.data,{weightKg:'610'});
 assert.deepEqual(srCandidates([inv,house]).weightKg,[{value:'610',sources:['i.pdf']},{value:'600',sources:['h.pdf']}]);
});
test('manual entries and work scope preserved, only exact port matches used',()=>{
 const workScope={start:'ORIGIN_DOOR',end:'DESTINATION_DOOR'};
 const job={mode:'SEA',customerId:8,data:{workScope,shipperId:8,weightKg:'25',quantity:'0',unit:'PKG'}};
 const data=fillSr(job,{...house.data,origin:'Busan',quantity:'25',unit:'CTN'}, {Busan:{name:'Busan',code:'KRPUS'}},['CTN']).data;
 assert.equal(data.shipperParty,undefined);assert.equal(data.consigneeParty.name,'Store');assert.equal(data.weightKg,'25');
 assert.equal(data.unit,'CTN');assert.equal(data.originPortCode,'KRPUS');assert.deepEqual(data.workScope,workScope);
});
test('private pre-job queue validates files, scopes reads, checks lease and drops original',async()=>{
 const f=await prismaPGlite();
 try{
  await f.pg.exec('CREATE TABLE "Organization"(id integer primary key);CREATE TABLE "Employee"(id integer,"orgId" integer,primary key(id,"orgId"));INSERT INTO "Organization" VALUES(1);INSERT INTO "Employee" VALUES(2,1);');
  await f.pg.exec(readFileSync('backend/prisma/migrations/20261227010000_sr_analysis/migration.sql','utf8'));
  const routes={},scope={orgId:1,actorId:2};
  srRoutes((method,path,fn)=>routes[method]=fn,f.db);
  const body={mime:'application/pdf',base64:Buffer.from('%PDF-1.7').toString('base64')};
  await assert.rejects(routes.post(scope,{body:{...body,mime:'image/png'}}));
  const {id}=await routes.post(scope,{body}),req={params:{id}};
  for(const wrong of [{orgId:1,actorId:3},{orgId:2,actorId:2}])await assert.rejects(routes.get(wrong,req));
  assert.equal(await claimSr(f.db,2),null);
  const job=await claimSr(f.db,1);
  assert.equal(job.id,'sr:'+id);assert.equal(job.base64,body.base64);
  const finish=leaseToken=>finishSr(f.db,id,{leaseToken,result:{kind:'MASTER',shipper:'Agent'}},async org=>assert.equal(org,1));
  await assert.rejects(finish('wrong'));
  await finish(job.leaseToken);
  assert.deepEqual(await routes.get(scope,req),{status:'READY',result:{kind:'MASTER',data:{}}});
  assert.equal((await f.pg.query('SELECT base64 FROM "SrAnalysis"')).rows[0].base64,null);
  await purgeSr(f.db);
  assert.equal((await f.pg.query('SELECT id FROM "SrAnalysis"')).rows.length,1);
  await f.pg.exec(`UPDATE "SrAnalysis" SET "createdAt"=now()-interval '61 minutes'`);
  await purgeSr(f.db);
  assert.equal((await f.pg.query('SELECT id FROM "SrAnalysis"')).rows.length,0);
 }finally{await f.close();}
});

test('SR batch checks signatures, duplicate bytes, capacity and document relevance',async()=>{
 const {screenSrFile,usableSrResult}=await import('../frontend/src/utils/srDraft.mjs');
 const pdf=name=>new File(['%PDF-1.7'],name,{type:'application/pdf'});
 const first=await screenSrFile(pdf('one.pdf'),[]);
 assert.ok(first.key);
 for(const [ext,hex,type] of [['xls','d0cf11e0a1b11ae1','application/vnd.ms-excel'],['xlsx','504b0304','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet']]){
  const checked=await screenSrFile(new File([Buffer.from(hex,'hex')],'list.'+ext),[]);
  assert.equal(checked.mime,type);
  assert.equal((await screenSrFile(new File(['%PDF-'],'list.'+ext),[])).error,'invalid');
 }
 assert.equal((await screenSrFile(pdf('two.pdf'),[first])).error,'duplicate');
 assert.equal((await screenSrFile(new File(['wrong'],'a.pdf',{type:'application/pdf'}),[])).error,'invalid');
 assert.equal((await screenSrFile(pdf('a.pdf'),Array(5).fill({}))).error,'limit');
 for(const kind of ['MIXED','UNKNOWN','INVOICE','PACKING'])assert.equal(usableSrResult({kind,data:{number:'A'}}),false);
 for(const kind of ['HOUSE','BL','INVOICE','PACKING'])assert.equal(usableSrResult({kind,data:{cargo:'Shoes'}}),true);
 assert.ok(usableSrResult(master));
});
