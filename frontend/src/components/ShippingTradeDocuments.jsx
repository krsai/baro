import {documentFileName} from '../utils/documentFileName.mjs';
import {usesIncoterms} from '../utils/shippingIncoterms.mjs';
import {explainUserNotice} from '../utils/userNotice';
import NumericTextField from './NumericTextField';
import {isDefinitiveRequestError} from '../utils/requestFailure.mjs';
import {TableActionsHeader,TableActionsCell} from './TableActions';
import {getRowActionsLabel} from '../constants/rowActions';
import VolumeInput from './VolumeInput';
import React,{useEffect,useRef,useState} from 'react';
import {Box,Button,MenuItem,Stack,Table,TableBody,TableCell,TableContainer,TableHead,TableRow,TextField,Typography} from '@mui/material';
import DocumentPreviewDialog from './DocumentPreviewDialog';
import Alert from './AppNotice';
import {useAppActions} from '../context/AppContext';
import EntityDetailSection from './EntityDetailSection';
import InvoiceSheet from './InvoiceSheet';
import InvoiceFormHeader from './InvoiceFormHeader';
import InvoiceDocumentField from './InvoiceDocumentField';
import PageActions from './PageActions';
import SaveButton from './SaveButton';
import TableStatusRow from './TableStatusRow';
import useUnsavedChanges from '../hooks/useUnsavedChanges';
import {requestJSON,buildQueryString} from '../utils/apiClient';
import {shippingTradeText} from '../constants/shippingTrade';
import {shippingTradeDirection} from '../utils/shippingTradeDirection.mjs';
import ShippingOperationalForm from './ShippingOperationalForm';
import ShippingFileConversion,{fileLabels} from './ShippingFileConversion';
import {titles,transportForm} from '../utils/shippingForms.mjs';
import {freightText} from '../constants/freight';
import {downloadFreightOriginal,freightDocumentHtml} from '../utils/freightPrint';
import {formatInvoiceMoney} from '../utils/invoiceItemGrid.mjs';
import {tradeInvoiceAmounts} from '../utils/shippingTradeMath.mjs';
import {shippingEnglishText} from '../utils/shippingEnglish.mjs';
import {shippingTradeHtml} from '../utils/shippingTradePrint.mjs';

