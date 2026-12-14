import {explainUserNotice} from '../utils/userNotice';
import {formatNumericValue} from '../utils/numericPresentation.mjs';
import useUnsavedChanges from '../hooks/useUnsavedChanges';
import React,{useEffect,useRef,useState} from 'react';
import {Button,Stack,Table,TableBody,TableCell,TableContainer,TableHead,TableRow,Typography,CircularProgress} from '@mui/material';
import Alert from './AppNotice';
import {RecordInteractionScope,RecordRow,RecordText} from './RecordInteraction';
import {TableActionsCell,TableActionsHeader} from './TableActions';
import TableStatusRow from './TableStatusRow';
import ListDetailDialog from './ListDetailDialog';
import RecordDetails from './RecordDetails';
import {personalDraftSummary,personalDraftInput,personalDraftLines,personalDraftFileNames} from '../utils/personalDraftPresentation.mjs';
import {requestJSON,buildQueryString} from '../utils/apiClient';
import {packPersonalDraft,unpackPersonalDraft} from '../utils/personalDocumentDraft.mjs';
import {isDefinitiveRequestError} from '../utils/requestFailure.mjs';
import {usePageDialogs} from './PageDialogProvider';

const texts={ko:{save:'임시 저장',list:'내 임시 저장',open:'이어 작성',remove:'삭제',close:'닫기',saved:'임시 저장됨',date:'저장 시각',confirm:'현재 입력을 임시 저장 내용으로 바꾸시겠습니까?',failed:'임시 저장을 처리하지 못했습니다.',unknown:'저장 결과를 확인하지 못했습니다. 같은 요청으로 재시도해 주세요.',retry:'재시도',large:'첨부를 포함한 임시 저장은 8MB 이하여야 합니다.',private:'현재 회사의 본인에게만 보입니다. 등록·결재·원장에는 반영되지 않습니다.'},en:{save:'Save draft',list:'My drafts',open:'Continue editing',remove:'Delete',close:'Close',saved:'Draft saved',date:'Saved at',confirm:'Replace current input with this draft?',failed:'Could not process the draft.',unknown:'Save result unknown. Retry the same request.',retry:'Retry',large:'Draft including attachments must be under 8MB.',private:'Visible only to you in this company. No registration, approval or ledger posting.'},vi:{save:'Lưu nháp',list:'Bản nháp của tôi',open:'Tiếp tục soạn',remove:'Xóa',close:'Đóng',saved:'Đã lưu nháp',date:'Thời gian lưu',confirm:'Thay nội dung hiện tại bằng bản nháp này?',failed:'Không thể xử lý bản nháp.',unknown:'Chưa xác định kết quả. Hãy thử lại cùng yêu cầu.',retry:'Thử lại',large:'Bản nháp kèm tệp phải dưới 8MB.',private:'Chỉ bạn trong công ty này xem được. Chưa đăng ký, phê duyệt hoặc ghi sổ.'}};

const previewText={ko:{party:'거래처 / 직원',documentDate:'작성일',remark:'비고',lines:'입력 행',preview:'미리보기',description:'내역',quantity:'수량',price:'단가',amount:'금액',currency:'통화',files:'첨부',hint:'초안을 열어 내용을 미리 확인하세요. 현재 입력은 바뀌지 않습니다.',changed:'초안이 변경되었습니다. 다시 미리본 뒤 이어 작성해 주세요.'},en:{party:'Company / employee',documentDate:'Document date',remark:'Remarks',lines:'Entry rows',preview:'Preview',description:'Description',quantity:'Quantity',price:'Unit price',amount:'Amount',currency:'Currency',files:'Attachments',hint:'Open a draft to preview it. Your current input is preserved.',changed:'The draft changed. Preview it again before continuing.'},vi:{party:'Đối tác / nhân viên',documentDate:'Ngày lập',remark:'Ghi chú',lines:'Số dòng',preview:'Xem trước',description:'Nội dung',quantity:'Số lượng',price:'Đơn giá',amount:'Số tiền',currency:'Tiền tệ',files:'Tệp đính kèm',hint:'Mở bản nháp để xem trước. Nội dung hiện tại được giữ nguyên.',changed:'Bản nháp đã thay đổi. Xem lại trước khi tiếp tục.'}};

