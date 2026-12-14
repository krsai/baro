import {explainUserNotice} from '../utils/userNotice';
import {formatNumericValue} from '../utils/numericPresentation.mjs';
import NumericTextField from './NumericTextField';
import AppDialogTitle from './AppDialogTitle';
import Dialog from './AppDialog';
import TableStatusRow from './TableStatusRow';
import React,{useEffect,useState} from 'react';
import {Box,Button,DialogActions,DialogContent,Stack,Table,TableBody,TableCell,TableContainer,TableHead,TableRow,TextField,Typography} from '@mui/material';
import Alert from "./AppNotice";
import {requestJSON,buildQueryString} from '../utils/apiClient';
import {useAppActions} from '../context/AppContext';
import {tenureRecognitionText} from '../constants/tenureRecognition';
import {emitWorkspaceDataChanged} from '../utils/workspaceDataEvents';

export default function TenureRecognitionDialog({open,onClose,orgId,employeeId,languageCode}){
 return open?<Editor key={`${orgId}:${employeeId}`} {...{onClose,orgId,employeeId,languageCode}}/>:null;
}
function Editor({onClose,orgId,employeeId,languageCode}){
 const t=tenureRecognitionText[languageCode]||tenureRecognitionText.en,{showNotification}=useAppActions();
 const [data,setData]=useState(null),[years,setYears]=useState('0'),[month,setMonth]=useState(''),[reason,setReason]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState(''),[clientKey,setClientKey]=useState(()=>crypto.randomUUID());
 const path=`/employees/${employeeId}/tenure-recognition${buildQueryString({orgId})}`;
 useEffect(()=>{let alive=true;requestJSON(path,{skipCache:true}).then(result=>{if(alive){setData(result);setYears(String(result.additionalYears));setMonth(result.currentMonth);}}).catch((noticeFailure)=>alive&&setError(explainUserNotice(noticeFailure, t.failed, languageCode)));return()=>{alive=false;};},[path,t.failed]);
 const change=setter=>event=>{setter(event.target.value);setClientKey(crypto.randomUUID());};
 const save=async()=>{if(busy)return;setBusy(true);setError('');try{const result=await requestJSON(path,{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({revision:data.revision,additionalYears:Number(years),effectiveMonth:month,reason,clientKey})});setData(result);setReason('');setClientKey(crypto.randomUUID());showNotification(t.saved,'success');emitWorkspaceDataChanged({orgId,source:'employee-tenure-recognition',topics:['employees','salary-system','payroll-sources'],employeeIds:[employeeId]});}catch(e){setError(explainUserNotice(e, e?.status===409?t.conflict:t.failed, languageCode));}finally{setBusy(false);}};
 const valid=/^\d{1,3}$/.test(years)&&Number(years)<=100&&month>=data?.currentMonth&&/^\d{4}-(0[1-9]|1[0-2])$/.test(month)&&reason.trim().length>0&&reason.trim().length<=1000;
 return <Dialog open onClose={()=>!busy&&onClose()} fullWidth maxWidth="md"><AppDialogTitle languageCode={languageCode} onClose={onClose} closeDisabled={busy}>{t.title}{data?.employeeName?` · ${data.employeeName}`:''}</AppDialogTitle><DialogContent dividers><Stack spacing={2}>{error&&<Alert severity="error">{error}</Alert>}{data&&<><Typography variant="caption" color="text.secondary">{t.current}: {data.currentMonth}</Typography><Box sx={{display:'grid',gridTemplateColumns:{xs:'1fr',sm:'repeat(3,minmax(0,1fr))'},gap:1}}>{[[t.actual,data.actualYears],[t.additional,data.additionalYears],[t.recognized,data.recognizedYears]].map(([label,value])=><Box key={label}><Typography variant="caption" color="text.secondary">{label}</Typography><Typography fontWeight={600}>{value}</Typography></Box>)}</Box>{data.canEdit&&<><Stack direction={{xs:'column',sm:'row'}} spacing={2}><NumericTextField label={t.additional} value={years} onChange={change(setYears)} disabled={busy} inputProps={{inputMode:'numeric'}}/><TextField type="month" label={t.month} value={month} onChange={change(setMonth)} disabled={busy} InputLabelProps={{shrink:true}} inputProps={{min:data.currentMonth}}/></Stack><TextField label={t.reason} value={reason} onChange={change(setReason)} disabled={busy} multiline minRows={2} inputProps={{maxLength:1000}} required/></>}<Typography variant="subtitle2">{t.history}</Typography><TableContainer><Table data-table-kind="summary" size="small"><TableHead><TableRow><TableCell>{t.month}</TableCell><TableCell align="right">{t.additional}</TableCell><TableCell>{t.reason}</TableCell></TableRow></TableHead><TableBody>{data.history.map(row=><TableRow key={row.id}><TableCell sx={{whiteSpace:'nowrap'}}>{row.effectiveMonth}</TableCell><TableCell align="right">{formatNumericValue(row.additionalYears)}</TableCell><TableCell sx={{overflowWrap:'anywhere'}}>{row.reason}</TableCell></TableRow>)}{!data.history.length&&<TableStatusRow colSpan={3} languageCode={languageCode} state="empty"/>}</TableBody></Table></TableContainer></>}</Stack></DialogContent><DialogActions><Button disabled={busy} onClick={onClose}>{t.close}</Button>{data?.canEdit&&<Button variant="contained" disabled={busy||!valid} onClick={save}>{t.save}</Button>}</DialogActions></Dialog>;
}
