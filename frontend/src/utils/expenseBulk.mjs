import {newExpenseLine,expenseLinePayload} from './expenseRequest.mjs';

export function changeExpenseLines(items,key,patch,bulk=false){
 return items.map(line=>{
  if(line.key===key||bulk&&patch.transactionCodeId!==undefined)return {...line,...patch};
  // The first row can provide an initial unit; preserve each payee's own inputs.
  if(bulk&&items[0]?.key===key&&patch.unitId!==undefined&&!line.unitId)return {...line,unitId:patch.unitId,details:{...line.details,quantityUnit:patch.details?.quantityUnit||''}};
  return line;
 });
}

export function bulkPayeeLines(form,payees,currentPayee){
 const first=form.items[0]||newExpenseLine();
 return payees.map(payee=>form.items.find(line=>(line.payeeKey??currentPayee?.id)===payee.id)
  ?{...form.items.find(line=>(line.payeeKey??currentPayee?.id)===payee.id),payeeKey:payee.id}
  :{...newExpenseLine(),payeeKey:payee.id,transactionCodeId:first.transactionCodeId,currency:first.currency,quantity:'1',unitId:first.unitId,vatRate:first.vatRate});
}
export function bulkExpenseEntries(items,payees,approvalSelections){
 return items.map(line=>{
  const payee=payees.find(row=>row.id===line.payeeKey);
  if(!payee)throw Error('BULK_EXPENSE_DUPLICATE_PAYEE');
  return {partnerOrgId:payee.employeeId?null:payee.id,...(payee.employeeId?{payeeEmployeeId:payee.employeeId}:{}),item:expenseLinePayload(line),approvalSelection:approvalSelections[line.key]};
 });
}
