import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {titleCaseWords,textFieldCase,normalizeHumanPayload,setTextAcronyms,setProtectedTextCodes,setTextUnits} from '../frontend/src/utils/humanTextCase.mjs';
import {defaultTextAcronyms} from '../frontend/src/utils/textAcronyms.js';
const require=createRequire(import.meta.url);
const backend=require('../backend/dist/utils/humanTextCase');
const {humanTextCaseInput,createHumanTextCaseInput}=require('../backend/dist/middleware/humanTextCase');
const {mergeAttendancePunches}=require('../backend/dist/services/attendanceImport');

test('shipping preview and submission preserve selected parties and port codes',()=>{
 const data={origin:'Haiphong (VNHPH)',destination:'Busan (KRPUS)',shipperParty:{name:'iTrade LLC',address:'B/L Office'}};
 for(const normalize of [normalizeHumanPayload,backend.normalizeHumanPayload]){
  for(const entry of ['CUSTOMER','FORWARDER'])for(const path of ['/change-approval-preview','/change-approval-requests?orgId=7']){
   const proposal={menu:'SHIPPING',payload:{entry,input:{data}}};
   assert.deepEqual(normalize(proposal,{path}),proposal);
  }
 }
});

test('freight package labels preserve the original mixed-case identifier on both sides',()=>{
 for(const normalize of [normalizeHumanPayload,backend.normalizeHumanPayload]){
  const input={label:'pKG-001a'};
  assert.deepEqual(normalize(input,{path:'/freight/jobs/job2/packages?orgId=7'}),input);
 }
});

test('bank fields use uppercase while route company labels keep addresses and express people separate',async()=>{
 const {shippingEndpointLabel}=await import('data:text/javascript,'+encodeURIComponent(readFileSync('frontend/src/utils/shippingPresentation.js','utf8').slice(readFileSync('frontend/src/utils/shippingPresentation.js','utf8').indexOf('export function shippingEndpointLabel'))));
 const {shippingRouteFields}=require('../backend/dist/services/shippingRoute');
 const route={transportService:'GENERAL',workScope:{start:'ORIGIN_DOOR',end:'DESTINATION_DOOR'},routeLocations:{ORIGIN_DOOR:'12 Main Street',DESTINATION_DOOR:'34 Main Street'},routeLocationDetails:{ORIGIN_DOOR:{label:'baro garment'},DESTINATION_DOOR:{label:'the san'}}};
 const saved=shippingRouteFields(route,'ROAD');assert.equal(saved.routeLocationDetails.ORIGIN_DOOR.label,'baro garment');assert.equal(saved.routeLocationDetails.DESTINATION_DOOR.label,'the san');
 assert.equal(shippingEndpointLabel({data:route},'origin'),'baro garment');assert.equal(shippingEndpointLabel({data:route},'destination'),'the san');
 assert.equal(shippingEndpointLabel({data:{...route,...saved}},'origin'),'baro garment');assert.equal(shippingEndpointLabel({data:{...route,...saved}},'destination'),'the san');
 for(const format of [normalizeHumanPayload,backend.normalizeHumanPayload]){
  const result=format({displayName:'vcb main',bankName:'vcb',accountHolder:'dex logis',swiftCode:'bftvvnvx',accountNumber:'Ab001',snapshot:{bankName:'Original Bank'}},{path:'/entities/1/bank-accounts'});
  assert.deepEqual(result,{displayName:'VCB MAIN',bankName:'VCB',accountHolder:'DEX LOGIS',swiftCode:'BFTVVNVX',accountNumber:'Ab001',snapshot:{bankName:'Original Bank'}});
  const data={transportService:'GENERAL',routeLocationDetails:{ORIGIN_DOOR:{label:'baro garment',contactName:'KIM HYUK'},ORIGIN_TERMINAL:{label:'main terminal'}},origin:'12 MAIN STREET'};
  assert.equal(format(data).routeLocationDetails.ORIGIN_DOOR.label,'baro garment');
  assert.equal(format(data).routeLocationDetails.ORIGIN_DOOR.contactName,'KIM HYUK');
  assert.equal(format(data).origin,'12 Main Street');
  assert.equal(format({...data,transportService:'EXPRESS'}).routeLocationDetails.ORIGIN_DOOR.label,'baro garment');
 }
 for(const meta of [{name:'bankName'},{name:'accountName'},{name:'swiftCode'},{label:'은행'},{label:'계좌명'},{label:'Ngân hàng'},{label:'Account Holder'}])assert.equal(textFieldCase(meta),'upper');
});

