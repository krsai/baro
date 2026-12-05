import React from 'react';
import {MenuItem,Stack,TextField} from '@mui/material';
import {approvalBandText} from '../constants/approvalBands';
import {workTimeText} from '../constants/workTime';

// Financial and non-financial approval editors share exactly the same native
// role/grade inputs. Existing multi-role policies are displayed, never widened
// merely by opening the editor or by saving an unrelated approver change.
export default function ApprovalDrafterFields({value,grades=[],onChange,disabled=false,languageCode,allowGradeRange=false,roles=['OPERATOR','ACCOUNTANT','ADMIN'],legacyRoles=[]}){
 const t=approvalBandText[languageCode]||approvalBandText.en,w=workTimeText[languageCode]||workTimeText.en;
 const name=row=>row?.[languageCode==='ko'?'nameKo':languageCode==='vi'?'nameVi':'nameEn']||row?.name||'';
 const gradeId=value.gradeId,legacy=value.role==='LEGACY';
 return <Stack data-approval-drafter-fields direction="row" spacing={.5}>
  <TextField fullWidth select size="small" value={value.role} disabled={disabled} onChange={event=>onChange({...value,role:event.target.value})} slotProps={{select:{inputProps:{'aria-label':t.drafterRole}}}}>
   <MenuItem value="ALL">{t.allRoles}</MenuItem>{legacy&&<MenuItem value="LEGACY" disabled>{legacyRoles.map(role=>t[role]||w[role]).join(', ')}</MenuItem>}{roles.map(role=><MenuItem key={role} value={role}>{t[role]||w[role]}</MenuItem>)}
  </TextField>
  <TextField fullWidth select size="small" value={gradeId?(allowGradeRange&&value.gradeMatch==='MINIMUM'?'MINIMUM:'+gradeId:gradeId):''} disabled={disabled||legacy} onChange={event=>onChange({...value,gradeId:event.target.value?Number(String(event.target.value).replace('MINIMUM:','')):null,gradeMatch:event.target.value&&allowGradeRange?'MINIMUM':undefined})} slotProps={{select:{displayEmpty:true,inputProps:{'aria-label':t.drafterGrade}}}}>
   <MenuItem value="">{t.allGrades}</MenuItem>{gradeId&&(!grades.some(row=>row.id===gradeId)||allowGradeRange&&value.gradeMatch!=='MINIMUM')&&<MenuItem value={gradeId} disabled>{name(grades.find(row=>row.id===gradeId))||t.selectGrade}</MenuItem>}{grades.map(row=><MenuItem key={row.id} value={allowGradeRange?'MINIMUM:'+row.id:row.id}>{allowGradeRange?t.gradeAtLeast.replace('{grade}',name(row)):name(row)}</MenuItem>)}
  </TextField>
 </Stack>;
}
