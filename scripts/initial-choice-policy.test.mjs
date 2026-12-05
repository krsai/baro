import test from 'node:test';
import assert from 'node:assert/strict';
import {initialChoice} from '../frontend/src/utils/initialChoice.mjs';
import {auditInitialChoices} from './helpers/initial-choice-audit.mjs';

test('initial choices follow displayed enabled order and preserve explicit existing choices without mutation',()=>{
 const rows=[{value:'disabled',disabled:true},{value:'first'},{value:'second'}],before=JSON.stringify(rows);
 assert.equal(initialChoice(rows),'first');
 assert.equal(initialChoice(rows,{requested:'second'}),'second');
 assert.equal(initialChoice(rows,{requested:'disabled'}),'first');
 assert.equal(initialChoice(rows,{requested:'removed'}),'first');
 assert.equal(initialChoice([]),'');assert.equal(initialChoice([{value:'x',disabled:true}]),'');
 assert.equal(initialChoice([{value:0},{value:1}],{requested:0}),0);
 assert.equal(initialChoice([{value:''},{value:'x'}]),'');
 assert.equal(initialChoice([{id:2},{id:1}],{getValue:row=>row.id}),2);
 assert.equal(JSON.stringify(rows),before);
});

test('repository navigation/filter defaults cannot silently start at a middle option',()=>{
 const result=auditInitialChoices();
 console.log(`Initial choices: ${result.modules} modules, ${result.controls} controls, ${result.checked} statically resolved navigation/filter defaults.`);
 assert.ok(result.checked>=25,'the repository-wide audit must retain meaningful coverage');
 assert.deepEqual(result.mismatches,[],'Default and displayed order must agree; preserve domain defaults by ordering them first, or declare explicit URL/saved/user context.');
});
