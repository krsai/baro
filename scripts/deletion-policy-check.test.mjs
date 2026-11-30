import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {deletionWriteInventory} from './helpers/deletion-write-inventory.mjs';
const policy=JSON.parse(readFileSync('backend/src/config/deletionPolicy.json','utf8'));
test('every deletion write is reviewed as unused-only, owned data, derived data or a named exception',()=>{
 const approved=JSON.parse(readFileSync('backend/src/config/deletionWrites.json','utf8'));
 const current=deletionWriteInventory();
 assert.deepEqual(current,approved.map(({policy,...write})=>write),'New or changed deletion writes must declare their policy and receive regression coverage.');
 const allowed=new Set(['unused-only','owned-input','derived-rebuild','domain-exception','managed-attributes']);
 for(const write of approved){assert.ok(allowed.has(write.policy),JSON.stringify(write));
  if(write.policy==='unused-only')assert.ok(policy.ordinary.includes(write.target),write.target);
  if(write.policy==='domain-exception')assert.ok(policy.delegated[write.target],write.target);
  if(write.policy==='derived-rebuild')assert.ok(policy.derived.includes(write.target),write.target);
  if(write.policy==='owned-input')assert.ok(policy.owned.includes(write.target),write.target);
  if(write.policy==='managed-attributes'){const targets=policy.managedTargets[write.file+':'+write.target];assert.ok(targets?.length,JSON.stringify(write));for(const target of targets)assert.ok(policy.ordinary.includes(target),target);}
 }
});
test('SQL and application catalogue share the same protected roots; no force-delete switch exists',()=>{
 const sql=readFileSync('backend/prisma/migrations/20261130050000_unused_record_deletion/migration.sql','utf8');
 const tables=[...sql.match(/SELECT ARRAY\[([\s\S]*?)\];/)[1].matchAll(/'([^']+)'/g)].map(m=>m[1]);assert.deepEqual(tables,policy.ordinary);
 assert.match(sql,/RecordUsage_immutable/);assert.doesNotMatch(sql,/current_setting\([^)]*(?:force_delete|skip_delete|delete_bypass)/i);
 const page=readFileSync('frontend/src/pages/App/FreightJobs.jsx','utf8');assert.doesNotMatch(page,/data-shipping-reject|action:\s*'REJECT'|receiptStatus!=='REJECTED'/);
});
