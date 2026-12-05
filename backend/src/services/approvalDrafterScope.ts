import {companyRoleMatches} from '../utils/companyRoleAccess';
import {createHttpError} from '../utils/http';

export const approvalRoleFilter=(required:string)=>required==='ADMIN'?'ADMIN':{in:[required,'ADMIN']};
// Prefer the sole configured-role approver for automatic routing. Administrators
// remain selectable alternatives, without changing a saved employee assignment.
export const automaticApprovalCandidate=(candidates:any[],required:string)=>{
 const exact=candidates.filter(person=>person.orgRole===required);
 return exact.length===1?exact[0]:candidates.length===1?candidates[0]:null;
};

// ADMIN inherits company role permissions, not another company's data or grade.
export const approvalRoleMatches=companyRoleMatches;
export const hasApprovalRole=(allowed:string[],actual:string)=>
 actual==='ADMIN'||allowed.includes(actual);

export async function matchesApprovalDrafter(db:any,orgId:number,drafter:any,scope:any){
 if(!scope)return true;
 if(drafter.orgId!=null&&drafter.orgId!==orgId||!approvalRoleMatches(drafter.orgRole,scope.role))return false;
 if(!scope.gradeId)return true;
 if(scope.gradeMatch!=='MINIMUM')return scope.gradeId===drafter.gradeId;
 if(!drafter.gradeId)return false;
 const [required,own]=await Promise.all([scope.gradeId,drafter.gradeId].map(id=>
  db.employeeGrade.findFirst({where:{id,orgId,isActive:true,set:{isActive:true}}})));
 return !!required&&!!own&&own.setId===required.setId&&own.sortOrder>=required.sortOrder;
}

// Non-financial policies retain legacy role arrays until an administrator
// explicitly sets the same role/grade scope used by financial approval lines.
export async function approvalPolicyDrafterFields(db:any,orgId:number,input:any,current:any,allowed:string[]){
 const scope=input?.drafterScope===undefined?current?.drafterScope:input.drafterScope;
 if(scope===undefined)return {drafterRoles:input?.drafterRoles};
 if(!scope||!['ALL',...allowed].includes(scope.role)||scope.gradeId!=null&&(!Number.isSafeInteger(scope.gradeId)||scope.gradeId<=0||!await db.employeeGrade.findFirst({where:{id:scope.gradeId,orgId,isActive:true,set:{isActive:true}}}))||scope.gradeMatch!==undefined&&(!['EXACT','MINIMUM'].includes(scope.gradeMatch)||!scope.gradeId))throw createHttpError(400,'INVALID_APPROVAL_RULE');
 const roles=scope.role==='ALL'?allowed:['ADMIN',...allowed.filter(role=>role===scope.role&&role!=='ADMIN')];
 if(input?.drafterScope===undefined&&current?.drafterScope&&JSON.stringify(input?.drafterRoles)!==JSON.stringify(current.drafterRoles))throw createHttpError(409,'APPROVAL_SETTINGS_CHANGED');
 if(input?.drafterScope!==undefined&&input.drafterRoles!==undefined&&(!Array.isArray(input.drafterRoles)||new Set(input.drafterRoles).size!==input.drafterRoles.length||roles.length!==input.drafterRoles.length||roles.some(role=>!input.drafterRoles.includes(role))))throw createHttpError(400,'INVALID_APPROVAL_RULE');
 return {drafterRoles:roles,drafterScope:{role:scope.role,gradeId:scope.gradeId??null,...(scope.gradeMatch?{gradeMatch:scope.gradeMatch}:{})}};
}

export async function canDraftApprovalPolicy(db:any,orgId:number,drafter:any,policy:any){
 if(!drafter||!hasApprovalRole(policy.drafterRoles||[],drafter.orgRole))return false;
 if(!policy.drafterScope)return true;
 if(!await matchesApprovalDrafter(db,orgId,drafter,policy.drafterScope))return false;
 if(!policy.drafterScope.gradeId||policy.drafterScope.gradeMatch==='MINIMUM')return true;
 return !!await db.employeeGrade.findFirst({where:{id:policy.drafterScope.gradeId,orgId,isActive:true,set:{isActive:true}}});
}
