import {discountLabels,ledgerCashAmount} from '../utils/ledgerEntryTotals.mjs';
import {serviceName,TRANSACTION_TEXT} from './OutsourcingServiceDialog';
import {currencySymbol} from '../constants/currencies';
import {invoiceDecimal} from '../utils/invoiceEditComparison.mjs';
import {invoiceUi} from '../constants/invoiceUi';
import {invoiceDocumentText} from '../constants/invoiceDocument';
import {generalInvoiceText} from '../constants/generalInvoice';
import {cashScheduleText} from '../constants/cashSchedule';
import {materialItemName,materialItemSpec,materialItemText} from '../constants/materialItems';
import {EXPENSE_REQUEST_TEXT} from '../constants/expenseRequest';
import {alpha} from '@mui/material/styles';
import {approvalEvidenceText,approvalLineEvidenceText,approvalExpenseDescription,approvalExpenseHeading,isAccountingName,approvalPresentationText} from '../utils/approvalPresentation.mjs';
import {ApprovalSection} from './ApprovalDialogLayout';
import {evidenceFileName} from '../utils/evidenceAttachments.mjs';
import {documentEvidence,documentEvidenceText} from '../utils/documentEvidence.mjs';
import React from 'react';
import {Box,Typography,Tooltip} from '@mui/material';
import {accountingCodeDescription} from '../utils/accountingCode.mjs';
import {evidenceReference} from '../utils/evidenceReference.mjs';
import {formatInvoiceMoney} from '../utils/invoiceItemGrid.mjs';
import {approvalReviewText} from '../constants/approvalReview';
import {ledgerFlowText} from '../constants/ledgerFlow';
import {ledgerEntryText} from '../constants/ledgerEntry';
import {freightJobEditorText} from '../constants/freightJobEditor';
import {shippingEditorText} from '../constants/shippingEditor';
import {routeScopeText} from '../constants/freightRouteScope';
import {freightText} from '../constants/freight';

const TEXT={
 ko:{title:'변경된 항목',field:'항목',code:'회계 코드',currency:'통화',same:'변경 없는 항목',hide:'접기',none:'변경된 항목이 없습니다.',item:'비용 항목',quantity:'수량',price:'단가',tax:'세율',fee:'은행 수수료',feeHelp:'은행에 지급하는 이체·처리 비용입니다.',writeoff:'대손 처리',writeoffHelp:'회수하지 못하는 채권을 손실로 처리하는 금액입니다. 은행에서 나가는 수수료와 다릅니다.'},
 en:{title:'Changed fields',field:'Field',code:'Accounting code',currency:'Currency',same:'Unchanged fields',hide:'Collapse',none:'No fields changed.',item:'Expense item',quantity:'Quantity',price:'Unit price',tax:'Tax rate',fee:'Bank fee',feeHelp:'Transfer or processing costs paid to the bank.',writeoff:'Write-off',writeoffHelp:'An uncollectible receivable recognized as a loss, rather than a bank charge.'},
 vi:{title:'Nội dung thay đổi',field:'Mục',code:'Mã kế toán',currency:'Tiền tệ',same:'Mục không thay đổi',hide:'Thu gọn',none:'Không có thay đổi.',item:'Khoản chi',quantity:'Số lượng',price:'Đơn giá',tax:'Thuế suất',fee:'Phí ngân hàng',feeHelp:'Chi phí chuyển tiền hoặc xử lý trả cho ngân hàng.',writeoff:'Xóa nợ',writeoffHelp:'Khoản phải thu không thể thu hồi được ghi nhận là tổn thất, không phải phí ngân hàng.'},
};
const canonical=value=>String(value??'').replace(/^(\d+)(?:\.(\d*?))?0*$/,(_all,whole,fraction)=>whole.replace(/^0+(?=\d)/,'')+(fraction?'.'+fraction:''));
const quantityText=value=>String(value??'').replace(/^-?\d+/,whole=>whole.replace(/\B(?=(\d{3})+(?!\d))/g,','));
const expenseSummary={
 ko:{total:'비용 항목 합계',count:'비용 항목 수',added:'추가',removed:'삭제'},
 en:{total:'Expense item total',count:'Expense item count',added:'Added',removed:'Removed'},
 vi:{total:'Tổng các khoản chi',count:'Số khoản chi',added:'Thêm',removed:'Xóa'},
};
const codeText=(code,language)=>[code?.code,accountingCodeDescription(code,language)].filter(Boolean).join(' · ')||'—';

