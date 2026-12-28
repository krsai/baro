import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createRequire} from 'node:module';
import {readFileSync} from 'node:fs';
import {ledgerReferenceRows} from '../frontend/src/utils/ledgerReferences.mjs';
import {changeApprovalFixture,seedChangeApproval,seedStagedLedgerApproval} from './helpers/change-approval-fixture.mjs';
const require=createRequire(import.meta.url);
const {evidenceStorageConfig,companyEvidenceStorageConfig,evidenceStorageForRoot,evidenceUploadInput,uploadEvidence,webdavEvidenceStore,attachmentPath}=require('../backend/dist/services/evidenceStorage');
const {validateAttachmentEvidence,evidenceAttachmentActor,registerEvidenceAttachmentRoutes}=require('../backend/dist/services/evidenceAttachments');
const {registerExpenseRequest}=require('../backend/dist/services/expenseRequest');
const {requestChangeApproval,decideChangeApproval}=require('../backend/dist/services/changeApprovals');
const {normalizeDocumentEvidence,evidenceDisplayFilename}=require('../backend/dist/services/documentEvidence');
const {validEvidencePath}=require('../backend/dist/utils/evidencePath');
const bytes=Buffer.from('%PDF-1.7\nTest Evidence\n%%EOF');
const input=(extra={})=>({clientKey:randomUUID(),fileName:'11월 운송비 영수증.pdf',contentBase64:bytes.toString('base64'),...extra});
test('Excel evidence uses matching signatures and supports NAS history paths',async()=>{
 const {evidenceHistoryKey}=require('../backend/dist/services/evidenceStorage');
 const samples=[['xls',Buffer.from([208,207,17,224,161,177,26,225]),'application/vnd.ms-excel'],['xlsx',Buffer.concat([Buffer.from([80,75,3,4]),Buffer.from('[Content_Types].xml xl/workbook.xml')]),'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet']];
 for(const [extension,content,contentType] of samples){
  const file=evidenceUploadInput(input({fileName:'Evidence.'+extension.toUpperCase(),contentBase64:content.toString('base64')}));
  assert.equal(file.contentType,contentType);
  assert.equal(evidenceHistoryKey({id:file.id,storageKey:'2026/12/ENTRY-1.'+extension}),'2026/12/.history/'+file.id+'.'+extension);
  assert.throws(()=>evidenceUploadInput(input({fileName:'wrong.'+extension})),/EVIDENCE_FILE_TYPE/);
  const calls=[],store=webdavEvidenceStore(evidenceStorageConfig(1,envFor(1)),async(url,options)=>{calls.push(options.method);return options.method==='GET'?new Response(content,{status:200}):new Response(null,{status:201});});
  await store.write('2026/12/'+file.id+'.'+extension,content);assert.ok(calls.includes('PUT'));
 }
 assert.throws(()=>evidenceUploadInput(input({fileName:'archive.xlsx',contentBase64:Buffer.from('PK\x03\x04ordinary zip').toString('base64')})),/EVIDENCE_FILE_TYPE/);
});
const envFor=org=>({EVIDENCE_NAS_COMPANIES_JSON:JSON.stringify({[org]:{baseUrl:'https://nas.example.test/DEX_EVIDENCE/',username:'dex_app',password:'test-only'}})});
const sharedEnv={EVIDENCE_NAS_SHARED_JSON:JSON.stringify({baseUrl:'https://nas.example.test/lineos/',username:'lineos_app',password:'test-only',cloudflareAccess:{clientId:'test-client.access',clientSecret:'test-secret'}})};

