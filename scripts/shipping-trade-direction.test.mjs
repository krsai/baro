import test from 'node:test';
import assert from 'node:assert/strict';
import {shippingTradeDirection as direction,shippingTradeDirectionText} from '../frontend/src/utils/shippingTradeDirection.mjs';

const sea=(origin,destination)=>({mode:'SEA',data:{originPortCode:origin,destinationPortCode:destination,jobType:'OTHER'}});
const doors=(origin,destination,mode='ROAD')=>({mode,data:{routeLocationDetails:{ORIGIN_DOOR:{country:origin},DESTINATION_DOOR:{country:destination}}}});

test('the same shipment has opposite directions for companies in opposite countries',()=>{
 const job=sea('KRPUS','VNSGN'),before=structuredClone(job);
 assert.equal(direction(job,'VN'),'IMPORT');
 assert.equal(direction(job,'KR'),'EXPORT');
 assert.equal(direction(job,'CN'),'CROSS_TRADE');
 assert.equal(direction(sea('VNSGN','VNHPH'),'VN'),'DOMESTIC');
 assert.deepEqual(job,before);
});

test('country is taken from physical route, never customer, incoterms or assigned scope',()=>{
 const job=sea('KRPUS','VNSGN');
 Object.assign(job.data,{customer:{country:'KR'},shipperParty:{country:'VN'},consigneeParty:{country:'KR'},incoterms:'EXW',workScope:{start:'DESTINATION_TERMINAL',end:'DESTINATION_DOOR'}});
 assert.equal(direction(job,'VN'),'IMPORT');
 assert.equal(direction(doors('VN','KR'),'VN'),'EXPORT');
 assert.equal(direction(doors('KR','VN','AIR'),'VN'),'IMPORT');
 assert.equal(direction({...doors('VN','VN','AIR'),service:'EXPRESS'},'VN'),'DOMESTIC');
});

test('saved operational route overrides request route without changing either snapshot',()=>{
 const job=sea('KRPUS','VNSGN');job.data.workDetails={originPortCode:'VNSGN',destinationPortCode:'KRPUS'};
 const before=structuredClone(job);
 assert.equal(direction(job,'VN'),'EXPORT');assert.deepEqual(job,before);
});

test('missing countries remain unconfirmed, including legacy manually classified records',()=>{
 for(const job of [{data:{jobType:'EXPORT'}},sea(null,'VNSGN'),doors('','VN'),{data:{origin:'Korea',destination:'Vietnam'}}])assert.equal(direction(job,'VN'),'UNCONFIRMED');
 assert.equal(direction(sea('KRPUS','VNSGN'),null),'UNCONFIRMED');
 for(const language of ['ko','en','vi'])for(const key of ['IMPORT','EXPORT','DOMESTIC','CROSS_TRADE','UNCONFIRMED'])assert.ok(shippingTradeDirectionText[language][key]);
});
