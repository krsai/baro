import TranslatedRemarkField from './TranslatedRemarkField';
import DocumentEntrySummary,{DocumentCurrencyTotal} from './DocumentEntrySummary';
import {invoiceBillingCompletionText} from '../constants/invoiceBillingCompletion';
import React from 'react';
import {invoiceEditText} from '../constants/invoiceEdit';
import {Box,Stack,Typography,TextField} from '@mui/material';
import {invoiceUi} from '../constants/invoiceUi';
import {formatInvoiceMoney} from '../utils/invoiceItemGrid.mjs';
import InvoicePaymentAccount from './InvoicePaymentAccount';
import {orderFinalSettlementText} from '../constants/orderFinalSettlement';

export default function InvoiceFormSummary({remarkTranslation,orgId,fields,total,currencyTotals,orders=[],currencyCode,languageCode,onRemark,readOnly=false,bankAccounts,onBankChange,disabled=false,orderControls,subtotals,receivedTotals,entryLayout=false}){
  const ui=invoiceUi[languageCode]||invoiceUi.en;
  const edit=invoiceEditText[languageCode]||invoiceEditText.en;
  const finalText=orderFinalSettlementText[languageCode]||orderFinalSettlementText.en;
  if(entryLayout)return <DocumentEntrySummary className="invoice-summary invoice-form-summary" totals={(currencyTotals||[{currencyCode,amount:total}]).map(row=><DocumentCurrencyTotal key={row.currencyCode} currency={row.currencyCode} rows={[{key:'subtotal',label:edit.supply,value:formatInvoiceMoney(row.subtotal,row.currencyCode)},{key:'vat',label:'VAT',value:formatInvoiceMoney(row.vatAmount,row.currencyCode)}]} totalLabel={ui.summary} total={formatInvoiceMoney(row.amount??row.total,row.currencyCode)}/>)}>
   <Stack spacing={1.5} sx={{minWidth:0}} data-invoice-entry-notes>
    <TranslatedRemarkField {...remarkTranslation} languageCode={languageCode} className="invoice-remark" fullWidth multiline minRows={4} label={ui.notes} disabled={disabled} value={fields.notes||''} onChange={event=>onRemark?.(event.target.value)} InputProps={{readOnly}} inputProps={{maxLength:2000}}/>
    <InvoicePaymentAccount compact orgId={orgId} fields={fields} accounts={bankAccounts} languageCode={languageCode} onChange={onBankChange} readOnly={readOnly} disabled={disabled}/>
   </Stack>
  </DocumentEntrySummary>;
  return <Box className="invoice-summary invoice-form-summary">
    <TranslatedRemarkField {...remarkTranslation} languageCode={languageCode} className="invoice-remark" fullWidth multiline minRows={3} label={ui.notes} value={fields.notes||''} onChange={e=>onRemark?.(e.target.value)} InputProps={{readOnly}} inputProps={{maxLength:2000}}/>
    <Stack className="invoice-summary-section" sx={{minWidth:0}}>
    <Stack direction="row" alignItems="center" sx={{mb:1.5}}><Typography variant="caption" color="text.secondary">{ui.amountSummary}</Typography></Stack>
    <Stack className="invoice-summary-details" spacing={1.5} sx={{minWidth:0,flex:1}}>
      {subtotals?.map(row=><Box key={row.currencyCode}><Typography variant="body2">{edit.supply}: {formatInvoiceMoney(row.subtotal,row.currencyCode)}</Typography><Typography variant="body2">VAT: {formatInvoiceMoney(row.vatAmount,row.currencyCode)}</Typography></Box>)}
      {orders.map(order=><Box key={order.orderId||order.sourceOrderId} className="invoice-settlement"><Typography variant="body2">{edit.full}: {formatInvoiceMoney(order.subtotal??order.basisAmount,currencyCode)}</Typography>{!receivedTotals&&<Typography variant="body2">{edit.settled}: {formatInvoiceMoney(order.priorReceivedAmount||'0',currencyCode)}</Typography>}</Box>)}
      {fields.billingMode&&orders.map(order=><Box key={'final-'+(order.orderId||order.sourceOrderId)}><Typography variant="body2">{finalText.billed}: {formatInvoiceMoney(order.priorBilledAmount,currencyCode)}</Typography><Typography variant="body2">{fields.billingMode==='FINAL_SHIPMENT'?finalText.finalAmount:finalText.cumulativeAmount}: {formatInvoiceMoney(order.amount??order.billedAmount,currencyCode)}</Typography><Typography variant="body2" color={String(order.netAmount).startsWith('-')?'error.main':'text.primary'}>{fields.billingMode==='FINAL_SHIPMENT'?finalText.difference:finalText.installmentAmount}: {formatInvoiceMoney(order.netAmount,currencyCode)}</Typography></Box>)}
      {(receivedTotals&&(receivedTotals.length?receivedTotals:(currencyTotals||[{currencyCode}]).map(row=>({...row,amount:'0'}))))?.map(row=><Typography key={row.currencyCode} variant="body2">{edit.received}: {formatInvoiceMoney(row.amount,row.currencyCode)}</Typography>)}
      {orders.some(order=>order.vatRate!==undefined)&&<Typography variant="body2">VAT: {orders.map(order=>formatInvoiceMoney(order.vatAmount,currencyCode)+' ('+order.vatRate+'%)').join(' / ')}</Typography>}
      {orderControls&&<Box className="invoice-calculation-controls" sx={{pt:1.5,borderTop:1,borderColor:'divider'}}>{orderControls}</Box>}
      {(currencyTotals||[{currencyCode,amount:total}]).map(row=><Box key={row.currencyCode} className="invoice-total"><span>{ui.summary}{currencyTotals?.length>1?' / '+row.currencyCode:''}</span><span>{formatInvoiceMoney(row.amount??row.total,row.currencyCode)}</span></Box>)}

      {readOnly&&orders.filter(order=>order.billingComplete===true).map(order=><Typography key={order.sourceOrderId} variant="body2" color="primary.main">{order.sourceOrderNumber}: {(invoiceBillingCompletionText[languageCode]||invoiceBillingCompletionText.en).complete}</Typography>)}
    </Stack></Stack>
      <Box className="invoice-bank-section"><InvoicePaymentAccount orgId={orgId} fields={fields} accounts={bankAccounts} languageCode={languageCode} onChange={onBankChange} readOnly={readOnly} disabled={disabled}/></Box>
  </Box>;
}
