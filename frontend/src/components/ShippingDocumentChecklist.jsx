import {voyageText} from '../constants/shippingVoyage.mjs';
import {TableActionsCell,TableActionsHeader} from './TableActions';
import ShippingBillFile from './ShippingBillFile';
import AppDialog from './AppDialog';
import {DialogTitle,DialogContent,DialogActions,MenuItem,TextField} from '@mui/material';
import {DocumentStatus,DocumentReviewStatus} from './ShippingDocumentStatus';
import ShippingDocumentRemovalDialog from './ShippingDocumentRemovalDialog';
import DeleteActionButton from './DeleteActionButton';
import EditIcon from '@mui/icons-material/EditNote';
import {isExportHouse,shippingTradeDirection} from '../utils/shippingTradeDirection.mjs';
import UploadIcon from '@mui/icons-material/UploadFileOutlined';
import CloseIcon from '@mui/icons-material/Close';
import OpenIcon from '@mui/icons-material/VisibilityOutlined';
import OriginalIcon from '@mui/icons-material/DescriptionOutlined';
import ShippingDocumentReview from './ShippingDocumentReview';
import InformationButton from './InformationButton';
import {reviewRepeatText,shippingDocumentReviewText,reviewSourceHelp} from '../constants/shippingDocumentReview';
import useUnsavedChanges from '../hooks/useUnsavedChanges';
import {isDefinitiveRequestError} from '../utils/requestFailure.mjs';
import React,{useEffect,useRef,useState} from 'react';
import {Box,Button,IconButton,Stack,Table,TableBody,TableCell,TableContainer,TableHead,TableRow,Tooltip} from '@mui/material';
import EntityDetailSection from './EntityDetailSection';
import AppNotice from './AppNotice';
import {requestJSON,buildQueryString} from '../utils/apiClient';
import {shippingDocumentEntryText} from '../constants/shippingDocumentEntry';
import {shippingTradeText} from '../constants/shippingTrade';
import {freightText} from '../constants/freight';
import {shippingDocumentRows} from '../utils/shippingDocumentRows.mjs';

