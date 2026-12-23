import {billPortLabel} from './billPortLabel.mjs';
import {shippingWorkValues} from './shippingWorkData.mjs';
import {invoiceBrandHtml,invoiceSignatureHtml} from './invoicePrintBrand.mjs';
import {invoiceDocumentCss,invoicePrintCss} from './invoiceDocumentStyle.mjs';
import {escapeInvoiceHtml as esc} from './invoiceDraft.mjs';

export const titles={COMMERCIAL_INVOICE:'Commercial Invoice',PACKING_LIST:'Packing List',AN:'Arrival Notice',DO:'Delivery Order',POD:'Proof of Delivery',MANIFEST:'Cargo Manifest'};
export const formLabels={
 number:'Document No.',date:'Issue date',issuer:'Issuer',shipper:'Shipper / Exporter',consignee:'Consignee',notify:'Notify party',reference:'Reference',
 bill:'B/L No.',vessel:'Vessel / Flight',voyage:'Voyage',origin:'Port of loading',destination:'Port of discharge',etd:'ETD',eta:'ETA',
 pickup:'Cargo pickup location',recipient:'Release to',expiry:'Valid until',deliveryAddress:'Delivery address',deliveryDate:'Delivery date',receivedAt:'Received at (local time)',condition:'Condition / Exceptions',driver:'Driver',vehicle:'Vehicle No.',remarks:'Remarks',imo:'IMO No.',flag:'Flag state',contact:'Contact',
 marks:'Marks',container:'Container',seal:'Seal',description:'Description of goods',hsCode:'HS code',quantity:'Qty',unit:'Unit',weightKg:'Gross kg',cbm:'CBM',netWeightKg:'Net kg',packages:'Pkgs',currency:'Currency',total:'Total',terms:'Terms',unitPrice:'Unit price',amount:'Amount'
};
export const labelFor=(kind,key)=>kind==='POD'&&key==='recipient'?'Received by':kind==='COMMERCIAL_INVOICE'&&key==='origin'?'Origin':formLabels[key];
const extra={AN:['pickup','contact'],DO:['pickup','recipient','expiry'],POD:['deliveryAddress','deliveryDate','receivedAt','recipient','condition','driver','vehicle'],MANIFEST:['imo','flag']};
export const formKeys=kind=>['number','date','reference','issuer','bill','shipper','consignee','notify','vessel','voyage','origin','destination','etd','eta',...extra[kind],'remarks'];
export const lineKeys=kind=>[...(kind==='MANIFEST'?['bill','shipper','consignee','hsCode']:[]),'marks','container','seal','description','quantity','unit','weightKg','cbm'];
export function transportForm(job,kind,forwarder,today){
 const work=shippingWorkValues(job),bills=job.bills||[],houses=bills.filter(b=>b.kind==='HOUSE');
 const port=(node,side)=>{
  if(job.billPorts?.[side])return job.billPorts[side];
  const location=work.routeLocations?.[node];
  const place=location===work[side+'PortCode']&&work[side]?work[side]:location||work[side];
  return job.mode==='SEA'?billPortLabel(place,work[side+'PortCode']):place;
 };
 const data={...work,origin:port('ORIGIN_TERMINAL','origin'),destination:port('DESTINATION_TERMINAL','destination'),number:job.number+'-'+kind,date:today,reference:job.number,issuer:[forwarder?.name,forwarder?.address].filter(Boolean).join('\n'),
  bill:bills.map(b=>b.number).filter(Boolean).join(', '),pickup:work.routeLocations?.DESTINATION_TERMINAL||work.destination,
  deliveryAddress:work.routeLocations?.DESTINATION_DOOR||work.placeOfDelivery,etd:work.etd||work.routeDateORIGIN_TERMINAL,eta:work.eta||work.routeDateDESTINATION_TERMINAL};
 const project=(keys,source)=>Object.fromEntries(keys.map(k=>[k,String(source[k]??'')]));
 const lines=kind==='MANIFEST'&&houses.length?houses.map(b=>({...b.data,bill:b.number})): [{...work,bill:data.bill}];
 return {...project(formKeys(kind),data),lines:lines.map(row=>project(lineKeys(kind),{...row,description:row.cargo}))};
}
export function shippingFormHtml(kind,fields,converted=false){
 const cell=(key,value)=>'<div class="invoice-cell"><span class="invoice-cell-label">'+esc(labelFor(kind,key))+'</span><span class="invoice-cell-value">'+esc(value)+'</span></div>';
 const blanks=!converted&&kind==='POD'?['recipient','receivedAt','deliveryDate','condition']:!converted&&kind==='DO'?['recipient','expiry','pickup']:[];
 const meta=Object.keys(formLabels).filter(k=>!['number','date','remarks','total'].includes(k)&&(fields[k]||blanks.includes(k)));
 const keys=kind==='COMMERCIAL_INVOICE'?['description','hsCode','origin','quantity','unit','unitPrice','amount']:kind==='PACKING_LIST'?['marks','description','packages','quantity','unit','netWeightKg','weightKg','cbm']:lineKeys(kind);
 const details=keys.filter(k=>['bill','shipper','consignee','container','seal','marks','hsCode','origin','description'].includes(k));
 const quantities=keys.filter(k=>!details.includes(k));
 const line=row=>'<tr><td>'+details.filter(k=>row[k]).map(k=>'<div>'+(k==='description'?'':esc(labelFor(kind,k))+': ')+esc(row[k])+'</div>').join('')+'</td>'+quantities.map(k=>'<td class="num">'+esc(row[k])+'</td>').join('')+'</tr>';
 const signature={POD:'Received by / Signature & date',DO:'Authorized signature',MANIFEST:'Agent / Signature & date'}[kind]||'Authorized signature';
 return '<!doctype html><html><head><meta charset="utf-8"><title>'+esc(titles[kind])+'</title><style>@page{size:A4;margin:14mm}body{margin:0;background:white}'+invoiceDocumentCss+invoicePrintCss+
 '.shipping-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px;margin:16px 0}.invoice-sheet .invoice-cell-value,.invoice-sheet .invoice-lines td{white-space:pre-wrap;overflow-wrap:anywhere}.invoice-cell,tr{break-inside:avoid}.invoice-sheet .invoice-lines td.num{white-space:normal;overflow-wrap:anywhere}.invoice-cell{min-width:0}.invoice-lines{margin:18px 0}.invoice-lines th:first-child{width:40%}</style></head><body><main class="invoice-sheet invoice-print">'+
 '<header class="invoice-document-top">'+invoiceBrandHtml(fields,titles[kind].toUpperCase())+'<div class="invoice-document-identifiers">'+cell('number',fields.number)+cell('date',fields.date)+'</div></header>'+
 '<p class="invoice-status">'+(converted?'Converted copy · Verify against the original':'Draft · For review')+'</p><section class="shipping-grid">'+meta.map(k=>cell(k,fields[k]||'____________________________')).join('')+'</section>'+
 (!converted&&kind==='POD'?'<p>Record shortages or damage below before signing for the goods received.</p>':'')+
 '<table class="invoice-lines"><thead><tr><th>Description of goods</th>'+quantities.map(k=>'<th class="num">'+esc(labelFor(kind,k))+'</th>').join('')+'</tr></thead><tbody>'+fields.lines.map(line).join('')+'</tbody></table>'+
 (fields.total?'<div class="invoice-total"><span>Total</span><span>'+esc(fields.currency)+' '+esc(fields.total)+'</span></div>':'')+
 (fields.remarks||blanks.length?cell('remarks',fields.remarks||'__________________________________________________________________'):'')+invoiceSignatureHtml({seller:{name:kind==='POD'?fields.recipient:fields.issuer}},signature)+'</main></body></html>';
}
