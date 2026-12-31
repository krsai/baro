import React,{useEffect,useState} from 'react';
import Alert from './AppNotice';
import {Button,Stack,Typography} from '@mui/material';
import {buildQueryString,requestJSON} from '../utils/apiClient';

const labels={
 title:['데이터 점검','Data checks','Kiểm tra dữ liệu'],
 run:['점검 실행','Run checks','Kiểm tra'],
 busy:['점검 중…','Checking…','Đang kiểm tra…'],
 error:['점검에 실패했습니다. 다시 실행해 주세요.','Check failed. Try again.','Kiểm tra thất bại. Vui lòng thử lại.'],
 empty:['점검 범위에서 확인할 항목이 없습니다.','No findings in checked areas.','Không có mục cần xem trong phạm vi kiểm tra.'],
 limited:['항목별 첫 25건까지 표시합니다.','Showing up to 25 per check.','Hiển thị tối đa 25 mục mỗi loại.'],
 none:['점검 가능한 업무가 없습니다.','No eligible areas.','Không có mục có thể kiểm tra.'],
 production:['생산','Production','Sản xuất'],attendance:['근태','Attendance','Chấm công'],
 finance:['회계','Accounting','Kế toán'],shipping:['운송','Shipping','Vận chuyển'],approvals:['결재','Approvals','Phê duyệt'],
 OVER:['주문 수량 초과 배정','Allocation exceeds order','Phân bổ vượt đơn hàng'],
 EMPTY:['작업기록 없는 완료 배정','Completed without work records','Hoàn thành thiếu nhật ký'],
 ST:['배정 ST 누락 또는 0 이하','Missing or nonpositive ST','ST thiếu hoặc không dương'],
 STYLE:['작업과 배정 스타일 불일치','Work and assignment styles differ','Mã hàng khác phân bổ'],
 AT:['AT 학습 근거 확인','Review AT training evidence','Xem dữ liệu huấn luyện AT'],
 TIME:['작업 기간 근태 확인','Review attendance during work','Xem chấm công trong kỳ'],
 INVOICE:['청구 취소·삭제 또는 초과 배분 확인','Review invoice status or excess allocation','Kiểm tra hóa đơn hoặc phân bổ vượt mức'],
 COST:['비용 삭제 또는 초과 배분 확인','Review deleted or overallocated expenses','Kiểm tra chi phí đã xóa hoặc phân bổ vượt mức'],
 LINK:['운송 정산 문서 연결 확인','Review shipping document link','Kiểm tra liên kết chứng từ vận chuyển'],
 AMOUNT:['정산 첫 통화 소계 확인','Review settlement subtotal in first currency','Kiểm tra tổng phụ theo tiền tệ đầu tiên'],
 WAIT:['30일 초과 대기 또는 기안자 비활성','Pending over 30 days or inactive requester','Chờ quá 30 ngày hoặc người gửi không hoạt động']
};
export const reviewLabel=(lang,key='title')=>labels[key]?.[({ko:0,en:1,vi:2})[lang]??1]??key;

function destination({reason,source}){
 const id=encodeURIComponent(source);
 return ({OVER:'/order/'+id,TIME:'/work-history/'+id+'?recordKind=EMPLOYEE',INVOICE:'/invoices/'+id,
  COST:'/bank-ledger/edit/'+id,LINK:'/shipping/'+id,AMOUNT:'/shipping/'+id,WAIT:'/approval-inbox'})[reason]||'/assignment';
}
export default function OperationsReview({orgId,languageCode,onNavigate}){
 const t=key=>reviewLabel(languageCode,key);
 const [run,setRun]=useState(0);
 const [state,setState]=useState({});
 useEffect(()=>{
  if(!run)return;
  const controller=new AbortController();
  const {signal}=controller;
  requestJSON('/dashboard/operations-review'+buildQueryString({orgId}),{signal,forceRefresh:true,skipCache:true})
   .then(data=>{if(!signal.aborted)setState({data});})
   .catch(()=>{if(!signal.aborted)setState({error:true});});
  return ()=>controller.abort();
 },[orgId,run]);
 const {busy,error,data}=state;
 return <Stack spacing={1}>
  <Stack direction="row" alignItems="center" spacing={1}>
   <Button disabled={busy} onClick={()=>{setState({busy:true});setRun(n=>n+1);}}>{t(busy?'busy':'run')}</Button>
   {data&&<Typography variant="body2">{data.areas.map(t).join(' · ')||t('none')}</Typography>}
  </Stack>
  {error&&<Alert severity="error">{t('error')}</Alert>}
  {data?.areas.length>0&&!data.rows.length&&<Typography>{t('empty')}</Typography>}
  {data?.rows.some(row=>row.total>25)&&<Typography>{t('limited')}</Typography>}
  {Object.entries((data?.rows||[]).reduce((groups,row)=>{(groups[row.reason]??=[]).push(row);return groups;},{})).map(([reason,rows])=>
   <Stack key={reason} direction="row" useFlexGap flexWrap="wrap" alignItems="center" gap={1}>
    <Typography variant="body2">{t(reason)} ({rows[0].total})</Typography>
    {rows.map(row=><Button key={row.source} size="small" sx={{textTransform:'none',overflowWrap:'anywhere'}}
      onClick={()=>onNavigate(destination(row))}>{row.source}</Button>)}
   </Stack>)}
 </Stack>;
}
