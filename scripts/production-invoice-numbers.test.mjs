import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url),{renumber,inspect}=require('./helpers/production-invoice-numbers.cjs');
test('retired invoice renumbering rejects verification and apply before any database access',async()=>{
 const db=new Proxy({},{get(){assert.fail('retired writes must never open a transaction');}});
 for(const apply of [false,true])await assert.rejects(renumber({db,targets:[{id:'legacy',sellerOrgId:1,previousNumber:'OLD'}],apply}),error=>error.code==='LEGACY_INVOICE_RENUMBER_RETIRED');
});
test('historical inspection remains read-only and distinguishes issued snapshot numbers',async()=>{
 const rows=[{id:'one',sellerOrgId:1,invoiceNumber:'TEST-INV-2612001',snapshot:{fields:{date:'2026-11-01',number:'ORIGINAL'}}}];let readOnly=false;
 const db={$transaction:async(run,options)=>{assert.equal(options.isolationLevel,'RepeatableRead');return run({$executeRawUnsafe:async sql=>{assert.equal(sql,'SET TRANSACTION READ ONLY');readOnly=true;},invoice:{findMany:async()=>{assert.equal(readOnly,true);return rows;}},$queryRawUnsafe:async()=>[]});}};
 const result=await inspect(db);assert.equal(result.invoices[0].invoiceNumber,'TEST-INV-2612001');assert.equal(result.invoices[0].snapshotNumber,'ORIGINAL');assert.equal('snapshot' in result.invoices[0],false);
});
