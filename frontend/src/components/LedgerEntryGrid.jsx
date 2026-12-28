import {discountLabels} from '../utils/ledgerEntryTotals.mjs';
import NumericTextField from './NumericTextField';
import {reviewRowStyles} from '../theme/tableLayout';
import {allowsCodeNoEvidence,noEvidenceText} from '../utils/ledgerNoEvidence.mjs';
import {TableActionsCell} from './TableActions';
import {getRowActionsLabel} from '../constants/rowActions';
import Dialog from './AppDialog';
import MaterialItemPicker from './MaterialItemPicker';
import {materialItemName,materialItemSpec} from '../constants/materialItems';
import {accountingAlertText} from '../constants/accountingAlerts';
import {ledgerVatEnabled,editExpenseTax,splitExpenseGross} from '../utils/ledgerVat.mjs';
import {accountingCompactText} from '../constants/accountingCompact';
import {evidenceReference,validEvidencePath} from '../utils/evidenceReference.mjs';
import {ledgerExpenseRows,changeLedgerExpenseItem,ledgerRowNeedsReview} from '../utils/ledgerExpenseRows.mjs';
import {documentInputKeyDown} from '../utils/documentKeyboard.mjs';
import ExpenseLookupField from './ExpenseLookupField';
import AddActionButton from './AddActionButton';
import {expensePaymentText,paymentStageLabel} from '../constants/expensePaymentSchedule';
import {allocateScheduledPayment} from '../utils/expensePaymentSchedule.mjs';
import {formatCurrency} from '../utils/currencyFormat';
import {formatEditableDecimal} from '../utils/editableDecimal.mjs';
import ReadOnlyField from './ReadOnlyField';
import AccountingCodeField from './AccountingCodeField';
import LedgerFlowField from './LedgerFlowField';
import {ledgerFlowText} from '../constants/ledgerFlow';
import {ledgerIsExchangeCode,ledgerTransferCurrency,ledgerTransferRate,ledgerFlowPreservesEvidence} from '../utils/ledgerFlow.mjs';
import {changeApprovalText} from '../constants/changeApprovals';
import {ACCOUNTING_CODE_TEXT} from '../constants/accountingCode';
import DeleteActionButton from './DeleteActionButton';
import DecimalAmountField from './DecimalAmountField';
import {accountingCodeDescription} from '../utils/accountingCode.mjs';
import React,{useEffect,useState} from 'react';
import {ListSubheader,Checkbox,Button,DialogTitle,DialogContent,DialogActions,Box,Tooltip,MenuItem,Stack,Table,TableBody,TableCell,TableContainer,TableHead,TableRow,TextField,Typography} from '@mui/material';

import CustomDatePicker from './CustomDatePicker';
import LedgerDocumentPicker from './LedgerDocumentPicker';
import {bankLedgerMessages} from '../constants/bankLedgerMessages';
import {ledgerEvidenceText} from '../constants/ledgerEvidence';
import {ledgerEntryText} from '../constants/ledgerEntry';
import {ledgerWorkspaceText} from '../constants/ledgerWorkspace';
const today=()=>new Date().toLocaleDateString('sv-SE',{timeZone:'Asia/Ho_Chi_Minh'});
const hasInstallments=row=>row.entryKind==='BANK'&&row.evidenceType==='EXPENSE'&&row.document?.paymentSchedule?.length>0;
// Keep the schedule next to the amount without reserving a column on ordinary documents.
const standardWidths=[128,128,92,140,224,72,124,124,124];
const scheduledWidths=[120,120,92,132,190,212,68,114,114,114];
const truncate={overflow:'hidden',whiteSpace:'nowrap',textOverflow:'ellipsis',minWidth:0};

function installmentId(row){
 const items=row.expenseItems||[];
 if(row.paymentScheduleId)return row.paymentScheduleId;
 if(items.length===1&&!row.document.paymentSchedule.some(s=>s.expenseItemId===items[0].itemId))return 'single:'+items[0].itemId;
 return '';
}

