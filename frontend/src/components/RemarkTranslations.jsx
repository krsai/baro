import React,{useEffect,useState} from 'react';
import {Button,Stack,Typography} from '@mui/material';
import {useAuth} from '../context/AuthContext';
import {requestJSON,buildQueryString} from '../utils/apiClient';

const labels={ko:{title:'비고 번역',pending:'번역 대기 / 처리 중',failed:'번역 실패',retry:'새로고침',error:'번역을 불러오지 못했습니다.'},en:{title:'Remark translations',pending:'Translation pending / processing',failed:'Translation failed',retry:'Refresh',error:'Could not load translations.'},vi:{title:'Bản dịch ghi chú',pending:'Đang chờ / đang dịch',failed:'Dịch thất bại',retry:'Làm mới',error:'Không thể tải bản dịch.'}};
export default function RemarkTranslations({kind,id,sourceText,languageCode}){
 const {activeOrgId}=useAuth(),t=labels[languageCode]||labels.en;
 const title=kind==='CHANGE_REQUEST'?(languageCode==='ko'?'신청 사유 번역':languageCode==='vi'?'Bản dịch lý do yêu cầu':'Request reason translations'):t.title;
 const key=JSON.stringify([activeOrgId,kind,id,sourceText]),[state,setState]=useState(null),[revision,setRevision]=useState(0);
 useEffect(()=>{
  if(!id||!sourceText?.trim())return;
  let alive=true,timer;
  const load=()=>requestJSON(`/local-ai/remarks/${kind}/${encodeURIComponent(id)}${buildQueryString({orgId:activeOrgId})}`,{skipCache:true}).then(data=>{
   if(!alive)return;setState({key,data});if(['PENDING','PROCESSING'].includes(data.status))timer=setTimeout(load,10000);
  }).catch(error=>{if(alive)setState({key,error:![403,404].includes(error.status)});});
  load();return()=>{alive=false;clearTimeout(timer);};
 },[key,revision]);
 if(state?.key!==key)return null;
 const data=state.data;
 if(!state.error&&(!data||data.status==='NOT_REQUESTED'||data.sourceText!==sourceText))return null;
 return <Stack className="remark-translations" spacing={.5} sx={{mt:1,'@media print':{display:'none'}}}>
  <Typography variant="caption" fontWeight={700}>{title}</Typography>
  {state.error?<Typography variant="caption">{t.error}</Typography>:data.status==='READY'?['ko','en','vi'].map(lang=><Typography key={lang} variant="body2" sx={{whiteSpace:'pre-wrap',overflowWrap:'anywhere'}}><strong>{lang.toUpperCase()}: </strong>{data.translations[lang]}</Typography>):<Typography variant="caption">{data.status==='FAILED'?t.failed:t.pending}</Typography>}
  {(state.error||data?.status==='FAILED')&&<Button size="small" onClick={()=>setRevision(value=>value+1)}>{t.retry}</Button>}
 </Stack>;
}
