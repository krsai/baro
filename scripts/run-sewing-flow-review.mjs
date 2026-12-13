import {readdirSync} from 'node:fs';
import {spawn} from 'node:child_process';

// Isolated regressions only. Operational scripts and dedicated PostgreSQL tests
// must not inherit an application's database URL from a developer shell.
const external=new Set(['invoice-postgres-integration','expense-editor-postgres','style-identity-postgres','salary-item-save-postgres']);
const phases=[
 ['setup',/^(?:factory-|employee-|attendance-|salary-|payroll-|calendar-payroll|holiday-|work-time-|tenure-|partner-|business-|company-|process-version|style-)/],
 ['production',/^(?:order-|assignment-|production-|daily-work-|work-record-|work-log-|outsourced-work-|prior-production-|sewing-|missing-process-|customer-production-|revenue-|sales-price-|management-targets|reconcile-assignment)/],
 ['materials',/^(?:material-|inventory-)/],
 ['finance',/^(?:general-invoice|invoice-|issued-invoice|expense-|ledger-|bank-ledger|accounting-|internal-ledger|linked-ledger|paid-expense|document-evidence|document-number|evidence-|approval-)/],
 ['cash',/^(?:account-|cash-|opening-cash)/],
 ['workspace',/^(?:dashboard-|personal-document-drafts|request-failure|api-cache-races|workspace-live-events|industry-page-structure|page-settings-access|security-boundaries|railway-schema-preflight|deployment-build-config)/],
];
const browsers=[
 'business-partner','labor-quotation-customers','employee-validation','employee-salary-preview','holiday-leave','work-time-requests',
 'style-packaging','order-read','order-style-lookup','order-layout-drag','order-shipments','work-entry-save','work-log-ct-loading',
 'production-excess','missing-process-records','work-style-overview','revenue-analysis','payroll-management','payroll-payables',
 'inventory-variant-management','inventory-movements','inventory-approval','expense-material-payment',
 'invoice-workflow','order-invoice-entry','invoice-list-detail','general-invoice','expense-editor','expense-payment-schedule',
 'ledger-registration','ledger-workspace','linked-ledger-evidence','approval-review','personal-document-drafts',
 'account-overview-layout','cash-plan-layout','account-balance-chart','cash-plan',
 'dashboard-document-load','dashboard-widgets','workspace-refresh-recovery',
].map(name=>`scripts/${name}-browser.test.mjs`);
const files=readdirSync('scripts').filter(name=>name.endsWith('.test.mjs')&&!name.includes('-browser')&&!external.has(name.slice(0,-9)));
const selected=process.argv.find(arg=>arg.startsWith('--phase='))?.slice(8);
const jobs=process.argv.includes('--browser')?[['browser',browsers]]:phases.filter(([name])=>!selected||name===selected).map(([name,pattern])=>[name,files.filter(file=>pattern.test(file)).map(file=>'scripts/'+file)]);
if(!jobs.length)throw Error('Unknown review phase: '+selected);
if(process.argv.includes('--list')){for(const [name,paths] of jobs)console.log(name+': '+paths.join(' '));}
else{
 console.log('Coverage excludes operational scripts and dedicated PostgreSQL suites: '+[...external].join(', '));
 let failed=false;
 for(const [phase,paths] of jobs){
  console.log(`START ${phase}: ${paths.length} suites`);
  const groups=phase==='browser'?paths.map(path=>[path]):[paths];
  for(const group of groups){
   const args=phase==='browser'?group:['--test','--test-reporter=spec','--test-concurrency=2',...group];
   const result=await new Promise(resolve=>{
    const child=spawn(process.execPath,args,{windowsHide:true,stdio:['ignore','pipe','pipe']});let output='';
    child.stdout.on('data',data=>{output+=data;});child.stderr.on('data',data=>{output+=data;});
    child.once('error',error=>resolve({code:1,output:output+'\n'+error.message}));
    child.once('close',code=>resolve({code:code??1,output}));
   });
   failed||=result.code!==0;
   console.log(`${result.code===0?'PASS':'FAIL'} ${phase==='browser'?group[0]:phase}`);
   const summary=result.output.split('\n').filter(line=>/^ℹ (?:tests |pass |fail |cancelled |skipped |duration_ms )|^PASS /u.test(line));
   console.log(summary.join('\n'));
   if(result.code!==0){
    const failures=result.output.split('\n✖ failing tests:')[1];
    console.log(failures||result.output.slice(-12000));
   }
  }
 }
 process.exitCode=failed?1:0;
}
