import {allocateDocumentNumber} from './documentNumber';
import {createHttpError} from '../utils/http';

export type ExpenseEvidenceContext={documentKey:string,sourceKind:string,sourceId:string,managementNumber?:string,requestDate?:string};
const mismatch=():never=>{throw createHttpError(409,'EVIDENCE_UPLOAD_RETRY_MISMATCH');};

export function expenseEvidenceContext(input:any):ExpenseEvidenceContext{
 if(!input||typeof input.documentKey!=='string'||!/^[-\w]{8,64}$/.test(input.documentKey||'')||!['','request','cost','legacy'].includes(input.sourceKind||'')||
  (input.sourceKind?typeof input.sourceId!=='string'||!/^[\w-]{1,100}$/.test(input.sourceId||''):Boolean(input.sourceId)))throw createHttpError(400,'EVIDENCE_FILE_INVALID');
 return {documentKey:input.documentKey,sourceKind:input.sourceKind||'',sourceId:input.sourceId||''};
}

export async function reservedExpenseNumber(tx:any,orgId:number,actorId:number,documentKey:string,sourceKind='',sourceId=''){
 const rows=await tx.$queryRawUnsafe('SELECT * FROM "ExpenseEvidenceName" WHERE "orgId"=$1 AND "documentKey"=$2 ORDER BY ordinal LIMIT 1',orgId,documentKey);
 const row=rows[0];if(!row)return null;
 if(row.actorId!==actorId||row.sourceKind!==sourceKind||row.sourceId!==sourceId)mismatch();
 return row.managementNumber as string;
}

// Caller holds one transaction through attachment INSERT and immutable receipt INSERT.
export async function nextExpenseEvidenceName(tx:any,orgId:number,actorId:number,context:ExpenseEvidenceContext){
 await tx.$queryRawUnsafe('SELECT pg_advisory_xact_lock($1::integer,hashtext($2::text))::text',orgId,'expense-evidence-key:'+context.documentKey);
 const reserved=await reservedExpenseNumber(tx,orgId,actorId,context.documentKey,context.sourceKind,context.sourceId);
 if(reserved&&context.managementNumber&&reserved!==context.managementNumber)mismatch();
 const number=reserved||context.managementNumber||await allocateDocumentNumber(tx,orgId,'EXP',new Date().toISOString().slice(0,10),'');
 if(!/^[A-Za-z0-9][A-Za-z0-9_-]{0,199}$/.test(number))throw createHttpError(400,'INVALID_DOCUMENT_NUMBER');
 await tx.$queryRawUnsafe('SELECT pg_advisory_xact_lock($1::integer,hashtext($2::text))::text',orgId,'expense-evidence-number:'+number);
 const [row]=await tx.$queryRawUnsafe('SELECT COALESCE(MAX(ordinal),0)+1 AS ordinal FROM "ExpenseEvidenceName" WHERE "orgId"=$1 AND "managementNumber"=$2',orgId,number);
 return {managementNumber:number,ordinal:Number(row.ordinal)};
}
