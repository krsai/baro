import AccountingAlertSource from './AccountingAlertSource';
import {ApprovalDialogTitle,ApprovalSection} from './ApprovalDialogLayout';
import {ledgerReferenceRows} from '../utils/ledgerReferences.mjs';
import Dialog from './DashboardDialog';
import {DashboardFacts} from './DashboardDetailSummary';
import ListPagination from './DashboardPagination';
import {formatLedgerMoney} from '../utils/bankLedgerMoney.mjs';
import useChangeDrivenEffect from '../hooks/useChangeDrivenEffect';
import {accountingPendingText} from '../utils/approvalCard';
import DashboardAlertItem from './DashboardAlertItem';
import React,{useEffect,useRef,useState} from 'react';
import {Box,Button,CircularProgress,DialogActions,DialogContent,Stack,Typography} from '@mui/material';
import Alert from "./AppNotice";
import {accountingAlertText,accountingAlertTitle} from '../constants/accountingAlerts';
import {requestJSON,buildQueryString} from '../utils/apiClient';
import {emitWorkspaceDataChanged,subscribeWorkspaceDataChanged} from '../utils/workspaceDataEvents';
import {useRequestScopeContext} from '../context/RequestScopeContext';

export default function AccountingAlerts({orgId,languageCode='ko',onNavigate,settings={},showEmpty=false,alertKinds}){
 const text=accountingAlertText[languageCode]||accountingAlertText.en,{active}=useRequestScopeContext();
 const pendingText=(accountingPendingText[languageCode]||accountingPendingText.en).pending;
 const kinds=alertKinds||[...(settings['accounting-retired']===false?[]:['RETIRED_EMPLOYEE']),...(settings['accounting-direction']===false?[]:['DIRECTION']),...(settings['accounting-partner']===false?[]:['PARTNER_INDUSTRY']),...['PARTNER_HANDLED_ITEM','PARTNER_HANDLED_SETTINGS']].join(',');
 const [review,setReview]=useState(null),[reviewError,setReviewError]=useState(null);
 const [data,setData]=useState(null),[page,setPage]=useState(0),[reload,setReload]=useState(0),[error,setError]=useState(''),[loading,setLoading]=useState(false),[busy,setBusy]=useState(false);
 const acknowledging=useRef(false),detailOpen=Boolean(review);
 useEffect(()=>subscribeWorkspaceDataChanged(event=>{if(Number(event.orgId)===Number(orgId)&&event.topics?.some(topic=>['change-approvals','bank-ledger','expense-requests','accounting-alerts','transaction-codes','accounting-codes','partner-classifications','business-partners'].includes(topic)))setReload(value=>value+1);}),[orgId]);
 useChangeDrivenEffect(()=>{
  if(!active||!kinds||detailOpen)return;
  let live=true,pending=false;const controller=new AbortController();
  const load=async()=>{
   if(!live||pending||document.visibilityState==='hidden')return;
   pending=true;setLoading(true);
   try{
    const result=await requestJSON('/dashboard/accounting-alerts'+buildQueryString({orgId,page,kinds,status:'ALL'}),{skipCache:true,skipGlobalLoading:true,signal:controller.signal});
    if(live){if(page&&!result.rows.length&&page*10>=result.total)setPage(0);else setData(result);setError('');}
   }catch(error){if(live&&error.name!=='AbortError'){if(error.status===403)setData(null);setError(text.failed);}}
   finally{pending=false;if(live)setLoading(false);}
  };
  void load();

  return()=>{live=false;controller.abort();};
 },[orgId,page,reload,kinds,text.failed],{active:active,blocked:detailOpen});
 const openReview=row=>{if(acknowledging.current||row.pendingOperation)return;setReviewError(null);setReview(row);};
 const closeReview=()=>{if(!acknowledging.current){setReview(null);setReviewError(null);}};
 const acknowledge=async row=>{
  if(!row||acknowledging.current||row.pendingOperation||reviewError?.stale||review?.signature!==row.signature)return;
  acknowledging.current=true;setBusy(true);setReviewError(null);
  try{
   await requestJSON('/dashboard/accounting-alerts/acknowledge'+buildQueryString({orgId}),{method:'POST',body:JSON.stringify({signature:row.signature})});
   setData(current=>current?{...current,rows:current.rows.filter(item=>item.signature!==row.signature),total:Math.max(0,current.total-1)}:current);
   setReview(null);
   emitWorkspaceDataChanged({orgId,source:'accounting-alerts',topics:['accounting-alerts']});
  }catch(error){
   setReviewError({stale:error.status===409,pending:error.message==='ACCOUNTING_ALERT_PENDING'});
   if(error.status===409)setReload(value=>value+1);
  }finally{acknowledging.current=false;setBusy(false);}
 };
 if(!kinds)return null;
 return <Stack spacing={1} data-testid="accounting-alerts">
  {error&&<Alert severity="error" action={<Button onClick={()=>setReload(value=>value+1)}>{text.retry}</Button>}>{error}</Alert>}
  {loading&&!data&&<CircularProgress size={20}/>}
  {showEmpty&&data?.total===0&&!error&&<Typography color="text.secondary">{text.empty}</Typography>}
  {data?.rows.filter(row=>kinds.split(',').includes(row.kind)).map(row=><Box key={row.signature} data-accounting-alert={row.kind} sx={{position:'relative'}}>
   <DashboardAlertItem reviewKey={row.signature} initiallyConfirmed={row.confirmed} disabled={busy||Boolean(row.pendingOperation)} languageCode={languageCode} showConfirm={false} title={accountingAlertTitle(row,languageCode)} detail={[row.date,...ledgerReferenceRows(row,languageCode).map(([label,value])=>label+': '+value),row.partyName,row.code,row.description,...(row.kind==='UNCODED_LEDGER'?[text[row.actualDirection],formatLedgerMoney(row.amount,row.currencyCode)]:[]),row.kind==='EXPENSE_PAYMENT_DIFFERENCE'?[text.expenseExpected+': '+formatLedgerMoney(row.comparison.expected,row.comparison.currency),text.paymentActual+': '+formatLedgerMoney(row.comparison.actual,row.comparison.currency),row.comparison.reason].join(' ? '):row.kind==='DIRECTION'?text.expected+': '+text[row.expectedDirection]+' · '+text.actual+': '+text[row.actualDirection]:null].filter(Boolean).join(' · ')} confirmLabel={row.pendingOperation?pendingText:text.confirm} onReview={()=>openReview(row)} onClick={row.pendingOperation?undefined:()=>openReview(row)} actions={<Button size="small" disabled={busy||Boolean(row.pendingOperation)} onClick={()=>openReview(row)}>{row.pendingOperation?pendingText:text.confirm}</Button>}/>
  </Box>)}
  {!!data?.total&&data.total>10&&<ListPagination label={({ko:'\uD68C\uACC4 \uC54C\uB9BC',en:'Accounting Alerts',vi:'Th\u00F4ng B\u00E1o K\u1EBF To\u00E1n'}[languageCode]||'Accounting Alerts')} languageCode={languageCode} onPrevious={()=>setPage(value=>value-1)} onNext={()=>setPage(value=>value+1)} previousDisabled={!page||loading||busy} nextDisabled={(page+1)*10>=data.total||loading||busy}></ListPagination>}
  <Dialog languageCode={languageCode} closeDisabled={busy} open={Boolean(review)} onClose={closeReview} fullWidth maxWidth="lg" aria-labelledby="accounting-alert-review-title">
   <ApprovalDialogTitle titleProps={{id:"accounting-alert-review-title"}} languageCode={languageCode} sourcePath={review?.path} onNavigate={onNavigate} onClose={closeReview} disabled={busy}>{accountingAlertTitle(review,languageCode)}</ApprovalDialogTitle>
   <DialogContent><Stack spacing={2}>
    {reviewError&&<Alert severity="error" action={reviewError.stale?<Button disabled={busy} onClick={()=>{closeReview();setReload(value=>value+1);}}>{text.refreshAlert}</Button>:undefined}>{reviewError.pending?pendingText:reviewError.stale?text.stale:text.failed}</Alert>}
    <ApprovalSection><DashboardFacts items={[[text.date,review?.date],...ledgerReferenceRows(review,languageCode),[text.party,review?.partyName],[text.code,review?.code],[text.description,review?.description],...(review?.kind==='UNCODED_LEDGER'?[[text.actual,text[review.actualDirection]],[text.amount,formatLedgerMoney(review.amount,review.currencyCode)]]:[]),...(review?.kind==='EXPENSE_PAYMENT_DIFFERENCE'?[[text.expenseExpected,formatLedgerMoney(review.comparison.expected,review.comparison.currency)],[text.paymentActual,formatLedgerMoney(review.comparison.actual,review.comparison.currency)],[text.reason,review.comparison.reason]]:[]),...(review?.kind==='DIRECTION'?[[text.expected,text[review.expectedDirection]],[text.actual,text[review.actualDirection]]]:[])]}/>

    <Typography variant="body2" color="text.secondary">{text.personalNote}</Typography></ApprovalSection>
    {review&&<AccountingAlertSource key={orgId+":"+review.signature} row={review} orgId={orgId} languageCode={languageCode}/>}
   </Stack></DialogContent>
   <DialogActions><Button variant="contained" disabled={busy||Boolean(reviewError?.stale)} onClick={()=>acknowledge(review)}>{busy?<CircularProgress size={18} color="inherit"/>:text.confirm}</Button></DialogActions>
  </Dialog>
 </Stack>;
}
