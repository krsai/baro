import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
import {createRequire} from 'node:module';
import compensation from '../backend/dist/employees/employeeCompensation.js';
import management from '../backend/dist/employees/payrollManagement.js';
import attendance from '../backend/dist/services/attendanceFallback.js';
import overlap from '../backend/dist/services/atTrainingOverlap.js';
import common from '../backend/dist/utils/common.js';
const require=createRequire(import.meta.url),ts=require('../backend/node_modules/typescript');
// Run the actual source builder without starting the HTTP server or a database.
const file=process.env.AT_SOURCE_TEST_FILE || (existsSync('backend/src/services/atTrainingSource.ts')?'backend/src/services/atTrainingSource.ts':'backend/src/index.ts');
const source=readFileSync(file,'utf8'),tree=ts.createSourceFile(file,source,ts.ScriptTarget.Latest,true);
const names=['createAtTrainingSourceDiagnostics','pushAtTrainingSourceDiagnosticSample','toAtTrainingSourceGroupKey','buildAtTrainingBucketDraftsFromRawSource'];
const declarations=[];function visit(node){if(ts.isVariableDeclaration(node)&&names.includes(node.name.getText(tree)))declarations.push(`const ${node.getText(tree)};`);ts.forEachChild(node,visit);}visit(tree);
assert.equal(declarations.length,names.length);
const code=ts.transpileModule(declarations.join('\n'),{compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText;
const date=v=>v?String(v).slice(0,10):'';
async function run(workers,{actual=true, extraAttendance=[], extraFactories=[]}={}){
 const records=workers.map(worker=>({workerId:worker.id,assignmentPlanId:3,assignmentPlan:{atTrainingExcluded:worker.excluded===true},styleProcessId:7,styleId:2,quantity:worker.id*10}));
 const log={id:1,displayDate:'2026-09-30',coverageStartDate:'2026-09-30',coverageEndDate:'2026-09-30',factoryId:1,workRecords:records};
 const original=structuredClone(log);let selection,attendanceWorkers;
 const db={employee:{findMany:async args=>{selection=args.select;assert.equal(args.where.orgId,1);return workers;}},style:{findMany:async()=>[{id:2,orgId:1,customerOrgId:1}]},organizationHoliday:{findMany:async()=>[]},attendanceEntry:{findMany:async args=>{attendanceWorkers=args.where.workerId.in;return extraAttendance.concat(actual?workers.map(w=>({workerId:w.id,factoryId:1,workDate:'2026-09-30',workedSeconds:3600*w.id})):[]);}}};
 const deps={...common,...compensation,...management,...attendance,...overlap,prisma:db,
  BUSINESS_TIME_ZONE:'Asia/Ho_Chi_Minh',USE_ATTENDANCE_INPUT_FOR_AT:true,ATTENDANCE_DEFAULT_WORK_SECONDS:28800,
  normalizeDateKey:date,normalizeMonthKey:v=>v?String(v).slice(0,7):'',toDateKeyInTimeZone:date,
  parseDateKeyParts:v=>{const [year,month,day]=v.split('-').map(Number);return {year,month,day};},
  loadAtTrainingSourceWorkLogs:async()=>[log,...extraFactories.map((factoryId,i)=>({...log,id:i+2,factoryId}))],collectWorkRecordAssignmentPlanIds:()=>[3],resolveAssignmentPlanStyleMetaById:async()=>new Map([[3,{styleId:2}]]),
  resolveWorkRecordStyleRefId:r=>r.styleId,resolveWorkRecordProcessCode:()=> 'P1',resolveWorkRecordProcessName:()=> 'Shared process',
  resolveStyleSyncTargetOrgIds:async()=>[1],ensureStyleProcessStorageForStyles:async()=>{},loadStyleProcessRowsByStyleId:async()=>new Map([[2,[{id:7,styleId:2,productionStage:'SEWING'}]]]),normalizeProductionStage:v=>v||'SEWING',
  resolveWorkLogCoverageStartDate:l=>l.coverageStartDate,resolveWorkLogCoverageEndDate:l=>l.coverageEndDate,
  resolveWorkRecordEffectiveCoverageStartDate:(_r,l)=>l.coverageStartDate,resolveWorkRecordEffectiveCoverageEndDate:(_r,l)=>l.coverageEndDate,
 };
 const build=new Function(...Object.keys(deps),code+';return buildAtTrainingBucketDraftsFromRawSource;')(...Object.values(deps));
 const result=await build({orgId:1,trainingMonthKey:'2026-09',db});
 assert.deepEqual(log,original,'source work records must remain unchanged');
 assert.equal(selection.payType,true);assert.equal(selection.role.select.defaultPayType,true);
 return {...result,attendanceWorkers};
}
const worker=(id,payType,extra={})=>({id,payType,orgRole:'WORKER',status:'ACTIVE',...extra});
test('same process trains only on variable-pay workers, excluding fixed quantities and hours',async()=>{
 const result=await run([worker(1,'OUTPUT'),worker(2,'OUTPUT_FIXED'),worker(3,'GENERAL')]);
 assert.deepEqual(result.attendanceWorkers,[1]);assert.equal(result.drafts.length,1);
 assert.equal(result.drafts[0].workerId,1);assert.equal(result.drafts[0].laborInputSeconds,3600);
 assert.equal(result.drafts[0].processRows[0].quantity,10);
 assert.equal(result.diagnostics.excludedIneligibleWorkerRecordCount,2);
 assert.deepEqual(result.diagnostics.sampleExcludedRecords.map(r=>r.reason),['WORKER_PAY_TYPE_NOT_ELIGIBLE','WORKER_PAY_TYPE_NOT_ELIGIBLE']);
});
test('fixed-only work yields no AT draft and no eight-hour fallback',async()=>{
 const result=await run([worker(2,'OUTPUT_FIXED'),worker(3,'GENERAL')],{actual:false});
 assert.deepEqual(result.drafts,[]);assert.equal(result.diagnostics.fallbackLaborInputSeconds,0);
});
test('effective role defaults and explicit overrides use the same pay-type resolver as payroll',async()=>{
 const result=await run([worker(1,null,{role:{defaultPayType:'OUTPUT'}}),worker(2,'OUTPUT_FIXED',{role:{defaultPayType:'OUTPUT'}}),worker(3,'OUTPUT',{role:{defaultPayType:'GENERAL'}}),worker(4,null),worker(5,'CT'),worker(6,'FIXED')]);
 assert.deepEqual(result.drafts.map(d=>d.workerId),[1,3,5]);
});
test('variable workers retain attendance exclusions and existing missing-attendance policy',async()=>{
 const workers=[worker(1,'OUTPUT'),worker(2,'OUTPUT',{alwaysFullAttendance:true}),worker(3,'OUTPUT',{payrollExcluded:true})];
 const result=await run(workers);
 assert.deepEqual(result.drafts.map(d=>d.workerId),[1]);
 assert.equal(result.drafts[0].laborInputSeconds,3600);
 const missing=await run(workers,{actual:false});
 assert.deepEqual(missing.drafts,[]);
});

test('manual completion excludes incomplete observations from AT training',async()=>{
 const result=await run([worker(1,'OUTPUT',{excluded:true})]);
 assert.equal(result.drafts.length,0);
});

test('AT matches hours and merges overlapping logs within each factory only', async()=>{
 const workers=[worker(1,'OUTPUT')];
 const extraAttendance=[{workerId:1,factoryId:2,workDate:'2026-09-30',workedSeconds:7200}];
 const missing=await run(workers,{actual:false,extraAttendance});
 assert.equal(missing.drafts.length,0);
 const result=await run(workers,{extraAttendance,extraFactories:[1,2]});
 assert.deepEqual(result.drafts.map(d=>[d.factoryId,d.laborInputSeconds,d.processRows[0].quantity]).sort(),[[1,3600,20],[2,7200,10]]);
});
