const localizedName=(row,language)=>row?.[{ko:'nameKo',en:'nameEn',vi:'nameVi'}[language]||'nameEn']||row?.nameEn||'';
export function isInternalFundsCode(code){
 const sources=(code?.base?.industryLinks||[]).map(link=>link.industry);
 return sources.some(source=>source?.code==='FUNDS'||['FINANCE','FUNDS'].includes(source?.partnerRole?.code));
}
export const allowsNoEvidence=code=>code?.isActive!==false&&code?.base?.isActive!==false&&code?.base?.code!=='UTM'&&isInternalFundsCode(code);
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
 const groups=new Map(industries.map(industry=>[String(industry.id),{key:String(industry.id),label:localizedName(industry,language)||industry.name||industry.code}]));
 return groups.size?[...groups.values()]:[{key:'unclassified',label:({ko:'???',en:'Unclassified',vi:'Ch?a ph?n lo?i'})[language]||'Unclassified'}];
}
