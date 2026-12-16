import InvoicePdfAction from './InvoicePdfAction';
import React,{useEffect,useState,useRef} from 'react';
import ChangeApprovalDialog from './ChangeApprovalDialog';
import DeleteActionButton from './DeleteActionButton';
import {changeApprovalText} from '../constants/changeApprovals';
import {useAppActions} from '../context/AppContext';
import {Button,CircularProgress,Stack,Typography} from '@mui/material';
import ListDetailDialog from './ListDetailDialog';
import DialogRecordList from './DialogRecordList';
import AppNotice from './AppNotice';
import ListPagination from './ListPagination';
import InvoiceIssuedForm from '../pages/App/invoice/InvoiceIssuedForm';
import {requestJSON,buildQueryString} from '../utils/apiClient';
import {invoiceMessages} from '../constants/invoiceMessages';
import {invoiceUi} from '../constants/invoiceUi';
import {orderInvoiceNavigationText} from '../constants/rowActions';
import {formatCurrency} from '../utils/currencyFormat';
const summaryLabels={ko:['주문 총액','청구 합계','미청구 잔액','초과 청구'],en:['Order total','Total invoiced','Remaining','Overbilled'],vi:['Tổng đơn hàng','Tổng đã lập hóa đơn','Còn lại','Vượt tổng đơn hàng']};

