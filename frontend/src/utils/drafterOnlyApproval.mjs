// Only an authoritative, complete preview can skip the approval-only step.
// Empty/missing candidates or an unmapped policy are never permission.
export function isDrafterOnlyApproval(preview){
 if(preview?.complete!==true||!Array.isArray(preview.stages))return false;
 const policy=preview.policy;
 if(!policy||preview.stages.some(stage=>stage.invalid||stage.required&&!stage.employeeId))return false;
 const stages=preview.stages.filter(stage=>!stage.vacant);
 if(policy.noApprovalRequired===true||preview.noApprovalRequired===true)return stages.length===0;
 const authorized=policy.autoApproved===true||policy.exempt===true||preview.automatic===true;
 const drafterId=preview.drafter?.id||policy.drafterId;
 return authorized&&Number.isSafeInteger(drafterId)&&drafterId>0
  &&stages.every(stage=>stage.employeeId===drafterId)
  &&(policy.resolvedStages||[]).every(stage=>stage.employeeId===drafterId);
}
