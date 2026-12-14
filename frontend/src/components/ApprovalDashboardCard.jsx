import {approvalProgressText,approvalProgressDetail} from '../constants/approvalProgress';
import useChangeDrivenEffect from '../hooks/useChangeDrivenEffect';
import {approvalCardTitle,approvalCardDetail} from '../utils/approvalCard';
import DashboardFilter from './DashboardFilter';
import {useRequestScopeContext} from '../context/RequestScopeContext';
import ApprovalReviewDialog from './ApprovalReviewDialog';
import React,{useEffect,useRef,useState} from 'react';
import {Button,CircularProgress,Paper,Stack,Typography} from '@mui/material';
import ListPagination from './ListPagination';
import Alert from "./AppNotice";
import DashboardAlertItem from './DashboardAlertItem';
import DashboardWidgetSettings from './DashboardWidgetSettings';
import {requestJSON,buildQueryString} from '../utils/apiClient';
import {subscribeWorkspaceDataChanged} from '../utils/workspaceDataEvents';
import {approvalWorkflowText,approvalOverviewStatus} from '../constants/approvalWorkflow';
import {expenseApprovalActionsText} from '../constants/expenseApprovalActions';
import {dashboardWidgetPaperSx,dashboardWidgetTitleSx,dashboardCardText} from './dashboardWidgetStyles';
export default function ApprovalDashboardCard({orgId,languageCode,onNavigate}){
 const {active}=useRequestScopeContext(),lastAttempt=useRef(0);
 const t=approvalWorkflowText[languageCode]||approvalWorkflowText.en,a=expenseApprovalActionsText[languageCode]||expenseApprovalActionsText.en;
 const [status,setStatus]=useState('UNAPPROVED'),[page,setPage]=useState(0),[pageSize]=useState(10),[result,setResult]=useState(null),[loading,setLoading]=useState(false),[error,setError]=useState(false),[reload,setReload]=useState(0),[selected,setSelected]=useState(null);
 const [noticeErrorCause,setNoticeErrorCause]=useState(null);
 const scope=JSON.stringify({orgId,status,page,pageSize,...(status==='UNAPPROVED'?{includeRejected:'1'}:{})}),data=result?.scope===scope?result.data:{rows:[],total:0};
 useEffect(()=>{setPage(0);setResult(null);setSelected(null);},[orgId]);
 useEffect(()=>subscribeWorkspaceDataChanged(event=>{if(Number(event.orgId)===Number(orgId)&&event.topics?.some(topic=>['expense-approvals','change-approvals','bank-ledger'].includes(topic)))setReload(n=>n+1);}),[orgId]);
 useChangeDrivenEffect(()=>{if(!orgId||!active||selected)return;lastAttempt.current=Date.now();let alive=true;const controller=new AbortController();setLoading(true);(setNoticeErrorCause(null), setError(false));requestJSON('/approval-reviews'+buildQueryString(JSON.parse(scope)),{skipCache:true,skipGlobalLoading:true,signal:controller.signal}).then(value=>{if(alive)setResult({scope,data:value});}).catch(e=>{if(alive&&e.name!=='AbortError')(setNoticeErrorCause(e), setError(true));}).finally(()=>{if(alive)setLoading(false);});return()=>{alive=false;controller.abort();};},[scope,reload],{active:active,blocked:Boolean(selected)});
 return <Paper variant="outlined" data-testid="approval-dashboard" sx={dashboardWidgetPaperSx}><Stack direction="row" useFlexGap flexWrap="wrap" gap={1} alignItems="center" sx={{mb:1.5,flexShrink:0}}><Typography variant="subtitle1" sx={{...dashboardWidgetTitleSx,mr:'auto'}}>{t.overview}</Typography><DashboardFilter id="approval-overview-status" label={t.status} value={status} onChange={value=>{setStatus(value);setPage(0);}} options={['UNAPPROVED','APPROVED','REJECTED'].map(value=>({value,label:value==='UNAPPROVED'?[(approvalProgressText[languageCode]||approvalProgressText.en).progress,t.overviewStatuses.REJECTED].join(' · '):t.overviewStatuses[value]}))}/><DashboardWidgetSettings/></Stack>
 <Stack sx={{flex:1,minHeight:0,overflow:'auto'}}>{loading&&result?.scope!==scope?<CircularProgress size={22} sx={{m:2}}/>:error?<Alert cause={noticeErrorCause} languageCode={languageCode} severity="error" action={<Button onClick={()=>setReload(n=>n+1)}>{a.retry}</Button>}>{a.error}</Alert>:<Stack spacing={1}>{!data.rows.length&&<Typography color="text.secondary">{t.empty}</Typography>}{data.rows.map(row=><DashboardAlertItem titleStatus statusColor={row.status==='REJECTED'?'error':'default'} key={row.kind+':'+row.id} languageCode={languageCode} confirmLabel={['REQUESTED','IN_REVIEW','UNKNOWN'].includes(row.status)?(dashboardCardText[languageCode]||dashboardCardText.en).review:undefined} title={approvalCardTitle(row,languageCode)} detail={[approvalCardDetail(row,languageCode),approvalProgressDetail(row,languageCode)].filter(Boolean).join(' ? ')} countLabel={['REQUESTED','IN_REVIEW'].includes(row.status)?(approvalProgressText[languageCode]||approvalProgressText.en).progress:t.overviewStatuses[approvalOverviewStatus(row.status)]} onClick={()=>setSelected(row)}/>)}</Stack>}</Stack>
 <ListPagination languageCode={languageCode} onPrevious={()=>setPage(value=>value-1)} onNext={()=>setPage(value=>value+1)} previousDisabled={loading||error||page===0} nextDisabled={loading||error||(page+1)*pageSize>=data.total}/><ApprovalReviewDialog onNavigate={onNavigate} key={orgId} row={selected} orgId={orgId} languageCode={languageCode} onClose={()=>setSelected(null)} onDecided={()=>setReload(n=>n+1)}/></Paper>;
}
