import {readdirSync,mkdirSync,writeFileSync,readFileSync,existsSync,renameSync} from 'node:fs';
import path from 'node:path';
import {spawn} from 'node:child_process';

// Isolated regressions only. Operational scripts and dedicated PostgreSQL tests
// must not inherit an application's database URL from a developer shell.
const external=new Set(['invoice-postgres-integration','expense-editor-postgres','style-identity-postgres','salary-item-save-postgres','relationship-time-bucket-integration']);
const phases=[
 ['setup',/^(?:factory-|employee-|attendance-|salary-|payroll-|calendar-payroll|holiday-|work-time-|tenure-|partner-|business-|company-|process-version|style-)/],
 ['production',/^(?:order-|assignment-|production-|daily-work-|work-record-|work-log-|outsourced-work-|prior-production-|sewing-|missing-process-|customer-production-|revenue-|sales-price-|management-targets|reconcile-assignment)/],
 ['materials',/^(?:material-|inventory-)/],
 ['finance',/^(?:change-approvals|general-invoice|invoice-|issued-invoice|expense-|ledger-|bank-ledger|accounting-|internal-ledger|linked-ledger|paid-expense|document-evidence|document-number|evidence-|approval-)/],
 ['cash',/^(?:account-|cash-|opening-cash)/],
 ['workspace',/^(?:dashboard-|personal-document-drafts|request-failure|api-cache-races|workspace-live-events|industry-page-structure|page-settings-access|security-boundaries|railway-schema-preflight|deployment-build-config)/],
 ['ui',/^(?:ui-consistency|menu-permission|industry-menu|company-menu|system-menu|access-policy|record-|table-structure|keyboard-contract|jsx-component|financial-presentation|appearance-|personal-preferences|page-actions|workspace-navigation|workspace-tab|workspace-modal)/],
];
const browsers=[
 'business-partner','labor-quotation-customers','employee-validation','employee-salary-preview','holiday-leave','work-time-requests',
 'style-packaging','order-read','order-style-lookup','order-layout-drag','order-shipments','shipment-management','order-shipment-history','work-entry-save','work-log-ct-loading',
 'production-excess','missing-process-records','work-style-overview','revenue-analysis','payroll-management','payroll-payables',
 'inventory-variant-management','inventory-movements','inventory-approval','expense-material-payment',
 'invoice-workflow','order-invoice-entry','invoice-list-detail','general-invoice','expense-editor','expense-bulk','expense-payment-schedule',
 'ledger-registration','ledger-workspace','linked-ledger-evidence','approval-review','approval-inbox','main-layout-approval-badge','personal-document-drafts',
 'account-overview-layout','cash-plan-layout','account-balance-chart','cash-plan',
 'dashboard-document-load','dashboard-widgets','dashboard-alerts','workspace-refresh-recovery',
].map(name=>`scripts/${name}-browser.test.mjs`);
const extraBrowsers=[
 'factory-lifecycle','employee-grade-deletion','attendance-file-import','employee-feedback','personal-phone',
 'company-industries','approval-settings','menu-permission-parity','industry-menu','code-item-attributes',
 'material-registration-settings','material-variants','reference-settings-refresh','salary-rate-matrix','completion-filter',
 'keyboard-actions','process-version-protection','version-application','version-lifecycle','appearance',
 'setting-inheritance','personal-settings','assignment-page','shipping-requests','business-employee-structure',
].map(name=>`scripts/${name}-browser.test.mjs`);
const files=readdirSync('scripts').filter(name=>name.endsWith('.test.mjs')&&!name.includes('-browser')&&!external.has(name.slice(0,-9)));
const selected=process.argv.find(arg=>arg.startsWith('--phase='))?.slice(8);
const reportDirectory=process.argv.find(arg=>arg.startsWith('--report-dir='))?.slice(13);
const browserMode=process.argv.includes('--browser')||process.argv.includes('--browser-extra')||process.argv.includes('--browser-all');
const browserArgs=process.argv.filter(arg=>arg.startsWith('--browser-arg=')).map(arg=>arg.slice(14));
const mode=process.argv.includes('--browser-extra')?'browser-extra':browserMode?'browser':'logic';
const reportFile=reportDirectory?path.join(reportDirectory,mode+'.json'):null;
const resume=process.argv.includes('--resume');
if(resume&&!reportDirectory)throw Error('--resume requires --report-dir');
const report=resume&&existsSync(reportFile)?JSON.parse(readFileSync(reportFile,'utf8')):{startedAt:new Date().toISOString(),mode,browserArgs,excluded:[...external],results:[]};
if(report.mode!==mode||JSON.stringify(report.browserArgs||[])!==JSON.stringify(browserArgs))throw Error('Review mode or browser arguments do not match the saved report');
const concurrency=Number(process.argv.find(arg=>arg.startsWith('--concurrency='))?.slice(14)||1);
if(!Number.isSafeInteger(concurrency)||concurrency<1||concurrency>2)throw Error('Review concurrency must be 1 or 2');
const persist=()=>{if(reportDirectory){mkdirSync(reportDirectory,{recursive:true});const temporary=reportFile+'.tmp';writeFileSync(temporary,JSON.stringify(report,null,2)+'\n');renameSync(temporary,reportFile);}};
const only=process.argv.find(arg=>arg.startsWith('--only='))?.slice(7).split(',');
const exclude=process.argv.find(arg=>arg.startsWith('--exclude='))?.slice(10).split(',')||[];
const suiteName=file=>path.basename(file).replace(/(?:-browser)?\.test\.mjs$/,'');
const jobs=(browserMode?[['browser',process.argv.includes('--browser-all')?[...browsers,...extraBrowsers]:process.argv.includes('--browser-extra')?extraBrowsers:browsers]]:phases.filter(([name])=>!selected||name===selected).map(([name,pattern])=>[name,files.filter(file=>pattern.test(file)).map(file=>'scripts/'+file)])).map(([name,paths])=>[name,paths.filter(file=>(!only||only.includes(suiteName(file)))&&!exclude.includes(suiteName(file)))]).filter(([,paths])=>paths.length);
if(!jobs.length)throw Error('Unknown review phase: '+selected);
if(process.argv.includes('--list')){for(const [name,paths] of jobs)console.log(name+': '+paths.join(' '));}
else{
 delete report.completedAt;
 if(resume)report.resumedAt=new Date().toISOString();
 console.log('Coverage excludes operational scripts and dedicated PostgreSQL suites: '+[...external].join(', '));
 persist();
 let failed=false;
 for(const [phase,paths] of jobs){
  console.log(`START ${phase}: ${paths.length} suites`);
  const groups=phase==='browser'?paths.map(path=>[path]):[paths];
  for(const group of groups){
   if(resume&&report.results.some(result=>result.phase===phase&&result.code===0&&JSON.stringify(result.suites)===JSON.stringify(group))){console.log('SKIP completed '+(phase==='browser'?group[0]:phase));continue;}
   const started=Date.now();
   report.currentSuite=group;persist();
   console.log('RUN '+(phase==='browser'?group[0]:phase));
   const args=phase==='browser'?[...group,...browserArgs]:['--test','--test-reporter=spec','--test-concurrency='+concurrency,...group];
   const logName=(phase==='browser'?path.basename(group[0],'.test.mjs'):phase)+'.log';
   const result=await new Promise(resolve=>{
    const child=spawn(process.execPath,args,{windowsHide:true,stdio:['ignore','pipe','pipe']});let output='';
    const collect=data=>{output+=data;if(reportDirectory)writeFileSync(path.join(reportDirectory,logName),output);};
    child.stdout.on('data',collect);child.stderr.on('data',collect);
    child.once('error',error=>resolve({code:1,output:output+'\n'+error.message}));
    child.once('close',code=>resolve({code:code??1,output}));
   });
   failed||=result.code!==0;
   if(reportDirectory)writeFileSync(path.join(reportDirectory,logName),result.output);
   report.results=report.results.filter(row=>!(row.phase===phase&&JSON.stringify(row.suites)===JSON.stringify(group)));
   report.results.push({phase,suites:group,code:result.code,durationMs:Date.now()-started,log:logName,completedAt:new Date().toISOString()});delete report.currentSuite;persist();
   console.log(`${result.code===0?'PASS':'FAIL'} ${phase==='browser'?group[0]:phase}`);
   const summary=result.output.split('\n').filter(line=>/^ℹ (?:tests |pass |fail |cancelled |skipped |duration_ms )|^PASS /u.test(line));
   console.log(summary.join('\n'));
   if(result.code!==0){
    const failures=result.output.split('\n✖ failing tests:')[1];
    console.log(failures||result.output.slice(-12000));
   }
  }
 }
 report.completedAt=new Date().toISOString();persist();
 process.exitCode=failed?1:0;
}
