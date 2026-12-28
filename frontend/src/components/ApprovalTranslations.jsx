import {visiblePoll} from '../utils/visiblePoll';
import React,{useEffect,useState} from 'react';
import {Box,Button,Stack,Typography} from '@mui/material';
import {useAuth} from '../context/AuthContext';
import {requestJSON,buildQueryString} from '../utils/apiClient';

const fields=new Set(['remark','remarks','reason','decisionreason','rejectreason','rejectionreason','notes','note','memo']);
function visibleTexts(value,result=new Set()){
 if(!value||typeof value!=='object')return result;
 for(const [name,item] of Object.entries(value)){
  if(fields.has(name.toLowerCase())&&typeof item==='string'&&item.trim())result.add(item);
  else if(item&&typeof item==='object')visibleTexts(item,result);
 }
 return result;
}
export default function ApprovalTranslations({kind,id,sourceVersion,languageCode,displayedTexts=[],collapsible=false,renderReason,sourceText=sourceVersion?.reason}){
 const {activeOrgId}=useAuth();
 const [state,setState]=useState(null),[reload,setReload]=useState(0);
 const key=JSON.stringify([activeOrgId,kind,id,sourceVersion]);
 const t=languageCode==='ko'?{title:'비고·사유 번역',pending:'번역 대기 / 처리 중',failed:'번역 실패',error:'번역을 불러오지 못했습니다.',retry:'새로고침'}:languageCode==='vi'?{title:'Bản dịch ghi chú và lý do',pending:'Đang chờ / đang dịch',failed:'Dịch thất bại',error:'Không thể tải bản dịch.',retry:'Làm mới'}:{title:'Remark and reason translations',pending:'Translation pending / processing',failed:'Translation failed',error:'Could not load translations.',retry:'Refresh'};
 useEffect(()=>{
  if(!id||!activeOrgId)return;
  const relevant=renderReason?new Set([sourceText].filter(text=>typeof text==='string'&&text.trim())):visibleTexts(sourceVersion);
  if(!relevant.size)return;
  let live=true,timer;
  const load=()=>requestJSON(`/local-ai/approval-texts/${kind}/${encodeURIComponent(id)}${buildQueryString({orgId:activeOrgId})}`,{skipCache:true,skipGlobalLoading:true}).then(data=>{
   if(!live)return;setState({key,rows:data.rows});
   if(data.rows.some(row=>relevant.has(row.sourceText)&&['PENDING','PROCESSING'].includes(row.status)))timer=visiblePoll(load,10000);
  }).catch(error=>{if(live)setState({key,error:![403,404].includes(error.status),rows:[]});});
  load();return()=>{live=false;timer?.();};
 },[key,reload,sourceText,Boolean(renderReason)]);
 if(renderReason){const row=state?.key===key?state.rows?.find(row=>row.sourceText===sourceText):null;return renderReason(row?.status==='READY'&&row.translations?.[languageCode]||sourceText,row?.status||'NOT_REQUESTED');}
 if(state?.key!==key)return null;
 const visible=visibleTexts(sourceVersion),rows=(state.rows||[]).filter(row=>visible.has(row.sourceText));
 if(!state.error&&!rows.length)return null;
 const Root=collapsible?Box:Stack;
 return <Root component={collapsible?'details':'div'} className="approval-translations" spacing={collapsible?undefined:1} sx={{mt:1,'@media print':{display:'none'}}}>
  <Typography component={collapsible?'summary':'div'} variant="caption" fontWeight={600} sx={{cursor:collapsible?'pointer':undefined,color:'text.secondary'}}>{t.title}</Typography>
  {state.error?<Typography variant="caption">{t.error}</Typography>:rows.map(row=><Stack spacing={.5} key={row.sourceText}>
   {!displayedTexts.includes(row.sourceText)&&<Typography variant="caption" color="text.secondary" sx={{whiteSpace:'pre-wrap',overflowWrap:'anywhere'}}>{row.sourceText}</Typography>}
   {row.status==='READY'?['ko','en','vi'].map(lang=><Typography key={lang} variant="body2" sx={{whiteSpace:'pre-wrap',overflowWrap:'anywhere'}}><strong>{lang.toUpperCase()}: </strong>{row.translations[lang]}</Typography>):<Typography variant="caption">{row.status==='FAILED'?t.failed:t.pending}</Typography>}
  </Stack>)}
  {(state.error||rows.some(row=>row.status==='FAILED'))&&<Button size="small" onClick={()=>setReload(value=>value+1)}>{t.retry}</Button>}
 </Root>;
}