test('words preserve separators, scripts, acronyms, technical references and contractions',()=>{
 for(const [input,expected]of [
  ['nguyen VAN an','Nguyen Van An'],['12 MAIN STREET, HANOI','12 Main Street, Hanoi'],
  ['35 x 25 / 35 X 25 / x / X','35 x 25 / 35 x 25 / x / x'],
  ['extra box XML X1 35x25','Extra Box XML X1 35x25'],
  ["o'connor and john's shipment","O'Connor And John's Shipment"],
  ['master b/l / house b/l USD AR/AP','Master B/L / House B/L USD AR/AP'],
  ['đẶNG thị hỒng / 한국 이름','Đặng Thị Hồng / 한국 이름'],
  ['contact Test.Name@EXAMPLE.com https://EXAMPLE.com/ExactPath {companyName}','Contact Test.Name@EXAMPLE.com https://EXAMPLE.com/ExactPath {companyName}'],
  ['use HTTPS://EXAMPLE.com/ExactCase','Use HTTPS://EXAMPLE.com/ExactCase'],
  ['  ship\n  at 10AM via SaaS  ','  Ship\n  AT 10AM Via SaaS  '],
 ]){
  assert.equal(titleCaseWords(input),expected);assert.equal(backend.titleCaseWords(input),expected);
  assert.equal(titleCaseWords(expected),expected);
 }
 assert.equal(readFileSync('frontend/src/utils/humanTextCase.mjs','utf8'),readFileSync('backend/src/utils/humanTextCase.js','utf8'));
});

