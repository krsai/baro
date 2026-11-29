import {invoiceUi} from '../constants/invoiceUi.js';
import {escapeInvoiceHtml} from './invoiceDraft.mjs';

// Supplier first: left on desktop/print, above Bill To on narrow screens.
export const invoicePartyOrder=['seller','buyer'];

export const invoicePartyRows=[
 {className:'invoice-party-main',keys:['name','taxId']},
 {className:'invoice-party-address-row',keys:['address']},
 {className:'invoice-party-contacts',keys:['contactName','phone','email']},
];
export const invoicePartyLabels=languageCode=>({... (invoiceUi[languageCode]||invoiceUi.en),...({
 ko:{name:'회사명',contactName:'담당자'},en:{name:'Company name',contactName:'Contact person'},vi:{name:'Tên công ty',contactName:'Người liên hệ'},
}[languageCode]||{name:'Company name',contactName:'Contact person'})});

// All invoice kinds render the same declared fields, using only their snapshot.
export function invoicePartyHtml(title,party={},languageCode='en'){
 const e=escapeInvoiceHtml,labels=invoicePartyLabels(languageCode);
 return `<section class="invoice-party"><h2 class="invoice-party-title">${e(title)}</h2>${invoicePartyRows.map(row=>`<div class="invoice-party-row ${row.className}">${row.keys.map(key=>`<div class="invoice-cell"><span class="invoice-cell-label">${e(labels[key])}</span><span class="invoice-cell-value">${e(party[key])}</span></div>`).join('')}</div>`).join('')}</section>`;
}

// Paired rows keep both companies aligned when only one address wraps.
export function invoicePartyPairHtml(buyerTitle,buyer,sellerTitle,seller,languageCode='en'){
 const e=escapeInvoiceHtml,labels=invoicePartyLabels(languageCode),values={buyer,seller},titles={buyer:buyerTitle,seller:sellerTitle},parties=invoicePartyOrder.map(key=>values[key]||{});
 return '<div class="invoice-parties invoice-paired-parties"><div class="invoice-party-pair-row">'+invoicePartyOrder.map(key=>'<h2 class="invoice-party-title">'+e(titles[key])+'</h2>').join('')+'</div>'+invoicePartyRows.map(row=>'<div class="invoice-party-pair-row">'+parties.map(party=>'<div class="invoice-party-row '+row.className+'">'+row.keys.map(key=>'<div class="invoice-cell"><span class="invoice-cell-label">'+e(labels[key])+'</span><span class="invoice-cell-value">'+e(party[key])+'</span></div>').join('')+'</div>').join('')+'</div>').join('')+'</div>';
}
