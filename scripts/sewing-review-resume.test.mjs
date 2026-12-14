import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,writeFileSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
const removeFixture=folder=>{
 const target=path.resolve(folder);assert.equal(path.dirname(target),path.resolve(tmpdir()));assert.match(path.basename(target),/^baro-review-(resume|summary)-/);
 rmSync(target,{recursive:true,force:true});
};

test('an interrupted review resumes pending and failed suites without rerunning completed suites',()=>{
 const folder=mkdtempSync(path.join(tmpdir(),'baro-review-resume-'));
 try{
  mkdirSync(path.join(folder,'scripts'));
  for(const name of ['general-invoice','expense-editor'])writeFileSync(path.join(folder,'scripts',name+'-browser.test.mjs'),`import fs from 'node:fs';const file='${name}.count';fs.writeFileSync(file,String(Number(fs.existsSync(file)?fs.readFileSync(file,'utf8'):0)+1));process.exitCode=${name==='expense-editor'?"fs.existsSync('ready')?0:1":'0'};`);
  const args=[path.resolve('scripts/run-sewing-flow-review.mjs'),'--browser','--only=general-invoice,expense-editor','--report-dir=reports'];
  const run=extra=>spawnSync(process.execPath,[...args,...extra],{cwd:folder,encoding:'utf8',windowsHide:true});
  assert.equal(run([]).status,1);
  const reportFile=path.join(folder,'reports/browser.json'),report=JSON.parse(readFileSync(reportFile,'utf8'));
  delete report.completedAt;report.currentSuite=['scripts/expense-editor-browser.test.mjs'];writeFileSync(reportFile,JSON.stringify(report));
  writeFileSync(path.join(folder,'ready'),'ready');
  const resumed=run(['--resume']);assert.equal(resumed.status,0,resumed.stderr+resumed.stdout);
  assert.equal(readFileSync(path.join(folder,'general-invoice.count'),'utf8'),'1');
  assert.equal(readFileSync(path.join(folder,'expense-editor.count'),'utf8'),'2');
  const result=JSON.parse(readFileSync(reportFile,'utf8'));assert.ok(result.completedAt);assert.ok(result.resumedAt);assert.equal(result.currentSuite,undefined);assert.equal(result.results.length,2);assert.ok(result.results.every(row=>row.code===0));
 }finally{removeFixture(folder);}
});

test('a resumed suite timestamp does not make unrelated historical failures newer than their successful reruns',()=>{
 const folder=mkdtempSync(path.join(tmpdir(),'baro-review-summary-'));
 try{
  mkdirSync(path.join(folder,'scripts'));mkdirSync(path.join(folder,'reports'));
  writeFileSync(path.join(folder,'scripts/run-sewing-flow-review.mjs'),"console.log('browser: scripts/example-browser.test.mjs');");
  const write=(name,data)=>writeFileSync(path.join(folder,'reports',name),JSON.stringify(data));
  write('logic.json',{completedAt:'2026-01-01',excluded:[],results:[]});write('reruns.json',{checks:[]});
  write('original.json',{mode:'browser',startedAt:'2020-01-01',completedAt:'2026-01-01',results:[{suites:['scripts/another-browser.test.mjs'],code:0,completedAt:'2026-01-01',log:'another.log'},{suites:['scripts/example-browser.test.mjs'],code:1,durationMs:10,log:'failed.log'}]});
  write('rerun.json',{mode:'browser',startedAt:'2025-01-01',completedAt:'2025-01-01',results:[{suites:['scripts/example-browser.test.mjs'],code:0,durationMs:10,log:'passed.log'}]});
  const result=spawnSync(process.execPath,[path.resolve('scripts/summarize-sewing-flow-review.mjs'),path.join(folder,'reports')],{cwd:folder,encoding:'utf8',windowsHide:true});
  assert.equal(result.status,0,result.stderr+result.stdout);
  const summary=JSON.parse(readFileSync(path.join(folder,'reports/summary.json'),'utf8'));assert.equal(summary.browser.pass,1);assert.equal(summary.browser.results[0].log,'passed.log');
 }finally{removeFixture(folder);}
});
