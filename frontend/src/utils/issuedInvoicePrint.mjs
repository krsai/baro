import {invoiceNativePrintScript} from './invoiceNativePrint.mjs';
import {invoiceBrandHtml,invoiceSignatureHtml} from './invoicePrintBrand.mjs';
import {issuedPaymentFields,paymentAccountsHtml} from './invoicePaymentAccount.mjs';
import {invoicePartyPairHtml} from './invoicePartyLayout.mjs';
import {escapeInvoiceHtml as e} from './invoiceDraft.mjs';
import {buildGeneralInvoicePrintHtml} from './generalInvoicePrint.mjs';
import {invoiceStyleRows,invoiceNumber} from './invoiceStyleRows.mjs';
import {formatInvoiceMoney} from './invoiceItemGrid.mjs';
import {invoiceDocumentCss,invoicePrintCss} from './invoiceDocumentStyle.mjs';
import {invoiceUi} from '../constants/invoiceUi.js';
import {invoiceDetailText} from '../constants/invoiceDetail.js';
import {invoiceDocumentText} from '../constants/invoiceDocument.js';

// Display only the issued snapshot. Never read current master data or rewrite amounts.
export function buildIssuedInvoicePrintHtml(invoice,languageCode='en') {
  languageCode='en';
  const revision=invoice?.snapshot?.reissueNumber;
  if(revision>0){
    const {snapshot}=invoice;
    invoice={...invoice,snapshot:{...snapshot,fields:{...snapshot.fields,number:snapshot.fields.number+' · REV.'+revision}}};
  }
  const s=invoice?.snapshot;
  if(!s||!Array.isArray(s.lines)||!Array.isArray(s.orders))throw new Error('INVOICE_SNAPSHOT_INVALID');
  if(s.templateVersion?s.templateVersion!=='BARO_INVOICE_V1':![1,2].includes(s.version))throw new Error('INVOICE_TEMPLATE_UNSUPPORTED');
  if(s.documentKind==='GENERAL')return buildGeneralInvoicePrintHtml(invoice,languageCode);
  const ui=invoiceUi[languageCode]||invoiceUi.en,d=invoiceDetailText[languageCode]||invoiceDetailText.en;
  const text=invoiceDocumentText[languageCode]||invoiceDocumentText.en;
  const f=issuedPaymentFields(invoice),money=value=>e(formatInvoiceMoney(value,s.currencyCode)),num=value=>e(invoiceNumber(value));
  const cell=(label,value)=>`<div class="invoice-cell"><span class="invoice-cell-label">${e(label)}</span><span class="invoice-cell-value">${e(value)}</span></div>`;
  const orders=new Map(s.orders.map(order=>[order.sourceOrderId,order.sourceOrderNumber]));
  const rows=invoiceStyleRows(s.lines.filter(line=>line.quantity>0));
  const final=f.billingMode==='FINAL_SHIPMENT';
  const kind=final?(Number(s.total)<0?'FINAL SETTLEMENT / CREDIT NOTE':'FINAL SETTLEMENT INVOICE'):s.pricingBasis==='FINISHED_GOODS_PRICE'?'COMMERCIAL INVOICE':'MANUFACTURING SERVICE INVOICE';
  return `<!doctype html><html lang="${['ko','en','vi'].includes(languageCode)?languageCode:'en'}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${e(f.number)} · ${kind}</title><style>
  @page{size:A4;margin:14mm}body{margin:0;padding:0;background:white}${invoiceDocumentCss}${invoicePrintCss}
  thead{display:table-header-group}tr,section{break-inside:avoid}.invoice-lines{margin-top:16px}.invoice-lines td{height:28px}
  @media(max-width:500px){body{padding:12px}.invoice-sheet th,.invoice-sheet td{font-size:10px;padding:5px 3px}}@media print{.screen{display:none}}
  </style></head><body><main class="invoice-sheet invoice-print">
  <header class="invoice-document-top">${invoiceBrandHtml(f)}<div class="invoice-document-identifiers">${cell(text.number,f.number)}${cell(ui.date,f.date)}</div></header>${invoice.status&&invoice.status!=='ISSUED'?`<p class="invoice-status">${e(invoice.status==='CANCELLED'?ui.cancelled:invoice.status==='SUPERSEDED'?ui.superseded:invoice.status)}</p>`:''}
  ${invoicePartyPairHtml(text.buyer,f.buyer,text.seller,f.seller,languageCode)}

  ${final?`<p>${e(kind)}</p>`:''}
  <table class="invoice-lines"><colgroup><col style="width:5%"><col style="width:43%"><col style="width:18%"><col style="width:14%"><col style="width:20%"></colgroup><thead><tr><th class="num">${text.row}</th><th>${text.description}</th><th class="num">${e(d.quantity)}</th><th class="num">${e(d.unitPrice)}</th><th class="num">${e(ui.summary)}</th></tr></thead><tbody>${rows.map((group,index)=>{const line=group.lines[0];return `<tr><td class="num">${num(index+1)}</td><td>${[orders.get(line.orderId),line.description||line.styleName].filter(Boolean).map(e).join(' &middot; ')}</td><td class="num">${num(group.quantity)}</td><td class="num">${money(line.unitPrice)}</td><td class="num">${money(group.amount)}</td></tr>`;}).join('')}</tbody></table>
  <section class="invoice-summary"><div class="invoice-remark${f.notes?.trim()?'':' invoice-remark-empty'}"><p class="invoice-cell-label">${e(ui.notes)}</p>${f.notes?.trim()?`<p style="white-space:pre-wrap;margin-top:6px">${e(f.notes)}</p>`:''}</div><div class="invoice-summary-details"><h3 class="invoice-cell-label invoice-summary-title">Amount summary</h3>${s.orders.map(order=>`<div class="invoice-settlement"><p class="invoice-amount-row"><span>Full amount:</span> <span>${money(order.basisAmount)}</span></p><p class="invoice-amount-row"><span>Previously received:</span> <span>${money(order.priorReceivedAmount||'0')}</span></p><p class="invoice-amount-row"><span>${f.billingMode==='INSTALLMENT'?'This installment':'Billing'}:</span> <span>${num(order.billingPercentage)}%</span></p>${f.billingMode?`<p class="invoice-amount-row"><span>Previously billed:</span> <span>${money(order.priorBilledAmount)}</span></p><p class="invoice-amount-row"><span>${final?'Final amount':'Cumulative billed'}:</span> <span>${money(order.billedAmount)}</span></p>`:''}${Number(order.appliedDeductionAmount)?`<p class="invoice-amount-row"><span>${text.deduction}:</span> <span>${money(order.appliedDeductionAmount)}</span></p>`:''}</div>`).join('')}<p>${s.orders.filter(order=>order.vatRate!==undefined).map(order=>`<span class="invoice-amount-row"><span>VAT ${e(order.vatRate)}%:</span> <span>${money(order.vatAmount)}</span></span>`).join(" / ")}</p><div class="invoice-total"><span>${text.total}</span><span>${money(s.total)}</span></div></div><div class="invoice-bank-section"><p class="invoice-cell-label invoice-summary-title">Bank details</p>${paymentAccountsHtml(f,languageCode,e)}</div></section>${invoiceSignatureHtml(f,text.stamp)}
  </main>${invoiceNativePrintScript}</body></html>`;
}
