const roles=['ADMIN','OPERATOR','ACCOUNTANT','WORKER'];
export const companyRoleMatches=(actual:string,required:string)=>
 roles.includes(actual)&&(required==='ALL'||actual===required||actual==='ADMIN'&&roles.includes(required));
export function companyRoleFeatures(policy:any,type:string,role:string){
 const configured=policy?.[type];
 return [...new Set<string>((role==='ADMIN'?roles:[role]).flatMap(key=>
  Array.isArray(configured?.[key])?configured[key].filter((feature:any)=>typeof feature==='string'):[]))];
}
