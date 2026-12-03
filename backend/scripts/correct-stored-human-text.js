const path=require('node:path');
require('dotenv').config({path:path.join(__dirname,'../.env'),quiet:true});
const {PrismaClient}=require('@prisma/client');
const {inspect,correct}=require('./lib/human-text-maintenance');
async function main(){
 require('../src/config/databaseTargetGuard').assertSafeApplicationDatabaseEnv(process.env);
 const url=process.env.DIRECT_URL||process.env.DATABASE_URL,target=new URL(url);
 if(!/(?:^|\.)(?:rlwy\.net|railway\.app|railway\.internal)$/.test(target.hostname))throw Error('TEXT_CASE_RAILWAY_TARGET_REQUIRED');
 const args=process.argv.slice(2),mode=args.find(v=>['--inspect','--verify','--apply','--rollback'].includes(v)),rollbackRunId=args.find(v=>v.startsWith('--run-id='))?.slice(9),expectedPlan=args.find(v=>v.startsWith('--plan-hash='))?.slice(12);
 if(!mode||args.filter(v=>['--inspect','--verify','--apply','--rollback'].includes(v)).length!==1||args.some(v=>!['--inspect','--verify','--apply','--rollback'].includes(v)&&!v.startsWith('--run-id=')&&!v.startsWith('--plan-hash='))||(mode==='--rollback')!==Boolean(rollbackRunId)||mode==='--apply'&&!/^[a-f0-9]{64}$/.test(expectedPlan||''))throw Error('TEXT_CASE_EXPLICIT_MODE_REQUIRED');
 const db=new PrismaClient({datasourceUrl:url});
 try{console.log(JSON.stringify(mode==='--inspect'?await inspect(db):await correct({db,apply:mode==='--apply'||mode==='--rollback',rollbackRunId,expectedPlan,onProgress:phase=>console.error('[stored-human-text] '+phase)}),null,2));}finally{await db.$disconnect();}
}
if(require.main===module)main().catch(error=>{console.error('[stored-human-text] '+(String(error.message).match(/^TEXT_CASE_[A-Z_]+/)?.[0]||error.code||'FAILED')+'; transaction rolled back, source text and credentials suppressed.');process.exitCode=1;});
module.exports={main};
