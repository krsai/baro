import {createHttpError} from '../utils/http';

export type DocumentKind='INV'|'EXP'|'PAY'|'JOB'|'DSP';
export const legacyExpenseNumber=(id:number)=>`EXP-${String(id).padStart(6,'0')}`;
export function normalizeDocumentNumber(value:unknown){
 if(value==null||value==='')return '';
 if(typeof value!=='string')throw createHttpError(400,'INVALID_DOCUMENT_NUMBER');
 const number=value.trim();
 if(number.length>200||/[\u0000-\u001f\u007f]/.test(number))throw createHttpError(400,'INVALID_DOCUMENT_NUMBER');
 return number;
}
export async function allocateDocumentNumber(tx:any,orgId:number,kind:DocumentKind,date:string,input:unknown){
 const manual=normalizeDocumentNumber(input),year=String(date).slice(0,4);
 if(!/^\d{4}$/.test(year)||Number(year)<1000)throw createHttpError(400,'INVALID_DOCUMENT_NUMBER_DATE');
 // Business dates stay on the document; numbering uses the issuance month in VN.
 // The DB allocator is also used by final-approved bank documents.
 try{
  return (await tx.$queryRawUnsafe('SELECT baro_allocate_document_number($1::integer,$2::text,$3::text) AS number',orgId,kind,manual))[0].number as string;
 }catch(error:any){
  const code=String(error?.message||'').match(/DOCUMENT_NUMBER_(?:PREFIX_REQUIRED|EXHAUSTED|ALREADY_EXISTS)|INVALID_DOCUMENT_NUMBER/ )?.[0];
  if(code)throw createHttpError(code==='INVALID_DOCUMENT_NUMBER'?400:409,code);
  throw error;
 }
}
