import useUnsavedChanges from '../hooks/useUnsavedChanges';
import React,{useEffect,useRef,useState} from 'react';
import {Button,Dialog,DialogTitle,DialogContent,DialogActions,Stack,Table,TableCell,TableHead,TableRow,Typography} from '@mui/material';
import Alert from './AppNotice';
import {RecordInteractionScope,RecordRow,RecordOpenButton} from './RecordInteraction';
import {requestJSON,buildQueryString} from '../utils/apiClient';
import {packPersonalDraft,unpackPersonalDraft} from '../utils/personalDocumentDraft.mjs';
import {isDefinitiveRequestError} from '../utils/requestFailure.mjs';
import {usePageDialogs} from './PageDialogProvider';

const texts={ko:{save:'임시 저장',list:'내 임시 저장',open:'이어 작성',remove:'삭제',close:'닫기',saved:'임시 저장됨',date:'저장 시각',confirm:'현재 입력을 임시 저장 내용으로 바꾸시겠습니까?',failed:'임시 저장을 처리하지 못했습니다.',unknown:'저장 결과를 확인하지 못했습니다. 같은 요청으로 재시도해 주세요.',retry:'재시도',large:'첨부를 포함한 임시 저장은 8MB 이하여야 합니다.',private:'현재 회사의 본인에게만 보입니다. 등록·결재·원장에는 반영되지 않습니다.'},en:{save:'Save draft',list:'My drafts',open:'Continue editing',remove:'Delete',close:'Close',saved:'Draft saved',date:'Saved at',confirm:'Replace current input with this draft?',failed:'Could not process the draft.',unknown:'Save result unknown. Retry the same request.',retry:'Retry',large:'Draft including attachments must be under 8MB.',private:'Visible only to you in this company. No registration, approval or ledger posting.'},vi:{save:'Lưu nháp',list:'Bản nháp của tôi',open:'Tiếp tục soạn',remove:'Xóa',close:'Đóng',saved:'Đã lưu nháp',date:'Thời gian lưu',confirm:'Thay nội dung hiện tại bằng bản nháp này?',failed:'Không thể xử lý bản nháp.',unknown:'Chưa xác định kết quả. Hãy thử lại cùng yêu cầu.',retry:'Thử lại',large:'Bản nháp kèm tệp phải dưới 8MB.',private:'Chỉ bạn trong công ty này xem được. Chưa đăng ký, phê duyệt hoặc ghi sổ.'}};

