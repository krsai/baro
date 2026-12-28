import ApprovalReasonField,{needsApprovalReason} from './ApprovalReasonField';
import {explainUserNotice} from '../utils/userNotice';
import PageActions from './PageActions';
import Dialog from './AppDialog';
import ApprovalStageFlow from './ApprovalStageFlow';
import ApprovalLineSummary from './ApprovalLineSummary';
import {expenseDeletionText} from '../constants/expenseDeletion';
import {formatInvoiceMoney} from '../utils/invoiceItemGrid.mjs';
import {approvalRuleText} from './ApprovalRuleEditor';
import {approvalLineText} from '../constants/approvalLine';
import {approvalStepState,approvalStepLabels} from '../utils/approvalStepState.mjs';
import React,{forwardRef,useEffect,useImperativeHandle,useRef,useState} from 'react';
import {Button,DialogActions,DialogContent,DialogTitle,LinearProgress,Stack,Typography} from '@mui/material';
import Alert from "./AppNotice";
import {requestJSON,buildQueryString} from '../utils/apiClient';
import {approvalSettingsText} from '../constants/approvalSettings';
import {expenseHeaderActions} from '../constants/expenseHeaderActions';
import {subscribeWorkspaceDataChanged} from '../utils/workspaceDataEvents';
import {isDrafterOnlyApproval} from '../utils/drafterOnlyApproval.mjs';

