import {explainUserNotice} from '../utils/userNotice';
import React,{useEffect,useRef,useState} from 'react';
import {Button,DialogContent,DialogTitle,Stack,Typography,Box} from '@mui/material';
import DashboardDialog from './DashboardDialog';
import AppNotice from './AppNotice';
import {useAppActions} from '../context/AppContext';
import {requestJSON,buildQueryString} from '../utils/apiClient';
import {ledgerEvidenceSelection,mergedLedgerEvidence,linkedEvidenceText} from '../utils/linkedLedgerEvidence.mjs';
import {nasEvidence,evidenceFileName,downloadEvidenceFile,openEvidenceFile} from '../utils/evidenceAttachments.mjs';

export default function LedgerEvidenceReview({orgId,entryId,rows,directFiles=[],languageCode,inline=false,onSourceOpen}){
 const t=linkedEvidenceText[languageCode]||linkedEvidenceText.en,{navigateToPath}=useAppActions();
 const [open,setOpen]=useState(false),[retry,setRetry]=useState(0),[loaded,setLoaded]=useState(null),[error,setError]=useState(false),[downloadError,setDownloadError]=useState(false),[busy,setBusy]=useState(false);
 const [noticeDownloadErrorCause,setNoticeDownloadErrorCause]=useState(null);
 const [noticeErrorCause,setNoticeErrorCause]=useState(null);
 const signature=JSON.stringify(ledgerEvidenceSelection(rows)),scope=String(orgId)+':'+String(entryId||'')+':'+signature,live=useRef(scope);live.current=scope;
 useEffect(()=>()=>{live.current=null;},[]);
 useEffect(()=>{
  let active=true;const controller=new AbortController();setLoaded(null);(setNoticeErrorCause(null), setError(false));(setNoticeDownloadErrorCause(null), setDownloadError(false));setBusy(false);
  const selection=JSON.parse(signature);
  if(!selection.expenseItemIds.length&&!selection.expenseRequestIds.length&&!selection.invoiceIds.length){setLoaded({scope,documents:[]});return;}
  requestJSON('/bank-ledger/evidence/linked'+buildQueryString({orgId,entryId,expenseRequestIds:JSON.stringify(selection.expenseRequestIds),expenseItemIds:JSON.stringify(selection.expenseItemIds),invoiceIds:JSON.stringify(selection.invoiceIds)}),{skipCache:true,signal:controller.signal}).then(value=>{if(active)setLoaded({scope,...value});}).catch((noticeFailure)=>{if(active)(setNoticeErrorCause(noticeFailure), setError(true));});
  return()=>{active=false;controller.abort();};
 },[scope,retry]);
 const current=loaded?.scope===scope,documents=current?loaded.documents:[],expenses=documents.filter(document=>document.kind==='EXPENSE'),evidence=mergedLedgerEvidence(directFiles,documents),count=evidence.files.length+evidence.appDocuments.length+expenses.filter(document=>!document.files?.length).length;
 const download=async file=>{if(busy)return;const started=scope;setBusy(true);(setNoticeDownloadErrorCause(null), setDownloadError(false));try{const value=await requestJSON('/evidence-attachments/'+file.path.split('/')[2]+'/content'+buildQueryString({orgId}),{skipCache:true});if(live.current===started)downloadEvidenceFile(value);}catch (noticeFailure){if(live.current===started)(setNoticeDownloadErrorCause(noticeFailure), setDownloadError(true));}finally{if(live.current===started)setBusy(false);}};
 const preview=async file=>{
  if(busy)return;const started=scope,popup=window.open('about:blank','_blank');if(!popup){setDownloadError(true);return;}popup.opener=null;setBusy(true);(setNoticeDownloadErrorCause(null), setDownloadError(false));
  try{const value=await requestJSON('/evidence-attachments/'+file.path.split('/')[2]+'/content'+buildQueryString({orgId}),{skipCache:true});if(live.current===started)openEvidenceFile(value,popup);else popup.close();}
  catch (noticeFailure){popup.close();if(live.current===started)(setNoticeDownloadErrorCause(noticeFailure), setDownloadError(true));}finally{if(live.current===started)setBusy(false);}
 };
 const sourceButton=document=><Button size="small" onClick={()=>{setOpen(false);onSourceOpen?.();navigateToPath(document.sourcePath);}}>{t.open}</Button>;
 const originLabel=origin=>origin.kind==='DIRECT'?t.direct:t[origin.kind]+' · '+origin.number;
 const content=<Stack spacing={2} data-ledger-evidence-review>
  {!current&&!error&&<Typography role="status">{explainUserNotice(noticeErrorCause, t.loading, languageCode, {requireReason:true})}</Typography>}
  {error&&<AppNotice cause={noticeErrorCause} languageCode={languageCode} severity="error" action={<Button onClick={()=>setRetry(value=>value+1)}>{t.retry}</Button>}>{t.failed}</AppNotice>}
  {downloadError&&<AppNotice cause={noticeDownloadErrorCause} languageCode={languageCode} severity="error">{t.failed}</AppNotice>}
  {current&&!count&&<Typography>{t.empty}</Typography>}
  {expenses.map(document=><Box key={'EXPENSE'+document.id} data-linked-expense-document sx={{borderBottom:1,borderColor:'divider',pb:1}}><Typography fontWeight={600}>{t.EXPENSE} · {document.number}</Typography><Typography variant="body2">{t.status}: {t[document.status]||document.status}</Typography>{sourceButton(document)}</Box>)}
  {evidence.appDocuments.map(document=><Box key={document.kind+document.id} sx={{borderBottom:1,borderColor:'divider',pb:1}}><Typography fontWeight={600}>{t.INVOICE} · {document.number}</Typography><Typography variant="body2">{t.status}: {t[document.status]||document.status}</Typography><Typography variant="body2" color="text.secondary">{t.original}</Typography>{sourceButton(document)}</Box>)}
  {evidence.files.map(file=><Stack key={file.path} spacing={.5} sx={{borderBottom:1,borderColor:'divider',pb:1}}>
   <Stack direction="row" spacing={1} alignItems="center" useFlexGap flexWrap="wrap"><Typography sx={{overflowWrap:'anywhere',flex:1,minWidth:120,userSelect:'text'}}>{evidenceFileName(file)}</Typography>{nasEvidence(file)&&<><Button size="small" disabled={busy} onClick={()=>preview(file)}>{t.openFile}</Button><Button size="small" disabled={busy} onClick={()=>download(file)}>{t.download}</Button></>}</Stack>{file.reference&&<Typography variant="body2">{file.reference}</Typography>}
   {file.origins.map(origin=><Stack key={origin.key} direction="row" alignItems="center" useFlexGap flexWrap="wrap"><Typography variant="caption" color="text.secondary">{originLabel(origin)}{origin.status?' · '+(t[origin.status]||origin.status):''}</Typography>{origin.sourcePath&&sourceButton(origin)}</Stack>)}
  </Stack>)}
 </Stack>;
 if(inline)return content;
 return <><Button size="small" variant="outlined" onClick={()=>setOpen(true)}>{t.view}{current?' ('+count+')':''}</Button><DashboardDialog open={open} onClose={()=>setOpen(false)} languageCode={languageCode} fullWidth maxWidth="sm"><DialogTitle>{t.title}</DialogTitle><DialogContent>{content}</DialogContent></DashboardDialog></>;
}
