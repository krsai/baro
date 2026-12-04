import {stageEvidenceFile} from '../utils/deferredEvidence.mjs';
import {isDefinitiveRequestError} from '../utils/requestFailure.mjs';
import {validEvidencePath} from '../utils/evidenceReference.mjs';
import {evidenceInputText} from '../constants/evidenceInput';
import AppDialog from './AppDialog';
import Close from '@mui/icons-material/Close';
import CheckCircleOutline from '@mui/icons-material/CheckCircleOutline';
import React,{useCallback,useEffect,useRef,useState} from 'react';
import EvidenceSplitUsage from './EvidenceSplitUsage';
import EvidenceSourcePicker from './EvidenceSourcePicker';
import EvidenceInputAction from './EvidenceInputAction';
import {Box,Button,IconButton,Stack,TextField,Typography,DialogTitle,DialogContent,DialogActions} from '@mui/material';
import AppNotice from './AppNotice';
import {requestJSON,buildQueryString} from '../utils/apiClient';
import {nasEvidence,evidenceFileName,evidenceAttachmentText,readEvidenceFile,downloadEvidenceFile} from '../utils/evidenceAttachments.mjs';
import DeleteActionButton from './DeleteActionButton';
import {documentEvidenceText,normalizeEvidencePath} from '../utils/documentEvidence.mjs';

