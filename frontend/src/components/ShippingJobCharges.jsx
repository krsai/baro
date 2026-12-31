import PurchaseReview from './PurchaseReview';
import {loadPurchaseInbox,purchaseInboxText} from './PurchaseReviewInbox';
import {reviewReady} from '../utils/purchaseReview.mjs';
import {salesPartyOptions,filterSalesParties} from '../utils/shippingSalesParties.mjs';
import {compactMeasureHeading} from './CompactHeading';
import {explainUserNotice} from '../utils/userNotice';
import {CURRENCY_CODES} from '../constants/currencies';
import {financialWorkflowText} from '../constants/financialWorkflow';
import {shippingPartnerText} from '../constants/shippingPartners';
import ShippingFinancialIssue from './ShippingFinancialIssue';
import {shippingFinancialText} from '../constants/shippingFinancial';
import {currencySymbol} from '../constants/currencies';
import {shippingUnitQuantity,normalizeShippingUnitCode} from '../utils/shippingUnitQuantity.mjs';
import TranslatedRemarkField from './TranslatedRemarkField';
import AccountingCodeField from './AccountingCodeField';
import {accountingCodeDescription} from '../utils/accountingCode.mjs';
import ShippingSettlementStatement from './ShippingSettlementStatement';
import {shippingNoteNames,shippingSettlementText,shippingInvoiceActionText} from '../constants/shippingNames';
import {invoicePartyText} from '../constants/invoiceParty';
import DocumentPartyFields from './DocumentPartyFields';
import DocumentEntrySummary,{DocumentCurrencyTotal} from './DocumentEntrySummary';
import {TableActionsCell,TableActionsHeader} from './TableActions';
import {isDefinitiveRequestError} from '../utils/requestFailure.mjs';
import React,{useEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import SaveButton from './SaveButton';
import {Autocomplete,Box,Button,Stack,Tab,Tabs,TextField,MenuItem,Typography,TableHead,TableBody,TableRow,TableCell,TableContainer} from '@mui/material';
import DocumentEntryWorkspace from './DocumentEntryWorkspace';
import DocumentEntryCard,{DocumentEntryTable} from './DocumentEntryCard';
import AppNotice from './AppNotice';
import SearchableSelect from './SearchableSelect';
import {usePageDialogs} from './PageDialogProvider';
import {useAppActions} from '../context/AppContext';
import useUnsavedChanges from '../hooks/useUnsavedChanges';
import {requestJSON,buildQueryString} from '../utils/apiClient';
import {shippingChargeGross,shippingChargeAmount,formatShippingCharge,shippingChargeTotals} from '../utils/shippingChargeTotals.mjs';
import {useAuth} from '../context/AuthContext';
import {canAccessPath} from '../utils/accessControl';
import DocumentEntryHeader from './DocumentEntryHeader';
import DocumentItemsSection from './DocumentItemsSection';
import DocumentEvidenceFiles from './DocumentEvidenceFiles';
import DecimalAmountField from './DecimalAmountField';
import LocalizedDateField from './LocalizedDateField';
import AddActionButton from './AddActionButton';
import DeleteActionButton from './DeleteActionButton';

export const shippingJobChargeText={
 ko:{ar:shippingNoteNames.ko.debit,ap:shippingNoteNames.ko.credit,add:'항목 추가',target:'대상 운송',party:shippingNoteNames.ko.party,description:'내역',currency:'통화',quantity:'수량',unitPrice:'단가',amount:'금액',save:shippingSettlementText.ko.save,retry:'같은 요청 재시도',cancel:'취소',close:'닫기',saved:'저장했습니다.',failed:'저장하거나 불러오지 못했습니다. 입력을 보존했습니다.',legacy:'기존 B/L 연결'},
 en:{ar:shippingNoteNames.en.debit,ap:shippingNoteNames.en.credit,add:'Add Item',target:'Transport Job',party:shippingNoteNames.en.party,description:'Description',currency:'Currency',quantity:'Quantity',unitPrice:'Unit Price',amount:'Amount',save:shippingSettlementText.en.save,retry:'Retry Same Request',cancel:'Cancel',close:'Close',saved:'Saved.',failed:'Unable To Load Or Save. Your Input Has Been Kept.',legacy:'Existing B/L Link'},
 vi:{ar:shippingNoteNames.vi.debit,ap:shippingNoteNames.vi.credit,add:'Thêm Mục',target:'Công Việc Vận Chuyển',party:shippingNoteNames.vi.party,description:'Nội Dung',currency:'Tiền Tệ',quantity:'Số Lượng',unitPrice:'Đơn Giá',amount:'Số Tiền',save:shippingSettlementText.vi.save,retry:'Thử Lại Cùng Yêu Cầu',cancel:'Hủy',close:'Đóng',saved:'Đã Lưu.',failed:'Không Thể Tải Hoặc Lưu. Nội Dung Được Giữ Nguyên.',legacy:'Liên Kết B/L Hiện Có'},
};

export default function ShippingJobCharges({open,onClose,orgId,job,languageCode,saveActionsTarget,initialChargeId,initialPurchaseId,onDirtyChange,onStateChange}){
 const workflow=shippingSettlementText[languageCode]||shippingSettlementText.en;
 const [issued,setIssued]=useState(null);
 const pendingDelete=useRef(null),initialSelection=useRef(null);
 const [financialOpen,setFinancialOpen]=useState(false),[financialState,setFinancialState]=useState({busy:false,uncertain:false});
 const names=shippingNoteNames[languageCode]||shippingNoteNames.en;
 const settlementNumber=row=>row?.settlementNumber?'ST-'+String(row.settlementNumber).padStart(6,'0'):row?.version?'\u2014':names.pending;
 const t=shippingJobChargeText[languageCode]||shippingJobChargeText.en,dialogs=usePageDialogs(),auth=useAuth(),{showNotification,navigateToPath}=useAppActions();
 const [billScope,setBillScope]=useState(undefined);
 const [direction,setDirection]=useState('SALES'),[data,setData]=useState({rows:[],parties:[],currencies:[]}),[loading,setLoading]=useState(true),[loadError,setLoadError]=useState(false),[reload,setReload]=useState(0);
 const [noticeLoadErrorCause,setNoticeLoadErrorCause]=useState(null);
 const invoiceAction=shippingInvoiceActionText[languageCode]||shippingInvoiceActionText.en;
 const [edit,setEdit]=useState(null),[opening,setOpening]=useState(false),[busy,setBusy]=useState(false),[uncertain,setUncertain]=useState(false),[saveError,setSaveError]=useState(false);
 const [noticeSaveErrorCause,setNoticeSaveErrorCause]=useState(null);
 const [uploadBusy,setAttachmentBusy]=useState(false),[queueBusy,setQueueBusy]=useState(false);
 const attachmentBusy=uploadBusy||queueBusy;
 const continueLabel=direction==='SALES'?(edit?.invoiceId?invoiceAction.view:edit?.invoiceDraftId?invoiceAction.resume:invoiceAction.issue):({ko:{SALES:'청구서 작성',PURCHASE:'비용신청 작성'},en:{SALES:'Create Invoice',PURCHASE:'Create Expense Request'},vi:{SALES:'Lập Hóa Đơn',PURCHASE:'Lập Đề Nghị Chi Phí'}}[languageCode]||{SALES:'Create Invoice',PURCHASE:'Create Expense Request'})[direction];
 const common=({ko:{date:'청구서 발행일',unit:'단위'},en:{date:'Invoice Date',unit:'Unit'},vi:{date:'Ngày Hóa Đơn',unit:'Đơn Vị'}}[languageCode]||{date:'Invoice Date',unit:'Unit'});
 const baseline=useRef(''),pending=useRef(null),locked=useRef(false),alive=useRef(true);
 const dirty=!!edit&&JSON.stringify(edit)!==baseline.current,blocked=busy||uncertain||opening||attachmentBusy||financialOpen,readOnly=job.status==='CANCELLED';
 useUnsavedChanges(dirty||busy||uncertain||attachmentBusy||financialOpen||financialState.busy||financialState.uncertain);
 useEffect(()=>{onDirtyChange?.(dirty);return()=>onDirtyChange?.(false);},[dirty,onDirtyChange]);
 useEffect(()=>{onStateChange?.({busy:busy||opening||attachmentBusy||financialOpen,uncertain:uncertain||financialState.uncertain});return()=>onStateChange?.({busy:false,uncertain:false});},[busy,opening,attachmentBusy,uncertain,financialOpen,financialState.uncertain,onStateChange]);
 useEffect(()=>{alive.current=true;return()=>{alive.current=false;};},[]);
 const url='/shipping-requests/'+encodeURIComponent(job.id)+'/charges'+buildQueryString({orgId});
 useEffect(()=>{if(!open)return;let live=true;setLoading(true);(setNoticeLoadErrorCause(null), setLoadError(false));Promise.all([requestJSON(url,{skipCache:true}),requestJSON('/app-settings'+buildQueryString({orgId}),{skipCache:true}),requestJSON('/transaction-codes'+buildQueryString({orgId,forAccounting:'1'}),{skipCache:true})]).then(([value,settings,codes])=>{if(live){setData({...value,codes,defaultVatRate:String(settings.defaultVatRate)});setBillScope(current=>current===undefined?value.bills?.[0]?.id||null:current);}}).catch((noticeFailure)=>{if(live)(setNoticeLoadErrorCause(noticeFailure), setLoadError(true));}).finally(()=>{if(live)setLoading(false);});return()=>{live=false;};},[url,reload,open]);
 const discard=async()=>!blocked&&(!dirty||await dialogs.confirm('',{purpose:'discard'}));
 const line=(currencyCode=edit?.entryLines?.at(-1)?.currencyCode||edit?.currencyCode||data.currencies[0]?.code||'')=>({currencyCode,id:crypto.randomUUID(),description:'',quantity:'1',unitPrice:'',quantityUnit:'',amount:'',vatRate:'0'});
 const summarize=(record,lines)=>{
  const entryLines=lines.map(row=>{try{return {...row,amount:shippingChargeAmount(row.quantity,row.unitPrice)};}catch{return {...row,amount:''};}});
  const currencyCode=record.purchaseReview?entryLines[0]?.currencyCode:entryLines[0]?.currencyCode||record.currencyCode;
  const amount=entryLines.every(row=>row.amount!=='')?shippingChargeTotals(entryLines.map(row=>({...row,direction:'SALES',currencyCode:row.currencyCode||currencyCode}))).find(row=>row.currencyCode===currencyCode)?.sales||'0.0000':'';
  return {...record,currencyCode,entryLines,description:entryLines.map(row=>row.description.trim()).filter(Boolean).join(', ').slice(0,500),amount,quantity:entryLines.length===1?entryLines[0].quantity:null,unitPrice:entryLines.length===1?entryLines[0].unitPrice:null,quantityUnit:entryLines.length===1?entryLines[0].quantityUnit:null};
 };
 const choose=async row=>{if(!await discard())return;let statement=null;if(row.issuedAt){setOpening(true);try{statement=await requestJSON('/shipping-requests/'+encodeURIComponent(job.id)+'/settlements/'+encodeURIComponent(row.id)+buildQueryString({orgId}),{skipCache:true});}catch (noticeFailure){(setNoticeSaveErrorCause(noticeFailure), setSaveError(true));return;}finally{setOpening(false);}}setIssued(statement);const next={...row,entryLines:row.entryLines?.map(item=>({...item,currencyCode:item.currencyCode||row.currencyCode}))||[{...line(row.currencyCode),description:row.description,quantity:row.quantity??'',unitPrice:row.unitPrice??'',quantityUnit:row.quantityUnit||'',amount:row.amount}]};baseline.current=JSON.stringify(next);setEdit(next);(setNoticeSaveErrorCause(null), setSaveError(false));};
 useEffect(()=>{if(!initialChargeId||loading||dirty||blocked||initialSelection.current===initialChargeId)return;const row=data.rows.find(row=>row.id===initialChargeId);if(row){initialSelection.current=initialChargeId;setDirection(row.direction);setBillScope(row.targetBillId||row.billId||null);choose(row);}},[initialChargeId,loading,data.rows,dirty,blocked]);
 const fresh=()=>({id:crypto.randomUUID(),billId:null,targetBillId:billScope||null,remark:'',partyId:direction==='SALES'?job.customerId||null:null,direction,sourceKind:'MANUAL',description:'',chargeDate:new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Ho_Chi_Minh',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date()),quantityUnit:'',evidenceFiles:[],currencyCode:data.currencies[0]?.code||'',quantity:'1',unitPrice:'',amount:''});
 // An untouched initial draft is local UI only; it never creates a saved charge.
 useEffect(()=>{
  if(!open||loading||loadError||readOnly||edit||billScope===undefined)return;
  const next={...fresh(),entryLines:[line()]};baseline.current=JSON.stringify(next);setEdit(next);
 },[open,loading,loadError,readOnly,edit,direction,data.currencies,billScope]);
 const inboxText=purchaseInboxText[languageCode]||purchaseInboxText.en;
 const [requested,setRequested]=useState(null),[inboxFailure,setInboxFailure]=useState(false),[resume,setResume]=useState(null);
 const openedReview=useRef(null);
 useEffect(()=>{
  setRequested(null);setInboxFailure(false);
  if(!open||!initialPurchaseId||openedReview.current===initialPurchaseId)return;
  let live=true;
  loadPurchaseInbox(orgId,initialPurchaseId).then(list=>{
   if(!live)return;
   const row=list.find(item=>item.jobId===job.id&&item.id===initialPurchaseId);
   if(row)setRequested(row);else setInboxFailure(true);
  }).catch(()=>{if(live)setInboxFailure(true);});
  return ()=>{live=false;};
 },[open,initialPurchaseId,orgId,job.id,reload]);
 const restoreReview=row=>{
  if(!row||row.id!==initialPurchaseId||blocked||loading||loadError||readOnly||!open)return;
  openedReview.current=row.id;
  setRequested(null);
  if(edit?.id===row.chargeId&&edit.evidenceFiles?.some(f=>f.path===row.file.path)){setResume(row);return;}
  const next={...fresh(),id:row.chargeId,direction:'PURCHASE',targetBillId:row.targetBillId,
   partyId:data.purchasePartnerIds?.includes(row.partyId)?row.partyId:null,evidenceFiles:[row.file],entryLines:[line()]};
  setBillScope(row.targetBillId);setDirection('PURCHASE');setIssued(null);setResume(row);
  baseline.current=JSON.stringify(next);setEdit(next);
 };
 useEffect(()=>{
  if(requested&&(!dirty||edit?.id===requested.chargeId&&edit.evidenceFiles?.some(f=>f.path===requested.file.path)))restoreReview(requested);
 },[requested,dirty,blocked,loading,loadError,readOnly,open,edit]);
 const addSettlement=async()=>{if(!await discard())return;setIssued(null);const next={...fresh(),targetBillId:billScope||null,partyId:null,entryLines:[line(data.currencies[0]?.code||'')]};baseline.current=JSON.stringify(next);setEdit(next);(setNoticeSaveErrorCause(null), setSaveError(false));};
 const changeDirection=async next=>{if(next===direction||!await discard())return;setIssued(null);setDirection(next);setEdit(null);(setNoticeSaveErrorCause(null), setSaveError(false));};
 const changeBill=async value=>{if(!await discard())return;setBillScope(value||null);setIssued(null);setEdit(null);(setNoticeSaveErrorCause(null), setSaveError(false));};
 const close=async()=>{if(await discard())onClose();};
 const patch=(key,value)=>setEdit(old=>{const next={...old,[key]:value};if(['quantity','unitPrice'].includes(key)){try{next.amount=shippingChargeAmount(next.quantity,next.unitPrice);}catch{next.amount='';}}return next;});
 const defaultVat=partyId=>{const party=partyOptions.find(row=>row.id===partyId);return data.companyCountry&&party?.country&&data.companyCountry===party.country?data.defaultVatRate:'0';};
 const patchLine=(index,key,value)=>setEdit(old=>{
  const review=old.purchaseReview,id=old.entryLines[index].id;
  const record=review?{...old,purchaseReview:{...review,confirmed:false,choices:{...review.choices,[id]:{...review.choices[id],[key]:'manual'}}}}:old;
  return summarize(record,old.entryLines.map((row,i)=>{
  if(i!==index)return row;
  const nextValue=key==='quantityUnit'?normalizeShippingUnitCode(value):value;
  // Auto-fill is a suggestion on a changed unit. Re-selecting the same unit,
  // changing the price or revisiting the field must retain a manual minimum.
  return {...row,[key]:nextValue,...(key==='quantityUnit'&&nextValue!==row.quantityUnit&&!old.purchaseReview?shippingUnitQuantity(nextValue,job.data):{})};
 }));});
 const legacyLineIds=new Set(edit?.version?(JSON.parse(baseline.current||'{}').entryLines||[]).filter(row=>!row.transactionCodeId).map(row=>row.id):[]);
 const purchaseIds=data.purchasePartnerIds||[];
 const partyOptions=direction==='PURCHASE'?(data.parties||[]).filter(row=>purchaseIds.includes(row.id)||edit?.version&&JSON.parse(baseline.current||'{}').partyId===row.id):salesPartyOptions(data,job,billScope);
 const selectedParty=partyOptions.find(row=>row.id===edit?.partyId);
 const valid=reviewReady(edit)&&edit?.entryLines?.every(row=>/^\d{1,3}(\.\d{1,2})?$/.test(String(row.vatRate??'0'))&&Number(row.vatRate??0)<=100)&&!!edit?.partyId&&!!edit?.currencyCode&&!!edit?.entryLines?.length&&edit.entryLines.every(row=>(!!row.transactionCodeId||legacyLineIds.has(row.id))&&CURRENCY_CODES.includes(row.currencyCode)&&!!row.description.trim()&&/^\d{1,16}(?:\.\d{1,4})?$/.test(row.quantity||'')&&Number(row.quantity)>0&&/^\d{1,20}(?:\.\d{1,4})?$/.test(row.unitPrice||''))&&/^\d{1,20}(?:\.\d{1,4})?$/.test(edit?.amount||'');
 const save=async()=>{
  if(locked.current||pendingDelete.current||attachmentBusy||readOnly||edit?.billId||!edit||!uncertain&&!valid)return;locked.current=true;setBusy(true);(setNoticeSaveErrorCause(null), setSaveError(false));
  pending.current=pending.current||Object.fromEntries(['id','version','direction','billId','partyId','sourceKind','description','currencyCode','quantity','unitPrice','amount','chargeDate','quantityUnit','evidenceFiles','entryLines','targetBillId','remark','purchaseReview'].filter(key=>edit[key]!==undefined).map(key=>[key,edit[key]]));
  if(pending.current.purchaseReview)pending.current.purchaseReview={...pending.current.purchaseReview,stamp:undefined};
  try{const result=await requestJSON(url,{method:'POST',body:JSON.stringify(pending.current)}),saved={...pending.current,...result};delete saved.purchaseReview;pending.current=null;if(alive.current){setData(old=>({...old,
   parties:result.party&&!old.parties.some(row=>row.id===result.partyId)?[...old.parties,result.party]:old.parties,
   salesParties:result.party?old.salesParties?.map(row=>row.id===edit.partyId?{...row,ref:result.partyId}:row):old.salesParties,
   rows:old.rows.some(row=>row.id===saved.id)?old.rows.map(row=>row.id===saved.id?saved:row):[...old.rows,saved]}));baseline.current=JSON.stringify(saved);setEdit(saved);setUncertain(false);showNotification(t.saved,'success');return saved;}}
  catch(error){if(alive.current){const unknown=!isDefinitiveRequestError(error);if(!unknown)pending.current=null;setUncertain(unknown);setSaveError(explainUserNotice(error, error.message==='PURCHASE_DUPLICATE'?({ko:'이미 등록한 청구서입니다. 업체와 청구서 번호를 확인하세요.',en:'Invoice already registered. Check supplier and number.',vi:'Hóa đơn đã được đăng ký. Kiểm tra nhà cung cấp và số hóa đơn.'}[languageCode]||'Duplicate invoice'):error.message==='FINANCIAL_CURRENCY_UNSUPPORTED'?(financialWorkflowText[languageCode]||financialWorkflowText.en).unsupported:error.message==='SHIPPING_PURCHASE_PARTNER_REQUIRED'?(shippingPartnerText[languageCode]||shippingPartnerText.en).required:true, languageCode));}}
  finally{locked.current=false;if(alive.current)setBusy(false);}
 };
 const continueDocument=async()=>{
  if(locked.current||busy||opening||attachmentBusy||financialOpen||pendingDelete.current||readOnly||!edit||edit.billId)return;
  if(uncertain||dirty||!edit.version){const saved=await save();if(!saved||!alive.current)return;}
  if(edit.invoiceId)navigateToPath('/invoices/'+encodeURIComponent(edit.invoiceId));else if(edit.expenseRequestId)navigateToPath('/outsourcing-record/edit/request/'+edit.expenseRequestId);else setFinancialOpen(true);
 };
 const removeSettlement=async()=>{
  if(locked.current||busy||opening||attachmentBusy||uncertain&&!pendingDelete.current||readOnly||!edit||edit.billId||edit.invoiceDraftId||edit.invoiceId||edit.expenseRequestId||issued||edit.issuedAt)return;
  if(!pendingDelete.current&&!await dialogs.confirm(workflow.deleteConfirm))return;
  if(!edit.version){const next={...fresh(),entryLines:[line()]};baseline.current=JSON.stringify(next);setEdit(next);(setNoticeSaveErrorCause(null), setSaveError(false));return;}
  locked.current=true;setBusy(true);(setNoticeSaveErrorCause(null), setSaveError(false));
  pendingDelete.current=pendingDelete.current||{id:edit.id,version:edit.version};
  try{const attempt=pendingDelete.current;await requestJSON('/shipping-requests/'+encodeURIComponent(job.id)+'/charges/'+encodeURIComponent(attempt.id)+buildQueryString({orgId}),{method:'DELETE',body:JSON.stringify({version:attempt.version})});pendingDelete.current=null;if(alive.current){setData(old=>({...old,rows:old.rows.filter(row=>row.id!==attempt.id)}));setUncertain(false);setEdit(null);setIssued(null);showNotification(workflow.deleted,'success');}}
  catch(error){if(alive.current){if(isDefinitiveRequestError(error))pendingDelete.current=null;setUncertain(!isDefinitiveRequestError(error));(setNoticeSaveErrorCause(error), setSaveError(error.message==='FREIGHT_CWT_REQUIRED'?({ko:'운송 상세에 과금중량을 먼저 저장해 주세요.',en:'Save the chargeable weight in shipment details first.',vi:'Hãy lưu trọng lượng tính cước trước.'})[languageCode]:true));}}
  finally{locked.current=false;if(alive.current)setBusy(false);}
 };
 const rows=data.rows.filter(row=>row.direction===direction&&(row.targetBillId||row.billId||null)===(billScope||null)),legacy=!!edit?.billId,linked=!!(edit?.invoiceDraftId||edit?.invoiceId||edit?.expenseRequestId),disabled=blocked||readOnly||legacy||linked||!!issued;
 const partyName=id=>{const row=data.parties?.find(row=>row.id===id);return row?.[languageCode==='ko'?'nameKo':languageCode==='vi'?'nameVi':'name']||row?.name||'—';};
 const selectParty=(_,row)=>setEdit(old=>{
  const partyId=row?.id||null;
  if(partyId===old.partyId)return old;
  if(!old.purchaseReview)return {...old,partyId,entryLines:old.entryLines.map(line=>({...line,
   vatRate:data.codes?.find(code=>code.id===line.transactionCodeId)?.vatEnabled?defaultVat(partyId):'0'}))};
  const review=old.purchaseReview;
  const choices=Object.fromEntries(Object.entries(review.choices).map(([id,choice])=>[id,{...choice,transactionCodeId:undefined}]));
  return {...old,partyId,purchaseReview:{...review,choices,mappedParty:null,confirmed:false}};
 });
 const selectCode=(index,code)=>setEdit(old=>{
  const review=old.purchaseReview,id=old.entryLines[index].id;
  const keepSource=review||old.direction==='PURCHASE'&&old.version&&!old.entryLines[index].transactionCodeId&&old.entryLines[index].description&&!legacyLineIds.has(id);
  const next=review?{...old,purchaseReview:{...review,confirmed:false,choices:{...review.choices,[id]:{...review.choices[id],transactionCodeId:code?'manual':undefined}}}}:old;
  return summarize(next,old.entryLines.map((row,i)=>i!==index?row:{...row,transactionCodeId:code?.id||null,code:code?.code||'',codeDescription:code?.nameEn||'',vatRate:code?.vatEnabled?(keepSource?row.vatRate:defaultVat(old.partyId)):'0',description:keepSource?row.description:code?accountingCodeDescription(code,languageCode):''}));
 });
 const saveAction=<SaveButton data-save-settlement loading={busy&&!pendingDelete.current} disabled={opening||attachmentBusy||financialOpen||!edit||legacy||readOnly||linked||!!issued||!!pendingDelete.current||!uncertain&&(!valid||!dirty&&!pending.current)} onClick={save}>{uncertain&&!pendingDelete.current?t.retry:({ko:'저장',en:'Save',vi:'Lưu'}[languageCode]||'Save')}</SaveButton>;
 const lineCurrency=row=>edit.purchaseReview?row.currencyCode:row.currencyCode||edit.currencyCode;
 const numeric=(key,label,row,index)=><DecimalAmountField label={label} required fullWidth size="small" currencyCode={key==='unitPrice'?(lineCurrency(row)):undefined} name={index?key+'-'+index:key} inputProps={{'aria-label':label}} value={row[key]??''} disabled={disabled} decimalScale={4} maxIntegerDigits={key==='quantity'?16:20} onValueChange={value=>patchLine(index,key,value)}/>;
 const settlementPicker=(<TextField select data-settlement-picker size="small" label={workflow.select} value={edit?.version?edit.id:'__new__'} slotProps={{inputLabel:{shrink:true},select:{displayEmpty:true}}} disabled={blocked||loading||loadError} sx={{width:280,maxWidth:'100%'}} onChange={event=>{const row=rows.find(row=>row.id===event.target.value);if(row)choose(row);else addSettlement();}}><MenuItem value="__new__">{workflow.registerNew}</MenuItem>{rows.map(row=><MenuItem key={row.id} value={row.id}>{settlementNumber(row)} · {partyName(row.partyId)}{row.issuedAt?' · '+workflow.issued:''}</MenuItem>)}</TextField>);
 const financialAction=<Button data-shipping-invoice-action variant="outlined" disabled={busy||opening||attachmentBusy||financialOpen||!!pendingDelete.current||!edit||(!uncertain&&(dirty||!edit.version)&&!valid)||legacy||readOnly||!canAccessPath(direction==='SALES'?'/invoices/new':'/outsourcing-record/new',auth)} onClick={continueDocument}>{uncertain&&!pendingDelete.current?t.retry:direction==='SALES'?continueLabel:(shippingFinancialText[languageCode]||shippingFinancialText.en).expense}</Button>;
 const deleteAction=<Button data-delete-settlement color="error" variant="outlined" disabled={pendingDelete.current?busy:blocked||readOnly||legacy||linked||!!issued||!!edit?.issuedAt||!edit?.version&&!dirty} onClick={removeSettlement}>{pendingDelete.current?workflow.retryDelete:workflow.delete}</Button>;
 const bodyControls=<Stack data-settlement-controls direction="row" spacing={1} alignItems="center" useFlexGap flexWrap="wrap" sx={{p:2,borderBottom:1,borderColor:'divider'}}>{settlementPicker}<Stack direction="row" spacing={1} useFlexGap flexWrap="wrap" sx={{ml:'auto !important'}}>{financialAction}{deleteAction}</Stack></Stack>;
 return <>{open&&saveActionsTarget&&createPortal(saveAction,saveActionsTarget)}<DocumentEntryWorkspace data-shipping-charges title={saveActionsTarget===undefined?names.title+' · '+job.number:undefined} titleActions={saveActionsTarget===undefined?<Stack direction="row" spacing={1}><Button disabled={blocked} onClick={close}>{t.close}</Button></Stack>:undefined}
  tools={<Stack spacing={1}><Stack direction="row" spacing={1} alignItems="center" useFlexGap flexWrap="wrap"><Tabs value={direction} onChange={(_,value)=>changeDirection(value)} aria-label={names.title}><Tab value="SALES" label={t.ar} disabled={blocked}/><Tab value="PURCHASE" label={t.ap} disabled={blocked}/></Tabs><TextField select data-settlement-bill size="small" label={names.bill} value={billScope||''} slotProps={{inputLabel:{shrink:true},select:{displayEmpty:true}}} disabled={blocked||loading} sx={{width:240,maxWidth:'100%',ml:'auto !important'}} onChange={event=>changeBill(event.target.value)}>{(data.bills||[]).map(bill=><MenuItem key={bill.id} value={bill.id}>{bill.kind==='MASTER'?'Master':'House'} · {bill.number}</MenuItem>)}<MenuItem value="">{names.whole}</MenuItem></TextField></Stack>
  {requested&&dirty&&<Button disabled={blocked||loading||readOnly} onClick={async()=>{if(await discard()&&alive.current)restoreReview(requested);}}>{inboxText[7]} · {requested.filename}</Button>}
  {inboxFailure&&<AppNotice severity="warning" action={<Button onClick={()=>setReload(n=>n+1)}>{t.retry}</Button>}>{inboxText[8]}</AppNotice>}
  {loadError&&<AppNotice cause={noticeLoadErrorCause} languageCode={languageCode} severity="error" action={<Button disabled={blocked} onClick={()=>setReload(n=>n+1)}>{t.retry}</Button>}>{t.failed}</AppNotice>}{saveError&&<AppNotice cause={noticeSaveErrorCause} languageCode={languageCode} severity="error">{typeof saveError==='string'?saveError:t.failed}</AppNotice>}{direction==='PURCHASE'&&!partyOptions.length&&!loading&&<AppNotice severity="info">{(shippingPartnerText[languageCode]||shippingPartnerText.en).required}</AppNotice>}</Stack>}
  detail={issued?<Stack><DocumentEntryCard>{bodyControls}</DocumentEntryCard><ShippingSettlementStatement issued={issued} labels={{...t,...common,...workflow,whole:names.whole,languageCode}}/></Stack>:edit?<DocumentEntryCard>
   {bodyControls}
   {!edit.billId&&edit.entryLines?.some(row=>!CURRENCY_CODES.includes(lineCurrency(row)))&&<AppNotice severity="info">{(financialWorkflowText[languageCode]||financialWorkflowText.en).unsupported}</AppNotice>}
   <Stack spacing={0} sx={{minWidth:0}} data-shipping-job-charge-editor>
    <DocumentEvidenceFiles orgId={orgId} purpose={direction==='PURCHASE'?'EXPENSE':undefined} languageCode={languageCode} value={edit.evidenceFiles||[]} previous={JSON.parse(baseline.current||'{}').evidenceFiles||[]} disabled={disabled} onBusyChange={setAttachmentBusy} onChange={files=>patch('evidenceFiles',files)} renderHeader={actions=><DocumentEntryHeader actions={actions}><Stack><LocalizedDateField data-entry-field="date" fullWidth size="small" type="date" label={common.date} value={edit.chargeDate||''} disabled={disabled} slotProps={{inputLabel:{shrink:true}}} onChange={event=>patch('chargeDate',event.target.value)}/>
    <DocumentPartyFields data-entry-field="payee" name={selectedParty?.[languageCode==='ko'?'nameKo':languageCode==='vi'?'nameVi':'name']||selectedParty?.name} nameLabel={(invoicePartyText[languageCode]||invoicePartyText.en).name}><SearchableSelect label={t.party} languageCode={languageCode} options={partyOptions} filterOptions={direction==='SALES'?filterSalesParties:undefined} value={selectedParty||null} disabled={disabled} getOptionLabel={row=>row.code||row.roles||row.name||''} lookupColumns={[{key:'code',label:(invoicePartyText[languageCode]||invoicePartyText.en).code,value:row=>[row.code,row.roles].filter(Boolean).join(' \u00b7 ')},{key:'name',label:(invoicePartyText[languageCode]||invoicePartyText.en).name,value:row=>row[languageCode==='ko'?'nameKo':languageCode==='vi'?'nameVi':'name']||row.name}]} getLookupCode={row=>row.code||row.roles||row.name} isOptionEqualToValue={(a,b)=>a.id===b.id} onChange={selectParty}/></DocumentPartyFields>
    </Stack></DocumentEntryHeader>}/>
    {direction==='PURCHASE'&&!legacy&&<PurchaseReview onQueueBusy={setQueueBusy} resume={resume?.chargeId===edit.id?resume:null} key={orgId+':'+edit.id} {...{edit,setEdit,line,summarize,orgId,job,data,disabled,languageCode}} t={{...t,...common}} confirmReplace={()=>dialogs.confirm('',{purpose:'discard'})} parties={partyOptions}/>}
    <DocumentItemsSection>
     <TableContainer data-shipping-charge-grid sx={{overflow:'auto',maxHeight:'min(50vh, 480px)'}}><DocumentEntryTable stickyHeader size="small" sx={{minWidth:1024,'& td[data-charge-amount]':{verticalAlign:'middle'},'& .MuiInputBase-input':{fontSize: 'var(--ui-body-font-size)'}}}>
      <TableHead><TableRow><TableCell sx={{width:56}}>#</TableCell><TableCell sx={{width:144}}>{workflow.code}</TableCell><TableCell>{t.description}</TableCell><TableCell sx={{width:110}}>{t.currency}</TableCell><TableCell align="right" sx={{width:100}}>{compactMeasureHeading(t.quantity)}</TableCell><TableCell sx={{width:90}}>{compactMeasureHeading(common.unit)}</TableCell><TableCell align="right" sx={{width:140}}>{t.unitPrice}</TableCell><TableCell align="right" sx={{width:100}}>VAT (%)</TableCell><TableCell sx={{width:140}} align="right">{t.amount}</TableCell><TableActionsHeader languageCode={languageCode} sx={{width:88}}/></TableRow></TableHead>
      <TableBody>{edit.entryLines.map((row,index)=><TableRow key={row.id} data-shipping-charge-line>
       <TableCell>{index+1}</TableCell><TableCell data-settlement-code><AccountingCodeField hideLabel codes={data.codes||[]} value={row.transactionCodeId} valueObject={data.codes?.find(code=>code.id===row.transactionCodeId)||(row.transactionCodeId?{id:row.transactionCodeId,code:row.code,nameEn:row.codeDescription,cashDirection:'BOTH'}:null)} languageCode={languageCode} direction={direction==='SALES'?'IN':'OUT'} transactionRole={direction==='SALES'?'CUSTOMER':undefined} disabled={disabled} onSelect={code=>selectCode(index,code)}/></TableCell><TableCell><TextField label={t.description} fullWidth size="small" name={index?'description-'+index:'description'} value={row.description} disabled={disabled||!row.transactionCodeId&&!legacyLineIds.has(row.id)} slotProps={{htmlInput:{maxLength:500,'aria-label':t.description}}} onChange={event=>patchLine(index,'description',event.target.value)}/></TableCell>
       <TableCell><TextField data-line-currency select fullWidth size="small" label={t.currency} value={lineCurrency(row)} disabled={disabled} onChange={event=>patchLine(index,'currencyCode',event.target.value)}>{!data.currencies.filter(currency=>CURRENCY_CODES.includes(currency.code)).some(currency=>currency.code===(lineCurrency(row)))&&<MenuItem value={lineCurrency(row)} disabled>{lineCurrency(row)}</MenuItem>}{data.currencies.filter(currency=>CURRENCY_CODES.includes(currency.code)).map(currency=><MenuItem key={currency.code} value={currency.code}>{currency.code}</MenuItem>)}</TextField></TableCell><TableCell align="right">{numeric('quantity',t.quantity,row,index)}</TableCell><TableCell><Autocomplete freeSolo size="small" sx={{'& .MuiOutlinedInput-root.MuiAutocomplete-inputRoot':{height:'var(--ui-control-height, 36px)',padding:'0 8px','@media (pointer:coarse)':{height:'max(36px, var(--ui-control-height, 36px))'}},'& .MuiOutlinedInput-root .MuiAutocomplete-input':{padding:'0 4px'}}} options={data.units||[]} getOptionLabel={unit=>typeof unit==='string'?unit:unit.code||unit.nameEn||unit.name||''} inputValue={row.quantityUnit||''} disabled={disabled} onInputChange={(_,value,reason)=>{if(reason!=='reset')patchLine(index,'quantityUnit',value);}} onChange={(_,value)=>patchLine(index,'quantityUnit',typeof value==='string'?value:value?.code||'')} renderInput={params=><TextField {...params} label={common.unit} size="small" inputProps={{...params.inputProps,maxLength:80,'aria-label':common.unit}}/>}/></TableCell><TableCell align="right">{numeric('unitPrice',t.unitPrice,row,index)}</TableCell>
       <TableCell align="right"><DecimalAmountField size="small" fullWidth inputProps={{'aria-label':'VAT (%)'}} value={row.vatRate??'0'} disabled={disabled||!data.codes?.find(code=>code.id===row.transactionCodeId)?.vatEnabled&&!(edit.purchaseReview&&row.vatRate==='')} onValueChange={value=>patchLine(index,'vatRate',value)}/></TableCell><TableCell data-charge-amount align="right"><Typography variant="body2" sx={{whiteSpace:'nowrap',textAlign:'right',fontVariantNumeric:'tabular-nums'}}>{row.amount===''?'\u2014':currencySymbol(lineCurrency(row))+' '+formatShippingCharge(shippingChargeGross({...row,currencyCode:lineCurrency(row)}))}</Typography></TableCell>
       <TableActionsCell showOpen={false} languageCode={languageCode}><AddActionButton aria-label={t.add} disabled={disabled||edit.entryLines.length>=50} onClick={()=>setEdit(old=>summarize(old,[...old.entryLines.slice(0,index+1),line(row.currencyCode||old.currencyCode),...old.entryLines.slice(index+1)]))}/><DeleteActionButton disabled={disabled||edit.entryLines.length===1} onClick={()=>setEdit(old=>summarize(old,old.entryLines.filter((_,i)=>i!==index)))}/></TableActionsCell>
      </TableRow>)}</TableBody>
     </DocumentEntryTable></TableContainer>

    </DocumentItemsSection>
    <DocumentEntrySummary totals={<Box data-shipping-charge-total>{shippingChargeTotals(edit.entryLines.map(row=>({...row,amount:shippingChargeGross({...row,amount:row.amount||'0',currencyCode:lineCurrency(row)}),direction,currencyCode:lineCurrency(row)}))).map(total=><DocumentCurrencyTotal key={total.currencyCode} currency={total.currencyCode} totalLabel={t.amount} total={formatShippingCharge(direction==='SALES'?total.sales:total.purchase)}/>)}</Box>}><TranslatedRemarkField kind="SHIPPING_CHARGE" id={edit.id} languageCode={languageCode} data-settlement-remark label={workflow.remark} multiline minRows={2} maxRows={3} value={edit.remark||''} disabled={disabled} inputProps={{maxLength:5000}} onChange={event=>patch('remark',event.target.value)}/></DocumentEntrySummary>
   </Stack>
  </DocumentEntryCard>:null}
 />{financialOpen&&<ShippingFinancialIssue key={orgId+':'+edit.id} orgId={orgId} charge={edit} languageCode={languageCode} onState={setFinancialState} onClose={()=>{setFinancialOpen(false);setFinancialState({busy:false,uncertain:false});}} onLinked={result=>{const fields=result.kind==='INVOICE'?(result.issued?{invoiceId:result.id}:{invoiceDraftId:result.id}):{expenseRequestId:result.id};setData(old=>({...old,rows:old.rows.map(row=>row.id===edit.id?{...row,...fields}:row)}));setEdit(old=>{const next={...old,...fields};baseline.current=JSON.stringify(next);return next;});}}/>}</>;
}
