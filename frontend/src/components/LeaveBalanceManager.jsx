import {employeeLeaveText} from '../constants/employeeLeave';
import {useAppActions} from '../context/AppContext';
import React,{useEffect,useRef,useState} from 'react';
import {Button,DialogContent,MenuItem,Stack,TextField,Typography} from '@mui/material';
import SearchableSelect from './SearchableSelect';
import Dialog from './AppDialog';
import AppDialogTitle from './AppDialogTitle';
import NumericTextField from './NumericTextField';
import Alert from './AppNotice';
import {personalWorkspaceText} from '../constants/personalWorkspace';
import {requestJSON,buildQueryString} from '../utils/apiClient';
import {isDefinitiveRequestError} from '../utils/requestFailure.mjs';
import {emitWorkspaceDataChanged} from '../utils/workspaceDataEvents';
import {usePageDialogs} from './PageDialogProvider';
import useUnsavedChanges from '../hooks/useUnsavedChanges';

export default function LeaveBalanceManager({orgId,employees,languageCode}){
 const {showNotification}=useAppActions();
 const t=personalWorkspaceText[languageCode]||personalWorkspaceText.en,dialogs=usePageDialogs();
 const [open,setOpen]=useState(false);
 const [employeeId,setEmployeeId]=useState(null),[year,setYear]=useState(new Date().getFullYear()),[balance,setBalance]=useState(null),[days,setDays]=useState(''),[reason,setReason]=useState(''),[error,setError]=useState(null),[busy,setBusy]=useState(false),[uncertain,setUncertain]=useState(false),[reload,setReload]=useState(0);
 const pending=useRef(null),lock=useRef(false),scope=useRef(orgId);scope.current=orgId;
 const dirty=Boolean(days||reason);useUnsavedChanges(dirty);
 useEffect(()=>{let live=true;setBalance(null);setError(null);if(open&&employeeId&&/^\d{4}$/.test(String(year))&&Number(year)>=1900&&Number(year)<=2200)requestJSON('/work-time/leave-balance'+buildQueryString({orgId,employeeId,year,view:'management'}),{skipCache:true}).then(value=>{if(live)setBalance(value);}).catch(e=>{if(live)setError(e);});return()=>{live=false;};},[open,orgId,employeeId,year,reload]);
 const change=async(apply)=>{if(busy||uncertain)return;if(dirty&&!await dialogs.confirm(({ko:'입력한 연차 조정을 버리고 변경하시겠습니까?',en:'Discard this leave adjustment and change the selection?',vi:'Bỏ điều chỉnh phép đang nhập để đổi lựa chọn?'})[languageCode],{purpose:'discard'}))return;setDays('');setReason('');pending.current=null;apply();};
 const save=async()=>{if(lock.current||!balance)return;lock.current=true;setBusy(true);setError(null);const company=orgId;
  pending.current??={employeeId,year:Number(year),days:Number(days),reason:reason.trim(),expectedGranted:balance.granted,clientKey:crypto.randomUUID()};
  try{const value=await requestJSON('/work-time/leave-grants'+buildQueryString({orgId,view:'management'}),{method:'POST',body:JSON.stringify(pending.current)});if(scope.current!==company)return;setBalance(value);setDays('');setReason('');pending.current=null;setUncertain(false);showNotification(t.saved,'success');emitWorkspaceDataChanged({orgId,topics:['employee-leaves','work-time','payroll-sources']});}
  catch(e){if(scope.current===company){setError(e);setUncertain(!isDefinitiveRequestError(e));if(isDefinitiveRequestError(e))pending.current=null;}}
  finally{lock.current=false;if(scope.current===company)setBusy(false);}
 };
 return <><Button variant="outlined" onClick={()=>setOpen(true)}>{t.leaveBalance}</Button>
 <Dialog open={open} onClose={()=>change(()=>setOpen(false))} fullWidth maxWidth="md" data-testid="leave-balance-manager">
 <AppDialogTitle languageCode={languageCode} onClose={()=>change(()=>setOpen(false))} closeDisabled={busy||uncertain}>{t.leaveBalance}</AppDialogTitle>
 <DialogContent><Stack spacing={2} sx={{pt:1}}>
  <Stack direction={{xs:'column',sm:'row'}} gap={1.5}>
   <SearchableSelect label={t.employee} options={employees} value={employees.find(p=>p.id===employeeId)||null} getOptionLabel={p=>[p.employeeNo,p.name].filter(Boolean).join(' \u00b7 ')} isOptionEqualToValue={(a,b)=>a.id===b.id} onChange={(_,person)=>change(()=>setEmployeeId(person?.id||null))} disabled={busy||uncertain} sx={{minWidth:220}}/>
   <TextField id="leave-balance-year" select label={t.year} value={year} onChange={e=>change(()=>setYear(Number(e.target.value)))} disabled={busy||uncertain} sx={{minWidth:120}}>{Array.from({length:11},(_,i)=>new Date().getFullYear()+5-i).map(value=><MenuItem key={value} value={value}>{String(value)}</MenuItem>)}</TextField>
   {balance&&<Stack direction="row" useFlexGap flexWrap="wrap" gap={2} alignItems="center">{['granted','used','remaining'].map(key=><Typography key={key} variant="body2">{t[key]}: <strong>{balance[key]}</strong></Typography>)}</Stack>}
  </Stack>
  {balance&&<Stack direction={{xs:'column',sm:'row'}} gap={1.5}>
   <NumericTextField label={t.adjustment} value={days} onChange={e=>setDays(e.target.value)} disabled={busy||uncertain}/>
   <TextField label={t.reason} value={reason} onChange={e=>setReason(e.target.value)} disabled={busy||uncertain} inputProps={{maxLength:1000}} sx={{flex:1}}/>
   <Button onClick={save} disabled={busy||!uncertain&&(!Number.isInteger(Number(days))||!Number(days)||Math.abs(Number(days))>366||!reason.trim())}>{uncertain?t.retrySave:t.apply}</Button>
  </Stack>}
  {error&&<Alert cause={error} languageCode={languageCode} severity="error" action={!uncertain&&!busy?<Button onClick={()=>setReload(n=>n+1)}>{t.retry}</Button>:undefined}>{uncertain?t.uncertain:error?.message==='LEAVE_RETRY_CONFLICT'?t.changed:(employeeLeaveText[languageCode]||employeeLeaveText.en).errors[error?.message]||t.failed}</Alert>}
 </Stack></DialogContent></Dialog></>;
}
