export function salaryRows({items,rates}) {
  return {
    salaryItems: items.map((item,i)=>({...item,id:i+1})),
    salaryItemRates: rates.map(({salaryItemCode,...rate})=>({...rate,salaryItemId:items.findIndex(item=>item.code===salaryItemCode)+1})),
  };
}
