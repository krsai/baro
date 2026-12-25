// Match the ledger's four decimal places without rounding through Number.
export function units(value){
 const text=String(value??0);
 const [whole,fraction='']=text.replace(/^-/,'').split('.');
 return (text.startsWith('-')?-1n:1n)*BigInt(whole+fraction.padEnd(4,'0').slice(0,4));
}
export function decimal(value){
 const digits=(value<0n?-value:value).toString().padStart(5,'0');
 return (value<0n?'-':'')+digits.slice(0,-4)+'.'+digits.slice(-4);
}
export function outstandingGroups(rows,query=''){
 const groups=new Map(),totals=new Map(),search=query.trim().toLocaleLowerCase();
 for(const row of rows){
  if(search&&!String(row.party||'').toLocaleLowerCase().includes(search))continue;
  const code=row.currencyCode;
  const key=JSON.stringify([code,row.partyKey??row.key]);
  const blank=()=>({currencyCode:code,count:0,debt:0n,cash:0n,adjustment:0n,balance:0n});
  const group=groups.get(key)??{...blank(),key,party:row.party,rows:[]};
  const entries=row.entries||[];
  const cash=entries.reduce((amount,e)=>amount+units(e.cash),0n);
  const adjustment=units(row.matched)-cash;
  const other=adjustment-entries.reduce((amount,e)=>amount+units(e.writeOff)+units(e.fee)+units(e.discount)+units(e.unallocated),0n);
  group.rows.push({...row,entries,cash,adjustment,other});
  group.count++;
  group.debt+=units(row.debt);
  group.cash+=cash;
  group.adjustment+=adjustment;
  group.balance+=units(row.balance);
  groups.set(key,group);
 }
 // Mirror the overview: credit at one party never reduces another party's debt.
 for(const group of groups.values()){
  const credit=group.balance<0n;
  const key=JSON.stringify([group.currencyCode,credit]);
  const total=totals.get(key)??{key,credit,currencyCode:group.currencyCode,count:0,debt:0n,cash:0n,adjustment:0n,balance:0n};
  for(const field of ['count','debt','cash','adjustment','balance'])total[field]+=group[field];
  totals.set(key,total);
 }
 return {groups:[...groups.values()],totals:[...totals.values()]};
}