function InstallmentSelect({row,rows,code,languageCode,locked,mutate,editing}){
 const [pending,setPending]=useState(null);
 const t=expensePaymentText[languageCode]||expensePaymentText.en;
 const {document}=row;
 const current=installmentId(row);
 const selected=pending??(current?[current]:[]);
 const taken=new Set(rows.filter(other=>other!==row&&other.evidenceType==='EXPENSE'&&other.document?.id===document.id&&other.document.paymentSchedule?.length).map(installmentId));
 const money=value=>formatCurrency(value,{currencyCode:code,languageCode});
 const options=[
  ...document.items.filter(item=>!document.paymentSchedule.some(s=>s.expenseItemId===item.id)).map(item=>({
   id:'single:'+item.id,item,remaining:item.remaining,label:'#'+item.line+' / '+t.single+' / '+money(item.remaining)
  })),
  ...document.paymentSchedule.map(schedule=>{
   const item=document.items.find(cost=>cost.id===schedule.expenseItemId);
   return {id:schedule.id,item,schedule,remaining:schedule.remaining,label:'#'+item?.line+' / '+paymentStageLabel(schedule.label,t)+' / '+schedule.scheduledDate+' / '+t.remaining+' '+formatCurrency(schedule.remaining,{currencyCode:schedule.currency,languageCode})};
  })
 ];
 const close=event=>{
  setPending(null);
  if(!pending||locked||event?.key==='Escape'||(selected.length===1&&selected[0]===current))return;
  // Keep the original key (and its fees) on the retained installment.
  const ids=selected.includes(current)?[current,...selected.filter(id=>id!==current)]:selected;
  const payments=(ids.length?ids:['']).map((id,index)=>{
   if(id===current)return row;
   const option=options.find(o=>o.id===id);
   const item=option?.item;
   const allocation=option&&!option.schedule
    ?{paymentScheduleId:'',amount:item.remaining,expenseItems:[{itemId:item.id,amount:item.remaining,label:item.description,accountingCode:item.accountingCode}]}
    :allocateScheduledPayment(document,option?.schedule);
   return {...row,...allocation,discountAmount:undefined,clientKey:index?crypto.randomUUID():row.clientKey,
    accountingCodeId:item?.accountingCode?.id??row.accountingCodeId,
    subtotal:undefined,vatRate:undefined,vatAmount:undefined,
    materialItemId:item?.materialItemId??null,materialItemSnapshot:item?.materialItemSnapshot??null};
  });
  mutate(previous=>previous.flatMap(source=>source.clientKey===row.clientKey?payments:[source]));
 };
 const stage=schedule=>schedule?paymentStageLabel(schedule.label,t):t.single;
 const summary=ids=>{
  const option=options.find(o=>o.id===ids[0]);
  if(!option)return <Box component="span" sx={{color:'text.secondary'}}>{t.select}</Box>;
  return <Box component="span" title={option.label} sx={{display:'flex',alignItems:'center',gap:.75,minWidth:0,fontVariantNumeric:'tabular-nums'}}>
   <Box component="span" sx={{flexShrink:0,px:.6,borderRadius:1,bgcolor:'action.selected',color:locked?'inherit':'primary.main',fontSize:'0.8rem',fontWeight:700}}>#{option.item?.line}</Box>
   <Box component="span" sx={{...truncate,fontWeight:600}}>{stage(option.schedule)}</Box>
   <Box component="span" sx={{ml:'auto',flexShrink:0,color:locked?'inherit':'text.secondary',fontSize:'0.8rem'}}>
    {ids.length>1?'+'+(ids.length-1):option.schedule?.scheduledDate?.slice(5).replace('-','/')}
   </Box>
  </Box>;
 };
 return <TextField select fullWidth size="small" value={selected} disabled={locked}
  data-ledger-installment
  SelectProps={{multiple:true,displayEmpty:true,onClose:close,renderValue:summary,
   inputProps:{'aria-label':t.select},MenuProps:{slotProps:{paper:{sx:{width:460,maxWidth:'calc(100vw - 32px)'}}}}}}
  onChange={event=>setPending(event.target.value)}>
  <ListSubheader sx={{display:'flex',justifyContent:'space-between',alignItems:'center',px:1.5,lineHeight:'32px',typography:'caption',py:1,fontWeight:600,borderBottom:1,borderColor:'divider'}}>
   <span>{t.select}</span><span>{t.remaining}</span>
  </ListSubheader>
  {options.map(({id,item,label,remaining,schedule})=>{
   const checked=selected.includes(id);
   const disabled=!checked&&(!item||Number(remaining)<=0||taken.has(id)||(schedule&&schedule.currency!==code)||selected.length>=(editing?1:51-rows.length));
   return <MenuItem key={id} value={id} disabled={disabled} aria-label={label} title={label}
    sx={{display:'grid',gridTemplateColumns:'24px 3ch minmax(0,1fr) auto auto',alignItems:'center',
     gap:{xs:.5,sm:1.25},px:{xs:1,sm:1.5},fontVariantNumeric:'tabular-nums',fontSize:{xs:'0.8rem',sm:'0.875rem'}}}>
    <Checkbox checked={checked} size="small" tabIndex={-1} disableRipple sx={{p:0}}/>
    <Box component="span" sx={{color:'text.secondary'}}>#{item?.line}</Box>
    <Box component="span" sx={{...truncate,fontWeight:600}}>{stage(schedule)}</Box>
    <Box component="span" sx={{color:'text.secondary'}}>{schedule?.scheduledDate}</Box>
    <Box component="span" sx={{textAlign:'right',minWidth:{xs:'10ch',sm:'14ch'},fontWeight:600}}>
     {formatCurrency(remaining,{currencyCode:schedule?.currency||code,languageCode})}
    </Box>
   </MenuItem>;
  })}
 </TextField>;
}

