import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url),{audit}=require('../backend/scripts/audit-human-text-case');
test('whole-app stored-text audit starts read-only and emits aggregate counts without source text or IDs',async()=>{
 let readOnly=false,queries=0;
 const read=value=>{assert.ok(readOnly);queries++;return value;};
 const tx={
  $executeRawUnsafe:async sql=>{assert.equal(sql,'SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY');readOnly=true;},
  systemSetting:{findUnique:async()=>read(null)},expenseUnit:{findMany:async()=>read([])},transactionCodeBase:{findMany:async()=>read([])},
  freightJob:{findMany:async()=>read([{data:{shipperParty:{address:'PRIVATE ADDRESS',contactName:'PRIVATE PERSON'},shipperId:987654321}}])},
  $queryRawUnsafe:async sql=>{
   if(sql.includes('information_schema.columns'))return read([{table_name:'Organization',column_name:'address'},{table_name:'Organization',column_name:'representative'}]);
   assert.equal(sql,'SELECT "address","representative" FROM "Organization"');
   return read([{address:'PRIVATE ADDRESS',representative:'PRIVATE PERSON'},{address:'Canonical Address',representative:'Canonical Person'}]);
  },
 };
 const result=await audit({$transaction:async callback=>callback(tx)});
 assert.ok(queries>=6);
 assert.deepEqual(result[0],{source:'Organization',records:2,fields:{address:{present:2,noncanonical:1},representative:{present:2,noncanonical:1}}});
 assert.equal(result.at(-1).preservedDocumentText,true);
 const output=JSON.stringify(result);for(const value of ['PRIVATE','Canonical Address','Canonical Person','987654321'])assert.equal(output.includes(value),false);
});
