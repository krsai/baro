import React from 'react';
import {TextField} from '@mui/material';
import {changeApprovalText} from '../constants/changeApprovals';

export function needsApprovalReason(preview){
 if(typeof preview?.reasonRequired==='boolean')return preview.reasonRequired;
 const drafter=preview?.drafter?.id??preview?.policy?.drafterId;
 return !!preview?.stages?.some(stage=>!stage.vacant&&stage.employeeId&&stage.employeeId!==drafter);
}
export function approvalSelectionWithReason(preview,reason){
 const selection=Object.fromEntries(preview.stages.map(stage=>[stage.key+'EmployeeId',stage.employeeId]));
 if(needsApprovalReason(preview))selection.requestReason=reason.trim();
 return selection;
}
export default function ApprovalReasonField({languageCode,value,onChange,disabled}){
 return <TextField fullWidth size="small" multiline required maxRows={3} label={(changeApprovalText[languageCode]||changeApprovalText.en).reason}
  value={value} disabled={disabled} inputProps={{maxLength:1000}} onChange={event=>onChange(event.target.value)}/>;
}
