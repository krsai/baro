import {explainUserNotice} from '../utils/userNotice';
import React,{useEffect,useRef,useState} from 'react';
import {Box,Button,MenuItem,Stack,TextField,Typography} from '@mui/material';
import AppNotice from './AppNotice';
import DecimalAmountField from './DecimalAmountField';
import {requestJSON,buildQueryString} from '../utils/apiClient';
import {evidenceSplitText,evidenceSplitError} from '../constants/evidenceSplit';
export default function EvidenceSplitUsage({file,onChange,disabled,orgId,languageCode,onBusyChange}){
 const t=evidenceSplitText[languageCode]||evidenceSplitText.en;
 const [enabled,setEnabled]=useState(Boolean(file.sourceId)),[total,setTotal]=useState(''),[currency,setCurrency]=useState('KRW'),[source,setSource]=useState(null),[error,setError]=useState(''),[busy,setBusy]=useState(false),[retry,setRetry]=useState(0);
 const scope=String(orgId)+':'+file.path,live=useRef(scope),lock=useRef(false);live.current=scope;
 const busyCallback=useRef(onBusyChange);busyCallback.current=onBusyChange;
 useEffect(()=>()=>{live.current='';},[]);
 useEffect(()=>{busyCallback.current?.(busy);return()=>busyCallback.current?.(false);},[busy]);
 useEffect(()=>{
  setSource(null);setError('');if(!file.sourceId)return;let active=true;
  requestJSON('/evidence-sources/'+encodeURIComponent(file.sourceId)+buildQueryString({orgId}),{skipCache:true}).then(value=>{if(active)setSource(value);}).catch((noticeFailure)=>{if(active)setError(explainUserNotice(noticeFailure, t.failed, languageCode));});return()=>{active=false;};
 },[file.sourceId,orgId,retry]);
 const register=async()=>{
  if(disabled||lock.current)return;const started=live.current;lock.current=true;setBusy(true);setError('');
  try{const saved=await requestJSON('/evidence-sources'+buildQueryString({orgId}),{method:'POST',body:JSON.stringify({path:file.path,reference:file.reference,total,currency})});if(live.current===started){setSource(saved);onChange({...file,path:saved.path,reference:saved.reference,sourceId:saved.id,allocationAmount:saved.remaining});}}
  catch(e){if(live.current===started)setError(explainUserNotice(e, evidenceSplitError(e.message,languageCode)||t.failed, languageCode));}
  finally{lock.current=false;if(live.current===started)setBusy(false);}
 };
 if(!file.sourceId&&!onChange)return null;
 return <Box data-evidence-split sx={{gridColumn:'1 / -1'}}>
  {!file.sourceId&&!enabled?<Button disabled={disabled} onClick={()=>setEnabled(true)}>{t.split}</Button>:<Stack spacing={1}>
   {file.sourceId?<>
    {source&&<Stack direction="row" spacing={2} useFlexGap flexWrap="wrap">{[['total',source.total],['used',source.used],['remaining',source.remaining]].map(([key,value])=><Typography key={key} variant="body2">{t[key]}: {value} {source.currency}</Typography>)}</Stack>}
    <DecimalAmountField label={t.amount} value={file.allocationAmount||''} error={Boolean(onChange)&&(!/^\d{1,20}(\.\d{1,4})?$/.test(file.allocationAmount||'')||!/[1-9]/.test(file.allocationAmount||''))} decimalScale={4} maxIntegerDigits={20} disabled={disabled||busy||!onChange} onValueChange={allocationAmount=>onChange({...file,allocationAmount})}/>
   </>:<Stack direction="row" spacing={1} useFlexGap flexWrap="wrap">
    <TextField select label={t.currency} value={currency} disabled={disabled||busy} onChange={event=>setCurrency(event.target.value)}>{['KRW','VND','USD'].map(code=><MenuItem key={code} value={code}>{code}</MenuItem>)}</TextField>
    <DecimalAmountField label={t.total} value={total} disabled={disabled||busy} onValueChange={setTotal}/>
    <Button disabled={disabled||busy||!total||!file.path} onClick={register}>{t.register}</Button>
    <Button disabled={disabled||busy} onClick={()=>setEnabled(false)}>{t.cancel}</Button>
   </Stack>}
   {error&&<AppNotice severity="error" action={<Button disabled={busy||disabled} onClick={()=>file.sourceId?setRetry(v=>v+1):register()}>{t.retry}</Button>}>{error}</AppNotice>}
  </Stack>}
 </Box>;
}
