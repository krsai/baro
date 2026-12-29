import React,{useRef,useState} from 'react';
import {Button,Stack,TextField,Typography} from '@mui/material';
import {requestJSON,buildQueryString} from '../utils/apiClient';
import AppNotice from './AppNotice';

const labels={
 ko:['이상 없음 확인','판단 근거','자료가 변경되었습니다. 다시 열어 확인해 주세요.','결과를 확인하지 못했습니다. 같은 내용으로 다시 확인해 주세요.'],
 en:['Confirm no issue','Reason','The figures changed. Reopen to review.','Result unavailable. Retry with the same details.'],
 vi:['Xác nhận không có vấn đề','Lý do','Dữ liệu đã thay đổi. Hãy mở lại để kiểm tra.','Chưa xác định kết quả. Hãy thử lại với cùng nội dung.']
};

export default function QuantityReview({row,orgId,page,path,languageCode,onSaved}){
 const [title,label,changed,failed]=labels[languageCode]||labels.en;
 const [reason,setReason]=useState(''),[saving,setSaving]=useState(false),[error,setError]=useState(null);
 const lock=useRef(false);
 if(!row?.reviewSignature)return null;
 const receipt=row.review;
 if(receipt)return <Stack spacing={.5}>
  <Typography fontWeight={600}>{title} · {receipt.actorName} · {new Date(receipt.reviewedAt).toLocaleString(languageCode)}</Typography>
  <Typography sx={{whiteSpace:'pre-wrap',overflowWrap:'anywhere'}}>{receipt.reason}</Typography>
 </Stack>;
 const save=async()=>{
  if(lock.current||!reason.trim())return;
  lock.current=true;setSaving(true);
  try{
   await requestJSON(path+'/review'+buildQueryString({orgId,page}),{method:'POST',body:JSON.stringify({decision:'NO_ISSUE',reason,signature:row.reviewSignature})});
   onSaved();
  }catch(e){setError(e);}
  finally{lock.current=false;setSaving(false);}
 };
 return <Stack spacing={1}>
  {error&&<AppNotice cause={error} languageCode={languageCode} severity="error">{error.status===409?changed:failed}</AppNotice>}
  <TextField size="small" multiline label={label} inputProps={{maxLength:1000}} value={reason} disabled={saving||Boolean(error)} onChange={e=>setReason(e.target.value)}/>
  <Button sx={{alignSelf:'flex-end'}} disabled={saving||!reason.trim()||error?.status===409} onClick={save}>{title}</Button>
 </Stack>;
}
