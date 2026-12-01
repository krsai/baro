import {createHttpError} from '../utils/http';

export function confirmedHandover(input:any){
 const fail=():never=>{throw createHttpError(400,'FREIGHT_INVALID_INPUT');};
 if(!input||typeof input!=='object'||Array.isArray(input)||Object.keys(input).some(key=>!['origin','destination'].includes(key)))fail();
 const result:Record<string,any>={};
 for(const side of ['origin','destination']){
  const row=input[side];
  if(row===undefined)continue;
  if(!row||typeof row!=='object'||Array.isArray(row)||Object.keys(row).some(key=>!['kind','place','charge'].includes(key)))fail();
  if(!['PACKING_CENTER','CFS','OTHER'].includes(row.kind)||typeof row.place!=='string'||!row.place.trim()||row.place.length>300)fail();
  if(row.charge!==undefined&&(row.kind!=='CFS'||!['CUSTOMER','INCLUDED','EXCLUDED'].includes(row.charge)))fail();
  result[side]={kind:row.kind,place:row.place.trim(),...(row.charge?{charge:row.charge}:{})};
 }
 return result;
}