export default function LedgerEntryGrid({reviewItemId,editingEntryId,documentEvidence=false,defaultVatRate,errorRow,errorMessage,rows,accounts,codes,parties=[],languageCode,orgId,locked,headerFields=false,documentRemark=false,onAddRow,edit,resetEvidence,selectDocument,addChild,mutate,onAddFee,onExpenseCodeChange,onAccountingCodeSelect,expenseCodeRevision=0}){
 const t=bankLedgerMessages[languageCode]||bankLedgerMessages.en,e=ledgerEvidenceText[languageCode]||ledgerEvidenceText.en,w=ledgerWorkspaceText[languageCode]||ledgerWorkspaceText.en,l=ledgerEntryText[languageCode]||ledgerEntryText.en;
 const [evidenceKey,setEvidenceKey]=useState(null);
 const discountLabel=discountLabels[languageCode]||discountLabels.en;
 const showInstallments=rows.some(hasInstallments);
 const installmentText=expensePaymentText[languageCode]||expensePaymentText.en;
 const widths=[28,...(headerFields?[]:[144]),...(showInstallments?scheduledWidths:standardWidths),
  ...(documentRemark?[]:[142]),...(documentEvidence?[]:[158]),onAddRow?72:32];
 const columnCount=widths.length;
 const minWidth=showInstallments?widths.reduce((sum,width)=>sum+width,0)
  :(headerFields?1420:1564)+(documentRemark?0:142)-(documentEvidence?158:0);
 const evidenceRow=rows.find(row=>row.clientKey===evidenceKey);
 const flowText=ledgerFlowText[languageCode]||ledgerFlowText.en;
 const compact=accountingCompactText[languageCode]||accountingCompactText.en;
 const c=ACCOUNTING_CODE_TEXT[languageCode]||ACCOUNTING_CODE_TEXT.en;
 const displayRows=ledgerExpenseRows(rows.filter(row=>!row.feeForClientKey&&row.entryKind!=='FEE'));
 const noEvidenceLabels=noEvidenceText[languageCode]||noEvidenceText.en;
 const feeCode=codes.find(code=>code.code==='BNFE');
 return <><TableContainer data-document-keyboard onKeyDown={documentInputKeyDown}><Table data-table-kind="entry" size="small" sx={{minWidth,tableLayout:'fixed','& th':{px:.5,whiteSpace:'nowrap'},'& td .MuiSelect-select':{overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'},'& td button':{maxWidth:'100%'},'& .MuiFormControl-root':{minWidth:0}}}><colgroup>{widths.map((width,index)=><col key={index} style={width?{width}:undefined}/>)}</colgroup><TableHead><TableRow>{['#',...(headerFields?[]:[t.transactionDate]),flowText.from,flowText.to,c.code,l.codeDescription,...(showInstallments?[installmentText.select]:[]),l.subtotal,l.vatRate,l.vatAmount,discountLabel,l.FEE,...(documentRemark?[]:[l.remark]),...(documentEvidence?[]:[compact.evidence]),getRowActionsLabel(languageCode)].map((label,index)=><TableCell key={index} align={index===0||[l.subtotal,l.vatRate,l.vatAmount,discountLabel,l.FEE].includes(label)?'right':'left'}><Box component="span" title={label||undefined} sx={{display:'block',minWidth:0,overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}}>{label}</Box></TableCell>)}</TableRow></TableHead><TableBody>
 {displayRows.map(({row,item},displayIndex)=>{const index=rows.indexOf(row);
 const allFees=rows.filter(fee=>fee.feeForClientKey===row.clientKey||fee.parentClientKey===row.clientKey&&fee.entryKind==='FEE');
 const first=displayRows.findIndex(view=>view.row===row)===displayIndex;
 // Preserve older included fees and multi-fee snapshots in their original detail rows.
 const legacyFees=allFees.length>1||allFees[0]?.entryKind==='FEE';
 const fees=first&&legacyFees?allFees:[];
 const fee=first&&!legacyFees?allFees[0]:null;
 const canFee=first&&!legacyFees&&row.entryKind==='BANK'&&!['ADJUSTMENT','BANK_FEE'].includes(row.evidenceType);
 const changeFee=amount=>{
  if(!fee){if(amount)onAddFee?.(row,amount);return;}
  if(amount)edit(fee.clientKey,{amount});
  else mutate(current=>current.filter(item=>item.clientKey!==fee.clientKey));
 };
 const canDiscount=first&&row.entryKind==='BANK'&&['INVOICE','EXPENSE'].includes(row.evidenceType)&&row.counterparty?.kind!=='ACCOUNT';

 const isBank=row.entryKind==='BANK',parent=isBank?row:rows.find(r=>r.clientKey===row.parentClientKey),account=accounts.find(a=>a.id===parent?.accountId),code=account?.currencyCode||row.document?.currencyCode,key=row.clientKey;
 const taxItem=item||(row.evidenceType==='EXPENSE'&&row.expenseItems?.length===1?row.expenseItems[0]:null);
 const invoiceTaxLocked=row.evidenceType==='INVOICE'&&!!row.document?.accountingCodeId;
 const sourceTax=row.document?.items?.find(cost=>cost.id===taxItem?.itemId);
 const inheritedTax=taxItem&&sourceTax?.vatRate!=null?splitExpenseGross(taxItem.amount,sourceTax.vatRate,code):null;
 const itemCode=taxItem?.accountingCode||sourceTax?.accountingCode||codes.find(code=>code.id===taxItem?.accountingCodeId);
 const taxCode=itemCode||(!taxItem?codes.find(code=>code.id===row.accountingCodeId):null),taxSubject=taxItem?{...taxItem,...(taxItem.vatRate==null?inheritedTax||{}:{})}:row;
 const vatEnabled=locked&&(taxSubject.vatRate!=null||taxSubject.vatAmount!=null)?true:ledgerVatEnabled(taxCode);
 const canNoEvidence=allowsCodeNoEvidence(codes.find(option=>option.id===row.accountingCodeId),row.counterparty);
 const canTax=isBank&&!['ADJUSTMENT','BANK_FEE'].includes(row.evidenceType)&&!(row.evidenceType==='INVOICE'&&/^0+(\.0+)?$/.test(String(row.amount))&&rows.some(child=>child.parentClientKey===row.clientKey&&child.entryKind==='WRITEOFF'));
 const changeTax=patch=>{if(!taxItem){edit(key,patch);return;}const next=editExpenseTax(taxSubject,patch,taxCode,code,sourceTax?.vatRate??defaultVatRate),changed=changeLedgerExpenseItem(row,taxItem.itemId,next.amount,rows.filter(child=>child.parentClientKey===row.clientKey&&child.entryKind==='FEE').map(child=>child.amount));edit(key,{...changed,expenseItems:changed.expenseItems.map(cost=>cost.itemId===taxItem.itemId?{...cost,...next}:cost)});};
 const amountLabel=isBank&&row.evidenceType==='ADJUSTMENT'?w.adjustAmount:t.amount;
 const selectedMaterial=taxItem?.materialItemSnapshot||row.document?.items?.find(cost=>cost.id===taxItem?.itemId)?.materialItemSnapshot||row.materialItemSnapshot;
 const transferCurrency=isBank?ledgerTransferCurrency(row,accounts,parties):null,isFx=ledgerIsExchangeCode(codes.find(c=>c.id===row.accountingCodeId))&&transferCurrency&&transferCurrency!==code;
 return <React.Fragment key={key+(item?.allocationId||item?.itemId||'')}><TableRow data-review-highlight={ledgerRowNeedsReview(row,item,reviewItemId,first?allFees:[])||undefined} data-ledger-entry-row={index} data-entry-kind={row.entryKind} data-row-error={errorRow===key?'true':undefined} sx={{'&[data-review-highlight]':reviewRowStyles,'& td':{verticalAlign:'middle',py:.75,px:.5},...(!isBank?{bgcolor:'action.hover'}:{}),...(errorRow===key?{outline:'2px solid',outlineColor:'error.main',outlineOffset:-2}:{})}}>
 <TableCell align="right">{displayIndex+1}</TableCell>
 {!headerFields&&<TableCell>{isBank?<CustomDatePicker enableAccessibleFieldDOMStructure={false} slotProps={{textField:{fullWidth:true,inputProps:{'aria-label':t.transactionDate},sx:{minWidth:0}}}} value={row.transactionDate} minDate={account?.openingDate} maxDate={today()} adapterLocale={languageCode} disabled={locked} onChange={(date,context)=>{if(date?.isValid()&&!context?.validationError)edit(key,{transactionDate:date.format('YYYY-MM-DD')});}}/>:<Typography variant="caption">{parent?.transactionDate}</Typography>}</TableCell>}
 {['from','to'].map(side=><TableCell key={side}>{isBank?<LedgerFlowField showSearchIcon={false} side={side} row={row} account={account} accounts={accounts} codes={codes} options={parties} languageCode={languageCode} disabled={locked} onChange={patch=>{const internal=patch.counterparty?.kind==='ACCOUNT',incompatible=row.evidenceType==='INVOICE'&&patch.direction!=='IN'||row.evidenceType==='EXPENSE'&&patch.direction!=='OUT';if(!internal&&!incompatible&&ledgerFlowPreservesEvidence(row,patch,accounts))edit(key,patch);else resetEvidence(key,{...patch,...(internal?{evidenceType:'FILE'}:incompatible?{evidenceType:patch.direction==='IN'?'INVOICE':'EXPENSE'}:{})},true);}}/>:<Typography variant="caption">{side==='from'?l[row.entryKind]:parent?.counterparty?.name||'—'}</Typography>}</TableCell>)}
 <TableCell><Stack spacing={.75}><Box sx={{minHeight:isFx?'calc(var(--ui-control-height, 36px) * 2 + 6px)':'var(--ui-control-height, 36px)',display:'flex',alignItems:'center'}}>{taxItem?(onExpenseCodeChange?<AccountingCodeField key={taxItem.itemId} resetKey={expenseCodeRevision} requireMaterialSelection={!selectedMaterial?.variantId} showSearchIcon={false} direction="OUT" hideLabel codes={codes} value={taxItem.accountingCode?.id||row.accountingCodeId} valueObject={taxItem.accountingCode} languageCode={languageCode} disabled={locked} onSelect={selected=>{if(selected?.id&&(selected.id!==taxItem.accountingCode?.id||selected.base?.materialSettings?.enabled))onExpenseCodeChange(taxItem.itemId,selected.id);}}/>:<ReadOnlyField hideLabel label={c.code} value={itemCode?.code||''}/>):row.evidenceType==='BANK_FEE'?<ReadOnlyField hideLabel label={c.code} value={codes.find(code=>code.id===row.accountingCodeId)?.code||feeCode?.code||''}/>:<AccountingCodeField resetKey={expenseCodeRevision} requireMaterialSelection={!selectedMaterial?.variantId} showSearchIcon={false} direction={isBank?row.direction:'OUT'} hideLabel codes={codes} value={row.accountingCodeId} languageCode={languageCode} disabled={locked||invoiceTaxLocked} onSelect={selected=>onAccountingCodeSelect?onAccountingCodeSelect(row,selected):edit(key,{accountingCodeId:selected?.id||'',materialItemId:null,materialItemSnapshot:null})}/>}</Box>{fees.map(fee=><ReadOnlyField key={fee.clientKey} hideLabel label={c.code+' · '+l.bankFeeLabel} value={feeCode?.code||codes.find(code=>code.id===fee.accountingCodeId)?.code||''}/> )}</Stack></TableCell>
 <TableCell><Stack spacing={.75}><Box sx={{minHeight:isFx?'calc(var(--ui-control-height, 36px) * 2 + 6px)':'var(--ui-control-height, 36px)',display:'flex',alignItems:'center'}}><ReadOnlyField hideLabel label={l.codeDescription} value={[accountingCodeDescription(taxItem?itemCode:codes.find(option=>option.id===row.accountingCodeId),languageCode),materialItemName(selectedMaterial,languageCode),materialItemSpec(selectedMaterial)].filter(Boolean).join(' / ')} title={accountingCodeDescription(taxItem?itemCode:codes.find(option=>option.id===row.accountingCodeId),languageCode)} sx={{"& input":{textOverflow:"ellipsis"}}}/></Box>{isBank&&!taxItem&&!['ADJUSTMENT','BANK_FEE','OPENING','PAYROLL'].includes(row.evidenceType)&&(canNoEvidence||row.evidenceType==='NONE')&&<Stack spacing={.5}><Button size="small" disabled={locked} onClick={()=>resetEvidence(key,{evidenceType:row.evidenceType==='NONE'?(row.direction==='IN'?'INVOICE':'EXPENSE'):'NONE',counterparty:row.counterparty,evidenceNumber:''})}>{row.evidenceType==='NONE'?noEvidenceLabels.cancel:noEvidenceLabels.select}</Button>{row.evidenceType==='NONE'&&<TextField size="small" required label={noEvidenceLabels.reason} value={row.evidenceNumber||''} disabled={locked} inputProps={{maxLength:500}} onChange={event=>edit(key,{evidenceNumber:event.target.value})}/>}</Stack>}{fees.map(fee=><ReadOnlyField key={fee.clientKey} hideLabel label={l.codeDescription+' · '+l.bankFeeLabel} value={accountingCodeDescription(feeCode||codes.find(code=>code.id===fee.accountingCodeId),languageCode)}/> )}</Stack></TableCell>
 {showInstallments&&<TableCell>{first&&hasInstallments(row)&&<InstallmentSelect row={row} rows={rows} code={code} languageCode={languageCode} locked={locked} editing={Boolean(editingEntryId)} mutate={mutate}/>}</TableCell>}
 <TableCell align="right"><Stack spacing={.75}>{(isFx&&row.amountCurrency===transferCurrency?[true,false]:isFx?[false,true]:[false]).map(other=><Stack key={String(other)} direction="row" spacing={.5} alignItems="center">{!isFx?<ReadOnlyField hideLabel label={l.amountCurrency} value={code||'\u2014'} sx={{width:58,flexShrink:0}}/>:<TextField select size="small" value={other?transferCurrency:code||''} disabled={locked||!isFx} slotProps={{select:{inputProps:{'aria-label':l.amountCurrency}}}} sx={{width:78,flexShrink:0}} onChange={ev=>edit(key,{amountCurrency:ev.target.value})}>{[...new Set([code,transferCurrency].filter(Boolean))].map(currency=><MenuItem key={currency} value={currency}>{currency}</MenuItem>)}</TextField>}<DecimalAmountField fullWidth size="small" value={other?row.transferAmount||'':canTax?taxSubject.subtotal??taxSubject.amount:taxSubject.amount} disabled={locked} onValueChange={amount=>other?edit(key,{transferAmount:amount}):canTax?changeTax({subtotal:amount}):edit(key,{amount})} inputProps={{'aria-label':other?flowText.transferAmount+' '+transferCurrency:amountLabel,maxLength:33,style:{textAlign:'right'}}}/></Stack>)}{fees.map(fee=><Stack key={fee.clientKey} data-ledger-inline-fee={fee.clientKey} direction="row" spacing={.5} alignItems="center"><Box sx={{width:isFx?78:58,flexShrink:0}}/><DecimalAmountField currencyCode={code} fullWidth size="small" value={fee.amount} disabled={locked} inputProps={{'aria-label':t.amount+' · '+l.bankFeeLabel,maxLength:33,style:{textAlign:'right'}}} onValueChange={amount=>edit(fee.clientKey,{amount})}/></Stack>)}
</Stack></TableCell>
 <TableCell align="right">{canTax?<NumericTextField fullWidth size="small" value={vatEnabled?taxSubject.vatRate??'':'0'} placeholder={vatEnabled?'\u2014':undefined} title={vatEnabled&&taxSubject.vatRate==null?l.vatUnsplit:undefined} disabled={locked} slotProps={{htmlInput:{'aria-label':l.vatRate,inputMode:'decimal',readOnly:invoiceTaxLocked||!vatEnabled,tabIndex:!invoiceTaxLocked&&vatEnabled?0:-1}}} onChange={event=>{if(/^\d{0,3}(\.\d{0,2})?$/.test(event.target.value))changeTax({vatRate:event.target.value});}}/>:<ReadOnlyField numeric hideLabel label={l.vatRate} value="0"/>}</TableCell>
 <TableCell align="right"> {canTax&&taxItem&&vatEnabled&&!locked?
 <DecimalAmountField fullWidth size="small" currencyCode={code} value={taxSubject.vatAmount??''} onValueChange={vatAmount=>changeTax({vatAmount})} inputProps={{'aria-label':l.vatAmount,maxLength:33,style:{textAlign:'right'}}}/>:
 <ReadOnlyField numeric hideLabel label={l.vatAmount} value={canTax&&vatEnabled?taxSubject.vatAmount==null?'—':formatEditableDecimal(taxSubject.vatAmount):'0'} sx={{'& input':{textAlign:'right'}}}/>}</TableCell>
 <TableCell align="right">{canDiscount&&<DecimalAmountField decimalScale={code==='USD'?2:0} fullWidth size="small" currencyCode={code}
 value={locked&&Number(row.discountAmount)===0?'':row.discountAmount??''} disabled={locked}
 inputProps={{'aria-label':discountLabel,maxLength:33,style:{textAlign:'right'}}}
 onValueChange={amount=>edit(key,{discountAmount:amount||undefined})}/>}</TableCell>
 <TableCell align="right">{canFee&&<Box data-ledger-inline-fee={fee?.clientKey||''} title={[feeCode?.code,accountingCodeDescription(feeCode,languageCode)].filter(Boolean).join(' · ')}>
 <DecimalAmountField decimalScale={code==='USD'?2:0} fullWidth size="small" currencyCode={code} value={fee?.amount??''} disabled={locked||!onAddFee}
 inputProps={{'aria-label':l.bankFeeLabel,maxLength:33,style:{textAlign:'right'}}} onValueChange={changeFee}/>
 </Box>}</TableCell>
 {!documentRemark&&<TableCell><TextField fullWidth size="small" required={isBank||row.entryKind==='WRITEOFF'} value={row.purpose} disabled={locked} inputProps={{'aria-label':!isBank?(row.entryKind==='FEE'?l.feeReason:l.lossReason):row.evidenceType==='ADJUSTMENT'?w.adjustReason:l.remark,maxLength:1000}} onChange={ev=>edit(key,{purpose:ev.target.value})}/></TableCell>}
 {!documentEvidence&&<TableCell>{isBank&&row.evidenceType==='ADJUSTMENT'?<ReadOnlyField hideLabel label={l.evidenceKind} value={l.ADJUSTMENT||w.adjustAmount}/>:isBank&&row.evidenceType==='BANK_FEE'?<ReadOnlyField hideLabel label={l.evidenceKind} value="—"/>:isBank&&row.counterparty?.kind==='ACCOUNT'?<ReadOnlyField hideLabel label={l.evidenceKind} value={flowText.transfer}/>:isBank&&['INVOICE','EXPENSE','OPENING','PAYROLL'].includes(row.evidenceType)?<LedgerDocumentPicker editingEntryId={editingEntryId} compact orgId={orgId} currencyCode={code} direction={row.direction} type={row.evidenceType} value={row.document} disabled={locked} languageCode={languageCode} onChange={document=>selectDocument(row,document)}/>:isBank&&row.evidenceType==='NONE'?<Button size="small" variant="outlined" disabled={locked} onClick={()=>resetEvidence(key,{evidenceType:row.direction==='IN'?'INVOICE':'EXPENSE'})}>{l.NONE}</Button>:isBank&&row.evidenceType==='FILE'?<Button size="small" variant="outlined" title={evidenceReference(row.evidenceNumber)} disabled={locked} onClick={()=>setEvidenceKey(key)}>{l.server}</Button>:<Typography variant="caption">{l[parent?.evidenceType]||e[parent?.evidenceType]}</Typography>}</TableCell>}

 <TableActionsCell languageCode={languageCode} data-table-actions sx={{whiteSpace:'nowrap',px:.5}}><Stack spacing={.75} alignItems="flex-end"><Box sx={{minHeight:isFx?'calc(var(--ui-control-height, 36px) * 2 + 6px)':'var(--ui-control-height, 36px)',display:'flex',alignItems:'center'}}><>{isBank&&onAddRow&&<Tooltip title={w.add}><span><AddActionButton aria-label={w.add} disabled={locked} onClick={()=>onAddRow(key)}/></span></Tooltip>}<DeleteActionButton aria-label={w.remove} title={w.remove} disabled={locked||!item&&(rows.length===1||isBank&&!row.feeForClientKey&&rows.filter(row=>row.entryKind==='BANK'&&!row.feeForClientKey).length===1)} onClick={()=>{if(item){const next={...row,expenseItems:row.expenseItems.filter(cost=>cost.itemId!==item.itemId)};edit(key,changeLedgerExpenseItem(next,'', ''));}else mutate(current=>current.filter(r=>r.clientKey!==key&&r.parentClientKey!==key&&r.feeForClientKey!==key));}}/></></Box>{fees.map(fee=><Box key={fee.clientKey} sx={{height:'var(--ui-control-height, 36px)',display:'flex',alignItems:'center',justifyContent:'flex-end'}}><DeleteActionButton aria-label={w.remove+' · '+l.bankFeeLabel} disabled={locked} onClick={()=>mutate(current=>current.filter(item=>item.clientKey!==fee.clientKey))}/></Box>)}
 </Stack></TableActionsCell>
 </TableRow>
 {isFx&&ledgerTransferRate(row,code,transferCurrency)&&<TableRow><TableCell/><TableCell colSpan={columnCount-1}><Typography variant="caption">{flowText.rate}: {ledgerTransferRate(row,code,transferCurrency)}</Typography></TableCell></TableRow>}
 {isBank&&row.direction==='OUT'&&(row.counterparty?.status||parties.find(p=>p.kind===row.counterparty?.kind&&p.id===row.counterparty?.id)?.status)==='TERMINATED'&&<TableRow><TableCell colSpan={columnCount}><Typography color="warning.main" variant="body2">{(accountingAlertText[languageCode]||accountingAlertText.en).RETIRED_EMPLOYEE}</Typography></TableCell></TableRow>}
 {(errorRow===key||allFees.some(fee=>fee.clientKey===errorRow))&&errorMessage&&<TableRow data-ledger-row-error={index}><TableCell colSpan={columnCount} sx={{bgcolor:'error.light',color:'error.contrastText',py:1}}><Typography variant="body2" fontWeight={600}>{errorMessage}</Typography></TableCell></TableRow>}
 {isBank&&!item&&row.evidenceType==='INVOICE'&&<TableRow data-ledger-details={index}><TableCell sx={{verticalAlign:'top',pt:2,color:'text.secondary',textAlign:'right'}}><span aria-hidden="true">└</span></TableCell><TableCell colSpan={columnCount-1} sx={{p:1.5}}><Stack direction="row" spacing={2} useFlexGap flexWrap="wrap" alignItems="center">
 {row.evidenceType==='EXPENSE'&&row.expenseItems.map((item,i)=><Stack key={item.itemId} direction="row" spacing={1} alignItems="center"><Typography variant="body2">{item.label}</Typography><DecimalAmountField currencyCode={code} size="small" label={e.allocated} value={item.amount} disabled={locked} inputProps={{style:{textAlign:'right'}}} sx={{width:160}} onValueChange={amount=>edit(key,{expenseItems:row.expenseItems.map((a,j)=>i===j?{...a,amount}:a)})}/></Stack>)}
 {row.evidenceType==='INVOICE'&&<AddActionButton aria-label={l.addLoss} disabled={locked||!row.document||rows.length>=50} onClick={()=>addChild(row,'WRITEOFF')}/>}
 </Stack></TableCell></TableRow>}
 </React.Fragment>;
 })}
 </TableBody></Table></TableContainer>
 <Dialog open={evidenceRow?.evidenceType==='FILE'} onClose={()=>setEvidenceKey(null)} fullWidth maxWidth="sm"><DialogTitle>{l.linked}</DialogTitle><DialogContent data-document-keyboard onKeyDown={documentInputKeyDown}><Stack spacing={2}>{evidenceRow?.evidenceType==='FILE'?<>{codes.find(code=>code.id===evidenceRow.accountingCodeId)?.base?.materialSettings?.enabled&&<MaterialItemPicker selectVariants orgId={orgId} baseId={codes.find(code=>code.id===evidenceRow.accountingCodeId)?.baseId} context={'LEDGER'} value={evidenceRow.materialItemId} snapshot={evidenceRow.materialItemSnapshot} languageCode={languageCode} disabled={locked} required={!evidenceRow.isExisting||evidenceRow.materialItemWasRequired||evidenceRow.originalAccountingCodeId!==evidenceRow.accountingCodeId} onChange={row=>edit(evidenceKey,{materialItemId:row?.id||null,materialItemSnapshot:row?{id:row.id,baseId:row.baseId,industryId:row.industryId,unitId:row.unitId,...row.data}:null})}/>}{!documentEvidence&&<TextField fullWidth size="small" label={e.reference} InputProps={{readOnly:true}} value={evidenceReference(evidenceRow.evidenceNumber)} error={Boolean(evidenceRow.evidenceNumber)&&!validEvidencePath(evidenceRow.evidenceNumber)} disabled={locked} inputProps={{maxLength:500}}/>}</>:null}</Stack></DialogContent><DialogActions><Button disabled={locked||!documentEvidence&&!validEvidencePath(evidenceRow?.evidenceNumber)} onClick={()=>setEvidenceKey(null)}>{l.confirm}</Button></DialogActions></Dialog>
 {evidenceRow&&evidenceRow.evidenceType!=='FILE'&&<LedgerDocumentPicker key={evidenceKey} searchOnly onClose={()=>setEvidenceKey(null)} orgId={orgId} currencyCode={accounts.find(a=>a.id===evidenceRow.accountId)?.currencyCode} direction={evidenceRow.direction} type={evidenceRow.evidenceType} value={evidenceRow.document} disabled={locked} languageCode={languageCode} onChange={document=>{selectDocument(evidenceRow,document);setEvidenceKey(null);}}/>}
</>;
}
