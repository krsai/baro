import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {readFileSync} from 'node:fs';
import {PGlite} from '@electric-sql/pglite';
import {allowsCodeNoEvidence} from '../frontend/src/utils/ledgerNoEvidence.mjs';
import {ledgerInputIssue} from '../frontend/src/utils/ledgerInputIssue.mjs';
const {resolveEvidence}=createRequire(import.meta.url)('../backend/dist/services/bankEvidence');
const {registerNoEvidenceIndustryRoutes}=createRequire(import.meta.url)('../backend/dist/services/ledgerNoEvidence');
const industry={id:3,isActive:true,noEvidenceAllowed:true,noEvidenceRevision:2,code:'BANK',nameEn:'Bank'};
const body={evidenceType:'NONE',evidenceNumber:'Bank interest',accountingCodeId:7,amount:'10',direction:'IN',counterparty:{kind:'PARTNER',id:2}};
test('migration enables only the three named industries and preserves later edits on rerun',async()=>{
 const db=new PGlite();try{
 await db.exec(`CREATE TABLE "SettingServiceDefault"(id integer PRIMARY KEY,"nameKo" text,"isActive" boolean);CREATE TABLE "IndustryRetirement"("systemIndustryId" integer);CREATE TABLE "BankLedgerEntry"(id integer);CREATE TABLE "SystemSetting"(key text PRIMARY KEY,value jsonb,"updatedAt" timestamp);
 INSERT INTO "SettingServiceDefault" VALUES(1,'은행',true),(2,'자금',true),(3,'사회보험기관',true),(4,'기타',true),(5,'은행',false);`);
 const sql=readFileSync(new URL('../backend/prisma/migrations/20261216020000_ledger_industry_no_evidence/migration.sql',import.meta.url),'utf8');await db.exec(sql);
 assert.deepEqual((await db.query('SELECT id FROM "SettingServiceDefault" WHERE "noEvidenceAllowed" ORDER BY id')).rows.map(r=>r.id),[1,2,3]);
 await db.exec('UPDATE "SettingServiceDefault" SET "noEvidenceAllowed"=false WHERE id=1');await db.exec(sql);
 assert.equal((await db.query('SELECT "noEvidenceAllowed" FROM "SettingServiceDefault" WHERE id=1')).rows[0].noEvidenceAllowed,false);
 }finally{await db.close();}
});
function codeFixture(id=7,industries=[industry]){
 return {id,isActive:true,taxTreatmentId:1,taxTreatment:{id:1,suffix:'E'},base:{id:5,code:'LNC',isActive:true,industryRevision:4,industryLinks:industries.map(industry=>({systemIndustryId:industry.id,industry})),variants:[{id:1,taxTreatmentId:1,isActive:true,isEnabled:true}]}};
}
function fixture(industries=[industry]){
 return {organization:{findFirst:async()=>({id:2,ownerOrgId:11,isActive:true,name:'Customer'})},transactionCode:{findFirst:async({where})=>{assert.equal(where.ownerOrgId,11);assert.equal(where.isActive,true);return codeFixture(where.id,industries);}},$queryRawUnsafe:async()=>[],settingServiceDefault:{findMany:async({where})=>{assert.equal(where.noEvidenceAllowed,true);assert.deepEqual(where.id.in,industries.map(i=>i.id));return industries.filter(i=>i.isActive&&i.noEvidenceAllowed&&!i.retirement);}}};
}
test('all codes use their actual linked industries regardless of counterparty classification and snapshot the code policy',async()=>{
 for(const accountingCodeId of [7,42]){
 const result=await resolveEvidence(fixture(),11,{currencyCode:'USD'},{...body,accountingCodeId});
 assert.equal(result.evidenceNumber,'Bank interest');assert.equal(result.noEvidencePolicy.industries[0].revision,2);assert.equal(result.noEvidencePolicy.industryRevision,4);assert.equal(result.noEvidencePolicy.accountingCodeId,accountingCodeId);assert.deepEqual(result.allocations,[]);
 }
 const party={kind:'PARTNER',classification:{industries:[{...industry,noEvidenceAllowed:false},industry]}};
 assert.equal(allowsCodeNoEvidence(codeFixture(),{...party,classification:{industries:[]}}),true);
 const row={...body,entryKind:'BANK',accountId:'a'};
 assert.equal(ledgerInputIssue([row],[{id:'a',currencyCode:'USD'}],[{...party,id:2}],[],[],[codeFixture()]),null);
});
test('party permission never substitutes for a code policy; disabled, retired, unlinked and invalid codes fail closed',async()=>{
 const party={kind:'PARTNER',id:2,classification:{industries:[industry]}};
 for(const industries of [[],[{...industry,noEvidenceAllowed:false}],[{...industry,isActive:false}],[{...industry,retirement:{}}]]){
  assert.equal(allowsCodeNoEvidence(codeFixture(7,industries),party),false);
  assert.equal(ledgerInputIssue([{...body,entryKind:'BANK',accountId:'a'}],[{id:'a',currencyCode:'USD'}],[party],[],[],[codeFixture(7,industries)]).field,'noEvidence');
 }
 for(const code of [null,{...codeFixture(),isActive:false},{...codeFixture(),base:{...codeFixture().base,isActive:false}}, {...codeFixture(),taxTreatment:null}]){
  const db=fixture();db.transactionCode.findFirst=async()=>code;
  await assert.rejects(resolveEvidence(db,11,{currencyCode:'USD'},body),/LEDGER_INVALID_EVIDENCE/);
 }
 for(const accountingCodeId of [null,0,-1,'7'])await assert.rejects(resolveEvidence(fixture(),11,{currencyCode:'USD'},{...body,accountingCodeId}),/LEDGER_INVALID_EVIDENCE/);
 assert.equal(allowsCodeNoEvidence(codeFixture(7,[{...industry,noEvidenceAllowed:false},industry]),party),true);
});
test('server rejects foreign parties, hidden allocations, missing reasons and disabled policies',async()=>{
 for(const patch of [{evidenceNumber:''},{evidenceNumber:'x'.repeat(501)},{counterparty:{kind:'EMPLOYEE',id:2}},{expenseItems:[{itemId:1}]},{expenseRequestId:1},{openingItemId:'x'},{payrollItemId:'x'},{bankFee:'1'}])await assert.rejects(resolveEvidence(fixture(),11,{currencyCode:'USD'},{...body,...patch}),/LEDGER_INVALID_EVIDENCE/);
 for(const industries of [[],[{...industry,noEvidenceAllowed:false}],[{...industry,isActive:false}],[{...industry,retirement:{}}]])await assert.rejects(resolveEvidence(fixture(industries),11,{currencyCode:'USD'},body),/LEDGER_INVALID_EVIDENCE/);
 const db=fixture();db.organization.findFirst=async()=>({id:2,ownerOrgId:99});db.orgRelationship={findFirst:async()=>null};await assert.rejects(resolveEvidence(db,11,{currencyCode:'USD'},body),/LEDGER_INVALID_EVIDENCE/);
});
test('SYSTEM setting checks authorization and rejects stale revision',async()=>{
 let handler;registerNoEvidenceIndustryRoutes({put:(_,h)=>handler=h},new Proxy({},{get(){throw Error('unauthorized data access');}}),{requireSystemAdmin:async()=>false});await handler({},{});
 const db={$transaction:async fn=>fn({$queryRawUnsafe:async()=>[],settingServiceDefault:{findFirst:async()=>({...industry,noEvidenceRevision:2})}})};
 registerNoEvidenceIndustryRoutes({put:(_,h)=>handler=h},db,{requireSystemAdmin:async()=>true});await assert.rejects(handler({params:{id:'3'},body:{enabled:false,revision:1}},{}),/ACCOUNTING_INDUSTRY_CHANGED/);
});


