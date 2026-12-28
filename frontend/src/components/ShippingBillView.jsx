import {voyageText} from '../constants/shippingVoyage.mjs';
import {shippingOperationText} from '../constants/shippingOperations';
import React,{useEffect,useRef,useState} from 'react';
import {Button,MenuItem,Stack,TextField,Typography,Table,TableBody,TableCell,TableRow,Box} from '@mui/material';
import {shippingBillText} from '../constants/shippingBills';
import ShippingBillFile from './ShippingBillFile';
import {shippingDocumentEntryText} from '../constants/shippingDocumentEntry';

export function billViewRows(bills,imports,kind,preferOriginal=false){
 const rows=bills.filter(row=>row.kind===kind).map(bill=>({id:bill.id,bill,analysis:imports.find(row=>row.id===bill.data?.sourceImportId||row.registeredBillId===bill.id)}));
 // Registration may finish before the refreshed job contains its bill. Keep the selected file until both arrive.
 for(const analysis of imports.filter(row=>row.kind===kind))if(!rows.some(row=>row.analysis?.id===analysis.id))rows.push({id:analysis.id,analysis});
 if(preferOriginal)rows.sort((a,b)=>Number(Boolean(a.bill&&!a.bill.data?.sourceImportId))-Number(Boolean(b.bill&&!b.bill.data?.sourceImportId)));
 return rows;
}
export default function ShippingBillView({job,orgId,languageCode,rows,onEdit,onCorrect,onRetry,disabled,initialId}){
 const [selected,setSelected]=useState(initialId||''),opened=useRef(null),t=shippingDocumentEntryText[languageCode]||shippingDocumentEntryText.en;
 const current=rows.find(row=>row.id===selected||row.analysis?.id===selected)||rows[0];
 useEffect(()=>{if(current?.bill&&!disabled&&opened.current!==current.bill.id){opened.current=current.bill.id;onEdit(current.bill.id);}},[current?.bill?.id,disabled,onEdit]);
 useEffect(()=>{const source=current?.analysis;if(!current?.bill&&source?.status==='READY'&&!source.registeredBillId&&!disabled&&opened.current!=='import:'+source.id){opened.current='import:'+source.id;onCorrect(source);}},[current?.bill?.id,current?.analysis?.id,current?.analysis?.status,current?.analysis?.registeredBillId,disabled,onCorrect]);
 if(!current)return null;
 const labels={...(shippingOperationText[languageCode]||shippingOperationText.en),...(shippingBillText[languageCode]||shippingBillText.en)},data=current.bill?.data||current.analysis?.result?.data||{};
 const fileId=current.analysis?.id||(!job.removedImportIds?.includes(current.bill?.data?.sourceImportId)&&current.bill?.data?.sourceImportId);
 return <Stack spacing={2} data-shipping-bill-view>
  {rows.length>1&&<TextField select label={(current.bill?.kind||current.analysis?.kind)==='HOUSE'?(job.mode==='AIR'?'HAWB':'HBL'):(job.mode==='AIR'?'MAWB':'MBL')} value={current.id} onChange={event=>setSelected(event.target.value)}>{rows.map(row=><MenuItem key={row.id} value={row.id}>{row.bill?.number||row.analysis?.result?.number||row.analysis?.fileName||row.id}</MenuItem>)}</TextField>}
  <Stack direction="row" spacing={2} alignItems="center"><Typography variant="subtitle1">{current.bill?.number||current.analysis?.fileName}</Typography>{current.bill&&<Button disabled={disabled} onClick={()=>onEdit(current.bill.id)}>{t.manual}</Button>}</Stack>
  {current.analysis&&!current.bill&&<Typography variant="body2">{({PENDING:t.pending,PROCESSING:t.processing,FAILED:t.failed,READY:current.analysis.registeredBillId?t.registered:current.analysis.registrationError==='FREIGHT_VOYAGE_MISMATCH'?voyageText(languageCode).mismatch:current.analysis.registrationError?t.registerFailed:t.review})[current.analysis.status]}</Typography>}
  {current.analysis?.status==='FAILED'&&<Button disabled={disabled} onClick={()=>onRetry(current.analysis)}>{t.retry}</Button>}
  {current.analysis?.status==='READY'&&!current.analysis.registeredBillId&&!current.bill&&<Button disabled={disabled} onClick={()=>onCorrect(current.analysis)}>{t.manual}</Button>}
  <Box sx={{display:'grid',gridTemplateColumns:{xs:'minmax(0,1fr)',lg:fileId?'minmax(0,2fr) minmax(0,1fr)':'minmax(0,1fr)'},gap:2,alignItems:'start'}}>
   {fileId&&<ShippingBillFile key={fileId} jobId={job.id} orgId={orgId} importId={fileId} languageCode={languageCode}/>}
   {Object.keys(data).length>0&&<Box sx={{overflowX:'auto'}}><Table data-table-kind="document" size="small"><TableBody>{['shipper','consignee','notify','origin','destination','vessel','voyage','cargo','quantity','unit','weightKg','cbm'].filter(key=>data[key]!==undefined&&data[key]!=='').map(key=><TableRow key={key}><TableCell component="th" scope="row">{labels[key]||key}</TableCell><TableCell sx={{whiteSpace:'pre-wrap',overflowWrap:'anywhere'}}>{String(data[key])}</TableCell></TableRow>)}</TableBody></Table></Box>}
  </Box>
 </Stack>;
}
