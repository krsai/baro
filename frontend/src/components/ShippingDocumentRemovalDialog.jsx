import React,{useEffect,useRef,useState} from 'react';
import {Button,DialogTitle,DialogContent,DialogActions,Table,TableHead,TableBody,TableRow,TableCell,TableContainer} from '@mui/material';
import AppDialog from './AppDialog';
import AppNotice from './AppNotice';
import DeleteActionButton from './DeleteActionButton';
import {usePageDialogs} from './PageDialogProvider';
import {requestJSON,buildQueryString} from '../utils/apiClient';
import {isDefinitiveRequestError} from '../utils/requestFailure.mjs';
import useUnsavedChanges from '../hooks/useUnsavedChanges';
import {shippingDocumentEntryText} from '../constants/shippingDocumentEntry';
export default function ShippingDocumentRemovalDialog({jobId,orgId,languageCode,records,disabled,onClose,onChanged,onStateChange}){
 const t=shippingDocumentEntryText[languageCode]||shippingDocumentEntryText.en,dialogs=usePageDialogs();
 const [rows,setRows]=useState(records),[busy,setBusy]=useState(false),[uncertain,setUncertain]=useState(false),[error,setError]=useState(false),pending=useRef(null),lock=useRef(false),live=useRef(true);
 useUnsavedChanges(busy||uncertain);
 useEffect(()=>{live.current=true;return()=>{live.current=false;};},[]);
 useEffect(()=>{onStateChange?.({busy,uncertain});return()=>onStateChange?.({busy:false,uncertain:false});},[busy,uncertain,onStateChange]);
 const remove=async row=>{
  if(lock.current||disabled&&!uncertain||!pending.current&&!await dialogs.confirm(t.removeConfirm))return;
  pending.current=pending.current||row;lock.current=true;setBusy(true);setError(false);
  try{const value=pending.current;await requestJSON('/freight/transport-jobs/'+jobId+(value.sourceKind==='IMPORT'?'/bl-imports/':'/documents/')+encodeURIComponent(value.id)+buildQueryString({orgId}),{method:'DELETE',body:'{}'});pending.current=null;if(live.current){setRows(old=>old.filter(item=>item.id!==value.id||item.sourceKind!==value.sourceKind));setUncertain(false);onChanged?.();}}
  catch(error){if(live.current){const unknown=!isDefinitiveRequestError(error);setUncertain(unknown);setError(true);if(!unknown)pending.current=null;}}
  finally{lock.current=false;if(live.current)setBusy(false);}
 };
 return <AppDialog open fullWidth maxWidth="md" onClose={()=>{if(!busy&&!uncertain)onClose();}}><DialogTitle>{t.files}</DialogTitle><DialogContent>{error&&<AppNotice severity="error" action={uncertain&&<Button disabled={busy} onClick={()=>remove(pending.current)}>{t.retry}</Button>}>{t.failedLoad}</AppNotice>}<TableContainer><Table size="small"><TableHead><TableRow><TableCell>{t.document}</TableCell><TableCell align="right">{t.actions}</TableCell></TableRow></TableHead><TableBody>{rows.map(row=><TableRow key={row.sourceKind+row.id}><TableCell sx={{overflowWrap:'anywhere'}}>{row.fileName||row.number}</TableCell><TableCell align="right"><DeleteActionButton aria-label={t.remove+' · '+(row.fileName||row.number)} disabled={busy||uncertain||disabled} onClick={()=>remove(row)}/></TableCell></TableRow>)}{!rows.length&&<TableRow><TableCell colSpan={2}>{t.noFiles}</TableCell></TableRow>}</TableBody></Table></TableContainer></DialogContent><DialogActions><Button disabled={busy||uncertain} onClick={onClose}>{t.close}</Button></DialogActions></AppDialog>;
}
