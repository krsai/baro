import ApprovalReasonField,{needsApprovalReason,approvalSelectionWithReason} from '../../../components/ApprovalReasonField';
import React,{useEffect,useRef,useState} from 'react';
import {Button,DialogActions,DialogContent,Stack,TextField,Typography} from '@mui/material';
import Dialog from '../../../components/AppDialog';
import {ApprovalDialogTitle} from '../../../components/ApprovalDialogLayout';
import ApprovalStageFlow from '../../../components/ApprovalStageFlow';
import CustomDatePicker from '../../../components/CustomDatePicker';
import NumericTextField from '../../../components/NumericTextField';
import SaveButton from '../../../components/SaveButton';
import AppNotice from '../../../components/AppNotice';
import {useAuth} from '../../../context/AuthContext';
import {useLanguage} from '../../../context/LanguageContext';
import {useAppActions} from '../../../context/AppContext';
import {usePageDialogs} from '../../../components/PageDialogProvider';
import {requestJSON,buildQueryString} from '../../../utils/apiClient';
import {isDefinitiveRequestError} from '../../../utils/requestFailure.mjs';
import {explainUserNotice} from '../../../utils/userNotice';
import {emitWorkspaceDataChanged} from '../../../utils/workspaceDataEvents';
import {inventoryApprovalText,inventoryApprovalError} from '../../../constants/inventoryApproval';
import {materialUnitLabel,materialItemName,materialItemText} from '../../../constants/materialItems';
import {inventoryEntryText} from '../../../constants/inventoryEntry';
import useUnsavedChanges from '../../../hooks/useUnsavedChanges';
import {windingSpecLabel,windingTotalMeters} from '../../../utils/materialWinding.mjs';

const magnitude=value=>String(value).replace(/^-/,'').replace(/(\.\d*?)0+$/,'$1').replace(/\.$/,'');

export default function InventoryUpdateDialog({row,onClose,onSaved}){
 const {activeOrgId:orgId}=useAuth(),{languageCode}=useLanguage(),{showNotification}=useAppActions(),dialogs=usePageDialogs();
 const t=inventoryApprovalText[languageCode]||inventoryApprovalText.en,m=materialItemText[languageCode]||materialItemText.en,e=inventoryEntryText[languageCode]||inventoryEntryText.en;
 const [date,setDate]=useState(row.date),[quantity,setQuantity]=useState(String(row.quantity).replace(/^-/,'')),[remark,setRemark]=useState(row.remark);
 const [preview,setPreview]=useState(null),[selection,setSelection]=useState({}),[error,setError]=useState(''),[busy,setBusy]=useState(false),[reload,setReload]=useState(0);
 const [requestReason,setRequestReason]=useState('');
 const pending=useRef(null),lock=useRef(false),live=useRef(true),locked=busy||Boolean(pending.current);
 useEffect(()=>{live.current=true;return()=>{live.current=false;};},[]);
 useEffect(()=>{let active=true;setPreview(null);setError('');requestJSON('/inventory-entry/approval-preview'+buildQueryString({orgId,operation:'UPDATE',selection:JSON.stringify(selection)}),{skipCache:true}).then(value=>{if(active)setPreview(value);}).catch(err=>{if(active)setError(explainUserNotice(err,inventoryApprovalError(err,t,m.failed),languageCode));});return()=>{active=false;};},[orgId,selection,reload,t,m.failed,languageCode]);
 const dirty=date!==row.date||magnitude(quantity)!==magnitude(row.quantity)||remark!==row.remark;
 useUnsavedChanges(dirty||locked);
 const close=async()=>{if(locked)return;if(!dirty||await dialogs.confirm('',{purpose:'discard'}))onClose();};
 const valid=/^\d{1,16}(\.\d{1,4})?$/.test(quantity)&&Number(quantity)>0&&date&&remark.length<=500;
 const save=async()=>{
  if(lock.current||!preview||!valid||preview.stages.some(stage=>!stage.employeeId))return;
  lock.current=true;setBusy(true);setError('');pending.current??={clientKey:crypto.randomUUID(),revision:row.revision,date,quantity:(Number(row.quantity)<0?'-':'')+quantity,remark,approvalRevision:preview.policy.revision,approvalSelection:approvalSelectionWithReason(preview,requestReason)};
  try{await requestJSON('/inventory-entry/'+row.id+'/update-request'+buildQueryString({orgId}),{method:'POST',body:JSON.stringify(pending.current)});if(!live.current)return;pending.current=null;emitWorkspaceDataChanged({orgId,topics:['inventory-movements','inventory-stock','inventory-approvals']});showNotification(preview.stages.length&&!preview.automatic?t.submitted:t.decided,'success');onSaved();}
  catch(err){if(live.current){if(isDefinitiveRequestError(err))pending.current=null;setError(explainUserNotice(err,inventoryApprovalError(err,t,m.failed),languageCode));}}
  finally{lock.current=false;if(live.current)setBusy(false);}
 };
 return <Dialog open fullWidth maxWidth="md" onClose={close}><ApprovalDialogTitle languageCode={languageCode} onOpenSource={close} disabled={locked}>{t.UPDATE}</ApprovalDialogTitle><DialogContent><Stack spacing={2}>
  <Typography>{[materialItemName(row.master,languageCode),row.userSnapshot?.name,row.quantity,materialUnitLabel(row.master.unit,row.attributes,languageCode)].filter(Boolean).join(' / ')}</Typography>
  {row.attributes?.winding&&<Typography variant="body2">{windingSpecLabel(row.attributes,materialItemName(row.master.unit,languageCode))} · {windingTotalMeters(row.attributes,quantity)} m</Typography>}
  <CustomDatePicker allowEmpty label={t.date} value={date} adapterLocale={languageCode} disabled={locked} onChange={(value,context)=>setDate(value?.isValid()&&!context?.validationError?value.format('YYYY-MM-DD'):'')}/>
  <NumericTextField label={t.quantity} value={quantity} disabled={locked} onChange={event=>setQuantity(event.target.value)}/>
  <TextField label={e.remark} value={remark} disabled={locked} onChange={event=>setRemark(event.target.value)} multiline minRows={2} slotProps={{htmlInput:{maxLength:500}}}/>
  {error&&<AppNotice severity="error" action={<Button disabled={busy} onClick={()=>pending.current?save():setReload(value=>value+1)}>{m.retry}</Button>}>{error}</AppNotice>}
  {needsApprovalReason(preview)&&<ApprovalReasonField languageCode={languageCode} value={requestReason} onChange={setRequestReason} disabled={locked}/>}
  {preview&&<ApprovalStageFlow drafter={preview.drafter} stages={preview.stages.map(stage=>({...stage,candidates:stage.candidates||[{id:stage.employeeId,name:stage.name}]}))} languageCode={languageCode} value={selection} disabled={locked} onChange={(key,id)=>setSelection(value=>({...value,[key+'EmployeeId']:id}))}/>}
 </Stack></DialogContent><DialogActions><Button disabled={locked} onClick={close}>{t.cancel}</Button><SaveButton loading={busy} disabled={needsApprovalReason(preview)&&!requestReason.trim()||!preview||!valid||!dirty||preview.stages.some(stage=>!stage.employeeId)||!!error&&!pending.current} onClick={save}>{pending.current?m.retry:t.submit}</SaveButton></DialogActions></Dialog>;
}
