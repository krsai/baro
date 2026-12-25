// Adapt saved approval snapshots to the existing entry grid's field contract.
// Never fetch current documents, mutate snapshots or synthesize business defaults.
export function ledgerApprovalSource(source={},payload={}){
 const saved=source.entry?null:source.rows||source.proposedRows;
 const originals=saved?.length?(payload.rows?.length?payload.rows.map(row=>({...row,...saved.find(item=>row.clientKey!=null&&item.clientKey===row.clientKey)})):saved):source.entry?.documentEntries||[source.entry].filter(Boolean);
 const feeIds=new Set(originals.flatMap(row=>(row.bankFeeLinks||[]).map(link=>link.fee?.id)).filter(Boolean));
 const entries=originals.filter(row=>!row.internalTransferSourceId&&!feeIds.has(row.id));
 const accounts=(source.entry?[]:source.accounts||source.proposedAccounts||[]).map(row=>({...row,id:row.accountId??row.id,entityAccountId:row.masterId??row.entityAccountId,currencyCode:row.currency??row.currencyCode,displayName:row.name??row.displayName}));
 const codes=[],rows=[];
 const addCode=code=>{if(code?.id&&!codes.some(item=>item.id===code.id))codes.push(code);};
 const addAccount=(row,meta)=>{if(meta&&!accounts.some(item=>item.id===row.accountId))accounts.push({...meta,id:row.accountId,currencyCode:meta.currencyCode,displayName:meta.displayName||meta.entityAccount?.displayName||meta.name||meta.bankName});};
 const add=(entry,index,parent)=>{
  const key=entry.clientKey||entry.id||`saved-${index}`;
  const party=entry.counterparty||((entry.counterpartyAccountId||entry.counterpartyOrgId||entry.counterpartyEmployeeId)?{kind:entry.counterpartyAccountId?'ACCOUNT':entry.counterpartyOrgId?'PARTNER':'EMPLOYEE',id:entry.counterpartyAccountId||entry.counterpartyOrgId||entry.counterpartyEmployeeId,name:entry.counterpartyName,currencyCode:source.transfer?.currencyCode}:entry.counterpartyName?{name:entry.counterpartyName}:null);
  addAccount(entry,entry.account||(!parent?source.account:null));addCode(entry.accountingCode);
  const allocations=entry.expenseItems||(entry.evidenceAllocations||entry.allocations)?.filter(row=>row.expenseItemId).map(row=>({...row,itemId:row.expenseItemId}))||(!parent&&entry.id===source.entry?.id?source.taxAllocations?.map(row=>({...row,itemId:row.expenseItemId})):null)||[];
  allocations.forEach(item=>addCode(item.accountingCode));
  rows.push({...entry,...(source.entry?{persistedMovement:true}:{}),clientKey:key,entryKind:entry.entryKind||'BANK',expenseItems:allocations,counterparty:party,...(parent?{feeForClientKey:parent,evidenceType:'BANK_FEE'}:{}),...(entry.transferCurrencyCode||!source.transfer?{}:{transferCurrencyCode:source.transfer.currencyCode,transferAmount:source.transfer.amount})});
  (entry.bankFeeLinks||[]).forEach((link,i)=>{if(link.fee)add(link.fee,index+'-fee-'+i,key);});
  const settlements=[...(entry.settlementLines||[])];
  if(!entry.bankFeeLinks?.length&&!settlements.some(line=>line.kind==='FEE')&&Number(entry.bankFee)>0)settlements.push({kind:'FEE',amount:entry.bankFee});
  if(!settlements.some(line=>line.kind==='WRITEOFF')&&Number(entry.writeOffAmount)>0)settlements.push({kind:'WRITEOFF',amount:entry.writeOffAmount});
  settlements.forEach((line,i)=>{addCode(line.accountingCode);rows.push({...line,clientKey:key+'-settlement-'+i,parentClientKey:key,entryKind:line.kind,expenseItems:[]});});
 };
 entries.forEach((entry,index)=>add(entry,index));
 const remark=source.entry?.ledgerDocument?.remark??source.entry?.ledgerDocument?.purpose??source.entry?.purpose??rows.find(row=>row.entryKind==='BANK')?.remark??rows.find(row=>row.entryKind==='BANK')?.purpose??'';
 return {rows,accounts,codes,parties:rows.map(row=>row.counterparty).filter(Boolean),remark,date:rows.find(row=>row.entryKind==='BANK')?.transactionDate||'',number:source.entry?.managementNumber||source.entry?.ledgerDocument?.managementNumber||''};
}
