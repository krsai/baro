import {ApprovalSource,ApprovalFilter} from '../../../components/ApprovalFeed';
import ApprovalReasonField,{needsApprovalReason,approvalSelectionWithReason} from '../../../components/ApprovalReasonField';
import {isDrafterOnlyApproval} from '../../../utils/drafterOnlyApproval.mjs';
import {explainUserNotice} from '../../../utils/userNotice';
import {windingSpecLabel,windingTotalMeters} from '../../../utils/materialWinding.mjs';
import {formatNumericValue} from '../../../utils/numericPresentation.mjs';
import {ApprovalDialogTitle} from '../../../components/ApprovalDialogLayout';
import {isDefinitiveRequestError} from '../../../utils/requestFailure.mjs';
import ApprovalTranslations from '../../../components/ApprovalTranslations';
import Dialog from '../../../components/AppDialog';
import {inventoryEntryText} from '../../../constants/inventoryEntry';
import {approvalDefaultsText} from '../../../constants/approvalDefaults';
import React,{useEffect,useRef,useState} from 'react';
import {Button,DialogActions,DialogContent,Paper,Stack,Typography} from '@mui/material';
import {useNavigate} from 'react-router-dom';
import {useAuth} from '../../../context/AuthContext';
import {useLanguage} from '../../../context/LanguageContext';
import {useAppActions} from '../../../context/AppContext';
import AppNotice from '../../../components/AppNotice';
import SaveButton from '../../../components/SaveButton';
import ApprovalStageFlow from '../../../components/ApprovalStageFlow';
import useWorkspaceRefreshOnEvent from '../../../hooks/useWorkspaceRefreshOnEvent';
import {requestJSON,buildQueryString} from '../../../utils/apiClient';
import {emitWorkspaceDataChanged} from '../../../utils/workspaceDataEvents';
import {inventoryApprovalText,inventoryApprovalError} from '../../../constants/inventoryApproval';
import {materialUnitLabel,materialItemName,materialItemText} from '../../../constants/materialItems';

const request=(path,orgId,options,query={})=>requestJSON('/inventory-entry'+path+buildQueryString({orgId,...query}),{skipCache:true,...options});
const stagesFor=stages=>stages.map((stage,index)=>({...stage,key:stage.key||'step'+(index+1),candidates:stage.candidates||[{id:stage.employeeId,name:stage.name}]}));
const changed=orgId=>emitWorkspaceDataChanged({orgId,topics:['inventory-movements','inventory-stock','inventory-approvals']});

