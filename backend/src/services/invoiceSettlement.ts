export const money4 = (value: unknown): bigint => {
  const text = String(value ?? '0');
  if (!/^\d+(\.\d{1,4})?$/.test(text)) throw new Error('INVOICE_INVALID_LEDGER_AMOUNT');
  const [whole, fraction = ''] = text.split('.');
  return BigInt(whole!) * 10000n + BigInt(fraction.padEnd(4, '0'));
};
export const decimal4 = (value: bigint) => {
  const negative = value < 0n;
  const text = (negative ? -value : value).toString().padStart(5, '0');
  return `${negative ? '-' : ''}${text.slice(0, -4)}.${text.slice(-4)}`;
};
export const invoiceFamily = (invoice: any) => invoice.rootInvoiceId || invoice.id;

// Bank allocations and legacy receipt records can describe the same money.
// Prefer actual linked receipts for a family/currency; never add the two sources.
export async function attachInvoiceBankReceipts(db:any,orgId:number,invoices:any[]){
  if(!invoices.length)return;
  const cash=await db.bankLedgerEvidenceAllocation.findMany({where:{orgId,invoiceId:{in:invoices.map(row=>row.id)},entry:{voidedAt:null}},select:{invoiceId:true,amount:true,entry:{select:{direction:true,account:{select:{currencyCode:true}}}}}});
  for(const invoice of invoices){
    invoice.bankReceipts=cash.filter((row:any)=>row.invoiceId===invoice.id).map((row:any)=>({amount:row.amount,direction:row.entry.direction,currencyCode:row.entry.account.currencyCode}));
  }
}

export function invoiceFamilyBalance(invoices: any[], familyId: string):any {
  const family = invoices.filter(invoice => invoiceFamily(invoice) === familyId);
  const current = family.find(invoice => invoice.status === 'ISSUED') || null;
  if(family.some(invoice=>invoice.currencyCode==='MIX')){
    const currencies=[...new Set(family.flatMap(invoice=>(invoice.snapshot?.currencyTotals||[]).map((row:any)=>row.currencyCode)))];
    const currencyBalances=currencies.map(currencyCode=>{
      const scoped=family.map(invoice=>({...invoice,currencyCode,
        receivableAdded:invoice.snapshot?.currencyTotals?.find((row:any)=>row.currencyCode===currencyCode)?.receivableAdded||'0',
        credits:[],openingAdjustments:(invoice.openingAdjustments||[]).filter((row:any)=>row.currencyCode===currencyCode),
        bankReceipts:(invoice.bankReceipts||[]).filter((row:any)=>row.currencyCode===currencyCode),
        payments:(invoice.payments||[]).filter((row:any)=>row.currencyCode===currencyCode)}));
      return {currencyCode,...invoiceFamilyBalance(scoped,familyId)};
    });
    return {currentInvoiceId:current?.id??null,receivedAmount:null,debtAmount:null,balanceAmount:null,balanceKind:currencyBalances.some(row=>row.balanceKind==='DUE')?'DUE':currencyBalances.some(row=>row.balanceKind==='CREDIT')?'CREDIT':'SETTLED',currencyBalances};
  }
  let received = family.reduce((sum, invoice) => sum + (invoice.payments || [])
    .filter((payment: any) => !payment.voidedAt)
    .reduce((paymentSum: bigint, payment: any) => paymentSum
      + (payment.kind === 'REFUND' ? -1n : 1n) * money4(payment.amount), 0n), 0n);
  const credit = (current?.credits || []).filter((row: any) => !row.voidedAt)
    .reduce((sum: bigint, row: any) => sum + money4(row.amount), 0n);
  const historical = (current?.openingAdjustments || []).filter((row:any)=>!row.voidedAt).reduce((sum:bigint,row:any)=>sum+money4(row.amount),0n);
  const bankReceipts=family.flatMap(invoice=>(invoice.bankReceipts||[]).filter((row:any)=>row.currencyCode===invoice.currencyCode));
  if(bankReceipts.length)received=bankReceipts.reduce((sum:bigint,row:any)=>sum+(row.direction==='OUT'?-1n:1n)*money4(row.amount),0n);
  else if (historical>0n) received=family.reduce((sum:bigint,row:any)=>sum+money4(row.ledgerReceivedAmount||'0'),0n);
  const debt = current ? money4(current.receivableAdded) - credit - historical : 0n;
  return { currentInvoiceId: current?.id ?? null, receivedAmount: decimal4(received),
    debtAmount: decimal4(debt), balanceAmount: decimal4(debt >= received ? debt - received : received - debt),
    balanceKind: debt > received ? 'DUE' : debt < received ? 'CREDIT' : 'SETTLED' };
}

// A revision replaces one installment, including its entire payment family.
// Cancelled documents lose their debt, not the money actually received.
export function invoiceSettlement(rows: any[], excludedFamily?: string) {
  const scoped = rows.filter(row => invoiceFamily(row.invoice) !== excludedFamily);
  const billed = scoped.reduce((sum, row) => sum + (row.invoice.status === 'ISSUED'
    ? money4(row.receivableAdded) - (row.invoice.credits || []).filter((credit: any) => credit.invoiceOrderId === row.id && !credit.voidedAt)
      .reduce((total: bigint, credit: any) => total + money4(credit.amount), 0n) : 0n), 0n);
  let received = 0n, hasUnallocatedPayments = false;
  for (const row of scoped) for (const payment of row.invoice.payments) {
    if (payment.voidedAt) continue;
    const sign = payment.kind === 'REFUND' ? -1n : 1n;
    if (row.invoice.orders.length === 1) received += sign * money4(payment.amount);
    else {
      const allocations = payment.allocations.filter((item: any) => !item.voidedAt);
      if (allocations.reduce((sum: bigint, item: any) => sum + money4(item.amount), 0n) < money4(payment.amount)) hasUnallocatedPayments = true;
      received += sign * allocations.filter((item: any) => item.invoiceOrderId === row.id)
        .reduce((sum: bigint, item: any) => sum + money4(item.amount), 0n);
    }
  }
  return { priorBilledAmount: decimal4(billed), priorReceivedAmount: decimal4(received),
    defaultDeductionAmount: decimal4(received > 0n ? received : billed), hasUnallocatedPayments };
}
