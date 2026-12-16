import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {readFileSync} from 'node:fs';
import {PGlite} from '@electric-sql/pglite';
import {allowsPartyNoEvidence} from '../frontend/src/utils/ledgerNoEvidence.mjs';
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
function fixture(industries=[industry]){
 const classification={revision:4,industries:industries.map(industry=>({industry}))};
 return {organization:{findFirst:async()=>({id:2,ownerOrgId:11,isActive:true,name:'Bank'})},partnerClassification:{findMany:async()=>[{...classification,entityId:2}]},companyPartnerLink:{findMany:async()=>[]},companyIdentityLink:{findMany:async()=>[]},$queryRawUnsafe:async()=>[],settingServiceDefault:{findMany:async({where})=>{assert.equal(where.noEvidenceAllowed,true);return industries.filter(i=>i.isActive&&i.noEvidenceAllowed&&!i.retirement);}}};
}
test('party industry union enables no evidence independently of accounting codes and snapshots the actual policy',async()=>{
 for(const accountingCodeId of [7,42]){
 const result=await resolveEvidence(fixture(),11,{currencyCode:'USD'},{...body,accountingCodeId});
 assert.equal(result.evidenceNumber,'Bank interest');assert.equal(result.noEvidencePolicy.industries[0].revision,2);assert.equal(result.noEvidencePolicy.classificationRevision,4);assert.deepEqual(result.allocations,[]);
 }
 const party={kind:'PARTNER',classification:{industries:[{...industry,noEvidenceAllowed:false},industry]}};
 assert.equal(allowsPartyNoEvidence(party),true);
 const row={...body,entryKind:'BANK',accountId:'a'};
 assert.equal(ledgerInputIssue([row],[{id:'a',currencyCode:'USD'}],[{...party,id:2}],[]),null);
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
