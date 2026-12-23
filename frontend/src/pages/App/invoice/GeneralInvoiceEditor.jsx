import {explainUserNotice} from '../../../utils/userNotice';
import NumericTextField from '../../../components/NumericTextField';
import PersonalDocumentDrafts from '../../../components/PersonalDocumentDrafts';
import {shippingSettlementText} from '../../../constants/shippingNames';
import ChangeApprovalDialog from '../../../components/ChangeApprovalDialog';
import {changeApprovalText} from '../../../constants/changeApprovals';
import {cashScheduleText} from '../../../constants/cashSchedule';
import {isDefinitiveRequestError} from '../../../utils/requestFailure.mjs';
import SaveButton from '../../../components/SaveButton';
import {invoiceEditKey} from '../../../utils/invoiceEditComparison.mjs';
import {invoiceEditText} from '../../../constants/invoiceEdit';
import GeneralInvoiceDocument from '../../../components/GeneralInvoiceDocument';
import GeneralInvoiceBody from '../../../components/GeneralInvoiceBody';
import GeneralInvoiceLineTable from '../../../components/GeneralInvoiceLineTable';
import {invoiceDocumentText} from '../../../constants/invoiceDocument';
import {advanceAfterSelection} from '../../../utils/formFocus.mjs';
import {keyboardAction} from '../../../utils/keyboardPolicy.mjs';
import {paymentAccountError} from '../../../utils/invoicePaymentAccount.mjs';
import AddActionButton from '../../../components/AddActionButton';
import React,{useEffect,useMemo,useRef,useState} from 'react';
import {Box,Button,CircularProgress,IconButton,InputAdornment,MenuItem,Stack,TextField} from '@mui/material';
import SearchIcon from '@mui/icons-material/Search';
import Alert from "../../../components/AppNotice";
import AppPageContainer from '../../../components/AppPageContainer';
import DocumentEntryCard from '../../../components/DocumentEntryCard';
import PageActions from '../../../components/PageActions';
import GeneralInvoiceEntryHeader from '../../../components/GeneralInvoiceEntryHeader';

import MaterialSelectionDialog from '../../../components/MaterialSelectionDialog';
import ReadOnlyField from '../../../components/ReadOnlyField';
import {accountingCodeDescription} from '../../../utils/accountingCode.mjs';
import {materialUnitLabel,materialItemName,materialItemSpec,materialItemText} from '../../../constants/materialItems';
import AccountingCodeField from '../../../components/AccountingCodeField';
import DecimalAmountField from '../../../components/DecimalAmountField';
import DeleteActionButton from '../../../components/DeleteActionButton';
import {usePageDialogs} from '../../../components/PageDialogProvider';
import {useAppActions} from '../../../context/AppContext';
import useUnsavedChanges from '../../../hooks/useUnsavedChanges';
import {requestJSON,buildQueryString} from '../../../utils/apiClient';
import {formatInvoiceMoney} from '../../../utils/invoiceItemGrid.mjs';
import {newGeneralInvoiceLine,generalInvoiceLines,calculateGeneralInvoiceDraft} from '../../../utils/generalInvoice.mjs';
import {generalInvoiceText} from '../../../constants/generalInvoice';
import {invoiceUi,invoiceSubmissionUi} from '../../../constants/invoiceUi';
import {documentNumberError} from '../../../constants/documentNumber';
import {emitWorkspaceDataChanged,WORKSPACE_DATA_TOPICS} from '../../../utils/workspaceDataEvents';