test('registered spelling applies in title fields regardless of input casing',()=>{
 for(const [input,expected]of [
  ['BOM bom Bom','BOM BOM BOM'],['SaaS SAAS saas Saas','SaaS SaaS SaaS SaaS'],
  ['iOS IOS ios Ios','iOS iOS iOS iOS'],['QC OOG ICAO PT/ST ST/AT L/W/H','QC OOG ICAO PT/ST ST/AT L/W/H'],
  ['COTTON FABRIC XYZ','Cotton Fabric Xyz'],['BOM/QC','BOM/QC'],['at AT At','AT AT AT'],
 ]){assert.equal(titleCaseWords(input),expected);assert.equal(backend.titleCaseWords(input),expected);}
 for(const entry of defaultTextAcronyms)assert.equal(titleCaseWords(entry.acronym),entry.acronym,entry.acronym);
 assert.equal(readFileSync('frontend/src/utils/textAcronyms.js','utf8'),readFileSync('backend/src/utils/textAcronyms.js','utf8'));
 const entries=[{acronym:'eSIM',expansion:'',meaning:''},{acronym:'eSIM2',expansion:'',meaning:''}];
 try{
  setTextAcronyms(entries);backend.setTextAcronyms(entries);
  for(const format of [titleCaseWords,backend.titleCaseWords])assert.equal(format('eSIM ESIM esim Esim BOM'),'eSIM eSIM eSIM eSIM Bom');
  for(const format of [titleCaseWords,backend.titleCaseWords])assert.equal(format('ESIM2 ref123 eSIM2'),'eSIM2 ref123 eSIM2');
  const raw={entries:[{acronym:'eSIM',expansion:'embedded SIM',meaning:'Custom Meaning'}]};
  assert.deepEqual(normalizeHumanPayload(raw,{path:'/system/text-acronyms'}),raw);
 }finally{setTextAcronyms(defaultTextAcronyms);backend.setTextAcronyms(defaultTextAcronyms);}
});
test('field policy protects company, codes, search, IME lookup, email and read-only controls',()=>{
 for(const meta of [{label:'Company name'},{label:'업체명'},{label:'Mã khách hàng'},{label:'Code'},{type:'email'},{type:'password'},{label:'Name',readOnly:true},{label:'Name',select:true},{label:'Name',inputProps:{role:'combobox'}},{label:'Name','data-text-case':'preserve'}])assert.equal(textFieldCase(meta),'preserve',JSON.stringify(meta));
 for(const meta of [{label:'담당자'},{label:'Địa chỉ'},{label:'Description'}])assert.equal(textFieldCase(meta),'title');
 assert.equal(textFieldCase({name:'contactName'}),'person');
 for(const key of ['employeeName','manager','managerName','driver','driverName','recipient','recipientName','requestedName','applicantName']){
  assert.equal(textFieldCase({name:key}),'person',key);
  for(const format of [normalizeHumanPayload,backend.normalizeHumanPayload])assert.equal(format({[key]:'AT MAI'},{path:'/new-record'})[key],'At Mai');
 }
 for(const path of ['/employees','/employees/me','/employees/123','/org-memberships/apply','/org-memberships/123'])for(const format of [normalizeHumanPayload,backend.normalizeHumanPayload])assert.equal(format({name:'AT MAI'},{path}).name,'At Mai',path);
 for(const key of ['representative','representativeName']){
  assert.equal(textFieldCase({name:key}),'person');
  for(const format of [normalizeHumanPayload,backend.normalizeHumanPayload])assert.equal(format({[key]:'AT KIM HYUK'},{path:'/partner-editor'})[key],'At Kim Hyuk');
 }
 assert.equal(normalizeHumanPayload({contactName:'JEONG DONGWON'},{path:'/partner-editor'}).contactName,'Jeong Dongwon');
 assert.equal(textFieldCase({label:'Employee name'}),'person');
 assert.equal(textFieldCase({label:'SHPR'}),'preserve');
 for(const label of ['Currency','Country','Size','Master B/L','HBL No.'])assert.equal(textFieldCase({label}),'preserve',label);
});
test('payload normalizes human values only; company names and codes retain their separate contracts',()=>{
 const raw={name:'nguyen van an',code:'EXACT_CODE',status:'IN_PROGRESS',currencyCode:'USD',email:'Test@EXAMPLE.com',phone:'+84 123',requestId:'CaseSensitiveToken',description:'OCEAN FREIGHT',address:'12 MAIN STREET',companyName:'dex logis',seller:{name:'baro co., ltd.',address:'12 MAIN STREET'},snapshot:{name:'FROZEN NAME',address:'FROZEN ADDRESS'},metadata:{name:'OPAQUE'},lines:[{description:'LOCAL HANDLING',chargeCode:'ABC'}]};
 const before=structuredClone(raw),result=normalizeHumanPayload(raw,{path:'/employees'});
 assert.equal(result.name,'Nguyen Van An');assert.equal(result.description,'Ocean Freight');assert.equal(result.companyName,'DEX LOGIS');assert.equal(result.seller.name,'BARO CO., LTD.');assert.equal(result.seller.address,'12 Main Street');
 for(const key of ['code','status','currencyCode','email','phone','requestId','snapshot','metadata'])assert.deepEqual(result[key],raw[key]);
 assert.deepEqual(result.lines,[{description:'Local Handling',chargeCode:'ABC'}]);assert.deepEqual(raw,before);
 assert.deepEqual(normalizeHumanPayload(result,{path:'/employees'}),result);
 for(const path of ['/business-partners/1','/organizations/1','/system/entities','/auth/workspaces'])assert.equal(normalizeHumanPayload({name:'dex logis'},{path}).name,'DEX LOGIS');
});
test('HTTP normalization runs only for new JSON write input, keeping GET and binary bodies intact',()=>{
 for(const [method,isJson,expected]of [['POST',true,'John Smith'],['PUT',true,'John Smith'],['PATCH',true,'John Smith'],['GET',true,'JOHN SMITH'],['POST',false,'JOHN SMITH']]){
  const req={method,path:'/employees',body:{name:'JOHN SMITH'},is:()=>isJson};let called=0;
  humanTextCaseInput(req,{},()=>called++);assert.equal(req.body.name,expected);assert.equal(called,1);
 }
});