const keysFor=kind=>kind==='COMMERCIAL_INVOICE'?['description','hsCode','origin','quantity','unit','unitPrice']:['description','marks','packages','quantity','unit','netWeightKg','grossWeightKg','cbm'];
const blankLine=kind=>Object.fromEntries(keysFor(kind).map(key=>[key,kind==='COMMERCIAL_INVOICE'?'':key==='unit'?'PKG':['quantity','packages','netWeightKg','grossWeightKg','cbm'].includes(key)?'0':'']));
const party=value=>Object.fromEntries(['name','taxId','address','contactName','phone','email'].map(key=>[key,value?.[key]||'']));
const today=()=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Ho_Chi_Minh'}).format(new Date());
const mimeFor=file=>file.type||({pdf:'application/pdf',png:'image/png',jpg:'image/jpeg',jpeg:'image/jpeg',xls:'application/vnd.ms-excel',xlsx:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',docx:'application/vnd.openxmlformats-officedocument.wordprocessingml.document'})[file.name.split('.').pop().toLowerCase()]||'';
export default function ShippingTradeDocuments({job,orgId,languageCode,forwarder,onLockChange,autoWrite=false,currencies=[],onDirtyChange,disabled=false,initialKind='COMMERCIAL_INVOICE',onChanged}){
 const operational=['AN','DO','POD','MANIFEST'].includes(initialKind);
 const visible=row=>operational?row.kind===initialKind:['COMMERCIAL_INVOICE','PACKING_LIST'].includes(row.kind);
 const labels=fileLabels[languageCode]||fileLabels.en;
 const openForm=operational&&(autoWrite||initialKind!=='AN'&&!job.documents?.some(visible)&&shippingTradeDirection(job,forwarder?.country)==='IMPORT');
 const createForm=()=>transportForm(job,initialKind,forwarder,today());
 const {showNotification}=useAppActions();
 const t=shippingTradeText[languageCode]||shippingTradeText.en,[kind,setKind]=useState(initialKind),[fields,setFields]=useState(()=>openForm?createForm():null),[rows,setRows]=useState(()=>(job.documents||[]).filter(visible)),[preview,setPreview]=useState(null),[error,setError]=useState(''),[busy,setBusy]=useState(false),[uncertain,setUncertain]=useState(false),pending=useRef(null),lock=useRef(false),alive=useRef(true),fileInput=useRef(null);
 useEffect(()=>{alive.current=true;return()=>{alive.current=false;};},[]);
 const initial=useRef(fields);
 const dirty=!!fields&&fields!==initial.current||uncertain;
 useUnsavedChanges(dirty||busy);
 useEffect(()=>{onLockChange?.(busy||uncertain);return()=>onLockChange?.(false);},[busy,uncertain,onLockChange]);
 useEffect(()=>{onDirtyChange?.(dirty||busy);return()=>onDirtyChange?.(false);},[dirty,busy,onDirtyChange]);
 useEffect(()=>{if(!dirty&&!busy&&!preview)setRows((job.documents||[]).filter(visible));},[job.documents]);
 const blocked=disabled||busy||uncertain;
 const start=()=>{if(operational){initial.current=createForm();setFields(initial.current);return;}setFields({number:'',date:today(),seller:party(job.data.shipperParty),buyer:party(job.data.consigneeParty),currencyCode:'',incoterms:usesIncoterms(job.mode,job.service)?job.data.incoterms||'':'',paymentTerms:'',remarks:'',lines:[blankLine(kind)]});};
 const save=async payload=>{if(lock.current)return;lock.current=true;setBusy(true);setError('');try{
  pending.current=pending.current||{clientKey:crypto.randomUUID(),version:job.version,kind,...payload};
  const saved=await requestJSON('/freight/transport-jobs/'+encodeURIComponent(job.id)+'/trade-documents'+buildQueryString({orgId}),{method:'POST',body:JSON.stringify(pending.current)});
  if(alive.current){setRows(old=>[saved,...old.filter(row=>row.id!==saved.id)]);setFields(null);setUncertain(false);showNotification(t.saved,'success');onChanged?.();if(saved.snapshot.tradeDocument.sourceMode==='FORM')setPreview(saved);}pending.current=null;
 }catch(e){const unknown=!isDefinitiveRequestError(e);if(!unknown)pending.current=null;if(alive.current){setUncertain(unknown);setError(explainUserNotice(e, e.message==='SHIPPING_ENGLISH_REQUIRED'?(shippingEnglishText[languageCode]||shippingEnglishText.en):e.message==='SHIPPING_TRADE_DOCUMENT_INVALID'?t.invalid:t.failed, languageCode));}}finally{lock.current=false;if(alive.current)setBusy(false);}};
 const readFile=async selected=>{if(!selected||blocked||fields||lock.current)return;if(selected.size>2*1024*1024||!selected.size){setError(t.fileInvalid);return;}
  setBusy(true);try{const base64=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(String(reader.result).split(',')[1]);reader.onerror=reject;reader.readAsDataURL(selected);});await save({sourceMode:'FILE',file:{name:selected.name,mimeType:mimeFor(selected),base64}});}catch (noticeFailure){setBusy(false);setError(explainUserNotice(noticeFailure, t.fileInvalid, languageCode));}};
 const render=saved=>{
  if(saved.html)return saved.html;
  const doc=saved.snapshot.tradeDocument;
  if(!doc)return freightDocumentHtml(saved,freightText[languageCode]||freightText.en);
  return shippingTradeHtml(saved);
 };
 const download=async(html,number)=>{
  setBusy(true);
  try{
   const {buildDocumentPdfBlob}=await import('../utils/issuedInvoicePdf');
   const blob=await buildDocumentPdfBlob(html,number);
   if(!alive.current)return;
   const url=URL.createObjectURL(blob),link=document.createElement('a');
   link.href=url;link.download=documentFileName(number,'pdf');link.click();setTimeout(()=>URL.revokeObjectURL(url),30000);
  }catch{if(alive.current)setError(t.failed);}finally{if(alive.current)setBusy(false);}
 };
 const load=async(row,copy=false,pdf=false)=>{if(busy)return;setBusy(true);setError('');try{
  const saved=await requestJSON('/freight/documents/'+encodeURIComponent(row.id)+buildQueryString({orgId}),{skipCache:true}),doc=saved.snapshot.tradeDocument;
  if(!alive.current)return;
  if(!doc)setPreview(saved);
  else if(doc.sourceMode==='FILE')downloadFreightOriginal(saved);
  else if(pdf)await download(render(saved),saved.fileName?.replace(/\.pdf$/i,'')||saved.number);
  else if(copy&&operational)setFields(doc.fields);
  else if(copy){const {total,totals,...editable}=doc.fields;setKind(saved.kind);setFields({...editable,lines:doc.fields.lines.map(line=>({...Object.fromEntries(keysFor(saved.kind).map(key=>[key,line[key]||''])),...(line.cbmFormula?{cbmFormula:line.cbmFormula}:{})}))});}
  else setPreview(saved);
 }catch (noticeFailure){if(alive.current)setError(explainUserNotice(noticeFailure, t.failed, languageCode));}finally{if(alive.current)setBusy(false);}};
 const amounts=fields&&!operational&&kind==='COMMERCIAL_INVOICE'?tradeInvoiceAmounts(fields.lines,fields.currencyCode):null;
 const update=(key,value)=>setFields(old=>({...old,[key]:value}));
 const line=(index,key,value)=>setFields(old=>({...old,lines:old.lines.map((row,i)=>i===index?{...row,[key]:value}:row)}));
 return <EntityDetailSection title={operational?titles[kind]:t.title} actions={<Stack direction="row" useFlexGap flexWrap="wrap" gap={1}>{!operational&&<TextField select size="small" label={t.kind} value={kind} disabled={blocked||!!fields} onChange={e=>setKind(e.target.value)} slotProps={{select:{SelectDisplayProps:{'aria-label':t.kind,'aria-labelledby':undefined}}}}>{['COMMERCIAL_INVOICE','PACKING_LIST'].map(key=><MenuItem key={key} value={key}>{t[key]}</MenuItem>)}</TextField>}{!fields&&<Button variant="outlined" disabled={blocked} onClick={start}>{t.write}</Button>}</Stack>}>
  <input ref={fileInput} type="file" hidden accept=".pdf,.png,.jpg,.jpeg,.xls,.xlsx,.docx" onChange={event=>{const file=event.target.files?.[0];event.target.value='';readFile(file);}}/>
  <Stack spacing={2}>
   {!fields&&<Box onDragOver={e=>e.preventDefault()} onDrop={e=>{e.preventDefault();if(e.dataTransfer.files.length===1)readFile(e.dataTransfer.files[0]);else setError(t.fileInvalid);}}>
    <Button fullWidth variant="outlined" disabled={blocked} onClick={()=>fileInput.current?.click()}
     sx={{borderStyle:'dashed',minHeight:96,flexDirection:'column',gap:.75,bgcolor:'action.hover'}}>
     {labels.drop}<Typography variant="caption" color="text.secondary">{t.fileLimit}</Typography>
    </Button>
    <Typography variant="caption" color="text.secondary">{labels.verify}</Typography>
   </Box>}{error&&<Alert severity="error">{error}</Alert>}{uncertain&&<PageActions primary={<SaveButton loading={busy} onClick={()=>save()}>{t.retry}</SaveButton>}/>}
  {fields&&operational&&<ShippingOperationalForm {...{kind,fields,setFields,blocked,t,save}}/>}
  {fields&&!operational&&<InvoiceSheet data-shipping-trade-form={kind}>
   <InvoiceFormHeader disabled={blocked} title={t[kind]} numberLabel={t.number} dateLabel={t.date} numberPlaceholder="" fields={fields} languageCode={languageCode} onChange={update} currencyControl={kind==='COMMERCIAL_INVOICE'?<TextField select label={t.currency} value={fields.currencyCode} disabled={blocked} onChange={e=>update('currencyCode',e.target.value)} slotProps={{select:{SelectDisplayProps:{'aria-label':t.currency,'aria-labelledby':undefined}}}}>{currencies.map(row=><MenuItem key={row.code} value={row.code}>{row.code}</MenuItem>)}</TextField>:null}/>
   <Box sx={{p:2}}><PageActions secondary={<Typography variant="caption" color="text.secondary" sx={{mr:'auto'}}>{t.notice}</Typography>}><Button disabled={blocked||fields.lines.length>=200} onClick={()=>update('lines',[...fields.lines,blankLine(kind)])}>{t.add}</Button></PageActions></Box>
   <TableContainer><Table data-table-kind="entry" size="small" data-table-layout="document" sx={{minWidth:kind==='COMMERCIAL_INVOICE'?800:1000}}><TableHead><TableRow>{keysFor(kind).map(key=><TableCell key={key} align={['quantity','unitPrice','packages','netWeightKg','grossWeightKg','cbm'].includes(key)?'right':undefined}>{t[key]}</TableCell>)}{amounts&&<TableCell align="right">{t.amount}</TableCell>}<TableActionsHeader languageCode={languageCode}>{getRowActionsLabel(languageCode)}</TableActionsHeader></TableRow></TableHead><TableBody>{fields.lines.map((row,index)=><TableRow key={index} data-trade-line={index}>{keysFor(kind).map(key=><TableCell key={key} align={['quantity','unitPrice','packages','netWeightKg','grossWeightKg','cbm'].includes(key)?'right':undefined}>{key==='cbm'?<VolumeInput label={t.cbm} value={row.cbm} formula={row.cbmFormula} quantity={row.packages} languageCode={languageCode} disabled={blocked} onChange={patch=>setFields(old=>({...old,lines:old.lines.map((item,i)=>i===index?{...item,...patch}:item)}))}/>:<NumericTextField numeric={['quantity','unitPrice','packages','netWeightKg','grossWeightKg','cbm'].includes(key)} fullWidth size="small" required={['description','quantity','unit','unitPrice','packages','netWeightKg','grossWeightKg','cbm'].includes(key)} multiline={key==='description'} maxRows={key==='description'?4:undefined} label={t[key]} value={row[key]} disabled={blocked} onChange={e=>line(index,key,e.target.value)} slotProps={{htmlInput:{maxLength:key==='description'?500:200,...(['quantity','unitPrice','packages','netWeightKg','grossWeightKg','cbm'].includes(key)?{inputMode:'decimal'}:{})}}}/>}</TableCell>)}{amounts&&<TableCell align="right">{formatInvoiceMoney(amounts.amounts[index],fields.currencyCode)}</TableCell>}<TableActionsCell languageCode={languageCode} data-table-actions><Button color="error" disabled={blocked||fields.lines.length===1} onClick={()=>update('lines',fields.lines.filter((_,i)=>i!==index))}>{t.remove}</Button></TableActionsCell></TableRow>)}</TableBody></Table></TableContainer>
   {amounts&&<Typography variant="subtitle2" sx={{p:2,textAlign:'right'}}>{t.total} {formatInvoiceMoney(amounts.total,fields.currencyCode)}</Typography>}
   <Box sx={{p:2,display:'grid',gridTemplateColumns:{xs:'1fr',sm:'1fr 1fr'},gap:2}}>{['incoterms','paymentTerms','remarks'].map(key=><InvoiceDocumentField key={key} appearance="form" label={t[key]} value={fields[key]} disabled={blocked} onChange={e=>update(key,e.target.value)} multiline={key==='remarks'}/>)}</Box>
   <PageActions sx={{p:2}} secondary={<Button disabled={blocked} onClick={()=>{setFields(null);setError('');}}>{t.cancel}</Button>} primary={<SaveButton loading={busy} disabled={uncertain} onClick={()=>save({sourceMode:'FORM',fields})}>{t.save}</SaveButton>}/>
  </InvoiceSheet>}
  <TableContainer><Table data-table-kind="summary" size="small"><TableHead><TableRow>{[t.kind,t.source,t.name,t.date,getRowActionsLabel(languageCode)].map((label,index)=><TableCell key={index}>{label}</TableCell>)}</TableRow></TableHead><TableBody>{rows.map(row=>{const mode=row.sourceMode||row.snapshot?.tradeDocument?.sourceMode;return <TableRow key={row.id}><TableCell>{t[row.kind]||titles[row.kind]}</TableCell><TableCell>{mode==='FILE'?labels.original:t[mode]||'—'}</TableCell><TableCell title={row.number}>{row.fileName||row.number}{mode!=='FILE'&&row.fileName&&<div>{row.number}</div>}</TableCell><TableCell>{new Date(row.createdAt).toLocaleDateString(languageCode)}</TableCell><TableCell align="right"><Stack direction="row" justifyContent="flex-end" flexWrap="wrap"><Button disabled={blocked} onClick={()=>load(row)}>{mode==='FILE'?t.download:t.view}</Button>{mode==='FILE'&&<ShippingFileConversion {...{row,orgId,labels}} jobId={job.id} disabled={blocked} retry={t.retry} onView={setPreview} onDownload={download}/>}
   {mode==='FORM'&&<Button disabled={blocked} onClick={()=>load(row,false,true)}>{labels.pdf}</Button>}
   {mode==='FORM'&&<Button disabled={blocked||!!fields} onClick={()=>load(row,true)}>{t.copy}</Button>}</Stack></TableCell></TableRow>;})}{!rows.length&&<TableStatusRow colSpan={5} languageCode={languageCode} message={t.empty}/>}</TableBody></Table></TableContainer></Stack>
  <DocumentPreviewDialog open={!!preview} title={preview?.number} languageCode={languageCode} html={preview?render(preview):''} onClose={()=>setPreview(null)} onPrint={()=>{const popup=window.open('','_blank','width=900,height=800');if(!popup){setError(t.failed);return;}popup.opener=null;popup.document.write(render(preview));popup.document.close();popup.focus();popup.print();}} printLabel={t.print}/>
 </EntityDetailSection>;
}
