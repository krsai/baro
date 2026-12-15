import {newExpenseLine,expenseLinePayload} from './expenseRequest.mjs';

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
