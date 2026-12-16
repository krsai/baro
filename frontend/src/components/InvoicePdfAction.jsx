import {localWarning} from '../utils/warningDetails.mjs';
import React,{useEffect,useRef,useState} from 'react';
import {Button,CircularProgress,Stack} from '@mui/material';
import AppNotice from './AppNotice';
import InvoicePdfIcon from './InvoicePdfIcon';
import {requestJSON,buildQueryString} from '../utils/apiClient';
import {buildIssuedInvoicePdfBlob,showInvoicePdf} from '../utils/issuedInvoicePdf';
import {invoiceDetailText} from '../constants/invoiceDetail';
import {invoiceUi} from '../constants/invoiceUi';

// Print only the server's issued snapshot, including when an editor has a draft.
export default function InvoicePdfAction({orgId,invoiceId,languageCode,disabled=false}){
 const t=invoiceDetailText[languageCode]||invoiceDetailText.en,u=invoiceUi[languageCode]||invoiceUi.en;
 const [busy,setBusy]=useState(false),[error,setError]=useState(false),lock=useRef(false),live=useRef(true),scope=useRef(null);
 const [noticeErrorCause,setNoticeErrorCause]=useState(null);
 const key=String(orgId)+':'+String(invoiceId);
 if(scope.current?.key!==key)scope.current={key};
 useEffect(()=>{live.current=true;return()=>{live.current=false;};},[]);
 useEffect(()=>{lock.current=false;setBusy(false);(setNoticeErrorCause(null), setError(false));},[key]);
 const print=async event=>{
  event.stopPropagation();
  if(disabled||lock.current||!orgId||!invoiceId||event.detail>1)return;
  const popup=window.open('','_blank');
  if(!popup){(setNoticeErrorCause(null), setError(true));return;}
  popup.opener=null;popup.document.title='PDF';
  popup.document.body.textContent=({ko:'PDF를 준비하고 있습니다…',en:'Preparing PDF…',vi:'Đang tạo PDF…'}[languageCode]||'Preparing PDF…');
  const started=scope.current,current=()=>live.current&&scope.current===started;
  lock.current=true;setBusy(true);(setNoticeErrorCause(null), setError(false));let timer;
  try{
   const invoice=await requestJSON('/invoices/issued/'+encodeURIComponent(invoiceId)+buildQueryString({orgId}),{skipCache:true});
   if(!current()){popup.close();return;}
   const blob=await Promise.race([buildIssuedInvoicePdfBlob(invoice,languageCode),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('PDF_TIMEOUT')),45000);})]);
   if(current())showInvoicePdf(popup,blob,invoice.invoiceNumber);else popup.close();
  }catch (noticeFailure){
   if(current()){(setNoticeErrorCause(noticeFailure), setError(true));if(!popup.closed)popup.document.body.textContent=u.failed;}else popup.close();
  }finally{clearTimeout(timer);if(current()){lock.current=false;setBusy(false);}}
 };
 return <Stack spacing={.5}><Button variant="outlined" disabled={disabled||busy||!invoiceId} onClick={print} onDoubleClick={event=>event.stopPropagation()} startIcon={busy?<CircularProgress size={16}/>:<InvoicePdfIcon/>}>{t.printPdf}</Button>{error&&<AppNotice cause={noticeErrorCause} languageCode={languageCode} severity="error">{noticeErrorCause?u.failed:localWarning('popup',languageCode)}</AppNotice>}</Stack>;
}
