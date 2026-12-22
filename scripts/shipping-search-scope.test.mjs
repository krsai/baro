import test from 'node:test';
import {randomUUID} from 'node:crypto';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {changeApprovalFixture} from './helpers/change-approval-fixture.mjs';
const require=createRequire(import.meta.url);
const {searchShippingPorts}=require('../backend/dist/services/shippingPorts');
const scope=require('../backend/data/shipping-ports-search-scope.json');
test('port lookup binds primary gateway scope for empty and exact searches',async()=>{
 assert.equal(scope.codes.length,20);
 assert.equal(new Set(scope.codes).size,20);
 assert.ok(scope.codes.includes('VNHPH')&&scope.codes.includes('KRINC'));
 assert.ok(!scope.codes.includes('VNC8Q')&&!scope.codes.includes('JPKIJ'));
 for(const query of ['', 'VNC8Q', '%']){
  const db={$queryRawUnsafe:async(sql,...args)=>{
   assert.match(sql,/code = ANY\(\$4::text\[\]\)/);
   assert.deepEqual(args[3],scope.codes);
   if(query==='%')assert.equal(args[0],'%\\%%');
   return [];
  }};
  assert.deepEqual(await searchShippingPorts(db,query),{rows:[],hasMore:false});
 }
});

test('Gwangyang aliases find the existing KRKAN port without changing its catalogue record',async()=>{
 const f=await changeApprovalFixture();try{
  const db=f.db,before=(await db.$queryRawUnsafe('SELECT * FROM "ShippingPort" WHERE code=$1','KRKAN'))[0];
  for(const query of ['KWANGYANG','KWANGYANG, KOREA','kwangyang, korea','Gwangyang','KRKAN','KR KAN','\uad11\uc591','\uad11\uc591\ud56d']){
   const result=await searchShippingPorts(db,query);assert.deepEqual(result.rows.map(row=>row.code),['KRKAN'],query);
  }
  assert.deepEqual((await db.$queryRawUnsafe('SELECT * FROM "ShippingPort" WHERE code=$1','KRKAN'))[0],before);
  const admin=await db.systemUser.create({data:{email:'gwangyang-test@example.test',systemRole:'SYSTEM_ADMIN'}});
  await require('../backend/dist/services/systemShippingPorts').changeSystemShippingPort(db,admin.email,'KRKAN',{action:'DEACTIVATE',version:before.version,clientKey:randomUUID()});
  assert.deepEqual((await searchShippingPorts(db,'Kwangyang')).rows,[]);
 }finally{await f.close();}
});
