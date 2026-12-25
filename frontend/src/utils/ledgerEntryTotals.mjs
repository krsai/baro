import {ledgerTransferCurrency} from './ledgerFlow.mjs';
export const discountLabels={ko:'할인',en:'Discount',vi:'Giảm giá'};

// Form and proposal amounts are gross, persisted ledger movements are net.
export function ledgerCashAmount(row){
 if(!row?.discountAmount)return row?.amount;
 const units=value=>{
  const match=/^(\d+)(?:\.(\d{0,2}))?$/.exec(String(value));
  return match?BigInt(match[1])*100n+BigInt((match[2]||'').padEnd(2,'0')):0n;
 };
 const cash=units(row.amount)-units(row.discountAmount);
 return cash<=0n?'0':String(cash/100n)+(cash%100n?'.'+String(cash%100n).padStart(2,'0'):'');
}
// Settlement fees are included in BANK amounts; write-offs are noncash.
// Keep arbitrary precision and never convert one currency into another.
export function ledgerEntryTotals(rows,accounts,parties=[]){
 const totals=new Map();
 const add=(currency,direction,value)=>{
  const total=totals.get(currency)||{currency,incoming:0n,outgoing:0n};
  const input=String(value||'').trim(),match=/^(\d+)(?:\.(\d{0,2}))?$/.exec(input);
  const amount=match?BigInt(match[1])*100n+BigInt((match[2]||'').padEnd(2,'0')):0n;
  if(direction==='IN')total.incoming+=amount;else if(direction==='OUT')total.outgoing+=amount;
  totals.set(currency,total);
 };
 for(const row of rows){
  if(row.entryKind!=='BANK')continue;
  const currency=accounts.find(account=>account.id===row.accountId)?.currencyCode;
  if(!currency)continue;
  add(currency,row.direction,row.persistedMovement?row.amount:ledgerCashAmount(row));
  if(row.counterparty?.kind==='ACCOUNT'&&row.evidenceType!=='ADJUSTMENT'){
   const otherCurrency=ledgerTransferCurrency(row,accounts,parties)||currency;
   add(otherCurrency,row.direction==='IN'?'OUT':'IN',otherCurrency===currency?row.amount:row.transferAmount);
  }
 }
 const decimal=value=>`${value<0n?'-':''}${(value<0n?-value:value)/100n}.${String((value<0n?-value:value)%100n).padStart(2,'0')}`;
 return [...totals.values()].map(total=>({currency:total.currency,incoming:decimal(total.incoming),outgoing:decimal(total.outgoing),net:decimal(total.incoming-total.outgoing)}));
}
