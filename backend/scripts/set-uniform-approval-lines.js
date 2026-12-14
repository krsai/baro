// Explicit administration, never part of startup or a schema migration.
// Uses the ordinary validated batch writer, shared revisions and audit events.
const assert=require('node:assert/strict');
const {createHash}=require('node:crypto');
const {approvalMenus,approvalOperations}=require('../dist/services/approvalDefaults');
const {approvalActionSettings,saveApprovalActionBatch}=require('../dist/services/approvalActions');
const {isSharedApprovalCompany}=require('../dist/services/sharedApprovalSettings');
const subjects=approvalMenus.flatMap(menu=>approvalOperations(menu).map(operation=>({menu,operation})));
const digest=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const scope={role:'ALL',gradeId:null};
function settingsFor(menu,operation,current){
 const stages=operation==='DELETE'?[{role:'ADMIN',gradeId:null,gradeMatch:'ANY'}]:[];
 if(['INVENTORY','MATERIAL','SHIPPING','WORK_TIME'].includes(menu))return {
  revision:current.revision,version:2,drafterScope:scope,
  drafterRoles:menu==='WORK_TIME'?['ADMIN','OPERATOR','ACCOUNTANT','WORKER']:['ADMIN','OPERATOR','ACCOUNTANT'],
  ...(menu==='WORK_TIME'?{proxyRoles:['ADMIN','OPERATOR','ACCOUNTANT','WORKER']}:{}),stages,
 };
 return {revision:current.revision,stageAuthorityVersion:1,version:2,
  kind:menu==='BANK_LEDGER'&&operation==='CREATE'?'BANK_LEDGER':'EXPENSE',
  drafterScope:scope,limits:current.limits,
  rules:['USD','KRW','VND'].map(currency=>({id:'uniform-'+currency,name:currency+' / All',drafterRole:'ALL',drafterGradeId:null,currency,min:'0',max:null,stages})),
 };
}
async function planUniformApprovalLines(db,{orgId,actorId}){
 assert.ok(await isSharedApprovalCompany(db,orgId),'Shared approval defaults must be enabled');
 assert.ok(await db.employee.findFirst({where:{id:actorId,orgId,status:'ACTIVE',orgRole:'ADMIN'}}),'Active company administrator required');
 const before=[],changes=[];
 for(const subject of subjects){
  const stored=await db.systemSetting.findUnique({where:{key:'APPROVAL_DEFAULT:'+subject.menu+':'+subject.operation}});
  assert.ok(stored,'Missing shared approval default: '+subject.menu+':'+subject.operation);
  const current=await approvalActionSettings(db,orgId,subject.menu,subject.operation);
  before.push({key:stored.key,value:stored.value});
  changes.push({...subject,settings:settingsFor(subject.menu,subject.operation,current.value)});
 }
 return {digest:digest(before),before,changes};
}
async function applyUniformApprovalLines(db,{orgId,actorId,requestKey,expectedDigest}){
 assert.match(requestKey,/^[\w-]{8,100}$/);assert.match(expectedDigest,/^[a-f0-9]{64}$/);
 const key='APPROVAL_UNIFORM_LINES:'+requestKey;
 return db.$transaction(async tx=>{
  await tx.$queryRawUnsafe('SELECT id FROM "Organization" WHERE id=$1 FOR UPDATE',orgId);
  await tx.$queryRawUnsafe('SELECT pg_advisory_xact_lock(2026112008)::text');
  const prior=await tx.systemSetting.findUnique({where:{key}});
  if(prior){assert.equal(prior.value.orgId,orgId);assert.equal(prior.value.actorId,actorId);assert.equal(prior.value.beforeDigest,expectedDigest);return prior.value;}
  const plan=await planUniformApprovalLines(tx,{orgId,actorId});assert.equal(plan.digest,expectedDigest,'Approval settings changed since the plan');
  const transactional=new Proxy(tx,{get(target,key){return key==='$transaction'?async fn=>fn(tx):Reflect.get(target,key);}});
  const saved=await saveApprovalActionBatch(transactional,orgId,actorId,plan.changes);
  const after=await planUniformApprovalLines(tx,{orgId,actorId});
  const receipt={orgId,actorId,beforeDigest:plan.digest,afterDigest:after.digest,before:plan.before,after:after.before,subjects:saved.map(({menu,operation,settings})=>({menu,operation,revision:settings.revision})),at:new Date().toISOString()};
  await tx.systemSetting.create({data:{key,value:receipt,updatedByEmployeeId:actorId}});
  return receipt;
 },{isolationLevel:'Serializable',timeout:180000,maxWait:15000});
}
module.exports={settingsFor,planUniformApprovalLines,applyUniformApprovalLines};
if(require.main===module){
 const fs=require('node:fs'),path=require('node:path'),{PrismaClient}=require('@prisma/client');
 const env=require('dotenv').parse(fs.readFileSync(path.join(__dirname,'../.env')));
 require('../src/config/databaseTargetGuard').assertSafeApplicationDatabaseEnv(env);
 const args=Object.fromEntries(process.argv.slice(2).map(value=>value.replace(/^--/,'').split('=')));
 const db=new PrismaClient({datasourceUrl:env.DIRECT_URL||env.DATABASE_URL}),options={orgId:Number(args.org),actorId:Number(args.actor)};
 (async()=>{
  if(process.argv.includes('--apply')){const receipt=await applyUniformApprovalLines(db,{...options,requestKey:args.request,expectedDigest:args.expected});console.log(JSON.stringify({applied:true,beforeDigest:receipt.beforeDigest,afterDigest:receipt.afterDigest,subjects:receipt.subjects},null,2));}
  else{const plan=await planUniformApprovalLines(db,options);console.log(JSON.stringify({digest:plan.digest,changes:plan.changes.map(({menu,operation,settings})=>({menu,operation,drafter:settings.drafterScope,stages:settings.stages||settings.rules[0].stages,revision:settings.revision}))},null,2));}
 })().catch(error=>{console.error(error.code||error.message);process.exitCode=1;}).finally(()=>db.$disconnect());
}