test('real no-approval registration persists permitted no-evidence entries once and keeps immutable policy',async()=>{
 const {changeApprovalFixture,seedChangeApproval}=await import('./helpers/change-approval-fixture.mjs');
 const {randomUUID}=await import('node:crypto');
 const require=createRequire(import.meta.url);
 const {requestChangeApproval}=require('../backend/dist/services/changeApprovals');
 const {saveApprovalActionBatch}=require('../backend/dist/services/approvalActions');
 const f=await changeApprovalFixture({registration:true});try{
  const db=f.db,s=await seedChangeApproval(db),orgId=s.company.id;
  const base=await db.transactionCodeBase.findUnique({where:{id:s.code.baseId}});
  await db.settingServiceDefault.update({where:{id:base.serviceTypeId},data:{noEvidenceAllowed:true,noEvidenceRevision:1}});
  await db.accountingCodeIndustry.create({data:{baseId:base.id,systemIndustryId:base.serviceTypeId}});
  await saveApprovalActionBatch(db,orgId,s.people.admin.id,[{menu:'BANK_LEDGER',operation:'CREATE',settings:{revision:0,drafterScope:{role:'ALL',gradeId:null},registrationStages:[]}}]);
  const clientKey=randomUUID(),rowKey=randomUUID();
  const input={menu:'BANK_LEDGER',operation:'CREATE',sourceKind:'batch',sourceId:clientKey,clientKey:randomUUID(),payload:{documentVersion:1,evidenceFiles:[],schemaVersion:2,accountingCodeVersion:1,clientKey,rows:[{...body,clientKey:rowKey,entryKind:'BANK',accountId:s.account.id,transactionDate:'2026-12-12',remark:'Bank interest',accountingCodeId:s.code.id,counterparty:{kind:'PARTNER',id:s.vendor.id}}]}};
  const historical=readFileSync(new URL('../backend/prisma/migrations/20261111060000_payroll_payables/migration.sql',import.meta.url),'utf8');
  await f.pg.exec(historical.slice(historical.indexOf('CREATE OR REPLACE FUNCTION baro_ledger_evidence_entry_guard()'),historical.indexOf('CREATE OR REPLACE FUNCTION baro_ledger_counterparty_guard()')));
  await assert.rejects(requestChangeApproval(db,orgId,s.people.junior.id,input),/LEDGER_INVALID_EVIDENCE/);
  assert.equal(await db.bankLedgerEntry.count(),0);assert.equal(await db.changeApprovalRequest.count(),0,'failed registration rolls back its approval receipt too');
  const migration=require('../backend/scripts/migrate-entity-profiles').migrations().find(m=>m.version==='20261216030000_ledger_no_evidence_entry_guard');
  await f.pg.exec(migration.sql);
  const result=await requestChangeApproval(db,orgId,s.people.junior.id,input);
  assert.equal(result.status,'APPROVED');assert.equal(result.policy.noApprovalRequired,true);
  const entry=await db.bankLedgerEntry.findFirstOrThrow({where:{clientKey:rowKey}});
  assert.equal(entry.evidenceType,'NONE');assert.equal(entry.noEvidencePolicy.partyId,s.vendor.id);assert.equal(entry.noEvidencePolicy.industries[0].revision,1);
  for(const policy of [null,{...entry.noEvidencePolicy,partyId:s.other.id},{...entry.noEvidencePolicy,reason:'tampered'},{...entry.noEvidencePolicy,industries:[]},{...entry.noEvidencePolicy,industries:{}}]){
   const [valid]=await db.$queryRawUnsafe('SELECT baro_ledger_no_evidence_policy_valid(jsonb_populate_record(NULL::"BankLedgerEntry",$1::jsonb)) AS valid',JSON.stringify({counterpartyOrgId:s.vendor.id,evidenceNumber:entry.evidenceNumber,noEvidencePolicy:policy}));
   assert.equal(valid.valid,false,'database refuses missing or mismatched no-evidence snapshots');
  }

  assert.equal((await requestChangeApproval(db,orgId,s.people.junior.id,input)).id,result.id);
  assert.equal(await db.bankLedgerEntry.count(),1);
  await assert.rejects(db.bankLedgerEntry.update({where:{id:entry.id},data:{purpose:'changed'}}),/LEDGER_ENTRY_IMMUTABLE/);
  await f.pg.exec(migration.sql);await f.pg.exec(migration.sql);
  assert.deepEqual((await db.bankLedgerEntry.findUnique({where:{id:entry.id}})).noEvidencePolicy,entry.noEvidencePolicy);
 }finally{await f.close();}
});
