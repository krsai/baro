import {transportFormHtml} from './transportForms.mjs';
import {shippingTradeHtml} from './shippingTradePrint.mjs';
import {billFormHtml} from './billFormPrint.mjs';
import {billFormHtmlV3} from './billFormPrintV3.mjs';
const escape=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export function freightDocumentHtml(document,t){
 if(document.snapshot.layout==='bill-form-v3')return billFormHtmlV3(document);
 if(document.snapshot.layout==='bill-form-v2')return billFormHtml(document);
 if(document.snapshot.layout==='trade-v1')return shippingTradeHtml(document,t?.languageCode||'en');
 if(document.snapshot.layout==='transport-v1')return transportFormHtml(document);
 const {issuer,source}=document.snapshot,d=source.data,cell=value=>`<td>${escape(value)}</td>`,line=(label,value)=>`<tr><th>${escape(label)}</th>${cell(value)}</tr>`;
 const packages=source.packages||[];
 return `<!doctype html><html><head><meta charset="utf-8"><title>${escape(document.number)}</title><style>body{font:13px Arial,sans-serif;color:#142c49;margin:32px}h1{font-size:24px}h2{font-size:18px}table{border-collapse:collapse;width:100%;margin:18px 0}th,td{border:1px solid #d7e0eb;padding:9px;text-align:left;white-space:pre-wrap;overflow-wrap:anywhere}th{background:#f3f6fa}.draft{color:#a25c00;letter-spacing:3px}.note{font-size:11px;color:#52647c}@page{size:A4;margin:15mm}@media print{body{margin:0}}</style></head><body><h2>${escape(issuer.name)}</h2><p>${escape(issuer.address)}</p>${[issuer.representative,issuer.phone,issuer.email].some(Boolean)?`<p>${[issuer.representative,issuer.phone,issuer.email].filter(Boolean).map(escape).join(' / ')}</p>`:''}<h1>${escape(t[document.kind])}</h1><p class="draft">${escape(t.draft)}</p><p>${escape(document.number)} · ${escape(source.number)} · ${escape(t.version)} ${escape(document.sourceVersion)}</p><table>${line(t.customer,d.customer?.name)}${line(t.master,source.master?.number)}${line(t.houseNumber,source.houseNumber)}${line(t.origin,d.origin)}${line(t.destination,d.destination)}${line(t.etd,d.etd)}${line(t.eta,d.eta)}${line(t.vessel,d.vessel)}${line(t.voyage,d.voyage)}${line(t.shipper,d.shipper)}${line(t.consignee,d.consignee)}${line(t.notify,d.notify)}${line(t.cargo,d.cargo)}${line(t.marks,d.marks)}${line(t.quantity,[d.quantity,d.unit].filter(Boolean).join(' '))}${line(t.weightKg,d.weightKg)}${line(t.cbm,d.cbm)}${line(t.freightTerms,d.freightTerms)}${line(t.remark,d.remark)}${document.kind==='POD'?line(t.deliveryDate,d.deliveryDate)+line(t.recipient,d.recipient)+line(t.status,t.notConfirmed):''}</table>${packages.length?`<table><thead><tr>${[t.number,t.houseNumber,t.label,t.quantity,t.weightKg,t.cbm].map(v=>`<th>${escape(v)}</th>`).join('')}</tr></thead><tbody>${packages.map(p=>`<tr>${[p.jobNumber||source.number,p.houseNumber||source.houseNumber,p.label,p.quantity,p.weightKg,p.cbm].map(cell).join('')}</tr>`).join('')}</tbody></table>`:''}<p class="note">${escape(t.documentNote)}</p></body></html>`;
}
export function downloadFreightOriginal(document){
 const trade=document?.snapshot?.tradeDocument;if(trade?.sourceMode!=='FILE')return false;
 const bytes=Uint8Array.from(atob(trade.file.base64),char=>char.charCodeAt(0)),url=URL.createObjectURL(new Blob([bytes],{type:trade.file.mimeType})),link=window.document.createElement('a');
 link.href=url;link.download=document.fileName||trade.file.name;link.hidden=true;window.document.body.appendChild(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);return true;
}
export function printFreightDocument(document,t,popup=window.open('','_blank','width=900,height=800')){if(!popup)return false;popup.opener=null;popup.document.write(freightDocumentHtml(document,t));popup.document.close();if(document.fileName)popup.document.title=document.fileName.replace(/\.pdf$/i,'');popup.focus();popup.print();return true;}
