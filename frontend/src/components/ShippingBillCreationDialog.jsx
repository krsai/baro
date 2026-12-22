import React,{useState} from 'react';
import {Button,DialogActions,DialogContent,DialogTitle,Stack,Typography} from '@mui/material';
import AppDialog from './AppDialog';
import BillImportDialog from './BillImportDialog';
import {shippingDocumentEntryText} from '../constants/shippingDocumentEntry';

export default function ShippingBillCreationDialog({jobId,orgId,kind,masterId,languageCode,disabled,onManual,onClose,onChanged,onRegistered,onStateChange,initialMode}){
 const t=shippingDocumentEntryText[languageCode]||shippingDocumentEntryText.en,[mode,setMode]=useState(initialMode==='AI'?'AI':null);
 if(mode==='AI')return <BillImportDialog jobId={jobId} orgId={orgId} kind={kind} masterId={masterId} languageCode={languageCode} disabled={disabled} startOpen hideTrigger autoRegister onClose={onClose} onChanged={onChanged} onApply={onManual} onRegistered={onRegistered} onStateChange={onStateChange}/>;
 return <AppDialog open fullWidth maxWidth="sm" onClose={onClose}><DialogTitle>{kind==='MASTER'?'MBL':'HBL'} · {t.choose}</DialogTitle><DialogContent><Stack spacing={2}>
  <Button variant="outlined" disabled={disabled} onClick={onManual}>{t.manual}</Button><Typography variant="body2" color="text.secondary">{t.manualHint}</Typography>
  <Button variant="contained" disabled={disabled} onClick={()=>setMode('AI')}>{t.ai}</Button><Typography variant="body2" color="text.secondary">{t.aiHint}</Typography>
 </Stack></DialogContent><DialogActions><Button disabled={disabled} onClick={onClose}>{t.close}</Button></DialogActions></AppDialog>;
}
