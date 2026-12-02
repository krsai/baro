import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp, mkdir, writeFile, copyFile, symlink, rm, utimes} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {spawn} from 'node:child_process';
import http from 'node:http';
import {once} from 'node:events';
import {brotliDecompressSync,gunzipSync} from 'node:zlib';
import {compressFrontendAssets} from '../frontend/compress-assets.mjs';
import encodings from '../frontend/asset-encoding.cjs';

test('encoding selection respects quality, exclusions and identity fallback',()=>{
 for(const [header,expected]of [
  [undefined,['identity']],['gzip, br',['br','gzip','identity']],
  ['br;q=0.3,gzip;q=0.8,identity;q=0.1',['gzip','br','identity']],
  ['*;q=1,br;q=0',['gzip','identity']],['*;q=0',[]],
  ['BR;Q=1,gzip;q=invalid',['br','identity']],
  ['identity;q=0,br;q=0,gzip;q=0',[]],
 ])assert.deepEqual(encodings.preferredEncodings(header),expected,header);
});

test('static server isolates malformed URLs and rejects sibling/symlink escapes while preserving SPA and asset caching', {timeout:20000}, async()=>{
 const root=await mkdtemp(path.join(tmpdir(),'baro-static-'));
 let child;
 try{
  await mkdir(path.join(root,'dist/assets'),{recursive:true});
  await mkdir(path.join(root,'dist-private'));
  await writeFile(path.join(root,'dist/index.html'),'BARO SPA');
  const assetBody='console.log("BARO");'.repeat(200);
  await writeFile(path.join(root,'dist/assets/app.js'),assetBody);
  await writeFile(path.join(root,'dist-private/probe.txt'),'OUTSIDE');
  await copyFile('frontend/server.js',path.join(root,'server.cjs'));
  await copyFile('frontend/asset-encoding.cjs',path.join(root,'asset-encoding.cjs'));
  await symlink(path.join(root,'dist-private'),path.join(root,'dist/external'),process.platform==='win32'?'junction':'dir');
  assert.ok(await compressFrontendAssets(path.join(root,'dist'))>=2);
  await symlink(path.join(root,'dist/.compressed'),path.join(root,'dist/compressed-alias'),process.platform==='win32'?'junction':'dir');
  // An ephemeral port avoids interfering with any user server.
  child=spawn(process.execPath,[path.join(root,'server.cjs')],{env:{...process.env,HOST:'127.0.0.1',PORT:'0'},stdio:['ignore','pipe','pipe'],windowsHide:true});
  let stderr='';child.stderr.on('data',data=>stderr+=data);
  const started=await Promise.race([once(child.stdout,'data'),once(child,'exit').then(()=>{throw Error(stderr||'Server exited before listening')})]);
  const port=Number(String(started[0]).match(/:(\d+)/)[1]);
  const get=(resource,headers={},method='GET')=>new Promise((resolve,reject)=>{
   const request=http.request({host:'127.0.0.1',port,path:resource,headers,method},res=>{const chunks=[];res.on('data',part=>chunks.push(part));res.on('end',()=>{const bytes=Buffer.concat(chunks);resolve({status:res.statusCode,headers:res.headers,body:bytes.toString(),bytes});});});request.on('error',reject);request.end();
  });
  for(const resource of ['/%ZZ','/%E0%A4%A','/%00'])assert.equal((await get(resource)).status,400,resource);
  for(const resource of ['/..%2fdist-private/probe.txt','/..%5cdist-private/probe.txt','/external/probe.txt']){
   const response=await get(resource);assert.equal(response.status,404,resource);assert.ok(!response.body.includes('OUTSIDE'));
  }
  assert.equal((await get('/health')).status,200);
  const spa=await get('/shipping/job-1');assert.equal(spa.body,'BARO SPA');assert.match(spa.headers['cache-control'],/no-store/);
  const asset=await get('/assets/app.js');assert.equal(asset.status,200);assert.match(asset.headers['cache-control'],/immutable/);
  assert.equal(asset.body,assetBody);
  for(const [accept,encoding]of [['gzip, br','br'],['br;q=0,gzip','gzip'],['*;q=1,br;q=0','gzip']]){
   const compressed=await get('/assets/app.js',{'Accept-Encoding':accept});
   assert.equal(compressed.headers['content-encoding'],encoding);assert.equal(compressed.headers.vary,'Accept-Encoding');
   assert.equal((encoding==='br'?brotliDecompressSync:gunzipSync)(compressed.bytes).toString(),assetBody);
   assert.equal(Number(compressed.headers['content-length']),compressed.bytes.length);assert.ok(compressed.bytes.length<asset.bytes.length);
  }
  const plain=await get('/assets/app.js',{'Accept-Encoding':'br;q=0,gzip;q=0'});assert.equal(plain.headers['content-encoding'],undefined);assert.equal(plain.body,assetBody);
  const head=await get('/assets/app.js',{'Accept-Encoding':'br'},'HEAD');assert.equal(head.bytes.length,0);assert.equal(head.headers['content-encoding'],'br');assert.ok(Number(head.headers['content-length'])>0);
  assert.equal((await get('/assets/app.js',{'Accept-Encoding':'identity;q=0,*;q=0'})).status,406);
  assert.equal((await get('/.compressed/assets/app.js.br')).status,404);
  assert.equal((await get('/compressed-alias/assets/app.js.br')).status,404);
  assert.equal((await get('/assets/..%2f.compressed/assets/app.js.br')).status,404);
  const stale=new Date(Date.now()-60000);
  for(const extension of ['br','gz'])await utimes(path.join(root,'dist/.compressed/assets/app.js.'+extension),stale,stale);
  const staleFallback=await get('/assets/app.js',{'Accept-Encoding':'br,gzip'});
  assert.equal(staleFallback.headers['content-encoding'],undefined);assert.equal(staleFallback.body,assetBody);
  await writeFile(path.join(root,'dist/assets/retained.js'),'retained');
  assert.equal((await get('/assets/retained.js',{'Accept-Encoding':'br,gzip'})).body,'retained');
  assert.equal((await get('/missing.js')).status,404);
  assert.equal(child.exitCode,null);assert.equal(stderr,'');
 }finally{
  if(child&&child.exitCode===null){const exited=once(child,'exit');child.kill();await exited;}
  await rm(root,{recursive:true,force:true});
 }
});
