import {TableActionsCell} from './TableActions';
import React,{useEffect,useState} from 'react';
import {shippingFinancialText} from '../constants/shippingFinancial';
import {requestJSON,buildQueryString} from '../utils/apiClient';
import FinancialOrigin from './FinancialOrigin';
import {RecordRow,RecordInteractionScope} from './RecordInteraction';
import {subscribeWorkspaceDataChanged} from '../utils/workspaceDataEvents';
import {formatCurrency} from '../utils/currencyFormat';
import {shippingChargeTotals,shippingChargeGross,shippingChargeAmount} from '../utils/shippingChargeTotals.mjs';
import {TableCell} from '@mui/material';
import ShippingFinancialIssue from './ShippingFinancialIssue';
import useUnsavedChanges from '../hooks/useUnsavedChanges';

// These are the same source drafts, not copies of expense items or invoices.
export default function ShippingFinancialDraftRows({orgId,kind,languageCode,search='',start,end,enabled=true,currency,partyId,onCount}){
 const [result,setResult]=useState(null),[reload,setReload]=useState(0),[selected,setSelected]=useState(null);
 useUnsavedChanges(!!selected);
 useEffect(()=>{setSelected(null);},[orgId]);
 const sales=kind==='invoices',t=shippingFinancialText[languageCode]||shippingFinancialText.en;
 useEffect(()=>subscribeWorkspaceDataChanged(detail=>{if(Number(detail.orgId)===Number(orgId))setReload(value=>value+1);}),[orgId]);
 useEffect(()=>{let live=true;setResult(null);if(enabled&&orgId)requestJSON('/shipping-financial-documents/'+kind+buildQueryString({orgId}),{skipCache:true,skipGlobalLoading:true}).then(rows=>{if(live)setResult({orgId,rows});}).catch(()=>{if(live)setResult({orgId,error:true,rows:[]});});return()=>{live=false;};},[orgId,kind,enabled,reload]);
 const visible=(result?.orgId===orgId?result.rows:[]).filter(row=>(!start||row.chargeDate>=start)&&(!end||row.chargeDate<=end)&&(!partyId||String(row.partyId)===String(partyId))&&(!currency||(row.entryLines||[{currencyCode:row.currencyCode}]).some(line=>(line.currencyCode||row.currencyCode)===currency))&&(!search||[row.description,row.partyName,row.partyCode,row.jobNumber,'ST-'+String(row.settlementNumber).padStart(6,'0')].some(value=>String(value||'').toLowerCase().includes(search.toLowerCase()))));
 useEffect(()=>{onCount?.(enabled?visible.length:0);},[onCount,enabled,visible.length]);
 const cell=(children,props={})=>sales?<TableCell {...props}>{children}</TableCell>:<td {...props}>{children}</td>;
 return <RecordInteractionScope as={React.Fragment} inherit>{enabled&&result?.orgId===orgId&&(result.error?<tr>{cell(t.failed,{colSpan:sales?11:9})}</tr>:visible.map(row=>{
  const lines=row.entryLines||[{amount:row.amount,currencyCode:row.currencyCode}];let totals;
  try{totals=shippingChargeTotals(lines.map(line=>{const currencyCode=line.currencyCode||row.currencyCode,amount=line.quantity!==undefined?shippingChargeAmount(line.quantity,line.unitPrice):line.amount;return {...line,direction:'SALES',amount:shippingChargeGross({...line,amount,currencyCode}),currencyCode};}));}catch{totals=[...new Set(lines.map(line=>line.currencyCode||row.currencyCode))].map(currencyCode=>({currencyCode,sales:null}));}
  if(currency&&!totals.some(total=>total.currencyCode===currency))return null;
  return <RecordRow key={row.id} as={sales?undefined:'tr'} openPresentation="modal" recordKey={row.id} data-shipping-financial-draft={row.id} onOpen={()=>setSelected({...row,direction:sales?'SALES':'PURCHASE',entryLines:row.entryLines||[]})}>
   {cell(t.draft)}{cell(row.chargeDate||'—')}{cell(row.partyName||'—')}{cell(<><FinancialOrigin origin={{type:sales?'SHIPPING_DN':'SHIPPING_CN',jobId:row.jobId,chargeId:row.id,jobNumber:row.jobNumber,billNumber:row.billNumber}} languageCode={languageCode}/>{row.description}</>)}{cell([...new Set((row.entryLines||[]).map(line=>line.code).filter(Boolean))].join(', '))}{cell(totals.map(total=><div key={total.currencyCode}>{total.currencyCode}</div>))}{cell(totals.map(total=><div key={total.currencyCode}>{total.sales===null?'—':formatCurrency(total.sales,{currencyCode:total.currencyCode,languageCode})}</div>),sales?{align:'right'}:{className:'cc-number'})}{sales&&cell('—')}{sales&&cell('—')}{cell('—')}<TableActionsCell languageCode={languageCode} as={sales?undefined:'td'}/>
  </RecordRow>;
 }))}{selected&&<ShippingFinancialIssue key={orgId+':'+selected.id} orgId={orgId} charge={selected} languageCode={languageCode} onClose={()=>{setSelected(null);setReload(value=>value+1);}} onLinked={value=>setSelected(row=>({...row,...(value.kind==='INVOICE'?value.issued?{invoiceId:value.id}:{invoiceDraftId:value.id}:{expenseRequestId:value.id})}))}/>}</RecordInteractionScope>;
}
