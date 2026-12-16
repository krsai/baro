export function ledgerExpenseRows(rows){
 return rows.flatMap(row=>row.entryKind==='BANK'&&row.evidenceType==='EXPENSE'&&row.expenseItems?.length>1
  ?[...row.expenseItems].sort((a,b)=>(a.line||0)-(b.line||0)).map(item=>({row,item:{...item,accountingCode:item.accountingCode||row.document?.items?.find(cost=>cost.id===item.itemId)?.accountingCode}})):[{row,item:null}]);
}

// Alert identities are report allocation IDs, not accounting codes. A single
// expense allocation stays collapsed, but must retain the same review identity.
export function ledgerRowNeedsReview(row,item,reviewItemId,fees=[]){
 if(Array.isArray(reviewItemId))return reviewItemId.some(id=>ledgerRowNeedsReview(row,item,id,fees));
 if(reviewItemId==null||reviewItemId==='')return false;
 const target=String(reviewItemId),same=id=>id!=null&&String(id)===target;
 const allocation=item||(row.expenseItems?.length===1?row.expenseItems[0]:null);
 return [row.id,row.clientKey,row.itemId,allocation?.allocationId,allocation?.itemId].some(same)||fees.some(fee=>same(fee.id));
}
// The expanded expense rows are the editable allocations. Their sum must also
// become the cash amount when a multi-item document replaces an earlier input.
export function ledgerExpenseSelectionAmount(row,document){
 if(document.paymentSchedule?.length)return '';
 if(row.evidenceType!=='EXPENSE'||document.items?.length<=1||!document.items)return row.amount||document.remaining;
 return changeLedgerExpenseItem({expenseItems:document.items.map(item=>({itemId:item.id,amount:item.remaining}))},null,'').amount;
}
export function changeLedgerExpenseItem(row,itemId,amount,extraAmounts=[]){
 const expenseItems=row.expenseItems.map(item=>item.itemId===itemId?{...item,amount}:item);
 const scale=value=>{const m=/^(\d+)(?:\.(\d{0,4}))?$/.exec(String(value));return m?BigInt(m[1])*10000n+BigInt((m[2]||'').padEnd(4,'0')):null;};
 const amounts=[...expenseItems.map(item=>scale(item.amount)),...extraAmounts.map(scale)];
 const total=amounts.some(value=>value===null)?null:amounts.reduce((a,b)=>a+b,0n);
 return {expenseItems,amount:total===null?'':`${total/10000n}.${String(total%10000n).padStart(4,'0')}`.replace(/\.?0+$/,'')};
}
