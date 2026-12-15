import {approvalVacancyText} from '../constants/approvalVacancy';
import ApprovalEmptyState from './ApprovalEmptyState';
import React from 'react';
import ArrowForward from '@mui/icons-material/ArrowForward';
import {Paper,Stack,Typography} from '@mui/material';
import ApprovalStagePerson from './ApprovalStagePerson';
import ApprovalLineSummary from './ApprovalLineSummary';
import {approvalStepLabels} from '../utils/approvalStepState.mjs';
import {approvalBandText} from '../constants/approvalBands';
import {approvalLineText} from '../constants/approvalLine';

export default function ApprovalStageFlow({drafter,stages=[],grades=[],languageCode,value={},onChange,disabled,compact=false,readOnly=false,renderStatus,automatic=false}){
 const t=approvalBandText[languageCode]||approvalBandText.en,line=approvalLineText[languageCode]||approvalLineText.en;
 if(readOnly){
  const labels=approvalStepLabels[languageCode]||approvalStepLabels.en;
  const cells=[{key:'drafter',label:t.drafter,name:drafter?.name||'\u2014',status:'drafter',stateLabel:labels.submitted},...stages.map((stage,index)=>{
   const selected=stage.candidates?.find(person=>person.id===(value?.[stage.key+'EmployeeId']??stage.employeeId));
   const status=stage.status||({APPROVED:'approved',REJECTED:'rejected',STOPPED:'stopped',WAITING:'waiting',PENDING:'pending',REQUESTED:'pending'})[stage.decision||stage.state]||'unconfirmed';
   return {key:stage.key||index,label:index===stages.length-1?t.final:t.middle+' '+(index+1),name:selected?.name||stage.name||stage.candidates?.map(person=>person.name).filter(Boolean).join(' / ')||'\u2014',status,stateLabel:renderStatus?.(stage,index)||labels[status],description:[stage.reason,stage.vacancy?(approvalVacancyText[languageCode]||approvalVacancyText.en).fallback:null].filter(Boolean).join(' / ')};
  })];
  return <Stack spacing={1} data-testid="approval-dialog-flow"><ApprovalLineSummary readOnly cells={cells} languageCode={languageCode} noApproval={!stages.length}/></Stack>;
 }
 const cardSx={p:compact?1:1.5,width:compact?180:240,minWidth:compact?180:240,alignSelf:'stretch',boxSizing:'border-box'};
 return <Stack data-testid="approval-dialog-flow" direction="row" alignItems="center" sx={{overflowX:'auto',py:1}}>
  <Paper variant="outlined" data-approval-flow-card="drafter" sx={cardSx}><Typography variant="subtitle2" sx={{mb:1.5,textAlign:'center'}}>{t.drafter}</Typography>{drafter&&<ApprovalStagePerson stage={{key:'drafter',role:drafter.orgRole,gradeId:drafter.gradeId,employeeId:drafter.id,candidates:[drafter]}} personLabel={line.name} grades={grades} languageCode={languageCode} disabled readOnly={readOnly} onChange={()=>{}}/>}</Paper>
  {!stages.length&&<><ArrowForward aria-hidden="true" sx={{fontSize:18,width:24,minWidth:24,color:'text.disabled'}}/><ApprovalEmptyState languageCode={languageCode} sx={{alignSelf:'stretch',minWidth:160,maxWidth:240}}/></>}
  {stages.map((stage,index)=><React.Fragment key={stage.key}><ArrowForward data-flow-arrow sx={{fontSize:18,width:24,minWidth:24,color:'text.disabled'}}/><Paper variant="outlined" data-approval-flow-card={stage.key} sx={cardSx}><Typography variant="subtitle2" sx={{mb:1.5,textAlign:'center'}}>{index===stages.length-1?t.final:`${t.middle} ${index+1}`}</Typography><ApprovalStagePerson stage={{...stage,final:index===stages.length-1}} personLabel={line.name} value={value?.[stage.key+'EmployeeId']} onChange={employeeId=>onChange(stage.key,employeeId)} grades={grades} languageCode={languageCode} disabled={disabled||automatic||stage.key==='final-self'} readOnly={readOnly}/>{automatic&&index===stages.length-1&&<ApprovalEmptyState languageCode={languageCode} label={(approvalVacancyText[languageCode]||approvalVacancyText.en).automatic} sx={{mt:1}}/>}{renderStatus?.(stage,index)}{stage.vacancy&&<Typography variant="caption" color="text.secondary" display="block">{(approvalVacancyText[languageCode]||approvalVacancyText.en).fallback}</Typography>}</Paper></React.Fragment>)}
 </Stack>;
}