// Read issued snapshots in place; opening a preview never starts a revision.
export default function OrderInvoicesDialog({orgId,orderId,languageCode,onClose,onCreate,canCreate=false}){
 return <ScopedOrderInvoicesDialog key={`${orgId}:${orderId}`} {...{orgId,orderId,languageCode,onClose,onCreate,canCreate}}/>;
}
function ScopedOrderInvoicesDialog({orgId,orderId,languageCode,onClose,onCreate,canCreate}){
 const approval=useRef(null),active=useRef(true),[requesting,setRequesting]=useState(false);
 const {showNotification}=useAppActions(),change=changeApprovalText[languageCode]||changeApprovalText.en;
 useEffect(()=>{active.current=true;return()=>{active.current=false;};},[]);
 const close=()=>{if(!requesting)onClose();};
 const deleteInvoice=async(row)=>{
  if(requesting||loading||detailLoading||detailFailed||!row||!['ISSUED','CANCELLED'].includes(row.status))return;
  setRequesting(true);
  try{
   const response=await approval.current.prepare({menu:'INVOICE',operation:'DELETE',sourceKind:'invoice',sourceId:row.id});
   if(response&&active.current){setReload(value=>value+1);showNotification(change.submitted);}
  }finally{if(active.current)setRequesting(false);}
 };
 const t=invoiceMessages[languageCode]||invoiceMessages.en,u=invoiceUi[languageCode]||invoiceUi.en;
 const [page,setPage]=useState(0),[reload,setReload]=useState(0),[result,setResult]=useState({rows:[],hasMore:false});
 const [selected,setSelected]=useState(null),[detail,setDetail]=useState(null),[loading,setLoading]=useState(true),[failed,setFailed]=useState(false);
 const [noticeFailedCause,setNoticeFailedCause]=useState(null);
 const [detailLoading,setDetailLoading]=useState(false),[detailFailed,setDetailFailed]=useState(false),[detailRetry,setDetailRetry]=useState(0);
 const [noticeDetailFailedCause,setNoticeDetailFailedCause]=useState(null);
 useEffect(()=>{
  let alive=true;setLoading(true);(setNoticeFailedCause(null), setFailed(false));setResult({rows:[],hasMore:false});setSelected(null);setDetail(null);
  requestJSON('/invoices/issued'+buildQueryString({orgId,orderId,page}),{skipCache:true})
   .then(value=>{if(alive){setResult(value);setSelected(value.rows[0]?.id??null);}})
   .catch((noticeFailure)=>{if(alive)(setNoticeFailedCause(noticeFailure), setFailed(true));}).finally(()=>{if(alive)setLoading(false);});
  return()=>{alive=false;};
 },[orgId,orderId,page,reload]);
 useEffect(()=>{
  let alive=true;setDetail(null);(setNoticeDetailFailedCause(null), setDetailFailed(false));setDetailLoading(Boolean(selected));
  if(selected)requestJSON('/invoices/issued/'+encodeURIComponent(selected)+buildQueryString({orgId}),{skipCache:true})
   .then(value=>{if(alive)setDetail(value);}).catch((noticeFailure)=>{if(alive)(setNoticeDetailFailedCause(noticeFailure), setDetailFailed(true));}).finally(()=>{if(alive)setDetailLoading(false);});
  return()=>{alive=false;};
 },[orgId,selected,detailRetry]);
 const choose=row=>{if(!requesting&&row.id!==selected){setDetail(null);setSelected(row.id);}};
 return <><ListDetailDialog open onClose={close} closeDisabled={requesting} maxWidth="xl" documentLayout
  title={(orderInvoiceNavigationText[languageCode]||orderInvoiceNavigationText.en).view}
  onNew={onCreate?()=>{if(canCreate&&!loading&&!failed&&!requesting)onCreate('/invoices/new/order/'+encodeURIComponent(orderId));}:undefined}
  newLabel={(orderInvoiceNavigationText[languageCode]||orderInvoiceNavigationText.en).additional}
  newDisabled={!canCreate||loading||failed||requesting}
  layoutProps={{listWidth:'minmax(340px,1.2fr)',detailWidth:'minmax(0,3fr)'}}
  listProps={{sx:{height:{md:'100%'}}}}
  list={<Stack spacing={1} sx={{height:{md:'100%'},minHeight:0,'& > [data-dialog-record-list]':{maxHeight:{md:'none'},minHeight:0,flex:{md:'1 1 0'}},'& > [data-list-pagination]':{flexShrink:0}}}><DialogRecordList errorCause={noticeFailedCause} rows={result.rows} selectedKey={selected} onSelect={choose} onPreview={choose} previewDisabled={requesting} disabled={requesting}
   loading={loading} error={failed} onRetry={()=>setReload(v=>v+1)} languageCode={languageCode}
   columns={[{key:'number',label:t.invoiceNumber,value:row=>row.invoiceNumber},{key:'status',label:t.invoiceStatus,value:row=>({ISSUED:u.issued,CANCELLED:u.cancelled,SUPERSEDED:u.superseded}[row.status]||row.status)},{key:'amount',label:t.invoiceAmount,value:row=>formatCurrency(row.total,{currencyCode:row.currencyCode,languageCode})},{key:'delete',label:'',width:40,value:row=><DeleteActionButton stopPropagation title={change.requestDelete} disabled={requesting||loading||!['ISSUED','CANCELLED'].includes(row.status)} onClick={()=>deleteInvoice(row)}/>}]}/>
   {!loading&&!failed&&result.orderSummary?.map(summary=>{const labels=summaryLabels[languageCode]||summaryLabels.en;const money=value=>formatCurrency(value,{currencyCode:summary.currencyCode,languageCode});const difference=Number(summary.orderAmount)-Number(summary.billedAmount);return <Stack key={summary.currencyCode} spacing={0.75} data-order-invoice-summary sx={{p:1.5,border:1,borderColor:'divider',borderRadius:1,flexShrink:0,maxHeight:240,overflowY:'auto'}}><Typography variant="body2" fontWeight={700}>{labels[0]}: {money(summary.orderAmount)}</Typography>{summary.invoices.map(invoice=><Stack key={invoice.id} direction="row" justifyContent="space-between" spacing={1}><Typography variant="caption" sx={{overflowWrap:'anywhere'}}>{invoice.invoiceNumber}</Typography><Typography variant="caption" sx={{whiteSpace:'nowrap'}}>{money(invoice.amount)}</Typography></Stack>)}<Typography variant="body2" fontWeight={700}>{labels[1]}: {money(summary.billedAmount)}</Typography><Typography variant="body2" fontWeight={700} color={difference<0?'error.main':'text.secondary'}>{labels[difference<0?3:2]}: {money(Math.abs(difference))}</Typography></Stack>;})}
   <ListPagination languageCode={languageCode} previousDisabled={!page||loading||requesting} nextDisabled={!result.hasMore||loading||requesting} onPrevious={()=>setPage(v=>v-1)} onNext={()=>setPage(v=>v+1)}><Typography variant="caption">{page+1}</Typography></ListPagination>
  </Stack>}
  frameDetail detailTitle={detail?.invoiceNumber} detailActions={detail&&<><InvoicePdfAction key={detail.id} orgId={orgId} invoiceId={detail.id} languageCode={languageCode} disabled={requesting||detailLoading||detailFailed}/></>}
  detail={detailLoading?<CircularProgress size={22}/>:detailFailed?<AppNotice cause={noticeDetailFailedCause} languageCode={languageCode} severity="error" action={<Button onClick={()=>setDetailRetry(v=>v+1)}>{t.retry}</Button>}>{u.failed}</AppNotice>:detail?<InvoiceIssuedForm invoice={detail} languageCode={languageCode}/>:<Typography color="text.secondary">{loading?'…':failed?u.failed:u.empty}</Typography>}
  actions={<Button disabled={requesting} onClick={close}>{languageCode==='ko'?'닫기':languageCode==='vi'?'Đóng':'Close'}</Button>}/>
  <ChangeApprovalDialog ref={approval} orgId={orgId} languageCode={languageCode}/></>;
}
