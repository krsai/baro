import {explainUserNotice} from '../utils/userNotice';
import React,{useEffect,useRef,useState} from 'react';
import {Button,DialogActions,DialogContent,DialogTitle,Stack,Typography} from '@mui/material';
import Dialog from './AppDialog';
import Alert from './AppNotice';
import PageSettingsButton from './PageSettingsButton';
import SaveButton from './SaveButton';
import SearchInput from './SearchInput';
import TargetSelectionPanels from './TargetSelectionPanels';
import {getStaticOptionLabel} from '../constants/staticOptionRegistry';
import {usePageDialogs} from './PageDialogProvider';
import {useAppActions} from '../context/AppContext';
import useUnsavedChanges from '../hooks/useUnsavedChanges';
import {requestJSON,buildQueryString} from '../utils/apiClient';
import {emitWorkspaceDataChanged} from '../utils/workspaceDataEvents';
import {approvalParticipationText} from '../constants/approvalParticipation';
const checkedData=value=>{if(!value||!Array.isArray(value.employees)||value.employees.some(row=>!Number.isSafeInteger(row.id)||!Number.isSafeInteger(row.revision)||typeof row.excluded!=='boolean'))throw Error('INVALID_APPROVAL_PARTICIPATION');return value;};
const searchKey=value=>String(value||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/đ/g,'d').replace(/Đ/g,'D').toLocaleLowerCase();
const pageSize=25;
export default function ApprovalParticipationSettings({orgId,languageCode,disabled=false,onSaved}){
 const t=approvalParticipationText[languageCode]||approvalParticipationText.en,dialogs=usePageDialogs(),{showNotification}=useAppActions();
 const [open,setOpen]=useState(false),[data,setData]=useState(null),[changes,setChanges]=useState({}),[search,setSearch]=useState(''),[pages,setPages]=useState([0,0]),[loading,setLoading]=useState(false),[saving,setSaving]=useState(false),[error,setError]=useState(''),[reload,setReload]=useState(0);
 const dirty=Object.keys(changes).length>0,locked=loading||saving,saveLock=useRef(false),generation=useRef(0),scope=useRef(orgId);scope.current=orgId;
 useUnsavedChanges(open&&(dirty||saving));
 useEffect(()=>{generation.current++;setOpen(false);setData(null);setChanges({});setSearch('');setPages([0,0]);setError('');setSaving(false);saveLock.current=false;},[orgId]);
 useEffect(()=>{if(!open)return;let alive=true;setLoading(true);requestJSON('/approval-participation'+buildQueryString({orgId}),{skipCache:true}).then(checkedData).then(value=>{if(alive){setData(value);setChanges(current=>Object.fromEntries(Object.entries(current).flatMap(([id,change])=>{const latest=value.employees.find(row=>row.id===Number(id));return latest&&latest.excluded!==change.excluded?[[id,{...change,revision:latest.revision}]]:[];})));setError('');}}).catch((noticeFailure)=>{if(alive)setError(explainUserNotice(noticeFailure, t.failed, languageCode));}).finally(()=>{if(alive)setLoading(false);});return()=>{alive=false;};},[open,orgId,reload]);
 const close=async()=>{if(saving)return;if(dirty&&!await dialogs.confirm(t.discard,{purpose:'discard'}))return;setOpen(false);setChanges({});};
 const move=(row,excluded)=>{if(locked||error||row.automaticExcluded)return;setChanges(current=>{const next={...current},original=data.employees.find(employee=>employee.id===row.id);if(excluded===original.excluded)delete next[row.id];else next[row.id]={id:row.id,revision:original.revision,excluded};return next;});};
 const save=async()=>{if(saveLock.current||locked||!dirty||error)return;const company=orgId,epoch=generation.current;saveLock.current=true;setSaving(true);try{const value=await requestJSON('/approval-participation'+buildQueryString({orgId}),{method:'PUT',body:JSON.stringify({changes:Object.values(changes)})}).then(checkedData);if(scope.current!==company||generation.current!==epoch)return;setData(value);setChanges({});setError('');showNotification(t.saved,'success');emitWorkspaceDataChanged({orgId,source:'approval-participation',topics:['approval-settings','expense-approval-settings','expense-approvals','change-approvals','work-time','inventory','employees']});onSaved?.();}catch(failure){if(scope.current===company&&generation.current===epoch)setError(explainUserNotice(failure, failure.message==='APPROVAL_PARTICIPATION_CHANGED'?t.changed:t.failed, languageCode));}finally{if(scope.current===company&&generation.current===epoch){saveLock.current=false;setSaving(false);}}};
 const rows=(data?.employees||[]).filter(row=>searchKey([row.name,row.employeeNo].join(' ')).includes(searchKey(search.trim()))).map(row=>({...row,title:row.name,subtitle:[row.employeeNo,getStaticOptionLabel('orgMembershipStatus',row.status,'',languageCode),row.automaticExcluded?t.automaticExcluded:null].filter(Boolean).join(' / '),excluded:changes[row.id]?.excluded??row.excluded}));
 const groups=[false,true].map((excluded,index)=>{const filtered=rows.filter(row=>row.excluded===excluded),page=Math.min(pages[index],Math.max(0,Math.ceil(filtered.length/pageSize)-1));return {excluded,page,hasMore:(page+1)*pageSize<filtered.length,rows:filtered.slice(page*pageSize,(page+1)*pageSize)};});
 return <><PageSettingsButton label={t.title} disabled={disabled||!orgId} onClick={()=>{setOpen(true);setData(null);setChanges({});setSearch('');setPages([0,0]);setError('');}}/>
 <Dialog open={open} onClose={close} fullWidth maxWidth="lg" aria-labelledby="approval-participation-title"><DialogTitle id="approval-participation-title">{t.title}</DialogTitle>
 <DialogContent><Stack spacing={2}>
  <Typography variant="body2">{t.help}</Typography>
  {error&&<Alert severity="error" action={<Button disabled={locked} onClick={()=>setReload(value=>value+1)}>{t.retry}</Button>}>{error}</Alert>}
  <SearchInput value={search} onChange={event=>{setSearch(event.target.value);setPages([0,0]);}} placeholder={t.search} disabled={saving}/>
  <TargetSelectionPanels groups={groups} languageCode={languageCode} loading={loading} disabled={saving||!!error} onMove={move} isChanged={row=>Boolean(changes[row.id])} onPageChange={(excluded,page)=>setPages(current=>current.map((value,index)=>index===Number(excluded)?page:value))}/>
 </Stack></DialogContent>
 <DialogActions><Button disabled={saving} onClick={close}>{t.close}</Button><SaveButton loading={saving} disabled={loading||!!error||!dirty} onClick={save}>{t.save}</SaveButton></DialogActions></Dialog></>;
}
