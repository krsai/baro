import {createHttpError} from '../utils/http';

const terms=['EXW','FCA','FAS','FOB','CFR','CIF','CPT','CIP','DAP','DPU','DDP'];
const maritimeOnly=new Set(['FAS','FOB','CFR','CIF']);
export function assertShippingIncoterms(mode:string,term:unknown,service?:string){
 if(mode==='ROAD'||(mode==='AIR'&&service==='EXPRESS'))return;
 if(typeof term!=='string'||!terms.includes(term)||(mode!=='SEA'&&maritimeOnly.has(term)))throw createHttpError(400,'SHIPPING_INCOTERMS_REQUIRED');
}
