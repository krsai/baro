import React,{useEffect,useState} from 'react';
import {Button,Paper,Stack,Typography} from '@mui/material';
import {requestJSON,buildQueryString} from '../utils/apiClient';
import {useAppActions} from '../context/AppContext';
import {useRequestScopeContext} from '../context/RequestScopeContext';
import useDocumentVisible from '../hooks/useDocumentVisible';

export const purchaseInboxText={
 ko:['매입 청구서 검토','분석 중','확인 필요','코드 확인','재분석 필요','검토 목록을 불러오지 못했습니다. 다시 조회','내 업무 → 업무 검토에서 이어서 확인할 수 있습니다.','현재 입력을 확인한 뒤 청구서 열기','처리되었거나 더 이상 열 수 없는 청구서입니다.'],
 en:['Supplier invoice review','Analyzing','Review required','Check codes','Analyze again','Could not load reviews. Retry','Resume in My work → Review inbox.','Review current input and open invoice','This invoice was processed or is unavailable.'],
 vi:['Kiểm tra hóa đơn đầu vào','Đang phân tích','Cần xác nhận','Kiểm tra mã','Phân tích lại','Không tải được danh sách. Thử lại','Tiếp tục tại Công việc của tôi → Hộp kiểm tra công việc.','Kiểm tra dữ liệu hiện tại và mở hóa đơn','Hóa đơn đã xử lý hoặc không còn khả dụng.']
};
export const loadPurchaseInbox=(orgId,runId)=>requestJSON('/shipping-requests/purchase-reviews/inbox'+buildQueryString({orgId,...(runId?{runId}:{})}),{skipCache:true,skipGlobalLoading:true});

export default function PurchaseReviewInbox({orgId,languageCode,compact=false,onOpen}){
 const {navigateToPath}=useAppActions();
 const {active}=useRequestScopeContext(),visible=useDocumentVisible();
 const [items,setItems]=useState([]),[error,setError]=useState(false),[retry,setRetry]=useState(0);
 const t=purchaseInboxText[languageCode]||purchaseInboxText.en;
 useEffect(()=>{
  if(!active||!visible)return;
  let live=true,timer;
  async function refresh(){
   try{
    const list=await loadPurchaseInbox(orgId);
    if(!Array.isArray(list))throw Error();
    if(live){setItems(list);setError(false);}
   }catch{if(live)setError(true);}
   if(live)timer=setTimeout(refresh,30000);
  }
  refresh();
  return ()=>{live=false;clearTimeout(timer);};
 },[active,visible,orgId,retry]);
 if(error)return <Button color="warning" onClick={()=>setRetry(n=>n+1)}>{t[5]}</Button>;
 if(!items.length)return null;
 const needsAction=row=>row.status==='READY'||row.status==='FAILED';
 if(compact)return <Button color="warning" onClick={onOpen}>{t[0]} · {items.some(needsAction)?t[2]:t[1]} {items.filter(needsAction).length||items.length}</Button>;
 return <Paper variant="outlined" sx={{p:2,mb:1}}>
  <Typography variant="subtitle1">{t[0]} ({items.length})</Typography>
  <Stack sx={{maxHeight:'40vh',overflow:'auto'}} alignItems="start">
   {items.map(row=><Button key={row.id} sx={{textAlign:'left',overflowWrap:'anywhere',textTransform:'none'}}
    color={needsAction(row)?'warning':'primary'}
    onClick={()=>navigateToPath('/shipping/'+encodeURIComponent(row.jobId)+'?stage=charges&purchaseReviewId='+encodeURIComponent(row.id))}>
    {row.jobNumber} · {row.filename} · {row.stale||row.status==='FAILED'?t[4]:!needsAction(row)?t[1]:row.checks?t[3]+' ('+row.checks+')':t[2]}
   </Button>)}
  </Stack>
 </Paper>;
}
