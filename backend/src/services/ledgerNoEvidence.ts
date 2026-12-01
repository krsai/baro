import {createHttpError} from '../utils/http';
export async function validateNoEvidenceCode(db:any,orgId:number,body:any){
 if(!Number.isSafeInteger(body.accountingCodeId))throw createHttpError(400,'LEDGER_NO_EVIDENCE_CODE_REQUIRED');
 const code=await db.transactionCode.findFirst({where:{id:body.accountingCodeId,ownerOrgId:orgId,isActive:true},include:{base:{include:{industryLinks:{include:{industry:{include:{partnerRole:true}}}}}}}});
 const allowed=code?.base?.isActive&&code.base.code!=='UTM'&&code.base.industryLinks.some((link:any)=>link.industry?.code==='FUNDS'||['FINANCE','FUNDS'].includes(link.industry?.partnerRole?.code));
 if(!allowed||body.evidenceNumber||body.expenseItems?.length||body.expenseRequestId||body.openingItemId||body.payrollItemId)throw createHttpError(400,'LEDGER_NO_EVIDENCE_CODE_REQUIRED');
}
