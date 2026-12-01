import test from 'node:test';
import assert from 'node:assert/strict';
import {changeApprovalDrafterScope,approvalAmountUnits,approvalBandOrderErrors,boundedApprovalBand,cleanApprovalBands,combineApprovalCurrencyRows,defaultApprovalBands,invalidApprovalBands,previousApprovalAmount,reflowApprovalBands,reorderApprovalCurrencyBands,reorderApprovalStages,replaceApprovalGroup} from '../frontend/src/utils/approvalBands.mjs';
const grades=[{id:1,code:'CL1'},{id:10,code:'CL2'},{id:20,code:'CL3'}];
const settings={limits:{USD:{senior:'1000',lead:'5000'},VND:{senior:'20000000',lead:'100000000'}}};
const group={role:'OPERATOR',gradeId:null,currency:'USD'};

test('changing drafter role or minimum grade keeps visible limits and stages without accumulating hidden copies',()=>{
 const previous={role:'ALL',gradeId:null},next={role:'ACCOUNTANT',gradeId:null};let serial=0;
 const accountant=changeApprovalDrafterScope([],settings,grades,previous,next,()=>`scope-${serial++}`);
 assert.equal(accountant.length,6);assert.equal(invalidApprovalBands(accountant),false);
 const before=JSON.stringify(accountant);
 const specific=changeApprovalDrafterScope(accountant,settings,grades,next,{...next,gradeId:10,gradeMatch:'MINIMUM'});
 assert.equal(specific.length,6);assert.equal(JSON.stringify(accountant),before);
 assert.deepEqual(specific.map(row=>[row.id,row.min,row.max,row.stages]),accountant.map(row=>[row.id,row.min,row.max,row.stages]));
 assert.ok(specific.every(row=>row.drafterGradeMatch==='MINIMUM'));
 const restored=changeApprovalDrafterScope(specific,settings,grades,{...next,gradeId:10,gradeMatch:'MINIMUM'},previous);
 assert.equal(restored.length,6);assert.ok(restored.every(row=>row.drafterRole==='ALL'&&!row.drafterGradeId&&!row.drafterGradeMatch));
 const unrelated={...accountant[0],id:'unrelated',drafterRole:'ADMIN'};
 const result=changeApprovalDrafterScope([...accountant,unrelated],settings,grades,next,{role:'OPERATOR',gradeId:null});
 assert.equal(result.find(row=>row.id==='unrelated'),unrelated);
});
test('approval cards including the final card move without changing roles or grades',()=>{
 const stages=[{role:'OPERATOR',gradeId:20},{role:'ACCOUNTANT',gradeId:10},{role:'ADMIN',gradeId:null}],before=JSON.stringify(stages);
 const next=reorderApprovalStages(stages,2,0);assert.deepEqual(next,[stages[2],stages[0],stages[1]]);assert.equal(JSON.stringify(stages),before);assert.deepEqual(reorderApprovalStages(next,0,2),stages);
 assert.equal(reorderApprovalStages(stages,-1,0),stages);
});
test('matching currency workflows share a compact row and different workflows stay separate',()=>{
 const groups=['USD','VND'].map(currency=>({currency,rows:defaultApprovalBands(settings,grades,{...group,currency})}));
 assert.equal(combineApprovalCurrencyRows(groups).length,3);
 groups[1].rows[0]={...groups[1].rows[0],stages:[{role:'ACCOUNTANT',gradeId:20}]};
 const rows=combineApprovalCurrencyRows(groups);assert.equal(rows.length,4);assert.equal(rows[0].entries.length,1);assert.equal(rows[1].entries[0].currency,'VND');
});
test('existing expense limits render as editable amount bands without writing or mutating them',()=>{
 const before=JSON.stringify(settings),rows=defaultApprovalBands(settings,grades,group);
 assert.deepEqual(rows.map(row=>[row.min,row.max]),[['0','1000'],['1000.01','5000'],['5000.01',null]]);
 assert.deepEqual(rows.map(row=>row.stages.length),[1,2,3]);assert.equal(invalidApprovalBands(rows),false);
 rows[0].max='1500';const next=reflowApprovalBands(rows,'USD');assert.equal(next[1].min,'1500.01');
 assert.equal(JSON.stringify(settings),before);assert.equal(previousApprovalAmount(next[1].min,'USD'),'1500.00');
 const vnd=defaultApprovalBands(settings,grades,{...group,currency:'VND'});assert.equal(vnd[1].min,'20000001');
});
test('band editing keeps currencies and drafter grades separate and prioritizes specific grades',()=>{
 const usd=defaultApprovalBands(settings,grades,group),vnd=defaultApprovalBands(settings,grades,{...group,currency:'VND'});
 const specific={...group,gradeId:1},rows=usd.map(row=>({...row,id:'specific-'+row.id,drafterGradeId:1}));
 const next=replaceApprovalGroup([...usd,...vnd],specific,rows);
 assert.equal(next[0].drafterGradeId,1);assert.equal(next.filter(row=>row.currency==='VND').length,3);
 const updated=replaceApprovalGroup(next,group,usd);assert.equal(updated[0].drafterGradeId,1);
});
test('unfinished amounts and invalid ranges block saving while repeated eligible grades remain selectable',()=>{
 const rows=defaultApprovalBands(settings,grades,group);
 const unfinished={...rows[0],max:'',__bounded:true};assert.equal(boundedApprovalBand(unfinished),true);assert.equal(invalidApprovalBands([unfinished]),true);
 assert.equal(invalidApprovalBands([{...rows[1],max:'999'}]),true);
 assert.equal(invalidApprovalBands([{...rows[0],stages:[{role:'OPERATOR',gradeId:20}]}]),false);
 const repeated={...rows[0],stages:[{role:'ACCOUNTANT',gradeId:10},{role:'ACCOUNTANT',gradeId:10}]};assert.equal(invalidApprovalBands([repeated]),false);
 assert.equal('__bounded' in cleanApprovalBands([{...rows[0],__bounded:true}])[0],false);
 assert.equal(approvalAmountUnits('1000.001','USD'),null);assert.equal(approvalAmountUnits('1000.1','VND'),null);
});
test('draft blanks stay quiet while descending and repeated limits report only their own scope',()=>{
 const rows=defaultApprovalBands(settings,grades,group),blank={...rows[1],id:'blank',max:'',__bounded:true};
 assert.equal(approvalBandOrderErrors([rows[0],blank,rows[2]]).size,0);assert.equal(invalidApprovalBands([rows[0],blank,rows[2]]),true);
 assert.deepEqual([...approvalBandOrderErrors([rows[1],rows[0],rows[2]])],[rows[1].id,rows[0].id]);
 assert.equal(approvalBandOrderErrors([rows[0],{...rows[1],drafterRole:'ACCOUNTANT',max:'500'}]).size,0);
 assert.equal(approvalBandOrderErrors([rows[0],{...rows[1],max:'1000'}]).size,2);
});
test('dragging bands preserves workflow identities, currency scopes, grade scopes and the final open interval',()=>{
 const groups=['USD','VND'].map(currency=>({currency,group:{...group,currency},rows:defaultApprovalBands(settings,grades,{...group,currency})}));
 const foreign={...groups[0].rows[0],id:'accountant',drafterRole:'ACCOUNTANT',drafterGradeId:10};
 const initial=[foreign,...groups.flatMap(source=>source.rows)],rows=combineApprovalCurrencyRows(groups);
 const moved=reorderApprovalCurrencyBands(initial,groups,rows,1,0);
 assert.equal(moved.find(row=>row.id==='accountant'),foreign);
 for(const source of groups){const next=moved.filter(row=>row.currency===source.currency&&row.drafterRole==='OPERATOR');assert.deepEqual(next.map(row=>row.id),[source.rows[1].id,source.rows[0].id,source.rows[2].id]);assert.deepEqual(next[0].stages,source.rows[1].stages);assert.equal(next[0].min,'0');assert.equal(next[2].max,null);}
 assert.ok(approvalBandOrderErrors(moved).size>0);
 const regroup=groups.map(source=>({...source,rows:moved.filter(row=>row.currency===source.currency&&row.drafterRole==='OPERATOR')}));
 const restored=reorderApprovalCurrencyBands(moved,regroup,combineApprovalCurrencyRows(regroup),0,1);
 assert.equal(approvalBandOrderErrors(restored).size,0);assert.equal(invalidApprovalBands(restored),false);
});

test('administrator-only bands need no accountant for any drafter scope',()=>{for(const drafterRole of ['ALL','OPERATOR','ACCOUNTANT','ADMIN'])assert.equal(invalidApprovalBands([{id:'admin',currency:'USD',drafterRole,min:'0',max:null,stages:[{role:'ADMIN',gradeId:null}]}]),false);});
