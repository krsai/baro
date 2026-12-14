import {explainUserNotice} from '../utils/userNotice';
import {isDefinitiveRequestError} from '../utils/requestFailure.mjs';
import Dialog from './AppDialog';
import TargetSelectionPanels from './TargetSelectionPanels';
import React, {useEffect,useRef,useState} from 'react';
import {Box,Button,DialogActions,DialogContent,DialogTitle,Stack} from '@mui/material';
import Alert from "./AppNotice";
import {usePageDialogs} from './PageDialogProvider';
import SaveButton from './SaveButton';
import PageSettingsButton from './PageSettingsButton';
import SearchInput from './SearchInput';
import {requestJSON,buildQueryString} from '../utils/apiClient';
import {emitWorkspaceDataChanged} from '../utils/workspaceDataEvents';
import {managementTargetText} from '../constants/managementTargets';
import {payrollManagementText} from '../constants/payrollManagement';
import {useAppActions} from '../context/AppContext';

export default function ManagementTargetSettings({orgId,languageCode='en',kind,onSaved,disabled=false,initialSearch='',embedded=false,open:embeddedOpen=false,onStateChange }){
 const t=managementTargetText[languageCode]||managementTargetText.en,payroll=['PAYABLE','EVIDENCE'].includes(kind),dialogs=usePageDialogs(),{showNotification}=useAppActions();
 const [open,setOpen]=useState(false),[q,setQ]=useState(embedded?initialSearch:''),[search,setSearch]=useState(embedded?initialSearch:''),[pages,setPages]=useState([0,0]),[lists,setLists]=useState([{rows:[]},{rows:[]}]),[changes,setChanges]=useState({}),[loading,setLoading]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState(''),[loadError,setLoadError]=useState(false),[reload,setReload]=useState(0),[uncertain,setUncertain]=useState(false);
 const [noticeLoadErrorCause,setNoticeLoadErrorCause]=useState(null);
 const isOpen=embedded?embeddedOpen:open;
 const request=useRef(null),locked=busy||uncertain,dirty=Object.keys(changes).length>0;
 useEffect(()=>{if(q.trim()===search)return;const timer=setTimeout(()=>{setSearch(q.trim());setPages([0,0]);},250);return()=>clearTimeout(timer);},[q,search]);
 useEffect(()=>{
  if(!isOpen||!orgId)return;let live=true;setLoading(true);(setNoticeLoadErrorCause(null), setLoadError(false));
  Promise.all([false,true].map((group,i)=>requestJSON('/management-targets/'+kind+buildQueryString({orgId,excluded:group,q:search,page:pages[i]||0}),{forceRefresh:true,skipCache:true}))).then(result=>{if(live)setLists(result);}).catch((noticeFailure)=>{if(live)(setNoticeLoadErrorCause(noticeFailure), setLoadError(true));}).finally(()=>{if(live)setLoading(false);});
  return()=>{live=false;};
 },[isOpen,orgId,kind,search,pages,reload]);
 useEffect(()=>{onStateChange?.({dirty,locked});},[dirty,locked,onStateChange]);
 const Container=embedded?Box:Dialog;
 const show=()=>{setQ(initialSearch);setSearch(initialSearch);setPages([0,0]);setChanges({});setError('');setUncertain(false);request.current=null;setOpen(true);};
 const close=async()=>{if(locked)return;if(dirty&&!await dialogs.confirm(t.discard,{purpose:'discard'}))return;setOpen(false);};
 const move=(row,excluded)=>{
  if(locked||loading||loadError||row.blocked)return;
  request.current=null;setError('');setChanges(current=>{
   const next={...current},originalExcluded=current[row.id]?.originalExcluded??row.excluded;
   if(excluded===originalExcluded)delete next[row.id];
   else next[row.id]={...row,originalExcluded,excluded,clientKey:crypto.randomUUID()};
   return next;
  });
 };
 const dragEnd=({source,destination,draggableId})=>{
  if(!destination||source.droppableId===destination.droppableId)return;
  const row=changes[draggableId]||lists.flatMap(list=>list.rows||[]).find(row=>String(row.id)===draggableId);
  if(row)move(row,destination.droppableId==='true');
 };
 const save=async()=>{
  if(busy||loading||loadError||!dirty)return;
  request.current??={rows:Object.values(changes).map(({id,revision,snapshotRevision,excluded,clientKey})=>({id,revision,snapshotRevision,excluded,clientKey}))};
  setBusy(true);setError('');
  try{
   await requestJSON('/management-targets/'+kind+buildQueryString({orgId}),{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify(request.current)});
   setChanges({});setUncertain(false);request.current=null;if(embedded)setReload(n=>n+1);else setOpen(false);
   emitWorkspaceDataChanged({orgId,source:payroll?'bank-ledger':'orders',topics:payroll?['bank-ledger','payroll-sources']:['orders','order-shipments','invoice-drafts']});
   onSaved?.();showNotification(t.saved,'success');
  }catch(e){setError(explainUserNotice(e, e?.message||'', languageCode));setUncertain(!isDefinitiveRequestError(e));}finally{setBusy(false);}
 };
 const errorCode=({SHIPPING_CHANGED:'TARGET_CHANGED',SHIPPING_REASON_REQUIRED:'TARGET_REASON_REQUIRED',SHIPPING_ACCESS_DENIED:'TARGET_ACCESS_DENIED'})[error]||error;
 const errorMessage=t[errorCode]||(payrollManagementText[languageCode]||payrollManagementText.en)[errorCode]||t.saveFailed;
 return <>
  {!embedded&&<PageSettingsButton label={t[kind]} disabled={disabled||!orgId} onClick={show}/>}
  <Container {...(embedded?{}:{open,onClose:close,fullWidth:true,maxWidth:'md','aria-labelledby':'target-settings-'+kind})}>
   {!embedded&&<DialogTitle id={'target-settings-'+kind}>{t[kind]}</DialogTitle>}
   <DialogContent><Stack spacing={2}>

    {error&&<Alert severity="error">{uncertain?t.uncertain:errorMessage}</Alert>}
    {loadError&&<Alert cause={noticeLoadErrorCause} languageCode={languageCode} severity="error" action={<Button disabled={locked} onClick={()=>setReload(n=>n+1)}>{t.retry}</Button>}>{t.failed}</Alert>}
    <SearchInput value={q} placeholder={t.search} onChange={e=>setQ(e.target.value)} disabled={locked}/>
    <TargetSelectionPanels languageCode={languageCode} disabled={locked||loadError} loading={loading} onMove={move} onDragEnd={dragEnd} isChanged={row=>Boolean(changes[row.id])} onPageChange={(excluded,page)=>setPages(current=>current.map((value,index)=>index===Number(excluded)?page:value))} groups={[false,true].map((excluded,index)=>({excluded,page:pages[index],hasMore:lists[index].hasMore,rows:[...(lists[index].rows||[]).filter(row=>!changes[row.id]),...Object.values(changes).filter(row=>row.excluded===excluded&&(!search||[row.title,row.subtitle,row.nameKo,row.nameVi,row.reference].join(' ').toLowerCase().includes(search.toLowerCase())))].map(row=>({...row,displaySubtitle:[(languageCode==='ko'?row.nameKo:languageCode==='vi'?row.nameVi:row.subtitle)||row.subtitle,row.reference].filter(Boolean).join(' / ')}))}))}/>


   </Stack></DialogContent>
   <DialogActions><SaveButton loading={busy} disabled={!dirty||loading||loadError} onClick={save}>{uncertain?t.retry:t.save}</SaveButton></DialogActions>
  </Container>
 </>;
}
