import {companyRoleMatches} from '../utils/companyRoleAccess';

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
