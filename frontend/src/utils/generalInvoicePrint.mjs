import {invoiceNativePrintScript} from './invoiceNativePrint.mjs';
import {invoiceBrandHtml,invoiceSignatureHtml} from './invoicePrintBrand.mjs';
import {generalInvoiceColumns} from './generalInvoiceLayout.mjs';
import {issuedPaymentFields,paymentAccountsHtml} from './invoicePaymentAccount.mjs';
import {invoicePartyPairHtml} from './invoicePartyLayout.mjs';
import {escapeInvoiceHtml as e} from './invoiceDraft.mjs';
import {invoiceDocumentCss,invoicePrintCss} from './invoiceDocumentStyle.mjs';
import {formatInvoiceMoney} from './invoiceItemGrid.mjs';
import {invoiceNumber} from './invoiceStyleRows.mjs';
import {generalInvoiceText} from '../constants/generalInvoice.js';
import {invoiceDocumentText} from '../constants/invoiceDocument.js';
import {invoiceUi} from '../constants/invoiceUi.js';

export function buildGeneralInvoicePrintHtml(invoice,languageCode='en'){
 languageCode='en';
 const s=invoice.snapshot,f=issuedPaymentFields(invoice),t=generalInvoiceText[languageCode]||generalInvoiceText.en,d=invoiceDocumentText[languageCode]||invoiceDocumentText.en,ui=invoiceUi[languageCode]||invoiceUi.en;
 const money=(value,currency=s.currencyCode)=>e(formatInvoiceMoney(value,currency)),num=value=>e(invoiceNumber(value));
 const cell=(label,value)=>`<div class="invoice-cell"><span class="invoice-cell-label">${e(label)}</span><span class="invoice-cell-value">${e(value)}</span></div>`;
 return `<!doctype html><html lang="${['ko','en','vi'].includes(languageCode)?languageCode:'en'}"><head><meta charset="utf-8"><title>${e(f.number)} · ${e(d.title)}</title><style>@page{size:A4;margin:14mm}body{margin:0;padding:0;background:white}${invoiceDocumentCss}${invoicePrintCss}thead{display:table-header-group}tr,section{break-inside:avoid}.invoice-lines{margin:16px 0}</style></head><body><main class="invoice-sheet invoice-print"><header class="invoice-document-top">${invoiceBrandHtml(f)}<div class="invoice-document-identifiers">${cell(d.number,f.number)}${cell(ui.date,f.date)}</div></header>${invoice.status!=='ISSUED'?`<p>${e(invoice.status==='CANCELLED'?ui.cancelled:ui.superseded)}</p>`:''}${invoicePartyPairHtml(d.buyer,f.buyer,d.seller,f.seller,languageCode)}
 <table class="invoice-lines"><colgroup>${generalInvoiceColumns.map(column=>`<col style="width:${column.width/generalInvoiceColumns.reduce((sum,c)=>sum+c.width,0)*100}%">`).join('')}</colgroup><thead><tr>${generalInvoiceColumns.map(column=>`<th${column.numeric?' class="num"':''}>${e(({row:'No.',description:t.description,quantity:'Qty',unit:t.unit,currency:'CCY',price:'Unit price',vat:'VAT',tax:'VAT amt.',total:'Amount'})[column.key])}</th>`).join('')}</tr></thead><tbody>${s.lines.map((line,index)=>`<tr><td class="num">${index+1}</td><td>${e(line.description)}</td><td class="num">${num(line.quantity)}</td><td class="invoice-unit">${e(line.unit)}</td><td class="invoice-currency">${e(line.currencyCode||s.currencyCode)}</td><td class="num">${num(line.unitPrice)}</td><td class="num">${num(line.vatRate)}%</td><td class="num">${money(line.vatAmount,line.currencyCode||s.currencyCode)}</td><td class="num">${money(line.amount,line.currencyCode||s.currencyCode)}</td></tr>`).join('')}</tbody></table>

 <section class="invoice-summary"><div class="invoice-remark${f.notes?.trim()?'':' invoice-remark-empty'}"><p class="invoice-cell-label">${e(ui.notes)}</p>${f.notes?.trim()?`<p style="white-space:pre-wrap;margin-top:6px">${e(f.notes)}</p>`:''}</div><div class="invoice-summary-details"><h3 class="invoice-cell-label invoice-summary-title">Amount summary</h3> <div class="invoice-subtotals">${(s.currencyTotals||[{currencyCode:s.currencyCode,subtotal:s.subtotal,vatAmount:s.vatAmount,total:s.total}]).map(total=>`<p class="invoice-amount-row"><span>${s.currencyTotals?.length>1?e(total.currencyCode)+' / ':''}${e(t.subtotal)}:</span> <span>${money(total.subtotal,total.currencyCode)}</span></p><p class="invoice-amount-row"><span>${e(t.tax)}:</span> <span>${money(total.vatAmount,total.currencyCode)}</span></p>`).join('')}</div>${(s.currencyTotals||[{currencyCode:s.currencyCode,total:s.total}]).map(total=>`<div class="invoice-total"><span>${e(ui.summary)}${s.currencyTotals?.length>1?' / '+e(total.currencyCode):''}</span><span>${money(total.total,total.currencyCode)}</span></div>`).join('')}</div><div class="invoice-bank-section"><p class="invoice-cell-label invoice-summary-title">Bank details</p>${paymentAccountsHtml(f,languageCode,e)}</div></section>${invoiceSignatureHtml(f,d.stamp)}</main>${invoiceNativePrintScript}</body></html>`;
}
