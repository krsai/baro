import assert from 'node:assert/strict';
import {chromium} from 'playwright-core';

// Real deployed HTTP and browser requests, without fixture APIs or credentials.
// Authenticated business acceptance must be recorded separately.
const frontend=new URL(process.env.BARO_SMOKE_FRONTEND_URL||'https://www.barogarment.com');
const backend=new URL(process.env.BARO_SMOKE_BACKEND_URL||'https://baro-production.up.railway.app');
const timeout=30000;
for(const [name,origin] of [['frontend',frontend],['backend',backend]]){
 const response=await fetch(new URL('/health',origin),{signal:AbortSignal.timeout(timeout)});
 assert.equal(response.status,200,name+' health');
 const health=await response.json();assert.equal(health.ok,true,name+' health payload');
 if(name==='backend')assert.equal(health.ready,true,'backend readiness');
 console.log('PASS deployed '+name+' health');
}
for(const route of ['/invoices/drafts','/expense-requests','/freight/jobs']){
 const url=new URL(route,backend);url.searchParams.set('orgId','1');
 const response=await fetch(url,{signal:AbortSignal.timeout(timeout)});
 assert.equal(response.status,401,'anonymous business API '+route);await response.body?.cancel();
 console.log('PASS deployed anonymous API protection '+route);
}
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
try{
 for(const width of [1440,390]){
  const context=await browser.newContext({viewport:{width,height:900},hasTouch:width===390});
  const errors=[],failedAssets=[],blockedWrites=[];
  await context.route('**/*',route=>{
   const request=route.request();
   if(['GET','HEAD','OPTIONS'].includes(request.method()))return route.continue();
   blockedWrites.push(request.method()+' '+new URL(request.url()).pathname);return route.abort();
  });
  const page=await context.newPage();page.setDefaultTimeout(timeout);
  page.on('pageerror',error=>errors.push(error.message));
  page.on('response',response=>{const url=new URL(response.url());if(url.origin===frontend.origin&&response.status()>=400)failedAssets.push(response.status()+' '+url.pathname);});
  for(const route of ['/','/invoices','/outsourcing-record','/shipping','/bank-ledger']){
   const response=await page.goto(new URL(route,frontend).href,{waitUntil:'networkidle',timeout});assert.equal(response.status(),200,'SPA deep link '+route);
   await page.locator('.lineos-google-button').waitFor({state:'visible'});
   assert.equal(await page.locator('.lineos-google-button').isEnabled(),true,'deployed authentication configuration');
   assert.equal(new URL(page.url()).pathname,'/login','anonymous route protection '+route);
   console.log('PASS deployed anonymous '+route+' at '+width+'px');
  }
  for(const [language,code,loginText] of [['English','en','Continue with Google'],['Korean','ko','Google로 계속하기'],['Vietnamese','vi','Tiếp tục với Google']]){
   await page.getByRole('button',{name:language+' language',exact:true}).click();
   await page.waitForFunction(value=>document.documentElement.lang===value,code);
   assert.equal((await page.locator('.lineos-google-button').innerText()).trim(),loginText);
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true,'login horizontal overflow '+language+' '+width);
   const companies=page.locator('.MuiToggleButtonGroup-root').first().getByRole('button');
   assert.ok(await companies.count()>1);
   for(let i=0;i<await companies.count();i++){
    if(width===390)await companies.nth(i).tap();else await companies.nth(i).click();
    assert.equal(await companies.nth(i).getAttribute('aria-pressed'),'true','company selection');
   }
   await page.locator('.lineos-google-button').focus();assert.equal(await page.locator('.lineos-google-button').evaluate(node=>node===document.activeElement),true);
   console.log('PASS deployed '+language+' language, company selection and login focus at '+width+'px');
  }
  assert.deepEqual(blockedWrites,[],'public smoke must not attempt writes');
  assert.deepEqual(failedAssets,[],'deployed asset responses');assert.deepEqual(errors,[],'deployed JavaScript runtime');
  await context.close();
 }
}finally{await browser.close();}
console.log('PASS deployed public smoke; authenticated business acceptance was not exercised');