export default function DocumentEvidenceFiles({value=[],previous=[],onChange,disabled=false,languageCode,managementNumber,orgId,purpose,onBusyChange,attachmentOnly=false,title,renderHeader,onOpenAppEvidence,registered=false,reviewAction,deferUpload=false}){
 const modalEvidence=purpose==='EXPENSE'&&Boolean(renderHeader);
 const [reviewOpen,setReviewOpen]=useState(false);
 const directInput=purpose!=='BANK_LEDGER';
 const inputText=evidenceInputText[languageCode]||evidenceInputText.en;
 const t=documentEvidenceText[languageCode]||documentEvidenceText.en;
 const a=evidenceAttachmentText[languageCode]||evidenceAttachmentText.en;
 const [storage,setStorage]=useState(null),[error,setError]=useState(''),[busy,setBusy]=useState(false),[retry,setRetry]=useState(0),[pending,setPending]=useState(null);
 const [local,setLocal]=useState(false),[localPath,setLocalPath]=useState(''),[localReference,setLocalReference]=useState('');
 const [picker,setPicker]=useState(false),[splitBusy,setSplitBusy]=useState(false);
 const splitLocks=useRef(new Map());
 const sourceBusy=useCallback((key,working)=>{splitLocks.current.set(key,working);setSplitBusy([...splitLocks.current.values()].some(Boolean));},[]);
 const fileSelectionScope=useRef(null);
 const input=useRef(),live=useRef(''),lock=useRef(false),values=useRef(value);values.current=value;
 const scope=String(orgId||'')+':'+String(purpose||''),generation=useRef({scope,revision:0});if(generation.current.scope!==scope)generation.current={scope,revision:generation.current.revision+1};live.current=scope+'#'+generation.current.revision;
 useEffect(()=>()=>{live.current='';},[]);
 useEffect(()=>{setReviewOpen(false);setPicker(false);setLocal(false);setLocalPath('');setLocalReference('');},[scope]);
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
 const choose=event=>{const file=event.target.files?.[0];event.target.value='';if(!file||disabled||busy||splitBusy||pending||fileSelectionScope.current!==live.current)return;if(!/\.(pdf|jpe?g|png|webp)$/i.test(file.name)||!file.size||file.size>5*1024*1024){setError(a.invalid);return;}if(deferUpload){if(values.current.length>=50){setError(a.tooMany);return;}onChange([...values.current,stageEvidenceFile(file)]);return;}upload({file,clientKey:crypto.randomUUID()});};
 const download=async item=>{if(lock.current)return;const started=live.current;lock.current=started;setBusy(true);setError('');try{const file=await requestJSON('/evidence-attachments/'+item.path.split('/')[2]+'/content'+buildQueryString({orgId}),{skipCache:true});if(live.current===started)downloadEvidenceFile(file);}catch{if(live.current===started)setError(a.failed);}finally{if(lock.current===started)lock.current=false;if(live.current===started)setBusy(false);}};
 const localFiles=value.filter(item=>!nasEvidence(item)&&!item.sourceId);
 const historical=item=>previous.some(old=>old.path===item.path);
 const change=(index,patch)=>onChange(value.map((item,i)=>i===index?{...item,...patch}:item));
 const actions=<Stack direction="row" alignItems="center" spacing={1} useFlexGap flexWrap="wrap"><Typography fontWeight={600} sx={{display:onChange?'none':undefined,flex:renderHeader?'0 0 auto':1}}>{title||t.title}{!renderHeader&&managementNumber?' · '+managementNumber:''}</Typography>{reviewAction}{onChange&&<>
   {orgId&&purpose&&<><input ref={input} type="file" accept=".pdf,.jpg,.jpeg,.png,.webp" hidden onChange={choose}/><EvidenceInputAction buttonLabel={modalEvidence?t.add:undefined} scope={scope} languageCode={languageCode} registered={registered||value.length>0} onLocal={directInput?()=>{setLocalPath('');setLocalReference('');setLocal(true);}:undefined} disabled={disabled||busy||splitBusy||Boolean(pending)||value.length>=50} onApp={onOpenAppEvidence||(purpose==='EXPENSE'?()=>setPicker(true):undefined)} onFile={directInput?()=>{fileSelectionScope.current=live.current;input.current.click();}:undefined} fileDisabled={!storage?.configured} fileStatus={!storage?a.loading:storage.failed?a.failed:storage.configured?undefined:a.notConfigured}/>
    {storage?.failed&&<AppNotice severity="error" action={<Button disabled={busy} onClick={()=>setRetry(n=>n+1)}>{a.retry}</Button>}>{a.failed}</AppNotice>}</>}
  </>}</Stack>;
 const evidenceContent=<Stack spacing={1.5} sx={{p:2,borderBottom:1,borderColor:'divider'}} data-document-evidence>
  {(!renderHeader||modalEvidence)&&actions}{modalEvidence&&!value.length&&<Typography color="text.secondary">{t.none}</Typography>}
  {error&&<AppNotice severity="error" action={pending?<Button disabled={disabled||busy} onClick={()=>upload(pending)}>{a.retry}</Button>:undefined}>{error}</AppNotice>}
  {value.map((item,index)=>(modalEvidence||!renderHeader||nasEvidence(item)||item.sourceId)&&<Box key={index} sx={{display:'grid',gridTemplateColumns:attachmentOnly?'minmax(0,1fr) auto':{xs:'minmax(0,1fr) auto',sm:'minmax(120px,1fr) minmax(0,3fr) auto'},gap:1,alignItems:'start'}}>
   {(!renderHeader||modalEvidence)&&!attachmentOnly&&<TextField data-text-case="preserve" size="small" label={t.reference} value={item.reference} disabled={disabled||busy||splitBusy||Boolean(pending)||!onChange} InputProps={{readOnly:!nasEvidence(item)&&historical(item)}} inputProps={{maxLength:500,'data-text-case':'preserve'}} onChange={event=>{if(nasEvidence(item)||!historical(item))change(index,{reference:event.target.value});}}/>}
   {nasEvidence(item)?<Stack direction="row" alignItems="center" spacing={1} sx={{minWidth:0,gridColumn:attachmentOnly?1:{xs:1,sm:'auto'},gridRow:attachmentOnly?'auto':{xs:2,sm:'auto'}}}><Typography sx={{overflowWrap:'anywhere',flex:1}}>{evidenceFileName(item)}</Typography><Button disabled={busy||!orgId||Boolean(item.pendingFile)} onClick={()=>download(item)}>{a.download}</Button>{item.pendingFile&&<Typography variant="caption" color="text.secondary">{a.pendingSave}</Typography>}</Stack>:(!renderHeader||modalEvidence)&&<TextField data-text-case="preserve" size="small" label={t.path} value={normalizeEvidencePath(item.path)} InputProps={{readOnly:true}} title={t.legacyReadOnly} data-legacy-evidence inputProps={{maxLength:500,'data-text-case':'preserve'}} sx={{gridColumn:{xs:1,sm:'auto'},gridRow:{xs:2,sm:'auto'}}} />}
   {onChange&&(nasEvidence(item)||!historical(item))&&<DeleteActionButton aria-label={t.remove} title={t.remove} disabled={disabled||busy||splitBusy||Boolean(pending)} sx={{gridColumn:attachmentOnly?2:{xs:2,sm:3},gridRow:attachmentOnly?'auto':{xs:'1 / span 2',sm:'auto'}}} onClick={()=>onChange(value.filter((_,i)=>i!==index))}/>}
   {(!renderHeader||modalEvidence)&&!nasEvidence(item)&&historical(item)&&<Typography variant="caption" color="text.secondary" sx={{gridColumn:'1 / -1'}}>{t.legacyReadOnly}</Typography>}
   {(!item.pendingFile&&(item.sourceId||purpose==='EXPENSE'&&nasEvidence(item)))&&<EvidenceSplitUsage key={item.sourceId||item.path||index} orgId={orgId} languageCode={languageCode} file={item} disabled={disabled||busy||splitBusy||Boolean(pending)} onChange={onChange&&nasEvidence(item)?next=>change(index,next):undefined} onBusyChange={working=>sourceBusy(index,working)}/>}
  </Box>)}
  {picker&&<EvidenceSourcePicker orgId={orgId} languageCode={languageCode} disabled={disabled||busy||splitBusy} maxSelected={50-value.length} excluded={value.map(item=>item.sourceId).filter(Boolean)} onClose={()=>setPicker(false)} onSelect={files=>{if(disabled||busy||splitBusy||pending||values.current.length+files.length>50)return;onChange([...values.current,...files]);setPicker(false);}}/>}
 </Stack>;
 return <><AppDialog open={local} onClose={()=>setLocal(false)} fullWidth maxWidth="sm" aria-label={t.path}><DialogTitle>{t.title} / {inputText.local}</DialogTitle><DialogContent><Stack spacing={2} sx={{pt:1}}>{!modalEvidence&&(localFiles.length?localFiles.map((item,index)=><Stack key={index} spacing={1} data-saved-local-evidence><Typography variant="caption" color="text.secondary">{t.legacyReadOnly}</Typography><TextField fullWidth size="small" label={t.path} value={normalizeEvidencePath(item.path)} slotProps={{input:{readOnly:true}}} inputProps={{'data-text-case':'preserve'}}/>{item.reference&&<TextField fullWidth size="small" label={t.reference} value={item.reference} slotProps={{input:{readOnly:true}}}/>}</Stack>):<Typography color="text.secondary">{t.none}</Typography>)}<TextField fullWidth size="small" label={t.path} value={localPath} inputProps={{maxLength:500,'data-text-case':'preserve'}} onChange={event=>setLocalPath(event.target.value)}/><TextField fullWidth size="small" label={t.reference} value={localReference} inputProps={{maxLength:500,'data-text-case':'preserve'}} onChange={event=>setLocalReference(event.target.value)}/></Stack></DialogContent><DialogActions><Button onClick={()=>setLocal(false)}>{inputText.cancel}</Button><Button variant="contained" disabled={disabled||busy||splitBusy||Boolean(pending)||!validEvidencePath(localPath)||value.length>=50||value.some(item=>item.path===normalizeEvidencePath(localPath).trim())} onClick={()=>{onChange([...values.current,{path:normalizeEvidencePath(localPath).trim(),reference:localReference.trim()}]);setLocal(false);}}>{inputText.apply}</Button></DialogActions></AppDialog>{renderHeader?.(modalEvidence?<Button variant="outlined" data-evidence-review-action data-evidence-registered={value.length>0} aria-haspopup="dialog" onClick={()=>setReviewOpen(true)} startIcon={value.length?<CheckCircleOutline color="success" fontSize="small"/>:undefined}>{t.title}{value.length?` (${value.length})`:""}</Button>:(onChange&&orgId&&purpose||value.length)?actions:null)}{modalEvidence?<AppDialog open={reviewOpen} onClose={()=>setReviewOpen(false)} fullWidth maxWidth="md" aria-label={t.title}><DialogTitle sx={{display:"flex",alignItems:"center",justifyContent:"space-between"}}>{t.title}<IconButton aria-label={({ko:"\uB2EB\uAE30",en:"Close",vi:"\u0110\u00F3ng"})[languageCode]||"Close"} onClick={()=>setReviewOpen(false)}><Close/></IconButton></DialogTitle><DialogContent>{evidenceContent}</DialogContent></AppDialog>:(!renderHeader||value.some(item=>nasEvidence(item)||item.sourceId)||error||picker)&&evidenceContent}</>;}
