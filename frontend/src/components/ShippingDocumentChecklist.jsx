import React,{useEffect,useRef,useState} from 'react';
import {Box,Button,Stack,Typography} from '@mui/material';
import EntityDetailSection from './EntityDetailSection';
import AppNotice from './AppNotice';
import {requestJSON,buildQueryString} from '../utils/apiClient';
import {shippingDocumentEntryText} from '../constants/shippingDocumentEntry';
import {shippingTradeText} from '../constants/shippingTrade';
import {freightText} from '../constants/freight';
import {shippingDocumentRows} from '../utils/shippingDocumentRows.mjs';

export default function ShippingDocumentChecklist({job,orgId,languageCode,disabled,onCreateBill,onOpenBill,onManage,onChanged,refreshKey=0,canCreateBills=true}){
 const t=shippingDocumentEntryText[languageCode]||shippingDocumentEntryText.en,trade=shippingTradeText[languageCode]||shippingTradeText.en,f=freightText[languageCode]||freightText.en;
 const [imports,setImports]=useState([]),[error,setError]=useState(false),[reload,setReload]=useState(0),known=useRef(null);
 useEffect(()=>{let active=true,timer;known.current=null;setImports([]);setError(false);
  const load=async()=>{try{const result=await requestJSON('/freight/transport-jobs/'+job.id+'/bl-imports'+buildQueryString({orgId}),{skipCache:true});if(!active)return;setImports(result.rows);setError(false);
   const ids=result.rows.map(row=>row.registeredBillId).filter(Boolean),missing=ids.some(id=>!(job.bills||[]).some(row=>row.id===id));
   if(missing&&JSON.stringify(ids)!==known.current){known.current=JSON.stringify(ids);onChanged?.();}
   if(result.rows.some(row=>['PENDING','PROCESSING'].includes(row.status)))timer=setTimeout(load,5000);
  }catch{if(active)setError(true);}};
  if(job.receiptStatus==='ACCEPTED'&&job.status!=='CANCELLED')void load();
  return()=>{active=false;clearTimeout(timer);};
 },[orgId,job.id,job.version,refreshKey,reload]);
 const label=kind=>kind==='MASTER'?(job.mode==='AIR'?'MAWB':'MBL'):kind==='HOUSE'?(job.mode==='AIR'?'HAWB':'HBL'):trade[kind]||f[kind]||kind;
 return <EntityDetailSection title={t.title}><Stack data-shipping-document-checklist spacing={1.25}>
  {error&&<AppNotice severity="error" action={<Button type="button" onClick={()=>setReload(value=>value+1)}>{t.retry}</Button>}>{t.failedLoad}</AppNotice>}
  {shippingDocumentRows(job,imports).filter(row=>!['MASTER','HOUSE'].includes(row.kind)||job.service!=='EXPRESS'&&['SEA','AIR'].includes(job.mode)||row.bills.length).map(row=>{
   const states=[['files','file'],['complete','complete'],['drafts','draft'],['pending','pending'],['processing','processing'],['failed','failed'],['registrationFailed','registerFailed'],['generated','generated']].filter(([key])=>row[key]).map(([key,text])=>t[text]+(row[key]>1?' '+row[key]:''));
   return <Box key={row.kind} data-shipping-document-kind={row.kind} sx={{pb:1,borderBottom:1,borderColor:'divider'}}><Stack direction="row" alignItems="center" gap={1}><Typography variant="body2" fontWeight={600} sx={{flex:1}}>{label(row.kind)}</Typography>{row.files>0&&['MASTER','HOUSE'].includes(row.kind)&&<Button type="button" size="small" disabled={disabled} onClick={()=>onCreateBill(row.kind,'AI')}>{t.original}</Button>}<Button type="button" size="small" disabled={disabled||!canCreateBills&&['MASTER','HOUSE'].includes(row.kind)&&!row.bills.length} onClick={()=>row.bills.length?onOpenBill(row.bills[0].id):['MASTER','HOUSE'].includes(row.kind)?onCreateBill(row.kind,row.analyses.length?'AI':undefined):onManage(row.kind)}>{row.bills.length||row.documents.length||row.analyses.length?t.open:t.add}</Button></Stack><Typography variant="caption" color="text.secondary">{states.join(' · ')||t.empty}</Typography></Box>;
  })}
 </Stack></EntityDetailSection>;
}
