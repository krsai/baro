import {createHttpError} from '../utils/http';

// Accounting classification is shared by requests and bank transactions. IDs remain unchanged.
export const ACCOUNTING_CODE_INCLUDE={serviceType:{include:{systemDefault:{include:{partnerRole:true}}}},taxTreatment:true,base:{include:{expenseType:true,variants:true,serviceType:{include:{partnerRole:true}},industryLinks:{include:{industry:{include:{partnerRole:true}}}}}}};
export function resolveAccountingCode(row:any){
 const base=row?.base,tax=row?.taxTreatment;
 const source=base?.variants?.find((variant:any)=>variant.taxTreatmentId===row.taxTreatmentId&&variant.isActive&&variant.isEnabled);
 if(base?.expenseType?.code==='OTHER'||!row?.isActive||!base?.isActive||(base.expenseType&&!base.expenseType.isActive)||!tax||!source)return null;
 return {...row,cashDirection:base.cashDirection??'BOTH',code:base.code+tax.suffix,nameKo:base.nameKo,nameEn:base.nameEn,nameVi:base.nameVi,vatEnabled:tax.code==='VAT',systemSourceId:source.id};
}
export function accountingCodeId(value:any,required=false):number|null{
 if(value==null||value===''){if(required)throw createHttpError(400,'LEDGER_ACCOUNTING_CODE_REQUIRED');return null;}
 if(!Number.isSafeInteger(value)||value<=0)throw createHttpError(400,'LEDGER_ACCOUNTING_CODE_INVALID');
 return value;
}
export function accountingDirectionAnomaly(code:any,direction:string){
 const expected=code?.base?.cashDirection??code?.cashDirection??'BOTH';
 return expected!=='BOTH'&&expected!==direction;
}
export async function ledgerAccountingCode(tx:any,orgId:number,id:number,direction?:string){
 const code=resolveAccountingCode(await tx.transactionCode.findFirst({where:{id,ownerOrgId:orgId,isActive:true},include:ACCOUNTING_CODE_INCLUDE}));
 if(!code)throw createHttpError(400,'LEDGER_ACCOUNTING_CODE_INVALID');

 const description=code.base.nameEn||code.nameEn||code.code;
 return {id:code.id,description:description.slice(0,1000)};
}

export async function bankFeeAccountingCode(tx:any,orgId:number){
 const row=await tx.transactionCode.findFirst({where:{ownerOrgId:orgId,isActive:true,base:{code:'BNF',isActive:true},taxTreatment:{suffix:'E'}},include:ACCOUNTING_CODE_INCLUDE});
 const code=resolveAccountingCode(row);
 if(!code||code.code!=='BNFE')throw createHttpError(400,'LEDGER_BANK_FEE_CODE_UNAVAILABLE');
 return {id:code.id,description:(code.base.nameEn||code.nameEn||code.code).slice(0,1000)};
}

export async function writeOffAccountingCode(db:any,orgId:number){
 const row=await db.transactionCode.findFirst({where:{ownerOrgId:orgId,code:'BDEE',isActive:true,base:{code:'BDE'},taxTreatment:{suffix:'E'}},include:ACCOUNTING_CODE_INCLUDE});
 const code=resolveAccountingCode(row);
 return code?.code==='BDEE'&&code.cashDirection==='OUT'&&code.systemDefaultId===code.systemSourceId?code:null;
}

export async function requireWriteOffCode(db:any,orgId:number){
 const code=await writeOffAccountingCode(db,orgId);
 if(!code)throw createHttpError(400,'LEDGER_ACCOUNTING_CODE_INVALID');
 return code;
}

// Project legacy write-offs on query results only. The append-only lines keep their original FK.
export async function withWriteOffCodes(db:any,orgId:number,entries:any[]){
 const missing=(line:any)=>line.kind==='WRITEOFF'&&line.accountingCodeId==null&&!line.accountingCode;
 if(!entries.some(entry=>entry.settlementLines?.some(missing)))return entries;
 const resolved=await writeOffAccountingCode(db,orgId);
 if(!resolved)return entries;
 const {id,code,nameKo,nameEn,nameVi,base}=resolved;
 return entries.map(entry=>!entry.settlementLines?.some(missing)?entry:{...entry,
  settlementLines:entry.settlementLines.map((line:any)=>missing(line)
   ? {...line,accountingCodeId:id,accountingCode:{id,code,nameKo,nameEn,nameVi,base},inferredWriteOffCode:true}
   : line)});
}
