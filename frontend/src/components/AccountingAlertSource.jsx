import {localWarning} from '../utils/warningDetails.mjs';
import React,{useEffect,useState} from 'react';
import {Button,CircularProgress} from '@mui/material';
import Alert from './AppNotice';
import ApprovalDocumentPreview from './ApprovalDocumentPreview';
import {ExpenseApprovalSource,LedgerApprovalSource} from './ApprovalFinancialSource';
import InvoiceIssuedForm from '../pages/App/invoice/InvoiceIssuedForm';
import {requestJSON,buildQueryString} from '../utils/apiClient';
import {expenseCurrencyTotals} from '../utils/expenseList.mjs';
import {accountingAlertText} from '../constants/accountingAlerts';

// Read the saved document through its existing company-scoped read API.
// No editor is mounted: review cannot submit edits or approve a document.
export default function AccountingAlertSource({row,orgId,languageCode,onReady}){
 const [result,setResult]=useState(null),[error,setError]=useState(false),[reload,setReload]=useState(0);
 const [noticeErrorCause,setNoticeErrorCause]=useState(null);
 const t=accountingAlertText[languageCode]||accountingAlertText.en;
 const scope=JSON.stringify([orgId,row.path]);
 useEffect(()=>{
  let live=true;const controller=new AbortController();setResult(null);(setNoticeErrorCause(null), setError(false));
  const expense=/^\/outsourcing-record\/edit\/(request|cost|legacy)\/([^/]+)$/.exec(row.path||'');
  const ledger=/^\/bank-ledger\/edit\/([^/]+)$/.exec(row.path||'');
  const invoice=/^\/invoices\/([^/]+)$/.exec(row.path||'');
  const path=expense?`/expense-request-editor/${expense[1]}/${encodeURIComponent(expense[2])}`:ledger?`/bank-ledger/entries/${encodeURIComponent(ledger[1])}`:invoice?`/invoices/issued/${encodeURIComponent(invoice[1])}`:null;
  if(!path){(setNoticeErrorCause(null), setError(true));return()=>{live=false;};}
  requestJSON(path+buildQueryString({orgId,...(expense?{view:'source'}:{})}),{skipCache:true,signal:controller.signal}).then(value=>{
   if(live){onReady?.();setResult({scope,kind:expense?'expense':ledger?'ledger':'invoice',value});}
  }).catch(failure=>{if(live&&failure.name!=='AbortError')(setNoticeErrorCause(failure), setError(true));});
  return()=>{live=false;controller.abort();};
 },[scope,reload]);
 const data=result?.scope===scope?result:null;
 let content=null;
 if(data?.kind==='expense'){
  const source=data.value,document=source.document||{},costs=source.costs||document.items||[];
  const totals=expenseCurrencyTotals(costs).map(total=>({...total,...Object.fromEntries(['subtotal','vatAmount'].map(field=>[field,expenseCurrencyTotals(costs.map(cost=>({...cost,amount:cost[field]}))).find(item=>item.currency===total.currency)?.amount||'0']))}));
  content=<ExpenseApprovalSource source={{...source,document:{...document,currencyTotals:document.currencyTotals||totals}}} reviewPath={row.path} reviewItemId={row.findings?.map(item=>item.sourceId)||row.sourceId} orgId={orgId} languageCode={languageCode}/>;
 }else if(data?.kind==='ledger')content=<LedgerApprovalSource source={{entry:{...data.value,documentEntries:data.value.documentRows}}} reviewPath={row.path} reviewItemId={row.findings?.map(item=>item.sourceId)||row.sourceId} orgId={orgId} languageCode={languageCode}/>;
 else if(data)content=<InvoiceIssuedForm orgId={orgId} invoice={data.value} languageCode={languageCode}/>;
 return <ApprovalDocumentPreview languageCode={languageCode}>{error?<Alert cause={noticeErrorCause} languageCode={languageCode} severity="error" action={<Button onClick={()=>setReload(value=>value+1)}>{t.retry}</Button>}>{noticeErrorCause?t.failed:localWarning('source',languageCode)}</Alert>:data?content:<CircularProgress size={24}/>}</ApprovalDocumentPreview>;
}
