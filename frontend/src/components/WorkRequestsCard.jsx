import LocalizedTextField from './LocalizedTextField';
import {explainUserNotice} from '../utils/userNotice';
import {isDefinitiveRequestError} from '../utils/requestFailure.mjs';
import Dialog from './DashboardDialog';
import ListPagination from './ListPagination';
import {dialogTitle} from '../constants/dialogTitles';
import {usePageDialogs} from './PageDialogProvider';
import useChangeDrivenEffect from '../hooks/useChangeDrivenEffect';
import {subscribeWorkspaceDataChanged} from '../utils/workspaceDataEvents';
import DashboardFilter from './DashboardFilter';
import DashboardAlertItem from './DashboardAlertItem';
import DashboardWidgetSettings from './DashboardWidgetSettings';
import AddActionButton from './AddActionButton';
import React,{useCallback,useEffect,useRef,useState} from 'react';
import {Box,Button,Checkbox,FormControlLabel,MenuItem,CircularProgress,DialogActions,DialogContent,DialogTitle,Paper,Stack,TextField,Typography} from '@mui/material';
import dayjs from 'dayjs';
import TaskReportPanel from './TaskReportPanel';
import {taskReportText} from '../constants/taskReports';
import Alert from "./AppNotice";
import SearchableSelect from './SearchableSelect';
import DeleteActionButton from './DeleteActionButton';
import {useAppActions} from '../context/AppContext';
import {useRequestScopeContext} from '../context/RequestScopeContext';
import {requestJSON,buildQueryString} from '../utils/apiClient';
import {workRequestText} from '../constants/dashboardWorkRequests';
import useUnsavedChanges from '../hooks/useUnsavedChanges';
import {dashboardWidgetPaperSx,dashboardWidgetTitleSx} from './dashboardWidgetStyles';
const localDue=(value,zone)=>value?new Intl.DateTimeFormat('sv-SE',{timeZone:zone||'Asia/Ho_Chi_Minh',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit'}).format(new Date(value)).replace(' ','T'):'';
const taskForm=row=>({reportRequired:Boolean(row?.reportRequired),dueInput:localDue(row?.dueAt,row?.timeZone),dueOriginal:row?.dueAt||null,timeZone:row?.timeZone||'Asia/Ho_Chi_Minh',reportFileRequired:Boolean(row?.reportFileRequired),automaticWarning:Boolean(row?.automaticWarning),warningMessage:row?.warningMessage||''});
const taskBody=value=>!value.reportRequired?{reportRequired:false}:{reportRequired:true,dueAt:value.dueOriginal&&value.dueInput===localDue(value.dueOriginal,value.timeZone)?value.dueOriginal:value.dueInput?`${value.dueInput}:00${value.timeZone==='Asia/Seoul'?'+09:00':'+07:00'}`:'',timeZone:value.timeZone,reportFileRequired:value.reportFileRequired,automaticWarning:value.automaticWarning,warningMessage:value.warningMessage};
export default function WorkRequestsCard({orgId,languageCode,onOpenInbox,inboxTitle}){
 const dialogs=usePageDialogs();
 const t={...(workRequestText[languageCode]||workRequestText.en),...(taskReportText[languageCode]||taskReportText.en)},{active}=useRequestScopeContext(),{showNotification}=useAppActions();
 const [data,setData]=useState(null),[error,setError]=useState(''),[loading,setLoading]=useState(false),[page,setPage]=useState(0),[status,setStatus]=useState(onOpenInbox?'OPEN':'ALL'),[direction,setDirection]=useState(onOpenInbox?'RECEIVED':'ALL'),[reload,setReload]=useState(0);
 const [open,setOpen]=useState(false),[people,setPeople]=useState([]),[peopleFailed,setPeopleFailed]=useState(false),[peopleLoading,setPeopleLoading]=useState(false),[recipient,setRecipient]=useState(null),[title,setTitle]=useState(''),[message,setMessage]=useState(''),[formError,setFormError]=useState(''),[busy,setBusy]=useState(false),[uncertain,setUncertain]=useState(false);
 const [noticePeopleFailedCause,setNoticePeopleFailedCause]=useState(null);
 const [editing,setEditing]=useState(null);
 const [reportActionsTarget,setReportActionsTarget]=useState(null);
 const [taskOptions,setTaskOptions]=useState(()=>taskForm(null)),[reportBusy,setReportBusy]=useState(false),[reportDirty,setReportDirty]=useState(false);
 const canEditDetail=!editing||editing.status==='OPEN'&&editing.senderId===data?.actorId&&data?.canCreate;
 const [mutationError,setMutationError]=useState('');
 const attempt=useRef(null),mutation=useRef(false),clientKey=useRef(''),alive=useRef(true);
 useEffect(()=>{alive.current=true;return()=>{alive.current=false;};},[]);
 const formDirty=reportDirty||(editing?title!==editing.title||message!==editing.message||JSON.stringify(taskOptions)!==JSON.stringify(taskForm(editing)):Boolean(title||message||recipient||taskOptions.reportRequired));
 useUnsavedChanges(open&&formDirty);
 useEffect(()=>subscribeWorkspaceDataChanged(event=>{if(Number(event.orgId)===Number(orgId)&&event.topics?.includes('work-requests'))setReload(n=>n+1);}),[orgId]);
 const api=useCallback((path='',body)=>requestJSON('/dashboard/work-requests'+path+buildQueryString({orgId,...(!body&&!path?{page,status,direction}:{})}),{skipCache:true,skipGlobalLoading:true,...(body?{method:'POST',body:JSON.stringify(body)}:{})}),[orgId,page,status,direction]);
 useChangeDrivenEffect(()=>{if(!active||open||busy)return;let live=true,pending=false;
  const load=async()=>{if(!live||pending||document.visibilityState==='hidden')return;pending=true;setLoading(true);
   try{const result=await api();if(live){if(page>0&&!result.rows.length){setPage(page-1);return;}setData(result);setError('');}}
   catch (noticeFailure){if(live)setError(explainUserNotice(noticeFailure, t.failed, languageCode));}finally{pending=false;if(live)setLoading(false);}};

  void load();
  return()=>{live=false;};
 },[api,reload,t.failed,page],{active:active,blocked:open||busy});
 const loadPeople=async()=>{setPeopleLoading(true);(setNoticePeopleFailedCause(null), setPeopleFailed(false));try{const rows=await api('/recipients');if(alive.current)setPeople(rows);}catch (noticeFailure){if(alive.current)(setNoticePeopleFailedCause(noticeFailure), setPeopleFailed(true));}finally{if(alive.current)setPeopleLoading(false);}};
 const create=(task=false)=>{clientKey.current=crypto.randomUUID();attempt.current=null;setEditing(null);setRecipient(null);setTitle('');setMessage('');setTaskOptions(task?{...taskForm(null),reportRequired:true,dueInput:dayjs().add(1,'day').format('YYYY-MM-DD')+'T17:00',automaticWarning:true,warningMessage:t.defaultWarning}:taskForm(null));setReportBusy(false);setReportDirty(false);setFormError('');setUncertain(false);setOpen(true);void loadPeople();};
 const edit=row=>{setEditing(row);setTitle(row.title);setMessage(row.message);setTaskOptions(taskForm(row));setReportBusy(false);setReportDirty(false);setFormError('');setUncertain(false);setOpen(true);};
 const send=async()=>{if(!canEditDetail)return;if(editing){if(mutation.current)return;mutation.current=true;setBusy(true);setFormError('');try{await api('/'+encodeURIComponent(editing.id),{action:'UPDATE',version:editing.version,title,message,...taskBody(taskOptions)});if(alive.current){setOpen(false);setReload(n=>n+1);showNotification(t.saved,'success');}}catch(e){if(alive.current)setFormError(explainUserNotice(e, e.status===409?t.changed:['TASK_FUTURE_DEADLINE_REQUIRED','TASK_DUE_REQUIRED'].includes(e.message)?t.deadlineError:t.failed, languageCode));}finally{mutation.current=false;if(alive.current)setBusy(false);}return;}if(mutation.current)return;mutation.current=true;setBusy(true);setFormError('');const payload=attempt.current||{clientKey:clientKey.current,recipientId:recipient?.id,title,message,...taskBody(taskOptions)};attempt.current=payload;
  try{await api('',payload);if(!alive.current)return;setOpen(false);setUncertain(false);attempt.current=null;setPage(0);setReload(n=>n+1);showNotification(t.sent,'success');}
  catch(e){if(!alive.current)return;const unknown=!isDefinitiveRequestError(e);setUncertain(unknown);if(!unknown)attempt.current=null;setFormError(explainUserNotice(e, unknown?t.uncertain:['TASK_FUTURE_DEADLINE_REQUIRED','TASK_DUE_REQUIRED'].includes(e.message)?t.deadlineError:t.failed, languageCode));}finally{mutation.current=false;if(alive.current)setBusy(false);}};
 const act=async(row,action)=>{if(mutation.current)return;mutation.current=true;setBusy(true);setMutationError('');try{await api('/'+encodeURIComponent(row.id),{action,version:row.version});if(!alive.current)return;showNotification(action==='COMPLETE'?t.completed:t.hidden,'success');setReload(n=>n+1);}catch(e){if(alive.current){setMutationError(explainUserNotice(e, e.status===409?t.changed:t.failed, languageCode));setReload(n=>n+1);}}finally{mutation.current=false;if(alive.current)setBusy(false);}};
 const cancelTask=async()=>{
  if(!editing||mutation.current||reportBusy)return;mutation.current=true;
  try{const reason=await dialogs.prompt(t.cancelReason);if(!reason||!alive.current)return;setBusy(true);await api('/'+encodeURIComponent(editing.id),{action:'CANCEL',version:editing.version,reason});if(alive.current){setOpen(false);setReload(value=>value+1);showNotification(t.cancelled,'success');}}
  catch(e){if(alive.current)setFormError(explainUserNotice(e, e.status===409?t.changed:t.failed, languageCode));}finally{mutation.current=false;if(alive.current)setBusy(false);}
 };
 const close=async()=>{if(!busy&&!reportBusy&&!uncertain&&(!formDirty||await dialogs.confirm(t.discard,{purpose:'discard'})))setOpen(false);};
 if(onOpenInbox)return <Paper variant="outlined" data-testid="dashboard-work-requests" sx={dashboardWidgetPaperSx}>
  <Stack direction="row" alignItems="center" gap={1} sx={{mb:1}}>
   <Typography variant="subtitle1" sx={{...dashboardWidgetTitleSx,mr:'auto'}}>{inboxTitle}</Typography>
   <Button onClick={onOpenInbox}>{t.title}</Button><DashboardWidgetSettings/>
  </Stack>
  {error?<Alert severity="error" action={<Button onClick={()=>setReload(n=>n+1)}>{t.retry}</Button>}>{error}</Alert>:
   loading&&!data?<CircularProgress size={20}/>:<Stack spacing={1} sx={{overflow:'auto'}}>
    {data&&!data.rows.length&&<Typography color="text.secondary">{t.empty}</Typography>}
    {data?.rows.slice(0,5).map(row=><DashboardAlertItem key={row.id} languageCode={languageCode} title={row.title}
     detail={row.senderName} countLabel={t.OPEN} onClick={onOpenInbox} showConfirm={false}/>)}
   </Stack>}
 </Paper>;
 return <Paper variant="outlined" data-testid="dashboard-work-requests"  sx={dashboardWidgetPaperSx}>
  <Stack direction="row" useFlexGap flexWrap="wrap" alignItems="center" gap={1} sx={{mb:1.5,flexShrink:0}}><Typography variant="subtitle1" sx={{...dashboardWidgetTitleSx,mr:'auto'}}>{t.title}</Typography><Stack direction="row" useFlexGap flexWrap="wrap" gap={.75} sx={{order:{xs:2,sm:0},flexBasis:{xs:'100%',sm:'auto'}}}>{[['status',status,setStatus,['ALL','OPEN','DONE','CANCELLED']],['direction',direction,setDirection,['ALL','RECEIVED','SENT']]].map(([key,value,set,keys])=><DashboardFilter key={key} label={t[key]} value={value} onChange={next=>{set(next);setPage(0);}} options={keys.map(value=>({value,label:t[value]}))}/>)}</Stack>{data?.canCreate&&<><AddActionButton aria-label={t.create} title={t.create} sx={{flexShrink:0}} onClick={()=>create(false)}/></>}<DashboardWidgetSettings/></Stack>
  {(error||mutationError)&&<Alert severity="error" action={<Button onClick={()=>{setMutationError('');setReload(n=>n+1);}}>{t.retry}</Button>}>{mutationError||error}</Alert>}
  <Box sx={{flex:1,minHeight:0,overflow:'auto'}}>{loading&&!data?<CircularProgress size={20}/>:!error&&data?.rows.length===0?<Typography color="text.secondary">{t.empty}</Typography>:<Stack spacing={1}>{data?.rows.map(row=><DashboardAlertItem languageCode={languageCode} key={row.id} title={row.title} countLabel={t[row.status]} detail={row.senderName+' → '+row.recipientName+' · '+new Date(row.completedAt||row.createdAt).toLocaleString({ko:'ko-KR',en:'en-GB',vi:'vi-VN'}[languageCode]||'en-GB')} onClick={()=>edit(row)} actions={<>{row.status==='OPEN'&&row.recipientId===data.actorId&&(row.reportRequired?<Button disabled={busy} onClick={()=>edit(row)}>{t.submitReport}</Button>:<Button disabled={busy} onClick={()=>act(row,'COMPLETE')}>{t.complete}</Button>)}{['DONE','CANCELLED'].includes(row.status)&&<DeleteActionButton aria-label={t.hide} title={t.hide} disabled={busy} onClick={()=>act(row,'HIDE')}/>}</>}/>)}</Stack>}</Box>
  <ListPagination languageCode={languageCode} onPrevious={()=>setPage(n=>n-1)} onNext={()=>setPage(n=>n+1)} previousDisabled={!page||loading} nextDisabled={!data?.hasMore||loading}></ListPagination>

  <Dialog languageCode={languageCode} closeDisabled={busy||reportBusy||uncertain} open={open} onClose={close} fullWidth maxWidth="md"><DialogTitle>{dialogTitle(editing?'workRequestEdit':'workRequestCreate',languageCode)}</DialogTitle><DialogContent><Stack spacing={2}>
   {editing&&<Typography variant="caption">{editing.senderName} → {editing.recipientName} · {t[editing.status]}</Typography>}{formError&&<Alert severity="error">{formError}</Alert>}{!editing&&peopleFailed&&<Alert cause={noticePeopleFailedCause} languageCode={languageCode} severity="error" action={<Button onClick={loadPeople}>{t.retry}</Button>}>{t.failed}</Alert>}
   {!editing&&<SearchableSelect options={people} value={recipient} onChange={(_event,value)=>setRecipient(value)} disabled={busy||uncertain||peopleLoading||peopleFailed} getOptionLabel={person=>[person.employeeNo,person.name].filter(Boolean).join(' · ')} isOptionEqualToValue={(a,b)=>a.id===b.id} renderInput={params=><TextField {...params} size="small" required label={t.recipient}/>}/> }
   {canEditDetail?<><TextField size="small" required label={t.subject} value={title} disabled={busy||uncertain} onChange={e=>setTitle(e.target.value)} inputProps={{maxLength:200}}/>
   <TextField size="small" multiline minRows={4} label={t.message} value={message} disabled={busy||uncertain} onChange={e=>setMessage(e.target.value)} inputProps={{maxLength:4000}}/></>:<Box><Typography variant="subtitle1" fontWeight={700}>{title}</Typography>{message&&<Typography variant="body2" sx={{mt:1,whiteSpace:'pre-wrap',overflowWrap:'anywhere'}}>{message}</Typography>}</Box>}
   {!editing&&<FormControlLabel label={t.assignTask} control={<Checkbox checked={taskOptions.reportRequired} disabled={busy||uncertain} onChange={(_event,checked)=>setTaskOptions(checked?{...taskForm(null),reportRequired:true,dueInput:dayjs().add(1,'day').format('YYYY-MM-DD')+'T17:00',automaticWarning:true,warningMessage:t.defaultWarning}:taskForm(null))}/>}/>}
   {taskOptions.reportRequired&&<>
    <Box sx={{display:'grid',gridTemplateColumns:{xs:'1fr',sm:'minmax(0,1.5fr) minmax(0,1fr)'},gap:1.5}}><LocalizedTextField label={t.dueAt} type="datetime-local" value={taskOptions.dueInput} size="small" disabled={busy||uncertain||!canEditDetail||reportBusy} onChange={event=>setTaskOptions(current=>({...current,dueInput:event.target.value}))} slotProps={{inputLabel:{shrink:true}}}/>
    <TextField select label={t.timeZone} value={taskOptions.timeZone} size="small" disabled={busy||uncertain||!canEditDetail||reportBusy} onChange={event=>setTaskOptions(current=>({...current,timeZone:event.target.value}))}>{['Asia/Ho_Chi_Minh','Asia/Seoul'].map(zone=><MenuItem key={zone} value={zone}>{zone}</MenuItem>)}</TextField></Box>
    <FormControlLabel label={t.fileRequired} control={<Checkbox checked={taskOptions.reportFileRequired} disabled={busy||uncertain||!canEditDetail||reportBusy} onChange={(_event,checked)=>setTaskOptions(current=>({...current,reportFileRequired:checked}))}/>}/>
    <FormControlLabel label={t.automaticWarning} control={<Checkbox checked={taskOptions.automaticWarning} disabled={busy||uncertain||!canEditDetail||reportBusy} onChange={(_event,checked)=>setTaskOptions(current=>({...current,automaticWarning:checked}))}/>}/>
    {taskOptions.automaticWarning&&data?.automaticFeedbackEnabled===false&&<Typography variant="caption" color="text.secondary">{t.automationOff}</Typography>}
    {taskOptions.automaticWarning&&<TextField label={t.warningMessage} value={taskOptions.warningMessage} multiline minRows={2} disabled={busy||uncertain||!canEditDetail||reportBusy} onChange={event=>setTaskOptions(current=>({...current,warningMessage:event.target.value}))}/>}
   </>}
   {editing?.reportRequired&&<TaskReportPanel key={editing.id+':'+editing.version} actionsTarget={reportActionsTarget} task={editing} actorId={data?.actorId} orgId={orgId} languageCode={languageCode} disabled={busy} onBusyChange={setReportBusy} onDirtyChange={setReportDirty} onSubmitted={()=>{setReportDirty(false);setReportBusy(false);setOpen(false);setReload(value=>value+1);}}/>}
  </Stack></DialogContent><DialogActions>{editing?.reportRequired&&canEditDetail&&<Button color="error" disabled={busy||reportBusy||uncertain||formDirty} onClick={cancelTask}>{t.cancelTask}</Button>}{canEditDetail&&<Button variant="contained" disabled={busy||reportBusy||(!editing&&(!recipient||peopleFailed))||!title.trim()||(taskOptions.reportRequired&&!taskOptions.dueInput)} onClick={send}>{editing?t.save:t.send}</Button>}<Box ref={setReportActionsTarget}/></DialogActions></Dialog>
 </Paper>;
}