test('shared SaaS storage automatically isolates new tenants and preserves explicit legacy roots',async()=>{
 const a=evidenceStorageConfig(1,sharedEnv),b=evidenceStorageConfig(1845,sharedEnv),newTenant=evidenceStorageConfig(98765,sharedEnv);
 assert.equal(a.baseUrl,'https://nas.example.test/lineos/1/');
 assert.equal(b.baseUrl,'https://nas.example.test/lineos/1845/');
 assert.equal(newTenant.baseUrl,'https://nas.example.test/lineos/98765/');
 assert.equal(a.username,b.username);
 const mixed={...sharedEnv,...envFor(1)};
 assert.equal(evidenceStorageConfig(1,mixed).baseUrl,'https://nas.example.test/DEX_EVIDENCE/');
 assert.equal(evidenceStorageConfig(1845,mixed).baseUrl,b.baseUrl);
 for(const org of [0,-1,1.5,NaN,Infinity,Number.MAX_SAFE_INTEGER+1,'1/../2'])assert.throws(()=>evidenceStorageConfig(org,sharedEnv),/EVIDENCE_STORAGE_CONFIG/);
 for(const value of ['broken','null','[]','{}',JSON.stringify({baseUrl:'http://nas.test/lineos/',username:'x',password:'y'})])assert.throws(()=>evidenceStorageConfig(1,{EVIDENCE_NAS_SHARED_JSON:value}),/EVIDENCE_STORAGE_CONFIG/);
 const overlap={...sharedEnv,EVIDENCE_NAS_COMPANIES_JSON:JSON.stringify({2:{baseUrl:a.baseUrl,username:'legacy',password:'test'}})};
 assert.throws(()=>evidenceStorageConfig(1,overlap),/EVIDENCE_STORAGE_CONFIG/);
 const calls=[],key='2026/12/'+randomUUID()+'.pdf';
 const fake=async(url,o)=>{calls.push({url:String(url),...o});return o.method==='GET'?new Response(bytes):new Response(null,{status:201});};
 await webdavEvidenceStore(a,fake).write(key,bytes);
 assert.deepEqual(calls.map(c=>[c.method,c.url]),[
  ['MKCOL',a.baseUrl],['MKCOL',a.baseUrl+'2026/'],['MKCOL',a.baseUrl+'2026/12/'],['PUT',a.baseUrl+key],['GET',a.baseUrl+key],
 ]);
 assert.ok(calls.every(c=>c.headers['CF-Access-Client-Secret']==='test-secret'&&c.redirect==='error'));
 calls.length=0;
 await assert.rejects(webdavEvidenceStore(a,fake).write('../1845/receipt.pdf',bytes),/EVIDENCE_FILE_INVALID/);
 assert.equal(calls.length,0);
 await assert.rejects(webdavEvidenceStore(a,async()=>new Response(null,{status:403})).write(key,bytes),/EVIDENCE_STORAGE_UNAVAILABLE/);
});

test('company code folders preserve numeric roots and reject cross-company roots',async()=>{
 const config=evidenceStorageConfig(1,sharedEnv,'BARO');
 assert.equal(config.baseUrl,'https://nas.example.test/lineos/BARO/');
 assert.equal(evidenceStorageForRoot(config,'https://nas.example.test/lineos/1/').baseUrl,'https://nas.example.test/lineos/1/');
 for(const root of ['https://nas.example.test/lineos/2/','https://nas.example.test/lineos/DEXL/','https://other.test/lineos/1/'])assert.throws(()=>evidenceStorageForRoot(config,root),/EVIDENCE_STORAGE_CONFIG/);
 for(const code of ['../BARO','BARO/DEX','1','BARO%2fDEX'])assert.throws(()=>evidenceStorageConfig(1,sharedEnv,code),/EVIDENCE_STORAGE_CONFIG/);
 const db={organization:{findUnique:async()=>({code:'BARO'}),findFirst:async()=>null}};
 assert.equal((await companyEvidenceStorageConfig(db,1,sharedEnv)).baseUrl,config.baseUrl);
 db.organization.findFirst=async()=>({id:2});await assert.rejects(companyEvidenceStorageConfig(db,1,sharedEnv),/EVIDENCE_STORAGE_CONFIG/);
 const explicit=evidenceStorageConfig(1,{...sharedEnv,...envFor(1)},'BARO');assert.equal(explicit.baseUrl,'https://nas.example.test/DEX_EVIDENCE/');
});

test('company storage config is absent by default and cannot overlap companies or use plaintext transport',()=>{
 assert.equal(evidenceStorageConfig(1,{}),null);
 assert.equal(evidenceStorageConfig(2,envFor(1)),null);
 for(const config of [[],{1:{baseUrl:'http://nas.test/share/',username:'a',password:'x'}},{1:{baseUrl:'https://nas.test/',username:'a',password:'x'}},{1:{baseUrl:'https://nas.test/share/',username:'a',password:'x'},2:{baseUrl:'https://nas.test/share/sub/',username:'b',password:'x'}},{1:{baseUrl:'https://nas.test/a/',username:'same',password:'x'},2:{baseUrl:'https://nas.test/b/',username:'same',password:'x'}}])assert.throws(()=>evidenceStorageConfig(1,{EVIDENCE_NAS_COMPANIES_JSON:JSON.stringify(config)}),/EVIDENCE_STORAGE_CONFIG/);
 assert.throws(()=>evidenceStorageConfig(1,{EVIDENCE_NAS_COMPANIES_JSON:'broken'}),/EVIDENCE_STORAGE_CONFIG/);
});
test('expense requests can precede signed evidence',async()=>{await validateAttachmentEvidence({},1,[],'EXPENSE');});