function DraftPreview({stored,languageCode}){
 const t=previewText[languageCode]||previewText.en,summary=personalDraftSummary(stored.content),lines=personalDraftLines(stored.content),files=personalDraftFileNames(stored.content);
 const columns=[{key:'date',label:t.documentDate,value:line=>line.transactionDate},{key:'party',label:t.party,value:line=>line.counterparty?.name},{key:'description',label:t.description,value:line=>line.description||line.name||line.code||line.purpose},{key:'quantity',label:t.quantity,numeric:true,value:line=>line.quantity},{key:'unitPrice',label:t.price,numeric:true,value:line=>line.unitPrice},{key:'amount',label:t.amount,numeric:true,value:line=>line.amount},{key:'currency',label:t.currency,value:line=>line.currencyCode||line.currency||stored.content.currency}].filter(column=>column.key==='description'||lines.some(line=>column.value(line)!=null&&column.value(line)!==''));
 return <Stack spacing={2} data-personal-draft-preview><RecordDetails fields={[{key:'party',label:t.party,value:summary.party},{key:'date',label:t.documentDate,value:summary.date},{key:'remark',label:t.remark,value:stored.content.remark||stored.content.fields?.notes||stored.content.fields?.remark},{key:'lines',label:t.lines,value:summary.lineCount}]}/>
  {!!lines.length&&<TableContainer><Table size="small" data-table-kind="review" sx={{minWidth:Math.max(240,columns.length*100)}}><TableHead><TableRow>{columns.map(column=><TableCell key={column.key} align={column.numeric?'right':'left'}>{column.label}</TableCell>)}</TableRow></TableHead><TableBody>{lines.map((line,index)=><TableRow key={index}>{columns.map(column=><TableCell key={column.key} align={column.numeric?'right':'left'}>{column.value(line)??'—'}</TableCell>)}</TableRow>)}</TableBody></Table></TableContainer>}
  {!!files.length&&<Stack spacing={.5}><Typography variant="subtitle2">{t.files} ({files.length})</Typography>{files.map((name,index)=><Typography key={index} variant="body2" sx={{overflowWrap:'anywhere'}}>{name}</Typography>)}</Stack>}
 </Stack>;
}

