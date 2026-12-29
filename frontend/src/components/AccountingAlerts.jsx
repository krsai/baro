import {useDashboardWidgetPresence} from './DashboardWidgetPresence';
import {explainUserNotice} from '../utils/userNotice';
import {accountingReviewText} from '../constants/accountingReview';
import {useAppActions} from '../context/AppContext';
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
 const reviewText=accountingReviewText[languageCode]||accountingReviewText.en,actions=useAppActions(),navigate=onNavigate||actions.navigateToPath;
 const [sourceReady,setSourceReady]=useState(false);
 const liveOrg=useRef(orgId);liveOrg.current=orgId;
 useEffect(()=>()=>{liveOrg.current=null;},[]);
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
    const result=await requestJSON('/dashboard/accounting-alerts'+buildQueryString({orgId,page,kinds,status:'OPEN',group:'document'}),{skipCache:true,skipGlobalLoading:true,signal:controller.signal});
    if(live){if(page&&!result.rows.length&&page*10>=result.total)setPage(0);else setData(result);setError('');}
   }catch(error){if(live&&error.name!=='AbortError'){if(error.status===403)setData(null);setError(explainUserNotice(error, text.failed, languageCode));}}
   finally{pending=false;if(live)setLoading(false);}
  };
  void load();

  return()=>{live=false;controller.abort();};
 },[orgId,page,reload,kinds,text.failed],{active:active,blocked:detailOpen});
 useDashboardWidgetPresence(Boolean(error||data?.total>0||review));
 const openReview=row=>{if(acknowledging.current||row.pendingOperation)return;setReviewError(null);setSourceReady(false);setReview(row);};
 const closeReview=()=>{if(!acknowledging.current){setReview(null);setReviewError(null);}};
 const acknowledge=async row=>{
  if(!sourceReady||!row||acknowledging.current||row.pendingOperation||reviewError?.stale||review?.signature!==row.signature)return;
  acknowledging.current=true;setBusy(true);setReviewError(null);
  try{
   await requestJSON('/dashboard/accounting-alerts/acknowledge'+buildQueryString({orgId}),{method:'POST',body:JSON.stringify({...(row.findings?{signatures:row.findings.map(item=>item.signature),path:row.path}:{signature:row.signature}),decision:'NO_ISSUE'})});
   if(liveOrg.current!==orgId)return;
   setData(current=>current?{...current,rows:current.rows.filter(item=>item.signature!==row.signature),total:Math.max(0,current.total-1)}:current);
   setReview(null);
   emitWorkspaceDataChanged({orgId,source:'accounting-alerts',topics:['accounting-alerts']});
  }catch(error){
   if(liveOrg.current!==orgId)return;
   setReviewError({stale:error.status===409,pending:error.message==='ACCOUNTING_ALERT_PENDING'});
   if(error.status===409)setReload(value=>value+1);
  }finally{acknowledging.current=false;if(liveOrg.current===orgId)setBusy(false);}
 };
 if(!kinds)return null;
 return <Stack spacing={1} data-testid="accounting-alerts">
  {error&&<Alert severity="error" action={<Button onClick={()=>setReload(value=>value+1)}>{text.retry}</Button>}>{error}</Alert>}
  {loading&&!data&&<CircularProgress size={20}/>}
  {showEmpty&&data?.total===0&&!error&&<Typography color="text.secondary">{text.empty}</Typography>}
  {data?.rows.filter(row=>kinds.split(',').includes(row.kind)).map(row=><Box key={row.signature} data-accounting-alert={row.kind} sx={{position:'relative'}}>
   <DashboardAlertItem reviewKey={row.signature} initiallyConfirmed={row.confirmed} disabled={busy||Boolean(row.pendingOperation)} languageCode={languageCode} showConfirm={false} title={accountingAlertTitle(row,languageCode)} detail={[row.date,...ledgerReferenceRows(row,languageCode).map(([label,value])=>label+': '+value),row.partyName,...(row.findings||[row]).map(item=>[item.lineNumber?'#'+item.lineNumber:null,item.code,item.description].filter(Boolean).join(' ? ')),...(row.kind==='UNCODED_LEDGER'?[text[row.actualDirection],formatLedgerMoney(row.amount,row.currencyCode)]:[]),row.kind==='EXPENSE_PAYMENT_DIFFERENCE'?[text.expenseExpected+': '+formatLedgerMoney(row.comparison.expected,row.comparison.currency),text.paymentActual+': '+formatLedgerMoney(row.comparison.actual,row.comparison.currency),row.comparison.reason].join(' ? '):row.kind==='DIRECTION'?text.expected+': '+text[row.expectedDirection]+' · '+text.actual+': '+text[row.actualDirection]:null].filter(Boolean).join(' · ')} confirmLabel={row.pendingOperation?pendingText:reviewText.review} onReview={()=>openReview(row)} onClick={row.pendingOperation?undefined:()=>openReview(row)} actions={<Button size="small" disabled={busy||Boolean(row.pendingOperation)} onClick={()=>openReview(row)}>{row.pendingOperation?pendingText:reviewText.review}</Button>}/>
  </Box>)}
  {!!data?.total&&data.total>10&&<ListPagination label={({ko:'\uD68C\uACC4 \uC54C\uB9BC',en:'Accounting Alerts',vi:'Th\u00F4ng B\u00E1o K\u1EBF To\u00E1n'}[languageCode]||'Accounting Alerts')} languageCode={languageCode} onPrevious={()=>setPage(value=>value-1)} onNext={()=>setPage(value=>value+1)} previousDisabled={!page||loading||busy} nextDisabled={(page+1)*10>=data.total||loading||busy}></ListPagination>}
  <Dialog languageCode={languageCode} closeDisabled={busy} open={Boolean(review)} onClose={closeReview} fullWidth maxWidth="lg" aria-labelledby="accounting-alert-review-title">
   <ApprovalDialogTitle titleProps={{id:"accounting-alert-review-title"}} languageCode={languageCode} sourcePath={review?.path} onNavigate={onNavigate} onClose={closeReview} disabled={busy}>{accountingAlertTitle(review,languageCode)}</ApprovalDialogTitle>
   <DialogContent><Stack spacing={2}>
    {reviewError&&<Alert severity="error" action={reviewError.stale?<Button disabled={busy} onClick={()=>{closeReview();setReload(value=>value+1);}}>{text.refreshAlert}</Button>:undefined}>{reviewError.pending?pendingText:reviewError.stale?text.stale:text.failed}</Alert>}
    {(review?.findings||[review]).filter(Boolean).map(finding=><ApprovalSection key={finding.signature}>{review?.findings?.some(item=>item.kind!==review.kind)&&<Typography fontWeight={600}>{text[finding.kind]}</Typography>}<DashboardFacts columns={3} items={[[text.date,finding?.date],...(finding?.lineNumber?[['#',finding.lineNumber]]:[]),...ledgerReferenceRows(finding,languageCode),[text.party,finding?.partyName],...(finding.kind==='RETIRED_EMPLOYEE'?[[text.leftAt,finding.leftAt||text.unknownDate]]:[]),[text.code,finding?.code],[text.description,finding?.description],...(finding?.kind==='UNCODED_LEDGER'?[[text.actual,text[finding.actualDirection]],[text.amount,formatLedgerMoney(finding.amount,finding.currencyCode),true]]:[]),...(finding?.kind==='EXPENSE_PAYMENT_DIFFERENCE'?[[text.expenseExpected,formatLedgerMoney(finding.comparison.expected,finding.comparison.currency),true],[text.paymentActual,formatLedgerMoney(finding.comparison.actual,finding.comparison.currency),true],[text.reason,finding.comparison.reason]]:[]),...(finding?.kind==='DIRECTION'?[[text.expected,text[finding.expectedDirection]],[text.actual,text[finding.actualDirection]]]:[])]}/>
    </ApprovalSection>)}
    <Typography variant="caption" color="text.secondary">{reviewText.hint}</Typography>
    <Typography variant="caption" color="text.secondary">{reviewText.highlightHint}</Typography>
    {review&&<AccountingAlertSource onReady={()=>setSourceReady(true)} key={orgId+":"+review.signature} row={review} orgId={orgId} languageCode={languageCode}/>}
   </Stack></DialogContent>
   <DialogActions><Button disabled={busy||!navigate} onClick={async()=>{if(actions.confirmDiscardUnsavedChanges&&!await actions.confirmDiscardUnsavedChanges())return;const path=review.path;closeReview();navigate(path,{skipUnsavedChangesCheck:true});}}>{reviewText.edit}</Button><Button variant="contained" disabled={busy||!sourceReady||Boolean(reviewError?.stale)} onClick={()=>acknowledge(review)}>{busy?<CircularProgress size={18} color="inherit"/>:review?.findings?reviewText.batchNoIssue:reviewText.noIssue}</Button></DialogActions>
  </Dialog>
 </Stack>;
}
