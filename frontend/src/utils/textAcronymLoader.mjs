import {setTextAcronyms,setProtectedTextCodes,setTextUnits} from './humanTextCase.mjs';

let loadedAt=0,pending=null;
export function applyTextAcronyms(value){setTextAcronyms(value.entries);if(value.protectedCodes!==undefined)setProtectedTextCodes(value.protectedCodes);if(value.units!==undefined)setTextUnits(value.units);loadedAt=Date.now();}
export async function loadTextAcronyms(base,{force=false}={}){
 if(!force&&Date.now()-loadedAt<30_000)return;
 if(!pending)pending=(async()=>{
  const response=await fetch(`${base}/text-acronyms`,{cache:'no-store',signal:AbortSignal.timeout(15_000)});
  if(!response.ok)throw Error('TEXT_ACRONYMS_LOAD_FAILED');
  const value=await response.json();
  if(!Number.isSafeInteger(value.revision)||!Array.isArray(value.entries)||value.entries.some(row=>typeof row.acronym!=='string'))throw Error('TEXT_ACRONYMS_LOAD_FAILED');
  if(value.protectedCodes!==undefined&&(!Array.isArray(value.protectedCodes)||value.protectedCodes.some(code=>typeof code!=='string'||!/^[A-Z]{3}(?:[EVZ])?$/.test(code))))throw Error('TEXT_ACRONYMS_LOAD_FAILED');
  if(value.units!==undefined&&(!Array.isArray(value.units)||value.units.some(unit=>typeof unit!=='string')))throw Error('TEXT_ACRONYMS_LOAD_FAILED');
  applyTextAcronyms(value);
 })().finally(()=>{pending=null;});
 await pending;
}
