import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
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
