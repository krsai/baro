import useSearchDelay from '../../../hooks/useSearchDelay';
import {usePageDialogs} from '../../../components/PageDialogProvider';
import ResultViewport from '../../../components/ResultViewport';
import {orderFinalSettlementText} from '../../../constants/orderFinalSettlement';
import {explainUserNotice} from '../../../utils/userNotice';
import useUnsavedChanges from '../../../hooks/useUnsavedChanges';
import FinancialOrigin from '../../../components/FinancialOrigin';
import {financialWorkflowText,invoiceDraftDeletionText} from '../../../constants/financialWorkflow';
import ShippingFinancialIssue from '../../../components/ShippingFinancialIssue';
import ListDetailDialog from '../../../components/ListDetailDialog';
import InvoicePdfAction from '../../../components/InvoicePdfAction';
import FinancialRecordHeaders from '../../../components/FinancialRecordHeaders';
import {TableActionsCell} from '../../../components/TableActions';
import {invoiceEditText} from '../../../constants/invoiceEdit';
import {orderInvoiceNavigationText,getRowActionsLabel} from '../../../constants/rowActions';
import {invoiceBillToName,invoiceListDescription,compactInvoiceList,invoiceListPresentationText} from '../../../utils/invoiceListPresentation.mjs';
import {RecordInteractionScope, RecordRow, RecordOpenButton, RecordText} from '../../../components/RecordInteraction';
import ListPagination from '../../../components/ListPagination';
import TableStatusRow from '../../../components/TableStatusRow';

import {accountingOpeningText} from '../../../constants/accountingOpening';
import ChangeApprovalDialog from '../../../components/ChangeApprovalDialog';
import DeleteActionButton from '../../../components/DeleteActionButton';
import {changeApprovalText} from '../../../constants/changeApprovals';
import dayjs from 'dayjs';
import DateRangeSelector from '../../../components/DateRangeSelector';
import {ledgerEntryText} from '../../../constants/ledgerEntry';
import {ledgerWorkspaceText} from '../../../constants/ledgerWorkspace';
import {bankLedgerMessages} from '../../../constants/bankLedgerMessages';
import {ACCOUNTING_CODE_TEXT} from '../../../constants/accountingCode';
import PageContentStack from '../../../components/PageContentStack';
import AppPageContainer from '../../../components/AppPageContainer';
import SearchPanel from '../../../components/SearchPanel';
import React, { useEffect, useState, useRef } from 'react';
import {IconButton, Button, Chip,TextField,MenuItem,CircularProgress, Box, Paper, Stack, Table, TableCell, TableHead, TableRow, Typography} from '@mui/material';
import Alert from "../../../components/AppNotice";
import { requestJSON, buildQueryString } from '../../../utils/apiClient';
import { invoiceMessages } from '../../../constants/invoiceMessages';
import {buildIssuedInvoicePdfBlob,showInvoicePdf} from '../../../utils/issuedInvoicePdf';
import {invoiceDetailText} from '../../../constants/invoiceDetail';
import {useAppActions} from '../../../context/AppContext';
import {invoiceUi,invoiceListUi} from '../../../constants/invoiceUi';
import SearchInput from '../../../components/SearchInput';
import FinancialDocumentStatus from '../../../components/FinancialDocumentStatus';
import {formatCurrency} from '../../../utils/currencyFormat';
import InvoiceIssuedForm from './InvoiceIssuedForm';
import InvoiceEditor from './InvoiceEditor';
import GeneralInvoiceEditor from './GeneralInvoiceEditor';
import {generalInvoiceText} from '../../../constants/generalInvoice';
import InvoicePdfIcon from '../../../components/InvoicePdfIcon';
import InvoiceExcelIcon from '../../../components/InvoiceExcelIcon';


import useWorkspaceRefreshOnEvent from '../../../hooks/useWorkspaceRefreshOnEvent';
import { WORKSPACE_DATA_TOPICS } from '../../../utils/workspaceDataEvents';

