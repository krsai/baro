import test from 'node:test';
import assert from 'node:assert/strict';
import {workRouteSteps,workRouteEntrySteps,routeStopName,routeStopText,routeDateComplete} from '../frontend/src/utils/shippingWorkPresentation.mjs';
import {seaScopeRange,seaScopeFromRange,terminalWorkIncluded} from '../frontend/src/utils/shippingRoute.mjs';

test('ocean drop point selects work boundaries independently of ports and Incoterms',()=>{
 const oceanOnly=seaScopeFromRange([2,2]);
 assert.deepEqual(seaScopeRange(oceanOnly),[2,2]);
 assert.equal(oceanOnly.start,'ORIGIN_TERMINAL');assert.equal(oceanOnly.end,'DESTINATION_TERMINAL');
 assert.equal(terminalWorkIncluded(oceanOnly,'ORIGIN_TERMINAL'),false);assert.equal(terminalWorkIncluded(oceanOnly,'DESTINATION_TERMINAL'),false);
 const endAtSea=seaScopeFromRange([1,2]);assert.equal(terminalWorkIncluded(endAtSea,'ORIGIN_TERMINAL'),true);assert.equal(terminalWorkIncluded(endAtSea,'DESTINATION_TERMINAL'),false);
 assert.equal(Object.hasOwn(endAtSea,'incoterms'),false);
 for(const range of [[0,4],[1,3],[2,3],[2,4],[0,2]])assert.deepEqual(seaScopeRange(seaScopeFromRange(range)),range);
 for(const range of [[1,1],[3,2],[-1,4],[0,5]])assert.equal(seaScopeFromRange(range),null);
 assert.equal(terminalWorkIncluded({start:'ORIGIN_TERMINAL',end:'DESTINATION_TERMINAL'},'DESTINATION_TERMINAL'),true);
});

test('work route follows the saved 2/3/4-node scope and keeps actual terminal and door identities',()=>{
 const data={origin:'Factory',destination:'Buyer',originPortCode:'VNHPH',destinationPortCode:'KRINC',routeLocations:{ORIGIN_DOOR:'Factory',ORIGIN_TERMINAL:'Haiphong (VNHPH)',DESTINATION_TERMINAL:'Incheon (KRINC)',DESTINATION_DOOR:'Buyer'}};
 const nodes=['ORIGIN_DOOR','ORIGIN_TERMINAL','DESTINATION_TERMINAL','DESTINATION_DOOR'];
 for(const [start,end] of [[0,3],[0,2],[1,3],[1,2]]){
  const job={mode:'SEA',data:{...data,workScope:{start:nodes[start],end:nodes[end]}}},before=structuredClone(job),steps=workRouteSteps(job);
  assert.deepEqual(steps.map(row=>row.node),nodes.slice(start,end+1));
  assert.equal(steps[0].field,'origin');assert.equal(steps.at(-1).field,'destination');assert.ok(steps.slice(1,-1).every(row=>row.field===null));
  assert.deepEqual(steps.map(row=>row.value),nodes.slice(start,end+1).map(node=>data.routeLocations[node]));assert.deepEqual(job,before);
 }
});

test('legacy records show only saved terminals, and road/express always use two door endpoints',()=>{
 const data={origin:'Factory',destination:'Buyer'};
 assert.equal(workRouteSteps({mode:'SEA',data}).length,2);
 assert.equal(workRouteSteps({mode:'SEA',data:{...data,originPortCode:'VNHPH'}}).length,3);
 assert.equal(workRouteSteps({mode:'SEA',data:{...data,originPortCode:'VNHPH',destinationPortCode:'KRINC'}}).length,4);
 for(const job of [{mode:'ROAD',data},{mode:'AIR',service:'EXPRESS',data}])assert.deepEqual(workRouteSteps(job).map(row=>row.node),['ORIGIN_DOOR','DESTINATION_DOOR']);
 assert.deepEqual(workRouteSteps({mode:'AIR',data:{...data,workScope:{start:'ORIGIN_TERMINAL',end:'DESTINATION_TERMINAL'}}}).map(row=>row.label),['originAirport','destinationAirport']);
});

test('saved route names display with addresses without rewriting source values',()=>{
 const job={mode:'ROAD',data:{origin:'115 Ngoc Truc',destination:'Seoul',routeLocationDetails:{ORIGIN_DOOR:{label:'BARO GARMENT'},DESTINATION_DOOR:{label:'THE SAN'}}}},before=structuredClone(job);
 const stops=workRouteSteps(job);assert.equal(routeStopText(stops[0].name,stops[0].value),'BARO GARMENT (115 Ngoc Truc)');assert.equal(routeStopText('Same','Same'),'Same');assert.equal(routeStopText('', 'Legacy Address'),'Legacy Address');assert.deepEqual(job,before);
});
test('route completion requires a valid saved date strictly before local today',()=>{
 for(const date of ['2026-11-24','2025-12-31'])assert.equal(routeDateComplete(date,'2026-11-25'),true);
 for(const date of ['',null,'2026-11-25','2026-11-26','2026-02-30','bad'])assert.equal(routeDateComplete(date,'2026-11-25'),false);
});

test('terminal display puts saved port and code before the terminal name',()=>{
 for(const node of ['ORIGIN_TERMINAL','DESTINATION_TERMINAL']){
  assert.equal(routeStopText('Green Port','Haiphong (VNHPH)',node),'Haiphong (VNHPH) - Green Port');
  assert.equal(routeStopText('','Haiphong (VNHPH)',node),'Haiphong (VNHPH)');
  assert.equal(routeStopText('Haiphong (VNHPH)','Haiphong (VNHPH)',node),'Haiphong (VNHPH)');
 }
 assert.equal(routeStopText('THE SAN','Seoul','ORIGIN_DOOR'),'THE SAN (Seoul)');
});


test('documentary carriage remains available outside execution scope and compact names preserve full sources',()=>{
 for(const incoterms of ['EXW','FOB','CIF','DDP']){
  const job={mode:'SEA',data:{incoterms,workScope:{start:'DESTINATION_TERMINAL',end:'DESTINATION_DOOR'},origin:'Haiphong (VNHPH)',destination:'Full warehouse address'}},before=structuredClone(job);
  assert.deepEqual(workRouteEntrySteps(job).map(row=>row.node),['MAIN_CARRIAGE','DESTINATION_TERMINAL','DESTINATION_DOOR']);assert.deepEqual(job,before);
 }
 assert.equal(routeStopName('Green Terminal','Haiphong (VNHPH)','DESTINATION_TERMINAL'),'Haiphong');
 assert.equal(routeStopName('Factory A','Full warehouse address','DESTINATION_DOOR'),'Factory A');
 assert.equal(routeStopText('Factory A','Full warehouse address','DESTINATION_DOOR'),'Factory A (Full warehouse address)');
 assert.deepEqual(workRouteEntrySteps({mode:'ROAD',data:{origin:'A',destination:'B'}}).map(row=>row.node),['ORIGIN_DOOR','DESTINATION_DOOR']);
});
