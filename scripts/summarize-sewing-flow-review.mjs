import {readdirSync,readFileSync,writeFileSync,existsSync} from 'node:fs';
import path from 'node:path';
import {execFileSync} from 'node:child_process';

const directory=process.argv[2];
if(!directory)throw Error('Usage: node scripts/summarize-sewing-flow-review.mjs <report-directory> [markdown-report]');
const read=file=>JSON.parse(readFileSync(path.join(directory,file),'utf8'));
const metrics=text=>Object.fromEntries([...text.matchAll(/^ℹ (tests|pass|fail|cancelled|skipped) (\d+)/gm)].map(match=>[match[1],Number(match[2])]));
const logic=read('logic.json');
if(!logic.completedAt)throw Error('Logic review is still running');
const phases=logic.results.filter(result=>result.phase!=='ui').map(result=>({...result,...metrics(readFileSync(path.join(directory,result.log),'utf8'))}));
const logicTotals=phases.reduce((sum,row)=>{for(const key of ['tests','pass','fail','cancelled','skipped'])sum[key]=(sum[key]||0)+(row[key]||0);return sum;},{});
const logicFailures=[];
for(const phase of phases.filter(row=>row.code)){
 const text=readFileSync(path.join(directory,phase.log),'utf8').split('✖ failing tests:')[1]||'';
 for(const block of text.split(/\r?\n(?=test at )/)){
  const source=block.match(/test at (scripts[\\/].+?\.test\.mjs):(\d+):\d+/);
  if(source)logicFailures.push({file:source[1].replaceAll('\\','/'),line:Number(source[2]),title:block.match(/^✖ (.+)$/m)?.[1],reason:block.match(/^\s*(?:Error|AssertionError[^:]*|PrismaClient\w*Error):[^\r\n]*/m)?.[0].trim()||'See original log',log:phase.log});
 }
}
const events=[];
function visit(folder){for(const entry of readdirSync(folder,{withFileTypes:true})){
 const file=path.join(folder,entry.name);if(entry.isDirectory()){visit(file);continue;}if(!entry.name.endsWith('.json')||entry.name==='summary.json')continue;
 const report=JSON.parse(readFileSync(file,'utf8'));
 if(report.mode?.startsWith('browser')){
  if(!report.completedAt)throw Error('Browser review is still running: '+file);
  let time=Date.parse(report.startedAt);
  for(const result of report.results){time+=result.durationMs||0;const completed=Date.parse(result.completedAt)||time;for(const suite of result.suites)events.push({file:suite,code:result.code,time:completed,log:path.relative(directory,path.join(path.dirname(file),result.log)).replaceAll('\\','/'),args:report.browserArgs||[]});}
 }else if(report.capturedAt){for(const result of report.results||[])if(result.suite)events.push({file:result.suite,code:result.code,time:Date.parse(report.capturedAt),evidence:result.evidence});}
}}
visit(directory);
const latest=new Map();for(const event of events.sort((a,b)=>a.time-b.time))latest.set(event.file,event);
const planned=[...new Set(['--browser','--browser-extra'].flatMap(mode=>execFileSync(process.execPath,['scripts/run-sewing-flow-review.mjs',mode,'--list'],{encoding:'utf8',windowsHide:true}).split(/\s+/).filter(file=>/^scripts\/.+-browser\.test\.mjs$/.test(file))))];
const missing=planned.filter(file=>!latest.has(file));
const results=planned.filter(file=>latest.has(file)).map(file=>latest.get(file));
const checks=read('reruns.json').checks||[];
const nativeResults=existsSync(path.join(directory,'native.json'))?read('native.json').results||[]:[];
const nativeMissing=logic.excluded.filter(name=>!nativeResults.some(row=>path.basename(row.file||row.suite||'', '.test.mjs')===name));
const nativePostgres={planned:logic.excluded.length,pass:nativeResults.filter(row=>!row.code).length,fail:nativeResults.filter(row=>row.code).length,missing:nativeMissing,results:nativeResults};
const summary={generatedAt:new Date().toISOString(),allPlannedBrowserSuitesExecuted:!missing.length,allChecksPassed:!missing.length&&!logic.results.some(row=>row.code)&&!results.some(row=>row.code)&&!checks.some(row=>row.code)&&!nativeMissing.length&&!nativePostgres.fail,checks,logic:{totals:logicTotals,phases,failures:logicFailures},browser:{planned:planned.length,pass:results.filter(row=>!row.code).length,fail:results.filter(row=>row.code).length,missing,results},nativePostgres,excludedNativePostgres:nativeMissing};
writeFileSync(path.join(directory,'summary.json'),JSON.stringify(summary,null,2)+'\n');
console.log(JSON.stringify({logic:logicTotals,browser:{planned:summary.browser.planned,pass:summary.browser.pass,fail:summary.browser.fail,missing},nativePostgres,allChecksPassed:summary.allChecksPassed},null,2));
if(process.argv[3]){
 const file=process.argv[3],start='<!-- sewing-results:start -->',end='<!-- sewing-results:end -->';
 const failures=results.filter(row=>row.code);
 const logicalFiles=[...new Set(logicFailures.map(row=>row.file))];
 const block=[start,'','## Current verification results','','| Area | Checks | Passed | Failed |','| --- | ---: | ---: | ---: |',...phases.map(row=>'| '+row.phase+' | '+row.tests+' | '+row.pass+' | '+row.fail+' |'),'| Business logic | '+logicTotals.tests+' | '+logicTotals.pass+' | '+logicTotals.fail+' |','| Browser suites | '+planned.length+' | '+summary.browser.pass+' | '+summary.browser.fail+' |','| Native PostgreSQL suites | '+nativePostgres.planned+' | '+nativePostgres.pass+' | '+nativePostgres.fail+' |','','Missing browser suites: '+missing.length+'. Missing native suites: '+nativeMissing.length+'. All required checks passed: '+summary.allChecksPassed+'.','',...failures.map(row=>'- '+path.basename(row.file)+': '+row.log),...logicalFiles.map(file=>'- '+path.basename(file)),'','These are isolated local checks. Production deployment, migrations and real-account acceptance are separate. Exact results and logs: '+directory.replaceAll('\\','/')+'/summary.json.','',end].join(String.fromCharCode(10));
 let text=readFileSync(file,'utf8');const a=text.indexOf(start),b=text.indexOf(end);text=a>=0&&b>=a?text.slice(0,a)+block+text.slice(b+end.length):text+'\n'+block+'\n';writeFileSync(file,text);
}
if(!summary.allChecksPassed)process.exitCode=1;
