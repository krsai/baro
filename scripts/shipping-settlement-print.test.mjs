import test from 'node:test';
import assert from 'node:assert/strict';
import {settlementPrintHtml,settlementTotals} from '../frontend/src/utils/shippingSettlementPrint.mjs';

test('issued settlement output escapes stored text and keeps currency totals separate',()=>{
 const s={version:1,number:'ST-000001',direction:'SALES',company:{name:'Issuer'},party:{name:'<script>alert(1)</script>'},jobNumber:'JOB-1',currencyCode:'USD',items:[{description:'Freight <img onerror=x>',quantity:'1',unitPrice:'10',amount:'10',currencyCode:'USD'},{description:'Handling',quantity:'1',unitPrice:'20',amount:'20',currencyCode:'VND'}]};
 const labels={statement:'Settlement',print:'Print',ar:'Sales',party:'Party',whole:'Whole Shipment',description:'Description',currency:'Currency',quantity:'Quantity',unit:'Unit',unitPrice:'Price',amount:'Amount'};
 const html=settlementPrintHtml(s,labels);
 assert.ok(html.includes('ST-000001'));assert.ok(html.includes('&lt;script&gt;'));assert.ok(html.includes('&lt;img'));
 assert.ok(!html.includes('<script>'));assert.ok(!html.includes('<img '));
 assert.deepEqual(settlementTotals(s).map(row=>[row.currencyCode,row.sales]),[['USD','10.0000'],['VND','20.0000']]);
 assert.throws(()=>settlementPrintHtml({...s,version:2},labels),/SHIPPING_INVALID/);
});