export default function GeneralInvoiceEditor({orgId,buyerOrgId,shippingChargeId,languageCode='ko',revisionInvoice,draftId,renderSelection,onIssued,onClose,inlineRevision=false,pageTitle,editInvoice=false,documentActions}){
 const personalDraft=useRef(null),[personalDraftBusy,setPersonalDraftBusy]=useState(false);
 const editText=invoiceEditText[languageCode]||invoiceEditText.en;
 const t=generalInvoiceText[languageCode]||generalInvoiceText.en,ui=invoiceUi[languageCode]||invoiceUi.en,storage=invoiceSubmissionUi[languageCode]||invoiceSubmissionUi.en;
 const dialogs=usePageDialogs(),{showNotification}=useAppActions();
 const [entryDate,setEntryDate]=useState(()=>new Date().toLocaleDateString('sv-SE',{timeZone:'Asia/Ho_Chi_Minh'}));
 const [source,setSource]=useState(null),[fields,setFields]=useState(null),[currency,setCurrency]=useState('VND'),[lines,setLines]=useState([newGeneralInvoiceLine()]);
 const [selectingMaterial,setSelectingMaterial]=useState(false),[codeRevision,setCodeRevision]=useState(0);
 const [loading,setLoading]=useState(false),[loadError,setLoadError]=useState(false),[error,setError]=useState(''),[reload,setReload]=useState(0),[touched,setDirty]=useState(false),[saving,setSaving]=useState(false),[uncertain,setUncertain]=useState(false);
 const [originalKey,setOriginalKey]=useState(null);
 const dirty=touched&&(!editInvoice||originalKey!==invoiceEditKey({fields,lines,currency}));
 const [noticeLoadErrorCause,setNoticeLoadErrorCause]=useState(null);
 const gridRef=useRef(null),materialRef=useRef(null),selectionBusy=useRef(false);
 const shippingSource=useRef(null),draft=useRef(null),clientKey=useRef(crypto.randomUUID()),revisionRequest=useRef(null),submission=useRef(null),busy=useRef(false),scope=useRef(orgId),mounted=useRef(true);
 scope.current=orgId;useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;};},[]);
 useUnsavedChanges(dirty||saving||uncertain);
 useEffect(()=>{
  let alive=true;setLoading(true);(setNoticeLoadErrorCause(null), setLoadError(false));
  const load=async()=>{
   const stored=draftId?await requestJSON('/invoices/drafts/'+encodeURIComponent(draftId)+buildQueryString({orgId}),{skipCache:true}):null;
   if(stored&&stored.content?.documentKind!=='GENERAL')throw new Error('GENERAL_INVOICE_INVALID');
   const sourceChargeId=shippingChargeId||stored?.content?.shippingChargeId;
   let charge=null;
   if(sourceChargeId){try{charge=await requestJSON('/shipping-requests/charge-sources/'+encodeURIComponent(sourceChargeId)+buildQueryString({orgId}),{skipCache:true});}catch(failure){if(!stored||![failure.message,failure.details?.error].includes('SHIPPING_NOT_FOUND'))throw failure;}}

   if(charge&&charge.direction!=='SALES')throw new Error('SHIPPING_CHARGE_DOCUMENT_SCOPE');
   if(!shippingSource.current)shippingSource.current=charge||stored?.content;
   const buyer=charge?.partyId||stored?.buyerOrgId||revisionInvoice?.buyerOrgId||buyerOrgId;
   if(!buyer){if(alive){setSource(null);setFields(null);setDirty(false);draft.current=null;submission.current=null;clientKey.current=crypto.randomUUID();}return;}
   const data=await requestJSON('/invoices/general-source'+buildQueryString({orgId,buyerOrgId:buyer}),{skipCache:true});
   if(!alive)return;
   setSource(data);
   // Retry a failed source load without overwriting an existing draft.
   if(fields)return;
   const content=stored?.content,snapshot=revisionInvoice?.snapshot;
   const chosenCurrency=content?.currency||snapshot?.currencyTotals?.[0]?.currencyCode||revisionInvoice?.currencyCode||charge?.currencyCode||'VND';
   const seedCharge=charge&&!stored&&!revisionInvoice?charge:null;
   const initialLines=seedCharge?(charge.items||[{description:charge.description,quantityUnit:charge.quantityUnit,quantity:charge.quantity,unitPrice:charge.unitPrice}]).map(item=>({...newGeneralInvoiceLine(item.currencyCode||chosenCurrency),transactionCodeId:item.transactionCodeId||null,code:item.code,codeDescription:item.codeDescription,description:item.description,unit:item.quantityUnit||'',quantity:item.quantity,unitPrice:item.unitPrice,vatRate:item.vatRate??'0',remark:[charge.jobNumber,charge.settlementNumber].filter(Boolean).join(' / ')})):content?.lines?.map(row=>({...row,currencyCode:row.currencyCode||chosenCurrency}))|| (snapshot?generalInvoiceLines(snapshot):[newGeneralInvoiceLine(data.defaultCurrencyCode||'VND')]);
   const initialFields=content?.fields||(snapshot?{...snapshot.fields,expectedCollectionDate:revisionInvoice.expectedCollectionDate??snapshot.fields?.expectedCollectionDate??'',number:(inlineRevision||editInvoice)?revisionInvoice.invoiceNumber:revisionInvoice.invoiceNumber+'-R'+(Number(revisionInvoice.revisionNumber||1)+1)}:{number:'',date:seedCharge?.chargeDate||entryDate,seller:data.seller,buyer:data.buyer,shipTo:'',shipmentDate:'',dueDate:'',expectedCollectionDate:'',incoterm:'',paymentTerms:'',bank:'',bankAccountId:null,notes:charge?.remark||charge?.jobNumber||''});
   setCurrency(chosenCurrency);setLines(initialLines);setFields(initialFields);
   if(editInvoice)setOriginalKey(invoiceEditKey({fields:initialFields,lines:initialLines,currency:chosenCurrency}));
   if(stored){draft.current=stored;clientKey.current=stored.clientKey;}
  };
  load().catch((noticeFailure)=>{if(alive)(setNoticeLoadErrorCause(noticeFailure), setLoadError(true));}).finally(()=>{if(alive)setLoading(false);});
  return()=>{alive=false;};
 },[orgId,buyerOrgId,revisionInvoice?.id,draftId,shippingChargeId,reload]);
 const calculation=useMemo(()=>{
  const calculated=calculateGeneralInvoiceDraft(lines,currency),snapshot=revisionInvoice?.snapshot;
  if(!inlineRevision||dirty||!snapshot)return calculated;
  return {...calculated,amount:snapshot.total,lines:snapshot.lines,currencyTotals:snapshot.currencyTotals||[{currencyCode:snapshot.currencyCode,subtotal:snapshot.subtotal,vatAmount:snapshot.vatAmount,total:snapshot.total}]};
 },[lines,currency,inlineRevision,dirty,revisionInvoice?.snapshot]);
 const locked=personalDraftBusy||saving||uncertain||selectingMaterial;
 const change=(fn)=>{if(locked)return;if(inlineRevision&&!editInvoice&&!dirty)setFields(current=>({...current,number:current.number===revisionInvoice.invoiceNumber?revisionInvoice.invoiceNumber+'-R'+(Number(revisionInvoice.revisionNumber||1)+1):current.number}));fn();setDirty(true);};
 const changeLine=(key,patch)=>change(()=>setLines(current=>current.map(row=>row.key===key?{...row,...patch}:row)));
 const lineElement=key=>gridRef.current?.querySelector('[data-invoice-line-key="'+CSS.escape(key)+'"]');
 const addLine=(line,origin)=>{if(locked||lines.length>=50)return;const next=newGeneralInvoiceLine(line.currencyCode||currency);change(()=>setLines(current=>{const index=current.findIndex(row=>row.key===line.key);return [...current.slice(0,index+1),next,...current.slice(index+1)];}));advanceAfterSelection(origin,{targetSelector:'[data-invoice-line-key="'+next.key+'"] [data-invoice-code] input',afterContainer:gridRef.current});};
 const removeLine=(line,origin)=>{if(locked||lines.length===1)return;const index=lines.findIndex(row=>row.key===line.key),next=lines[index+1]||lines[index-1];change(()=>setLines(current=>current.filter(row=>row.key!==line.key)));advanceAfterSelection(origin,{targetSelector:'[data-invoice-line-key="'+next.key+'"] [data-invoice-code] input',afterContainer:gridRef.current});};
 const chooseCode=async(line,code,focusOrigin)=>{
  if(locked||selectionBusy.current)return;
  const company=orgId;
  if(code?.base?.materialSettings?.enabled){
   const origin=focusOrigin||lineElement(line.key)?.querySelector('[data-invoice-code] input');let selected=false;
   selectionBusy.current=true;setSelectingMaterial(true);
   try{const item=await materialRef.current.prepare({baseId:code.baseId,value:line.materialItemId,snapshot:line.materialItemSnapshot,context:'INVOICE'});
    if(!item||!mounted.current||scope.current!==company)return;selected=true;
    changeLine(line.key,{transactionCodeId:code.id,description:[materialItemName(item,languageCode),materialItemSpec(item)].filter(Boolean).join(' / ')||accountingCodeDescription(code,languageCode),vatRate:code.vatEnabled?line.vatRate:'0',materialItemId:item.id,materialVariantId:item.variantId,materialVariantRevision:item.variantRevision,materialItemSnapshot:{id:item.id,baseId:item.baseId,unitId:item.unitId,...item.data},unitId:item.unitId,unit:materialUnitLabel(item.data?.unit,item.data,languageCode)});
   }finally{selectionBusy.current=false;if(mounted.current&&scope.current===company){setSelectingMaterial(false);setCodeRevision(value=>value+1);advanceAfterSelection(origin,{restoreOnly:!selected});}}
   return;
  }
  changeLine(line.key,{transactionCodeId:code?.id||null,description:accountingCodeDescription(code,languageCode),vatRate:code?.vatEnabled?line.vatRate:'0',materialItemId:null,materialVariantId:null,materialVariantRevision:null,materialItemSnapshot:null});
 };
 const changeField=(key,value)=>change(()=>setFields(current=>({...current,[key]:value})));
 const requestChange=async action=>{
  if(locked)return;if((dirty||draft.current)&&!await dialogs.confirm(ui.discard,{purpose:'discard'}))return;
  draft.current=null;submission.current=null;clientKey.current=crypto.randomUUID();setSource(null);setFields(null);setDirty(false);action();
 };
 const invoiceApproval=useRef(null);
 const issue=async(options={})=>{
  if((editInvoice&&!dirty)||personalDraftBusy||busy.current||loading||loadError||!source||selectingMaterial||!fields?.date||!calculation.valid)return;
  if(!editInvoice&&!uncertain&&!await dialogs.confirm(storage.confirmIssue))return;
  if(!submission.current&&!fields?.expectedCollectionDate){setError((cashScheduleText[languageCode]||cashScheduleText.en).invalid);return;}
    const issueFields={...fields};
  if(!editInvoice&&revisionInvoice&&!draft.current&&!revisionRequest.current){const reason=await dialogs.prompt(t.reason);if(!reason?.trim())return;revisionRequest.current={clientKey:clientKey.current,reason:reason.trim()};}
  busy.current=true;setSaving(true);setError('');
  try{
   const attempt=submission.current||{phase:'SAVE',payload:{...(shippingSource.current?.id?{shippingChargeId:shippingSource.current.id,shippingChargeVersion:shippingSource.current.version}:shippingSource.current?.shippingChargeId?{shippingChargeId:shippingSource.current.shippingChargeId,shippingChargeVersion:shippingSource.current.shippingChargeVersion}:{}),clientKey:clientKey.current,revision:draft.current?.revision,documentKind:'GENERAL',buyerOrgId:source.buyerOrgId,basis:null,currency,fields:issueFields,orders:[],percentages:{},settlements:{},lines:lines.map(({key,transactionCodeId,description,unit,unitId,materialItemId,materialVariantId,materialVariantRevision,quantity,unitPrice,vatRate,remark,currencyCode})=>({key,transactionCodeId,description,unit,unitId,materialItemId,materialVariantId,materialVariantRevision,quantity,unitPrice,vatRate,remark,currencyCode}))}};
   submission.current=attempt;const payload=attempt.payload;
   if(editInvoice){const approved=await invoiceApproval.current.prepare({menu:'INVOICE',operation:'UPDATE',sourceKind:'invoice',sourceId:revisionInvoice.id,payload:{...payload,editRevision:revisionInvoice.editRevision}});if(!approved){submission.current=null;return;}setDirty(false);setUncertain(false);showNotification(approved.status==='APPROVED'?editText.reissued:(changeApprovalText[languageCode]||changeApprovalText.en).submitted,'success');emitWorkspaceDataChanged({orgId,topics:[WORKSPACE_DATA_TOPICS.ISSUED_INVOICES]});onIssued?.();return;}
   if(revisionInvoice&&!draft.current){const created=await requestJSON('/invoices/issued/'+encodeURIComponent(revisionInvoice.id)+'/revision-draft'+buildQueryString({orgId}),{method:'POST',body:JSON.stringify(revisionRequest.current)});draft.current=created;clientKey.current=created.clientKey;payload.clientKey=created.clientKey;payload.revision=created.revision;}
   if(attempt.phase==='SAVE'){const saved=await requestJSON('/invoices/drafts'+(draft.current?'/'+encodeURIComponent(draft.current.id):'')+buildQueryString({orgId}),{method:draft.current?'PUT':'POST',body:JSON.stringify(payload)});draft.current=saved;attempt.phase='ISSUE';}
   const approved=await invoiceApproval.current.prepare({menu:'INVOICE',operation:'CREATE',sourceKind:'invoiceDraft',sourceId:draft.current.id,payload:{draftRevision:draft.current.revision}});if(!approved){submission.current=null;return;}
   emitWorkspaceDataChanged({orgId,topics:[WORKSPACE_DATA_TOPICS.INVOICE_DRAFTS,WORKSPACE_DATA_TOPICS.ISSUED_INVOICES]});
   if(!mounted.current||scope.current!==orgId)return;
   await personalDraft.current?.clear().catch(()=>{});
   setDirty(false);setUncertain(false);showNotification(approved.status==='APPROVED'?storage.issued:(changeApprovalText[languageCode]||changeApprovalText.en).submitted,'success');(onIssued||onClose)?.();
  }catch(failure){
   if(!mounted.current||scope.current!==orgId)return;
   const unknown=!isDefinitiveRequestError(failure);setUncertain(unknown);
   if(!unknown)submission.current=null;
   setError(explainUserNotice(failure, (failure.message==='INVALID_CASH_SCHEDULE_DATE'?(cashScheduleText[languageCode]||cashScheduleText.en).invalid:'')||(failure.message?.startsWith('INVOICE_DELETE_')?editText.locked:'')||paymentAccountError(failure.details?.error||failure.message,languageCode)||documentNumberError(failure.details?.error||failure.message,languageCode)|| (unknown?t.uncertain:failure.message==='COMPANY_BILLING_CODE_INVALID'?t.codeInvalid:failure.message==='GENERAL_INVOICE_BUYER_INVALID'?t.buyerInvalid:t.failed), languageCode));
  }finally{busy.current=false;if(mounted.current&&scope.current===orgId)setSaving(false);}
 };
 const entrySource=source||{codes:[],units:[],sellerBankAccounts:[]},entryFields=fields||{date:entryDate,number:'',seller:{},buyer:{},notes:''},entryLocked=locked||!source||!fields||loading||loadError;
 if(inlineRevision&&!source)return <AppPageContainer title={pageTitle}><GeneralInvoiceDocument invoice={revisionInvoice} languageCode={languageCode}/>{loading&&<CircularProgress size={22}/>}{loadError&&<Alert cause={noticeLoadErrorCause} languageCode={languageCode} severity="error" action={<Button onClick={()=>setReload(value=>value+1)}>{t.retry}</Button>}>{t.failed}</Alert>}</AppPageContainer>;
 return <AppPageContainer keyboardEntry title={pageTitle||(invoiceDocumentText[languageCode]||invoiceDocumentText.en).title} titleActions={<PageActions secondary={<>{!draftId&&!revisionInvoice&&!shippingChargeId&&<PersonalDocumentDrafts key={orgId+':'+buyerOrgId} controller={personalDraft} orgId={orgId} kind="GENERAL_INVOICE" scope={String(buyerOrgId||'')} languageCode={languageCode} disabled={saving||uncertain||loading||loadError||selectingMaterial} onBusy={setPersonalDraftBusy} value={{fields,lines,currency,entryDate,clientKey:clientKey.current}} onSaved={()=>setDirty(false)} onRestore={value=>{setFields(value.fields);setLines(value.lines);setCurrency(value.currency);setEntryDate(value.entryDate);clientKey.current=value.clientKey;setDirty(false);}}/>}{documentActions}{onClose&&<Button disabled={locked} onClick={()=>requestChange(onClose)}>{ui.cancel}</Button>}</>} primary={<SaveButton loading={saving} disabled={personalDraftBusy||(inlineRevision||editInvoice)&&!dirty||loading||loadError||saving||selectingMaterial||!source||!calculation.valid||!fields?.date} onClick={()=>issue()}>{editInvoice?editText.save:ui.issue}</SaveButton>}/>}>
  <ChangeApprovalDialog ref={invoiceApproval} orgId={orgId} languageCode={languageCode}/>
  <MaterialSelectionDialog ref={materialRef} orgId={orgId} languageCode={languageCode}/>
  <DocumentEntryCard><Stack spacing={0} sx={{minWidth:0}}>
   <GeneralInvoiceEntryHeader fields={fields} date={entryDate} selection={renderSelection?.({requestChange,disabled:locked})} languageCode={languageCode} disabled={locked||loading} loaded={Boolean(source)} onChange={(key,value)=>fields?changeField(key,value):setEntryDate(value)}/>
   {loading&&<CircularProgress size={22}/>}{loadError&&<Alert cause={noticeLoadErrorCause} languageCode={languageCode} severity="error" action={<Button disabled={locked} onClick={()=>setReload(value=>value+1)}>{t.retry}</Button>}>{t.failed}</Alert>}{error&&<Alert severity="error">{error}</Alert>}
   {shippingSource.current?.settlementNumber&&<Box data-shipping-invoice-reference sx={{px:2,py:1,color:'text.secondary'}}>{(shippingSettlementText[languageCode]||shippingSettlementText.en).select}: {shippingSource.current.settlementNumber}{shippingSource.current.billNumber?' / '+shippingSource.current.billNumber:''}</Box>}
   <Box component="fieldset" disabled={entryLocked} sx={{border:0,p:0,m:0,minWidth:0}}>
    <GeneralInvoiceBody entryLayout disabled={entryLocked} numberReadOnly={editInvoice} fields={entryFields} languageCode={languageCode} onChange={changeField} currencyCode={currency} currencyTotals={calculation.currencyTotals} summaryProps={{remarkTranslation:{kind:editInvoice?'INVOICE':'INVOICE_DRAFT',id:editInvoice?revisionInvoice?.id:draft.current?.id},orgId,total:calculation.amount,onRemark:value=>changeField('notes',value),bankAccounts:entrySource.sellerBankAccounts,disabled:entryLocked,onBankChange:patch=>change(()=>setFields(current=>({...current,...patch})))}}>
     <GeneralInvoiceLineTable lines={lines} currencyCode={currency} languageCode={languageCode} gridRef={gridRef} renderers={{code:(line,index)=>(<Box data-invoice-code><AccountingCodeField transactionRole="CUSTOMER" resetKey={codeRevision} hideLabel direction="IN" codes={entrySource.codes} value={line.transactionCodeId} valueObject={entrySource.codes.find(code=>code.id===line.transactionCodeId)|| (line.code?{id:line.transactionCodeId,code:line.code,nameEn:line.codeDescription,cashDirection:'IN'}:null)} languageCode={languageCode} disabled={entryLocked} requireMaterialSelection={!line.materialItemId} onSelect={code=>chooseCode(line,code)}/></Box>),description:(line,index)=>(<TextField onKeyDown={event=>{if(keyboardAction(event,'lookup')==='search'&&entrySource.codes.find(code=>code.id===line.transactionCodeId)?.base?.materialSettings?.enabled){event.preventDefault();event.stopPropagation();chooseCode(line,entrySource.codes.find(code=>code.id===line.transactionCodeId),event.target);}}} size="small" inputProps={{maxLength:1000,'aria-label':t.description}} value={line.description} disabled={entryLocked} onChange={event=>changeLine(line.key,{description:event.target.value})} InputProps={{endAdornment:(line.materialItemId||entrySource.codes.find(code=>code.id===line.transactionCodeId)?.base?.materialSettings?.enabled)?<InputAdornment position="end"><IconButton tabIndex={-1} size="small" aria-label={(materialItemText[languageCode]||materialItemText.en).select} disabled={entryLocked} onMouseDown={event=>event.preventDefault()} onClick={event=>{const origin=event.currentTarget.closest('.MuiInputBase-root')?.querySelector('input');origin?.focus();chooseCode(line,entrySource.codes.find(code=>code.id===line.transactionCodeId),origin);}}><SearchIcon fontSize="small"/></IconButton></InputAdornment>:null}}/>),
quantity:(line,index)=>(<><DecimalAmountField required label={t.quantity} size="small" inputProps={{'aria-label':t.quantity,style:{textAlign:'right'},onFocus:event=>{const input=event.target;if(line.quantity==='1')requestAnimationFrame(()=>{if(document.activeElement===input)input.select();});},onMouseUp:event=>{if(line.quantity==='1')event.preventDefault();}}} value={line.quantity} disabled={entryLocked} onValueChange={quantity=>changeLine(line.key,{quantity})}/></>),
unit:(line,index)=>(<>{line.materialItemId?<ReadOnlyField hideLabel label={t.unit} value={line.unit}/>:<TextField label={t.unit} select size="small" value={line.unitId||line.unit||''} disabled={entryLocked} slotProps={{select:{SelectDisplayProps:{'aria-labelledby':undefined,'aria-label':t.unit}}}} onChange={event=>{const unit=entrySource.units?.find(unit=>unit.id===event.target.value);changeLine(line.key,{unitId:unit?.id||null,unit:unit?.nameEn||unit?.nameKo||unit?.nameVi||''});}}><MenuItem value="">—</MenuItem>{line.unit&&!line.unitId&&<MenuItem value={line.unit}>{line.unit}</MenuItem>}{(entrySource.units||[]).map(unit=><MenuItem key={unit.id} value={unit.id}>{materialItemName(unit,languageCode)}</MenuItem>)}</TextField>}</>),
currency:(line,index)=>(<><TextField label={t.currency} size="small" select value={line.currencyCode||currency} disabled={entryLocked} slotProps={{select:{SelectDisplayProps:{'aria-labelledby':undefined,'aria-label':t.currency}}}} onChange={event=>changeLine(line.key,{currencyCode:event.target.value})}>{['VND','USD','KRW'].map(value=><MenuItem key={value} value={value}>{value}</MenuItem>)}</TextField></>),
price:(line,index)=>(<><DecimalAmountField required label={t.price} size="small" currencyCode={line.currencyCode||currency} inputProps={{'aria-label':t.price,style:{textAlign:'right'}}} value={line.unitPrice} disabled={entryLocked} onValueChange={unitPrice=>changeLine(line.key,{unitPrice})}/></>),
vat:(line,index)=>(<><NumericTextField label={t.vat} size="small" value={line.vatRate} disabled={entryLocked||!entrySource.codes.find(code=>code.id===line.transactionCodeId)?.vatEnabled} inputProps={{inputMode:'decimal','aria-label':t.vat,style:{textAlign:'right'}}} onChange={event=>changeLine(line.key,{vatRate:event.target.value})}/></>),
subtotal:(line,index)=>(<>{formatInvoiceMoney(calculation.lines[index]?.subtotal,line.currencyCode||currency)}</>),
tax:(line,index)=>(<>{formatInvoiceMoney(calculation.lines[index]?.vatAmount,line.currencyCode||currency)}</>),
total:(line,index)=>(<>{formatInvoiceMoney(calculation.lines[index]?.amount,line.currencyCode||currency)}</>),
actions:(line,index)=>(<><Stack direction="row"><AddActionButton aria-label={t.add} disabled={entryLocked||lines.length>=50} onClick={event=>addLine(line,event.currentTarget)}/><DeleteActionButton aria-label={t.remove} disabled={entryLocked||lines.length===1} onClick={event=>removeLine(line,event.currentTarget)}/></Stack></>)}}/>
    </GeneralInvoiceBody>
   </Box>
  </Stack></DocumentEntryCard>
 </AppPageContainer>;
}