export default function InvoiceList({ orgId, languageCode, invoiceId,sourceOrderId }) {
  const {navigateToPath,showNotification}=useAppActions();const approval=useRef(null),[requesting,setRequesting]=useState(false);const change=changeApprovalText[languageCode]||changeApprovalText.en;
  const dialogs=usePageDialogs(),draftDeletion=invoiceDraftDeletionText[languageCode]||invoiceDraftDeletionText.en;
  const draftDeleteScope=useRef(orgId);
  useEffect(()=>{draftDeleteScope.current=orgId;return()=>{draftDeleteScope.current=null;};},[orgId]);
  const deleteDraft=async row=>{
    if(requesting)return;
    setRequesting(true);
    try{
      if(!await dialogs.confirm(draftDeletion.confirm))return;
      if(draftDeleteScope.current!==orgId)return;
      await requestJSON(`/invoices/drafts/${encodeURIComponent(row.id)}${buildQueryString({orgId})}`,{method:'DELETE',body:JSON.stringify({revision:row.revision})});
      if(draftDeleteScope.current!==orgId)return;
      setReload(n=>n+1);showNotification(draftDeletion.deleted);
    }catch(failure){if(draftDeleteScope.current===orgId)setError(explainUserNotice(failure,ui.failed,languageCode));}
    finally{setRequesting(false);}
  };
  const deleteInvoice=async row=>{setRequesting(true);try{const result=await approval.current.prepare({menu:'INVOICE',operation:'DELETE',sourceKind:'invoice',sourceId:row.id});if(result){setReload(n=>n+1);showNotification(change.submitted);}}finally{setRequesting(false);}};
  const ui=invoiceUi[languageCode]||invoiceUi.en,d=invoiceDetailText[languageCode]||invoiceDetailText.en;
  const [start,setStart]=useState(()=>sourceOrderId?null:dayjs().startOf('month')),[end,setEnd]=useState(()=>sourceOrderId?null:dayjs());
  const entry=ledgerEntryText[languageCode]||ledgerEntryText.en,bank=bankLedgerMessages[languageCode]||bankLedgerMessages.en,workspace=ledgerWorkspaceText[languageCode]||ledgerWorkspaceText.en;
 const searchDelay=useSearchDelay();
  const [search,setSearch]=useState(''),[status,setStatus]=useState('ISSUED'),[detail,setDetail]=useState(null),[pdfBusy,setPdfBusy]=useState(false);
  const labels=invoiceListUi[languageCode]||invoiceListUi.en;
  const presentation=invoiceListPresentationText[languageCode]||invoiceListPresentationText.en;
  const types=generalInvoiceText[languageCode]||generalInvoiceText.en;
  const common = invoiceMessages[languageCode] || invoiceMessages.en;
  const [origin,setOrigin]=useState(''),[charge,setCharge]=useState(null),[review,setReview]=useState(null);
  useEffect(()=>{setCharge(null);setReview(null);},[orgId]);
  useUnsavedChanges(Boolean(charge));
  const w=financialWorkflowText[languageCode]||financialWorkflowText.en;
  const openRow=row=>{if(row.rowKind==='CHARGE')setCharge({...row,scopeOrgId:orgId});else if(row.rowKind==='DRAFT'){if(row.status==='PENDING')setReview({id:row.id,orgId});else navigateToPath('/invoices/new?revision='+encodeURIComponent(row.id));}else navigateToPath('/invoices/'+encodeURIComponent(row.id));};
  const [issued, setIssued] = useState({ rows: [], hasMore: false });
  const [page, setPage] = useState(0), [reload, setReload] = useState(0);
  const [loading, setLoading] = useState(false), [error, setError] = useState('');
  const loadedQuery=useRef(null);
  const [excelBusy,setExcelBusy]=useState(false),excelRequest=useRef(0);
  useEffect(()=>()=>{excelRequest.current++;},[orgId,invoiceId]);
  const downloadExcel=async row=>{
    if(excelBusy)return;
    const request=++excelRequest.current;
    setExcelBusy(true);setError('');
    try{
      const invoice=await requestJSON(`/invoices/issued/${encodeURIComponent(row.id)}${buildQueryString({orgId})}`,{skipCache:true});
      const {buildIssuedInvoiceExcelBlob,downloadInvoiceExcel}=await import('../../../utils/issuedInvoiceExcel.mjs');
      const blob=await buildIssuedInvoiceExcelBlob(invoice);
      if(request===excelRequest.current)downloadInvoiceExcel(blob,invoice);
    }catch (noticeFailure){if(request===excelRequest.current)setError(explainUserNotice(noticeFailure, ui.failed, languageCode));}
    finally{if(request===excelRequest.current)setExcelBusy(false);}
  };

  useWorkspaceRefreshOnEvent({ orgId, isBlocked:requesting||Boolean(charge||review)||Boolean(invoiceId&&detail?.status==='ISSUED'), topics: [WORKSPACE_DATA_TOPICS.INVOICE_DRAFTS, WORKSPACE_DATA_TOPICS.ISSUED_INVOICES,'bank-ledger','ledger-entries'],
     onRefresh: () => setReload(value => value + 1) });
  useEffect(() => {
    if (!orgId) return;
    let cancelled = false;
    const queryKey=JSON.stringify({orgId,invoiceId,sourceOrderId,page,search,status,origin,start:start?.format('YYYY-MM-DD'),end:end?.format('YYYY-MM-DD'),languageCode});
    const background=loadedQuery.current===queryKey;
    setError('');
    if(!background){setLoading(true);setIssued({rows:[],hasMore:false});setDetail(null);}
    const timer=setTimeout(()=>requestJSON(`/invoices/issued${invoiceId?'/'+encodeURIComponent(invoiceId):''}${buildQueryString({ orgId, ...(!invoiceId?{page, search, status,includeDrafts:'1',origin,orderId:sourceOrderId||undefined,start:start?.format('YYYY-MM-DD'),end:end?.format('YYYY-MM-DD')}:{}) })}`, { skipCache:true })
      .then(invoices=>{if(!cancelled){loadedQuery.current=queryKey;if(invoiceId)setDetail({...invoices,isFinalLocked:invoices.orders?.some(order=>order.workOrder?.invoiceFinalLockedAt&&order.workOrder.invoiceFinalLockInvoiceId===invoices.id)});else setIssued(invoices);}})
      .catch((noticeFailure)=>{if(!cancelled)setError(explainUserNotice(noticeFailure, ui.failed, languageCode));})
      .finally(()=>{if(!cancelled)setLoading(false);}),searchDelay(search,200));
    return () => { cancelled = true; clearTimeout(timer); };
  }, [orgId, invoiceId,sourceOrderId, page, reload, search, status, origin, start, end, ui.failed]);
  const printIssued = async row => {
    // Open synchronously from the click so browsers do not block the print tab.
    const popup = window.open('', '_blank');
    if (!popup) { setError(ui.failed); return; }
    popup.opener = null;
    popup.document.title = 'PDF';
    popup.document.body.textContent = languageCode==='ko'?'PDF를 준비하고 있습니다…':languageCode==='vi'?'Đang tạo PDF…':'Preparing PDF…';
    setPdfBusy(true);
    let timer;
    try {
      const invoice = await requestJSON(`/invoices/issued/${encodeURIComponent(row.id)}${buildQueryString({ orgId })}`, { skipCache: true });
      const blob=await Promise.race([buildIssuedInvoicePdfBlob(invoice,languageCode),new Promise((_,reject)=>{timer=setTimeout(()=>reject(new Error('PDF_TIMEOUT')),45000);})]);showInvoicePdf(popup,blob,invoice.invoiceNumber);
    } catch (noticeFailure) { if(!popup.closed)popup.document.body.textContent=ui.failed; setError(explainUserNotice(noticeFailure, ui.failed, languageCode)); }finally{clearTimeout(timer);setPdfBusy(false);}
  };
  const amount=(value,currencyCode)=>value==null?'—':formatCurrency(value,{currencyCode,languageCode});
  return <PageContentStack>
    {!invoiceId&&<>
    <SearchPanel search={<SearchInput value={search} onChange={e=>{setSearch(e.target.value);setPage(0);}} placeholder={ui.search}/>} controls={<Stack direction="row" spacing={1}>{sourceOrderId&&<Chip label={(orderInvoiceNavigationText[languageCode]||orderInvoiceNavigationText.en).order+(issued.orderScope?.orderNumber?': '+issued.orderScope.orderNumber:'')} onDelete={()=>navigateToPath('/invoices')}/>}<TextField select size="small" label={common.invoiceStatus} value={status} onChange={event=>{setStatus(event.target.value);setPage(0);}}><MenuItem value="ISSUED">{w.ISSUED}</MenuItem><MenuItem value="">{w.all}</MenuItem>{['DRAFT','PENDING','REJECTED','CANCELLED','SUPERSEDED'].map(value=><MenuItem key={value} value={value}>{w[value]}</MenuItem>)}</TextField><TextField select size="small" label={w.origin} value={origin} onChange={event=>{setOrigin(event.target.value);setPage(0);}}><MenuItem value="">{w.allOrigins}</MenuItem>{['ORDER','GENERAL','SHIPPING_DN'].map(value=><MenuItem key={value} value={value}>{w[value]}</MenuItem>)}</TextField></Stack>} dates={<DateRangeSelector independentDateBounds languageCode={languageCode} startValue={start} endValue={end} onStartChange={date=>{if(date?.isValid()){setStart(date);setPage(0);}}} onEndChange={date=>{if(date?.isValid()){setEnd(date);setPage(0);}}}/>} onReset={()=>{setSearch('');setStatus('ISSUED');setOrigin('');setStart(sourceOrderId?null:dayjs().startOf('month'));setEnd(sourceOrderId?null:dayjs());setPage(0);}} />
    <Paper data-search-results variant="outlined" sx={{borderRadius:2,overflow:'hidden'}}>
    {error&&<Alert severity="error" action={<Button onClick={()=>setReload(v=>v+1)}>{common.retry}</Button>}>{error}</Alert>}
    <ResultViewport fillAvailable sx={{overflowX:'auto'}}><Table data-table-kind="records" data-table-layout="wide" size="small" sx={{minWidth:1340}}><TableHead><TableRow>
      <FinancialRecordHeaders languageCode={languageCode} columns={[common.invoiceStatus,w.date,presentation.billTo,entry.codeDescription,(ACCOUNTING_CODE_TEXT[languageCode]||ACCOUNTING_CODE_TEXT.en).code,workspace.currency,labels.statement,labels.received,labels.balance,bank.createdBy,getRowActionsLabel(languageCode)].map((label,index)=>({label,numeric:index>=6&&index<=8,sx:{whiteSpace:'nowrap',...(index===1?{minWidth:110}:{})}}))}/>
    </TableRow></TableHead><RecordInteractionScope>
      {loading?<TableStatusRow colSpan={11} languageCode={languageCode} state="loading"/>:!issued.rows.length?<TableStatusRow colSpan={11} languageCode={languageCode} error={Boolean(error)} onRetry={()=>setReload(v=>v+1)}/>:issued.rows.map(row=><RecordRow openPresentation={row.rowKind==='CHARGE'||row.rowKind==='DRAFT'&&row.status==='PENDING'?'modal':'page'} key={(row.rowKind||'ISSUED')+':'+row.id} data-cancelled={row.status==='CANCELLED'} hover  recordKey={(row.rowKind||'ISSUED')+':'+row.id} onOpen={()=>openRow(row)}  sx={{cursor:'pointer'}}><TableCell><FinancialDocumentStatus kind="invoice" status={row.status} bankReconciled={row.bankReconciled} languageCode={languageCode}/></TableCell>
        <TableCell sx={{whiteSpace:'nowrap'}}>{new Date(row.issuedAt).toLocaleDateString({ko:'ko-KR',vi:'vi-VN',en:'en-GB'}[languageCode]||'en-GB')}</TableCell>
        <TableCell>{invoiceBillToName(row,languageCode)}</TableCell><TableCell><FinancialOrigin origin={row.origin} languageCode={languageCode}/><RecordText ><Typography sx={{minWidth:240,maxWidth:360,textAlign:'left',whiteSpace:'normal',overflowWrap:'anywhere'}} title={[row.invoiceNumber,...(row.descriptions||[]),...(row.orders||[]).map(order=>order.sourceOrderNumber)].filter(Boolean).join(' / ')}>{invoiceListDescription(row,languageCode)}</Typography></RecordText></TableCell><TableCell title={(row.accountingCodes||[]).join(', ')} sx={{whiteSpace:'nowrap'}}>{compactInvoiceList(row.accountingCodes,languageCode)}</TableCell><TableCell>{(row.currencyTotals||[{currencyCode:row.currencyCode}]).map(total=><div key={total.currencyCode}>{total.currencyCode}</div>)}</TableCell>
        <TableCell align="right"><Typography variant="subtitle2">{row.currencyTotals?row.currencyTotals.map(total=><div key={total.currencyCode}>{amount(total.total,total.currencyCode)}</div>):amount(row.total,row.currencyCode)}</Typography></TableCell>
        <TableCell align="right">{row.currencyBalances?row.currencyBalances.map(total=><div key={total.currencyCode}>{amount(total.receivedAmount,total.currencyCode)}</div>):amount(row.receivedAmount,row.currencyCode)}</TableCell>
        <TableCell align="right" title={row.openingSettlementKind?`${(accountingOpeningText[languageCode]||accountingOpeningText.en)[row.openingSettlementKind]}: ${amount(row.openingSettlementAmount,row.currencyCode)}`:''}>{row.currencyBalances?row.currencyBalances.map(total=><div key={total.currencyCode}>{amount(total.balanceAmount,total.currencyCode)}</div>):amount(row.familyBalanceAmount,row.currencyCode)}{row.familyBalanceKind==='CREDIT'&&<Typography variant="caption" color="warning.main" display="block">{labels.credit}</Typography>}</TableCell>
        <TableCell>{row.issuedByName||'\u2014'}</TableCell>
        <TableActionsCell languageCode={languageCode} data-table-actions sx={{whiteSpace:'nowrap'}}>{row.rowKind==='DRAFT'&&row.status!=='PENDING'&&<DeleteActionButton disabled={loading||requesting} onClick={event=>{event.stopPropagation();deleteDraft(row);}}/>}{(!row.rowKind||row.rowKind==='ISSUED')&&<><DeleteActionButton aria-label={change.requestDelete} disabled={loading||requesting||!['ISSUED','CANCELLED'].includes(row.status)} onClick={event=>{event.stopPropagation();deleteInvoice(row);}}/><IconButton size="small" aria-label={d.pdf} disabled={pdfBusy} onDoubleClick={event=>event.stopPropagation()} onClick={event=>{event.stopPropagation();printIssued(row);}}><InvoicePdfIcon/></IconButton><IconButton size="small" aria-label={d.excel} title={d.excel} disabled={excelBusy||loading||requesting} onClick={()=>downloadExcel(row)}><InvoiceExcelIcon/></IconButton></>}</TableActionsCell>
      </RecordRow>)}
    </RecordInteractionScope></Table></ResultViewport>
    <Stack direction="row" alignItems="center" justifyContent="space-between" sx={{p:1.5}}><Typography variant="caption" color="text.secondary">{ui.count}: {issued.rows.length}</Typography><ListPagination languageCode={languageCode} onPrevious={()=>setPage(v=>v-1)} onNext={()=>setPage(v=>v+1)} previousDisabled={!page||loading} nextDisabled={!issued.hasMore||loading} previousLabel={common.previous} nextLabel={common.next}><Typography variant="caption">{page+1}</Typography></ListPagination></Stack>
    </Paper>
    </>}
    {invoiceId&&<>
      {error&&<Alert severity="error" action={<Button onClick={()=>setReload(v=>v+1)}>{common.retry}</Button>}>{error}</Alert>}
      {loading?<CircularProgress size={22}/>:detail&&<>
        {detail.status==='ISSUED'&&!detail.editLockedReason
          ? React.createElement(detail.documentKind==='GENERAL'?GeneralInvoiceEditor:InvoiceEditor,{key:detail.editRevision||detail.id,orgId,revisionInvoice:detail,editInvoice:true,documentActions:<InvoicePdfAction orgId={orgId} invoiceId={detail.id} languageCode={languageCode}/>,languageCode,pageTitle:d.title,onIssued:()=>setReload(n=>n+1)})
          : <AppPageContainer title={d.title} titleActions={<Stack direction="row" spacing={1} alignItems="center" useFlexGap flexWrap="wrap">{detail.editLockedReason&&<Typography variant="body2" color="text.secondary">{detail.editLockedReason==='INVOICE_FINAL_SETTLEMENT_IMMUTABLE'?(orderFinalSettlementText[languageCode]||orderFinalSettlementText.en).locked:(invoiceEditText[languageCode]||invoiceEditText.en).locked}</Typography>}<InvoicePdfAction orgId={orgId} invoiceId={detail.id} languageCode={languageCode}/></Stack>}><InvoiceIssuedForm invoice={detail} languageCode={languageCode}/></AppPageContainer>}
      </>}
    </>}
  {charge?.scopeOrgId===orgId&&<ShippingFinancialIssue orgId={orgId} charge={charge} languageCode={languageCode} onClose={()=>{setCharge(null);setReload(n=>n+1);}} onLinked={result=>setCharge(row=>({...row,...(result.kind==='INVOICE'?result.issued?{invoiceId:result.id}:{invoiceDraftId:result.id}:{expenseRequestId:result.id})}))}/>}
  {review?.orgId===orgId&&<InvoiceDraftReviewDialog orgId={orgId} id={review.id} languageCode={languageCode} onClose={()=>{setReview(null);setReload(n=>n+1);}}/>}
  <ChangeApprovalDialog ref={approval} orgId={orgId} languageCode={languageCode}/>
  </PageContentStack>;
}

