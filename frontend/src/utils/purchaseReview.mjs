import {shippingChargeGross,shippingChargeTotals} from './shippingChargeTotals.mjs';
import {seaScopeRange} from './shippingRoute.mjs';

export const fields=['description','currencyCode','quantity','quantityUnit','unitPrice','vatRate'];
export function stageCheck(context,stage,partyId){
 const partners=context.partners?.[stage]||[];
 const plan=context.services?.[stage];
 if(plan?.scope==='NOT_OUR_SCOPE')return 'outside';
 const index=['pickup','originHandling','mainCarriage','destinationHandling','delivery'].indexOf(stage);
 const [left,right]=seaScopeRange({...context,startPoint:context.start,endPoint:context.end});
 if(index<0||left==null||right==null)return 'unknown';
 if(index<left||index>right||([1,3].includes(index)&&(context.mode==='ROAD'||context.service==='EXPRESS')))return 'outside';
 if(plan?.scope==='UNCONFIRMED'||plan?.settlement==='EXCLUDED')return 'unknown';
 if(!partners.length)return 'missing';
 return partners.includes(partyId)?'match':'other';
}
export function proposedRow(row,allowed,payments=[]){
 const conflict=(row.vatCurrency&&row.vatCurrency!==row.currencyCode)||
  (payments.length&&!payments.some(p=>p.currencyCode===row.currencyCode))||
  (row.rate&&Number(row.rate)!==1&&row.priceCurrency===row.currencyCode);
 const currencyCode=!conflict&&allowed.includes(row.currencyCode)?row.currencyCode:'';
 const decimal=v=>/^\d{1,20}(\.\d{1,4})?$/.test(v)?v:'';
 return {description:row.description,quantity:decimal(row.quantity),quantityUnit:row.quantityUnit.slice(0,80),
  currencyCode,unitPrice:currencyCode&&row.priceCurrency===currencyCode?decimal(row.unitPrice):'',
  vatRate:/^\d{1,3}(\.\d{1,2})?$/.test(row.vatRate)?row.vatRate:''};
}
export function payable(lines){
 try{
  if(lines.some(l=>!l.amount||!l.currencyCode||l.vatRate===''))return [];
  return shippingChargeTotals(lines.map(l=>({...l,amount:shippingChargeGross(l),direction:'PURCHASE'}))).map(l=>({currencyCode:l.currencyCode,total:l.purchase}));
 }catch{return [];}
}
export function samePayments(expected,payments){
 return !!expected.length&&expected.length===payments.length&&expected.every(e=>payments.some(p=>p.currencyCode===e.currencyCode&&/^\d{1,24}(\.\d{1,4})?$/.test(p.total)&&p.total.split('.')[0].replace(/^0+(?=\d)/,'')+'.'+(p.total.split('.')[1]||'').padEnd(4,'0')===e.total));
}
export const fingerprint=edit=>JSON.stringify([edit.partyId,edit.chargeDate,edit.remark,edit.entryLines,edit.evidenceFiles,edit.purchaseReview?.number,edit.purchaseReview?.payments]);
export const reviewReady=edit=>!edit?.purchaseReview||!!edit.purchaseReview.confirmed&&edit.purchaseReview.stamp===fingerprint(edit);