test('external input labels keep the common input field policy',()=>{
 assert.equal(textFieldCase({inputProps:{'aria-label':'Contact person'}}),'title');
 assert.equal(textFieldCase({slotProps:{htmlInput:{'aria-label':'Email'}}}),'preserve');
 assert.equal(textFieldCase({slotProps:{htmlInput:{'data-text-case':'preserve'}},label:'Address'}),'preserve');
});

test('selected source records and every named snapshot retain saved spelling during new writes',()=>{
 const sources={worker:{id:1,name:'At Mai'},employee:{id:2,name:'iOs Person'},buyer:{id:3,name:'Acme iOS',address:'Raw ADDRESS'},counterparty:{id:4,kind:'PARTNER',name:'Stored NAME'},document:{id:'doc-1',description:'Exact DESCRIPTION'},materialItemSnapshot:{name:'Frozen NAME'},partySnapshot:{address:'Frozen ADDRESS'}};
 for(const format of [normalizeHumanPayload,backend.normalizeHumanPayload]){
  const input={...sources,description:'use bom with saas',employeeName:'AT MAI'};
  const result=format(input,{path:'/work-logs'});
  for(const key of Object.keys(sources))assert.deepEqual(result[key],sources[key],key);
  assert.equal(result.description,'Use BOM With SaaS');
  assert.equal(result.employeeName,'At Mai');
  assert.deepEqual(format(result,{path:'/work-logs'}),result);
 }
});

test('transport parties retain canonical personal names from SR composition through BL storage',async()=>{
 const {initialBillData}=await import('../frontend/src/utils/shippingBillData.mjs');
 const {billData}=require('../backend/dist/services/freightBillData');
 const party={name:'Nguyễn Thị Mai',address:'12 iOS Street',contactName:'At Mai',phone:'0123456789'};
 const selected={actualRequesterName:'At Mai',actualRequesterAddress:'12 iOS STREET',shipperParty:{name:'At Mai',address:'12 iOS STREET'}};
 for(const path of ['/shipping-requests','/freight/jobs','/freight/transport-jobs/job-1'])for(const format of [normalizeHumanPayload,backend.normalizeHumanPayload])assert.deepEqual(format({data:selected},{path}).data,selected);
 const job={mode:'ROAD',service:'GENERAL',bills:[],data:{shipperParty:party,consigneeParty:party,notifySameAsConsignee:true}};
 const initial=initialBillData(job,{kind:'HOUSE',data:{}},null,null);
 const blocks=Object.fromEntries(['shipper','consignee','notify'].map(key=>[key,initial[key]]));
 for(const format of [normalizeHumanPayload,backend.normalizeHumanPayload]){
  const payload=format({data:blocks},{path:'/freight/transport-jobs/job-1/bills'});
  assert.deepEqual(billData(payload.data),blocks);
  assert.ok(payload.data.shipper.startsWith('Nguyễn Thị Mai\n'));
  const sr={shipperPartyId:7,shipperParty:party};
  assert.deepEqual(format(sr,{path:'/shipping-requests'}),sr);
 }
});

test('file imports and generated attendance notes preserve provenance through both HTTP normalizers',async()=>{
 const note='At Mai: Missing clock-out → 17:00 clock-out auto-filled';
 const raw={fileName:'EXACT_file.xlsx',rows:[{employeeName:'AT MAI',description:'raw BOM saas',rowNumber:7}],dailyEntries:[{workDate:'2026-11-30',entries:[{workerId:1,clockIn:'07:40',clockOut:'17:00',note}]}]};
 for(const path of ['/work-logs/import','/attendance-entries/import?orgId=1','/shipping-requests/presets']){
  for(const format of [normalizeHumanPayload,backend.normalizeHumanPayload])assert.deepEqual(format(raw,{path}),raw);
  const req={method:'POST',path,body:structuredClone(raw),is:()=>true};let completed=false;
  await createHumanTextCaseInput({systemSetting:{findUnique:()=>{throw Error('Imported source does not need the acronym dictionary');}}})(req,{},error=>{assert.equal(error,undefined);completed=true;});
  assert.equal(completed,true);assert.deepEqual(req.body,raw);
 }
 const incoming=normalizeHumanPayload({workerId:1,clockIn:'07:40',clockOut:'17:00',note},{path:'/attendance-entries'});
 assert.equal(incoming.note,note);
 const merged=mergeAttendancePunches({workerId:1,clockIn:'07:30',clockOut:'18:22',note:'Saved Manual memo'},incoming);
 assert.equal(merged.clockOut,'18:22','an imported automatic clock-out cannot replace an actual punch');
 assert.equal(merged.note,'Saved Manual memo');
 const source={rawRow:{name:'RAW name',description:'EXACT description'},originalRow:{employeeName:'AT MAI'}};
 assert.deepEqual(normalizeHumanPayload(source),source);
 const newMasters={styles:[{name:'COTTON shirt',code:'Exact_CODE',sourceSnapshot:{name:'Original FILE Name'}}]};
 for(const format of [normalizeHumanPayload,backend.normalizeHumanPayload]){
  const normalized=format(newMasters,{path:'/styles/import'});
  assert.equal(normalized.styles[0].name,'Cotton Shirt');assert.equal(normalized.styles[0].code,'Exact_CODE');assert.deepEqual(normalized.styles[0].sourceSnapshot,newMasters.styles[0].sourceSnapshot);
 }
});