export default function ShippingDocumentChecklist({job,onImportsChange,polling=true,workDirty,companyCountry,orgId,languageCode,disabled,onCreateBill,onOpenBill,onManage,onChanged,refreshKey=0,canCreateBills=true,onStateChange}){
 const t=shippingDocumentEntryText[languageCode]||shippingDocumentEntryText.en,trade=shippingTradeText[languageCode]||shippingTradeText.en,f=freightText[languageCode]||freightText.en;
 const indicatorWidth=languageCode==='ko'?40:languageCode==='vi'?84:64;
 const reviewRequest=useRef(null);
 const reviewText=shippingDocumentReviewText[languageCode]||shippingDocumentReviewText.en,endpoint='/freight/transport-jobs/'+job.id;
 const [reviews,setReviews]=useState([]),[reviewBusy,setReviewBusy]=useState(false),[reviewUncertain,setReviewUncertain]=useState(false),[reviewError,setReviewError]=useState(false),reviewLock=useRef(false),live=useRef(true);
 const [confirmError,setConfirmError]=useState(null);
 const confirmReview=async (id,input)=>{
  if(reviewLock.current)return;
  reviewLock.current=true;
  setReviewBusy(true);
  setConfirmError(null);
  try{
   const result=await requestJSON(endpoint+'/document-reviews/'+encodeURIComponent(id)+'/confirm'+buildQueryString({orgId}),{method:'POST',body:JSON.stringify(input)});
   if(live.current){setReviews(result.rows);if(input.choices.some(side=>side!=='keep'))onChanged?.();}
  }catch(error){
   if(live.current){setConfirmError({id,code:error?.code||error?.message});setReload(value=>value+1);}
  }finally{
   reviewLock.current=false;
   if(live.current)setReviewBusy(false);
  }
 };
 const [reviewAnchor,setReviewAnchor]=useState(null);
 const [originalRows,setOriginalRows]=useState(null),[originalId,setOriginalId]=useState('');
 const [removeRows,setRemoveRows]=useState(null),[fileState,setFileState]=useState({busy:false,uncertain:false});
 const billRevision=(job.bills||[]).map(row=>row.id+':'+row.version).join(',');
 useEffect(()=>{if(reviewAnchor&&!reviewAnchor.el.isConnected)setReviewAnchor(null);},[billRevision,reviewAnchor]);
 useUnsavedChanges(reviewBusy||reviewUncertain);
 useEffect(()=>{live.current=true;return()=>{live.current=false;};},[]);
 useEffect(()=>{onStateChange?.({jobId:job.id,orgId,version:job.version,reviews,busy:reviewBusy||fileState.busy,uncertain:reviewUncertain||fileState.uncertain});},[job.id,orgId,job.version,reviews,reviewBusy,reviewUncertain,fileState,onStateChange]);
 const [repeatIds,setRepeatIds]=useState(null);
 const repeatText=reviewRepeatText[languageCode]||reviewRepeatText.en;
 const startReview=()=>{
  const completed=reviews.filter(row=>row.status==='READY'&&!row.stale).map(row=>row.id);
  if(!reviewRequest.current&&completed.length)setRepeatIds(completed);
  else void requestReview();
 };
 const requestReview=async(ids=[])=>{if(reviewLock.current)return;reviewLock.current=true;setReviewBusy(true);setReviewError(false);setRepeatIds(null);reviewRequest.current??={clientKey:crypto.randomUUID(),repeatIds:ids};try{const result=await requestJSON(endpoint+'/document-reviews'+buildQueryString({orgId}),{method:'POST',body:JSON.stringify(reviewRequest.current)});reviewRequest.current=null;if(live.current){setReviews(result.rows);setReviewUncertain(false);setReload(value=>value+1);onChanged?.();}}catch(error){if(live.current){if(isDefinitiveRequestError(error))reviewRequest.current=null;setReviewError(true);setReviewUncertain(!isDefinitiveRequestError(error));}}finally{reviewLock.current=false;if(live.current)setReviewBusy(false);}};
 const [imports,setImports]=useState([]),[error,setError]=useState(false),[reload,setReload]=useState(0),known=useRef(null);
 useEffect(()=>{setImports([]);setReviews([]);},[orgId,job.id,job.version,billRevision]);
 useEffect(()=>{
  if(!polling)return;
  let active=true,timer,failures=0;
  const controller=new AbortController();
  known.current=null;setError(null);
  const paths=['bl-imports','document-reviews'];
  const pending=new Set();
  const load=async(targets=paths)=>{
   const results=await Promise.allSettled(targets.map(path=>requestJSON(endpoint+'/'+path+buildQueryString({orgId}),{
    skipCache:true,skipGlobalLoading:true,cache:'no-store',signal:controller.signal
   })));
   if(!active)return;
   const retry=[];
   let terminal=null,temporary=null;
   results.forEach((response,index)=>{
    const path=targets[index];
    if(response.status==='rejected'||!Array.isArray(response.value?.rows)){
     const cause=response.reason??new Error('Invalid document list response'),status=cause.status;
     if(!status||status>=500||status===408||status===429||(status===499&&cause.details?.reason==='request_timeout')){
      retry.push(path);temporary=cause;
     }else terminal=cause;
     return;
    }
    const result=response.value;
    if(result.rows.some(row=>['PENDING','PROCESSING'].includes(row.status)))pending.add(path);
    else pending.delete(path);
    if(path==='document-reviews'){setReviews(result.rows);return;}
    setImports(result.rows);onImportsChange?.(result.rows);
    const ids=result.rows.map(row=>row.registeredBillId).filter(Boolean),missing=ids.some(id=>!(job.bills||[]).some(row=>row.id===id));
    const revision=JSON.stringify([ids,result.jobVersion]);
    if((missing||result.jobVersion>job.version)&&revision!==known.current){known.current=revision;onChanged?.();}
   });
   if(terminal){setError(terminal);return;}
   if(retry.length){
    failures++;
    if(failures>=3){setError(temporary);return;}
    const delay=failures===1?1500:4000;
    timer=setTimeout(()=>load(retry),delay);
    return;
   }
   failures=0;setError(null);
   if(pending.size)timer=setTimeout(()=>load(),5000);
  };
  if(job.receiptStatus==='ACCEPTED'&&job.status!=='CANCELLED')void load();
  return()=>{active=false;clearTimeout(timer);controller.abort();};
 },[orgId,job.id,job.version,refreshKey,reload,billRevision,onImportsChange,polling]);
 const label=kind=>kind==='MASTER'?(job.mode==='AIR'?'Master AWB':'Master BL'):kind==='HOUSE'?(job.mode==='AIR'?'House AWB':'House BL'):trade[kind]||f[kind]||kind;
 const documentRows=shippingDocumentRows(job,imports);
 const reviewTargets=kind=>{
  const source=documentRows.find(item=>item.kind===kind);
  const items=[...(source?.bills||[]),...(source?.documents||[])];
  for(const review of reviews)if(review.kind===kind&&!items.some(item=>item.id===review.billId)){
   items.push({id:review.billId,number:review.number});
  }
  return items.map(item=>{
   const fileId=item.data?.sourceImportId||source?.analyses.find(file=>file.id===item.id||file.registeredBillId===item.id)?.id;
   return {...item,originalId:job.removedImportIds?.includes(fileId)?null:fileId};
  });
 };
 const hasReviewTargets=documentRows.some(r=>r.bills.length||r.documents.length||r.analyses.length);
 const hasHouseEditor=isExportHouse(job,companyCountry,'HOUSE');
 return <EntityDetailSection title={t.title} actions={hasReviewTargets&&<Button type="button" size="small" title={reviewText.fullReview} disabled={reviewBusy||disabled&&!reviewUncertain} onClick={startReview}>{reviewUncertain?reviewText.retry:reviewText.request}</Button>}><Stack data-shipping-document-checklist spacing={1.25}>
  {imports.filter(item=>item.registrationError==='FREIGHT_VOYAGE_MISMATCH'&&!item.registeredBillId).map(item=><Box key={item.id} role="alert" sx={{color:'warning.main',overflowWrap:'anywhere'}}>{item.fileName} · {voyageText(languageCode).mismatch}</Box>)}
  {repeatIds&&<AppDialog open maxWidth="sm" onClose={()=>setRepeatIds(null)}>
   <DialogTitle>{repeatText.question}</DialogTitle>
   <DialogContent>{repeatText.hint}</DialogContent>
   <DialogActions>
    <Button onClick={()=>setRepeatIds(null)}>{repeatText.cancel}</Button>
    <Button disabled={disabled||reviewBusy} onClick={()=>requestReview(repeatIds)}>{repeatText.repeat}</Button>
    <Button variant="contained" disabled={disabled||reviewBusy} onClick={()=>requestReview()}>{repeatText.skip}</Button>
   </DialogActions>
  </AppDialog>}
  {reviewError&&<AppNotice severity="error" action={<Button disabled={reviewBusy} onClick={startReview}>{reviewText.retry}</Button>}>{reviewText.failed}</AppNotice>}
  {error&&<Box role="status" data-document-load-error sx={{display:'flex',alignItems:'center',gap:1,color:'text.secondary',fontSize:'0.875rem'}}>
   {t.failedLoad}
   <Button type="button" size="small" onClick={()=>setReload(value=>value+1)}>{t.retry}</Button>
  </Box>}
  <TableContainer><Table size="small" aria-label={t.title} data-table-kind="summary" data-table-layout="fixed" sx={{tableLayout:'fixed',minWidth:(hasHouseEditor?264:232)+2*indicatorWidth,'& thead th':{whiteSpace:'nowrap'},'& th,& td':{px:.5,py:.5},'& tr > :first-child':{pl:0},'& tr > :last-child':{pr:0}}}>
   <TableHead><TableRow><TableCell>{t.document}</TableCell><TableCell align="center" sx={{width:indicatorWidth}}>{t.status}</TableCell><TableCell align="center" sx={{width:indicatorWidth}}>{t.review}</TableCell><TableActionsHeader languageCode={languageCode} sx={{width:hasHouseEditor?168:136}}/></TableRow></TableHead>
   <TableBody>{documentRows.filter(row=>!['MASTER','HOUSE'].includes(row.kind)||job.service!=='EXPRESS'&&['SEA','AIR'].includes(job.mode)||row.bills.length).map(row=>{
    const exportHouse=hasHouseEditor&&row.kind==='HOUSE';
    const write=exportHouse||['DO','POD','MANIFEST'].includes(row.kind)&&shippingTradeDirection(job,companyCountry)==='IMPORT';
    const isBill=['MASTER','HOUSE'].includes(row.kind),exists=row.bills.length||row.documents.length||row.analyses.length;
    return <TableRow key={row.kind} data-shipping-document-kind={row.kind} sx={{height:40}}>
     <TableCell component="th" scope="row"><Box component="span" title={label(row.kind)} sx={{display:'block',overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap',fontWeight:600}}>{label(row.kind)}</Box></TableCell>
     <TableCell align="center"><DocumentStatus row={row} t={t}/></TableCell>
     <TableCell align="center"><DocumentReviewStatus rows={reviews.filter(item=>item.kind===row.kind)} bills={reviewTargets(row.kind)} t={reviewText} label={label(row.kind)+' \u00b7 '+t.review} onOpen={event=>setReviewAnchor({el:event.currentTarget,kind:row.kind})}/></TableCell>
     <TableActionsCell languageCode={languageCode} showOpen={false}><Box data-shipping-document-actions sx={{display:'flex',justifyContent:'flex-end',flexWrap:'nowrap','& > span':{display:'inline-flex'},'& .MuiIconButton-root':{width:32,minWidth:32,height:32,p:.5,flexShrink:0}}}>
      {row.files>0&&isBill&&<Tooltip title={t.original}><span><IconButton size="small" sx={{p:.5}} disabled={disabled} aria-label={label(row.kind)+' \u00b7 '+t.original} onClick={()=>{const files=row.analyses;setOriginalRows(files);setOriginalId(files[0]?.id||row.bills.find(bill=>bill.data?.sourceImportId)?.data.sourceImportId);}}><OriginalIcon fontSize="small"/></IconButton></span></Tooltip>}
      {!!exists&&<Tooltip title={t.open}><span><IconButton size="small" sx={{p:.5}} disabled={disabled} aria-label={label(row.kind)+' \u00b7 '+t.open} onClick={()=>isBill?onOpenBill(row.kind):onManage(row.kind)}><OpenIcon fontSize="small"/></IconButton></span></Tooltip>}
      <Tooltip title={write?trade.write:t.add}><span><IconButton size="small" sx={{p:.5}} color="primary" disabled={disabled||!canCreateBills&&isBill} aria-label={label(row.kind)+' \u00b7 '+ (write?trade.write:t.add)} onClick={()=>isBill?onCreateBill(row.kind):onManage(row.kind,write)}>{write?<EditIcon fontSize="small"/>:<UploadIcon fontSize="small"/>}</IconButton></span></Tooltip>
      {exportHouse&&<Tooltip title={t.ai}><span><IconButton size="small" disabled={disabled||!canCreateBills} aria-label={label(row.kind)+' · '+t.ai} onClick={()=>onCreateBill(row.kind,'AI')}><UploadIcon fontSize="small"/></IconButton></span></Tooltip>}
      {(row.analyses.length>0||row.documents.length>0)&&<DeleteActionButton title={t.remove} aria-label={label(row.kind)+' · '+t.remove} disabled={disabled} onClick={()=>setRemoveRows([...row.analyses.filter(item=>item.kind!=='REFERENCE').map(item=>({...item,sourceKind:'IMPORT'})),...row.documents.map(item=>({...item,sourceKind:'DOCUMENT'}))])}/>}
     </Box></TableActionsCell>
    </TableRow>;
   })}</TableBody>
  </Table></TableContainer>
  {removeRows&&<ShippingDocumentRemovalDialog records={removeRows} jobId={job.id} orgId={orgId} languageCode={languageCode} disabled={disabled} onClose={()=>setRemoveRows(null)} onStateChange={setFileState} onChanged={()=>{setReload(n=>n+1);onChanged?.();}}/>}
  {originalRows&&originalId&&<AppDialog open fullWidth maxWidth="lg" onClose={()=>setOriginalRows(null)}><DialogTitle>{t.original}</DialogTitle><DialogContent>{originalRows.length>1&&<TextField select fullWidth value={originalId} onChange={event=>setOriginalId(event.target.value)}>{originalRows.map(row=><MenuItem key={row.id} value={row.id}>{row.fileName}</MenuItem>)}</TextField>}<ShippingBillFile jobId={job.id} orgId={orgId} importId={originalId} languageCode={languageCode}/></DialogContent></AppDialog>}
  <AppDialog data-result-dialog="document" open={Boolean(reviewAnchor)} fullWidth maxWidth="lg" onClose={()=>setReviewAnchor(null)}
    slotProps={{paper:{sx:{m:{xs:1,sm:3},width:'100%',maxHeight:'calc(100dvh - 48px)'}}}}>
   <DialogTitle sx={{display:'flex',alignItems:'center',justifyContent:'space-between'}}>
    <Stack component="span" direction="row" alignItems="center" gap={1}>
     <span>{reviewAnchor&&label(reviewAnchor.kind)} · {reviewText.request}</span>
     <InformationButton content={reviewSourceHelp} languageCode={languageCode}/>
    </Stack>
    <IconButton aria-label={t.close} onClick={()=>setReviewAnchor(null)}><CloseIcon/></IconButton>
   </DialogTitle>
   <DialogContent dividers sx={{p:{xs:1,sm:3}}}>
    {reviewAnchor&&<ShippingDocumentReview key={[orgId,job.id,reviewAnchor.kind].join(":")} jobId={job.id} orgId={orgId} workDirty={workDirty} onConfirm={confirmReview} disabled={disabled||reviewBusy||reviewUncertain} confirmError={confirmError} rows={reviews.filter(row=>row.kind===reviewAnchor.kind)} bills={reviewTargets(reviewAnchor.kind)} languageCode={languageCode}/>}
   </DialogContent>
  </AppDialog>
 </Stack></EntityDetailSection>;
}
