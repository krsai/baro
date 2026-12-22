import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createRequire} from 'node:module';
import path from 'node:path';
import {PrismaClient} from '../backend/node_modules/@prisma/client/default.js';
import {currentPostgresSchema} from './helpers/current-postgres-schema.mjs';
import {seedChangeApproval} from './helpers/change-approval-fixture.mjs';
const require=createRequire(import.meta.url);
const {correctOpeningBalance,withOpeningCorrections}=require('../backend/dist/services/openingBalanceCorrection');
const {reconcileLedgerBalances}=require('../backend/dist/services/ledgerBalance');
const {postLedgerEntryInTransaction}=require('../backend/dist/services/bankLedger');
const base=process.env.OPENING_CORRECTION_TEST_DATABASE_URL;
if(!base)throw Error('OPENING_CORRECTION_TEST_DATABASE_URL must point to disposable local PostgreSQL');
const url=new URL(base);if(!['127.0.0.1','localhost','[::1]'].includes(url.hostname))throw Error('Refusing non-local test database');
const adminUrl=new URL(url);adminUrl.pathname='/postgres';adminUrl.search='';
const name='opening_review_'+randomUUID().replaceAll('-','');url.pathname='/'+name;url.search='';
const admin=new PrismaClient({datasources:{db:{url:adminUrl.toString()}}}),db=new PrismaClient({datasources:{db:{url:url.toString()}}});
let created=false;
try{
 await admin.$executeRawUnsafe('CREATE DATABASE "'+name+'"');created=true;
 const backend=path.resolve('backend');currentPostgresSchema(backend,{...process.env,DATABASE_URL:url.toString(),DIRECT_URL:url.toString()});
 const s=await seedChangeApproval(db),org=s.company.id,actor=s.people.admin.id,scope={orgId:org,actorId:actor,actor:s.people.admin.email};
 const opening=async()=>{
  const clientKey=randomUUID();
  await reconcileLedgerBalances(db,scope,{clientKey,balanceDate:'2026-12-01',reason:'Concurrency fixture',accounts:[],openingRows:[{kind:'OPENING',side:'AR',currencyCode:'USD',amount:'100',scheduledDate:'2026-12-15',accountingCodeId:s.code.id,counterparty:{kind:'PARTNER',id:s.vendor.id}}]});
  return db.accountingOpeningItem.findFirst({where:{orgId:org,batchKey:clientKey}});
 };
 const input=()=>({revision:0,clientKey:randomUUID(),amount:'60',expectedRemaining:'100',effectiveDate:'2026-12-22',reason:'Concurrency verification'});
 const first=await opening();
 const writers=await Promise.allSettled([correctOpeningBalance(db,org,actor,first.id,input()),correctOpeningBalance(db,org,actor,first.id,input())]);
 assert.equal(writers.filter(row=>row.status==='fulfilled').length,1);assert.equal((await withOpeningCorrections(db,org,[first]))[0].amount,'40.00');
 const second=await opening(),same=input();
 const retries=await Promise.all([correctOpeningBalance(db,org,actor,second.id,same),correctOpeningBalance(db,org,actor,second.id,same)]);
 assert.equal(retries[0].id,retries[1].id);
 for(let index=0;index<3;index++){
  const item=await opening();
  const outcomes=await Promise.allSettled([
   correctOpeningBalance(db,org,actor,item.id,input()),
   db.$transaction(tx=>postLedgerEntryInTransaction(tx,org,scope.actor,s.account.id,{clientKey:randomUUID(),transactionDate:'2026-12-22',direction:'IN',amount:'60',purpose:'Racing receipt',evidenceType:'OPENING',openingItemId:item.id,accountingCodeId:s.code.id,counterparty:{kind:'PARTNER',id:s.vendor.id}}),{isolationLevel:'Serializable'}),
  ]);
  assert.equal(outcomes.filter(row=>row.status==='fulfilled').length,1);
  const [result]=await db.$queryRawUnsafe(`SELECT (SELECT coalesce(sum(amount),0)::text FROM "AccountingOpeningCorrection" WHERE "openingItemId"=$1) AS corrected,(SELECT coalesce(sum(a.amount),0)::text FROM "AccountingOpeningAllocation" a JOIN "BankLedgerEntry" e ON e.id=a."entryId" WHERE a."openingItemId"=$1 AND e."voidedAt" IS NULL) AS paid`,item.id);
  assert.equal(Number(result.corrected)+Number(result.paid),60);
 }
 const repeatable=await opening();let entered=0,release;const barrier=new Promise(resolve=>release=resolve);
 const begin=async tx=>{await tx.$queryRawUnsafe('SELECT amount FROM "AccountingOpeningItem" WHERE id=$1',repeatable.id);if(++entered===2)release();await barrier;};
 const rr=await Promise.allSettled([
  db.$transaction(async tx=>{await begin(tx);return tx.$executeRawUnsafe('INSERT INTO "AccountingOpeningCorrection" (id,"orgId","openingItemId",revision,"clientKey",amount,reason,"effectiveDate","actorId") VALUES ($1,$2,$3,1,$4,60,$5,$6,$7)',randomUUID(),org,repeatable.id,randomUUID(),'Repeatable read guard verification','2026-12-22',actor);},{isolationLevel:'RepeatableRead'}),
  db.$transaction(async tx=>{await begin(tx);return postLedgerEntryInTransaction(tx,org,scope.actor,s.account.id,{clientKey:randomUUID(),transactionDate:'2026-12-22',direction:'IN',amount:'60',purpose:'Repeatable read race',evidenceType:'OPENING',openingItemId:repeatable.id,accountingCodeId:s.code.id,counterparty:{kind:'PARTNER',id:s.vendor.id}});},{isolationLevel:'RepeatableRead'}),
 ]);
 const [rrTotal]=await db.$queryRawUnsafe('SELECT ((SELECT coalesce(sum(amount),0) FROM "AccountingOpeningCorrection" WHERE "openingItemId"=$1)+(SELECT coalesce(sum(amount),0) FROM "AccountingOpeningAllocation" WHERE "openingItemId"=$1))::text AS total',repeatable.id);
 assert.ok(Number(rrTotal.total)<=100,JSON.stringify({repeatableReadTotal:rrTotal.total,outcomes:rr.map(row=>row.status)}));
 console.log('PASS native PostgreSQL: conflicting corrections, identical retries and serializable/repeatable-read receipt races preserve principal and prevent over-allocation.');
}finally{
 await db.$disconnect();
 if(created){assert.match(name,/^opening_review_[0-9a-f]{32}$/);await admin.$executeRawUnsafe('DROP DATABASE "'+name+'" WITH (FORCE)');}
 await admin.$disconnect();
}
