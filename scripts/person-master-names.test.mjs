import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {changeApprovalFixture} from './helpers/change-approval-fixture.mjs';
import {personMasterName,normalizeHumanPayload} from '../frontend/src/utils/humanTextCase.mjs';
const require=createRequire(import.meta.url);
const {attachPartnerContacts}=require('../backend/dist/services/partnerContacts');

test('person masters use word initials without business acronym exceptions',()=>{
 for(const [raw,expected] of [['NGUYỄN  THỊ MAI','Nguyễn  Thị Mai'],['NGUYEN TRAN DAT','Nguyen Tran Dat'],['MR. CUONG','Mr. Cuong'],['AT MAI','At Mai'],["O’NEIL ANNE-MARIE","O’Neil Anne-Marie"],['정동원','정동원']])assert.equal(personMasterName(raw),expected);
 assert.equal(normalizeHumanPayload({partyKind:'INDIVIDUAL',name:'NGUYEN TRAN DAT'},{path:'/business-partners'}).name,'Nguyen Tran Dat');
 assert.equal(normalizeHumanPayload({businessLegalForm:'SOLE_PROPRIETOR',name:'NGUYỄN THỊ MAI'},{path:'/organizations'}).name,'Nguyễn Thị Mai');
 assert.equal(normalizeHumanPayload({partyKind:'CORPORATE',name:'Dex Logis'},{path:'/business-partners'}).name,'DEX LOGIS');
});

test('shared partner source formats saved personal aliases while preserving their original baseline',async()=>{
 const db={$queryRawUnsafe:async(sql)=>sql.includes('FROM "PartnerContact"')?[{orgId:1,entityId:7,mode:'LOCAL',revision:3,data:{name:'NGUYỄN THỊ MAI'},base:{name:'OLD PERSONAL NAME'}}]:[]};
 const [row]=await attachPartnerContacts(db,1,[{id:7,entityId:7,name:'Nguyễn Thị Mai',businessLegalForm:'SOLE_PROPRIETOR'}]);
 assert.equal(row.name,'Nguyễn Thị Mai');
 assert.equal(row.contactBase.name,'OLD PERSONAL NAME');
 assert.equal(row.contactOverrides.name,'NGUYỄN THỊ MAI');
});

test('migration backfills canonical people, keeps exact originals and other fields, rolls back, and enforces subsequent writes',async()=>{
 let before,guard;
 const f=await changeApprovalFixture({beforeMigration:async(f,m)=>{
  if(m.version!=='20261130010000_person_master_names')return;
  const corporation=await f.db.organization.create({data:{name:'DEX LOGIS',code:'PCOR',type:'SERVICE'}});
  const sole=await f.db.organization.create({data:{name:'NGUYỄN  THỊ MAI',nameVi:'TRƯƠNG YẾN LY',code:'PSOL',businessLegalForm:'SOLE_PROPRIETOR',type:'SERVICE'}});
  const individual=await f.db.organization.create({data:{name:'NGUYEN TRAN DAT',partyKind:'INDIVIDUAL',ownerOrgId:corporation.id,type:'LOGISTICS_PROVIDER'}});
  const set=await f.db.employeeGradeSet.create({data:{orgId:corporation.id,code:'PERS',name:'Grades'}});
  const grade=await f.db.employeeGrade.create({data:{orgId:corporation.id,setId:set.id,code:'PERS',name:'Grade',nameKo:'Grade',nameEn:'Grade',nameVi:'Grade',sortOrder:1}});
  const employee=await f.db.employee.create({data:{orgId:corporation.id,gradeId:grade.id,name:'NGUYỄN THỊ MINH NGUYỆT',email:'Mixed@example.test',status:'TERMINATED'}});
  before={corporation,sole,individual,employee};
  guard=(await f.pg.query("SELECT pg_get_functiondef('baro_company_partner_data_owner()'::regprocedure) definition")).rows[0].definition;
  await f.pg.exec('BEGIN');
  await f.pg.exec(m.sql);
  assert.equal((await f.db.organization.findUnique({where:{id:sole.id}})).name,'Nguyễn  Thị Mai');
  await f.pg.exec('ROLLBACK');
  assert.deepEqual(await f.db.organization.findUnique({where:{id:sole.id}}),sole);
  assert.deepEqual(await f.db.employee.findUnique({where:{id:employee.id}}),employee);
 }});
 try{
  for(const [kind,original] of Object.entries(before)){
   const employee=kind==='employee';
   const after=await f.db[employee?'employee':'organization'].findUnique({where:{id:original.id}});
   const names=employee?['name']:['name','nameKo','nameVi'];
   for(const key of Object.keys(original))assert.deepEqual(after[key],names.includes(key)&&kind!=='corporation'?personMasterName(original[key]):original[key],kind+':'+key);
   if(kind!=='corporation'){
    const [audit]=await f.db.$queryRawUnsafe('SELECT * FROM "PersonMasterNameAudit" WHERE "sourceTable"=$1 AND "sourceId"=$2',employee?'Employee':'Organization',original.id);
    assert.equal(audit.beforeRow.name,original.name);
   }
  }
  assert.equal((await f.pg.query("SELECT pg_get_functiondef('baro_company_partner_data_owner()'::regprocedure) definition")).rows[0].definition,guard);
  const saved=await f.db.organization.update({where:{id:before.individual.id},data:{name:'MR. CUONG'}});assert.equal(saved.name,'Mr. Cuong');
  const changed=await f.db.organization.update({where:{id:before.corporation.id},data:{businessLegalForm:'SOLE_PROPRIETOR'}});assert.equal(changed.name,'Dex Logis');
  const corporate=await f.db.organization.update({where:{id:before.corporation.id},data:{businessLegalForm:'CORPORATION'}});assert.equal(corporate.name,'DEX LOGIS');
  assert.equal((await f.db.employee.update({where:{id:before.employee.id},data:{name:'AT MAI'}})).name,'At Mai');
  await assert.rejects(f.pg.exec('DELETE FROM "PersonMasterNameAudit"'),/PERSON_NAME_AUDIT_IMMUTABLE/);
  const checks=require('../backend/scripts/railway-schema-preflight').constraints;
  assert.ok(checks.includes('Employee_person_name_check'));
 }finally{await f.close();}
});
