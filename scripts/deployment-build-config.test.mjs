import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {retentionOrigin} from '../frontend/build-with-retained-assets.mjs';
const read=path=>JSON.parse(readFileSync(path,'utf8'));
test('production deploys watch their own roots and give Node time to drain',()=>{
 for(const root of ['frontend','backend']){
  const config=read(root+'/railway.json');
  assert.deepEqual(config.build.watchPatterns,['/'+root+'/**']);
  assert.ok(Number(config.deploy.drainingSeconds)>25);
  if(root==='backend')assert.match(config.deploy.startCommand,/node scripts\/railway-schema-preflight\.js && exec node dist\/index\.js/);
  else assert.equal(config.deploy.startCommand,'node server.js');
 }
 const config=read('frontend/railpack.json');
 assert.ok(config.steps.build.caches.includes('baro-assets-v1'));
 assert.equal(config.caches['baro-assets-v1'].directory,'/var/cache/baro-assets');
});
test('frontend Railway uses a package-local build without leaking retention flags into TypeScript',()=>{
 const frontend=read('frontend/railway.json'),backend=read('backend/railway.json');
 assert.equal(frontend.build.buildCommand,'npm run build');
 assert.equal(read('frontend/package.json').scripts.build,'node build-with-retained-assets.mjs');
 assert.equal(read('backend/package.json').scripts.build,'tsc');
 assert.ok(!frontend.build.buildCommand.includes('--retain-from'));
 assert.equal(backend.build.buildCommand,'npm run prisma:prepare-client && npm run build');
 assert.equal(backend.deploy.preDeployCommand,'npm run railway:predeploy');
 assert.equal(backend.deploy.healthcheckPath,'/ready');
});
test('production asset retention stays enabled without command forwarding and does not run in local builds',()=>{
 const railway={RAILWAY_SERVICE_ID:'frontend',RAILWAY_ENVIRONMENT_NAME:'production'};
 assert.equal(retentionOrigin([],railway),'https://www.barogarment.com');
 assert.equal(retentionOrigin([],{NODE_ENV:'production'}),null);
 assert.equal(retentionOrigin([],{...railway,RAILWAY_ENVIRONMENT_NAME:'staging'}),null);
 assert.equal(retentionOrigin([],{FRONTEND_RETAIN_FROM:'https://preview.example.test'}),'https://preview.example.test');
 assert.equal(retentionOrigin(['--retain-from=https://explicit.example.test'],railway),'https://explicit.example.test');
 assert.throws(()=>retentionOrigin(['--retain-from='],railway),/empty/);
});