test('expense local paths require a real ready attachment for replacement',async()=>{
 const previous=[{path:'C:/old.pdf',reference:'OLD'}],replacement={path:attachmentPath(randomUUID(),'new.pdf'),reference:''};
 assert.deepEqual(normalizeDocumentEvidence([replacement],previous,true),[replacement]);
 assert.throws(()=>normalizeDocumentEvidence([],previous,true),/LEGACY_EVIDENCE_READ_ONLY/);
 assert.throws(()=>normalizeDocumentEvidence([{path:'C:/other.pdf',reference:''}],previous,true),/LEGACY_EVIDENCE_READ_ONLY/);
 assert.throws(()=>normalizeDocumentEvidence([replacement],previous),/LEGACY_EVIDENCE_READ_ONLY/);
 await assert.rejects(validateAttachmentEvidence({evidenceAttachment:{findFirst:async()=>null}},1,[replacement],'EXPENSE'),/EVIDENCE_FILE_NOT_FOUND/);
 assert.deepEqual(previous,[{path:'C:/old.pdf',reference:'OLD'}]);
});

test('upload validates original filenames, actual signatures and bounded payloads',()=>{
 const file=evidenceUploadInput(input());assert.equal(file.contentType,'application/pdf');assert.equal(file.byteSize,bytes.length);
 assert.equal(validEvidencePath(attachmentPath(file.id,file.fileName)),false,'legacy path APIs cannot accept managed attachments');
 assert.equal(evidenceDisplayFilename(attachmentPath(file.id,file.fileName)),file.fileName);
 assert.deepEqual(ledgerReferenceRows({evidenceType:'FILE',evidenceNumber:attachmentPath(file.id,file.fileName)},'ko'),[['증빙 파일명',file.fileName]]);
 assert.equal(evidenceDisplayFilename('/nas-evidence/'+file.id+'/%bad%'),'%bad%');
 for(const bad of [{fileName:'../file.pdf'},{fileName:'bad.exe'},{fileName:'receipt.pdf',contentBase64:Buffer.from('not pdf').toString('base64')},{contentBase64:'a'.repeat(8*1024*1024)},{clientKey:'not-an-id'}])assert.throws(()=>evidenceUploadInput(input(bad)),/EVIDENCE_FILE_/);
});

