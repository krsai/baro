import React,{useEffect,useState} from 'react';
import {Box,Button,CircularProgress} from '@mui/material';
import {requestJSON,buildQueryString} from '../utils/apiClient';
import {shippingDocumentEntryText} from '../constants/shippingDocumentEntry';

export default function ShippingBillFile({jobId,orgId,importId,languageCode}){
 const t=shippingDocumentEntryText[languageCode]||shippingDocumentEntryText.en;
 const [source,setSource]=useState(null),[error,setError]=useState(false),[retry,setRetry]=useState(0);
 useEffect(()=>{let active=true,url;setSource(null);setError(false);
  requestJSON('/freight/transport-jobs/'+jobId+'/bl-imports/'+encodeURIComponent(importId)+buildQueryString({orgId}),{skipCache:true}).then(value=>{
   if(!active)return;const bytes=Uint8Array.from(atob(value.base64),char=>char.charCodeAt(0));url=URL.createObjectURL(new Blob([bytes],{type:value.mime}));setSource({url,mime:value.mime,name:value.fileName,original:value.originalFileName});
  }).catch(()=>{if(active)setError(true);});
  return()=>{active=false;if(url)URL.revokeObjectURL(url);};
 },[jobId,orgId,importId,retry]);
 if(error)return <Box role="status" sx={{color:'text.secondary'}}>
  {languageCode==='ko'?'원본 파일을 열지 못했습니다.':languageCode==='vi'?'Không thể mở tệp gốc.':'Could not open the original file.'}
  <Button size="small" onClick={()=>setRetry(n=>n+1)}>{t.retry}</Button>
 </Box>;
 if(!source)return <CircularProgress size={24}/>;
 const download=<Button href={source.url} download={source.name||true} title={source.original}>{source.name||t.original}</Button>;
 if(source.mime.startsWith('application/vnd.'))return download;
 return <>{download}{source.mime.startsWith('image/')?<Box component="img" src={source.url} alt={t.original} sx={{maxWidth:'100%',objectFit:'contain'}}/>:<Box component="iframe" title={t.original} src={source.url} sx={{width:'100%',height:'75vh',border:0}}/>}</>;
}
