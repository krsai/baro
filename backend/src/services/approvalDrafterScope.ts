const companyRoles=['ADMIN','OPERATOR','ACCOUNTANT','WORKER'];

// ADMIN inherits company role permissions, not another company's data or grade.
export const approvalRoleMatches=(actual:string,required:string)=>
 required==='ALL'||actual===required||actual==='ADMIN'&&companyRoles.includes(required);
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
