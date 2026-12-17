const localizedName=(row,language)=>row?.[{ko:'nameKo',en:'nameEn',vi:'nameVi'}[language]||'nameEn']||row?.nameEn||'';
export function isInternalFundsCode(code){
 const sources=(code?.base?.industryLinks||[]).map(link=>link.industry);
 return sources.some(source=>source?.code==='FUNDS'||['FINANCE','FUNDS'].includes(source?.partnerRole?.code));
}
export function accountingCodeDescription(code,language='ko'){
 if(!code)return '';
 return localizedName(code.base,language)||localizedName(code,language);
}
// Search every stored language, including the base names used for display.
// Keep tax variants as distinct options; matching a name never merges their IDs.
export function accountingCodeSearchValues(code){
 return [...new Set([code?.code,...[code,code?.base].flatMap(row=>[row?.nameKo,row?.nameEn,row?.nameVi])].filter(Boolean))];
}

export function accountingCodeGroups(code,language='ko'){
 const industries=[...(code?.base?.industryLinks||[]).map(link=>link.industry),...(code?.base?.industries||[])].filter(Boolean);
 if(!industries.length){const service=code?.serviceType?.systemDefault||code?.serviceType||code?.base?.serviceType;if(service)industries.push(service);}
 const groups=new Map(industries.map(industry=>[String(industry.id),{key:String(industry.id),label:localizedName(industry,language)||industry.name||industry.code,order:[orderNumber(industry.partnerRole?.sortOrder),orderNumber(industry.partnerRole?.id??industry.partnerRoleId),orderNumber(industry.sortOrder),orderNumber(industry.id)]}]));
 return groups.size?[...groups.values()].sort(compareAccountingCodeGroups):[{key:'unclassified',label:({ko:'미분류',en:'Unclassified',vi:'Chưa phân loại'})[language]||'Unclassified',order:[Number.MAX_SAFE_INTEGER]}];
}

const orderNumber=value=>value!=null&&Number.isFinite(Number(value))?Number(value):Number.MAX_SAFE_INTEGER;
export function compareAccountingCodeGroups(a,b){
 const left=a.order||[],right=b.order||[];
 for(let i=0;i<Math.max(left.length,right.length);i++){const difference=orderNumber(left[i])-orderNumber(right[i]);if(difference)return difference;}
 return String(a.key).localeCompare(String(b.key),'en',{numeric:true});
}
// Copy the list: catalogue order is a read projection, never a document mutation.
export function compareAccountingCodes(a,b,groupKey=''){
 return (!groupKey&&compareAccountingCodeGroups(accountingCodeGroups(a)[0],accountingCodeGroups(b)[0]))||String(a.base?.code||a.code||'').localeCompare(String(b.base?.code||b.code||''),'en',{numeric:true})||orderNumber(a.taxTreatment?.id??a.taxTreatmentId)-orderNumber(b.taxTreatment?.id??b.taxTreatmentId)||String(a.code||'').localeCompare(String(b.code||''),'en',{numeric:true})||orderNumber(a.id)-orderNumber(b.id);
}
export function sortAccountingCodes(codes){return [...codes].sort((a,b)=>compareAccountingCodes(a,b));}
