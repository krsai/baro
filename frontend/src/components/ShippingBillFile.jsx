import React,{useEffect,useState} from 'react';
import {Box,Button,CircularProgress,Stack} from '@mui/material';
import {requestJSON,buildQueryString} from '../utils/apiClient';
import AppNotice from './AppNotice';
import {shippingDocumentEntryText} from '../constants/shippingDocumentEntry';

export default function ShippingBillFile({jobId,orgId,importId,languageCode}){
 const t=shippingDocumentEntryText[languageCode]||shippingDocumentEntryText.en;
 const [source,setSource]=useState(null),[error,setError]=useState(false),[retry,setRetry]=useState(0);
 useEffect(()=>{let active=true,url;setSource(null);setError(false);
  requestJSON('/freight/transport-jobs/'+jobId+'/bl-imports/'+encodeURIComponent(importId)+buildQueryString({orgId}),{skipCache:true}).then(value=>{
   if(!active)return;const bytes=Uint8Array.from(atob(value.base64),char=>char.charCodeAt(0));url=URL.createObjectURL(new Blob([bytes],{type:value.mime}));setSource({url,mime:value.mime});
  }).catch(()=>{if(active)setError(true);});
  return()=>{active=false;if(url)URL.revokeObjectURL(url);};
 },[jobId,orgId,importId,retry]);
 if(error)return <AppNotice severity="error" action={<Button onClick={()=>setRetry(n=>n+1)}>{t.retry}</Button>}>{t.failedLoad}</AppNotice>;
 if(!source)return <CircularProgress size={24}/>;
 return <Stack spacing={1}><Button component="a" href={source.url} target="_blank" rel="noopener noreferrer">{t.original}</Button>{source.mime.startsWith('image/')?<Box component="img" src={source.url} alt={t.original} sx={{maxWidth:'100%',objectFit:'contain'}}/>:<Box component="iframe" title={t.original} src={source.url} sx={{width:'100%',height:'75vh',border:0}}/>}</Stack>;
}
