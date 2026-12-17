import {createHttpError} from '../utils/http';
import {ACCOUNTING_CODE_INCLUDE,resolveAccountingCode} from './accountingCode';
export const LEDGER_NO_EVIDENCE_CODE_INCLUDE={...ACCOUNTING_CODE_INCLUDE,base:{include:{...ACCOUNTING_CODE_INCLUDE.base.include,industryLinks:{include:{industry:{include:{retirement:true,partnerRole:true}}}}}}};
export async function validateNoEvidenceCode(db:any,orgId:number,body:any){
 const invalid=()=>{throw createHttpError(400,'LEDGER_INVALID_EVIDENCE');};
 if(body.counterparty?.kind!=='PARTNER'||!Number.isSafeInteger(body.counterparty.id)||body.expenseItems?.length||body.expenseRequestId||body.openingItemId||body.payrollItemId||body.document?.id)invalid();
 const reason=typeof body.evidenceNumber==='string'?body.evidenceNumber.trim():'';
 if(!reason||reason.length>500||/[\r\n]/.test(reason))invalid();
 const partner=await db.organization.findFirst({where:{id:body.counterparty.id,isActive:true}});
 if(!partner||partner.id===orgId)invalid();
 if(partner.ownerOrgId!==orgId&&!await db.orgRelationship.findFirst({where:{OR:[{manufacturerOrgId:orgId,brandOrgId:partner.id},{brandOrgId:orgId,manufacturerOrgId:partner.id}]}}))invalid();
 if(!Number.isSafeInteger(body.accountingCodeId)||body.accountingCodeId<=0)invalid();
 const code=resolveAccountingCode(await db.transactionCode.findFirst({where:{id:body.accountingCodeId,ownerOrgId:orgId,isActive:true},include:LEDGER_NO_EVIDENCE_CODE_INCLUDE}));
 if(!code)invalid();
 const ids=(code.base.industryLinks||[]).map((link:any)=>link.systemIndustryId);
 if(!ids.length)invalid();
 await db.$queryRawUnsafe('SELECT id FROM "SettingServiceDefault" WHERE id=ANY($1::int[]) ORDER BY id FOR SHARE',ids);
 const industries=await db.settingServiceDefault.findMany({where:{id:{in:ids},isActive:true,retirement:null,noEvidenceAllowed:true},orderBy:{id:'asc'}});
 if(!industries.length)invalid();
 return {partyId:partner.id,accountingCodeId:code.id,baseId:code.base.id,industryRevision:code.base.industryRevision,reason,industries:industries.map((row:any)=>({id:row.id,code:row.code,nameKo:row.nameKo,nameEn:row.nameEn,nameVi:row.nameVi,revision:row.noEvidenceRevision,noEvidenceAllowed:true}))};
}

export function registerNoEvidenceIndustryRoutes(app:any,db:any,gates:any){
 app.put('/system-setting-defaults/services/:id/no-evidence',async(req:any,res:any)=>{
  if(!await gates.requireSystemAdmin(req,res))return;
  const id=Number(req.params.id),{enabled,revision}=req.body||{};
  if(!Number.isSafeInteger(id)||id<=0||typeof enabled!=='boolean'||!Number.isSafeInteger(revision)||revision<0)throw createHttpError(400,'INVALID_INPUT_OPTION');
  res.json(await db.$transaction(async(tx:any)=>{
   await tx.$queryRawUnsafe('SELECT id FROM "SettingServiceDefault" WHERE id=$1 FOR UPDATE',id);
   const row=await tx.settingServiceDefault.findFirst({where:{id,isActive:true,retirement:null,code:{not:'GENERAL'}}});
   if(!row)throw createHttpError(404,'SETTING_NOT_FOUND');
   if(row.noEvidenceRevision!==revision)throw createHttpError(409,'ACCOUNTING_INDUSTRY_CHANGED');
   if(row.noEvidenceAllowed===enabled)return row;
   const saved=await tx.settingServiceDefault.update({where:{id},data:{noEvidenceAllowed:enabled,noEvidenceRevision:{increment:1}}});
   await tx.systemSetting.create({data:{key:'LEDGER_NO_EVIDENCE_AUDIT:'+id+':'+saved.noEvidenceRevision,value:{before:{enabled:row.noEvidenceAllowed,revision:row.noEvidenceRevision},after:{enabled,revision:saved.noEvidenceRevision}}}});
   return saved;
  }));
 });
}
