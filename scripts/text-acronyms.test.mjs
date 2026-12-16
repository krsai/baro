import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {randomUUID,createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {changeApprovalFixture,seedChangeApproval} from './helpers/change-approval-fixture.mjs';
const require=createRequire(import.meta.url);
const {readTextAcronyms,readTextNormalizationSettings,saveTextAcronyms,validateTextAcronyms,registerTextAcronymRoutes}=require('../backend/dist/services/textAcronyms');
const {createHumanTextCaseInput}=require('../backend/dist/middleware/humanTextCase');
const {defaultTextAcronyms}=require('../backend/dist/utils/textAcronyms');
const {setTextAcronyms,setProtectedTextCodes,titleCaseWords}=require('../backend/dist/utils/humanTextCase');

test('NAS dictionary rollout is additive, audited and does not undo later edits',async()=>{
 const f=await changeApprovalFixture(),db=f.db;
 try{
  assert.equal(defaultTextAcronyms.find(row=>row.acronym==='NAS')?.expansion,'Network Attached Storage');
  setTextAcronyms(defaultTextAcronyms);
  for(const value of ['nas','Nas','nAs','NAS'])assert.equal(titleCaseWords(value),'NAS');
  const sql=readFileSync('backend/prisma/migrations/20261208010000_nas_acronym/migration.sql','utf8');
  const original={revision:7,meaningLanguagesVersion:1,entries:[{acronym:'ZZ',expansion:'Keep',meaning:'Keep'}]};
  await db.systemSetting.create({data:{key:'TEXT_ACRONYMS:1',value:original}});
  await f.pg.exec(sql);await f.pg.exec(sql);
  const saved=(await db.systemSetting.findUnique({where:{key:'TEXT_ACRONYMS:1'}})).value;
  assert.equal(saved.revision,8);assert.deepEqual(saved.entries[0],original.entries[0]);
  assert.equal(saved.entries.find(row=>row.acronym==='NAS').expansion,'Network Attached Storage');
  const audit=(await db.systemSetting.findUnique({where:{key:'TEXT_ACRONYMS_AUDIT:nas-v1'}})).value;
  assert.deepEqual(audit.before,original);assert.deepEqual(audit.after,saved);
  const removed={...saved,revision:9,entries:original.entries};
  await db.systemSetting.update({where:{key:'TEXT_ACRONYMS:1'},data:{value:removed}});await f.pg.exec(sql);
  assert.deepEqual((await db.systemSetting.findUnique({where:{key:'TEXT_ACRONYMS:1'}})).value,removed);
  await db.systemSetting.delete({where:{key:'TEXT_ACRONYMS_AUDIT:nas-v1'}});
  const custom={...removed,entries:[{acronym:'nas',expansion:'Custom Network Attached Storage',meaning:'Keep'}]};
  await db.systemSetting.update({where:{key:'TEXT_ACRONYMS:1'},data:{value:custom}});await f.pg.exec(sql);
  assert.deepEqual((await db.systemSetting.findUnique({where:{key:'TEXT_ACRONYMS:1'}})).value,custom);
 }finally{await f.close();}
});

test('CY dictionary rollout is additive, audited and does not undo later edits',async()=>{
 const f=await changeApprovalFixture(),db=f.db;
 try{
  assert.equal(defaultTextAcronyms.find(row=>row.acronym==='CY')?.expansion,'Container Yard');
  const sql=readFileSync('backend/prisma/migrations/20261203030000_shipping_cy_acronym/migration.sql','utf8');
  const original={revision:7,meaningLanguagesVersion:1,entries:[{acronym:'ZZ',expansion:'Keep',meaning:'Keep'}]};
  await db.systemSetting.create({data:{key:'TEXT_ACRONYMS:1',value:original}});
  await f.pg.exec(sql);await f.pg.exec(sql);
  const saved=(await db.systemSetting.findUnique({where:{key:'TEXT_ACRONYMS:1'}})).value;
  assert.equal(saved.revision,8);assert.deepEqual(saved.entries[0],original.entries[0]);
  assert.equal(saved.entries.find(row=>row.acronym==='CY').expansion,'Container Yard');
  const audit=(await db.systemSetting.findUnique({where:{key:'TEXT_ACRONYMS_AUDIT:shipping-cy-v1'}})).value;
  assert.deepEqual(audit.before,original);assert.deepEqual(audit.after,saved);
  const removed={...saved,revision:9,entries:original.entries};
  await db.systemSetting.update({where:{key:'TEXT_ACRONYMS:1'},data:{value:removed}});await f.pg.exec(sql);
  assert.deepEqual((await db.systemSetting.findUnique({where:{key:'TEXT_ACRONYMS:1'}})).value,removed);
  await db.systemSetting.delete({where:{key:'TEXT_ACRONYMS_AUDIT:shipping-cy-v1'}});
  const custom={...removed,entries:[{acronym:'cy',expansion:'Custom Container Yard',meaning:'Keep'}]};
  await db.systemSetting.update({where:{key:'TEXT_ACRONYMS:1'},data:{value:custom}});await f.pg.exec(sql);
  assert.deepEqual((await db.systemSetting.findUnique({where:{key:'TEXT_ACRONYMS:1'}})).value,custom);
 }finally{await f.close();}
});

test('shipping party dictionary migration adds missing entries once and preserves custom entries and audits',async()=>{
 const f=await changeApprovalFixture(),db=f.db;
 try{
  for(const acronym of ['SHPR','CNEE','NOTIFY'])assert.ok(defaultTextAcronyms.some(row=>row.acronym===acronym));
  const original={revision:4,meaningLanguagesVersion:1,entries:[{acronym:'SHPR',expansion:'Custom Shipper',meaningKo:'사용자 원문'},{acronym:'ZZ',expansion:'',meaning:'Keep'}]};
  await db.systemSetting.create({data:{key:'TEXT_ACRONYMS:1',value:original}});
  const sql=readFileSync('backend/prisma/migrations/20261202070000_shipping_party_acronyms/migration.sql','utf8');
  await f.pg.exec(sql);await f.pg.exec(sql);
  const row=await db.systemSetting.findUnique({where:{key:'TEXT_ACRONYMS:1'}});
  assert.equal(row.value.revision,5);
  assert.deepEqual(row.value.entries.slice(0,2),original.entries);
  assert.deepEqual(row.value.entries.map(entry=>entry.acronym).sort(),['CNEE','NOTIFY','SHPR','ZZ']);
  const audit=await db.systemSetting.findUnique({where:{key:'TEXT_ACRONYMS_AUDIT:shipping-parties-v1'}});
  assert.deepEqual(audit.value.before,original);assert.deepEqual(audit.value.after,row.value);
  const edited={...row.value,revision:6,entries:row.value.entries.filter(entry=>entry.acronym!=='NOTIFY')};
  await db.systemSetting.update({where:{key:'TEXT_ACRONYMS:1'},data:{value:edited}});
  await f.pg.exec(sql);
  assert.deepEqual((await db.systemSetting.findUnique({where:{key:'TEXT_ACRONYMS:1'}})).value,edited,'A later explicit removal is not undone');
 }finally{await f.close();}
});

test('dictionary revisions, exact mixed spelling, empty expansions, audit, retry and rollback use Railway-compatible transactions',async()=>{
 const f=await changeApprovalFixture(),db=f.db;
 try{
  const initial=await readTextAcronyms(db);assert.equal(initial.revision,0);assert.ok(initial.entries.find(row=>row.acronym==='CT'&&row.expansion==='Contract Time'));assert.equal(await db.systemSetting.count({where:{key:{startsWith:'TEXT_ACRONYMS'}}}),0);
  const input={revision:0,clientKey:randomUUID(),entries:[{acronym:'iOS',expansion:'',meaning:''},{acronym:'BOM',expansion:'Bill Of Materials',meaning:'자재 명세서'}]};
  const saved=await saveTextAcronyms(db,input,'system@test');assert.equal(saved.revision,1);assert.equal((await readTextAcronyms(db)).entries.find(row=>row.acronym==='iOS').expansion,'');
  const legacyHash=createHash('sha256').update(JSON.stringify(validateTextAcronyms(input).map(({acronym,expansion,meaning})=>({acronym,expansion,meaning})))).digest('hex');
  const oldReceipt=await db.systemSetting.findUnique({where:{key:'TEXT_ACRONYMS_AUDIT:'+input.clientKey}});
  await db.systemSetting.update({where:{key:oldReceipt.key},data:{value:{...oldReceipt.value,hash:legacyHash}}});
  assert.deepEqual(await saveTextAcronyms(db,input,'system@test'),saved);assert.equal(await db.systemSetting.count({where:{key:{startsWith:'TEXT_ACRONYMS'}}}),2);
  await assert.rejects(saveTextAcronyms(db,{...input,clientKey:randomUUID()},'system@test'),/TEXT_ACRONYMS_CHANGED/);
  await assert.rejects(saveTextAcronyms(db,{...input,entries:[]},'system@test'),/TEXT_ACRONYMS_RETRY_MISMATCH/);
  await assert.rejects(saveTextAcronyms(db,input,'other@test'),/TEXT_ACRONYMS_RETRY_MISMATCH/);
  for(const entries of [[{acronym:'Bom',expansion:'',meaning:''}],[{acronym:'BOM',expansion:'',meaning:''},{acronym:'BoM',expansion:'',meaning:''}],[{acronym:'<BOM>',expansion:'',meaning:''}],[{acronym:'BOM',expansion:'x'.repeat(501),meaning:''}]])assert.throws(()=>validateTextAcronyms({...input,entries}),/INVALID_TEXT_ACRONYMS/);
  const req={method:'POST',path:'/expense-requests',body:{remark:'iOS IOS ios BOM bom COTTON'},is:()=>true};let called=0;
  await createHumanTextCaseInput(db)(req,{},error=>{assert.equal(error,undefined);called++;});assert.equal(called,1);assert.equal(req.body.remark,'iOS iOS iOS BOM BOM Cotton');
  const receipt=await db.systemSetting.findUnique({where:{key:'TEXT_ACRONYMS_AUDIT:'+input.clientKey}});assert.equal(receipt.value.actor,'system@test');assert.equal(receipt.value.before.revision,0);assert.equal(receipt.value.after.revision,1);
  await f.pg.exec(`CREATE FUNCTION reject_acronym_audit() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.key LIKE 'TEXT_ACRONYMS_AUDIT:%' THEN RAISE EXCEPTION 'FORCED_AUDIT_FAILURE'; END IF; RETURN NEW; END $$; CREATE TRIGGER test_acronym_audit BEFORE INSERT ON "SystemSetting" FOR EACH ROW EXECUTE FUNCTION reject_acronym_audit();`);
  await assert.rejects(saveTextAcronyms(db,{revision:1,clientKey:randomUUID(),entries:[]},'system@test'),/FORCED_AUDIT_FAILURE/);assert.deepEqual(await readTextAcronyms(db),saved);assert.equal(await db.systemSetting.count({where:{key:{startsWith:'TEXT_ACRONYMS'}}}),2);
  assert.equal(titleCaseWords('BOM iOS'),'BOM iOS');
 }finally{setTextAcronyms(defaultTextAcronyms);await f.close();}
});

test('only SYSTEM_ADMIN may manage dictionary; public spelling response exposes no audit or actor data',async()=>{
 const routes=new Map(),app={get:(path,handler)=>routes.set('GET '+path,handler),put:(path,handler)=>routes.set('PUT '+path,handler)};
 let authorized=false,reads=0,saves=0;
 const db={expenseUnit:{findMany:async()=>[{code:'CM',nameEn:'cm',nameKo:'centimeter',nameVi:'cm'}]},transactionCodeBase:{findMany:async()=>[{code:'RMT',variants:[{taxTreatment:{suffix:'E'}}]}]},systemSetting:{findUnique:async()=>{reads++;return {value:{revision:1,entries:[],actor:'private@test'}};}}};
 registerTextAcronymRoutes(app,db,{requireSystemAdmin:async()=>authorized?{requesterEmail:'system@test'}:null});
 const res={set(){return this;},json(value){saves++;this.value=value;}};
 await routes.get('PUT /system/text-acronyms')({body:{}},res);await routes.get('GET /system/text-acronyms')({},res);assert.equal(reads,0);assert.equal(saves,0);
 await routes.get('GET /text-acronyms')({},res);assert.deepEqual(res.value,{revision:1,meaningLanguagesVersion:1,entries:[],protectedCodes:['RMT','RMTE'],units:['CM','centimeter','cm']});assert.equal(reads,1);
 authorized=true;await routes.get('GET /system/text-acronyms')({},res);assert.equal(reads,2);
});

test('existing meanings gain three languages once while custom entries, originals and revisions remain protected',async()=>{
 const f=await changeApprovalFixture(),db=f.db;
 try{
  const original={revision:7,entries:[{acronym:'CI',expansion:'Commercial Invoice',meaning:'상업 송장'},{acronym:'API',expansion:'Application Programming Interface',meaning:''},{acronym:'PL',expansion:'Local Expansion',meaning:'직접 작성한 의미'},{acronym:'ZZ',expansion:'',meaning:'사용자 의미'}]};
  await db.systemSetting.create({data:{key:'TEXT_ACRONYMS:1',value:original}});
  const sql=readFileSync('backend/prisma/migrations/20261127030000_text_acronym_meanings/migration.sql','utf8');await f.pg.exec(sql);await f.pg.exec(sql);
  const read=await readTextAcronyms(db);assert.equal(read.revision,8);assert.equal(read.entries[0].meaningVi,'Hóa Đơn Thương Mại');assert.equal(read.entries[1].meaningKo,'응용 프로그램 인터페이스');
  assert.equal(read.entries[2].meaningKo,'직접 작성한 의미');assert.equal(read.entries[2].meaningEn,'');assert.equal(read.entries[2].expansion,'Local Expansion');assert.equal(read.entries[3].meaningKo,'사용자 의미');
  const receipt=await db.systemSetting.findUnique({where:{key:'TEXT_ACRONYMS_AUDIT:meanings-v1'}});assert.deepEqual(receipt.value.before,original);assert.equal(await db.systemSetting.count({where:{key:{startsWith:'TEXT_ACRONYMS'}}}),2);
  const input={revision:8,clientKey:randomUUID(),entries:read.entries.map(row=>({...row,meaningKo:row.meaningKo,meaningEn:row.acronym==='CI'?'Custom English':row.meaningEn,meaningVi:row.acronym==='CI'?'':row.meaningVi}))};
  const saved=await saveTextAcronyms(db,input,'system@test');assert.equal(saved.entries.find(row=>row.acronym==='CI').meaningEn,'Custom English');assert.equal(saved.entries.find(row=>row.acronym==='CI').meaningVi,'');
  const legacy={revision:saved.revision,clientKey:randomUUID(),entries:saved.entries.map(({acronym,expansion,meaning})=>({acronym,expansion,meaning}))};
  const oldClient=await saveTextAcronyms(db,legacy,'system@test');assert.equal(oldClient.entries.find(row=>row.acronym==='CI').meaningEn,'Custom English');assert.equal(oldClient.entries.find(row=>row.acronym==='CI').meaningVi,'');
  assert.throws(()=>validateTextAcronyms({...input,entries:[{acronym:'CI',expansion:'',meaningKo:'',meaningEn:'x'.repeat(501),meaningVi:''}]}),/INVALID_TEXT_ACRONYMS/);
 }finally{setTextAcronyms(defaultTextAcronyms);await f.close();}
});


test('real management-code and tax FKs protect prose identifiers without exposing company records or rewriting old reasons',async()=>{
 const f=await changeApprovalFixture(),db=f.db;
 try{
  const seed=await seedChangeApproval(db),original=await db.transactionCodeBase.findUnique({where:{id:seed.code.baseId}}),names={nameKo:'Repair',nameEn:'Repair',nameVi:'Repair'};
  for(const code of ['RMT','SUP']){
   const base=await db.transactionCodeBase.create({data:{code,...names,entryMode:'GENERAL',serviceTypeId:original.serviceTypeId,expenseTypeId:original.expenseTypeId}});
   for(const [index,suffix] of (code==='RMT'?['E','V','Z']:['E']).entries()){
    const tax=await db.taxTreatment.findFirst({where:{suffix}})||await db.taxTreatment.create({data:{id:100+index,code:'TEST_'+suffix,suffix,...names}});
    await db.settingTransactionCodeDefault.create({data:{code:code+suffix,...names,serviceTypeId:original.serviceTypeId,baseId:base.id,taxTreatmentId:tax.id}});
   }
  }
  const count=await db.systemSetting.count({where:{key:{startsWith:'TEXT_ACRONYMS'}}}),value=await readTextNormalizationSettings(db);
  for(const code of ['RMT','RMTE','RMTV','RMTZ','SUP','SUPE'])assert.ok(value.protectedCodes.includes(code),code);
  assert.ok(!value.protectedCodes.includes('SUPZ'),'an undefined tax variant is not guessed');
  const req={method:'POST',path:'/change-approval-requests',is:()=>true,body:{reason:'UPDATING ACC CODE SUPE > RMTE',snapshot:{reason:'Original Supe > Rmte'}}};
  await createHumanTextCaseInput(db)(req,{},error=>assert.equal(error,undefined));
  assert.equal(req.body.reason,'Updating Acc Code SUPE > RMTE');assert.equal(req.body.snapshot.reason,'Original Supe > Rmte');
  assert.equal(await db.systemSetting.count({where:{key:{startsWith:'TEXT_ACRONYMS'}}}),count,'reading spellings never edits the dictionary');
 }finally{setProtectedTextCodes([]);await f.close();}
});
