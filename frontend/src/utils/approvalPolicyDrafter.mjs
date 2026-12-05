export const policyDrafterRoles=worker=>worker?['ADMIN','OPERATOR','ACCOUNTANT','WORKER']:['ADMIN','OPERATOR','ACCOUNTANT'];
export function rolesForDrafterScope(scope,allowed){return scope.role==='ALL'?[...allowed]:['ADMIN',...allowed.filter(role=>role===scope.role&&role!=='ADMIN')];}
export function policyDrafterScope(form,allowed){
 if(form.drafterScope)return form.drafterScope;
 const roles=[...new Set(['ADMIN',...(form.drafterRoles||[])])];
 if(allowed.every(role=>roles.includes(role)))return {role:'ALL',gradeId:null};
 const exact=roles.filter(role=>role!=='ADMIN');
 return {role:exact.length===0?'ADMIN':exact.length===1?exact[0]:'LEGACY',gradeId:null};
}
