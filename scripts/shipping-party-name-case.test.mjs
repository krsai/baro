import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {shippingPartyChoices} from '../frontend/src/utils/shippingParties.mjs';
import {normalizeHumanPayload} from '../frontend/src/utils/humanTextCase.mjs';
const require=createRequire(import.meta.url);
const {presetFields}=require('../backend/dist/services/shippingPresets');

test('private SHPR/CNEE/NOTIFY company names save uppercase without changing linked masters',()=>{
 const raw={kind:'PARTY',label:'Jung-Il Industrial Co.,Ltd',data:{name:'Jung-Il Industrial Co.,Ltd',address:'',contactName:'',phone:'',email:''}};
 const input=normalizeHumanPayload(raw,{path:'/shipping-requests/presets'});
 assert.equal(presetFields(input.kind,input.data).name,'JUNG-IL INDUSTRIAL CO.,LTD');
 assert.equal(presetFields('PARTY',input.data,42).name,undefined);
 assert.equal(presetFields('REQUESTER',{name:'JUNG IL',phone:'123'}).name,'Jung Il');
});

test('party tax codes retain spelling, separators and leading zeros',()=>{
 for(const businessNumber of ['001-23-45678','0312345678-001','ab/0001'])assert.equal(presetFields('PARTY',{name:'ACME',businessNumber}).businessNumber,businessNumber);
 assert.throws(()=>presetFields('PARTY',{name:'ACME',businessNumber:'1'.repeat(81)}));
 assert.equal(presetFields('PARTY',{name:'ACME'}).businessNumber,undefined);
});

test('saved private tax code is available to list display and search',()=>{
 const [row]=shippingPartyChoices([],[{id:'saved-tax',label:'ACME',partyId:null,data:{name:'ACME',businessNumber:'001-23-45678'}}]);
 assert.equal(row.businessNumber,'001-23-45678');
 assert.equal(row.id,'saved-tax');
});
