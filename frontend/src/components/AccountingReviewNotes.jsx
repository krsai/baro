import React,{useEffect,useState} from 'react';
import {Button,Stack,Typography} from '@mui/material';
import {requestJSON,buildQueryString} from '../utils/apiClient';
import {accountingReviewText} from '../constants/accountingReview';
import {accountingAlertText} from '../constants/accountingAlerts';
import {subscribeWorkspaceDataChanged} from '../utils/workspaceDataEvents';

// Read-only review annotations, separate from saved financial remarks/snapshots.
export default function AccountingReviewNotes({orgId,path,languageCode}){
 const t=accountingReviewText[languageCode]||accountingReviewText.en,alerts=accountingAlertText[languageCode]||accountingAlertText.en;
 const [result,setResult]=useState(null),[retry,setRetry]=useState(0),scope=String(orgId)+':'+path;
 useEffect(()=>subscribeWorkspaceDataChanged(event=>{if(Number(event.orgId)===Number(orgId)&&event.topics?.includes('accounting-alerts'))setRetry(value=>value+1);}),[orgId]);
 useEffect(()=>{
  if(!orgId||!path)return;
  let live=true;const controller=new AbortController();setResult(null);
  requestJSON('/dashboard/accounting-alerts/reviews'+buildQueryString({orgId,path}),{skipCache:true,signal:controller.signal}).then(value=>{if(live)setResult({scope,reviews:value.reviews||[]});}).catch(error=>{if(live&&error.name!=='AbortError')setResult({scope,reviews:[],error:![403,404].includes(error.status)});});
  return()=>{live=false;controller.abort();};
 },[scope,retry]);
 if(result?.scope!==scope||!result.error&&!result.reviews.length)return null;
 return <Stack data-accounting-review-notes spacing={.5} sx={{minWidth:0}}>
  <Typography variant="caption" color="text.secondary">{t.history}</Typography>
  {result.error?<Typography variant="caption" role="alert">{t.failed} <Button size="small" onClick={()=>setRetry(value=>value+1)}>{t.retry}</Button></Typography>:result.reviews.map(review=><Stack key={review.signature+':'+review.actorId} data-accounting-review-record spacing={.25} sx={{whiteSpace:'pre-wrap',overflowWrap:'anywhere'}}>
   <Typography variant="body2">{t.detected}: {[alerts[review.kind]||review.kind,review.code,review.description,review.finding?.partyName,review.finding?.expectedDirection&&`${alerts.expected}: ${alerts[review.finding.expectedDirection]||review.finding.expectedDirection}`,review.finding?.actualDirection&&`${alerts.actual}: ${alerts[review.finding.actualDirection]||review.finding.actualDirection}`,review.finding?.comparison&&`${alerts.expenseExpected}: ${review.finding.comparison.expected} ${review.finding.comparison.currency} / ${alerts.paymentActual}: ${review.finding.comparison.actual} ${review.finding.comparison.currency}`].filter(Boolean).join(' \u00b7 ')}</Typography>
   <Typography variant="body2">{[t.note,review.actorName,new Date(review.reviewedAt).toLocaleString(languageCode==='ko'?'ko-KR':languageCode==='vi'?'vi-VN':'en-GB',{timeZone:'Asia/Ho_Chi_Minh'})].filter(Boolean).join(' \u00b7 ')}</Typography>
  </Stack>)}
 </Stack>;
}
