import useDocumentVisible from '../hooks/useDocumentVisible';
import {useRequestScopeContext} from '../context/RequestScopeContext';
import {explainUserNotice} from '../utils/userNotice';
import React,{useEffect,useState} from 'react';
import {Button,Paper,Stack,TextField,Typography} from '@mui/material';
import Alert from './AppNotice';
import {API_BASE,requestJSON} from '../utils/apiClient';

const labels={
 ko:{title:'로컬 AI 연결',connect:'연결 키 발급 / 교체',disable:'연결 중지',refresh:'상태 새로고침',retry:'실패 작업 재시도',key:'NAS 연결 키 (이 화면에서만 표시)',secret:'키는 NAS에 직접 입력하세요. 채팅에 보내지 마세요. 키를 교체하면 이전 키는 만료됩니다.',off:'미연결',waiting:'NAS 응답 대기',online:'NAS 연결됨',stopped:'중지됨',error:'로컬 AI 설정을 처리하지 못했습니다.',seen:'최근 NAS 응답',api:'NAS 설정에 입력할 API 주소',pending:'대기',processing:'번역 중',ready:'완료',failed:'실패'},
 en:{title:'Local AI connection',connect:'Issue / replace connection key',disable:'Stop connection',refresh:'Refresh status',retry:'Retry failed jobs',key:'NAS connection key (shown only here)',secret:'Enter the key directly on your NAS. Do not share it in chat. Replacing the key expires the previous key.',off:'Not connected',waiting:'Waiting for NAS',online:'NAS connected',stopped:'Stopped',error:'Could not update local AI settings.',seen:'Last NAS response',api:'API address for NAS setup',pending:'Pending',processing:'Translating',ready:'Ready',failed:'Failed'},
 vi:{title:'Kết nối AI nội bộ',connect:'Tạo / thay khóa kết nối',disable:'Dừng kết nối',refresh:'Làm mới trạng thái',retry:'Thử lại tác vụ lỗi',key:'Khóa kết nối NAS (chỉ hiện tại đây)',secret:'Nhập khóa trực tiếp trên NAS. Không gửi qua trò chuyện. Thay khóa sẽ vô hiệu hóa khóa cũ.',off:'Chưa kết nối',waiting:'Đang chờ NAS',online:'Đã kết nối NAS',stopped:'Đã dừng',error:'Không thể cập nhật cài đặt AI.',seen:'NAS phản hồi gần nhất',api:'Địa chỉ API để thiết lập NAS',pending:'Đang chờ',processing:'Đang dịch',ready:'Hoàn tất',failed:'Lỗi'}
};
export default function LocalAiSettings({languageCode}){
 const t=labels[languageCode]||labels.en;
 const keyLabels=languageCode==='ko'?{copy:'연결 키 복사',copied:'복사 완료',show:'키 표시',hide:'키 숨기기',failed:'복사하지 못했습니다. 키 표시를 누른 뒤 키를 직접 선택해 복사하세요.'}:languageCode==='vi'?{copy:'Sao chép khóa',copied:'Đã sao chép',show:'Hiện khóa',hide:'Ẩn khóa',failed:'Không thể sao chép. Hiện khóa rồi chọn và sao chép trực tiếp.'}:{copy:'Copy connection key',copied:'Copied',show:'Show key',hide:'Hide key',failed:'Could not copy. Show the key, then select and copy it manually.'};
 const [showKey,setShowKey]=useState(false),[copied,setCopied]=useState(false),[copyError,setCopyError]=useState(false);
 const [noticeCopyErrorCause,setNoticeCopyErrorCause]=useState(null);
 const copyKey=async()=>{setCopied(false);(setNoticeCopyErrorCause(null), setCopyError(false));try{await navigator.clipboard.writeText(token);setCopied(true);}catch (noticeFailure){(setNoticeCopyErrorCause(noticeFailure), setCopyError(true));}};
 const help=languageCode==='ko'?'모든 SaaS 사용 회사에 공통으로 사용하는 NAS AI 연결입니다. 한 번 연결하면 새 비고와 모든 업무 결재의 신청·승인·반려 사유를 한국어·영어·베트남어로 별도 저장합니다. 원문과 회사별 데이터는 보존하며, 신규 가입 회사도 자동 적용됩니다.':languageCode==='vi'?'Một kết nối NAS AI dùng chung cho mọi công ty SaaS, bao gồm công ty mới. Ghi chú và lý do đề nghị/phê duyệt/từ chối mới được lưu riêng bằng tiếng Hàn, Anh và Việt. Giữ nguyên nội dung gốc và phân tách dữ liệu từng công ty.':'One NAS AI connection serves all SaaS companies, including new companies. New remarks and application/approval/rejection reasons for every workflow are stored separately in Korean, English and Vietnamese. Original text and company data isolation are preserved.';
 const [status,setStatus]=useState(null),[token,setToken]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const {active}=useRequestScopeContext(),visible=useDocumentVisible();
 const actionLock=React.useRef(false),readId=React.useRef(0);
 useEffect(()=>{
  if(!active||!visible)return;
  let alive=true,timer;
  const load=async()=>{
   const id=readId.current;
   try{
    if(actionLock.current)return;
    const value=await requestJSON('/local-ai/connection',{skipCache:true,skipGlobalLoading:true});
    if(alive&&id===readId.current)setStatus(value);
   }catch(err){
    if(alive&&id===readId.current&&!actionLock.current&&err.status!==403)setError(explainUserNotice(err,t.error,languageCode));
   }finally{if(alive)timer=setTimeout(load,15000);}
  };
  void load();
  return()=>{alive=false;clearTimeout(timer);};
 },[active,visible,languageCode,t.error]);
 const action=async(path,method)=>{if(actionLock.current)return;actionLock.current=true;readId.current++;setBusy(true);setError('');try{const result=await requestJSON(path,{method,skipCache:true});if(result.token){setToken(result.token);setShowKey(false);setCopied(false);(setNoticeCopyErrorCause(null), setCopyError(false));}if(method==='DELETE'){setToken('');setShowKey(false);setCopied(false);(setNoticeCopyErrorCause(null), setCopyError(false));}setStatus(method==='GET'?result:await requestJSON('/local-ai/connection',{skipCache:true}));}catch (noticeFailure){setError(explainUserNotice(noticeFailure, t.error, languageCode));}finally{actionLock.current=false;setBusy(false);}};
 if(!status&&!error)return null;
 const connected=status?.enabled&&status.lastSeenAt&&Date.now()-new Date(status.lastSeenAt).getTime()<60000;
 const testLabel=languageCode==='ko'?'연결 번역 시험':languageCode==='vi'?'Thử dịch kết nối':'Test translation';
 const setupLabel=languageCode==='ko'?'NAS SSH에서 순서대로 실행 (처음 한 번)':languageCode==='vi'?'Chạy theo thứ tự trong SSH của NAS':'Run in NAS SSH in this order (once)';
 const updateLabels=languageCode==='ko'?{title:'작은 모델 적용 / worker 업데이트',help:'기존 연결 키를 유지합니다. 아래 명령을 순서대로 실행한 뒤 연결 번역 시험으로 품질과 시간을 확인하세요. 0.5B 모델은 NAS에 설치되어 있어야 합니다.',step:'업데이트'}:languageCode==='vi'?{title:'Áp dụng mô hình nhỏ / cập nhật worker',help:'Giữ nguyên khóa. Chạy lần lượt rồi thử dịch để kiểm tra chất lượng và thời gian. NAS phải có mô hình 0.5B.',step:'Cập nhật'}:{title:'Apply small model / update worker',help:'Keeps the connection key. Run in order, then test translation quality and time. The 0.5B model must already be installed on the NAS.',step:'Update'};
 const apiAddress=new URL(API_BASE.replace(/\/$/,''),window.location.origin).href.replace(/\/$/,'');
 const workerUrl=new URL(apiAddress+'/local-ai/worker.py');
 const downloadCode=`import urllib.request; urllib.request.urlretrieve(${JSON.stringify(workerUrl.href)}, "/config/worker.py")`;
 const shellQuote=value=>"'"+value.replaceAll("'","'\\''")+"'";
 const workerName='baro-ai-worker';
 const commands=[`sudo docker run --rm -v ${workerName}:/config python:3.11-alpine python -c ${shellQuote(downloadCode)}`,
  `sudo docker run --rm -it -v ${workerName}:/config python:3.11-alpine python /config/worker.py --setup`,
  `sudo docker run -d --name ${workerName} --restart unless-stopped --network container:ollama -v ${workerName}:/config python:3.11-alpine python -u /config/worker.py`];
 const updateCommands=[commands[0],`sudo docker run --rm -v ${workerName}:/config python:3.11-alpine python /config/worker.py --configure-model qwen2.5:0.5b`,`sudo docker restart ${workerName}`];
 return <Paper variant="outlined" sx={{p:2,mt:2}}><Stack spacing={2}>
  <Typography variant="h6">{t.title}</Typography><Typography variant="body2">{help}</Typography>
  {error&&<Alert severity="error">{error}</Alert>}
  <Typography>{!status?.configured?t.off:!status.enabled?t.stopped:connected?t.online:t.waiting}</Typography>
  {status?.lastSeenAt&&<Typography variant="caption">{t.seen}: {new Date(status.lastSeenAt).toLocaleString()}</Typography>}
  <Typography variant="body2">{[['PENDING','pending'],['PROCESSING','processing'],['READY','ready'],['FAILED','failed']].map(([key,label])=>`${t[label]} ${status?.counts?.find(row=>row.status===key)?.count||0}`).join(' · ')}</Typography>
  <TextField label={t.api} value={apiAddress} InputProps={{readOnly:true}}/>
  <Stack direction="row" useFlexGap flexWrap="wrap" spacing={1}>
   <Button disabled={busy} onClick={()=>action('/local-ai/connection','POST')}>{t.connect}</Button>
   <Button disabled={busy||!status?.enabled} onClick={()=>action('/local-ai/connection','DELETE')}>{t.disable}</Button>
   <Button disabled={busy} onClick={()=>action('/local-ai/connection','GET')}>{t.refresh}</Button>
   <Button disabled={busy||!status?.enabled} onClick={()=>action('/local-ai/retry','POST')}>{t.retry}</Button>
   <Button disabled={busy||!status?.enabled} onClick={()=>action('/local-ai/test','POST')}>{testLabel}</Button>
  </Stack>
  {token&&<><TextField label={t.key} type={showKey?'text':'password'} value={token} InputProps={{readOnly:true}} onFocus={event=>event.target.select()}/><Stack direction="row" spacing={1}><Button disabled={busy} onClick={copyKey}>{copied?keyLabels.copied:keyLabels.copy}</Button><Button disabled={busy} onClick={()=>setShowKey(value=>!value)}>{showKey?keyLabels.hide:keyLabels.show}</Button></Stack>{copyError&&<Alert cause={noticeCopyErrorCause} languageCode={languageCode} severity="error">{keyLabels.failed}</Alert>}<Typography variant="caption">{t.secret}</Typography></>}
  {status?.test&&<><Typography variant="subtitle2">{testLabel}: {status.test.status}</Typography>{status.test.model&&<Typography variant="caption">{status.test.model}</Typography>}{Number.isFinite(status.test.elapsedSeconds)&&<Typography variant="caption">{languageCode==='ko'?'소요 시간 (대기 포함)':languageCode==='vi'?'Thời gian (gồm chờ)':'Elapsed time (including queue)'}: {Math.round(status.test.elapsedSeconds)}s</Typography>}{status.test.translations&&['ko','en','vi'].map(lang=><Typography key={lang} variant="body2">{lang.toUpperCase()}: {status.test.translations[lang]}</Typography>)}</>}
  {status?.enabled&&<><Typography variant="subtitle2">{setupLabel}</Typography>{commands.map((command,index)=><TextField key={index} label={String(index+1)} value={command} multiline InputProps={{readOnly:true}} onFocus={event=>event.target.select()}/>)}</>}
  {status?.enabled&&<><Typography variant="subtitle2">{updateLabels.title}</Typography><Typography variant="body2">{updateLabels.help}</Typography>{updateCommands.map((command,index)=><TextField key={index} label={`${updateLabels.step} ${index+1}`} value={command} multiline InputProps={{readOnly:true}} onFocus={event=>event.target.select()}/>)}</>}
 </Stack></Paper>;
}