export default forwardRef(function ExpenseApprovalSettings({orgId,languageCode,steps=[],drafter,items=[],sourceKind,sourceId,value=null,onChange,disabled,approvalStatus,documentLoading=false,draftDirty=false,documentLabel,existingDocument=Boolean(sourceKind&&sourceId)},ref){
 disabled=disabled||documentLoading;
 const lineText=approvalLineText[languageCode]||approvalLineText.en,ruleText=approvalRuleText[languageCode]||approvalRuleText.en;
 const t=expenseHeaderActions[languageCode]||expenseHeaderActions.en,rules=approvalSettingsText[languageCode]||approvalSettingsText.en;
 const [open,setOpen]=useState(false),[draft,setDraft]=useState({}),[preview,setPreview]=useState(null),[applied,setApplied]=useState(null),[state,setState]=useState(null),[error,setError]=useState(''),[busy,setBusy]=useState(false),[reload,setReload]=useState(0);
 const [requestReason,setRequestReason]=useState('');
 const [viewOnly,setViewOnly]=useState(true),pending=useRef(null);
 const close=()=>{setOpen(false);pending.current?.(null);pending.current=null;};
 useImperativeHandle(ref,()=>({prepare:()=>new Promise(resolve=>{
  setRequestReason(value?.requestReason||'');pending.current=resolve;setPreview(null);setBusy(true);setDraft(value||{});setError('');setViewOnly(false);setOpen(true);
 })}),[value,state]);
 useEffect(()=>{setOpen(false);setApplied(null);return()=>{pending.current?.(null);pending.current=null;};},[orgId,sourceKind,sourceId]);
 const input=JSON.stringify({items,sourceKind,sourceId}),selection=JSON.stringify(open?draft:value);
 useEffect(()=>subscribeWorkspaceDataChanged(detail=>{if(Number(detail.orgId)===Number(orgId)&&detail.topics?.includes('expense-approval-settings'))setReload(n=>n+1);}),[orgId]);
 const needsSettings=Boolean(orgId)&&(!existingDocument||open&&!viewOnly);
 useEffect(()=>{setState(null);if(!needsSettings)return;let alive=true;
  requestJSON(`/expense-approval-settings${buildQueryString({orgId})}`,{skipCache:true}).then(data=>{if(alive)setState(data);}).catch((noticeFailure)=>{if(alive)setError(explainUserNotice(noticeFailure, t.error, languageCode));});
  return()=>{alive=false;};
 },[orgId,reload,needsSettings]);
 useEffect(()=>{let alive=true;setPreview(null);setError('');
  if(!open||viewOnly)return;
  setBusy(true);
  const timeout=setTimeout(()=>requestJSON(`/expense-approval-preview${buildQueryString({orgId})}`,{method:'POST',body:JSON.stringify({...JSON.parse(input),selection:JSON.parse(selection)||{}})})
   .then(result=>{if(alive)setPreview(result);})
   .catch(failure=>{if(alive){const code=failure.details?.error||failure.message;setError(explainUserNotice(failure, code==='EXPENSE_DRAFTER_NOT_ALLOWED'?(expenseDeletionText[languageCode]||expenseDeletionText.en).notAllowed:['APPROVAL_RULE_NOT_FOUND','APPROVAL_RULE_ORDER_CONFLICT','INVALID_APPROVAL_RULE','EXPENSE_DRAFTER_NOT_ALLOWED'].includes(code)?ruleText.error:code==='EXPENSE_DRAFTER_FIXED'?lineText.sameCompany:code==='APPROVAL_CURRENCY_LIMIT_REQUIRED'?rules.limitMissing:code==='INVALID_EXPENSE_APPROVERS'?ruleText.error:code==='EXPENSE_SELF_APPROVAL'?rules.selfError:lineText.invalidAmount, languageCode));}})
   .finally(()=>{if(alive)setBusy(false);}),180);
  return()=>{alive=false;clearTimeout(timeout);};
 },[orgId,input,selection,open,reload,viewOnly]);
 const name=(id)=>state?.candidates?.find(row=>row.id===id)?.name||steps.find(row=>row.employeeId===id)?.employee?.name||String(id);
 const stateLabels=approvalStepLabels[languageCode]||approvalStepLabels.en;
 const drafterState=existingDocument&&!draftDirty?'submitted':'draft';
 const progressState=id=>draftDirty?'unconfirmed':approvalStepState(approvalStatus,id);
 const progress=id=>' · '+stateLabels[progressState(id)];
 const viewingSource=Boolean(sourceKind && sourceId && !existingDocument && !draftDirty);
 const selfDirected=approvalStatus?.exempt===true||applied?.policy?.exempt===true||approvalStatus?.exemptionReason==='ADMIN_DRAFTER'||(!existingDocument&&!viewingSource&&!approvalStatus&&!drafter&&!applied&&state?.drafter?.orgRole==='ADMIN'&&!state?.settings?.rules?.some(rule=>['ALL','ADMIN'].includes(rule.drafterRole)));
 const selfAuthorized=!documentLoading&&!draftDirty&&(approvalStatus?.exempt===true||approvalStatus?.exemptionReason==='ADMIN_DRAFTER');
 const summary=documentLoading?[]:applied?.stages?.filter(stage=>!stage.vacant&&stage.employeeId).map(stage=>({id:stage.employeeId,name:stage.name||name(stage.employeeId)}))||steps.map(step=>({id:step.employeeId,name:step.employee?.name||name(step.employeeId)}));
 const stageText=({ko:{review:'중간 결재',final:'최종 결재'},en:{review:'Review',final:'Final approval'},vi:{review:'Duyệt trung gian',final:'Duyệt cuối'}})[languageCode]||{review:'Review',final:'Final approval'};
 const actualDrafter=documentLoading?null:drafter||(!existingDocument&&!viewingSource?state?.drafter:null);
 const cells=[{key:'drafter',label:t.drafter,name:actualDrafter?.name||'—',description:(actualDrafter?.name||'—')+' · '+stateLabels[drafterState],status:'drafter'},...(summary.length?summary.map((step,index)=>({key:step.id,label:index===summary.length-1?stageText.final:`${stageText.review} ${index+1}`,name:step.name,description:step.name+progress(step.id),status:progressState(step.id)})):[{key:'review',label:stageText.review,name:'—',status:'unconfirmed'},{key:'final',label:stageText.final,name:selfDirected?actualDrafter?.name||'—':'—',status:selfAuthorized?'approved':'unconfirmed'}])];
 const previewStages=preview?.stages?.filter(stage=>!stage.vacant)||[],previewDrafter=preview?.drafter||actualDrafter;
 const flowStages=preview?.policy?.exempt&&previewDrafter?[{key:'final-self',role:previewDrafter.orgRole,gradeId:previewDrafter.gradeId,employeeId:previewDrafter.id,candidates:[previewDrafter],final:true}]:previewStages;
 const flowCardCount=Math.max(2,flowStages.length+1,preview?0:summary.length+1);
 const confirm=()=>{const selected={...draft,...Object.fromEntries(previewStages.filter(stage=>stage.employeeId).map(stage=>[stage.key+'EmployeeId',stage.employeeId]))};
 if(pending.current&&needsApprovalReason(preview))selected.requestReason=requestReason.trim();
 else if(!needsApprovalReason(preview))delete selected.requestReason;
 setApplied(preview);onChange(selected);setOpen(false);pending.current?.(selected);pending.current=null;};
 const automatic=isDrafterOnlyApproval(preview);
 useEffect(()=>{if(open&&pending.current&&automatic&&!busy&&!error)confirm();},[open,preview,busy,error]);
 return <>
  <ApprovalLineSummary cells={cells.map(cell=>({...cell,stateLabel:cell.key==='drafter'?stateLabels[drafterState]:stateLabels[cell.status]}))} languageCode={languageCode} disabled={disabled} onClick={()=>{setError('');setDraft(value||{});setViewOnly(false);setOpen(true);}} label={t.approval} testId="expense-approval-button" stagesTestId="expense-approval-stages"/>
  <Dialog open={open&&(!pending.current||!!error||!!preview&&!automatic)} onClose={close} maxWidth={false} slotProps={{paper:{sx:{width:Math.min(1440,flowCardCount*240+(flowCardCount-1)*24+50),maxWidth:'calc(100% - 32px)',m:2}}}} aria-labelledby="expense-approval-title">
   <DialogTitle id="expense-approval-title"><Stack direction="row" alignItems="center" justifyContent="space-between" spacing={2}><Typography component="span" variant="inherit">{t.approval}{documentLabel?' ? '+documentLabel:''}</Typography><Typography component="span" variant="body2" data-testid="approval-modal-amount">{preview?.policy?.totals?.map(row=>formatInvoiceMoney(row.amount,row.currency)).join(' / ')}</Typography></Stack></DialogTitle>
   <DialogContent dividers><Stack spacing={1.5}>
    {busy&&<LinearProgress/>}
    {error&&<Alert severity="warning">{error}</Alert>}
    {pending.current&&needsApprovalReason(preview)&&<ApprovalReasonField languageCode={languageCode} value={requestReason} onChange={setRequestReason} disabled={busy}/>}
    <ApprovalStageFlow drafter={previewDrafter} stages={flowStages} grades={state?.grades} languageCode={languageCode} value={draft} onChange={(key,employeeId)=>setDraft(current=>({...current,[key+'EmployeeId']:employeeId}))} disabled={busy}/>

    {preview?.stages?.some(stage=>stage.required)&&<Alert severity="error">{rules.accountantRequired}</Alert>}
   </Stack></DialogContent>
   <DialogActions><PageActions secondary={<Button disabled={busy} onClick={close}>{t.cancel}</Button>} primary={<Button variant="contained" disabled={busy||Boolean(pending.current)&&needsApprovalReason(preview)&&!requestReason.trim()||!preview?.complete||!!error} onClick={confirm}>{t.confirmSave}</Button>}/></DialogActions>
  </Dialog>
 </>;
});
const getCloseText=languageCode=>({ko:'닫기',en:'Close',vi:'Đóng'})[languageCode]||'Close';
