import {needsApprovalReason} from './ApprovalReasonField';
import InvoiceReissueReview from './InvoiceReissueReview';
import {approvalChangeRows} from './ApprovalChanges';
import {invoiceEditText} from '../constants/invoiceEdit';
import {incompleteApprovalWarning} from '../utils/warningDetails.mjs';
import {approvalPresentationText} from '../utils/approvalPresentation.mjs';
import {approvalReviewText} from '../constants/approvalReview';
import {useAuth} from '../context/AuthContext';
import {approvalSourcePath} from '../utils/approvalSource.mjs';
import {ApprovalDialogTitle,ApprovalRequestSummary,ApprovalSection} from './ApprovalDialogLayout';
import {isDefinitiveRequestError} from '../utils/requestFailure.mjs';
import Dialog from './AppDialog';
import ApprovalStageFlow from './ApprovalStageFlow';
import React,{forwardRef,useEffect,useImperativeHandle,useRef,useState} from 'react';
import {Button,DialogActions,DialogContent,LinearProgress,Stack,TextField,Typography} from '@mui/material';
import Alert from "./AppNotice";
import {changeApprovalText,changeApprovalError} from '../constants/changeApprovals';
import {requestJSON,buildQueryString} from '../utils/apiClient';
import {emitWorkspaceDataChanged} from '../utils/workspaceDataEvents';
import {formatInvoiceMoney} from '../utils/invoiceItemGrid.mjs';
import {isDrafterOnlyApproval} from '../utils/drafterOnlyApproval.mjs';
export default forwardRef(function ChangeApprovalDialog({orgId,languageCode='ko',summary,onLedgerPreviewError},ref){
 const activeOrgType=useAuth()?.activeOrgType;
 const t=changeApprovalText[languageCode]||changeApprovalText.en,v=approvalPresentationText[languageCode]||approvalPresentationText.en;
 const [input,setInput]=useState(null),[selection,setSelection]=useState({}),[reason,setReason]=useState(''),[preview,setPreview]=useState(null),[grades,setGrades]=useState([]),[loading,setLoading]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState(''),[uncertain,setUncertain]=useState(false);
 const [reload,setReload]=useState(0);
 const resolver=useRef(null),key=useRef(''),submitted=useRef(null),locked=useRef(false),automaticAttempt=useRef(false),generation=useRef(0),scope=useRef(orgId);scope.current=orgId;
 const finish=value=>{setInput(null);resolver.current?.(value);resolver.current=null;};
 useImperativeHandle(ref,()=>({prepare:value=>new Promise(resolve=>{generation.current++;resolver.current?.(null);resolver.current=resolve;setBusy(false);setLoading(true);key.current=crypto.randomUUID();submitted.current=null;automaticAttempt.current=false;setSelection(value.selection||{});setReason(value.reason||'');setError('');setUncertain(false);setPreview(null);setInput(JSON.parse(JSON.stringify(value)));})}),[]);
 useEffect(()=>{generation.current++;finish(null);setGrades([]);return()=>{generation.current++;resolver.current?.(null);resolver.current=null;};},[orgId]);
 useEffect(()=>{if(!input)return;let alive=true;requestJSON('/approval-action-settings'+buildQueryString({orgId,menu:input.menu,operation:input.menu==='INVOICE'&&input.operation==='UPDATE'?'CREATE':input.operation}),{skipCache:true}).then(data=>{if(alive)setGrades(data.grades);}).catch(e=>{if(alive)setError({cause:e,phase:'settings'});});return()=>{alive=false;};},[orgId,input?.menu,input?.operation,reload]);
 const create=input?.operation==='CREATE'&&!input.selectionOnly;
 const selected=JSON.stringify(selection);
 useEffect(()=>{if(!input||uncertain)return;let alive=true;setLoading(true);setError('');const timer=setTimeout(()=>requestJSON('/change-approval-preview'+buildQueryString({orgId}),{method:'POST',body:JSON.stringify({...input,selection})}).then(data=>{if(alive)setPreview(data);}).catch(e=>{if(alive){setPreview(null);if(create&&onLedgerPreviewError&&isDefinitiveRequestError(e)){onLedgerPreviewError(e);finish(null);return;}setError({cause:e,phase:'preview'});}}).finally(()=>{if(alive)setLoading(false);}),120);return()=>{alive=false;clearTimeout(timer);};},[orgId,input,selected,uncertain,reload]);
 const withoutApproval=isDrafterOnlyApproval(preview);
 const reasonRequired=!input?.selectionOnly&&!withoutApproval&&needsApprovalReason(preview);
 const reissue=input?.menu==='INVOICE'&&input.operation==='UPDATE'&&!input.selectionOnly;
 const edit=invoiceEditText[languageCode]||invoiceEditText.en;
 const review=reissue&&preview?.reissue;
 const changes=review?approvalChangeRows({detail:{menu:'INVOICE',...review},languageCode}):[];
 const unconfirmed=reissue&&!changes.some(row=>row.changed);
 const send=async()=>{if(!input||unconfirmed&&!uncertain||locked.current===generation.current)return;if(reasonRequired&&!reason.trim()){setError({message:'CHANGE_REASON_REQUIRED'});return;}const attempt=generation.current;locked.current=attempt;setBusy(true);setError('');const company=orgId;
  const chosen={...selection,...Object.fromEntries((preview?.stages||[]).filter(s=>s.employeeId).map(s=>[s.key+'EmployeeId',s.employeeId]))};
  if(input.selectionOnly){locked.current=false;setBusy(false);finish({selection:chosen,preview});return;}
  submitted.current=submitted.current||{...input,reason:reason.trim(),selection:chosen,clientKey:key.current};
  try{const result=await requestJSON('/change-approval-requests'+buildQueryString({orgId}),{method:'POST',body:JSON.stringify(submitted.current)});emitWorkspaceDataChanged({orgId,source:'change-approval',topics:['change-approvals','bank-ledger','expense-requests','issued-invoices','shipping']});if(scope.current===company&&generation.current===attempt)finish(result);}
  catch(e){if(scope.current===company&&generation.current===attempt){const unknown=!isDefinitiveRequestError(e);setUncertain(unknown);setError(unknown?{uncertain:true}:e);if(!unknown)submitted.current=null;}}
  finally{if(locked.current===attempt)locked.current=false;if(scope.current===company&&generation.current===attempt)setBusy(false);}
 };
 useEffect(()=>{if(input&&!reissue&&!input.selectionOnly&&withoutApproval&&!loading&&!error&&!uncertain&&!automaticAttempt.current){automaticAttempt.current=true;void send();}},[input,preview,loading,error,uncertain]);
 const srError=(error?.cause||error)?.message;
 const srText=({ko:['이미 등록했거나 결재 중인 서류입니다. 기존 운송건을 확인하세요.','서류를 다시 분석하고 B/L 번호와 유형을 확인하세요.'],en:['Document already registered or pending approval. Check the existing shipment.','Analyze the documents again and check the B/L number and type.'],vi:['Chứng từ đã đăng ký hoặc đang chờ duyệt. Kiểm tra lô hàng hiện có.','Phân tích lại và kiểm tra số và loại B/L.']})[languageCode];
 const errorText=input?.menu==='SHIPPING'&&srText&&srError?.startsWith('SR_DOCUMENT_')?srText[Number(srError!=='SR_DOCUMENT_DUPLICATE')]:changeApprovalError(error?.cause||error,t);
 const policyError=error?.phase==='preview'&&isDefinitiveRequestError(error?.cause)&&!errorText.includes(t.error);
 const loadError=['settings','preview'].includes(error?.phase)&&!policyError&&!(reissue&&error?.phase==='preview'&&isDefinitiveRequestError(error.cause));
 return <Dialog open={!!input&&(!!error||uncertain||!!preview&&(input.selectionOnly||reissue||!withoutApproval))} onClose={()=>{if(!busy&&!uncertain)finish(null);}} fullWidth maxWidth="lg"><ApprovalDialogTitle languageCode={languageCode} sourcePath={approvalSourcePath(input,{},activeOrgType)} onClose={()=>finish(null)} disabled={busy||uncertain} dirty={reason!==String(input?.reason||'')}>{t[input?.menu]} · {reissue?edit.save:input?.operation==='CREATE'?t.CREATE:input?.operation==='DELETE'?t.requestDelete:t.requestUpdate}</ApprovalDialogTitle><DialogContent><Stack spacing={1.25}>
  {loading&&<LinearProgress/>}{error&&<Alert severity="error" action={loadError&&!busy&&!uncertain?<Button onClick={()=>setReload(value=>value+1)} disabled={loading}>{t.reloadLine}</Button>:undefined}>{error.uncertain?t.uncertain:loadError?<><Typography variant="body2">{t.lineFailed}</Typography>{errorText!==t.error&&<Typography variant="body2">{errorText}</Typography>}</>:errorText}</Alert>}
  {review&&<>
   <Typography variant="subtitle1">{review.number} · REV.{review.after.invoice.snapshot.reissueNumber}</Typography>
   <InvoiceReissueReview rows={changes} languageCode={languageCode}/>
  </>}
  <ApprovalRequestSummary languageCode={languageCode} drafter={preview?.drafter?.name} target={summary||undefined}>
  <>{preview?.policy?.totals?.length>0&&<Typography variant="body2">{v.approvalAmount}: {preview.policy.totals.map(row=>formatInvoiceMoney(row.amount,row.currency)).join(' / ')}</Typography>}</>
  {(reasonRequired||!preview&&!!reason&&!input?.selectionOnly)&&<TextField fullWidth size="small" multiline minRows={1} maxRows={3} label={t.reason} required={reasonRequired} value={reason} disabled={busy||uncertain} inputProps={{maxLength:1000}} onChange={e=>{setReason(e.target.value);if(error?.message==='CHANGE_REASON_REQUIRED')setError('');key.current=crypto.randomUUID();submitted.current=null;}}/>}
  </ApprovalRequestSummary>
  {input?.menu==='SHIPPING'&&input.operation==='DELETE'&&<Typography variant="body2" color="text.secondary">{t.shippingDeletionPolicy}</Typography>}
  {preview&&(!reissue||!withoutApproval)&&<ApprovalSection title={(approvalReviewText[languageCode]||approvalReviewText.en).line}><ApprovalStageFlow compact automatic={preview.policy?.autoApproved===true} drafter={preview?.drafter} stages={preview?.stages?.filter(s=>!s.vacant)||[]} grades={grades} languageCode={languageCode} value={selection} disabled={busy||uncertain||loading} onChange={(stageKey,id)=>{setSelection(current=>({...current,[stageKey+'EmployeeId']:id}));key.current=crypto.randomUUID();submitted.current=null;}}/></ApprovalSection>}

  {preview&&!preview.complete&&<Alert severity="warning">{incompleteApprovalWarning(preview.stages,languageCode)}</Alert>}
 </Stack></DialogContent><DialogActions><Button disabled={busy||uncertain} onClick={()=>finish(null)}>{t.cancel}</Button><Button variant="contained" disabled={busy||loading||!uncertain&&(unconfirmed||!preview?.complete||!!error||reasonRequired&&!reason.trim())} onClick={send}>{uncertain?t.retry:reissue?(withoutApproval?edit.confirm:edit.request):t.request}</Button></DialogActions></Dialog>;
});