function InvoiceDraftReviewDialog({orgId,id,languageCode,onClose}){const [data,setData]=useState(null),[error,setError]=useState(false);
 const [noticeErrorCause,setNoticeErrorCause]=useState(null);const t=financialWorkflowText[languageCode]||financialWorkflowText.en,ui=invoiceUi[languageCode]||invoiceUi.en;useEffect(()=>{let live=true;const controller=new AbortController();setData(null);(setNoticeErrorCause(null), setError(false));requestJSON('/invoices/drafts/'+encodeURIComponent(id)+'/review'+buildQueryString({orgId}),{skipCache:true,signal:controller.signal}).then(value=>{if(live)setData(value);}).catch(failure=>{if(live&&failure.name!=='AbortError')(setNoticeErrorCause(failure), setError(true));});return()=>{live=false;controller.abort();};},[orgId,id]);return <ListDetailDialog open languageCode={languageCode} title={t[data?.status||'PENDING']} onClose={onClose} maxWidth="lg" documentLayout detail={error?<Typography role="alert">{explainUserNotice(noticeErrorCause, explainUserNotice(noticeErrorCause, ui.failed, languageCode), languageCode, {requireReason:true})}</Typography>:data?<InvoiceIssuedForm invoice={data.invoice} languageCode={languageCode} preview/>:<CircularProgress/>}/>;}
