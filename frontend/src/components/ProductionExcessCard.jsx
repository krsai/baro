import QuantityReview from './QuantityReview';
import {compactMeasureHeading} from './CompactHeading';
import {useDashboardWidgetPresence} from './DashboardWidgetPresence';
import {TableActionsCell} from './TableActions';
import {getRowActionsLabel} from '../constants/rowActions';
import Dialog from './DashboardDialog';
import {DashboardMetrics} from './DashboardDetailSummary';
import ListPagination from './DashboardPagination';
import {dialogTitle} from '../constants/dialogTitles';
import React,{useEffect,useState} from 'react';
import {Box,Button,Chip,DialogActions,DialogContent,DialogTitle,LinearProgress,Paper,Stack,Table,TableBody,TableCell,TableContainer,TableHead,TableRow,Typography} from '@mui/material';
import Alert from "./AppNotice";
import WarningAmberIcon from '@mui/icons-material/WarningAmber';
import {productionExcessText} from '../constants/productionExcess';
import {requestJSON,buildQueryString} from '../utils/apiClient';
import useWorkspaceRefreshOnEvent from '../hooks/useWorkspaceRefreshOnEvent';
import {useRequestScopeContext} from '../context/RequestScopeContext';
import {WORKSPACE_DATA_TOPICS} from '../utils/workspaceDataEvents';
import DashboardAlertItem from './DashboardAlertItem';
import {dashboardAlertText} from '../constants/dashboardAlerts';
const number=value=>Number(value||0).toLocaleString('en-US',{maximumFractionDigits:2});
const styleLabel=row=>row?.styleName?.trim()||row?.styleCode;
const path=row=>'/work-logs/production-excess/'+row.workOrderId+'/'+row.styleId+'/'+row.styleProcessId;
export default function ProductionExcessCard({orgId,languageCode='ko',onNavigate,canOpenExpense=false,embedded=false}){
 const t=productionExcessText[languageCode]||productionExcessText.en,{active}=useRequestScopeContext();
 const [page,setPage]=useState(0),[data,setData]=useState(null),[loading,setLoading]=useState(true),[error,setError]=useState(false),[reload,setReload]=useState(0);
 const [noticeErrorCause,setNoticeErrorCause]=useState(null);
 const [selected,setSelected]=useState(null),[detail,setDetail]=useState(null),[detailPage,setDetailPage]=useState(0),[detailLoading,setDetailLoading]=useState(false),[detailError,setDetailError]=useState(false);
 const [noticeDetailErrorCause,setNoticeDetailErrorCause]=useState(null);
 useWorkspaceRefreshOnEvent({orgId,topics:[WORKSPACE_DATA_TOPICS.ORDERS,WORKSPACE_DATA_TOPICS.ASSIGNMENT_BOARD,WORKSPACE_DATA_TOPICS.PAYROLL_SOURCES,'work-logs','expense-requests'],isActive:active,isBlocked:Boolean(selected),onRefresh:()=>setReload(value=>value+1)});
 useEffect(()=>{let live=true;setLoading(true);(setNoticeErrorCause(null), setError(false));requestJSON('/work-logs/production-excess'+buildQueryString({orgId,page,pageSize:5}),{skipCache:true,skipGlobalLoading:true}).then(result=>{if(!live)return;if(page>0&&page*5>=result.total){setPage(0);return;}setData(result);}).catch((noticeFailure)=>{if(live)(setNoticeErrorCause(noticeFailure), setError(true));}).finally(()=>{if(live)setLoading(false);});return()=>{live=false;};},[orgId,page,reload]);
 useEffect(()=>{if(!selected)return;let live=true;setDetailLoading(true);(setNoticeDetailErrorCause(null), setDetailError(false));setDetail(null);requestJSON(path(selected)+buildQueryString({orgId,page:detailPage,pageSize:20}),{skipCache:true,skipGlobalLoading:true}).then(result=>{if(!live)return;if(detailPage>0&&detailPage*20>=result.total){setDetailPage(Math.max(0,Math.ceil(result.total/20)-1));return;}setDetail(result);}).catch((noticeFailure)=>{if(live)(setNoticeDetailErrorCause(noticeFailure), setDetailError(true));}).finally(()=>{if(live)setDetailLoading(false);});return()=>{live=false;};},[orgId,selected,detailPage,reload]);
 useDashboardWidgetPresence(Boolean(error||data?.total>0||data?.unverified>0||selected));
 const close=()=>{setSelected(null);setDetail(null);setReload(value=>value+1);};
 const openRecord=row=>{setSelected(null);setDetail(null);onNavigate(row.kind==='OUTSOURCING'?'/outsourcing-record/edit/legacy/'+row.recordId:'/work-history/'+row.workLogId+'?quantityReviewRefresh='+Date.now());};
 const summary=detail?detail.group:selected;
 const alertText=dashboardAlertText[languageCode]||dashboardAlertText.en;
 return <Box component={embedded?Stack:Paper} spacing={embedded?1:undefined} variant={embedded?undefined:'outlined'} elevation={embedded?undefined:0} data-testid="production-excess-card" sx={{overflow:'hidden',minWidth:0,borderColor:embedded?undefined:data?.total>0?'error.light':'divider'}}>
  {!embedded&&<Stack direction="row" alignItems="center" spacing={1} sx={{p:2}}><WarningAmberIcon color={data?.total>0?'error':'disabled'}/><Typography variant="h6" sx={{flex:1}}>{t.title}</Typography>{!error&&data&&<Chip size="small" label={number(data.total)+' '+t.groups} color={data.total?'error':'default'}/>}</Stack>}
  {loading&&<LinearProgress/>}{error?<Alert cause={noticeErrorCause} languageCode={languageCode} severity="error" action={<Button onClick={()=>setReload(value=>value+1)}>{t.retry}</Button>}>{t.failed}</Alert>:<>
   {data?.unverified>0&&<Alert cause={noticeErrorCause} languageCode={languageCode} severity="warning">{t.unverified} ({number(data.unverified)})</Alert>}
   {!loading&&data?.total===0?(!embedded&&<Typography variant="body2" color="text.secondary" sx={{px:2,pb:2}}>{t.empty}</Typography>):data?.rows?.length>0&&<>
    {embedded?data.rows.map(row=><DashboardAlertItem initiallyConfirmed={Boolean(row.review)} onReview={row.reviewSignature?()=>{setDetailPage(0);setSelected(row);}:undefined} reviewKey={row.reviewSignature||JSON.stringify([path(row),row.target,row.recorded])} languageCode={languageCode} key={path(row)} kind="production-excess" disabled={loading} title={[alertText.excess,row.orderNumber,styleLabel(row)].filter(Boolean).join(' · ')} countLabel={languageCode==='ko'?'1\uAC74':'1'} detail={<>{[row.processCode||row.styleProcessId,row.processName].filter(Boolean).join(' ')} · {t.recorded} {number(row.recorded)} / {t.target} {number(row.target)} · <Box component="span" sx={{color:'error.main'}}>{t.excess} +{number(row.excess)}{row.excessPercent!=null?' (+'+number(row.excessPercent)+'%)':''}</Box></>} onClick={()=>{setDetailPage(0);setSelected(row);}}/>):<TableContainer><Table data-table-kind="summary" size="small"><TableHead><TableRow>{[t.order,t.style,t.process,t.target,t.recorded,t.excess,t.latest,getRowActionsLabel(languageCode)].map((label,index)=><TableCell key={index} align={index>=3&&index<=5?'right':'left'}>{label}</TableCell>)}</TableRow></TableHead><TableBody>{data.rows.map(row=><TableRow key={path(row)}><TableCell>{row.orderNumber}</TableCell><TableCell>{styleLabel(row)}</TableCell><TableCell>{row.processCode}<Typography variant="caption" display="block" color="text.secondary">{row.processName}</Typography></TableCell><TableCell align="right">{number(row.target)}</TableCell><TableCell align="right">{number(row.recorded)}</TableCell><TableCell align="right" sx={{color:'error.main',fontWeight:700}}>+{number(row.excess)}{row.excessPercent!==null&&<Typography align="right" variant="caption" display="block">+{number(row.excessPercent)}%</Typography>}</TableCell><TableCell>{row.lastDate||'—'}</TableCell><TableActionsCell showOpen={false}><Button disabled={loading} onClick={()=>{setDetailPage(0);setSelected(row);}}>{t.review}</Button></TableActionsCell></TableRow>)}</TableBody></Table></TableContainer>}
    <ListPagination label={t.title} languageCode={languageCode} onPrevious={()=>setPage(value=>value-1)} onNext={()=>setPage(value=>value+1)} previousDisabled={loading||page===0} nextDisabled={loading||(page+1)*5>=data.total}></ListPagination>
   </>}
  </>}
  <Dialog languageCode={languageCode} open={!!selected} onClose={close} fullWidth maxWidth="lg"><DialogTitle>{dialogTitle('productionDetails',languageCode)}</DialogTitle><DialogContent>
   <Stack spacing={2}>{detailLoading&&<LinearProgress/>}{detailError&&<Alert cause={noticeDetailErrorCause} languageCode={languageCode} severity="error" action={<Button onClick={()=>setReload(value=>value+1)}>{t.retry}</Button>}>{t.failed}</Alert>}
    <Typography variant="subtitle2">{selected?.orderNumber} · {styleLabel(selected)} · {selected?.processCode} {selected?.processName}</Typography>
    {detail?.resolved&&<Alert severity="success">{t.resolved}</Alert>}{detail?.unverified>0&&<Alert severity="warning">{t.unverified}</Alert>}
    <DashboardMetrics items={['target','recorded','excess'].map(key=>({label:t[key],value:summary?.[key]==null?'—':number(summary[key]),tone:key==='excess'&&summary?.excess>0?'error.main':undefined}))}/>
    {detail&&!detailError&&<TableContainer><Table data-table-kind="summary" size="small"><TableHead><TableRow>{[t.date,t.factory,t.worker,t.kind,compactMeasureHeading(t.quantity),getRowActionsLabel(languageCode)].map((label,index)=><TableCell key={index} align={index===4?'right':'left'}>{label}</TableCell>)}</TableRow></TableHead><TableBody>{detail.records.map(row=><TableRow key={row.kind+':'+row.recordId}><TableCell>{row.coverageStartDate&&row.coverageEndDate&&row.coverageStartDate!==row.coverageEndDate?row.coverageStartDate+' ~ '+row.coverageEndDate:row.coverageEndDate||row.workDate}</TableCell><TableCell>{row.factoryName||'—'}</TableCell><TableCell>{row.name||'—'}</TableCell><TableCell>{t[row.kind]}</TableCell><TableCell align="right">{number(row.quantity)}</TableCell><TableActionsCell showOpen={false}><Button disabled={row.kind==='OUTSOURCING'&&!canOpenExpense} onClick={()=>openRecord(row)}>{t.open}</Button></TableActionsCell></TableRow>)}</TableBody></Table></TableContainer>}
   {detail&&!detailLoading&&!detailError&&detail.group?.sourceRevision===selected?.sourceRevision&&detail.group?.target===selected?.target&&detail.group?.recorded===selected?.recorded&&<QuantityReview key={selected?.reviewSignature} row={selected} orgId={orgId} page={page} path="/work-logs/production-excess" languageCode={languageCode} onSaved={close}/>}
   </Stack>
  </DialogContent><DialogActions><Button disabled={detailLoading||detailPage===0} onClick={()=>setDetailPage(value=>value-1)}>{t.previous}</Button><Button disabled={detailLoading||!detail||(detailPage+1)*20>=detail.total} onClick={()=>setDetailPage(value=>value+1)}>{t.next}</Button></DialogActions></Dialog>
 </Box>;
}