export default function PersonalDocumentDrafts({orgId,kind,scope='',languageCode='ko',disabled,value,onRestore,onSaved,onBusy,controller}){
 const t=texts[languageCode]||texts.en,dialogs=usePageDialogs();
 const [open,setOpen]=useState(false),[rows,setRows]=useState([]),[busy,setBusy]=useState(false),[error,setError]=useState(''),[saved,setSaved]=useState(false),[uncertain,setUncertain]=useState(false);
 useUnsavedChanges(busy||uncertain);
 const valueKey=JSON.stringify(value);useEffect(()=>setSaved(false),[valueKey]);
 const current=useRef(null),attempt=useRef(null),lock=useRef(false),alive=useRef(true);
 const base='/personal-document-drafts/'+kind,query=buildQueryString({orgId});
 useEffect(()=>{alive.current=true;onBusy?.(false);return()=>{alive.current=false;};},[]);
 const refresh=async()=>{const data=await requestJSON(base+buildQueryString({orgId,scope}),{skipCache:true});if(alive.current)setRows(data.rows);};
 const run=async action=>{
  if(lock.current||disabled)return;lock.current=true;setBusy(true);onBusy?.(true);setError('');setSaved(false);
  try{await action();}catch(e){if(alive.current)setError(e.message==='DRAFT_TOO_LARGE'?t.large:t.failed);}finally{lock.current=false;if(alive.current){setBusy(false);onBusy?.(Boolean(attempt.current));}}
 };
 const mutate=async(method,target,content)=>{
  const pending=attempt.current||{method,id:target?.id||crypto.randomUUID(),body:{revision:target?.revision||0,mutationId:crypto.randomUUID(),scope,content}};
  attempt.current=pending;
  try{const result=await requestJSON(base+'/'+pending.id+query,{method:pending.method,body:JSON.stringify(pending.body)});attempt.current=null;setUncertain(false);return result;}
  catch(e){if(isDefinitiveRequestError(e)){attempt.current=null;setUncertain(false);}else{setUncertain(true);setError(t.unknown);}throw e;}
 };
 const save=()=>run(async()=>{
  const content=attempt.current?.body.content||await packPersonalDraft(value);
  if(new Blob([JSON.stringify(content)]).size>8*1024*1024)throw Error('DRAFT_TOO_LARGE');
  const result=await mutate('PUT',current.current,content);current.current=result;if(alive.current){onSaved?.();setSaved(true);}
 });
 if(controller)controller.current={clear:async()=>{const target=current.current;if(!target)return;await requestJSON(base+'/'+target.id+query,{method:'DELETE',body:JSON.stringify({revision:target.revision,mutationId:crypto.randomUUID(),scope})});current.current=null;}};
 const retry=()=>run(async()=>{const operation=attempt.current.method;const result=await mutate();if(!alive.current)return;if(operation==='PUT'){current.current=result;onSaved?.();setSaved(true);}else{if(current.current?.id===result.id)current.current=null;await refresh();}});
 return <><Button disabled={disabled||busy} onClick={uncertain?retry:save}>{uncertain?t.retry:t.save}</Button><Button disabled={disabled||busy||uncertain} onClick={()=>run(async()=>{await refresh();setOpen(true);})}>{t.list}</Button>{saved&&<Typography variant="caption">{t.saved}</Typography>}{error&&<Typography role="alert" color="error" variant="caption">{uncertain?t.unknown:error}</Typography>}
 <Dialog open={open} onClose={()=>{if(!busy&&!uncertain)setOpen(false);}} fullWidth maxWidth="sm"><DialogTitle>{t.list}</DialogTitle><DialogContent><Stack spacing={1}><Alert severity="info">{t.private}</Alert>{error&&<Alert severity="error">{error}</Alert>}<Table size="small"><TableHead><TableRow><TableCell>{t.date}</TableCell><TableCell/></TableRow></TableHead><RecordInteractionScope>{rows.map(row=>{
  const restore=()=>run(async()=>{if(!await dialogs.confirm(t.confirm,{purpose:'discard'}))return;const stored=await requestJSON(base+'/'+row.id+query,{skipCache:true});if(stored.scope!==scope)throw Error('DRAFT_SCOPE_INVALID');if(!alive.current)return;onRestore(unpackPersonalDraft(stored.content));current.current=stored;setOpen(false);});
  return <RecordRow key={row.id} recordKey={row.id} onOpen={restore} openPresentation="inline" disabled={busy||uncertain}><TableCell><RecordOpenButton disabled={busy||uncertain} onOpen={restore}>{new Date(row.updatedAt).toLocaleString(languageCode)}</RecordOpenButton></TableCell><TableCell><Button disabled={busy||uncertain} onClick={()=>run(async()=>{if(!await dialogs.confirm(t.remove+'?',{purpose:'discard'}))return;await mutate('DELETE',row,null);if(current.current?.id===row.id)current.current=null;await refresh();})}>{t.remove}</Button></TableCell></RecordRow>;
 })}</RecordInteractionScope></Table></Stack></DialogContent><DialogActions>{uncertain&&<Button disabled={busy} onClick={retry}>{t.retry}</Button>}<Button disabled={busy||uncertain} onClick={()=>setOpen(false)}>{t.close}</Button></DialogActions></Dialog></>;
}
