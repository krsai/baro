// Resolve display metadata by the actual expense item FK. Never write a source or approval.
export async function ledgerExpenseCodeSnapshot(db:any,orgId:number,rows:any[],capture=false){
 rows=rows.map(row=>row.evidenceType==='EXPENSE'&&!row.expenseItems?{...row,expenseItems:(row.allocations||row.evidenceAllocations||[]).filter((item:any)=>item.expenseItemId).map((item:any)=>({...item,itemId:item.expenseItemId}))}:row);
 const ids=[...new Set(rows.filter(row=>row.evidenceType==='EXPENSE').flatMap(row=>(row.expenseItems||[]).map((item:any)=>item.itemId||item.expenseItemId)).filter(Boolean))];
 if(!ids.length)return rows;
 const costs=await db.partnerTransactionCost.findMany({where:{orgId,id:{in:ids}},select:{id:true,expenseRequestId:true,expenseRequest:{select:{version:true}},description:true,transactionCode:{include:{base:true}}}});
 return rows.map(row=>row.evidenceType!=='EXPENSE'?row:{...row,expenseItems:(row.expenseItems||[]).map((item:any)=>{
  if(item.accountingCode)return item;
  const cost=costs.find((cost:any)=>cost.id===(item.itemId||item.expenseItemId));
  const version=row.expenseVersion??item.requestVersion;
  if(cost?.expenseRequest&&version==null&&!capture)return item;
  if(!cost||row.expenseRequestId!=null&&cost.expenseRequestId!==row.expenseRequestId||(row.expenseVersion??item.requestVersion)!=null&&cost.expenseRequest?.version!==(row.expenseVersion??item.requestVersion))return item;
  return {...item,accountingCode:cost.transactionCode,label:item.label??cost.description,...(capture&&cost.expenseRequest?{requestVersion:cost.expenseRequest.version}:{})};
 })});
}
