import {createHttpError} from '../utils/http';

// The DB checks the same policy for explicit deletes, bulk replacements and cascades.
// This precheck adds readable errors before executing the final DB-protected write.
export async function assertUnusedRecord(tx:any,table:string,id:number|string,orgId?:number){
 const [row]=await tx.$queryRawUnsafe('SELECT baro_assert_unused_record($1,$2,$3::integer) AS unused',table,String(id),orgId??null);
 if(!row?.unused)throw createHttpError(409,'RECORD_DELETE_IN_USE');
}

export const deletionBlockedCode=(error:any):string|null=>{
 const text=[error?.message,error?.meta?.message].filter(Boolean).join(' ');
 return /RECORD_DELETE_IN_USE/.test(text)?'RECORD_DELETE_IN_USE':null;
};
