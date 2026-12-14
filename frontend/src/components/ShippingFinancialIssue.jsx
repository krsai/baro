import {explainUserNotice} from '../utils/userNotice';
import AppDialogTitle from './AppDialogTitle';
import {shippingPartnerText} from '../constants/shippingPartners';
import {shippingFinancialText} from '../constants/shippingFinancial';
import React,{useRef,useState,useEffect} from 'react';
import {Button,DialogContent,DialogActions,Stack,Typography} from '@mui/material';
import AppDialog from './AppDialog';
import AppNotice from './AppNotice';
import LocalizedDateField from './LocalizedDateField';
import ExpenseApprovalSettings from './ExpenseApprovalSettings';
import ChangeApprovalDialog from './ChangeApprovalDialog';
import SaveButton from './SaveButton';
import {requestJSON,buildQueryString} from '../utils/apiClient';
import {isDefinitiveRequestError} from '../utils/requestFailure.mjs';
import {useAppActions} from '../context/AppContext';
import {emitWorkspaceDataChanged,WORKSPACE_DATA_TOPICS} from '../utils/workspaceDataEvents';

export default function ShippingFinancialIssue({orgId,charge,languageCode,onClose,onLinked,onState}){
 const t=shippingFinancialText[languageCode]||shippingFinancialText.en,sales=charge.direction==='SALES';
 const [date,setDate]=useState(''),[selection,setSelection]=useState(null),[busy,setBusy]=useState(false),[uncertain,setUncertain]=useState(false),[error,setError]=useState(false);
 const request=useRef(null),lock=useRef(false),expenseApproval=useRef(null),invoiceApproval=useRef(null),alive=useRef(true);
 const {navigateToPath}=useAppActions();
 useEffect(()=>{alive.current=true;return()=>{alive.current=false;};},[]);
 useEffect(()=>{onState?.({busy,uncertain});},[busy,uncertain,onState]);
 const submit=async()=>{
  if(lock.current)return;
  lock.current=true;setBusy(true);setError(false);
  try{
   let approvalSelection=selection;
   if(!request.current&&!sales){approvalSelection=await expenseApproval.current.prepare();if(!approvalSelection)return;}
   request.current=request.current||{version:charge.version,scheduledDate:date,...(!sales?{approvalSelection}:{})};
   const result=await requestJSON('/shipping-financial-documents/'+(sales?'invoices':'expenses')+'/'+encodeURIComponent(charge.id)+buildQueryString({orgId}),{method:'POST',body:JSON.stringify(request.current)});
   if(!alive.current)return;
   setUncertain(false);onLinked(result);
   emitWorkspaceDataChanged({orgId,source:'expense-approval',topics:[WORKSPACE_DATA_TOPICS.INVOICE_DRAFTS,WORKSPACE_DATA_TOPICS.ISSUED_INVOICES,'expense-requests','expense-approvals']});
   if(sales&&!result.issued){await invoiceApproval.current.prepare({menu:'INVOICE',operation:'CREATE',sourceKind:'invoiceDraft',sourceId:result.id,payload:{draftRevision:result.revision}});}
   else if(result.issued)navigateToPath('/invoices/'+encodeURIComponent(result.id));
   if(alive.current)onClose();
  }catch(failure){if(alive.current){const unknown=!isDefinitiveRequestError(failure);setUncertain(unknown);setError(explainUserNotice(failure, failure.message==='SHIPPING_PURCHASE_PARTNER_REQUIRED'?(shippingPartnerText[languageCode]||shippingPartnerText.en).required:true, languageCode));if(!unknown)request.current=null;}}
  finally{lock.current=false;if(alive.current)setBusy(false);}
 };
 return <><AppDialog open onClose={()=>{if(!busy&&!uncertain)onClose();}} fullWidth maxWidth={sales?"sm":"md"}><AppDialogTitle languageCode={languageCode} onClose={onClose} closeDisabled={busy||uncertain}>{sales?t.invoice:t.expense}</AppDialogTitle><DialogContent><Stack spacing={2} sx={{pt:1}}><Typography variant="body2">{t.notice}</Typography>{!charge.invoiceDraftId&&<LocalizedDateField type="date" label={sales?t.dateIn:t.dateOut} value={date} disabled={busy||uncertain} onChange={event=>setDate(event.target.value)} slotProps={{inputLabel:{shrink:true}}}/>} {!sales&&<ExpenseApprovalSettings ref={expenseApproval} orgId={orgId} languageCode={languageCode} items={charge.entryLines.map(row=>({currency:row.currencyCode||charge.currencyCode,quantity:row.quantity,unitPrice:row.unitPrice,vatRate:row.vatRate||'0',transactionCodeId:row.transactionCodeId}))} value={selection} onChange={setSelection} disabled={busy||uncertain}/>} {error&&<AppNotice severity="error">{typeof error==='string'?error:t.failed}</AppNotice>}</Stack></DialogContent><DialogActions><Button disabled={busy||uncertain} onClick={onClose}>{t.cancel}</Button><SaveButton loading={busy} disabled={!date&&!charge.invoiceDraftId} onClick={submit}>{uncertain?t.retry:t.submit}</SaveButton></DialogActions></AppDialog><ChangeApprovalDialog ref={invoiceApproval} orgId={orgId} languageCode={languageCode}/></>;
}