export function approvalChangeRows({detail,languageCode}){
 const t=approvalReviewText[languageCode]||approvalReviewText.en,x=TEXT[languageCode]||TEXT.en,flow=ledgerFlowText[languageCode]||ledgerFlowText.en;
 const ledgerLabels=ledgerEntryText[languageCode]||ledgerEntryText.en;
 const rows=[];let group='',groupLabel='';
 const v=approvalPresentationText[languageCode]||approvalPresentationText.en;
 const add=(key,label,before,after,beforeKey=before,afterKey=after,help)=>{if((before==null||before==='')&&(after==null||after===''))return;rows.push({key,label,group,groupLabel:groupLabel||group,before:before??'—',after:after??'—',changed:String(beforeKey??'')!==String(afterKey??''),help});};
 if(detail.menu==='SHIPPING'){
  const before=detail.before?.shipping||{},after=detail.after?.shipping||{};
  const labels={...(freightText[languageCode]||freightText.en),...(freightJobEditorText[languageCode]||freightJobEditorText.en),...(shippingEditorText[languageCode]||shippingEditorText.en),...(routeScopeText[languageCode]||routeScopeText.en)};
  const flatten=(value,path=[],result=new Map())=>{if(value&&typeof value==='object'){for(const [key,item] of Object.entries(value)){if(/(?:Id|Version)$/.test(key)||key==='id')continue;flatten(item,[...path,key],result);}}else result.set(path.join('.'),{path,value});return result;};
  const oldFields=flatten({mode:before.mode,service:before.service,...before.data}),newFields=flatten({mode:after.mode,service:after.service,...after.data});
  for(const key of new Set([...oldFields.keys(),...newFields.keys()])){
   const field=newFields.get(key)||oldFields.get(key),label=field.path.map(part=>/^\d+$/.test(part)?String(Number(part)+1):labels[part]||x.field).join(' · ');
   const display=value=>typeof value==='boolean'?(value?'✓':'—'):labels[value]||String(value??'');
   add('shipping-'+key,label,display(oldFields.get(key)?.value),display(newFields.get(key)?.value));
  }
 }else if(detail.menu==='INVOICE'){
  const before=detail.before?.invoice?.snapshot||{},after=detail.after?.invoice?.snapshot||{};
  const ui=invoiceUi[languageCode]||invoiceUi.en,doc=invoiceDocumentText[languageCode]||invoiceDocumentText.en;
  const display=(value,field,currency)=>{
   if(value==null||value==='')return value;
   if(['billingPercentage','vatRate'].includes(field))return invoiceDecimal(value)+'%';
   if(field==='quantity')return quantityText(value);
   if(!['unitPrice','amount','basisAmount','billedAmount','adjustmentAmount'].includes(field))return value;
   const exact=invoiceDecimal(value),fraction=exact.split('.')[1]||'';
   const money=formatInvoiceMoney(exact,currency);
   if(money==='—')return [currency,value].filter(Boolean).join(' ');
   if(fraction.length<=(currency==='USD'?2:0))return money;
   return (exact.startsWith('-')?'-':'')+currencySymbol(currency)+quantityText(exact.replace(/^-/,''));
  };
  const bank=fields=>fields?.bankAccounts?.map(({snapshot:s})=>[s?.currencyCode,s?.bankName,s?.bankAddress,s?.accountNumber,s?.accountHolder,s?.swiftCode].filter(Boolean).join(' · ')).join('\n')||fields?.bank;
  add('invoice-bank',ui.bank,bank(before.fields),bank(after.fields));
  add('invoice-code',x.code,before.accounting?.code,after.accounting?.code);
  add('invoice-collection',(cashScheduleText[languageCode]||cashScheduleText.en).collection,before.fields?.expectedCollectionDate,after.fields?.expectedCollectionDate);
  for(const side of ['seller','buyer']){
   for(const field of ['name','address','taxId','contactName','phone','email','country']){
    add(side+field,doc[side]+' · '+ui[field],before.fields?.[side]?.[field],after.fields?.[side]?.[field]);
   }
  }
  for(const order of before.orders||[]){
   const next=after.orders?.find(row=>row.sourceOrderId===order.sourceOrderId);
   const adjustment=({ko:'금액 조정',vi:'Điều chỉnh',en:'Adjustment'})[languageCode]||'Adjustment';
   for(const [field,label] of [['billingPercentage',doc.billing],['adjustmentAmount',adjustment],['vatRate',x.tax],['basisAmount',doc.total],['billedAmount',ui.summary]]){
    add(order.sourceOrderId+field,order.sourceOrderNumber+' · '+label,display(order[field],field,order.currencyCode||before.currencyCode),display(next?.[field],field,next?.currencyCode||after.currencyCode),invoiceDecimal(order[field]),invoiceDecimal(next?.[field]));
   }
  }
  add('invoice-date',t.dateTransaction,before.fields?.date,after.fields?.date);
  add('invoice-notes',v.note,before.fields?.notes,after.fields?.notes);
  const oldLines=before.lines||[],newLines=after.lines||[],keys=[...new Set([oldLines,newLines].flatMap(lines=>lines.map((row,index)=>row.lineKey||row.key||String(index))))];
  keys.forEach((key,index)=>{
   const old=oldLines.find((row,i)=>(row.lineKey||row.key||String(i))===key),next=newLines.find((row,i)=>(row.lineKey||row.key||String(i))===key),start=rows.length;
   group='invoice-line-'+key;groupLabel=[next?.code||old?.code,next?.description||old?.description||next?.styleName||old?.styleName].filter(Boolean).join(' / ')||v.items+' '+(index+1);
   add(key+':code',x.code,old?.code,next?.code,old?.transactionCodeId,next?.transactionCodeId);
   for(const [field,label] of [['description',v.description],['unit',(generalInvoiceText[languageCode]||generalInvoiceText.en).unit],['quantity',x.quantity],['unitPrice',x.price],['vatRate',x.tax],['amount',t.amount],['remark',v.note]]){
    const compare=['quantity','unitPrice','vatRate','amount'].includes(field)?invoiceDecimal:value=>value;
    add(key+':'+field,label,display(old?.[field],field,old?.currencyCode||before.currencyCode),display(next?.[field],field,next?.currencyCode||after.currencyCode),compare(old?.[field]),compare(next?.[field]));
   }
   add(key+':currency',x.currency,old&&(old.currencyCode||before.currencyCode),next&&(next.currencyCode||after.currencyCode));
   const line=old||next;
   const context=[line.sourceOrderNumber||line.orderNumber,line.styleName,line.color,line.gender,line.size].filter(Boolean).join(' · ');
   for(let i=start;i<rows.length;i++)Object.assign(rows[i],{added:!old,removed:!next,context,lineNumber:index+1});
  });
  group='';groupLabel='';
  const totals=snapshot=>(snapshot.currencyTotals||[{currencyCode:snapshot.currencyCode,total:snapshot.total}]).map(row=>formatInvoiceMoney(String(row.total),row.currencyCode)).join(' / ');
  add('invoice-total',v.total,totals(before),totals(after));
 }else if(detail.menu==='BANK_LEDGER'){
  const before=detail.before?.entry||{},after=detail.after?.rows?.find(row=>row.entryKind==='BANK')||{},account=detail.before?.account||{},proposed=detail.before?.proposedAccount||account;
  const evidenceLabel=(documentEvidenceText[languageCode]||documentEvidenceText.en).title;
  const showEvidence=approvalEvidenceText;
  add('document-evidence',evidenceLabel,showEvidence(documentEvidence(before.ledgerDocument,before.evidenceType==='FILE'?[before]:[])),showEvidence(documentEvidence(detail.after||{},[])));
  const discountLabel=discountLabels[languageCode]||discountLabels.en;
  const documentRows=before.documentEntries?.filter(item=>item.documentPosition!=null&&!item.bankFeeParent)||[];
  const nextRows=(detail.after?.rows?.filter(item=>item.entryKind==='BANK')||[]).map(item=>({...item,...detail.before?.proposedRows?.find(row=>row.clientKey===item.clientKey),accountingCode:item.accountingCode}));
  const documentMode=documentRows.length>0||detail.after?.documentVersion===1,additionalRows=[];
  if(documentMode){
   for(let index=1;index<Math.max(documentRows.length,nextRows.length);index++){
    const old=documentRows[index],next=nextRows[index],start=rows.length;
    group=(languageCode==='ko'?'\uAC70\uB798':languageCode==='vi'?'Giao d\u1ECBch':'Transaction')+' '+(index+1);
    const oldCurrency=old?.account?.currencyCode||account.currencyCode,newAccount=detail.before?.proposedAccounts?.find(item=>item.accountId===next?.accountId),newCurrency=newAccount?.currency||oldCurrency;
    const key='document-row-'+index+'-';
    add(key+'date',t.dateTransaction,old?.transactionDate,next?.transactionDate);
    add(key+'account',t.account,old?.account?.bankName,newAccount?.name||old?.account?.bankName,old?.accountId,next?.accountId);
    add(key+'party',t.party,old?.counterpartyName,next?.counterparty?.name||next?.counterpartyName);
    add(key+'direction',t.direction,t[old?.direction],t[next?.direction],old?.direction,next?.direction);
    add(key+'code',x.code,codeText(old?.accountingCode,languageCode),codeText(next?.accountingCode,languageCode),old?.accountingCodeId,next?.accountingCodeId);
    add(key+'discount',discountLabel,formatInvoiceMoney(String(old?.discountAmount||0),oldCurrency),formatInvoiceMoney(String(next?.discountAmount||0),newCurrency));
    add(key+'amount',t.amount,old?formatInvoiceMoney(String(old.amount),oldCurrency):null,next?formatInvoiceMoney(String(ledgerCashAmount(next)),newCurrency):null,old?oldCurrency+':'+canonical(old.amount):'',next?newCurrency+':'+canonical(ledgerCashAmount(next)):'');
    for(const [field,label] of [['subtotal',ledgerLabels.subtotal],['vatRate',ledgerLabels.vatRate],['vatAmount',ledgerLabels.vatAmount]])if(old?.[field]!=null||next?.[field]!=null)add(key+field,label,old?.[field]==null?null:field==='vatRate'?old[field]+'%':formatInvoiceMoney(String(old[field]),oldCurrency),next?.[field]==null?null:field==='vatRate'?next[field]+'%':formatInvoiceMoney(String(next[field]),newCurrency),old?.[field]==null?'':oldCurrency+':'+canonical(old[field]),next?.[field]==null?'':newCurrency+':'+canonical(next[field]));
    add(key+'remark',v.note,old?.remark||old?.purpose,next?.remark||next?.purpose);
    add(key+'evidenceType',ledgerLabels.evidenceKind,ledgerLabels[old?.evidenceType]||old?.evidenceType,ledgerLabels[next?.evidenceType]||next?.evidenceType);
    add(key+'reference',t.reference,old?.evidenceType==='FILE'?null:old?.evidenceNumber,next?.evidenceType==='FILE'?null:next?.evidenceNumber);
    const allocations=(row,currency)=>(row?.expenseItems||row?.allocations?.filter(item=>item.expenseItemId)||[]).map(item=>[item.label||item.expenseItem?.description,formatInvoiceMoney(String(item.amount),currency),item.vatRate!=null?String(item.vatRate)+'%':null].filter(Boolean).join(' / ')).join('\n');
    if(allocations(old,oldCurrency)||allocations(next,newCurrency))add(key+'allocations',v.items,allocations(old,oldCurrency),allocations(next,newCurrency));
    if(old?.internalTransferAmount||next?.transferAmount)add(key+'transfer',flow.transferAmount,old?.internalTransferAmount==null?null:formatInvoiceMoney(String(old.internalTransferAmount),oldCurrency),next?.transferAmount==null?null:formatInvoiceMoney(String(next.transferAmount),next.transferCurrencyCode||newCurrency));
    const oldFees=(old?.bankFeeLinks||[]).map(link=>formatInvoiceMoney(String(link.fee.amount),oldCurrency)).join(' + '),newFees=(detail.after?.rows||[]).filter(row=>row.feeForClientKey&&row.feeForClientKey===next?.clientKey).map(row=>formatInvoiceMoney(String(row.amount),newCurrency)).join(' + ');
    if(oldFees||newFees)add(key+'fees',x.fee,oldFees,newFees);
    for(let i=start;i<rows.length;i++){rows[i].added=!old;rows[i].removed=!next;}
    additionalRows.push(...rows.splice(start));
   }
   group=(languageCode==='ko'?'\uAC70\uB798':languageCode==='vi'?'Giao d\u1ECBch':'Transaction')+' 1';
  }
  const currency=account.currencyCode,afterCurrency=proposed.currencyCode||currency;
  add('date',t.dateTransaction,before.transactionDate,after.transactionDate);
  add('account',t.account,[account.name,currency].filter(Boolean).join(' / '),[proposed.name,afterCurrency].filter(Boolean).join(' / '),before.accountId??account.id,after.accountId??account.id);
  add('party',t.party,before.counterpartyName,detail.before?.proposedCounterparty?.name||after.counterparty?.name,before.counterpartyOrgId?`PARTNER:${before.counterpartyOrgId}`:before.counterpartyEmployeeId?`EMPLOYEE:${before.counterpartyEmployeeId}`:before.counterpartyAccountId?`ACCOUNT:${before.counterpartyAccountId}`:before.counterpartyName,after.counterparty?`${after.counterparty.kind}:${after.counterparty.id}`:detail.before?.proposedCounterparty?.name);
  add('direction',t.direction,t[before.direction],t[after.direction],before.direction,after.direction);
  add('code',x.code,codeText(before.accountingCode,languageCode),codeText(after.accountingCode,languageCode),before.accountingCodeId,after.accountingCodeId);
  add('discount',discountLabel,formatInvoiceMoney(String(before.discountAmount||0),currency),formatInvoiceMoney(String(after.discountAmount||0),afterCurrency));
  add('amount',t.amount,formatInvoiceMoney(String(before.amount||0),currency),formatInvoiceMoney(String(ledgerCashAmount(after)||0),afterCurrency),currency+':'+canonical(before.amount),afterCurrency+':'+canonical(ledgerCashAmount(after)));
  if(before.subtotal!=null||after.subtotal!=null){const taxLabels=ledgerEntryText[languageCode]||ledgerEntryText.en;for(const [key,label] of [['subtotal',taxLabels.subtotal],['vatRate',taxLabels.vatRate],['vatAmount',taxLabels.vatAmount]])add(key,label,before[key]==null?null:key==='vatRate'?before[key]+'%':formatInvoiceMoney(String(before[key]),currency),after[key]==null?null:key==='vatRate'?after[key]+'%':formatInvoiceMoney(String(after[key]),afterCurrency),before[key]==null?'':canonical(before[key]),after[key]==null?'':canonical(after[key]));}
  add('purpose',v.note,before.remark||before.purpose,after.remark||after.purpose);
  add('reference',t.reference,evidenceFileName({path:evidenceReference(before.evidenceNumber)}),evidenceFileName({path:evidenceReference(after.evidenceNumber)}));
  add('evidenceType',ledgerLabels.evidenceKind,ledgerLabels[before.evidenceType]||before.evidenceType,ledgerLabels[after.evidenceType]||after.evidenceType,before.evidenceType,after.evidenceType);
  const oldTax=detail.before?.taxAllocations||[],newTax=after.expenseItems||[];
  const taxIds=[...new Set([...oldTax.map(item=>item.expenseItemId),...newTax.map(item=>item.itemId)])];
  taxIds.forEach((id,index)=>{const old=oldTax.find(item=>item.expenseItemId===id),next=newTax.find(item=>item.itemId===id);if(old?.subtotal==null&&next?.subtotal==null)return;
   const prefix=(old?.label||next?.label||`${x.item} ${old?.line||index+1}`)+' · ';
   for(const [key,label] of [['subtotal',ledgerLabels.subtotal],['vatRate',ledgerLabels.vatRate],['vatAmount',ledgerLabels.vatAmount]])add('allocation-'+id+key,prefix+label,old?.[key]==null?null:key==='vatRate'?old[key]+'%':formatInvoiceMoney(String(old[key]),currency),next?.[key]==null?null:key==='vatRate'?next[key]+'%':formatInvoiceMoney(String(next[key]),afterCurrency),old?.[key]==null?'':canonical(old[key]),next?.[key]==null?'':canonical(next[key]));
  });
  const children=(detail.after?.rows||[]).filter(row=>row.entryKind!=='BANK'&&(!row.parentClientKey||row.parentClientKey===after.clientKey));
  for(const [kind,key,label,help] of [['FEE','bankFee',x.fee,x.feeHelp],['WRITEOFF','writeOffAmount',x.writeoff,x.writeoffHelp]]){
   const next=children.filter(row=>row.entryKind===kind),old=before[key]||'0';
   if(Number(old)!==0||next.some(row=>Number(row.amount)!==0))add(key,label,formatInvoiceMoney(String(old),currency),next.length?next.map(row=>formatInvoiceMoney(String(row.amount),afterCurrency)).join(' + '):formatInvoiceMoney('0',afterCurrency),canonical(old),next.length===1?canonical(next[0].amount):next.length?next.map(row=>canonical(row.amount)).join('+'):'0',help);
  }
  const oldLinkedFees=(before.bankFeeLinks||[]).map(link=>link.fee),newLinkedFees=(detail.after?.rows||[]).filter(row=>row.feeForClientKey===after.clientKey);
  if(oldLinkedFees.length||newLinkedFees.length)add('linked-bank-fees',x.fee+' \u00b7 BNFE',oldLinkedFees.length?oldLinkedFees.map(row=>formatInvoiceMoney(String(row.amount),currency)).join(' + '):formatInvoiceMoney('0',currency),newLinkedFees.length?newLinkedFees.map(row=>formatInvoiceMoney(String(row.amount),afterCurrency)).join(' + '):formatInvoiceMoney('0',afterCurrency),oldLinkedFees.map(row=>canonical(row.amount)).join('+')||'0',newLinkedFees.map(row=>canonical(row.amount)).join('+')||'0');
  if(detail.before?.transfer||after.transferCurrencyCode)add('transfer',flow.transferAmount,detail.before?.transfer?formatInvoiceMoney(String(detail.before.transfer.amount),detail.before.transfer.currencyCode):'—',after.transferAmount?formatInvoiceMoney(String(after.transferAmount),after.transferCurrencyCode):'—');
  for(const [index,row] of (documentMode?[]:detail.after?.rows||[]).filter(row=>row.entryKind==='BANK'&&row!==after&&!row.feeForClientKey).entries()){
   const source=detail.before?.proposedRows?.find(item=>item.clientKey===row.clientKey)||row,cash=detail.before?.proposedAccounts?.find(item=>item.accountId===row.accountId)?.currency||afterCurrency;
   add('extra-'+index,`${t.CREATE} ${index+2}`,'—',[codeText(row.accountingCode,languageCode),source.counterparty?.name,formatInvoiceMoney(String(row.amount),cash)].filter(Boolean).join(' · '));
  }
  rows.push(...additionalRows);group='';
 }else if(detail.menu==='EXPENSE'){
  const before=detail.before?.document||{},after=detail.after?.document||{},oldItems=detail.before?.costs||before.items||[],newItems=detail.after?.costs||after.items||[];
  add('scheduled-date',(cashScheduleText[languageCode]||cashScheduleText.en).payment,before.scheduledPaymentDate,after.scheduledPaymentDate);
  add('date',t.dateTransaction,before.requestDate,after.requestDate);add('party',t.party,before.partner?.name||before.payeeEmployee?.name,after.partner?.name||after.payeeEmployee?.name,before.payeeEmployeeId?'E:'+before.payeeEmployeeId:before.partnerOrgId,after.payeeEmployeeId?'E:'+after.payeeEmployeeId:after.partnerOrgId);add('remark',v.note,before.remark,after.remark);
  const showEvidence=approvalEvidenceText;
  add('document-evidence',(documentEvidenceText[languageCode]||documentEvidenceText.en).title,showEvidence(documentEvidence(before,oldItems)),showEvidence(documentEvidence(after,newItems)));
  const summary=expenseSummary[languageCode]||expenseSummary.en;
  const totals=document=>[...(document.currencyTotals||[])].sort((a,b)=>a.currency.localeCompare(b.currency));
  const [beforeTotals,afterTotals]=[totals(before),totals(after)];
  const displayTotals=values=>values.map(row=>formatInvoiceMoney(String(row.amount),row.currency)).join(' / ');
  add('expense-total',summary.total,displayTotals(beforeTotals),displayTotals(afterTotals));
  add('expense-count',summary.count,String(oldItems.length),String(newItems.length));
  const used=new Set();
  const itemRows=(old,next,index)=>{const label='';group='expense-item-'+index;groupLabel=approvalExpenseHeading(old,next,languageCode);
   const firstField=rows.length;
   const description=approvalExpenseDescription(old,next);
   if((old?.description||description)&&!((!old||isAccountingName(old.description,old.transactionCode))&&(!next||isAccountingName(description,next.transactionCode))))add('description-'+index,v.description,old?.description,description);
   add('code-'+index,label+x.code,codeText(old?.transactionCode,languageCode),codeText(next?.transactionCode,languageCode),old?.transactionCodeId,next?.transactionCodeId);
   for(const [key,title] of [['quantity',x.quantity],['unitPrice',x.price],['vatRate',x.tax],['amount',t.amount]])add(key+index,label+title,old?key==='amount'||key==='unitPrice'?formatInvoiceMoney(String(old[key]||0),old.currency):key==='quantity'?quantityText(old[key]):old[key]:'—',next?key==='amount'||key==='unitPrice'?formatInvoiceMoney(String(next[key]||0),next.currency):key==='quantity'?quantityText(next[key]):next[key]:'—',old?old.currency+':'+canonical(old[key]):'',next?next.currency+':'+canonical(next[key]):'');
   const expenseLabels=EXPENSE_REQUEST_TEXT[languageCode]||EXPENSE_REQUEST_TEXT.en,detailLabels=TRANSACTION_TEXT[languageCode]||TRANSACTION_TEXT.en;
   add('unit'+index,expenseLabels.unit,old?.unit?serviceName(old.unit,languageCode):old?.unitId==null?'':String(old.unitId),next?.unit?serviceName(next.unit,languageCode):next?.unitId==null?'':String(next.unitId),old?.unitId,next?.unitId);
   const material=value=>value?.materialItemSnapshot?[materialItemName(value.materialItemSnapshot,languageCode),materialItemSpec(value.materialItemSnapshot)].filter(Boolean).join(' · '):value?.materialItemId?String(value.materialItemId):'';
   add('material'+index,(materialItemText[languageCode]||materialItemText.en).items,material(old),material(next),old?.materialItemId,next?.materialItemId);
   for(const key of new Set([...Object.keys(old?.details||{}),...Object.keys(next?.details||{})])){
    if(['evidenceFile','reference'].includes(key))continue;
    const value=(item)=>{const raw=item?.details?.[key];return raw==null?'':typeof raw==='object'?JSON.stringify(raw):String(raw);};
    add('detail-'+index+'-'+key,detailLabels[key]||key,value(old),value(next));
   }
   add('details'+index,label+t.reference,approvalLineEvidenceText(old,documentEvidence(before,oldItems)),approvalLineEvidenceText(next,documentEvidence(after,newItems)));
   for(let i=firstField;i<rows.length;i++){rows[i].added=!old;rows[i].removed=!next;}
  };
  oldItems.forEach((old,index)=>{const next=old.id==null?undefined:newItems.find(row=>!used.has(row)&&(row.itemId||row.id)===old.id);if(next)used.add(next);itemRows(old,next,index);});newItems.filter(row=>!used.has(row)).forEach((next,index)=>itemRows(null,next,oldItems.length+index));
 }
 return rows;
}
export default function ApprovalChanges({detail,languageCode,rows=approvalChangeRows({detail,languageCode})}){
 const x=TEXT[languageCode]||TEXT.en,v=approvalPresentationText[languageCode]||approvalPresentationText.en;
 const changed=rows.filter(row=>row.changed),unchanged=rows.filter(row=>!row.changed);
 const renderRow=row=>{
  const sides=!row.changed?['before']:row.added?['after']:row.removed?['before']:['before','after'];
  return <Box key={row.key} data-approval-field={row.key} sx={{py:.75,borderBottom:1,borderColor:'divider','&:last-child':{borderBottom:0}}}>
   <Typography variant="caption" sx={{fontWeight:600,overflowWrap:'anywhere'}}>{row.help?<Tooltip title={row.help}><span>{row.label}</span></Tooltip>:row.label}</Typography>
   {sides.map(side=><Box key={side} data-approval-comparison={side} data-changed={row.changed&&side==='after'||undefined} sx={{display:'grid',gridTemplateColumns:row.changed&&!row.added&&!row.removed?'72px minmax(0,1fr)':'minmax(0,1fr)',gap:1,px:1,py:.375,borderRadius:.5,bgcolor:theme=>row.changed&&side==='after'?alpha(theme.palette.error.main,.06):undefined}}>
    {row.changed&&!row.added&&!row.removed&&<Typography variant="caption" color="text.secondary">{v[side]}</Typography>}
    <Typography variant="body2" sx={{whiteSpace:'pre-wrap',overflowWrap:'anywhere',fontWeight:row.changed&&side==='after'?600:undefined,color:row.changed&&side==='after'?'error.main':'text.primary'}}>{row.changed&&side==='after'&&!row.added&&!row.removed?'→ ':''}<span>{row[side]??'—'}</span></Typography>
   </Box>)}
  </Box>;
 };
 const renderGroups=items=>[...items.reduce((groups,row)=>{const key=row.group||'';groups.set(key,[...(groups.get(key)||[]),row]);return groups;},new Map())].map(([name,fields])=><Box key={name} data-approval-group={name||'document'} data-testid={fields.every(row=>row.added)?'approval-added-fields':undefined} sx={{minWidth:0}}>
  {name&&<Typography variant="subtitle2" sx={{pt:1,pb:.25,overflowWrap:'anywhere'}}>{fields[0].groupLabel}{fields.every(row=>row.added)?' \u00b7 '+(expenseSummary[languageCode]||expenseSummary.en).added:fields.every(row=>row.removed)?' \u00b7 '+(expenseSummary[languageCode]||expenseSummary.en).removed:''}</Typography>}{fields.map(renderRow)}
 </Box>);
 return <Box data-testid="approval-changes"><ApprovalSection title={v.changes}>
  {changed.length?renderGroups(changed):<Typography variant="body2" color="text.secondary">{x.none}</Typography>}
  {unchanged.length>0&&<Box component="details" data-approval-unchanged sx={{mt:1}}><Typography component="summary" variant="body2" sx={{cursor:'pointer',color:'text.secondary',py:.5}}>{v.unchanged} ({unchanged.length})</Typography>{renderGroups(unchanged)}</Box>}
 </ApprovalSection></Box>;
}
