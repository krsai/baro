import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp, mkdir, writeFile, copyFile, symlink, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {spawn} from 'node:child_process';
import http from 'node:http';
import {once} from 'node:events';

test('static server isolates malformed URLs and rejects sibling/symlink escapes while preserving SPA and asset caching', {timeout:20000}, async()=>{
 const root=await mkdtemp(path.join(tmpdir(),'baro-static-'));
 let child;
 try{
  await mkdir(path.join(root,'dist/assets'),{recursive:true});
  await mkdir(path.join(root,'dist-private'));
  await writeFile(path.join(root,'dist/index.html'),'BARO SPA');
  await writeFile(path.join(root,'dist/assets/app.js'),'console.log("BARO")');
  await writeFile(path.join(root,'dist-private/probe.txt'),'OUTSIDE');
  await copyFile('frontend/server.js',path.join(root,'server.cjs'));
  await symlink(path.join(root,'dist-private'),path.join(root,'dist/external'),process.platform==='win32'?'junction':'dir');
  // An ephemeral port avoids interfering with any user server.
  child=spawn(process.execPath,[path.join(root,'server.cjs')],{env:{...process.env,HOST:'127.0.0.1',PORT:'0'},stdio:['ignore','pipe','pipe'],windowsHide:true});
  let stderr='';child.stderr.on('data',data=>stderr+=data);
  const started=await Promise.race([once(child.stdout,'data'),once(child,'exit').then(()=>{throw Error(stderr||'Server exited before listening')})]);
  const port=Number(String(started[0]).match(/:(\d+)/)[1]);
  const get=resource=>new Promise((resolve,reject)=>{
   http.get({host:'127.0.0.1',port,path:resource},res=>{let body='';res.setEncoding('utf8');res.on('data',part=>body+=part);res.on('end',()=>resolve({status:res.statusCode,headers:res.headers,body}));}).on('error',reject);
  });
  for(const resource of ['/%ZZ','/%E0%A4%A','/%00'])assert.equal((await get(resource)).status,400,resource);
  for(const resource of ['/..%2fdist-private/probe.txt','/..%5cdist-private/probe.txt','/external/probe.txt']){
   const response=await get(resource);assert.equal(response.status,404,resource);assert.ok(!response.body.includes('OUTSIDE'));
  }
  assert.equal((await get('/health')).status,200);
  const spa=await get('/shipping/job-1');assert.equal(spa.body,'BARO SPA');assert.match(spa.headers['cache-control'],/no-store/);
  const asset=await get('/assets/app.js');assert.equal(asset.status,200);assert.match(asset.headers['cache-control'],/immutable/);
  assert.equal((await get('/missing.js')).status,404);
  assert.equal(child.exitCode,null);assert.equal(stderr,'');
 }finally{
  if(child&&child.exitCode===null){const exited=once(child,'exit');child.kill();await exited;}
  await rm(root,{recursive:true,force:true});
 }
});
