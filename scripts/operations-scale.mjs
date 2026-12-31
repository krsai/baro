// Opt-in PostgreSQL benchmark. Only synthetic projections in a new, isolated schema.
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import pg from '../backend/node_modules/pg/lib/index.js';
const url=new URL(process.env.BARO_SCALE_TEST_URL);
assert.ok(['localhost','127.0.0.1'].includes(url.hostname) && url.pathname==='/baroqa' && !url.search);
const schema='bench_'+randomUUID().replaceAll('-','');
const pool=new pg.Pool({connectionString:url.href,max:10,options:'-c search_path='+schema});
const run=async sql=>{const t=performance.now();const r=await pool.query(sql);return {ms:Number((performance.now()-t).toFixed(3)),rows:r.rows}};
try {
 await pool.query('create schema '+schema);
 const counts={companies:100,employees:10000,styles:30000,processes:500000,orders:100000,plans:300000,
   output:10000000,attendance:10000000,ledger:1000000,approvals:1000000,jobs:100000};
 for(const [table,n] of Object.entries(counts)){
   const fields=({employees:'i%100 org',styles:'i%100 org',processes:'i%30000+1 style',orders:'i%100 org',
    plans:'i%100 org,(i-1)%100000+1 order_id',output:'i%100 org,(i-1)%300000+1 plan,1+i%3 qty',
    attendance:'i%100 org,(i-1)%10000+1 worker,date \'2021-01-01\'+((i-1)/10000) work_date,28800 seconds',
    ledger:'i%100 org,i%3 currency,i%10000 amount',approvals:'i%100 org,i%7 stage',jobs:'i%100 org,i%21 partner'})[table];
   const result=await run('create unlogged table '+table+' as select i id'+(fields?', '+fields:'')+' from generate_series(1,'+n+') i');
   console.log(table,n,result.ms);
 }
 await pool.query('create index on output(plan); create index on output(org); analyze output');
 const query='select plan,sum(qty)::int qty from output where org=1 and plan in (1,100001,200001) group by plan order by plan';
 const median=xs=>xs.sort((a,b)=>a-b)[Math.floor(xs.length/2)];
 async function measure(){
   const rows=(await run(query)).rows;
   assert.equal(rows.length,3);assert.equal(rows.reduce((s,r)=>s+r.qty,0),200);
   const samples=[];for(let i=0;i<7;i++)samples.push((await run(query)).ms);
   const batch=await Promise.all(Array.from({length:30},()=>run(query)));
   batch.forEach(r=>assert.deepEqual(r.rows,rows));
   const plan=(await pool.query('EXPLAIN (ANALYZE,BUFFERS,FORMAT JSON) '+query)).rows[0]['QUERY PLAN'][0];
   return {medianMs:median(samples),concurrentP95Ms:batch.map(r=>r.ms).sort((a,b)=>a-b)[28],blocks:plan.Plan['Shared Hit Blocks']+plan.Plan['Shared Read Blocks']};
 }
 await pool.query('vacuum analyze output');
 await Promise.all(Array.from({length:10},()=>run('select 1')));
 const baseline=await measure();
 await pool.query('create index on output(org,plan) include(qty)');
 await pool.query('vacuum analyze output');
 const candidate=await measure();
 console.log(JSON.stringify({baseline,candidate}));
}finally{
 await pool.query('drop schema if exists '+schema+' cascade').finally(()=>pool.end());
}
