import React,{useEffect,useRef,useState} from 'react';
import {Box,Button,Checkbox,DialogActions,DialogContent,DialogTitle,Stack,Tab,Tabs,Table,TableBody,TableCell,TableContainer,TableHead,TableRow,Typography} from '@mui/material';
import Dialog from './AppDialog';
import Alert from './AppNotice';
import PageSettingsButton from './PageSettingsButton';
import SaveButton from './SaveButton';
import SearchInput from './SearchInput';
import TableStatusRow from './TableStatusRow';
import {getStaticOptionLabel} from '../constants/staticOptionRegistry';
import {usePageDialogs} from './PageDialogProvider';
import {useAppActions} from '../context/AppContext';
import {useAuth} from '../context/AuthContext';
import useUnsavedChanges from '../hooks/useUnsavedChanges';
import {requestJSON,buildQueryString} from '../utils/apiClient';
import {emitWorkspaceDataChanged} from '../utils/workspaceDataEvents';
import {canAccessFeature} from '../utils/accessControl';
import PayrollSettingsDialog from '../pages/App/payroll/PayrollSettingsDialog';

import {approvalParticipationText} from '../constants/approvalParticipation';
const checkedData=value=>{if(!value||!Array.isArray(value.employees)||value.employees.some(row=>!Number.isSafeInteger(row.id)||!Number.isSafeInteger(row.revision)||typeof row.excluded!=='boolean'))throw Error('INVALID_APPROVAL_PARTICIPATION');return value;};
export default function ApprovalParticipationSettings({orgId,languageCode,disabled=false,onSaved}){
 const t=approvalParticipationText[languageCode]||approvalParticipationText.en,dialogs=usePageDialogs(),{showNotification}=useAppActions(),auth=useAuth();
 const [open,setOpen]=useState(false),[tab,setTab]=useState(0),[data,setData]=useState(null),[changes,setChanges]=useState({}),[search,setSearch]=useState(''),[loading,setLoading]=useState(false),[saving,setSaving]=useState(false),[error,setError]=useState(''),[reload,setReload]=useState(0),[payrollState,setPayrollState]=useState({});
 const dirty=Object.keys(changes).length>0,locked=loading||saving||payrollState.locked;
 const saveLock=useRef(false);
 useUnsavedChanges(open&&(dirty||payrollState.dirty||saving||payrollState.locked));
 useEffect(()=>{if(!open)return;let alive=true;setLoading(true);requestJSON('/approval-participation'+buildQueryString({orgId}),{skipCache:true}).then(checkedData).then(value=>{if(alive){setData(value);setChanges(current=>Object.fromEntries(Object.entries(current).flatMap(([id,change])=>{const latest=value.employees.find(row=>row.id===Number(id));return latest&&latest.excluded!==change.excluded?[[id,{...change,revision:latest.revision}]]:[];})));setError('');}}).catch(()=>{if(alive)setError(t.failed);}).finally(()=>{if(alive)setLoading(false);});return()=>{alive=false;};},[open,orgId,reload]);
 const close=async()=>{if(saving||payrollState.locked)return;if((dirty||payrollState.dirty)&&!await dialogs.confirm(t.discard,{purpose:'discard'}))return;setOpen(false);setChanges({});setPayrollState({});};
 const toggle=(row,excluded)=>setChanges(current=>{const next={...current};if(excluded===row.excluded)delete next[row.id];else next[row.id]={id:row.id,revision:row.revision,excluded};return next;});
 const save=async()=>{if(saveLock.current||locked||!dirty||error)return;saveLock.current=true;setSaving(true);try{const value=await requestJSON('/approval-participation'+buildQueryString({orgId}),{method:'PUT',body:JSON.stringify({changes:Object.values(changes)})}).then(checkedData);setData(value);setChanges({});setError('');showNotification(t.saved,'success');emitWorkspaceDataChanged({orgId,source:'approval-participation',topics:['approval-settings','expense-approval-settings','expense-approvals','change-approvals','work-time','inventory','employees']});onSaved?.();}catch(failure){setError(failure.message==='APPROVAL_PARTICIPATION_CHANGED'?t.changed:t.failed);}finally{saveLock.current=false;setSaving(false);}};
 const canPayroll=canAccessFeature('PAYROLL',auth),rows=(data?.employees||[]).filter(row=>[row.name,row.employeeNo].some(value=>String(value||'').toLocaleLowerCase().includes(search.toLocaleLowerCase())));
 return <><PageSettingsButton label={t.title} disabled={disabled||!orgId} onClick={()=>{setOpen(true);setTab(0);setData(null);setChanges({});setSearch('');setPayrollState({});}}/>
 <Dialog open={open} onClose={close} fullWidth maxWidth="lg" aria-labelledby="approval-participation-title"><DialogTitle id="approval-participation-title">{t.title}</DialogTitle>
 <Tabs value={tab} onChange={(_,value)=>setTab(value)} variant="scrollable"><Tab label={t.approval} disabled={locked||payrollState.dirty}/>{canPayroll&&<Tab label={t.payroll} disabled={locked||dirty}/>}</Tabs>
 {tab===0?<DialogContent><Stack spacing={2}><Typography variant="body2">{t.help}</Typography>{error&&<Stack direction="row"><Alert severity="error">{error}</Alert><Button disabled={locked} onClick={()=>setReload(value=>value+1)}>{t.retry}</Button></Stack>}
 <SearchInput value={search} onChange={event=>setSearch(event.target.value)} placeholder={t.search}/>
 <TableContainer><Table data-table-kind="entry" size="small"><TableHead><TableRow><TableCell>{t.name}</TableCell><TableCell>{t.number}</TableCell><TableCell>{t.status}</TableCell><TableCell align="right">{t.exclude}</TableCell></TableRow></TableHead><TableBody>{rows.map(row=><TableRow key={row.id}><TableCell>{row.name}</TableCell><TableCell>{row.employeeNo||'—'}</TableCell><TableCell>{getStaticOptionLabel('orgMembershipStatus',row.status,'?',languageCode)}</TableCell><TableCell align="right"><Checkbox checked={changes[row.id]?.excluded??row.excluded} disabled={locked||!!error} onChange={event=>toggle(row,event.target.checked)} inputProps={{'aria-label':t.exclude+' '+row.name}}/></TableCell></TableRow>)}{loading&&<TableStatusRow colSpan={4} state="loading" languageCode={languageCode}/>} {!loading&&!error&&!rows.length&&<TableStatusRow colSpan={4} languageCode={languageCode} message={t.empty}/>}</TableBody></Table></TableContainer></Stack></DialogContent>:
 <Box sx={{minHeight:0,overflowY:'auto'}}><PayrollSettingsDialog embedded open orgId={orgId} languageCode={languageCode} onStateChange={setPayrollState} onSaved={()=>setReload(value=>value+1)} showNotification={showNotification}/></Box>}
 <DialogActions><Button disabled={locked} onClick={close}>{t.close}</Button>{tab===0&&<SaveButton loading={saving} disabled={loading||!!error||!dirty} onClick={save}>{t.save}</SaveButton>}</DialogActions></Dialog></>;
}
