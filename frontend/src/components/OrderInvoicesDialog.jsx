import InvoicePdfAction from './InvoicePdfAction';
import React,{useEffect,useState} from 'react';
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

// Read issued snapshots in place; opening a preview never starts a revision.
export default function OrderInvoicesDialog({orgId,orderId,languageCode,onClose,onCreate,canCreate=false}){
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
 const choose=row=>{if(row.id!==selected){setDetail(null);setSelected(row.id);}};
 return <ListDetailDialog open onClose={onClose} maxWidth="xl" documentLayout
  title={(orderInvoiceNavigationText[languageCode]||orderInvoiceNavigationText.en).view}
  onNew={onCreate?()=>{if(canCreate&&!loading&&!failed)onCreate('/invoices/new/order/'+encodeURIComponent(orderId));}:undefined}
  newLabel={(orderInvoiceNavigationText[languageCode]||orderInvoiceNavigationText.en).additional}
  newDisabled={!canCreate||loading||failed}
  layoutProps={{listWidth:'minmax(240px,1fr)',detailWidth:'minmax(0,3fr)'}}
  listProps={{sx:{height:{md:'100%'}}}}
  list={<Stack spacing={1} sx={{height:{md:'100%'},minHeight:0,'& > [data-dialog-record-list]':{maxHeight:{md:'none'},minHeight:0,flex:{md:'1 1 0'}},'& > [data-list-pagination]':{flexShrink:0}}}><DialogRecordList errorCause={noticeFailedCause} rows={result.rows} selectedKey={selected} onSelect={choose} onPreview={choose}
   loading={loading} error={failed} onRetry={()=>setReload(v=>v+1)} languageCode={languageCode}
   columns={[{key:'number',label:t.invoiceNumber,value:row=>row.invoiceNumber},{key:'status',label:t.invoiceStatus,value:row=>({ISSUED:u.issued,CANCELLED:u.cancelled,SUPERSEDED:u.superseded}[row.status]||row.status)},{key:'amount',label:t.invoiceAmount,value:row=>formatCurrency(row.total,{currencyCode:row.currencyCode,languageCode})}]}/>
   <ListPagination languageCode={languageCode} previousDisabled={!page||loading} nextDisabled={!result.hasMore||loading} onPrevious={()=>setPage(v=>v-1)} onNext={()=>setPage(v=>v+1)}><Typography variant="caption">{page+1}</Typography></ListPagination>
  </Stack>}
  frameDetail detailTitle={detail?.invoiceNumber} detailActions={detail&&<InvoicePdfAction key={detail.id} orgId={orgId} invoiceId={detail.id} languageCode={languageCode} disabled={detailLoading||detailFailed}/>}
  detail={detailLoading?<CircularProgress size={22}/>:detailFailed?<AppNotice cause={noticeDetailFailedCause} languageCode={languageCode} severity="error" action={<Button onClick={()=>setDetailRetry(v=>v+1)}>{t.retry}</Button>}>{u.failed}</AppNotice>:detail?<InvoiceIssuedForm invoice={detail} languageCode={languageCode}/>:<Typography color="text.secondary">{loading?'…':failed?u.failed:u.empty}</Typography>}
  actions={<Button onClick={onClose}>{languageCode==='ko'?'닫기':languageCode==='vi'?'Đóng':'Close'}</Button>}/>;
}