export function InventoryDeleteDialog({row,onClose,onSaved}){
 const {activeOrgId:orgId}=useAuth(),{languageCode}=useLanguage(),{showNotification}=useAppActions(),navigate=useNavigate();
 const t=inventoryApprovalText[languageCode]||inventoryApprovalText.en,m=materialItemText[languageCode]||materialItemText.en;
 const [selection,setSelection]=useState({});
 const [preview,setPreview]=useState(null),[error,setError]=useState(''),[busy,setBusy]=useState(false),[reload,setReload]=useState(0);
 const [requestReason,setRequestReason]=useState('');
 const pending=useRef(null),lock=useRef(false),live=useRef(true),automaticAttempt=useRef(false);
 useEffect(()=>{live.current=true;return()=>{live.current=false;};},[]);
 useEffect(()=>{let active=true;setPreview(null);requestJSON('/inventory-entry/approval-preview'+buildQueryString({orgId,operation:'DELETE',selection:JSON.stringify(selection)}),{skipCache:true}).then(value=>{if(active)setPreview(value);}).catch(e=>{if(active)setError(explainUserNotice(e, inventoryApprovalError(e,t,m.failed), languageCode));});return()=>{active=false;};},[orgId,reload,t,m.failed,selection]);
 const save=async()=>{
  if(lock.current||!preview||preview.stages.some(stage=>!stage.employeeId))return;lock.current=true;setBusy(true);setError('');
  pending.current??={clientKey:crypto.randomUUID(),revision:row.revision,approvalRevision:preview.policy.revision,approvalSelection:approvalSelectionWithReason(preview,requestReason)};
  try{await request('/'+row.id+'/delete-request',orgId,{method:'POST',body:JSON.stringify(pending.current)});if(!live.current)return;pending.current=null;changed(orgId);showNotification(preview?.stages.length?t.submitted:(approvalDefaultsText[languageCode]||approvalDefaultsText.en).noApproval,'success');onSaved();}
  catch(e){if(live.current){if(isDefinitiveRequestError(e))pending.current=null;setError(explainUserNotice(e, inventoryApprovalError(e,t,m.failed), languageCode));}}
  finally{lock.current=false;if(live.current)setBusy(false);}
 };
 const automatic=isDrafterOnlyApproval({...preview,complete:Array.isArray(preview?.stages)&&preview.stages.every(stage=>!!stage.employeeId)});
 useEffect(()=>{if(automatic&&!error&&!automaticAttempt.current){automaticAttempt.current=true;void save();}},[preview,error]);
 return <Dialog open={!!error||!!preview&&!automatic} fullWidth maxWidth="md" onClose={()=>!busy&&!pending.current&&onClose()}><ApprovalDialogTitle languageCode={languageCode} onOpenSource={onClose} disabled={busy||Boolean(pending.current)}>{t.deleteTitle}</ApprovalDialogTitle><DialogContent><Stack spacing={2}>
  <Typography>{[row.date,materialItemName(row.master,languageCode),row.quantity,materialUnitLabel(row.master.unit,row.attributes,languageCode)].join(' · ')}</Typography><Typography>{t.deleteConfirm}</Typography>
  {error&&<AppNotice severity="error" action={<Button disabled={busy} onClick={()=>pending.current?save():setReload(n=>n+1)}>{m.retry}</Button>}>{error}</AppNotice>}
  {needsApprovalReason(preview)&&<ApprovalReasonField languageCode={languageCode} value={requestReason} onChange={setRequestReason} disabled={busy||Boolean(pending.current)}/>}
  {preview?<ApprovalStageFlow drafter={preview.drafter} stages={stagesFor(preview.stages)} languageCode={languageCode} value={selection} onChange={(key,id)=>setSelection(current=>({...current,[key+'EmployeeId']:id}))} disabled={busy||Boolean(pending.current)}/>:<Button onClick={()=>navigate('/approval-settings?menu=INVENTORY')}>{t.settings}</Button>}
 </Stack></DialogContent><DialogActions><Button variant="outlined" disabled={busy||Boolean(pending.current)} onClick={onClose}>{t.cancel}</Button><SaveButton loading={busy} disabled={needsApprovalReason(preview)&&!requestReason.trim()||!preview||preview.stages.some(stage=>!stage.employeeId)} onClick={save}>{t.submit}</SaveButton></DialogActions></Dialog>;
}

