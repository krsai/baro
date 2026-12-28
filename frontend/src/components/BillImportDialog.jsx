import {voyageText} from '../constants/shippingVoyage.mjs';
import {explainUserNotice} from '../utils/userNotice';
import React,{useEffect,useRef,useState} from 'react';
import {Button,DialogTitle,DialogContent,DialogActions,Stack,Typography,Box} from '@mui/material';
import AppDialog from './AppDialog';
import AppNotice from './AppNotice';
import {requestJSON,buildQueryString} from '../utils/apiClient';
import {isDefinitiveRequestError} from '../utils/requestFailure.mjs';
import useUnsavedChanges from '../hooks/useUnsavedChanges';
import {shippingDocumentEntryText} from '../constants/shippingDocumentEntry';
import BillUploadButton from './BillUploadButton';

const texts={
 ko:{title:'외부 BL · AI 분석',file:'파일 선택 · 분석 대기열에 추가',hint:'PDF·PNG·JPEG·TXT, 최대 6MiB / 10쪽. 한 번에 한 작업씩 처리합니다. 스캔 문서는 로컬 OCR이 필요합니다. 결과를 원본과 비교하고 적용 후 저장하세요.',PENDING:'분석 대기',PROCESSING:'분석 중',READY:'검토 가능',FAILED:'분석 실패 · 로컬 OCR과 파일을 확인하세요',apply:'입력에 적용',original:'원본 열기',retry:'재시도',close:'닫기',failed:'처리하지 못했습니다. 다시 시도해 주세요.',large:'6MiB 이하 파일을 선택하세요.',confirm:'분석된 값으로 현재 BL 입력을 교체할까요? 운송 원본은 변경하지 않습니다.',review:'AI가 읽은 값입니다. 빈칸·번호·날짜·수량을 원본과 확인하세요.'},
 en:{title:'External BL · AI analysis',file:'Choose file · Queue analysis',hint:'PDF, PNG, JPEG, TXT; up to 6MiB / 10 pages. Jobs run one at a time. Scans require local OCR. Compare with the original, apply, then save.',PENDING:'Queued',PROCESSING:'Analyzing',READY:'Ready for review',FAILED:'Analysis failed · Check local OCR and the file',apply:'Apply to form',original:'Open original',retry:'Retry',close:'Close',failed:'Could not process. Please retry.',large:'Choose a file up to 6MiB.',confirm:'Replace this BL input with the extracted values? The transport source will stay unchanged.',review:'AI extracted values. Check blanks, numbers, dates and quantities against the original.'},
 vi:{title:'BL bên ngoài · Phân tích AI',file:'Chọn tệp · Thêm vào hàng đợi',hint:'PDF, PNG, JPEG, TXT; tối đa 6MiB / 10 trang. Xử lý từng tác vụ. Bản quét cần OCR cục bộ. Đối chiếu bản gốc, áp dụng rồi lưu.',PENDING:'Đang chờ',PROCESSING:'Đang phân tích',READY:'Có thể kiểm tra',FAILED:'Phân tích thất bại · Kiểm tra OCR và tệp',apply:'Áp dụng vào biểu mẫu',original:'Mở bản gốc',retry:'Thử lại',close:'Đóng',failed:'Không thể xử lý. Vui lòng thử lại.',large:'Chọn tệp tối đa 6MiB.',confirm:'Thay nội dung BL bằng dữ liệu trích xuất? Không thay đổi vận chuyển gốc.',review:'Dữ liệu do AI trích xuất. Kiểm tra ô trống, số, ngày và số lượng với bản gốc.'}
};
export default function BillImportDialog({jobId,orgId,kind,languageCode,disabled,onApply,confirm,onStateChange,startOpen=false,hideTrigger=false,onClose,autoRegister=false,masterId,onChanged,onRegistered}){
 const t=texts[languageCode]||texts.en,entry=shippingDocumentEntryText[languageCode]||shippingDocumentEntryText.en;
 const [open,setOpen]=useState(startOpen),[rows,setRows]=useState([]),[error,setError]=useState(''),[busy,setBusy]=useState(false),[uncertain,setUncertain]=useState(false),[preview,setPreview]=useState(null);
 const pending=useRef(null),registerPending=useRef(null),lock=useRef(false),live=useRef(true),url=useRef(null),registeredSeen=useRef(new Set()),changed=useRef(onChanged);
 changed.current=onChanged;
 useUnsavedChanges(busy||uncertain);
 const base='/freight/transport-jobs/'+jobId+'/bl-imports',query=buildQueryString({orgId});
 useEffect(()=>{live.current=true;return()=>{live.current=false;if(url.current)URL.revokeObjectURL(url.current);};},[]);
 useEffect(()=>{onStateChange?.({busy,uncertain});},[busy,uncertain,onStateChange]);
 useEffect(()=>{if(!open)return;let active=true;const load=()=>requestJSON(base+query,{skipCache:true}).then(result=>{if(active){const selected=result.rows.filter(row=>row.kind===kind);setRows(selected);if(selected.some(row=>row.registeredBillId&&!registeredSeen.current.has(row.registeredBillId))){selected.forEach(row=>{if(row.registeredBillId)registeredSeen.current.add(row.registeredBillId);});changed.current?.();}}}).catch((noticeFailure)=>{if(active)setError(explainUserNotice(noticeFailure, t.failed, languageCode));});load();const timer=setInterval(load,5000);return()=>{active=false;clearInterval(timer);};},[open,base,query,kind,t.failed]);
 const submit=async()=>{
  if(lock.current||!pending.current)return;lock.current=true;setBusy(true);setError('');
  try{await requestJSON(base+query,{method:'POST',body:JSON.stringify(pending.current)});pending.current=null;if(live.current){onChanged?.();setUncertain(false);try{const result=await requestJSON(base+query,{skipCache:true});if(live.current)setRows(result.rows.filter(row=>row.kind===kind));}catch (noticeFailure){if(live.current)setError(explainUserNotice(noticeFailure, t.failed, languageCode));}}}
  catch(e){if(live.current){const unknown=!isDefinitiveRequestError(e);setUncertain(unknown);if(!unknown)pending.current=null;setError(explainUserNotice(e, t.failed, languageCode));}}
  finally{lock.current=false;if(live.current)setBusy(false);}
 };
 const upload=async file=>{
  if(!file||busy||uncertain)return;if(file.size>6*1024*1024){setError(t.large);return;}
  setBusy(true);
  try{const data=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=reject;reader.readAsDataURL(file);});if(!live.current)return;pending.current={id:crypto.randomUUID(),kind,...(autoRegister?{autoRegister:true,masterId:masterId||null}:{}),fileName:file.name,mime:file.type||(/\.txt$/i.test(file.name)?'text/plain':''),base64:String(data).split(',')[1]};await submit();}
  catch (noticeFailure){if(live.current)setError(explainUserNotice(noticeFailure, t.failed, languageCode));}finally{if(live.current)setBusy(false);}
 };
 const original=async row=>{
  try{const value=await requestJSON(base+'/'+row.id+query,{skipCache:true});if(!live.current)return;const bytes=Uint8Array.from(atob(value.base64),c=>c.charCodeAt(0));if(url.current)URL.revokeObjectURL(url.current);url.current=URL.createObjectURL(new Blob([bytes],{type:value.mime}));setPreview({url:url.current,mime:value.mime});}
  catch (noticeFailure){if(live.current)setError(explainUserNotice(noticeFailure, t.failed, languageCode));}
 };
 const retry=async row=>{if(lock.current)return;lock.current=true;setBusy(true);try{await requestJSON(base+'/'+row.id+'/retry'+query,{method:'POST',body:'{}'});const result=await requestJSON(base+query,{skipCache:true});if(live.current)setRows(result.rows.filter(row=>row.kind===kind));}catch (noticeFailure){if(live.current)setError(explainUserNotice(noticeFailure, t.failed, languageCode));}finally{lock.current=false;if(live.current)setBusy(false);}};
 const close=()=>{if(!busy&&!uncertain){setOpen(false);onClose?.();}};
 const register=async row=>{if(lock.current)return;lock.current=true;registerPending.current=row.id;setBusy(true);setError('');try{const saved=await requestJSON(base+'/'+row.id+'/register'+query,{method:'POST',body:'{}'});if(live.current){registerPending.current=null;setUncertain(false);setRows(old=>old.map(item=>item.id===row.id?{...item,registeredBillId:saved.id,registrationError:null}:item));onChanged?.();}}catch(e){if(live.current){const unknown=!isDefinitiveRequestError(e);setUncertain(unknown);setError(explainUserNotice(e,entry.registerFailed,languageCode));if(!unknown)registerPending.current=null;}}finally{lock.current=false;if(live.current)setBusy(false);}};
 return <>{!hideTrigger&&<Button disabled={disabled} onClick={()=>setOpen(true)} sx={{alignSelf:'flex-start'}}>{t.title}</Button>}{open&&<AppDialog open fullWidth maxWidth="lg" onClose={close}><DialogTitle>{t.title}</DialogTitle><DialogContent><Stack spacing={2}>
  <Typography variant="body2">{autoRegister?entry.aiHint:t.hint}</Typography><BillUploadButton languageCode={languageCode} variant="outlined" disabled={busy||uncertain||disabled} label={autoRegister?entry.ai:t.file} onFile={upload} onError={setError}/>
  {error&&<AppNotice severity="error" action={uncertain&&<Button disabled={busy} onClick={()=>registerPending.current?register({id:registerPending.current}):submit()}>{t.retry}</Button>}>{error}</AppNotice>}
  {rows.map(row=><Box key={row.id} sx={{borderBottom:1,borderColor:'divider',pb:2}}><Stack direction="row" gap={1} alignItems="center" useFlexGap flexWrap="wrap"><Typography sx={{flex:1}}>{row.fileName} · {autoRegister?(row.registeredBillId?entry.registered:row.registrationError==='FREIGHT_VOYAGE_MISMATCH'?voyageText(languageCode).mismatch:row.registrationError?entry.registerFailed:row.status==='FAILED'?entry.failed:t[row.status]):t[row.status]}</Typography><Button disabled={busy||uncertain} onClick={()=>original(row)}>{t.original}</Button>{row.status==='FAILED'&&<Button disabled={busy||uncertain} onClick={()=>retry(row)}>{t.retry}</Button>}{row.registeredBillId&&<Button disabled={busy||uncertain} onClick={()=>{close();onRegistered?.(row.registeredBillId);}}>{entry.open}</Button>}{row.status==='READY'&&row.registration?.autoRegister&&!row.registeredBillId&&onApply&&<Button disabled={disabled||busy||uncertain} onClick={()=>{onApply({...row.result,data:{...row.result.data,sourceImportId:row.id}});close();}}>{entry.manual}</Button>}{row.status==='READY'&&row.registration?.autoRegister&&!row.registeredBillId&&<Button disabled={disabled||busy||uncertain} onClick={()=>register(row)}>{entry.register}</Button>}{row.status==='READY'&&!row.registration?.autoRegister&&<Button disabled={disabled||busy||uncertain} onClick={async()=>{if(await confirm(t.confirm)){onApply?.({...row.result,data:{...row.result.data,sourceImportId:row.id}});close();}}}>{t.apply}</Button>}</Stack>{row.result&&<><Typography variant="caption">{t.review}</Typography><Box component="pre" sx={{whiteSpace:'pre-wrap',overflowWrap:'anywhere',fontSize: 'var(--ui-body-font-size)'}}>{[row.result.number,row.result.issuer,...Object.entries(row.result.data).map(([key,value])=>key+': '+value)].filter(Boolean).join('\n')}</Box></>}</Box>)}
  {preview&&(preview.mime.startsWith('image/')?<Box component="img" src={preview.url} alt={t.original} sx={{maxWidth:'100%'}}/>:<Box component="iframe" title={t.original} src={preview.url} sx={{width:'100%',height:600,border:0}}/>)}
 </Stack></DialogContent><DialogActions><Button disabled={busy||uncertain} onClick={close}>{t.close}</Button></DialogActions></AppDialog>}</>;
}
