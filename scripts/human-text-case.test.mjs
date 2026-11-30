import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {titleCaseWords,textFieldCase,normalizeHumanPayload,titleCasePartyBlock,setTextAcronyms} from '../frontend/src/utils/humanTextCase.mjs';
import {defaultTextAcronyms} from '../frontend/src/utils/textAcronyms.js';
const require=createRequire(import.meta.url);
const backend=require('../backend/dist/utils/humanTextCase');
const {humanTextCaseInput}=require('../backend/dist/middleware/humanTextCase');

test('bank fields use uppercase while route company labels keep addresses and express people separate',async()=>{
 const {shippingEndpointLabel}=await import('data:text/javascript,'+encodeURIComponent(readFileSync('frontend/src/utils/shippingPresentation.js','utf8').slice(readFileSync('frontend/src/utils/shippingPresentation.js','utf8').indexOf('export function shippingEndpointLabel'))));
 const {shippingRouteFields}=require('../backend/dist/services/shippingRoute');
 const route={transportService:'GENERAL',workScope:{start:'ORIGIN_DOOR',end:'DESTINATION_DOOR'},routeLocations:{ORIGIN_DOOR:'12 Main Street',DESTINATION_DOOR:'34 Main Street'},routeLocationDetails:{ORIGIN_DOOR:{label:'baro garment'},DESTINATION_DOOR:{label:'the san'}}};
 const saved=shippingRouteFields(route,'ROAD');assert.equal(saved.routeLocationDetails.ORIGIN_DOOR.label,'BARO GARMENT');assert.equal(saved.routeLocationDetails.DESTINATION_DOOR.label,'THE SAN');
 assert.equal(shippingEndpointLabel({data:route},'origin'),'baro garment');assert.equal(shippingEndpointLabel({data:route},'destination'),'the san');
 assert.equal(shippingEndpointLabel({data:{...route,...saved}},'origin'),'BARO GARMENT');assert.equal(shippingEndpointLabel({data:{...route,...saved}},'destination'),'THE SAN');
 for(const format of [normalizeHumanPayload,backend.normalizeHumanPayload]){
  const result=format({displayName:'vcb main',bankName:'vcb',accountHolder:'dex logis',swiftCode:'bftvvnvx',accountNumber:'Ab001',snapshot:{bankName:'Original Bank'}},{path:'/entities/1/bank-accounts'});
  assert.deepEqual(result,{displayName:'VCB MAIN',bankName:'VCB',accountHolder:'DEX LOGIS',swiftCode:'BFTVVNVX',accountNumber:'Ab001',snapshot:{bankName:'Original Bank'}});
  const data={transportService:'GENERAL',routeLocationDetails:{ORIGIN_DOOR:{label:'baro garment',contactName:'KIM HYUK'},ORIGIN_TERMINAL:{label:'main terminal'}},origin:'12 MAIN STREET'};
  assert.equal(format(data).routeLocationDetails.ORIGIN_DOOR.label,'BARO GARMENT');
  assert.equal(format(data).routeLocationDetails.ORIGIN_DOOR.contactName,'Kim Hyuk');
  assert.equal(format(data).origin,'12 Main Street');
  assert.equal(format({...data,transportService:'EXPRESS'}).routeLocationDetails.ORIGIN_DOOR.label,'Baro Garment');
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
 for(const meta of [{name:'contactName'},{label:'담당자'},{label:'Địa chỉ'},{label:'Description'}])assert.equal(textFieldCase(meta),'title');
 assert.equal(textFieldCase({label:'Employee name'}),'person');
 assert.equal(textFieldCase({label:'SHPR'}),'party');
 for(const label of ['Currency','Country','Size','Master B/L','HBL No.'])assert.equal(textFieldCase({label}),'preserve',label);
 assert.equal(titleCasePartyBlock('dex logis\n12 MAIN STREET'),'DEX LOGIS\n12 Main Street');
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
