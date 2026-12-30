import {garmentOutsourcingPartnerWhere} from '../backend/dist/services/garmentOutsourcingPartner.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadSourceBindings } from './helpers/source-bindings.mjs';

const positive=value=>Number.isInteger(Number(value))&&Number(value)>0?Number(value):null;
const deps={
  ensureArray:value=>Array.isArray(value)?value:[],
  toNonNegativeInt:value=>Math.max(0,Math.trunc(Number(value)||0)),
  toPositiveIntOrNull:positive,
  resolveOptionalString:(value,fallback)=>String(value||'').trim()||fallback,
  collectPositiveIntSet:(...values)=>[...new Set(values.map(positive).filter(Boolean))],
  createHttpError:(status,message)=>Object.assign(new Error(message),{status}),
};
const source='backend/src/index.ts';
const {toOptionalFiniteNumber}=loadSourceBindings(source,['toOptionalFiniteNumber']);
const {normalizeOutsourcedRecordPayloadList,buildCanonicalOutsourcedRecordWriteData}=loadSourceBindings(source,['normalizeOutsourcedRecordPayloadList','buildCanonicalOutsourcedRecordWriteData'],{...deps,toOptionalFiniteNumber});
const record={outsourcingPartnerId:7,outsourceVendorName:'Vendor A',outsourceUnitPrice:2500,quantity:12,styleId:1,styleProcessId:20,assignmentPlanId:10,workerId:999,ctSeconds:100};

test('outsourced normalization and canonical writes retain vendor price and exclude employee/CT fields',()=>{
  const normalized=normalizeOutsourcedRecordPayloadList([record]);assert.equal(normalized.invalidRecordIndex,-1);
  const data=buildCanonicalOutsourcedRecordWriteData({orgId:1,workLogId:50,record:normalized.rows[0]});
  assert.deepEqual(data,{orgId:1,workLogId:50,outsourcingPartnerId:7,outsourceVendorName:'Vendor A',outsourceUnitPrice:2500,styleId:1,styleProcessId:20,quantity:12,assignmentPlanId:10});
  for(const price of ['',null,-1,'invalid',Infinity])assert.equal(normalizeOutsourcedRecordPayloadList([{...record,outsourceUnitPrice:price}]).invalidRecordIndex,0);
  assert.equal(normalizeOutsourcedRecordPayloadList([{...record,outsourcingPartnerId:null}]).invalidRecordIndex,0);
});

test('outsourced refs require an active same-company outsourcing partner and use its real name',async()=>{
  let query, available=[{id:7,name:'Canonical vendor'}];
  const {syncOutsourcedRecordRefs}=loadSourceBindings(source,['syncOutsourcedRecordRefs'],{
    ...deps,garmentOutsourcingPartnerWhere,prisma:{organization:{findMany:async args=>{query=args;return available;}}},
    resolveWorkRecordCanonicalStyleRefs:async({records})=>records,
  });
  const [result]=await syncOutsourcedRecordRefs({orgId:1,records:[record]});
  assert.deepEqual(query.where,{...garmentOutsourcingPartnerWhere(1),id:{in:[7]}});
  assert.equal(result.outsourceVendorName,'Canonical vendor');
  available=[];await assert.rejects(()=>syncOutsourcedRecordRefs({orgId:2,records:[record]}),error=>error.status===409);
});

test('actual AT source loader requests employee logs and employee records exclusively',async()=>{
  let query;
  const {loadAtTrainingSourceWorkLogs}=loadSourceBindings('backend/src/services/atTrainingSource.ts',['loadAtTrainingSourceWorkLogs'],{
    ...deps,prisma:{},normalizeMonthKey:value=>value,normalizeDateKey:value=>value,
    resolveAtSyncTrainingMonthKey:()=> '2026-09',
    loadCompletedAtFactoryMonths:async()=>[{factoryId:1,monthKey:'2026-09',startDate:'2026-09-01'}],
  });
  await loadAtTrainingSourceWorkLogs({orgId:1,trainingMonthKey:'2026-09',db:{workLog:{findMany:async args=>{query=args;return [];}}}});
  assert.equal(query.where.orgId,1);assert.equal(query.where.AND[0].recordKind,'EMPLOYEE');
  assert.ok(query.select.workRecords);assert.equal(query.select.outsourcedWorkRecords,undefined);
});
