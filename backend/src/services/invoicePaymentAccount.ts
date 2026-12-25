import {createHttpError} from '../utils/http';
export async function listInvoicePaymentAccounts(db:any,orgId:number){
 return db.organizationBankAccount.findMany({where:{orgId,entityId:orgId,accountKind:'BANK',isActive:true},select:{id:true,bankName:true,accountNumber:true,accountHolder:true,bankAddress:true,swiftCode:true,updatedAt:true,currency:{select:{code:true}}},orderBy:[{sortOrder:'asc'},{createdAt:'asc'},{id:'asc'}]});
}

// Resolve an explicit account FK. Legacy document text is preserved verbatim.
export async function resolveInvoicePaymentAccount(db:any,orgId:number,fields:any,issuedFields?:any){
 if(fields.bankAccounts!==undefined){
  const input=fields.bankAccounts;
  if(!Array.isArray(input)||input.length>3||input.some((row:any)=>typeof row?.id!=='string'||!row.id||row.id.length>100||row.revision!==undefined&&(typeof row.revision!=='string'||row.revision.length>100))||new Set(input.map((row:any)=>row.id)).size!==input.length)throw createHttpError(400,'INVOICE_BANK_ACCOUNT_INVALID');
  if(fields.bankAccountId!==undefined&&fields.bankAccountId!==(input[0]?.id??null))throw createHttpError(400,'INVOICE_BANK_ACCOUNT_INVALID');
  for(const id of input.map((row:any)=>row.id).sort())await db.$queryRawUnsafe('SELECT id FROM "OrganizationBankAccount" WHERE id=$1 AND "orgId"=$2 AND "entityId"=$2 FOR SHARE',id,orgId);
  const resolved=[];
  for(const selected of input){
   const one:any={bankAccountId:selected.id,bankAccountRevision:selected.revision||''};
   const issued=issuedFields?.bankAccounts?.find((row:any)=>row.id===selected.id);
   await resolveInvoicePaymentAccount(db,orgId,one,issued&&{bankAccountId:issued.id,bankAccountRevision:issued.revision,bankAccountSnapshot:issued.snapshot});
   resolved.push({id:one.bankAccountId,revision:one.bankAccountRevision,snapshot:one.bankAccountSnapshot});
  }
  fields.bankAccounts=resolved;fields.bankAccountId=resolved[0]?.id??null;fields.bankAccountRevision=resolved[0]?.revision||'';
  if(resolved.length)fields.bankAccountSnapshot=resolved[0]!.snapshot;else delete fields.bankAccountSnapshot;
  fields.bank=resolved.map(row=>['Bank Name: '+row.snapshot.bankName,...(row.snapshot.bankAddress?['Bank Address: '+row.snapshot.bankAddress]:[]),'Account Number: '+row.snapshot.accountNumber,'Account Holder: '+row.snapshot.accountHolder,'Currency: '+row.snapshot.currencyCode,'SWIFT Code: '+(row.snapshot.swiftCode||'—')].join('\n')).join('\n\n');
  return;
 }
 if(fields.bankAccountId===undefined)return;
 if(fields.bankAccountId===null){fields.bank='';delete fields.bankAccountSnapshot;delete fields.bankAccountRevision;return;}
 const id=fields.bankAccountId;
 if(typeof id!=='string'||!id||id.length>100)throw createHttpError(400,'INVOICE_BANK_ACCOUNT_INVALID');
 await db.$queryRawUnsafe('SELECT id FROM "OrganizationBankAccount" WHERE id=$1 AND "orgId"=$2 AND "entityId"=$2 FOR SHARE',id,orgId);
 const account=await db.organizationBankAccount.findFirst({where:{id,orgId,entityId:orgId,accountKind:'BANK',isActive:true},include:{currency:true}});
 if(!account)throw createHttpError(400,'INVOICE_BANK_ACCOUNT_INVALID');
 const revision=account.updatedAt?.toISOString?.()||String(account.updatedAt||'');
 const snapshot={bankName:account.bankName,...(account.bankAddress?.trim()?{bankAddress:account.bankAddress.trim()}:{}),accountNumber:account.accountNumber,accountHolder:account.accountHolder,currencyCode:account.currency.code,swiftCode:account.swiftCode||''};
 if(fields.bankAccountRevision&&fields.bankAccountRevision!==revision){
  // An issued bank name correction can retain the pre-correction account timestamp.
  // Only trust the stored invoice and the active, locked company account.
  const unchanged=issuedFields?.bankAccountId===id&&issuedFields.bankAccountRevision===fields.bankAccountRevision&&
   Object.entries(snapshot).every(([key,value])=>issuedFields.bankAccountSnapshot?.[key]===value);
  if(!unchanged)throw createHttpError(409,'INVOICE_BANK_ACCOUNT_CHANGED');
 }
 fields.bankAccountRevision=revision;
 fields.bankAccountSnapshot=snapshot;
 fields.bank=['Bank Name: '+account.bankName,...(account.bankAddress?['Bank Address: '+account.bankAddress]:[]),'Account Number: '+account.accountNumber,'Account Holder: '+account.accountHolder,'Currency: '+account.currency.code,'SWIFT Code: '+(account.swiftCode||'—')].join('\n');
}
export const invoiceBankLinks=(fields:any)=>fields.bankAccountId===undefined?{}:{bankAccountId:fields.bankAccountId,bankAccountId2:fields.bankAccounts?.[1]?.id??null,bankAccountId3:fields.bankAccounts?.[2]?.id??null};

// Display-only enrichment for issued invoices. Never feed live account data into edit revisions.
export async function issuedBankAddresses(db:any, orgId:number, invoice:any) {
  if (invoice.status !== 'ISSUED' || invoice.sellerOrgId !== orgId) return [];
  const fields = invoice.snapshot?.fields;
  const links = [invoice.bankAccountId, invoice.bankAccountId2, invoice.bankAccountId3];
  const selected = fields?.bankAccounts ?? [{id:fields?.bankAccountId, snapshot:fields?.bankAccountSnapshot}];
  if (!Array.isArray(selected)) return [];
  const missing = selected.filter((row,index) => row?.id && row.id === links[index] &&
    row.snapshot && !String(row.snapshot.bankAddress ?? '').trim());
  if (!missing.length) return [];
  const accounts = await db.organizationBankAccount.findMany({
    where:{orgId,entityId:orgId,accountKind:'BANK',id:{in:missing.map(row=>row.id)}},
    select:{id:true,bankName:true,bankAddress:true,accountNumber:true,accountHolder:true,currency:{select:{code:true}}},
  });
  return missing.flatMap(({id,snapshot}) => {
    const account = accounts.find((item:any)=>item.id===id);
    const bankAddress = account?.bankAddress?.trim();
    if (!bankAddress || account.bankName !== snapshot.bankName || account.accountNumber !== snapshot.accountNumber ||
        account.accountHolder !== snapshot.accountHolder || account.currency.code !== snapshot.currencyCode) return [];
    return [{id,bankAddress}];
  });
}
