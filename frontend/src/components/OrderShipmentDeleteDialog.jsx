import React,{useRef,useState} from 'react';
import {Button,DialogActions,DialogContent,DialogTitle,TextField,Typography} from '@mui/material';
import Dialog from './AppDialog';
import Alert from './AppNotice';
import SaveButton from './SaveButton';
import {requestJSON,buildQueryString} from '../utils/apiClient';
import {isDefinitiveRequestError} from '../utils/requestFailure.mjs';
import {shipmentEditingText} from '../constants/shipmentEditing';
import {orderFinalSettlementText} from '../constants/orderFinalSettlement';
import useUnsavedChanges from '../hooks/useUnsavedChanges';

export default function OrderShipmentDeleteDialog({orgId,shipment,languageCode,onClose,onDeleted,active=true}){
 const t=shipmentEditingText[languageCode]||shipmentEditingText.en,finalText=orderFinalSettlementText[languageCode]||orderFinalSettlementText.en;
 const [reason,setReason]=useState(''),[busy,setBusy]=useState(false),[uncertain,setUncertain]=useState(false),[error,setError]=useState('');
 const pending=useRef(null),lock=useRef(false),live=useRef(true);
 useUnsavedChanges(Boolean(reason)||busy||uncertain);
 React.useEffect(()=>{live.current=true;return()=>{live.current=false;};},[]);
 const submit=async()=>{
  if(lock.current||!reason.trim())return;
  pending.current=pending.current||{version:shipment.version,reason:reason.trim()};lock.current=true;setBusy(true);setError('');
  try{await requestJSON('/orders/'+shipment.workOrderId+'/shipments/'+shipment.id+'/cancel'+buildQueryString({orgId}),{method:'POST',body:JSON.stringify(pending.current)});if(live.current)onDeleted();}
  catch(e){if(live.current){const unknown=!isDefinitiveRequestError(e);setUncertain(unknown);if(!unknown)pending.current=null;setError(unknown?t.uncertain:String(e.message).includes('SHIPPING_FINAL_INVOICE_LINKED')?finalText.linked:t.failed);}}
  finally{lock.current=false;if(live.current)setBusy(false);}
 };
 return <Dialog open={active} onClose={()=>{if(!busy&&!uncertain)onClose();}} fullWidth maxWidth="sm"><DialogTitle>{t.removeTitle}</DialogTitle><DialogContent>
  <Typography sx={{mb:2}}>{t.removeHint}</Typography>{error&&<Alert severity="error">{error}</Alert>}
  <TextField fullWidth required label={t.removeReason} value={reason} disabled={busy||uncertain} onChange={event=>setReason(event.target.value)} inputProps={{maxLength:1000}}/>
 </DialogContent><DialogActions><Button disabled={busy||uncertain} onClick={onClose}>{t.cancel}</Button><SaveButton loading={busy} disabled={!reason.trim()} onClick={submit}>{uncertain?t.retry:t.confirm}</SaveButton></DialogActions></Dialog>;
}
