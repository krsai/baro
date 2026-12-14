import React,{useEffect,useState} from 'react';
import {Button} from '@mui/material';
import LookupSearchDialog from './LookupSearchDialog';
import AppNotice from './AppNotice';
import {requestJSON,buildQueryString} from '../utils/apiClient';
import {evidenceSplitText} from '../constants/evidenceSplit';
import {evidenceFileName,nasEvidence} from '../utils/evidenceAttachments.mjs';
export default function EvidenceSourcePicker({orgId,languageCode,onClose,onSelect,disabled,excluded=[],maxSelected=50}){
 const t=evidenceSplitText[languageCode]||evidenceSplitText.en;
 const [rows,setRows]=useState([]),[selected,setSelected]=useState([]),[search,setSearch]=useState(''),[loading,setLoading]=useState(true),[error,setError]=useState(false),[retry,setRetry]=useState(0);
 const [noticeErrorCause,setNoticeErrorCause]=useState(null);
 useEffect(()=>{let live=true;setLoading(true);(setNoticeErrorCause(null), setError(false));const timer=setTimeout(()=>requestJSON('/evidence-sources'+buildQueryString({orgId,search}),{skipCache:true}).then(value=>{if(live)setRows(value);}).catch((noticeFailure)=>{if(live)(setNoticeErrorCause(noticeFailure), setError(true));}).finally(()=>{if(live)setLoading(false);}),180);return()=>{live=false;clearTimeout(timer);};},[orgId,search,retry]);
 const unavailable=row=>disabled||loading||error||selected.length>=maxSelected&&!selected.some(item=>item.id===row.id)||excluded.includes(row.id)||!nasEvidence(row)||!/[1-9]/.test(row.remaining);
 const canApply=selected.length>0&&!loading&&!error&&!selected.some(unavailable);
 return <LookupSearchDialog open title={t.load} onClose={onClose} languageCode={languageCode}
  query={search} onQueryChange={setSearch} searchLabel={t.search} multiple selected={selected}
  options={rows} filterOptions={items=>items} getOptionDisabled={unavailable} loading={loading}
  feedback={error?<AppNotice cause={noticeErrorCause} languageCode={languageCode} severity="error" action={<Button onClick={()=>setRetry(v=>v+1)}>{t.retry}</Button>}>{t.failed}</AppNotice>:undefined}
  columns={[{key:'reference',label:t.title,value:row=>row.reference||evidenceFileName(row)},{key:'currency',label:t.currency,value:row=>row.currency},{key:'remaining',label:t.remaining,value:row=>row.remaining}]}
  onSelect={row=>setSelected(current=>current.some(item=>item.id===row.id)?current.filter(item=>item.id!==row.id):[...current,row])}
  confirmLabel={t.apply+' ('+selected.length+')'} confirmDisabled={!canApply}
  onConfirm={()=>{if(canApply)onSelect(selected.map(row=>({path:row.path,reference:row.reference,sourceId:row.id,allocationAmount:row.remaining})));}}/>;
}
