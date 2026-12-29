import React,{useEffect,useState} from 'react';
import {Button,Chip,Paper,Stack,Table,TableBody,TableCell,TableHead,TableRow,Typography} from '@mui/material';
import AppPageContainer from '../../../components/AppPageContainer';
import {PageResultTable} from '../../../components/ResultViewport';
import ListPagination from '../../../components/ListPagination';
import TableStatusRow from '../../../components/TableStatusRow';
import {useLanguage} from '../../../context/LanguageContext';
import {useRequestScopeContext} from '../../../context/RequestScopeContext';
import useDocumentVisible from '../../../hooks/useDocumentVisible';
import {getUiMessage} from '../../../constants/uiMessages';
import {requestJSON} from '../../../utils/apiClient';

const labels={
 ALL:['전체','All','Tất cả'],PROCESSING:['처리 중','Processing','Đang xử lý'],PENDING:['대기','Waiting','Đang chờ'],FAILED:['실패','Failed','Lỗi'],
 company:['회사','Company','Công ty'],kind:['작업','Task','Tác vụ'],status:['상태','Status','Trạng thái'],
 created:['요청 시각','Requested','Thời gian yêu cầu'],attempts:['시도 횟수','Attempts','Số lần thử'],error:['오류 코드','Error code','Mã lỗi'],
 refresh:['새로고침','Refresh','Làm mới'],updated:['마지막 조회','Last updated','Cập nhật lúc'],
 online:['로컬 AI 연결됨','Local AI online','AI nội bộ trực tuyến'],offline:['로컬 AI 응답 없음','No local AI heartbeat','AI nội bộ chưa phản hồi'],
 interval:['15초마다 갱신 · 완료된 작업 제외','Refreshes every 15 seconds · Completed jobs excluded','Cập nhật mỗi 15 giây · Ẩn tác vụ đã hoàn tất'],
 expired:['처리 시간 초과','Timed out','Quá thời gian'],test:['연결 테스트','Connection test','Kiểm tra kết nối'],
 LocalAiRemark:['비고·결재 번역','Remark & approval translation','Dịch ghi chú và phê duyệt'],
 LocalAiFinancialRemark:['금융 문서 번역','Financial translation','Dịch chứng từ tài chính'],
 LocalAiBillImport:['BL 판독','BL extraction','Đọc vận đơn'],
 LocalAiBillReview:['운송 서류 검토','Shipping document review','Kiểm tra chứng từ vận chuyển'],
 SrAnalysis:['운송의뢰 판독','Shipping request analysis','Đọc yêu cầu vận chuyển'],
 PurchaseReview:['매입 청구서 검토','Purchase invoice review','Kiểm tra hóa đơn mua vào'],
 OrderInstruction:['작업지시서 판독','Work order extraction','Đọc lệnh sản xuất'],
};
const filters=['ALL','PROCESSING','PENDING','FAILED'];
const columns=['status','company','kind','created','attempts','error'];
const colors={PROCESSING:'primary',PENDING:'default',FAILED:'error'};

export default function SystemAiQueue(){
 const {languageCode}=useLanguage();
 const t=key=>labels[key]?.[languageCode==='ko'?0:languageCode==='vi'?2:1]||key;
 const {active}=useRequestScopeContext(),visible=useDocumentVisible();
 const [status,setStatus]=useState('ALL'),[page,setPage]=useState(1),[reload,setReload]=useState(0);
 const [result,setResult]=useState(null);
 const url='/local-ai/queue?status='+status+'&page='+page;
 const refresh=()=>setReload(n=>n+1);
 useEffect(()=>{
  if(!active||!visible)return;
  const controller=new AbortController();
  let timer;
  async function read(){
   try{
    const data=await requestJSON(url,{signal:controller.signal,skipCache:true,skipGlobalLoading:true});
    if(controller.signal.aborted)return;
    if(page>1&&!data.rows.length){setPage(1);return;}
    setResult({url,data,at:new Date()});
   }catch(error){
    if(!controller.signal.aborted)setResult({url,error});
   }finally{
    if(!controller.signal.aborted)timer=setTimeout(read,15000);
   }
  }
  read();
  return()=>{controller.abort();clearTimeout(timer);};
 },[active,visible,url,page,reload]);
 const current=result?.url===url?result:null,data=current?.data;
 const count=key=>key==='ALL'?data.PENDING+data.PROCESSING+data.FAILED:data[key];
 const online=data?.lastSeenAt&&current.at-new Date(data.lastSeenAt)<60000;
 return <AppPageContainer title={getUiMessage('menu.aiQueue','AI job queue',languageCode)}
   titleActions={<Button variant="outlined" onClick={refresh}>{t('refresh')}</Button>}>
  <Stack spacing={1.5}>
   <Stack direction="row" useFlexGap flexWrap="wrap" gap={1} alignItems="center">
    {filters.map(key=><Button key={key} aria-pressed={status===key} variant={status===key?'contained':'outlined'}
      onClick={()=>{setPage(1);setStatus(key);}}>{t(key)} {data?count(key):'–'}</Button>)}
    {data&&<Chip sx={{ml:'auto'}} size="small" color={online?'success':'warning'} label={t(online?'online':'offline')}/>}
   </Stack>
   <Typography variant="body2" color="text.secondary">{t('interval')}{data&&' · '+t('updated')+' '+current.at.toLocaleTimeString(languageCode)}</Typography>
   <Paper variant="outlined" sx={{minWidth:0}}>
    <PageResultTable>
     <Table size="small" data-table-kind="review" sx={{minWidth:740}}>
      <TableHead><TableRow>{columns.map(key=><TableCell key={key}>{t(key)}</TableCell>)}</TableRow></TableHead>
      <TableBody>
       {!data?.rows.length&&<TableStatusRow colSpan={columns.length} languageCode={languageCode}
         state={current?.error?'error':data?'empty':'loading'} errorCause={current?.error} onRetry={refresh}/>}
       {data?.rows.map(row=><TableRow key={row.kind+':'+row.id}>
        <TableCell><Chip size="small" color={row.expired?'warning':colors[row.status]} label={t(row.expired?'expired':row.status)}/></TableCell>
        <TableCell>{row.orgId==null?'SYSTEM':row.company||'#'+row.orgId}</TableCell>
        <TableCell>{t(row.orgId==null?'test':row.kind)}</TableCell>
        <TableCell sx={{whiteSpace:'nowrap'}}>{new Date(row.createdAt).toLocaleString(languageCode)}</TableCell>
        <TableCell align="center">{row.attempts}</TableCell>
        <TableCell>{row.errorCode||'—'}</TableCell>
       </TableRow>)}
      </TableBody>
     </Table>
    </PageResultTable>
    {data&&count(status)>data.pageSize&&<ListPagination languageCode={languageCode}
      previousDisabled={page===1} nextDisabled={page*data.pageSize>=count(status)}
      onPrevious={()=>setPage(page-1)} onNext={()=>setPage(page+1)}>{page} / {Math.ceil(count(status)/data.pageSize)}</ListPagination>}
   </Paper>
  </Stack>
 </AppPageContainer>;
}
