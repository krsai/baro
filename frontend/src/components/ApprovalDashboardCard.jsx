import {ApprovalSource,ApprovalFilter} from './ApprovalFeed';
import {approvalProgressDetail} from '../constants/approvalProgress';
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
export default function ApprovalDashboardCard({orgId,languageCode,onNavigate,standalone=false}){
 const {active}=useRequestScopeContext(),lastAttempt=useRef(0);
 const t=approvalWorkflowText[languageCode]||approvalWorkflowText.en,a=expenseApprovalActionsText[languageCode]||expenseApprovalActionsText.en;
 const [localStatus,setStatus]=useState('UNAPPROVED'),[page,setPage]=useState(0),[pageSize]=useState(standalone?50:10),[result,setResult]=useState(null),[loading,setLoading]=useState(false),[error,setError]=useState(false),[reload,setReload]=useState(0),[selected,setSelected]=useState(null);
 const [noticeErrorCause,setNoticeErrorCause]=useState(null);
 const status=React.useContext(ApprovalFilter)||localStatus;
 const [expanded,setExpanded]=useState(null);
 const pages=expanded?.status===status?expanded.pages:1;
 const scope=JSON.stringify({orgId,status,page,pageSize}),data=result?.scope===scope?result.data:{rows:[],total:0};
 useEffect(()=>{setPage(0);setResult(null);setSelected(null);},[orgId]);
 useEffect(()=>subscribeWorkspaceDataChanged(event=>{if(Number(event.orgId)===Number(orgId)&&event.topics?.some(topic=>['expense-approvals','change-approvals','bank-ledger'].includes(topic)))setReload(n=>n+1);}),[orgId]);
 useChangeDrivenEffect(()=>{if(!orgId||!active||selected)return;lastAttempt.current=Date.now();let alive=true;const controller=new AbortController();setLoading(true);(setNoticeErrorCause(null), setError(false));const read=async()=>{
   const query=JSON.parse(scope);
   const fetchPage=page=>requestJSON('/approval-reviews'+buildQueryString({...query,page}),{skipCache:true,skipGlobalLoading:true,signal:controller.signal});
   const first=await fetchPage(query.page);
   if(!standalone)return first;
   const rows=new Map(first.rows.map(row=>[row.kind+':'+row.id,row]));
   for(let i=1;i<pages&&i*pageSize<first.total;i++){
    const next=await fetchPage(i);
    for(const row of next.rows)rows.set(row.kind+':'+row.id,row);
   }
   return {...first,rows:[...rows.values()]};
  };
  read().then(value=>{if(alive)setResult({scope,data:value});}).catch(e=>{if(alive&&e.name!=='AbortError')(setNoticeErrorCause(e), setError(true));}).finally(()=>{if(alive)setLoading(false);});return()=>{alive=false;controller.abort();};},[scope,reload,pages],{active:active,blocked:Boolean(selected)});
 const dialog=<ApprovalReviewDialog onNavigate={onNavigate} key={orgId} row={selected} orgId={orgId} languageCode={languageCode} onClose={()=>setSelected(null)} onDecided={()=>setReload(n=>n+1)}/>;
 if(standalone)return <>
  <ApprovalSource name="finance" loading={loading||(!error&&result?.scope!==scope)}
   error={error&&<Alert cause={noticeErrorCause} languageCode={languageCode} severity="error" action={<Button onClick={()=>setReload(n=>n+1)}>{a.retry}</Button>}>{a.error}</Alert>}
   items={error?[]:data.rows.map(row=>({
    id:row.kind+':'+row.id,date:row.createdAt||row.requestDate,label:approvalCardTitle(row,languageCode),
    content:<DashboardAlertItem titleStatus languageCode={languageCode}
     title={row.targetName||row.managementNumber||approvalCardTitle(row,languageCode)}
     detail={[approvalCardDetail(row,languageCode),approvalProgressDetail(row,languageCode)].filter(Boolean).join(' · ')}
     countLabel={t.overviewStatuses[approvalOverviewStatus(row.status)]} onClick={()=>setSelected(row)}/>
   }))}
   footer={pages*pageSize<data.total&&<Button data-testid="more-approvals" disabled={loading} onClick={()=>setExpanded({status,pages:pages+1})}>{t.overview} · {({ko:'더 보기',en:'Show more',vi:'Xem thêm'})[languageCode]} ({data.rows.length}/{data.total})</Button>}/>
  {dialog}
 </>;
 return <Paper variant="outlined" data-testid="approval-dashboard" sx={dashboardWidgetPaperSx}><Stack direction="row" useFlexGap flexWrap="wrap" gap={1} alignItems="center" sx={{mb:1.5,flexShrink:0}}><Typography variant="subtitle1" sx={{...dashboardWidgetTitleSx,mr:'auto'}}>{t.overview}</Typography><DashboardFilter id="approval-overview-status" label={t.status} value={status} onChange={value=>{setStatus(value);setPage(0);}} options={['UNAPPROVED','APPROVED','REJECTED'].map(value=>({value,label:t.overviewStatuses[value]}))}/>{!standalone&&<DashboardWidgetSettings/>}</Stack>
 <Stack sx={{flex:1,minHeight:0,overflow:'auto'}}>{loading&&result?.scope!==scope?<CircularProgress size={22} sx={{m:2}}/>:error?<Alert cause={noticeErrorCause} languageCode={languageCode} severity="error" action={<Button onClick={()=>setReload(n=>n+1)}>{a.retry}</Button>}>{a.error}</Alert>:<Stack spacing={1}>{!data.rows.length&&<Typography color="text.secondary">{t.empty}</Typography>}{data.rows.map(row=><DashboardAlertItem titleStatus statusColor={row.status==='REJECTED'?'error':'default'} key={row.kind+':'+row.id} languageCode={languageCode} confirmLabel={['REQUESTED','IN_REVIEW','UNKNOWN'].includes(row.status)?(dashboardCardText[languageCode]||dashboardCardText.en).review:undefined} title={approvalCardTitle(row,languageCode)} detail={[approvalCardDetail(row,languageCode),approvalProgressDetail(row,languageCode)].filter(Boolean).join(' · ')} countLabel={t.overviewStatuses[approvalOverviewStatus(row.status)]} onClick={()=>setSelected(row)}/>)}</Stack>}</Stack>
 <ListPagination languageCode={languageCode} onPrevious={()=>setPage(value=>value-1)} onNext={()=>setPage(value=>value+1)} previousDisabled={loading||error||page===0} nextDisabled={loading||error||(page+1)*pageSize>=data.total}/>{dialog}</Paper>;
}
