import assert from 'node:assert/strict';
import test from 'node:test';
import {buildSharedAtPrediction,sharedAtPerPieceSeconds} from '../backend/dist/services/atSharedPrior.js';

// Each assignment is observed once. Compare total labor seconds on the same held-out batches.
function score(events){
 const valid=events.filter(e=>e.kind==='EMPLOYEE'&&[e.seconds,e.quantity,e.st,e.pt].every(v=>Number.isFinite(v)&&v>0));
 const groups={};
 for(const e of valid.filter(e=>e.month>6)){
  const cohorts=new Map();
  const descriptor=x=>({orgId:x.org,styleId:x.style,style:{categoryId:1},productionStage:'SEW',genderScope:'ALL',ptSeconds:x.pt,atObservations:[]});
  for(const row of valid){
   if(row.month>=e.month||row.id===e.id||row.org!==e.org||row.factory!==e.factory)continue;
   if(!cohorts.has(row.style))cohorts.set(row.style,descriptor(row));
   cohorts.get(row.style).atObservations.push({assignmentPlanId:row.id,quantity:row.quantity,allocatedLaborInputSeconds:row.seconds});
  }
  const target=cohorts.get(e.style)??descriptor(e);
  const at=sharedAtPerPieceSeconds(buildSharedAtPrediction(target,[...cohorts.values()]),e.quantity);
  assert.ok(at>0);
  for(const key of ['all','month'+e.month,e.quantity<100?'small':'regular',cohorts.has(e.style)?'repeat':'first',e.skill]){
   const g=groups[key]??={n:0,actual:0,at:0,st:0};
   g.n++;g.actual+=e.seconds;g.at+=Math.abs(e.seconds-at*e.quantity);g.st+=Math.abs(e.seconds-e.st*e.quantity);
  }
 }
 return Object.fromEntries(Object.entries(groups).map(([key,g])=>[key,{n:g.n,atWape:g.at/g.actual,stWape:g.st/g.actual}]));
}
test('rolling AT vs ST from month seven ignores external work, missing input, future and other factories',()=>{
 const events=[];
 for(let month=1;month<=12;month++)for(let style=1;style<=(month>6?8:7);style++){
  const quantity=[40,200,500,1000][(month+style)%4],pt=25+style;
  events.push({month,style,org:1,factory:1,kind:'EMPLOYEE',id:100*month+style,pt,st:pt*1.25,quantity,
   skill:style%2?'new':'skilled',seconds:quantity*pt*(style%2?1.08:0.96)+400});
 }
 events[5].seconds*=20;
 const report=score(events);
 const noise=events.map(e=>({...e,seconds:1e8,kind:'OUTSOURCED'}));
 assert.deepEqual(score([...events,...noise,{...events[1],seconds:null},{...events[1],factory:2,seconds:1e9}]),report);
 assert.deepEqual(score(events.filter(e=>e.month<=7)).month7,report.month7);
 assert.equal(report.first.n,1);
 assert.equal(report.all.n,48);
 assert.ok(report.all.atWape<report.all.stWape);
 console.log('Synthetic WAPE',report);
});