test('actual onboarding create/update routes persist the common address and contact spelling',async()=>{
 const ts=require('../backend/node_modules/typescript');
 const tree=ts.createSourceFile('index.ts',readFileSync('backend/src/index.ts','utf8'),ts.ScriptTarget.Latest,true);
 const route=tree.statements.find(node=>ts.isExpressionStatement(node)&&ts.isCallExpression(node.expression)&&node.expression.expression.getText(tree)==='app.post'&&node.expression.arguments[0]?.text==='/onboarding/company-requests');
 const {companyDocumentContactUpdate}=require('../backend/dist/services/companyDocumentContact');
 for(const existing of [null,{id:7}]){
  let handler,saved;
  const dependencies={app:{post:(_path,callback)=>handler=callback},resolveOnboardingRequesterEmail:()=> 'member@example.test',getErrorStatus:()=>400,getErrorMessage:()=>'',resolveOptionalString:(value,fallback)=>typeof value==='string'&&value.trim()?value.trim():fallback,
   ONBOARDING_COMPANY_NAME_MIN_LENGTH:2,ONBOARDING_COMPANY_NAME_MAX_LENGTH:200,ORGANIZATION_TYPE_KEYS:{MANUFACTURER:'MANUFACTURER',SERVICE:'SERVICE'},resolveOnboardingOrganizationType:value=>value,resolveOnboardingCountry:value=>value,
   normalizeTextField:backend.normalizeTextField,ONBOARDING_COMPANY_ADDRESS_MAX_LENGTH:1000,normalizeOnboardingBusinessNumber:value=>value,isValidOnboardingBusinessNumber:()=>true,getOnboardingBusinessNumberIdentity:value=>value,
   ONBOARDING_REPRESENTATIVE_NAME_MAX_LENGTH:200,normalizeEmail:value=>value,ONBOARDING_REPRESENTATIVE_CONTACT_MAX_LENGTH:100,companyDocumentContactUpdate,
   findOrganizationByBusinessNumberIdentity:async()=>null,findPendingOnboardingRequestByBusinessNumberIdentity:async()=>null,toOnboardingRequestSummary:value=>value,
   prisma:{employee:{count:async()=>0},onboardingRequest:{findFirst:async()=>existing,create:async({data})=>(saved=data,{id:8,...data}),update:async({where,data})=>{assert.equal(where.id,7);saved=data;return {id:7,...data};}}}};
  new Function(...Object.keys(dependencies),ts.transpileModule(route.getText(tree),{compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText)(...Object.values(dependencies));
  const req={method:'POST',path:'/onboarding/company-requests',is:()=>true,body:{organizationName:'baro garment',country:'VN',companyAddress:'12 NGUYỄN VAN LINH',businessNumber:'0123456789',representativeName:'NGUYEN VAN AN',representativeEmail:'Exact@example.test',representativeContact:'0123456789'}};
  humanTextCaseInput(req,{},()=>{});
  const response={status(code){this.code=code;return this;},json(body){this.body=body;return this;}};
  await handler(req,response);
  assert.equal(response.code,existing?200:201);
  assert.equal(saved.companyAddress,'12 Nguyễn Van Linh');assert.equal(saved.contactName,'Nguyen Van An');assert.equal(saved.organizationNameEn,'BARO GARMENT');
  assert.equal(saved.contactEmail,'Exact@example.test');
 }
});


test('registered accounting identifiers survive prose normalization without guessing ordinary words or rewriting source snapshots',()=>{
 const codes=['RMT','RMTE','RMTV','RMTZ','SUPE','SALE'];
 setProtectedTextCodes(codes);backend.setProtectedTextCodes(codes);
 try{
  for(const format of [titleCaseWords,backend.titleCaseWords]){
   assert.equal(format('UPDATING ACC CODE SUPE > RMTE'),'Updating Acc Code SUPE > RMTE');
   assert.equal(format('USE RMTE/RMTV/RMTZ (RMT)'),'Use RMTE/RMTV/RMTZ (RMT)');
   assert.equal(format('SAVE LOVE HAVE ABCE sale rmte Rmte'),'Save Love Have Abce Sale Rmte Rmte');
  }
  for(const format of [normalizeHumanPayload,backend.normalizeHumanPayload]){
   const original={reason:'UPDATING ACC CODE SUPE > RMTE',remark:'USE RMTV',code:'EXACT_code',snapshot:{reason:'Saved Supe > Rmte'}};
   const value=format(original,{path:'/change-approval-requests'});
   assert.equal(value.reason,'Updating Acc Code SUPE > RMTE');assert.equal(value.remark,'Use RMTV');assert.equal(value.code,'EXACT_code');assert.deepEqual(value.snapshot,original.snapshot);assert.deepEqual(format(value,{path:'/change-approval-requests'}),value);assert.equal(original.reason,'UPDATING ACC CODE SUPE > RMTE');
  }
 }finally{setProtectedTextCodes([]);backend.setProtectedTextCodes([]);}
});

test('all SYSTEM unit codes and localized names preserve input spelling only as complete units',()=>{
 for(const api of [{setTextUnits,titleCaseWords},backend]){
  try{
   api.setTextUnits(['PCS','M','KG','custom unit','m.h','m+','m3']);
   assert.equal(api.titleCaseWords('cm m mm kg g pcs CM KG custom unit m.h m+ m3 gamma cmx 10mm'), 'cm m mm kg g pcs CM KG custom unit m.h m+ m3 Gamma Cmx 10mm');
   api.setTextUnits(['newunit']);
   assert.equal(api.titleCaseWords('newunit cm'), 'newunit cm');
  }finally{api.setTextUnits([]);}
 }
});

test('standard measurement symbols work before settings load and when absent from production SYSTEM units',()=>{
 for(const api of [{setTextUnits,titleCaseWords},backend]){
  try{
   for(const units of [[],['PCS','M','Meter','KG','Kilogram','HOUR','TRIP','JOB','BL','RTON','CONE','PKG']]){
    api.setTextUnits(units);
    for(const input of ['35 x 25 cm','35 x 25 Cm','35 x 25 CM'])assert.equal(api.titleCaseWords(input),input);
    assert.equal(api.titleCaseWords('30 x 40 x 0.08 Cm / 59 x 39 x 30 Cm / 14 Cm'),'30 x 40 x 0.08 Cm / 59 x 39 x 30 Cm / 14 Cm');
    assert.equal(api.titleCaseWords('MM m KG g Gamma Cmx G1 10mm'),'MM m KG g Gamma Cmx G1 10mm');
   }
  }finally{api.setTextUnits([]);}
 }
});

test('every SYSTEM unit preserves uppercase, lowercase and mixed case before acronym lookup',()=>{
 const units=['PKG','PCS','M','M2','KG','HOUR','TRIP','JOB','BL','RTON','CONE'];
 for(const api of [{setTextUnits,titleCaseWords},backend]){
  try{
   api.setTextUnits(units);
   for(const code of [...units,'CM','MM','G']){
    for(const input of [code,code.toLowerCase(),code[0]+code.slice(1).toLowerCase()]){
     assert.equal(api.titleCaseWords(input),input);
     assert.equal(api.titleCaseWords('size '+input),'Size '+input);
    }
   }
  }finally{api.setTextUnits([]);}
 }
});