test('Cloudflare Access credentials are paired, scoped to company storage, and sent with WebDAV authentication',async()=>{
 const companies=JSON.parse(envFor(1).EVIDENCE_NAS_COMPANIES_JSON);
 companies[1].cloudflareAccess={clientId:'test-client.access',clientSecret:'test-secret'};
 companies[2]={baseUrl:'https://other-nas.example.test/BARO/',username:'baro_app',password:'other-test'};
 const env={EVIDENCE_NAS_COMPANIES_JSON:JSON.stringify(companies)},config=evidenceStorageConfig(1,env),calls=[];
 const fake=async(url,options)=>{calls.push({url:String(url),...options});return options.method==='GET'?new Response(bytes):new Response(null,{status:201});};
 const key='2026/12/'+randomUUID()+'.pdf';
 await webdavEvidenceStore(config,fake).write(key,bytes);
 await webdavEvidenceStore(config,fake).read(key);
 assert.deepEqual(calls.map(c=>c.method),['MKCOL','MKCOL','PUT','GET','GET']);
 for(const call of calls){
  assert.equal(call.headers['CF-Access-Client-Id'],'test-client.access');
  assert.equal(call.headers['CF-Access-Client-Secret'],'test-secret');
  assert.equal(call.headers.Authorization,'Basic '+Buffer.from('dex_app:test-only').toString('base64'));
  assert.ok(call.url.startsWith(config.baseUrl));assert.equal(call.redirect,'error');
 }
 calls.length=0;
 await webdavEvidenceStore(evidenceStorageConfig(2,env),fake).read(key);
 assert.equal(calls[0].headers['CF-Access-Client-Id'],undefined);
 assert.equal(calls[0].headers['CF-Access-Client-Secret'],undefined);
 for(const access of [null,{},[],{clientId:'id'},{clientSecret:'secret'},{clientId:'',clientSecret:'secret'},{clientId:'id',clientSecret:'bad\r\nheader'},{clientId:12,clientSecret:'secret'}]){
  companies[1].cloudflareAccess=access;
  assert.throws(()=>evidenceStorageConfig(1,{EVIDENCE_NAS_COMPANIES_JSON:JSON.stringify(companies)}),/EVIDENCE_STORAGE_CONFIG/);
 }
 await assert.rejects(webdavEvidenceStore(config,async()=>new Response(null,{status:403})).write(key,bytes),/EVIDENCE_STORAGE_UNAVAILABLE/);
 await assert.rejects(webdavEvidenceStore(config,async()=>{throw Error('sensitive upstream details');}).read(key),/^Error: EVIDENCE_STORAGE_UNAVAILABLE$/);
});
test('WebDAV creates server folders, refuses overwrites and verifies retry content',async()=>{
 const config=evidenceStorageConfig(1,envFor(1)),calls=[];
 const fake=async(url,options)=>{calls.push({url:String(url),...options});return options.method==='MKCOL'?new Response(null,{status:405}):options.method==='PUT'?new Response(null,{status:412}):new Response(bytes);};
 const store=webdavEvidenceStore(config,fake);await store.write('2026/11/'+randomUUID()+'.pdf',bytes);
 assert.deepEqual(calls.map(c=>c.method),['MKCOL','MKCOL','PUT','GET']);assert.equal(calls[2].headers['If-None-Match'],'*');assert.ok(calls.every(c=>c.url.startsWith(config.baseUrl)&&c.redirect==='error'));
 await assert.rejects(webdavEvidenceStore(config,async(url,o)=>o.method==='GET'?new Response('other'):new Response(null,{status:201})).write('2026/11/'+randomUUID()+'.pdf',bytes),/EVIDENCE_STORAGE_MISMATCH/);
 await assert.rejects(store.read('../secret.pdf'),/EVIDENCE_FILE_INVALID/);
});
test('NAS evidence routes fail closed for inactive employees, company roles and saved feature policy',async()=>{
 const db={employee:{findFirst:async()=>({id:1,orgRole:'OPERATOR'})}},gates={canAccess:async()=>false};
 await assert.rejects(evidenceAttachmentActor(db,1,1,'BANK_LEDGER',gates,'SERVICE'),/EVIDENCE_ACCESS_DENIED/);
 await assert.rejects(evidenceAttachmentActor(db,1,1,'EXPENSE',gates,'SERVICE'),/EVIDENCE_ACCESS_DENIED/);
 await assert.rejects(evidenceAttachmentActor({employee:{findFirst:async()=>null}},1,1,'EXPENSE',gates,'SERVICE'),/EVIDENCE_ACCESS_DENIED/);
});
test('company attachments retain original names, retry safely, link actual document FKs and preserve approval history',async()=>{
 const f=await changeApprovalFixture({registration:true});try{
 const db=f.db,s=await seedStagedLedgerApproval(db),org=s.company.id,scope={orgId:org,actorId:s.people.junior.id,purpose:'EXPENSE'},env=envFor(org),first=input(),objects=new Map();let writes=0;
 const store=()=>({write:async(key,data)=>{writes++;objects.set(key,data);},read:async key=>objects.get(key)});
 await assert.rejects(uploadEvidence(db,scope,first,store,{}),/EVIDENCE_STORAGE_NOT_CONFIGURED/);assert.equal(await db.evidenceAttachment.count(),2);
 const evidence=await uploadEvidence(db,scope,first,store,env);assert.equal(evidence.path,attachmentPath(first.clientKey,first.fileName));
 const routes=new Map(),gates={requireOrgRole:async()=>({organization:s.company}),actorId:()=>s.people.junior.id,canAccess:async()=>true};
 registerEvidenceAttachmentRoutes({get:(path,fn)=>routes.set('GET '+path,fn),post:(path,fn)=>routes.set('POST '+path,fn)},db,gates);
 const oldEnv=process.env.EVIDENCE_NAS_COMPANIES_JSON;
 try{
  delete process.env.EVIDENCE_NAS_COMPANIES_JSON;
  const response={setHeader(){},json(value){this.value=value;}};
  await routes.get('GET /evidence-attachments/status')({query:{purpose:'EXPENSE'}},response);
  assert.deepEqual(response.value,{configured:false,maxBytes:5242880});
  gates.requireOrgRole=async()=>({organization:s.other});
  await assert.rejects(routes.get('GET /evidence-attachments/:id/content')({params:{id:first.clientKey}},response),/EVIDENCE_FILE_NOT_FOUND/);
  gates.requireOrgRole=async()=>({organization:s.company});
  await assert.rejects(routes.get('GET /evidence-attachments/:id/content')({params:{id:first.clientKey}},response),/EVIDENCE_STORAGE_NOT_CONFIGURED/);
 }finally{if(oldEnv===undefined)delete process.env.EVIDENCE_NAS_COMPANIES_JSON;else process.env.EVIDENCE_NAS_COMPANIES_JSON=oldEnv;}
 assert.deepEqual(await uploadEvidence(db,scope,first,store,env),evidence);assert.equal(writes,1);
 const row=await db.evidenceAttachment.findUnique({where:{id:first.clientKey}});assert.equal(row.status,'READY');assert.equal(row.originalFileName,first.fileName);assert.match(row.storageKey,new RegExp(first.clientKey+'\\.pdf$'));assert.ok(!row.storageKey.includes('영수증'));
 const duplicate=await uploadEvidence(db,scope,input(),store,env);assert.notEqual(evidence.path,duplicate.path);
 await assert.rejects(uploadEvidence(db,scope,{...first,fileName:'other.pdf'},store,env),/EVIDENCE_UPLOAD_RETRY_MISMATCH/);
 await assert.rejects(validateAttachmentEvidence(db,s.other.id,[evidence],'EXPENSE'),/EVIDENCE_FILE_NOT_FOUND/);
 await assert.rejects(validateAttachmentEvidence(db,org,[evidence],'BANK_LEDGER'),/EVIDENCE_FILE_NOT_FOUND/);
 assert.deepEqual(normalizeDocumentEvidence([evidence]),[evidence]);
 const pending=input();await assert.rejects(uploadEvidence(db,scope,pending,()=>({write:async()=>{throw Error('network');}}),env),/network/);
 assert.equal((await db.evidenceAttachment.findUnique({where:{id:pending.clientKey}})).status,'PENDING');
 await assert.rejects(validateAttachmentEvidence(db,org,[{path:attachmentPath(pending.clientKey,pending.fileName),reference:''}],'EXPENSE'),/EVIDENCE_FILE_NOT_FOUND/);
 await uploadEvidence(db,scope,pending,store,env);assert.equal((await db.evidenceAttachment.findUnique({where:{id:pending.clientKey}})).status,'READY');
 const expense=await db.$transaction(tx=>registerExpenseRequest(tx,org,s.people.junior.id,{approvalSelection:{requestReason:'Approve expense'},scheduledPaymentDate:'2026-12-15',partnerOrgId:s.vendor.id,remark:'Expense',automaticRequestDate:true,clientKey:randomUUID(),evidenceFiles:[evidence],items:[{transactionCodeId:s.code.id,currency:'USD',quantity:'1',unitPrice:'10',vatRate:'0',details:{}}]}));
 const link=await db.evidenceAttachmentLink.findFirst({where:{attachmentId:first.clientKey,orgId:org}});assert.equal(link.expenseRequestId,expense.id);
 await assert.rejects(db.evidenceAttachment.update({where:{id:first.clientKey},data:{originalFileName:'changed.pdf'}}),/EVIDENCE_ATTACHMENT_IMMUTABLE/);
 await assert.rejects(db.evidenceAttachment.delete({where:{id:first.clientKey}}),/EVIDENCE_ATTACHMENT_IMMUTABLE/);
 await assert.rejects(db.evidenceAttachmentLink.delete({where:{id:link.id}}),/EVIDENCE_LINK_IMMUTABLE/);
 const bank=await uploadEvidence(db,{...scope,purpose:'BANK_LEDGER'},input(),store,env);
 const payload={documentVersion:1,evidenceFiles:[bank],schemaVersion:2,accountingCodeVersion:1,clientKey:randomUUID(),rows:[{entryKind:'BANK',accountId:s.account.id,transactionDate:'2026-11-05',direction:'IN',amount:'10',remark:'Received',purpose:'Received',evidenceType:'FILE',evidenceNumber:'',accountingCodeId:s.code.id,counterparty:{kind:'PARTNER',id:s.vendor.id},clientKey:randomUUID()}]};
 await assert.rejects(requestChangeApproval(db,org,s.people.drafter.id,{menu:'BANK_LEDGER',operation:'CREATE',sourceKind:'batch',sourceId:payload.clientKey,payload,clientKey:randomUUID(),selection:{step1EmployeeId:s.people.junior.id,step2EmployeeId:s.people.lead.id}}),/LEDGER_INVALID_EVIDENCE/);
 assert.equal(await db.bankLedgerDocument.count(),0);
 assert.equal(await db.evidenceAttachmentLink.count(),1);
 const sql=readFileSync('backend/prisma/migrations/20261128010000_nas_evidence_attachments/migration.sql','utf8');await f.pg.exec(sql);await f.pg.exec(sql);
 assert.equal(await db.evidenceAttachmentLink.count(),1);
 // Shared storage needs no company mapping, and does not change the original attachment roots.
 await db.organization.update({where:{id:org},data:{code:null}});
 const oldReady=input(),oldPending=input();
 await uploadEvidence(db,scope,oldReady,store,sharedEnv);
 await assert.rejects(uploadEvidence(db,scope,oldPending,()=>({write:async()=>{throw Error('network');}}),sharedEnv),/network/);
 const oldRoot=(await db.evidenceAttachment.findUnique({where:{id:oldReady.clientKey}})).storageRoot;
 await db.organization.update({where:{id:org},data:{code:'TEST'}});
 await uploadEvidence(db,scope,oldReady,store,sharedEnv);
 const retryRoots=[];await uploadEvidence(db,scope,oldPending,config=>({write:async()=>{retryRoots.push(config.baseUrl);}}),sharedEnv);
 assert.deepEqual(retryRoots,[oldRoot]);assert.equal((await db.evidenceAttachment.findUnique({where:{id:oldReady.clientKey}})).storageRoot,oldRoot);
 const savedShared=process.env.EVIDENCE_NAS_SHARED_JSON,savedCompanies=process.env.EVIDENCE_NAS_COMPANIES_JSON,savedFetch=globalThis.fetch,downloadUrls=[];
 try{
  process.env.EVIDENCE_NAS_SHARED_JSON=sharedEnv.EVIDENCE_NAS_SHARED_JSON;delete process.env.EVIDENCE_NAS_COMPANIES_JSON;
  globalThis.fetch=async url=>{downloadUrls.push(String(url));return new Response(bytes);};
  const response={setHeader(){},json(value){this.value=value;}};
  await routes.get('GET /evidence-attachments/:id/content')({params:{id:oldReady.clientKey}},response);
  assert.equal(response.value.contentBase64,bytes.toString('base64'));assert.equal(downloadUrls.length,1);assert.ok(downloadUrls[0].startsWith(oldRoot));
 }finally{
  globalThis.fetch=savedFetch;
  if(savedShared===undefined)delete process.env.EVIDENCE_NAS_SHARED_JSON;else process.env.EVIDENCE_NAS_SHARED_JSON=savedShared;
  if(savedCompanies===undefined)delete process.env.EVIDENCE_NAS_COMPANIES_JSON;else process.env.EVIDENCE_NAS_COMPANIES_JSON=savedCompanies;
 }

 const sharedInput=input(),sharedObjects=new Map();let sharedWrites=0;
 const sharedStore=config=>({write:async(key,data)=>{sharedWrites++;sharedObjects.set(config.baseUrl+key,data);}});
 const sharedEvidence=await uploadEvidence(db,scope,sharedInput,sharedStore,sharedEnv);
 const sharedRow=await db.evidenceAttachment.findUnique({where:{id:sharedInput.clientKey}});
 assert.equal(sharedRow.storageRoot,`https://nas.example.test/lineos/TEST/`);
 assert.deepEqual(sharedObjects.get(sharedRow.storageRoot+sharedRow.storageKey),bytes);
 assert.deepEqual(await uploadEvidence(db,scope,sharedInput,sharedStore,sharedEnv),sharedEvidence);assert.equal(sharedWrites,1);
 await assert.rejects(validateAttachmentEvidence(db,s.other.id,[sharedEvidence],'EXPENSE'),/EVIDENCE_FILE_NOT_FOUND/);
 await assert.rejects(uploadEvidence(db,{...scope,orgId:s.other.id},input(),sharedStore,sharedEnv),/ACTIVE_EMPLOYEE_REQUIRED/);
 assert.equal((await db.evidenceAttachment.findUnique({where:{id:first.clientKey}})).storageRoot,row.storageRoot);
 assert.deepEqual(await uploadEvidence(db,scope,first,store,{...sharedEnv,...env}),evidence);
 }finally{await f.close();}
});
