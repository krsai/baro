import {stageEvidenceFile} from '../utils/deferredEvidence.mjs';
import {isDefinitiveRequestError} from '../utils/requestFailure.mjs';
import DescriptionOutlined from '@mui/icons-material/DescriptionOutlined';
import DownloadOutlined from '@mui/icons-material/DownloadOutlined';
import InfoOutlined from '@mui/icons-material/InfoOutlined';
import React,{useCallback,useEffect,useRef,useState} from 'react';
import EvidenceSplitUsage from './EvidenceSplitUsage';
import EvidenceSourcePicker from './EvidenceSourcePicker';
import EvidenceInputAction from './EvidenceInputAction';
import {Box,Button,IconButton,Stack,TextField,Typography,Tooltip,Collapse} from '@mui/material';
import AppNotice from './AppNotice';
import {requestJSON,buildQueryString} from '../utils/apiClient';
import {nasEvidence,evidenceFileName,evidenceAttachmentText,readEvidenceFile,downloadEvidenceFile,openEvidenceFile} from '../utils/evidenceAttachments.mjs';
import DeleteActionButton from './DeleteActionButton';
import {documentEvidenceText,normalizeEvidencePath} from '../utils/documentEvidence.mjs';

export default function DocumentEvidenceFiles({value=[],previous=[],onChange,disabled=false,languageCode,managementNumber,orgId,purpose,onBusyChange,attachmentOnly=false,title,renderHeader,onOpenAppEvidence,registered=false,reviewAction,deferUpload=false,documentKey}){
 const expensePopover=purpose==='EXPENSE'&&Boolean(renderHeader);
 const [detailsFile,setDetailsFile]=useState(null);
 const directInput=purpose!=='BANK_LEDGER';
 const t=documentEvidenceText[languageCode]||documentEvidenceText.en;
 const a=evidenceAttachmentText[languageCode]||evidenceAttachmentText.en;
 const [storage,setStorage]=useState(null),[error,setError]=useState(''),[busy,setBusy]=useState(false),[retry,setRetry]=useState(0),[pending,setPending]=useState(null);
 const [picker,setPicker]=useState(false),[splitBusy,setSplitBusy]=useState(false);
 const splitLocks=useRef(new Map());
 const sourceBusy=useCallback((key,working)=>{splitLocks.current.set(key,working);setSplitBusy([...splitLocks.current.values()].some(Boolean));},[]);
 const fileSelectionScope=useRef(null);
 const input=useRef(),live=useRef(''),lock=useRef(false),values=useRef(value);values.current=value;
 const scope=String(orgId||'')+':'+String(purpose||'')+':'+String(documentKey||managementNumber||''),generation=useRef({scope,revision:0});if(generation.current.scope!==scope)generation.current={scope,revision:generation.current.revision+1};live.current=scope+'#'+generation.current.revision;
 useEffect(()=>()=>{live.current='';},[]);
 useEffect(()=>{setDetailsFile(null);setPicker(false);},[scope]);
 useEffect(()=>{setStorage(null);setPending(null);setError('');setBusy(false);lock.current=false;if(!directInput||!orgId||!purpose||!onChange)return;let active=true;
  requestJSON('/evidence-attachments/status'+buildQueryString({orgId,purpose}),{skipCache:true}).then(result=>{if(active)setStorage(result);}).catch(()=>{if(active)setStorage({failed:true});});return()=>{active=false;};
 },[scope,retry,Boolean(onChange)]);
 const upload=async submission=>{
  if(lock.current||disabled||!storage?.configured)return;
  const started=live.current;lock.current=started;setBusy(true);setError('');
  try{
   if(values.current.length>=50)throw Object.assign(Error('limit'),{status:400});
   const payload=submission.payload||{clientKey:submission.clientKey,fileName:submission.file.name,contentBase64:await readEvidenceFile(submission.file)};submission={...submission,payload};
   if(live.current!==started)return;
   const saved=await requestJSON('/evidence-attachments'+buildQueryString({orgId,purpose}),{method:'POST',body:JSON.stringify(payload)});
   if(live.current===started){if(!values.current.some(item=>item.path===saved.path))onChange([...values.current,saved]);setPending(null);}
  }catch(e){if(live.current===started){const uncertain=!isDefinitiveRequestError(e);setPending(uncertain?submission:null);setError(e.message==='limit'?a.tooMany:uncertain?a.unknown:['EVIDENCE_FILE_TYPE','EVIDENCE_FILE_SIZE','EVIDENCE_FILE_INVALID'].includes(e.message)?a.invalid:a.failed);}}
  finally{if(lock.current===started)lock.current=false;if(live.current===started)setBusy(false);}
 };
 useEffect(()=>{onBusyChange?.(busy||Boolean(pending)||splitBusy);return()=>onBusyChange?.(false);},[busy,pending,splitBusy,onBusyChange]);
 const choose=event=>{
  const files=Array.from(event.target.files||[]);event.target.value='';
  if(!files.length||disabled||busy||splitBusy||pending||fileSelectionScope.current!==live.current)return;
  if(files.some(file=>!/\.(pdf|jpe?g|png|webp)$/i.test(file.name)||!file.size||file.size>5*1024*1024)){setError(a.invalid);return;}
  if(deferUpload){if(values.current.length+files.length>50){setError(a.tooMany);return;}setError('');onChange([...values.current,...files.map(file=>stageEvidenceFile(file))]);return;}
  upload({file:files[0],clientKey:crypto.randomUUID()});
 };
 const download=async item=>{if(lock.current)return;const started=live.current;lock.current=started;setBusy(true);setError('');try{const file=await requestJSON('/evidence-attachments/'+item.path.split('/')[2]+'/content'+buildQueryString({orgId}),{skipCache:true});if(live.current===started)downloadEvidenceFile(file);}catch{if(live.current===started)setError(a.failed);}finally{if(lock.current===started)lock.current=false;if(live.current===started)setBusy(false);}};
 const preview=async item=>{
  if(lock.current||item.pendingFile)return;const started=live.current,popup=window.open('about:blank','_blank');if(!popup){setError(a.failed);return;}popup.opener=null;lock.current=started;setBusy(true);setError('');
  try{const file=await requestJSON('/evidence-attachments/'+item.path.split('/')[2]+'/content'+buildQueryString({orgId}),{skipCache:true});if(live.current===started)openEvidenceFile(file,popup);else popup.close();}
  catch{popup.close();if(live.current===started)setError(a.failed);}finally{if(lock.current===started)lock.current=false;if(live.current===started)setBusy(false);}
 };
 const historical=item=>previous.some(old=>old.path===item.path);
 const change=(index,patch)=>onChange(value.map((item,i)=>i===index?{...item,...patch}:item));
 const changeFiles=(event,next,index=0)=>{
  const panel=event.currentTarget.closest('[data-evidence-popover]'),started=live.current;onChange(next);
  requestAnimationFrame(()=>{if(!panel?.isConnected||live.current!==started)return;const rows=panel.querySelectorAll('[data-evidence-file-row]'),row=rows[Math.min(index,rows.length-1)];(row?.querySelector('button:not([disabled])')||panel.querySelector('[role="menuitem"]:not([aria-disabled="true"])'))?.focus();});
 };
 const restoreFile=(event,item)=>{
  const originalIndex=previous.findIndex(file=>file.path===item.path);
  const nextIndex=value.findIndex(file=>{const index=previous.findIndex(saved=>saved.path===file.path);return index<0||index>originalIndex;});
  const index=nextIndex<0?value.length:nextIndex;changeFiles(event,[...value.slice(0,index),item,...value.slice(index)],index);
 };
 const removed=previous.filter(item=>!value.some(file=>file.path===item.path));
 const expenseList=<Stack spacing={0} sx={{maxHeight:'min(56vh,440px)',overflowY:'auto',px:1.5,py:.5}} data-document-evidence>
  {error&&<AppNotice severity="error" action={pending?<Button disabled={disabled||busy} onClick={()=>upload(pending)}>{a.retry}</Button>:undefined}>{error}</AppNotice>}
  {storage?.failed&&<AppNotice severity="error" action={<Button disabled={busy} onClick={()=>setRetry(n=>n+1)}>{a.retry}</Button>}>{a.failed}</AppNotice>}
  {!value.length&&!removed.length&&<Typography variant="body2" color="text.secondary" sx={{py:2,px:.5}}>{t.none}</Typography>}
  {value.map((item,index)=><Stack key={item.path+':'+index} spacing={.75} sx={{py:1.25,borderBottom:index<value.length-1||removed.length?1:0,borderColor:'divider'}} data-evidence-file-row>
   <Stack direction="row" alignItems="center" spacing={1} sx={{minWidth:0}}>
    <DescriptionOutlined fontSize="small" sx={{color:'text.secondary',flexShrink:0}}/>
    <Box sx={{minWidth:0,flex:1}}>{nasEvidence(item)&&!item.pendingFile?<Tooltip title={evidenceFileName(item)}><Button size="small" onClick={()=>preview(item)} disabled={busy||!orgId} aria-label={`${a.openFile}: ${evidenceFileName(item)}`} sx={{p:0,minWidth:0,maxWidth:"100%",justifyContent:"flex-start",fontWeight:400}}><Typography variant="body2" noWrap>{evidenceFileName(item)}</Typography></Button></Tooltip>:<Typography variant="body2" noWrap title={nasEvidence(item)?evidenceFileName(item):normalizeEvidencePath(item.path)} sx={{userSelect:'text'}}>{nasEvidence(item)?evidenceFileName(item):normalizeEvidencePath(item.path)}</Typography>}<Typography component="div" variant="caption" color="text.secondary">{item.pendingFile?a.pendingSave:!nasEvidence(item)?t.legacyReadOnly:a.saved}{item.reference?' \u00b7 '+item.reference:''}</Typography></Box>
    {nasEvidence(item)&&!item.pendingFile&&<Tooltip title={a.download}><span><IconButton size="small" aria-label={a.download} disabled={busy||!orgId} onClick={()=>download(item)}><DownloadOutlined fontSize="small"/></IconButton></span></Tooltip>}<Tooltip title={a.details}><span><IconButton size="small" aria-label={a.details} aria-expanded={detailsFile===item.path} disabled={busy||splitBusy||Boolean(pending)} onClick={()=>setDetailsFile(current=>current===item.path?null:item.path)}><InfoOutlined fontSize="small"/></IconButton></span></Tooltip>
    {onChange&&<DeleteActionButton aria-label={t.remove} title={t.remove} disabled={disabled||busy||splitBusy||Boolean(pending)} onClick={event=>changeFiles(event,value.filter((_,i)=>i!==index),index)}/>}
   </Stack>
   <Collapse in={detailsFile===item.path} unmountOnExit><Stack spacing={1} sx={{pl:3.5,pt:.5}}><TextField size="small" label={t.reference} value={item.reference||''} disabled={disabled||busy||splitBusy||Boolean(pending)||!onChange} InputProps={{readOnly:!nasEvidence(item)}} inputProps={{maxLength:500,'data-text-case':'preserve'}} onChange={event=>{if(nasEvidence(item))change(index,{reference:event.target.value});}}/>
    {!item.pendingFile&&(item.sourceId||nasEvidence(item))&&<EvidenceSplitUsage orgId={orgId} languageCode={languageCode} file={item} disabled={disabled||busy||splitBusy||Boolean(pending)} onChange={onChange&&nasEvidence(item)?next=>change(index,next):undefined} onBusyChange={working=>sourceBusy(item.path,working)}/>}
   </Stack></Collapse>
  </Stack>)}
  {removed.map(item=><Stack key={item.path} direction="row" spacing={1} alignItems="center" sx={{py:1,opacity:.7}} data-evidence-removed><Box sx={{minWidth:0,flex:1}}><Typography variant="body2" noWrap title={evidenceFileName(item)} sx={{textDecoration:'line-through'}}>{evidenceFileName(item)}</Typography><Typography variant="caption" color="text.secondary">{a.removeOnSave}</Typography></Box><Button size="small" disabled={disabled||busy||splitBusy||Boolean(pending)||value.length>=50} onClick={event=>restoreFile(event,item)}>{a.restore}</Button></Stack>)}
 </Stack>;
 const actions=<Stack direction="row" alignItems="center" spacing={1} useFlexGap flexWrap="wrap"><Typography fontWeight={600} sx={{display:onChange?'none':undefined,flex:renderHeader?'0 0 auto':1}}>{title||t.title}{!renderHeader&&managementNumber?' · '+managementNumber:''}</Typography>{reviewAction}{onChange&&<>
   {orgId&&purpose&&<><input ref={input} type="file" multiple={deferUpload} accept=".pdf,.jpg,.jpeg,.png,.webp" hidden onChange={choose}/><EvidenceInputAction closeDisabled={splitBusy||Boolean(pending)} content={expensePopover?expenseList:undefined} buttonLabel={expensePopover&&value.length?`${t.title} (${value.length})`:undefined} scope={scope} languageCode={languageCode} registered={registered||value.length>0} disabled={disabled||busy||splitBusy||Boolean(pending)||value.length>=50} onApp={onOpenAppEvidence||(purpose==='EXPENSE'?()=>setPicker(true):undefined)} onFile={directInput?()=>{fileSelectionScope.current=live.current;input.current.click();}:undefined} fileDisabled={!storage?.configured} fileStatus={!storage?a.loading:storage.failed?a.failed:storage.configured?undefined:a.notConfigured}/>
    {!expensePopover&&storage?.failed&&<AppNotice severity="error" action={<Button disabled={busy} onClick={()=>setRetry(n=>n+1)}>{a.retry}</Button>}>{a.failed}</AppNotice>}</>}
  </>}</Stack>;
 const evidenceContent=<Stack spacing={1.5} sx={{p:2,borderBottom:1,borderColor:'divider'}} data-document-evidence>
  {!renderHeader&&actions}
  {error&&<AppNotice severity="error" action={pending?<Button disabled={disabled||busy} onClick={()=>upload(pending)}>{a.retry}</Button>:undefined}>{error}</AppNotice>}
  {value.map((item,index)=>(!renderHeader||nasEvidence(item)||item.sourceId)&&<Box key={index} sx={{display:'grid',gridTemplateColumns:attachmentOnly?'minmax(0,1fr) auto':{xs:'minmax(0,1fr) auto',sm:'minmax(120px,1fr) minmax(0,3fr) auto'},gap:1,alignItems:'start'}}>
   {!renderHeader&&!attachmentOnly&&<TextField data-text-case="preserve" size="small" label={t.reference} value={item.reference} disabled={disabled||busy||splitBusy||Boolean(pending)||!onChange} InputProps={{readOnly:!nasEvidence(item)&&historical(item)}} inputProps={{maxLength:500,'data-text-case':'preserve'}} onChange={event=>{if(nasEvidence(item)||!historical(item))change(index,{reference:event.target.value});}}/>}
   {nasEvidence(item)?<Stack direction="row" alignItems="center" spacing={1} sx={{minWidth:0,gridColumn:attachmentOnly?1:{xs:1,sm:'auto'},gridRow:attachmentOnly?'auto':{xs:2,sm:'auto'}}}><Typography sx={{overflowWrap:'anywhere',flex:1}}>{evidenceFileName(item)}</Typography><Button disabled={busy||!orgId||Boolean(item.pendingFile)} onClick={()=>download(item)}>{a.download}</Button>{item.pendingFile&&<Typography variant="caption" color="text.secondary">{a.pendingSave}</Typography>}</Stack>:!renderHeader&&<TextField data-text-case="preserve" size="small" label={t.path} value={normalizeEvidencePath(item.path)} InputProps={{readOnly:true}} title={t.legacyReadOnly} data-legacy-evidence inputProps={{maxLength:500,'data-text-case':'preserve'}} sx={{gridColumn:{xs:1,sm:'auto'},gridRow:{xs:2,sm:'auto'}}} />}
   {onChange&&(nasEvidence(item)||!historical(item)||purpose==='EXPENSE')&&<DeleteActionButton aria-label={t.remove} title={t.remove} disabled={disabled||busy||splitBusy||Boolean(pending)} sx={{gridColumn:attachmentOnly?2:{xs:2,sm:3},gridRow:attachmentOnly?'auto':{xs:'1 / span 2',sm:'auto'}}} onClick={()=>onChange(value.filter((_,i)=>i!==index))}/>}
   {!renderHeader&&!nasEvidence(item)&&historical(item)&&<Typography variant="caption" color="text.secondary" sx={{gridColumn:'1 / -1'}}>{t.legacyReadOnly}</Typography>}
   {(!item.pendingFile&&(item.sourceId||purpose==='EXPENSE'&&nasEvidence(item)))&&<EvidenceSplitUsage key={item.sourceId||item.path||index} orgId={orgId} languageCode={languageCode} file={item} disabled={disabled||busy||splitBusy||Boolean(pending)} onChange={onChange&&nasEvidence(item)?next=>change(index,next):undefined} onBusyChange={working=>sourceBusy(index,working)}/>}
  </Box>)}

 </Stack>;
 return <>{renderHeader?.((onChange&&orgId&&purpose||value.length)?actions:null)}{!expensePopover&&(!renderHeader||value.some(item=>nasEvidence(item)||item.sourceId)||error)&&evidenceContent}{picker&&<EvidenceSourcePicker orgId={orgId} languageCode={languageCode} disabled={disabled||busy||splitBusy} maxSelected={50-value.length} excluded={value.map(item=>item.sourceId).filter(Boolean)} onClose={()=>setPicker(false)} onSelect={files=>{if(disabled||busy||splitBusy||pending||values.current.length+files.length>50)return;onChange([...values.current,...files]);setPicker(false);}}/>}</>;
}
