import {explainUserNotice} from '../utils/userNotice';
import {ApprovalDialogTitle,ApprovalRequestSummary} from './ApprovalDialogLayout';
import ApprovalTranslations from './ApprovalTranslations';
import Dialog from './AppDialog';
import ApprovalStatusLabel from './ApprovalStatusLabel';
import ApprovalStageFlow from './ApprovalStageFlow';
import {approvalStepState} from '../utils/approvalStepState.mjs';
import {approvalWorkflowText} from '../constants/approvalWorkflow';
import React,{useEffect,useRef,useState} from 'react';
import {Box,Button,CircularProgress,Collapse,DialogActions,DialogContent,Paper,Stack,TextField,Typography} from '@mui/material';
import Alert from "./AppNotice";
import {requestJSON,buildQueryString} from '../utils/apiClient';
import {ledgerEvidenceErrors} from '../constants/ledgerEvidence';
import {expenseApprovalActionsText} from '../constants/expenseApprovalActions';
import {emitWorkspaceDataChanged,subscribeWorkspaceDataChanged} from '../utils/workspaceDataEvents';

export default function ExpenseApprovalActions({requestId,version,orgId,languageCode,disabled,dirty=false,onRefresh,drafter,onState,compact=false}) {
 const workflow=approvalWorkflowText[languageCode]||approvalWorkflowText.en;
 const t=expenseApprovalActionsText[languageCode]||expenseApprovalActionsText.en;
 const [result,setState]=useState(null),[error,setError]=useState(''),[busy,setBusy]=useState(false),[loading,setLoading]=useState(false),[reload,setReload]=useState(0),[history,setHistory]=useState(true),[confirm,setConfirm]=useState(false),[reason,setReason]=useState('');
 const scope=`${orgId}:${requestId}:${version}`,current=useRef(scope),lock=useRef(false);current.current=scope;
 const state=result?.scope===scope?result.value:null;
 const path=`/expense-requests/${requestId}/approval${buildQueryString({orgId})}`;
 useEffect(()=>{onState?.(state);},[state,onState]);
 const message=e=>{const code=e.details?.error||e.message;return code==='EXPENSE_REQUEST_CHANGED'?t.changed:(ledgerEvidenceErrors[languageCode]||ledgerEvidenceErrors.en)[code]||t.failed;};
 useEffect(()=>subscribeWorkspaceDataChanged(detail=>{if(Number(detail.orgId)===Number(orgId)&&detail.topics?.includes('expense-approvals'))setReload(n=>n+1);}),[orgId]);
 useEffect(()=>{current.current=scope;setHistory(true);setConfirm(false);setBusy(false);lock.current=false;return()=>{if(current.current===scope)current.current='';};},[scope]);
 useEffect(()=>{
  setState(null);setError('');if(!requestId)return;let active=true;
  const controller=new AbortController();setLoading(true);
  requestJSON(path,{skipCache:true,signal:controller.signal}).then(value=>{if(active)setState({scope,value});}).catch((noticeFailure)=>{if(active)setError(explainUserNotice(noticeFailure, t.error, languageCode));}).finally(()=>{if(active)setLoading(false);});
  return()=>{active=false;controller.abort();};
 },[requestId,orgId,version,reload]);
 if(!requestId)return null;
 const stale=state&&Number(state.version)!==Number(version);
 const next=state?.rejected?null:state?.steps?.find(step=>!step.approved);
 const rejecting=confirm==='REJECTED';
 const approve=async()=>{
  if(lock.current||disabled||stale||!state?.canApprove)return;
  if(rejecting&&(!reason.trim()||reason.trim().length>1000)){setError(workflow.reasonRequired);return;}
  lock.current=true;setBusy(true);setError('');const submittedScope=scope,reviewedVersion=Number(version);
  try{
   const result=await requestJSON(path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({version:reviewedVersion,...(rejecting?{decision:'REJECTED',reason:reason.trim()}:{})})});
   if(current.current!==submittedScope)return;
   setState({scope:submittedScope,value:result});setConfirm(false);
   emitWorkspaceDataChanged({orgId,topics:['expense-approvals','bank-ledger'],source:'expense-approval'});
  }catch(e){if(current.current===submittedScope){setError(explainUserNotice(e, message(e), languageCode));const code=e.details?.error||e.message;if(['EXPENSE_REQUEST_CHANGED','EXPENSE_APPROVAL_NOT_YOUR_TURN','EXPENSE_REQUEST_REJECTED','EXPENSE_APPROVAL_ALREADY_DECIDED'].includes(code)){setConfirm(false);setReload(value=>value+1);}}}
  finally{if(current.current===submittedScope){lock.current=false;setBusy(false);}}
 };
 const Container=compact?Box:Paper;
 return <Container variant={compact?undefined:'outlined'} sx={compact?{minWidth:0}:{p:2}} data-testid="expense-approval-actions">
  <Stack direction={{xs:'column',sm:'row'}} spacing={1} alignItems={{sm:'center'}}>
   {!compact&&<Box sx={{flex:1}}><Stack direction="row" spacing={1} alignItems="center"><Typography fontWeight={600}>{t.title}</Typography>{loading?<CircularProgress size={16}/>:state&&<ApprovalStatusLabel status={state.status||(state.approved?'APPROVED':'REQUESTED')} languageCode={languageCode}/>}</Stack>
    {next&&<Typography variant="body2" sx={{mt:.5}}>{t.next}: {next.employee?.name || '—'}</Typography>}
   </Box>}
   {!compact&&state&&<Button onClick={()=>setHistory(value=>!value)}>{t.history}</Button>}
   {state?.canApprove&&<Button variant="contained" disabled={busy||disabled||stale||loading} onClick={()=>{setError('');setReason('');setConfirm('APPROVED');}}>{t.approve}</Button>}
   {(state?.canReject??state?.canApprove)&&<Button variant="outlined" color="error" disabled={busy||disabled||stale||loading} onClick={()=>{setError('');setReason('');setConfirm('REJECTED');}}>{workflow.reject}</Button>}
  </Stack>
  {state?.rejected&&<Alert severity="error" sx={{mt:1}}><Typography variant="body2" sx={{whiteSpace:'pre-wrap'}}>{workflow.reason}: {state.rejection?.reason}</Typography><Typography variant="caption">{workflow.resubmit}</Typography></Alert>}
  {!compact&&drafter?.name&&<Typography variant="body2" sx={{mt:1}}>{t.drafter}: {drafter.name}</Typography>}
  {!compact&&dirty&&<Alert severity="info" sx={{mt:1}}>{t.dirty}</Alert>}
  {stale&&<Alert severity="warning" sx={{mt:1}} action={onRefresh&&<Button disabled={disabled||busy} onClick={onRefresh}>{t.refresh}</Button>}>{t.changed}</Alert>}
  {error&&<Alert severity="error" sx={{mt:1}} action={!state&&<Button onClick={()=>setReload(n=>n+1)}>{t.retry}</Button>}>{error}</Alert>}
  {!compact&&state&&!state.steps?.length&&<Typography variant="body2" sx={{mt:1}}>{state.exempt?t.exempt:t.none}</Typography>}
  {!compact&&history&&state&&<ApprovalTranslations kind="EXPENSE_REQUEST" id={requestId} sourceVersion={state} languageCode={languageCode}/>}<Collapse in={!compact&&history} unmountOnExit><Stack spacing={1} sx={{mt:1}}><ApprovalStageFlow readOnly drafter={drafter} languageCode={languageCode} stages={(state?.steps||[]).map(step=>({key:String(step.id),name:step.employee?.name,status:approvalStepState(state,step.employeeId),reason:step.reason}))}/>{state?.steps?.filter(step=>step.approvedAt||step.rejectedAt).map(step=><Typography key={step.id} variant="caption" color="text.secondary">{step.employee?.name} / {new Date(step.approvedAt||step.rejectedAt).toLocaleString(languageCode)}</Typography>)}</Stack></Collapse>
  <Dialog open={Boolean(confirm)} onClose={busy?undefined:()=>setConfirm(false)} fullWidth maxWidth="xs" aria-labelledby="expense-approval-confirm-title">
   <ApprovalDialogTitle titleProps={{id:'expense-approval-confirm-title'}} languageCode={languageCode} sourcePath={'/outsourcing-record/edit/request/'+requestId} onOpenSource={()=>setConfirm(false)} disabled={busy} dirty={!!reason.trim()}>{rejecting?workflow.rejectConfirm:t.confirm}</ApprovalDialogTitle><DialogContent><Stack spacing={1}><ApprovalRequestSummary languageCode={languageCode} reference={state?.managementNumber} drafter={drafter?.name}/><Typography>{t.version}: {version}</Typography><Typography>{t.next}: {next?.employee?.name}</Typography>{rejecting&&<TextField required multiline minRows={3} label={workflow.reason} value={reason} disabled={busy} helperText={workflow.reasonHint} slotProps={{htmlInput:{maxLength:1000}}} onChange={event=>setReason(event.target.value)}/>} {error&&<Alert severity="error">{error}</Alert>}</Stack></DialogContent>
   <DialogActions><Button disabled={busy} onClick={()=>setConfirm(false)}>{t.close}</Button><Button variant="contained" color={rejecting?'error':'primary'} disabled={busy||disabled||stale||!state?.canApprove||rejecting&&!reason.trim()} onClick={approve}>{busy?<CircularProgress size={18}/>:rejecting?workflow.reject:t.approve}</Button></DialogActions>
  </Dialog>
 </Container>;
}