export default function InventoryApprovalPanel({onChanged,emptyLabel,personalOnly=false}){
 const {activeOrgId:orgId}=useAuth(),{languageCode}=useLanguage(),{showNotification}=useAppActions();
 const t=inventoryApprovalText[languageCode]||inventoryApprovalText.en,m=materialItemText[languageCode]||materialItemText.en;
 const [loaded,setLoaded]=useState(false);
 const [rows,setRows]=useState([]),[error,setError]=useState(''),[reload,setReload]=useState(0),[busy,setBusy]=useState(false);
 const pending=useRef(null),locked=useRef(false),live=useRef(true);
 useEffect(()=>{live.current=true;return()=>{live.current=false;};},[]);
 useEffect(()=>{let active=true;setError('');request('/approvals',orgId,undefined,{view:personalOnly?'personal':undefined}).then(value=>{if(active){setRows(value);setLoaded(true);}}).catch(e=>{if(active)setError(explainUserNotice(e, inventoryApprovalError(e,t,m.failed), languageCode));});return()=>{active=false;};},[orgId,reload,t,m.failed,personalOnly]);
 useWorkspaceRefreshOnEvent({orgId,topics:['inventory-movements','inventory-approvals'],isBlocked:busy||Boolean(pending.current),onRefresh:()=>setReload(n=>n+1)});
 const decide=async(row,decision)=>{
  if(locked.current)return;locked.current=true;setBusy(true);setError('');pending.current??={id:row.id,revision:row.revision,decision};
  const attempt=pending.current;
  try{await request('/approvals/'+attempt.id+'/decision',orgId,{method:'POST',body:JSON.stringify({revision:attempt.revision,decision:attempt.decision})});if(!live.current)return;pending.current=null;changed(orgId);showNotification(t.decided,'success');setReload(n=>n+1);onChanged();}
  catch(e){if(live.current){if(isDefinitiveRequestError(e))pending.current=null;setError(explainUserNotice(e, inventoryApprovalError(e,t,m.failed), languageCode));}}
  finally{locked.current=false;if(live.current)setBusy(false);}
 };
 const status=React.useContext(ApprovalFilter);
 const notice=error&&<AppNotice severity="error" action={<Button disabled={busy} onClick={()=>pending.current?decide():setReload(n=>n+1)}>{m.retry}</Button>}>{error}</AppNotice>;
 const renderRow=row=><Paper variant="outlined" key={row.id} sx={{p:2}}><Stack spacing={1}>
  <Typography variant="subtitle2">{t[row.operation]} · {row.date} · {materialItemName(row.master,languageCode)} · {formatNumericValue(row.quantity)} {materialUnitLabel(row.master.unit,row.attributes,languageCode)}</Typography>
  {row.attributes?.winding&&<Typography variant="body2">{windingSpecLabel(row.attributes,materialItemName(row.master.unit,languageCode))} · {windingTotalMeters(row.attributes,row.quantity)} m</Typography>}
  {row.userSnapshot&&<Typography variant="body2">{(inventoryEntryText[languageCode]||inventoryEntryText.en).user} ? {[row.userSnapshot.employeeNo,row.userSnapshot.name].filter(Boolean).join(' / ')}</Typography>}
  {row.purchaseSnapshot&&[row.purchaseSnapshot,...(row.purchaseSnapshot.additional||[])].map(item=><Typography key={item.expenseItemId} variant="body2">{t.purchase} · {item.managementNumber||item.requestId} / {item.line} · {item.description}</Typography>)}
  {row.requestReason&&<Typography>{row.requestReason}</Typography>}
  {row.operation==='UPDATE'&&<Stack spacing={1}>{[['date',t.date],['quantity',t.quantity],['remark',(inventoryEntryText[languageCode]||inventoryEntryText.en).remark]].filter(([key])=>String(row.beforeSnapshot?.[key==='date'?'movementDate':key]??'')!==String(row.proposedSnapshot?.[key]??'')).map(([key,label])=><Typography key={key} color="error.main">{label}: {String(row.beforeSnapshot?.[key==='date'?'movementDate':key]??'')} {'\u2192'} {row.proposedSnapshot?.[key]}</Typography>)}</Stack>}<ApprovalTranslations kind="INVENTORY" id={row.id} sourceVersion={row} languageCode={languageCode}/><ApprovalStageFlow drafter={row.drafter} stages={stagesFor(row.stages).map((stage,index)=>({...stage,status:stage.decision==='APPROVED'?'approved':stage.decision==='REJECTED'?'rejected':row.stages.some(item=>item.decision==='REJECTED')?'stopped':index===row.stages.findIndex(item=>!item.decision)?'pending':'waiting'}))} languageCode={languageCode} readOnly/>
  {row.canDecide&&<Stack direction="row" spacing={1} justifyContent="flex-end"><Button disabled={busy||Boolean(pending.current)} onClick={()=>decide(row,'REJECTED')}>{t.reject}</Button><Button variant="contained" disabled={busy||Boolean(pending.current)} onClick={()=>decide(row,'APPROVED')}>{t.approve}</Button></Stack>}
 </Stack></Paper>;
 if(personalOnly)return <ApprovalSource name="inventory" loading={!loaded&&!error} error={notice}
  items={error||!['UNAPPROVED','ALL'].includes(status)?[]:rows.map(row=>({id:row.id,date:row.createdAt,label:t[row.operation],content:renderRow(row)}))}/>;
 return <Stack spacing={2}>{emptyLabel&&!rows.length&&!error&&<Typography color="text.secondary">{emptyLabel}</Typography>}{notice}{rows.map(renderRow)}</Stack>;
}
