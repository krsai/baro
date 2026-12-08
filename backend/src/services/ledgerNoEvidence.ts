import {createHttpError} from '../utils/http';
export async function validateNoEvidenceCode(db:any,orgId:number,body:any){
 throw createHttpError(400,'LEDGER_INVALID_EVIDENCE');
}
