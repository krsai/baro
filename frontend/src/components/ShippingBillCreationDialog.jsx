import React,{useEffect,useRef,useState} from 'react';
import {Button,DialogActions,DialogContent,DialogTitle,Stack} from '@mui/material';
import AppDialog from './AppDialog';
import BillImportDialog from './BillImportDialog';
import {shippingDocumentEntryText} from '../constants/shippingDocumentEntry';
import AppNotice from './AppNotice';
import useUnsavedChanges from '../hooks/useUnsavedChanges';
import {requestJSON,buildQueryString} from '../utils/apiClient';
import {isDefinitiveRequestError} from '../utils/requestFailure.mjs';

export default function ShippingBillCreationDialog(props){
 const {jobId,orgId,kind,masterId,languageCode,disabled,onManual,onClose,onChanged,onRegistered,onStateChange,initialMode}=props;
 if(initialMode==='AI')return <BillImportDialog jobId={jobId} orgId={orgId} kind={kind} masterId={masterId} languageCode={languageCode} disabled={disabled} startOpen hideTrigger autoRegister onClose={onClose} onChanged={onChanged} onApply={onManual} onRegistered={onRegistered} onStateChange={onStateChange}/>;
 return <BillUploadChooser {...props}/>;
}

function BillUploadChooser({jobId,orgId,kind,masterId,languageCode,disabled,onManual,onClose,onChanged,onUploaded,onStateChange}){
 const t=shippingDocumentEntryText[languageCode]||shippingDocumentEntryText.en;
 const [busy,setBusy]=useState(false),[uncertain,setUncertain]=useState(false),[error,setError]=useState('');
 const pending=useRef(null),lock=useRef(false),live=useRef(true);
 useUnsavedChanges(busy||uncertain);
 useEffect(()=>{live.current=true;return()=>{live.current=false;};},[]);
 useEffect(()=>{onStateChange?.({busy,uncertain});},[busy,uncertain,onStateChange]);
 const submit=async()=>{
  if(!pending.current||lock.current)return;lock.current=true;setBusy(true);setError('');
  try{await requestJSON('/freight/transport-jobs/'+jobId+'/bl-imports'+buildQueryString({orgId}),{method:'POST',body:JSON.stringify(pending.current)});pending.current=null;if(live.current){setUncertain(false);onChanged?.();onUploaded?.();}}
  catch(error){if(live.current){const unknown=!isDefinitiveRequestError(error);setUncertain(unknown);if(!unknown)pending.current=null;setError(t.uploadFailed);}}
  finally{lock.current=false;if(live.current)setBusy(false);}
 };
 const upload=async file=>{
  if(!file||busy||uncertain||disabled)return;
  if(file.size>6*1024*1024){setError(t.fileTooLarge);return;}
  setBusy(true);setError('');
  try{const content=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=reject;reader.readAsDataURL(file);});if(!live.current)return;
   pending.current={id:crypto.randomUUID(),kind,autoRegister:true,masterId:masterId||null,fileName:file.name,mime:file.type||(/\.txt$/i.test(file.name)?'text/plain':''),base64:String(content).split(',')[1]};await submit();
  }catch{if(live.current)setError(t.uploadFailed);}finally{if(live.current)setBusy(false);}
 };
 const blocked=disabled||busy||uncertain;
 return <AppDialog open fullWidth maxWidth="sm" onClose={()=>{if(!busy&&!uncertain)onClose();}}><DialogTitle>{kind==='MASTER'?'MBL':'HBL'} · {t.choose}</DialogTitle><DialogContent><Stack spacing={2}>
  <Button variant="outlined" disabled={blocked} onClick={onManual}>{t.manual}</Button>
  <Button component="label" variant="contained" disabled={blocked}>{t.ai}<input type="file" hidden accept="application/pdf,image/png,image/jpeg,text/plain" onChange={event=>{const file=event.target.files?.[0];event.target.value='';void upload(file);}}/></Button>
  {error&&<AppNotice severity="error" action={uncertain&&<Button disabled={busy} onClick={submit}>{t.retry}</Button>}>{error}</AppNotice>}
 </Stack></DialogContent><DialogActions><Button disabled={busy||uncertain} onClick={onClose}>{t.close}</Button></DialogActions></AppDialog>;
}
