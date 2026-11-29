import React,{useEffect,useState} from 'react';
import {Button,Stack,Typography} from '@mui/material';
import ListDetailDialog from './ListDetailDialog';
import DialogRecordList from './DialogRecordList';
import SearchInput from './SearchInput';
import {requestJSON,buildQueryString} from '../utils/apiClient';
import {evidenceSplitText} from '../constants/evidenceSplit';
import {evidenceFileName,nasEvidence} from '../utils/evidenceAttachments.mjs';
export default function EvidenceSourcePicker({orgId,languageCode,onClose,onSelect,disabled,excluded=[]}){
 const t=evidenceSplitText[languageCode]||evidenceSplitText.en;
 const [rows,setRows]=useState([]),[selected,setSelected]=useState(null),[search,setSearch]=useState(''),[loading,setLoading]=useState(true),[error,setError]=useState(false),[retry,setRetry]=useState(0);
 useEffect(()=>{let live=true;setLoading(true);setError(false);const timer=setTimeout(()=>requestJSON('/evidence-sources'+buildQueryString({orgId,search}),{skipCache:true}).then(value=>{if(live){setRows(value);setSelected(null);}}).catch(()=>{if(live)setError(true);}).finally(()=>{if(live)setLoading(false);}),180);return()=>{live=false;clearTimeout(timer);};},[orgId,search,retry]);
 const canApply=nasEvidence(selected)&&!loading&&!error&&!disabled&&!excluded.includes(selected.id)&&/[1-9]/.test(selected.remaining);
 return <ListDetailDialog open title={t.load} onClose={onClose} languageCode={languageCode}
  search={<SearchInput value={search} placeholder={t.search} onChange={event=>setSearch(event.target.value)}/>}
  list={<DialogRecordList rows={rows} columns={[{key:'reference',label:t.title,value:row=>row.reference||evidenceFileName(row)},{key:'currency',label:t.currency,value:row=>row.currency},{key:'remaining',label:t.remaining,value:row=>row.remaining}]} selectedKey={selected?.id} onSelect={setSelected} loading={loading} error={error} onRetry={()=>setRetry(v=>v+1)} languageCode={languageCode}/>}
  detail={selected&&<Stack spacing={2}><Typography sx={{overflowWrap:'anywhere'}}>{nasEvidence(selected)?evidenceFileName(selected):selected.path}</Typography>{['total','used','remaining'].map(key=><Typography key={key}>{t[key]}: {selected[key]} {selected.currency}</Typography>)}</Stack>}
  actions={<><Button onClick={onClose}>{t.cancel}</Button><Button data-page-primary variant="contained" disabled={!canApply} onClick={()=>onSelect({path:selected.path,reference:selected.reference,sourceId:selected.id,allocationAmount:selected.remaining})}>{t.apply}</Button></>}/>
}
