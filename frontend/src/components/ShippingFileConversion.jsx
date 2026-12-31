import {visiblePoll} from '../utils/visiblePoll';
import React,{useEffect,useState} from 'react';
import {Button,Typography} from '@mui/material';
import {requestJSON,buildQueryString} from '../utils/apiClient';
import {shippingFormHtml} from '../utils/shippingForms.mjs';

export const fileLabels={
 ko:{drop:'파일을 끌어 놓거나 클릭해 업로드',pending:'로컬 AI 변환 대기',processing:'변환 중',failed:'변환 실패',view:'앱 양식 보기',original:'원본',pdf:'양식 PDF',only:'원본만 보관',verify:'자동 변환된 내용은 사용 전 원본과 대조해 주세요.'},
 en:{drop:'Drop a file or click to upload',pending:'Waiting for local AI',processing:'Converting',failed:'Conversion failed',view:'View app form',original:'Original',pdf:'Form PDF',only:'Original only',verify:'Check the converted copy against the original before use.'},
 vi:{drop:'Thả tệp hoặc nhấn để tải lên',pending:'Đang chờ AI cục bộ',processing:'Đang chuyển đổi',failed:'Chuyển đổi thất bại',view:'Xem biểu mẫu',original:'Bản gốc',pdf:'PDF biểu mẫu',only:'Chỉ có bản gốc',verify:'Đối chiếu bản chuyển đổi với bản gốc trước khi sử dụng.'}
};
export default function ShippingFileConversion({row,jobId,orgId,labels,onView,onDownload,disabled,retry}){
 const [state,setState]=useState(null),[attempt,setAttempt]=useState(0);
 const base='/freight/transport-jobs/'+encodeURIComponent(jobId),query=buildQueryString({orgId});
 useEffect(()=>{
  let active=true,timer;
  const read=async()=>{
   try{
    const data=await requestJSON(base+'/trade-documents/'+encodeURIComponent(row.id)+'/conversion'+query,{skipCache:true});
    if(!active)return;
    setState(data);
    if(['PENDING','PROCESSING'].includes(data.status))timer=visiblePoll(read,5000);
   }catch{if(active)setState({status:'ERROR'});}
  };
  read();
  return()=>{active=false;timer?.();};
 },[base,query,row.id,attempt]);
 const again=async()=>{
  const failed=state.status==='FAILED';
  setState(null);
  try{
   if(failed)await requestJSON(base+'/bl-imports/'+encodeURIComponent(row.id)+'/retry'+query,{method:'POST',body:'{}'});
   setAttempt(n=>n+1);
  }catch{setState({status:'ERROR'});}
 };
 if(state?.status==='READY'){
  const result=state.result,old=result.data||{};
  const fields=result.document||{...old,number:result.number,date:old.issueDate,issuer:result.issuer,lines:[{...old,description:old.cargo}]};
  const html=()=>shippingFormHtml(row.kind,fields,true);
  return <><Button disabled={disabled} onClick={()=>onView({number:row.number,html:html()})}>{labels.view}</Button>
   <Button disabled={disabled} onClick={()=>onDownload(html(),row.conversionFileName?.replace(/\.pdf$/i,'')||row.number)}>{labels.pdf}</Button></>;
 }
 if(['FAILED','ERROR'].includes(state?.status))return <Button color="error" disabled={disabled} onClick={again}>{labels.failed} · {retry}</Button>;
 return <Typography variant="caption">{state?.status==='ORIGINAL'?labels.only:state?.status==='PROCESSING'?labels.processing:labels.pending}</Typography>;
}
