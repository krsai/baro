import {orderFinalSettlementText} from '../../constants/orderFinalSettlement';
import React,{useEffect,useState} from 'react';
import {Button,Chip,LinearProgress,MenuItem,Stack,Table,TableBody,TableCell,TableContainer,TableHead,TablePagination,TableRow,TextField,Typography} from '@mui/material';
import AppPageContainer from '../../components/AppPageContainer';
import Alert from '../../components/AppNotice';
import LocalizedDateField from '../../components/LocalizedDateField';
import {TableActionsHeader,TableActionsCell} from '../../components/TableActions';
import TableStatusRow from '../../components/TableStatusRow';
import {useAuth} from '../../context/AuthContext';
import {useLanguage} from '../../context/LanguageContext';
import {useAppActions} from '../../context/AppContext';
import {useRequestScopeContext} from '../../context/RequestScopeContext';
import useWorkspaceRefreshOnEvent from '../../hooks/useWorkspaceRefreshOnEvent';
import {requestJSON,buildQueryString} from '../../utils/apiClient';
import {explainUserNotice} from '../../utils/userNotice';
import {shipmentLabel,shipmentStyleLabel,shipmentNumber} from '../../components/OrderShipmentGrid';
const labels={
 ko:['전체 출고 이력','시작일','종료일','주문 · 고객 · 품목 검색','정상','취소됨','전체','출고일','주문번호','고객','출고 품목 / 색상 / 성별 / 사이즈 · 수량','총 수량','비고','등록자','상태','출고 현황','주문 목록','출고 이력을 불러오지 못했습니다.','다시 시도'],
 en:['Shipment History','From','To','Search order, customer, item','Active','Cancelled','All','Shipment date','Order number','Customer','Item / Color / Gender / Size · Quantity','Total quantity','Remark','Created by','Status','Shipment status','Orders','Unable to load shipment history.','Retry'],
 vi:['Lịch sử xuất hàng','Từ ngày','Đến ngày','Tìm đơn hàng, khách hàng, sản phẩm','Hiệu lực','Đã hủy','Tất cả','Ngày xuất','Số đơn hàng','Khách hàng','Sản phẩm / Màu / Giới tính / Cỡ · Số lượng','Tổng số lượng','Ghi chú','Người tạo','Trạng thái','Tình hình xuất hàng','Đơn hàng','Không thể tải lịch sử xuất hàng.','Thử lại']};
export default function OrderShipmentHistory(){const {activeOrgId}=useAuth();return <History key={activeOrgId} orgId={activeOrgId}/>;}
function History({orgId}){
 const {languageCode}=useLanguage(),{navigateToPath}=useAppActions(),{active:isActive}=useRequestScopeContext();
 const t=labels[languageCode]||labels.en;
 const [from,setFrom]=useState(''),[to,setTo]=useState(''),[q,setQ]=useState(''),[status,setStatus]=useState('active'),[page,setPage]=useState(0),[data,setData]=useState({rows:[],total:0}),[loading,setLoading]=useState(true),[error,setError]=useState(''),[reload,setReload]=useState(0);
 useEffect(()=>{let live=true;const controller=new AbortController();setLoading(true);setData({rows:[],total:0});setError('');const timer=setTimeout(()=>{requestJSON('/orders/shipment-history'+buildQueryString({orgId,from,to,q,status,page}),{skipCache:true,signal:controller.signal}).then(result=>{if(live)setData(result);}).catch(e=>{if(live&&e.name!=='AbortError')setError(explainUserNotice(e,t[17],languageCode));}).finally(()=>{if(live)setLoading(false);});},200);return()=>{live=false;clearTimeout(timer);controller.abort();};},[orgId,from,to,q,status,page,reload,languageCode]);
 useWorkspaceRefreshOnEvent({orgId,topics:['orders','order-shipments'],isActive,onRefresh:()=>setReload(n=>n+1)});
 const change=(setter,value)=>{setter(value);setPage(0);};
 return <AppPageContainer title={t[0]} titleActions={<Button onClick={()=>navigateToPath('/order')}>{t[16]}</Button>}>
 <Stack spacing={2}>
 <Stack direction="row" spacing={1} useFlexGap flexWrap="wrap">
 <LocalizedDateField label={t[1]} value={from} onChange={e=>change(setFrom,e.target.value)}/><LocalizedDateField label={t[2]} value={to} onChange={e=>change(setTo,e.target.value)}/>
 <TextField size="small" label={t[3]} value={q} onChange={e=>change(setQ,e.target.value)} inputProps={{maxLength:200}} sx={{minWidth:240}}/>
 <TextField select size="small" label={t[14]} value={status} onChange={e=>change(setStatus,e.target.value)} sx={{minWidth:120}}>{['active','cancelled','all'].map((value,i)=><MenuItem key={value} value={value}>{t[4+i]}</MenuItem>)}</TextField>
 </Stack>
 {loading&&<LinearProgress/>}{error&&<Alert severity="error" action={<Button onClick={()=>setReload(n=>n+1)}>{t[18]}</Button>}>{error}</Alert>}
 <TableContainer><Table size="small" data-table-kind="records"><TableHead><TableRow>{[7,8,9,10,11,12,13,14].map(i=><TableCell key={i} align={i===11?'right':'left'}>{t[i]}</TableCell>)}<TableActionsHeader languageCode={languageCode}/></TableRow></TableHead><TableBody>
 {data.rows.map(row=><TableRow key={row.id}><TableCell sx={{whiteSpace:'nowrap'}}>{row.shipmentDate}</TableCell><TableCell>{row.orderNumber}</TableCell><TableCell>{(languageCode==='ko'?row.customerNameKo:languageCode==='vi'?row.customerNameVi:row.customerName)||row.customerName}</TableCell><TableCell>{row.lines.map((line,i)=><Typography key={i} variant="body2">{shipmentStyleLabel(line.style)} / {shipmentLabel(line.color,languageCode)} / {line.gender} / {line.size} · {shipmentNumber(line.quantity)}</Typography>)}</TableCell><TableCell align="right">{shipmentNumber(row.lines.reduce((n,line)=>n+line.quantity,0))}</TableCell><TableCell sx={{whiteSpace:'pre-wrap'}}>{row.remark}{row.cancelledAt&&<Typography variant="body2" color="text.secondary">{row.cancellationReason}</Typography>}</TableCell><TableCell>{row.createdByName}</TableCell><TableCell><Chip size="small" label={row.cancelledAt?t[5]:row.isFinal?(orderFinalSettlementText[languageCode]||orderFinalSettlementText.en).finalClosed:t[4]}/></TableCell><TableActionsCell showOpen={false}><Button onClick={()=>navigateToPath('/order/'+row.workOrderId+'/shipment-status')}>{t[15]}</Button></TableActionsCell></TableRow>)}
 {!data.rows.length&&!error&&<TableStatusRow colSpan={9} languageCode={languageCode} state={loading?'loading':'empty'}/>}
 </TableBody></Table></TableContainer>
 <TablePagination component="div" count={data.total} page={page} rowsPerPage={50} rowsPerPageOptions={[50]} onPageChange={(_,value)=>setPage(value)}/>
 </Stack></AppPageContainer>;
}
