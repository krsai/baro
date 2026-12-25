import {issuedPaymentFields} from '../../../utils/invoicePaymentAccount.mjs';
import ApprovalRemarkField from '../../../components/ApprovalRemarkField';
import AccountingReviewNotes from '../../../components/AccountingReviewNotes';
import React from 'react';
import RemarkTranslations from '../../../components/RemarkTranslations';
import GeneralInvoiceDocument from '../../../components/GeneralInvoiceDocument';
import {Box,Typography,Table,TableHead,TableBody,TableRow,TableCell} from '@mui/material';
import InvoiceSheet from '../../../components/InvoiceSheet';
import InvoiceFormHeader from '../../../components/InvoiceFormHeader';
import InvoiceFormSummary from '../../../components/InvoiceFormSummary';
import {invoiceStyleRows,invoiceNumber} from '../../../utils/invoiceStyleRows.mjs';
import {formatInvoiceMoney} from '../../../utils/invoiceItemGrid.mjs';
import {invoiceUi} from '../../../constants/invoiceUi';
import {invoiceDocumentText} from '../../../constants/invoiceDocument';
import {invoiceDetailText} from '../../../constants/invoiceDetail';
import {cashScheduleText} from '../../../constants/cashSchedule';

export default function InvoiceIssuedForm({invoice,languageCode,hideSettlementDate=false,preview=false,approval,orgId}){
  const schedule=invoice.expectedCollectionDate??invoice.snapshot?.fields?.expectedCollectionDate;
  return <>{!hideSettlementDate&&schedule&&<Typography data-current-settlement-date variant="body2" sx={{mb:1}}>{(cashScheduleText[languageCode]||cashScheduleText.en).collection}: {schedule}</Typography>}{!approval&&!preview?<RemarkTranslations kind="INVOICE" id={invoice.id} sourceTexts={[invoice.snapshot?.fields?.notes,...(invoice.snapshot?.lines||[]).map(row=>row.remark)]} languageCode={languageCode} renderTexts={translate=><InvoiceIssuedDocument invoice={{...invoice,snapshot:{...invoice.snapshot,fields:{...invoice.snapshot?.fields,notes:translate(invoice.snapshot?.fields?.notes)},lines:invoice.snapshot?.lines?.map(row=>({...row,remark:translate(row.remark)}))}}} languageCode={languageCode} preview={preview}/>}/>:<InvoiceIssuedDocument invoice={invoice} languageCode={languageCode} preview={preview}/>}{approval&&[...new Set([invoice.snapshot?.fields?.notes,...(invoice.snapshot?.lines||[]).map(row=>row.remark)].filter(Boolean))].map(value=><ApprovalRemarkField key={value} multiline label="Remark" approval={approval} value={value} languageCode={languageCode}/>)}{!approval&&!preview&&(orgId||invoice.sellerOrgId)&&<AccountingReviewNotes orgId={orgId||invoice.sellerOrgId} path={'/invoices/'+invoice.id} languageCode={languageCode}/>}</>;
}
function InvoiceIssuedDocument({invoice,languageCode,preview}){
  if(invoice.snapshot?.documentKind==='GENERAL')return <GeneralInvoiceDocument invoice={invoice} languageCode={languageCode} preview={preview}/>;
  const snapshot=invoice.snapshot,fields=issuedPaymentFields(invoice),currency=snapshot.currencyCode;
  const ui=invoiceUi[languageCode]||invoiceUi.en,text=invoiceDocumentText[languageCode]||invoiceDocumentText.en,d=invoiceDetailText[languageCode]||invoiceDetailText.en;
  const rows=invoiceStyleRows(snapshot.lines.filter(line=>line.quantity>0));
  const orders=new Map(snapshot.orders.map(order=>[order.sourceOrderId,order.sourceOrderNumber]));
  return <InvoiceSheet readOnly>
    <InvoiceFormHeader fields={fields} languageCode={languageCode} readOnly/>
    <Typography className="invoice-section-title">{ui.details} · {invoiceNumber(rows.length)}{!preview&&invoice.status!=='ISSUED'&&<Box component="span" sx={{float:'right',color:'error.main'}}>{invoice.status==='CANCELLED'?ui.cancelled:ui.superseded}</Box>}</Typography>
    <Box sx={{overflowX:'auto'}}><Table data-table-kind="summary" data-table-layout="document" className="invoice-lines" size="small" sx={{minWidth:760}}><colgroup>{[40,110,null,120,130,160].map((width,index)=><col key={index} style={width?{width}:undefined}/>)}</colgroup>
      <TableHead><TableRow>{[text.row,text.orderNumber,text.style,d.quantity,d.unitPrice,ui.summary].map((label,index)=><TableCell key={index} align={index===0||index>=3?'right':'left'}>{label}</TableCell>)}</TableRow></TableHead>
      <TableBody>{rows.map((group,index)=>{const line=group.lines[0];return <React.Fragment key={group.key}><TableRow key={group.key}><TableCell align="right">{invoiceNumber(index+1)}</TableCell><TableCell>{orders.get(line.orderId)}</TableCell><TableCell>{line.description||line.styleName||'—'}</TableCell>
        <TableCell align="right">{invoiceNumber(group.quantity)}</TableCell><TableCell align="right">{formatInvoiceMoney(line.unitPrice,currency)}</TableCell><TableCell align="right">{formatInvoiceMoney(group.amount,currency)}</TableCell></TableRow></React.Fragment>;})}</TableBody>
    </Table></Box>
    <InvoiceFormSummary receivedTotals={invoice.receivedTotals} fields={fields} total={snapshot.total} orders={snapshot.orders} currencyCode={currency} languageCode={languageCode} readOnly/>
  </InvoiceSheet>;
}
