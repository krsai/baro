import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {readFileSync,readdirSync} from 'node:fs';
import {gzipSync} from 'node:zlib';
import http from 'node:http';
import {chromium} from 'playwright-core';

const html=readFileSync('frontend/dist/index.html','utf8');
const initial=[...html.matchAll(/(?:src|href)="(\/assets\/[^"?]+\.js)"/g)].map(match=>match[1]);
assert.ok(!initial.some(file=>/vendor-(?:work-excel|invoice-excel|invoice-pdf|dnd|dnd-state|phone|mui-x)-/.test(file)));
const files=readdirSync('frontend/dist/assets');
const modules=['SystemLocalAi','SystemShippingLocations','ShippingRequests','FreightJobs','WorkEntry','Work','Attendance','TradePartners','Assign'].map(name=>{
 const file=files.find(file=>file.startsWith(name+'-')&&file.endsWith('.js'));
 assert.ok(file,'Missing built page '+name);return '/assets/'+file;
});
const child=spawn(process.execPath,['frontend/server.js'],{env:{...process.env,HOST:'127.0.0.1',PORT:'0'},stdio:['ignore','pipe','pipe'],windowsHide:true});
let browser;
try{
 const [started]=await once(child.stdout,'data'),origin='http://127.0.0.1:'+String(started).match(/:(\d+)/)[1];
 browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
 const page=await browser.newPage(),errors=[],requests=[];
 page.on('pageerror',error=>errors.push(error.message));page.on('request',request=>requests.push(request.url()));
 await page.route('**/*',route=>{
  const url=route.request().url();
  if(url.startsWith(origin))return route.continue();
  if(new URL(url).pathname==='/text-acronyms')return route.fulfill({status:200,json:{revision:1,entries:[]},headers:{'Access-Control-Allow-Origin':'*'}});
  return route.fulfill({status:200,body:'',headers:{'Access-Control-Allow-Origin':'*'}});
 });
 await page.goto(origin+'/login');await page.locator('.lineos-google-button').waitFor();
 assert.ok(!requests.some(url=>/vendor-(?:work-excel|invoice-excel|invoice-pdf|dnd|dnd-state|phone|mui-x)-/.test(url)),'Login must not load work, transport, contact editors or export dependencies');
 // Shared chunks may expose Rollup's named aliases instead of a default export.
 for(const module of modules)assert.ok(await page.evaluate(async url=>Object.values(await import(url)).some(value=>typeof value==='function'),module),module);
 assert.ok(requests.some(url=>/vendor-work-excel-/.test(url)),'Work page must still load its spreadsheet library');
 assert.ok(requests.some(url=>/vendor-phone-/.test(url)),'Contact editors must still load phone validation');
 assert.ok(requests.some(url=>/vendor-dnd-state-/.test(url)),'Assignment pages must still load drag state');
 assert.deepEqual(errors,[]);
 const bytes=initial.reduce((sum,file)=>sum+readFileSync('frontend/dist'+file).length,0);
 const gzip=initial.reduce((sum,file)=>sum+gzipSync(readFileSync('frontend/dist'+file)).length,0);
 const transferred=await Promise.all(initial.map(file=>new Promise((resolve,reject)=>{
  http.get(origin+file,{headers:{'Accept-Encoding':'br,gzip'}},res=>{
   let size=0;res.on('data',part=>size+=part.length);res.on('error',reject);
   res.on('end',()=>{try{assert.equal(res.statusCode,200);assert.equal(res.headers['content-encoding'],'br');assert.equal(size,Number(res.headers['content-length']));resolve(size);}catch(error){reject(error);}});
  }).on('error',reject);
 })));
 console.log(`PASS built login and nine lazy pages; initial JS ${bytes} bytes, gzip ${gzip} bytes, actual Brotli HTTP ${transferred.reduce((a,b)=>a+b,0)} bytes.`);
}finally{
 await browser?.close();if(child.exitCode===null){const exited=once(child,'exit');child.kill();await exited;}
}
