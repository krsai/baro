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
// An open editor may still submit the former read-only label after authorized
// maintenance. Match its actual company/document ID; never resolve by name.
export async function isFormerDocumentNumber(tx:any,orgId:number,sourceTable:'Invoice'|'ExpenseRequest',sourceId:string|number,number:string){
 const rows=await tx.$queryRawUnsafe('SELECT "previousNumber" FROM "DocumentNumberChange" WHERE "orgId"=$1 AND "sourceTable"=$2 AND "sourceId"=$3',orgId,sourceTable,String(sourceId));
 return Boolean(rows?.length&&(rows[0].previousNumber??(sourceTable==='ExpenseRequest'?legacyExpenseNumber(Number(sourceId)):'') )===number);
}
export async function formerDocumentIds(tx:any,orgId:number,sourceTable:string,search:string,exact=false):Promise<string[]>{
 if(!search||!tx.$queryRawUnsafe)return [];
 const rows=await tx.$queryRawUnsafe('SELECT "sourceId" FROM "DocumentNumberChange" WHERE "orgId"=$1 AND "sourceTable"=$2 AND ($4::boolean AND lower(coalesce("previousNumber",CASE WHEN kind=\'EXP\' THEN \'EXP-\'||lpad("sourceId",greatest(6,length("sourceId")),\'0\') END))=lower($3) OR NOT $4::boolean AND position(lower($3) in lower(coalesce("previousNumber",CASE WHEN kind=\'EXP\' THEN \'EXP-\'||lpad("sourceId",greatest(6,length("sourceId")),\'0\') END)))>0) ORDER BY "sourceId" LIMIT 2000',orgId,sourceTable,search,exact);
 return Array.isArray(rows)?rows.map((row:any)=>row.sourceId).filter((id:any)=>typeof id==='string'):[];
}
export async function invoiceByManagementNumber(db:any,orgId:number,number:string,options:any={}){
 const current=await db.invoice.findFirst({...options,where:{...options.where,sellerOrgId:orgId,status:'ISSUED',invoiceNumber:number}});
 if(current)return current;
 const ids=await formerDocumentIds(db,orgId,'Invoice',number,true);
 if(ids.length>1)throw createHttpError(409,'DOCUMENT_NUMBER_ALREADY_EXISTS');
 return ids.length?db.invoice.findFirst({...options,where:{...options.where,sellerOrgId:orgId,status:'ISSUED',id:ids[0]}}):null;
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
