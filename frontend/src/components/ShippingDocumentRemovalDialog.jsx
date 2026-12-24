import {TableActionsCell,TableActionsHeader} from './TableActions';
import React,{useEffect,useRef,useState} from 'react';
import {Button,DialogTitle,DialogContent,DialogActions,Table,TableHead,TableBody,TableRow,TableCell,TableContainer,Typography} from '@mui/material';
import TableStatusRow from './TableStatusRow';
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
 const single=records.length===1,started=useRef(false);
 useUnsavedChanges(busy||uncertain);
 useEffect(()=>{live.current=true;return()=>{live.current=false;};},[]);
 useEffect(()=>{onStateChange?.({busy,uncertain});return()=>onStateChange?.({busy:false,uncertain:false});},[busy,uncertain,onStateChange]);
 const remove=async row=>{
  if(lock.current||disabled&&!uncertain)return;
  if(!pending.current&&!await dialogs.confirm((row.fileName||row.number)+'\n\n'+t.removeConfirm)){if(single&&live.current)onClose();return;}
  if(!live.current)return;
  pending.current=pending.current||row;lock.current=true;setBusy(true);setError(false);
  try{const value=pending.current;await requestJSON('/freight/transport-jobs/'+jobId+(value.sourceKind==='IMPORT'?'/bl-imports/':'/documents/')+encodeURIComponent(value.id)+buildQueryString({orgId}),{method:'DELETE',body:'{}'});pending.current=null;if(live.current){setRows(old=>old.filter(item=>item.id!==value.id||item.sourceKind!==value.sourceKind));setUncertain(false);onChanged?.();if(single)onClose();}}
  catch(error){if(live.current){const unknown=!isDefinitiveRequestError(error);setUncertain(unknown);setError(true);if(!unknown)pending.current=null;}}
  finally{lock.current=false;if(live.current)setBusy(false);}
 };
 useEffect(()=>{if(single&&!disabled&&!started.current){started.current=true;void remove(records[0]);}},[single,disabled]);
 if(single)return error?<AppDialog open fullWidth maxWidth="sm" onClose={()=>{if(!busy&&!uncertain)onClose();}}><DialogTitle>{t.remove}</DialogTitle><DialogContent><Typography sx={{overflowWrap:'anywhere'}}>{records[0].fileName||records[0].number}</Typography><AppNotice severity="error">{t.failedLoad}</AppNotice></DialogContent><DialogActions><Button disabled={busy||uncertain} onClick={onClose}>{t.close}</Button><Button variant="contained" disabled={busy} onClick={()=>remove(pending.current||records[0])}>{t.retry}</Button></DialogActions></AppDialog>:null;
 return <AppDialog open fullWidth maxWidth="md" onClose={()=>{if(!busy&&!uncertain)onClose();}}><DialogTitle>{t.files}</DialogTitle><DialogContent>{error&&<AppNotice severity="error" action={uncertain&&<Button disabled={busy} onClick={()=>remove(pending.current)}>{t.retry}</Button>}>{t.failedLoad}</AppNotice>}<TableContainer><Table data-table-kind="records" size="small"><TableHead><TableRow><TableCell>{t.document}</TableCell><TableActionsHeader languageCode={languageCode}/></TableRow></TableHead><TableBody>{rows.map(row=><TableRow key={row.sourceKind+row.id}><TableCell sx={{overflowWrap:'anywhere'}}>{row.fileName||row.number}</TableCell><TableActionsCell languageCode={languageCode} showOpen={false}><DeleteActionButton aria-label={t.remove+' · '+(row.fileName||row.number)} disabled={busy||uncertain||disabled} onClick={()=>remove(row)}/></TableActionsCell></TableRow>)}{!rows.length&&<TableStatusRow languageCode={languageCode} colSpan={2} message={t.noFiles}/>}</TableBody></Table></TableContainer></DialogContent><DialogActions><Button disabled={busy||uncertain} onClick={onClose}>{t.close}</Button></DialogActions></AppDialog>;
}