export default function PersonalDocumentDrafts({orgId,kind,scope='',languageCode='ko',disabled,value,summary:summaryContext,onRestore,onSaved,onBusy,controller}){
 const t=texts[languageCode]||texts.en,dialogs=usePageDialogs();
 const [open,setOpen]=useState(false),[rows,setRows]=useState([]),[busy,setBusy]=useState(false),[error,setError]=useState(''),[saved,setSaved]=useState(false),[uncertain,setUncertain]=useState(false);
 const [preview,setPreview]=useState(null),previewSequence=useRef(0),context=useRef('');context.current=JSON.stringify([orgId,kind,scope]);
 const p=previewText[languageCode]||previewText.en;
 useEffect(()=>{previewSequence.current++;setPreview(null);return()=>{previewSequence.current++;};},[open,orgId,kind,scope]);
 useUnsavedChanges(busy||uncertain);
 const valueKey=JSON.stringify(value);useEffect(()=>setSaved(false),[valueKey]);
 const current=useRef(null),attempt=useRef(null),lock=useRef(false),alive=useRef(true);
 const base='/personal-document-drafts/'+kind,query=buildQueryString({orgId});
 useEffect(()=>{alive.current=true;onBusy?.(false);return()=>{alive.current=false;};},[]);
 const refresh=async()=>{const key=context.current;const data=await requestJSON(base+buildQueryString({orgId,scope}),{skipCache:true});if(alive.current&&context.current===key)setRows(data.rows);};
 const showPreview=async row=>{
  const token=++previewSequence.current,key=context.current;setPreview({row,loading:true});
  try{const stored=await requestJSON(base+'/'+row.id+query,{skipCache:true});if(stored.scope!==scope)throw Error('DRAFT_SCOPE_INVALID');if(alive.current&&previewSequence.current===token&&context.current===key)setPreview({row,stored});}
  catch{if(alive.current&&previewSequence.current===token&&context.current===key)setPreview({row,error:true});}
 };
 const restore=()=>run(async()=>{
  if(!preview?.stored||!await dialogs.confirm(t.confirm,{purpose:'discard'}))return;
  const key=context.current,stored=await requestJSON(base+'/'+preview.row.id+query,{skipCache:true});
  if(stored.scope!==scope)throw Error('DRAFT_SCOPE_INVALID');
  if(!alive.current||context.current!==key)return;
  if(stored.revision!==preview.stored.revision){setError(p.changed);await showPreview(preview.row);return;}
  onRestore(unpackPersonalDraft(personalDraftInput(stored.content)));current.current=stored;setOpen(false);
 });
 const run=async action=>{
  if(lock.current||disabled)return;lock.current=true;setBusy(true);onBusy?.(true);setError('');setSaved(false);
  try{await action();}catch(e){if(alive.current)setError(explainUserNotice(e, e.message==='DRAFT_TOO_LARGE'?t.large:t.failed, languageCode));}finally{lock.current=false;if(alive.current){setBusy(false);onBusy?.(Boolean(attempt.current));}}
 };
 const mutate=async(method,target,content)=>{
  const pending=attempt.current||{method,id:target?.id||crypto.randomUUID(),body:{revision:target?.revision||0,mutationId:crypto.randomUUID(),scope,content}};
  attempt.current=pending;
  try{const result=await requestJSON(base+'/'+pending.id+query,{method:pending.method,body:JSON.stringify(pending.body)});attempt.current=null;setUncertain(false);return result;}
  catch(e){if(isDefinitiveRequestError(e)){attempt.current=null;setUncertain(false);}else{setUncertain(true);setError(explainUserNotice(e, t.unknown, languageCode));}throw e;}
 };
 const save=()=>run(async()=>{
  const content=attempt.current?.body.content||{...await packPersonalDraft(value),__personalDraftSummary:personalDraftSummary(value,summaryContext)};
  if(new Blob([JSON.stringify(content)]).size>8*1024*1024)throw Error('DRAFT_TOO_LARGE');
  const result=await mutate('PUT',current.current,content);current.current=result;if(alive.current){onSaved?.();setSaved(true);}
 });
 if(controller)controller.current={clear:async()=>{const target=current.current;if(!target)return;await requestJSON(base+'/'+target.id+query,{method:'DELETE',body:JSON.stringify({revision:target.revision,mutationId:crypto.randomUUID(),scope})});current.current=null;}};
 const retry=()=>run(async()=>{const operation=attempt.current.method;const result=await mutate();if(!alive.current)return;if(operation==='PUT'){current.current=result;onSaved?.();setSaved(true);}else{if(current.current?.id===result.id)current.current=null;await refresh();}});
 return <><Button disabled={disabled||busy} onClick={uncertain?retry:save}>{uncertain?t.retry:t.save}</Button><Button disabled={disabled||busy||uncertain} onClick={()=>run(async()=>{await refresh();setOpen(true);})}>{t.list}</Button>{saved&&<Typography variant="caption">{t.saved}</Typography>}{error&&<Typography role="alert" color="error" variant="caption">{uncertain?t.unknown:error}</Typography>}
 <ListDetailDialog open={open} languageCode={languageCode} title={t.list} closeDisabled={busy||uncertain} onClose={()=>{if(!busy&&!uncertain)setOpen(false);}}
  tools={<Stack spacing={1}><Alert severity="info">{t.private}</Alert>{error&&<Alert severity="error">{error}</Alert>}</Stack>}
  list={<TableContainer><Table data-table-kind="records" size="small" sx={{minWidth:480}}><TableHead><TableRow><TableCell>{t.date}</TableCell><TableCell>{p.remark}</TableCell><TableActionsHeader languageCode={languageCode}/></TableRow></TableHead><RecordInteractionScope>{rows.map(row=><RecordRow key={row.id} recordKey={row.id} onOpen={()=>showPreview(row)} openPresentation="inline" openLabel={p.preview} disabled={busy||uncertain}>
   <TableCell><RecordText>{new Date(row.updatedAt).toLocaleString(languageCode)}</RecordText></TableCell>
   <TableCell><Stack spacing={.5}><RecordText>{row.summary?.party||'—'}</RecordText><RecordText>{row.summary?.date||'—'}</RecordText><RecordText>{row.summary?.remark||'—'}</RecordText>{row.summary?.lineCount!=null&&<Typography variant="caption">{p.lines}: {formatNumericValue(row.summary.lineCount)}</Typography>}</Stack></TableCell>
   <TableActionsCell languageCode={languageCode}><Button disabled={busy||uncertain} onClick={event=>{if(event.detail>1)return;run(async()=>{if(!await dialogs.confirm(t.remove+'?',{purpose:'discard'}))return;await mutate('DELETE',row,null);if(current.current?.id===row.id)current.current=null;if(preview?.row.id===row.id)setPreview(null);await refresh();});}}>{t.remove}</Button></TableActionsCell>
  </RecordRow>)}{!rows.length&&<TableStatusRow colSpan={3} languageCode={languageCode}/>}</RecordInteractionScope></Table></TableContainer>}
  detail={preview?.loading?<CircularProgress aria-label={p.preview}/>:preview?.error?<Alert severity="error" action={<Button onClick={()=>showPreview(preview.row)}>{t.retry}</Button>}>{t.failed}</Alert>:preview?.stored?<DraftPreview stored={preview.stored} languageCode={languageCode}/>:<Typography color="text.secondary">{p.hint}</Typography>}
  actions={<>{uncertain&&<Button disabled={busy} onClick={retry}>{t.retry}</Button>}<Button disabled={busy||uncertain||disabled||!preview?.stored} variant="contained" onClick={restore}>{t.open}</Button></>}/></>;
}
