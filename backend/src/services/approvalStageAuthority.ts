import {approvalParticipant} from './approvalParticipation';
import {approvalRoleMatches} from './approvalDrafterScope';
// Authority can skip an intermediate stage, never a bound final approval.
// ADMIN inherits the role; active company grade conditions still apply.
export async function canSkipApprovalStage(db:any,orgId:number,drafter:any,stage:any,final:boolean){
 if(final||!approvalRoleMatches(drafter.orgRole,stage.role))return false;
 const own=await db.employee.findFirst({where:{id:drafter.id,orgId,status:'ACTIVE',orgRole:drafter.orgRole},include:{grade:{include:{set:true}}}});
 if(!own||!await approvalParticipant(db,orgId,drafter.id))return false;
 if(stage.gradeMatch==='ANY'||stage.role==='ADMIN'&&!stage.gradeId)return true;
 if(!own.grade?.isActive||!own.grade.set?.isActive)return false;
 if(!stage.gradeId)return false;
 const grade=await db.employeeGrade.findFirst({where:{id:stage.gradeId,orgId,isActive:true,set:{isActive:true}}});
 return !!grade&&own.grade.setId===grade.setId&&own.grade.sortOrder>=grade.sortOrder;
}
