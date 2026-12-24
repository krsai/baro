import {createAutocompleteFilterOptions} from './autocompleteSearch.js';

const search=createAutocompleteFilterOptions({getOptionLabel:row=>[row.code,row.name,row.nameKo,row.nameVi,row.roles].filter(Boolean).join(' ')});
export const filterSalesParties=(rows,state)=>state.inputValue?.trim()?search(rows,state):rows.filter(row=>row.preferred);

export function salesPartyOptions(data,job,billId){
 const directory=data.parties||[],preferred=new Map();
 const add=(row,role)=>{
  if(!row)return;
  const roles=new Set(preferred.get(row.id)?.labels||[]);
  if(role)roles.add(role);
  preferred.set(row.id,{...row,preferred:true,labels:[...roles],roles:[...roles].join(' / ')});
 };
 const byId=id=>directory.find(row=>row.id===id);
 add(byId(data.customerId||job.customerId));
 for(const document of data.salesParties||[]){
  if(document.billId&&document.billId!==billId)continue;
  const existing=byId(document.ref)||[...preferred.values()].find(row=>
   row.name===document.name&&(row.address||'')===(document.address||'')&&
   ['businessNumber','country','email','phone'].every(key=>(row[key]||'')===(document[key]||'')));
  add(existing||document,{shipper:'SHPR',consignee:'CNEE',notify:'NOTIFY'}[document.role]);
 }
 for(const row of data.rows||[])if(row.direction==='SALES')add(byId(row.partyId));
 return [...preferred.values(),...directory.filter(row=>!preferred.has(row.id))];
}
