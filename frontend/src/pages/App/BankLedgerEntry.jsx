import {explainUserNotice} from '../../utils/userNotice';
import AccountingReviewNotes from '../../components/AccountingReviewNotes';
import PersonalDocumentDrafts from '../../components/PersonalDocumentDrafts';
import {isDefinitiveRequestError} from '../../utils/requestFailure.mjs';
import PageActions from '../../components/PageActions';
import TranslatedRemarkField from '../../components/TranslatedRemarkField';
import ReadOnlyField from '../../components/ReadOnlyField';
import LedgerAppEvidencePicker from '../../components/LedgerAppEvidencePicker';
import DocumentItemsSection from '../../components/DocumentItemsSection';
import DocumentEntrySummary,{DocumentCurrencyTotal} from '../../components/DocumentEntrySummary';
import DocumentEvidenceFiles from '../../components/DocumentEvidenceFiles';
import {documentEvidence,validDocumentEvidence,documentEvidenceText} from '../../utils/documentEvidence.mjs';
import LedgerReferences from '../../components/LedgerReferences';
import {ledgerReferenceText} from '../../utils/ledgerReferences.mjs';
import {ledgerExpenseSelectionAmount} from '../../utils/ledgerExpenseRows.mjs';
import {accountingRemarkText} from '../../constants/accountingRemark';
import {appendExpenseRemark} from '../../utils/ledgerExpenseRemark.mjs';
import {materialLineSelection} from '../../utils/materialLineSelection.mjs';
import MaterialSelectionDialog from '../../components/MaterialSelectionDialog';
import {materialItemName,materialItemSpec} from '../../constants/materialItems';
import {expensePaymentChecks} from '../../utils/expensePaymentChecks.mjs';
import {expensePaymentChecksText} from '../../constants/expensePaymentChecks';
import {ledgerExpenseCorrectionText} from '../../constants/ledgerExpenseCorrection';
import {expenseCodeCorrectionInput} from '../../utils/ledgerExpenseCodeCorrection.mjs';
import {changeApprovalError} from '../../constants/changeApprovals';
import {ledgerInputIssue} from '../../utils/ledgerInputIssue.mjs';
import {updateLedgerVat,syncLedgerBankFees,ledgerTaxPayload,splitLedgerGross,splitExpenseGross,validLedgerTax} from '../../utils/ledgerVat.mjs';
import {ledgerIsExchangeCode,ledgerTransferCurrency} from '../../utils/ledgerFlow.mjs';
import {ledgerFlowText} from '../../constants/ledgerFlow';
import {syncSingleExpenseAllocations} from '../../utils/ledgerExpenseAllocation.mjs';
import {paymentAllocationAmount} from '../../utils/expensePaymentSchedule.mjs';
import {ledgerEntryTotals} from '../../utils/ledgerEntryTotals.mjs';
import {formatLedgerMoney} from '../../utils/bankLedgerMoney.mjs';
import ApprovalLineSummary from '../../components/ApprovalLineSummary';
import {approvalStepLabels} from '../../utils/approvalStepState.mjs';
import DocumentEntryHeader from '../../components/DocumentEntryHeader';
import CustomDatePicker from '../../components/CustomDatePicker';
import {ledgerRegistrationText} from '../../constants/ledgerRegistration';
import {approvalBandText} from '../../constants/approvalBands';
import {ledgerDocumentPartyMismatch} from '../../utils/ledgerCounterparty.mjs';
import ChangeApprovalDialog from '../../components/ChangeApprovalDialog';
import {changeApprovalText} from '../../constants/changeApprovals';
import React,{useEffect,useRef,useState} from 'react';
import {useLocation,useParams} from 'react-router-dom';
import LedgerEntryGrid from '../../components/LedgerEntryGrid';
import {Box,Button,Paper,Stack,TextField} from '@mui/material';
import Alert from "../../components/AppNotice";
import AppPageContainer from '../../components/AppPageContainer';
import PageContentStack from '../../components/PageContentStack';
import SaveButton from '../../components/SaveButton';
import useUnsavedChanges from '../../hooks/useUnsavedChanges';
import {useAuth} from '../../context/AuthContext';
import {useLanguage} from '../../context/LanguageContext';
import {useAppActions} from '../../context/AppContext';
import {useRequestScopeContext} from '../../context/RequestScopeContext';
import {requestJSON,buildQueryString} from '../../utils/apiClient';
import {emitWorkspaceDataChanged} from '../../utils/workspaceDataEvents';
import {bankLedgerMessages} from '../../constants/bankLedgerMessages';
import {ledgerEvidenceText} from '../../constants/ledgerEvidence';
import {ledgerWorkspaceText} from '../../constants/ledgerWorkspace';
import {ledgerEntryText} from '../../constants/ledgerEntry';
const isEmptyEvidenceRow=row=>row.entryKind==='BANK'&&!row.isExisting&&!row.feeForClientKey&&!row.document&&!row.evidenceNumber&&!row.amount&&!row.accountingCodeId&&!row.counterparty&&!row.purpose;
const today=()=>new Date().toLocaleDateString('sv-SE',{timeZone:'Asia/Ho_Chi_Minh'});
const newRow=(accountId='')=>({clientKey:crypto.randomUUID(),entryKind:'BANK',accountId,transactionDate:today(),direction:'IN',amount:'',transferAmount:'',purpose:'',accountingCodeId:'',evidenceType:'INVOICE',evidenceNumber:'',paymentScheduleId:'',expenseItems:[],document:null,counterparty:null});
const snapshot=(rows,remark='',evidenceFiles=[])=>JSON.stringify({rows,remark,evidenceFiles});

const ledgerFormRows=(sources,options)=>sources.flatMap(source=>{const main={...newRow(source.accountId),documentId:source.documentId,managementNumber:source.managementNumber,expenseRequestNumbers:source.expenseRequestNumbers,invoiceNumbers:source.invoiceNumbers,evidenceFilename:source.evidenceFilename,isExisting:true,expenseComparison:source.expenseComparison,originalAccountingCodeId:source.accountingCodeId,materialItemWasRequired:Boolean(source.materialItemId),taxInclusiveAmount:true,transactionDate:source.transactionDate,direction:source.direction,amount:source.amount,...(Number(source.discountAmount)>0?{discountAmount:String(source.discountAmount)}:{}),...(source.subtotal==null?{}:{subtotal:String(source.subtotal),vatRate:String(source.vatRate),vatAmount:String(source.vatAmount)}),transferAmount:source.transferAmount||'',transferCurrencyCode:source.transferCurrencyCode||'',purpose:source.purpose,accountingCodeId:source.accountingCodeId||source.expenseItems?.[0]?.accountingCode?.id||'',materialItemId:source.materialItemId||null,materialItemSnapshot:source.materialItemSnapshot||null,evidenceType:source.evidenceType,evidenceNumber:source.evidenceNumber,paymentScheduleId:source.paymentScheduleId||'',expenseItems:source.expenseItems.map(item=>({...item,taxInclusiveAmount:true})),document:source.document,counterparty:source.counterparty?{...source.counterparty,...(source.transferCurrencyCode?{currencyCode:source.transferCurrencyCode}:{})}:null};const details=source.settlementLines.length?source.settlementLines:Number(source.bankFee)>0?[{kind:'FEE',amount:source.bankFee,purpose:'',accountingCodeId:''}]:[];const bankFees=(source.bankFees||[]).map(fee=>({...newRow(source.accountId),clientKey:crypto.randomUUID(),feeForClientKey:main.clientKey,transactionDate:source.transactionDate,direction:'OUT',amount:fee.amount,evidenceType:'BANK_FEE',evidenceNumber:'',accountingCodeId:fee.accountingCodeId||options.find(code=>code.code==='BNFE')?.id||''}));const next=[main,...bankFees,...details.map(line=>({clientKey:crypto.randomUUID(),parentClientKey:main.clientKey,entryKind:line.kind,amount:line.amount,purpose:line.purpose,accountingCodeId:line.kind==='FEE'?(options.find(code=>code.code==='BNFE')?.id||line.accountingCodeId||''):line.accountingCodeId||options.find(code=>code.code==='BDEE')?.id||''}))];return next;});
export default function BankLedgerEntry(){const {activeOrgId}=useAuth(),{entryId}=useParams();return <Entry key={activeOrgId+':'+(entryId||'new')} orgId={activeOrgId} entryId={entryId}/>;}
function Entry({orgId,entryId}){
 const personalDraft=useRef(null),[personalDraftBusy,setPersonalDraftBusy]=useState(false);
 const [appEvidenceOpen,setAppEvidenceOpen]=useState(false);
 const location=useLocation(),path=useRef(location.pathname+location.search),{navigateToPath,showNotification}=useAppActions(),{active}=useRequestScopeContext(),activeRef=useRef(active);activeRef.current=active;
 const {languageCode}=useLanguage(),t=bankLedgerMessages[languageCode]||bankLedgerMessages.en,e=ledgerEvidenceText[languageCode]||ledgerEvidenceText.en,w=ledgerWorkspaceText[languageCode]||ledgerWorkspaceText.en,l=ledgerEntryText[languageCode]||ledgerEntryText.en;
 const [expenseCodeRevision,setExpenseCodeRevision]=useState(0),[codeCorrectionSummary,setCodeCorrectionSummary]=useState('');
 const correctionScope=useRef(orgId);correctionScope.current=orgId;
 const [vatSettings,setVatSettings]=useState(null),[loadRevision,setLoadRevision]=useState(0);
 const [sourceDrafter,setSourceDrafter]=useState(null),[approvalData,setApprovalData]=useState(null),[approvalSelection,setApprovalSelection]=useState({}),[approvalPreview,setApprovalPreview]=useState(null);
 const reg=ledgerRegistrationText[languageCode]||ledgerRegistrationText.en,bands=approvalBandText[languageCode]||approvalBandText.en;
 const sourceRevision=useRef(null),changeRef=useRef(null),materialRef=useRef(null);const [parties,setParties]=useState([]);
 const [remark,setRemark]=useState('');
 const [codes,setCodes]=useState([]),[loading,setLoading]=useState(true),[loadError,setLoadError]=useState(false),[accounts,setAccounts]=useState([]),[rows,setRows]=useState(()=>[newRow(new URLSearchParams(location.search).get('accountId')||'')]),[expanded,setExpanded]=useState({}),[error,setError]=useState(''),[errorRow,setErrorRow]=useState(null),[saving,setSaving]=useState(false),[uncertain,setUncertain]=useState(false);
 const canonicalSourceId=useRef(entryId);
 const [attachmentBusy,setAttachmentBusy]=useState(false);
 const [evidenceFiles,setEvidenceFiles]=useState([]),[originalEvidenceFiles,setOriginalEvidenceFiles]=useState([]);
 const initial=useRef(snapshot(rows)),batchKey=useRef(crypto.randomUUID()),busy=useRef(false),locked=personalDraftBusy||saving||uncertain||loading||loadError;
 useUnsavedChanges(snapshot(rows,remark,evidenceFiles)!==initial.current||uncertain||attachmentBusy);
 useEffect(()=>{if(!orgId)return;let live=true;setLoading(true);setLoadError(false);setError('');Promise.all([requestJSON('/bank-ledger/accounts'+buildQueryString({orgId}),{skipCache:true}),requestJSON('/transaction-codes'+buildQueryString({orgId,forAccounting:'1'}),{skipCache:true}),entryId?requestJSON('/bank-ledger/entries/'+entryId+buildQueryString({orgId}),{skipCache:true}):null,requestJSON('/bank-ledger/counterparties'+buildQueryString({orgId}),{skipCache:true}),requestJSON('/approval-action-settings'+buildQueryString({orgId,menu:'BANK_LEDGER',operation:entryId?'UPDATE':'CREATE'}),{skipCache:true}),requestJSON('/app-settings'+buildQueryString({orgId}),{skipCache:true})]).then(([result,options,source,partyOptions,approvalSettings,settings])=>{if(!live)return;setVatSettings(settings);setApprovalData(approvalSettings);setAccounts(result.accounts);setCodes(options);setParties(partyOptions);if(source){setSourceDrafter(source.drafter);canonicalSourceId.current=source.id||entryId;sourceRevision.current=source.revision;const next=ledgerFormRows(source.documentRows||[source],options);const files=documentEvidence(source,(source.documentRows||[source]).filter(row=>row.evidenceType==='FILE'&&row.counterparty?.kind!=='ACCOUNT'));setEvidenceFiles(files);setOriginalEvidenceFiles(files);setRows(next);setRemark(source.purpose||'');initial.current=snapshot(next,source.purpose||'',files);setCodes(current=>[...current,...[source.accountingCode,...source.settlementLines.map(line=>line.accountingCode),...(source.bankFees||[]).map(fee=>fee.accountingCode)].filter(option=>option&&!current.some(row=>row.id===option.id))]);}}).catch(err=>{if(live){setLoadError(true);setError(explainUserNotice(err, t.errors[err.message]||t.failed, languageCode));}}).finally(()=>{if(live)setLoading(false);});return()=>{live=false;};},[orgId,entryId,loadRevision]);
 const correctExpenseCode=async(itemId,codeId)=>{
  if(busy.current||locked||attachmentBusy)return;
  const company=orgId;busy.current=true;setSaving(true);setError('');
  try{
   const form=await requestJSON('/expense-request-editor/cost/'+encodeURIComponent(itemId)+buildQueryString({orgId:company}),{skipCache:true});
   if(correctionScope.current!==company||!activeRef.current)return;
   const selectedCode=codes.find(code=>code.id===codeId),item=form.items.find(line=>line.itemId===itemId);
   let material;
   if(selectedCode?.base?.materialSettings?.enabled){
    material=await materialRef.current.prepare({baseId:selectedCode.baseId,value:item.materialItemId,snapshot:item.materialItemSnapshot});
    if(!material||correctionScope.current!==company||!activeRef.current)return;
    if(item.unitId&&item.unitId!==material.unitId)throw Error('PAID_MATERIAL_UNIT_MISMATCH');
   }
   const input=expenseCodeCorrectionInput(form,itemId,codeId,crypto.randomUUID(),{entryId:canonicalSourceId.current||entryId,revision:sourceRevision.current},material);
   const correctionText=ledgerExpenseCorrectionText[languageCode]||ledgerExpenseCorrectionText.en;
   setCodeCorrectionSummary([correctionText.scope,form.managementNumber,material?[materialItemName(material,languageCode),material.data?.itemOwnerSnapshot?.name,materialItemSpec(material)].filter(Boolean).join(' / '):null,[form.items.find(line=>line.itemId===itemId)?.transactionCode?.code,codes.find(code=>code.id===codeId)?.code].filter(Boolean).join(' -> ')].filter(Boolean).join('\n'));
   const result=await changeRef.current.prepare(input);
   if(!result||correctionScope.current!==company)return;
   showNotification(correctionText.submitted,'success');
   const replacement=result.result?.entryReplacements?.find(row=>row.originalEntryId===(canonicalSourceId.current||entryId));
   if(replacement&&snapshot(rows,remark,evidenceFiles)===initial.current&&activeRef.current)navigateToPath('/bank-ledger/edit/'+replacement.replacementEntryId,{closeTabId:path.current,skipUnsavedChangesCheck:true});
  }catch(err){if(correctionScope.current===company)setError(explainUserNotice(err, changeApprovalError(err,changeApprovalText[languageCode]||changeApprovalText.en), languageCode));}
  finally{busy.current=false;if(correctionScope.current===company){setSaving(false);setExpenseCodeRevision(n=>n+1);}}
 };
 const mutate=fn=>{if(locked)return;setErrorRow(null);setError('');batchKey.current=crypto.randomUUID();setRows(current=>syncLedgerBankFees(syncSingleExpenseAllocations(fn(current),accounts),accounts));};
 const edit=(key,patch)=>mutate(current=>current.map(row=>{if(row.clientKey!==key)return row;const next=updateLedgerVat(row,patch,codes.find(code=>code.id===(patch.accountingCodeId??row.accountingCodeId)),accounts.find(account=>account.id===(patch.accountId??row.accountId))?.currencyCode||row.document?.currencyCode,vatSettings?.defaultVatRate);if('accountingCodeId' in patch&&!ledgerIsExchangeCode(codes.find(code=>code.id===next.accountingCodeId))&&next.counterparty?.kind==='ACCOUNT'&&ledgerTransferCurrency(next,accounts,parties)!==accounts.find(account=>account.id===next.accountId)?.currencyCode){next.counterparty=null;next.transferAmount='';next.transferCurrencyCode='';delete next.flowFrom;delete next.flowTo;}if(row.feeForClientKey&&'accountId' in patch){delete next.flowFrom;delete next.flowTo;}return next;}));
 const selectAccountingCode=async(row,selected)=>{
  if(busy.current||locked||attachmentBusy)return;
  if(row.entryKind!=='BANK'||row.evidenceType!=='FILE'||row.counterparty?.kind==='ACCOUNT'||!selected?.base?.materialSettings?.enabled){edit(row.clientKey,{accountingCodeId:selected?.id||'',materialItemId:null,materialItemSnapshot:null});return;}
  const company=orgId;busy.current=true;setSaving(true);setError('');
  let material;
  try{material=await materialRef.current.prepare({context:'LEDGER',baseId:selected.baseId,value:row.materialItemId,snapshot:row.materialItemSnapshot});}
  finally{busy.current=false;if(correctionScope.current===company){setSaving(false);setExpenseCodeRevision(n=>n+1);}}
  if(material&&correctionScope.current===company&&activeRef.current)edit(row.clientKey,{accountingCodeId:selected.id,...materialLineSelection(row,material)});
 };
 const resetEvidence=(key,patch,notify=false)=>{if(notify&&rows.some(row=>row.clientKey===key&&(row.document||row.evidenceNumber)))showNotification(l.evidenceReset,'warning');mutate(current=>current.filter(row=>row.parentClientKey!==key).map(row=>row.clientKey===key?{...row,...patch,discountAmount:undefined,...(patch.accountId&&accounts.find(account=>account.id===patch.accountId)?.currencyCode!==accounts.find(account=>account.id===row.accountId)?.currencyCode?{subtotal:undefined,vatRate:row.vatRate,vatAmount:undefined}:{}),document:null,expenseRequestNumbers:[],invoiceNumbers:[],evidenceFilename:undefined,materialItemId:null,materialItemSnapshot:null,paymentScheduleId:'',counterparty:patch.evidenceType==='ADJUSTMENT'?null:('counterparty' in patch?patch.counterparty:row.counterparty),evidenceNumber:'',expenseItems:[]}:row));setExpanded(current=>({...current,[key]:true}));};
 const selectDocument=(row,document)=>{if(row.document?.id===document.id&&row.document?.version===document.version){edit(row.clientKey,{document});return;}if(row.evidenceType==='EXPENSE')setRemark(current=>appendExpenseRemark(current,document));resetEvidence(row.clientKey,{});edit(row.clientKey,{document,expenseRequestNumbers:row.evidenceType==='EXPENSE'?[document.reference]:[],invoiceNumbers:row.evidenceType==='INVOICE'?[document.reference]:[],taxInclusiveAmount:true,counterparty:row.counterparty||document.counterparty||null,...('flowFrom' in row||'flowTo' in row?row.direction==='OUT'?{flowTo:row.counterparty||document.counterparty||null}:{flowFrom:row.counterparty||document.counterparty||null}:{}),evidenceNumber:row.evidenceType==='INVOICE'?document.reference:row.evidenceType==='OPENING'?document.id:'',...(row.evidenceType==='INVOICE'&&document.accountingCodeId?{accountingCodeId:document.accountingCodeId,...(splitLedgerGross(row.amount||document.remaining,document.vatRate,accounts.find(account=>account.id===row.accountId)?.currencyCode||document.currencyCode)||{})}:{}),...(row.evidenceType==='PAYROLL'?{accountingCodeId:document.accountingCodeId,direction:'OUT'}:{}),...(row.evidenceType==='EXPENSE'&&document.items?.[0]?.accountingCode?.id?{accountingCodeId:document.items[0].accountingCode.id}:{}),...(row.evidenceType==='OPENING'?{accountingCodeId:document.accountingCodeId,direction:document.side==='AR'?'IN':'OUT'}:{}),amount:ledgerExpenseSelectionAmount(row,document),...(row.evidenceType==='INVOICE'&&(document.vatRate??row.vatRate)!=null?splitLedgerGross(row.amount||document.remaining,document.vatRate??row.vatRate,accounts.find(account=>account.id===row.accountId)?.currencyCode||document.currencyCode)||{}:{}),paymentScheduleId:'',expenseItems:document.paymentSchedule?.length?[]:document.items?.map(item=>({itemId:item.id,amount:item.remaining,taxInclusiveAmount:true,...(item.vatRate==null?{}:splitExpenseGross(item.remaining,item.vatRate,accounts.find(account=>account.id===row.accountId)?.currencyCode||document.currencyCode)||{}),label:item.description,materialItemId:item.materialItemId,materialItemSnapshot:item.materialItemSnapshot,accountingCode:item.accountingCode}))||[]});};
 const addChild=(parent,kind)=>{if(rows.length>=50){showNotification(l.limit,'warning');return;}mutate(current=>{if(current.length>=50)return current;const index=current.findLastIndex(row=>row.clientKey===parent.clientKey||row.parentClientKey===parent.clientKey);return [...current.slice(0,index+1),{clientKey:crypto.randomUUID(),parentClientKey:parent.clientKey,entryKind:kind,amount:'',purpose:'',accountingCodeId:codes.find(code=>code.code===(kind==='FEE'?'BNFE':'BDEE'))?.id||''},...current.slice(index+1)];});};
 const addFee=(parent,amount)=>{if(locked)return null;const existing=rows.find(row=>row.feeForClientKey===parent.clientKey||row.parentClientKey===parent.clientKey&&row.entryKind==='FEE');if(existing)return existing;if(!codes.some(code=>code.code==='BNFE'&&code.isActive!==false&&code.base?.isActive!==false)){setError(t.errors.LEDGER_BANK_FEE_CODE_UNAVAILABLE);return null;}if(rows.length>=50){showNotification(l.limit,'warning');return null;}const fee={...newRow(parent.accountId),amount,feeForClientKey:parent.clientKey,direction:'OUT',transactionDate:parent.transactionDate,evidenceType:'BANK_FEE',evidenceNumber:'',accountingCodeId:codes.find(code=>code.code==='BNFE')?.id||''};mutate(current=>{const index=current.findIndex(row=>row.clientKey===parent.clientKey);return [...current.slice(0,index+1),fee,...current.slice(index+1)];});return fee;};
 const addRow=sourceKey=>{if(locked)return;if(rows.length>=50){showNotification(l.limit,'warning');return;}mutate(current=>{if(current.length>=50)return current;const source=current.find(row=>row.clientKey===sourceKey)||current.find(row=>row.entryKind==='BANK'),index=current.findLastIndex(row=>row.clientKey===source?.clientKey||row.parentClientKey===source?.clientKey);return [...current.slice(0,index+1),{...newRow(source?.accountId),direction:source?.direction||'IN',transactionDate:source?.transactionDate??today()},...current.slice(index+1)];});};
 const totals=ledgerEntryTotals(rows,accounts,parties);
 const payload=()=>rows.map(row=>row.entryKind==='BANK'?{clientKey:row.clientKey,entryKind:'BANK',...(row.feeForClientKey?{feeForClientKey:row.feeForClientKey}:{}),...ledgerTaxPayload(row),...(row.discountAmount!=null?{discountAmount:row.discountAmount}:{}),...(row.counterparty?{counterparty:row.counterparty}:{}),...(row.counterparty?.kind==='ACCOUNT'?{transferCurrencyCode:ledgerTransferCurrency(row,accounts,parties)}:{}),accountId:row.accountId,transactionDate:row.transactionDate,direction:row.direction,amount:row.amount,...(row.counterparty?.kind==='ACCOUNT'&&ledgerTransferCurrency(row,accounts,parties)!==accounts.find(a=>a.id===row.accountId)?.currencyCode?{transferAmount:row.transferAmount}:{}),purpose:remark,remark,accountingCodeId:Number(row.accountingCodeId),...(row.evidenceType==='FILE'&&row.counterparty?.kind!=='ACCOUNT'&&'materialItemId' in row?{materialItemId:row.materialItemId,materialVariantId:row.materialItemSnapshot?.variantId??null,materialVariantRevision:row.materialItemSnapshot?.variantRevision??null}:{}),evidenceType:row.evidenceType,evidenceNumber:row.evidenceNumber,...(row.evidenceType==='OPENING'?{openingItemId:row.document?.id}:{}),...(row.evidenceType==='PAYROLL'?{payrollItemId:row.document?.id}:{}),expenseRequestId:row.evidenceType==='EXPENSE'?row.document?.id:undefined,expenseVersion:row.document?.version,...(row.paymentScheduleId?{paymentScheduleId:row.paymentScheduleId}:{}),expenseItems:row.expenseItems.map(item=>({...ledgerTaxPayload(item),itemId:item.itemId,amount:paymentAllocationAmount(item.amount,accounts.find(account=>account.id===row.accountId)?.currencyCode)}))}:{...row,accountingCodeId:Number(row.accountingCodeId)});
 const hasTransactionDate=Boolean(rows[0]?.transactionDate);
 const approvalSignature=JSON.stringify({evidenceFiles,rows:rows.filter(row=>row.entryKind==='BANK').map(({clientKey,accountId,transactionDate,direction,amount,discountAmount,transferAmount,evidenceType,evidenceNumber,document,paymentScheduleId,expenseItems,counterparty,materialItemId})=>({clientKey,accountId,transactionDate,direction,amount,discountAmount,transferAmount,evidenceType,evidenceNumber,document,paymentScheduleId,expenseItems,counterparty,materialItemId})),selection:approvalSelection,revision:approvalData?.settings?.revision});
 useEffect(()=>{if(entryId||loading||loadError||!rows[0]?.accountId)return;setApprovalPreview(null);if(!hasTransactionDate)return;let live=true;const timer=setTimeout(()=>requestJSON('/change-approval-preview'+buildQueryString({orgId}),{method:'POST',body:JSON.stringify({menu:'BANK_LEDGER',operation:'CREATE',sourceKind:'batch',sourceId:batchKey.current,payload:{documentVersion:1,evidenceFiles,schemaVersion:2,accountingCodeVersion:1,clientKey:batchKey.current,rows:payload()},selection:approvalSelection,selectionOnly:true})}).then(preview=>{if(live)setApprovalPreview(preview);}).catch(()=>{if(live)setApprovalPreview(null);}),200);return()=>{live=false;clearTimeout(timer);};},[orgId,entryId,loading,loadError,approvalSignature]);
 const submit=async event=>{event.preventDefault();if(busy.current||attachmentBusy||!hasTransactionDate)return;setError('');setErrorRow(null);
  if(!remark.trim()){setError((accountingRemarkText[languageCode]||accountingRemarkText.en).required);return;}
  const invalidTax=rows.findIndex(row=>{if(row.entryKind!=='BANK')return false;const currency=accounts.find(account=>account.id===row.accountId)?.currencyCode||row.document?.currencyCode;return !validLedgerTax(row,codes.find(code=>code.id===row.accountingCodeId),currency)||(row.expenseItems||[]).some(item=>!validLedgerTax(item,item.accountingCode||codes.find(code=>code.id===row.accountingCodeId),currency,true));});
  if(invalidTax>=0){setErrorRow(rows[invalidTax].clientKey);setError([t.errors.LEDGER_INVALID_VAT,rows[invalidTax].evidenceType==='EXPENSE'?t.errors.expenseVatLimit:''].join(' ').trim());return;
  }
  const zeroTax=rows.findIndex(row=>row.evidenceType==='EXPENSE'&&row.expenseItems?.some(item=>item.vatRate!=null&&Number(item.vatRate)===0&&Number(row.document?.items?.find(cost=>cost.id===item.itemId)?.vatRate)>0));
  if(zeroTax>=0){setErrorRow(rows[zeroTax].clientKey);setError(t.errors.LEDGER_EXPENSE_VAT_MISMATCH);return;}
  const issue=ledgerInputIssue(rows,accounts,parties,evidenceFiles,originalEvidenceFiles,codes);
  if(issue){setErrorRow(rows[issue.index].clientKey);setError(issue);return;}
  const wrongParty=rows.findIndex(ledgerDocumentPartyMismatch);
  if(wrongParty>=0){setErrorRow(rows[wrongParty].clientKey);setError(w.row+' '+(wrongParty+1)+': '+t.errors.LEDGER_COUNTERPARTY_MISMATCH);document.querySelector('[data-ledger-entry-row="'+wrongParty+'"]')?.scrollIntoView({block:'center',behavior:'smooth'});return;}
  busy.current=true;setSaving(true);try{
   const body={documentVersion:1,evidenceFiles,schemaVersion:2,accountingCodeVersion:1,clientKey:batchKey.current,rows:payload()};
   if(entryId){const result=await changeRef.current.prepare({menu:'BANK_LEDGER',operation:'UPDATE',sourceKind:'ledger',sourceId:canonicalSourceId.current||entryId,revision:sourceRevision.current,payload:body});if(!result)return;}else {const result=await changeRef.current.prepare({menu:'BANK_LEDGER',operation:'CREATE',sourceKind:'batch',sourceId:body.clientKey,payload:body,selection:approvalSelection});
    if(!result)return;}
   await personalDraft.current?.clear().catch(()=>{});
   const next=[newRow()];initial.current=snapshot(next);setRows(next);setEvidenceFiles([]);setOriginalEvidenceFiles([]);setRemark('');batchKey.current=crypto.randomUUID();setUncertain(false);setExpanded({});emitWorkspaceDataChanged({orgId,source:'bank-ledger',topics:['bank-ledger']});if(activeRef.current)navigateToPath('/bank-ledger',{closeTabId:path.current,skipUnsavedChangesCheck:true});
  }catch(err){const unknown=!isDefinitiveRequestError(err);setUncertain(unknown);const match=/^LEDGER_ROW:(\d+):(.+)$/.exec(err.message||'');if(match){const index=Number(match[1])-1;const failed=rows[index];if(failed){setErrorRow(failed.clientKey);document.querySelector('[data-ledger-entry-row="'+index+'"]')?.scrollIntoView({block:'center',behavior:'smooth'});}}setError(explainUserNotice(err, unknown?t.uncertain:match?`${w.row} ${match[1]}: ${t.errors[match[2]]||(ledgerFlowText[languageCode]||ledgerFlowText.en)[match[2]]||w.rowError}`:t.errors[err.message]||(ledgerFlowText[languageCode]||ledgerFlowText.en)[err.message]||w.batchError, languageCode));}finally{busy.current=false;setSaving(false);}
 };
 const checks=expensePaymentChecks(rows),checkText=expensePaymentChecksText[languageCode]||expensePaymentChecksText.en;
 const applyEvidenceDocuments=(type,documents)=>{
  if(locked||attachmentBusy||!activeRef.current)return;
  const available=[...rows],plans=[];
  for(const document of documents){
   if(available.some(row=>row.evidenceType===type&&row.document?.id===document.id&&(row.document?.currencyCode||accounts.find(account=>account.id===row.accountId)?.currencyCode)===document.currencyCode))continue;
   const empty=available.find(row=>isEmptyEvidenceRow(row)&&(!row.accountId||accounts.find(account=>account.id===row.accountId)?.currencyCode===document.currencyCode)),preferred=empty||available.find(row=>row.entryKind==='BANK'&&!row.feeForClientKey);
   if(!empty&&available.length>=50)return;
   const account=accounts.find(account=>account.id===preferred?.accountId&&account.currencyCode===document.currencyCode);
   const target={...newRow(account?.id||''),...(empty?{clientKey:empty.clientKey}:{}),transactionDate:rows[0]?.transactionDate??today(),direction:document.direction,evidenceType:type};
   plans.push({empty,target,document});
   if(empty)available.splice(available.indexOf(empty),1,{...target,document});else available.push({...target,document});

  }
  for(const {empty,target,document} of plans){mutate(current=>empty?current.map(row=>row.clientKey===empty.clientKey?target:row):[...current,target]);selectDocument(target,document);}
 };
 const errorText=error?.field?`${w.row} ${error.rowNumber}${error.fee?' / '+l.bankFeeLabel:''}: ${w.inputIssues[error.field]}`:error;
 return <AppPageContainer keyboardEntry title={entryId?l.editTitle:t.addEntry} titleActions={<PageActions secondary={<>{!entryId&&<PersonalDocumentDrafts key={orgId} controller={personalDraft} orgId={orgId} kind="BANK_LEDGER" languageCode={languageCode} disabled={saving||uncertain||loading||loadError||attachmentBusy} onBusy={setPersonalDraftBusy} value={{rows,remark,evidenceFiles,approvalSelection,batchKey:batchKey.current}} onSaved={()=>{initial.current=snapshot(rows,remark,evidenceFiles);}} onRestore={value=>{setRows(value.rows);setRemark(value.remark);setEvidenceFiles(value.evidenceFiles);setApprovalSelection(value.approvalSelection);batchKey.current=value.batchKey;initial.current=snapshot(value.rows,value.remark,value.evidenceFiles);}}/>}<Button disabled={locked} onClick={()=>navigateToPath('/bank-ledger',{closeTabId:path.current})}>{t.cancel}</Button></>} primary={<SaveButton type="submit" form="ledger-entry-form" loading={saving} disabled={personalDraftBusy||loading||loadError||attachmentBusy||!accounts.length||!hasTransactionDate}>{uncertain?t.retry:t.save}</SaveButton>}/> }><PageContentStack>{error&&<Alert severity={error?.field?"warning":"error"} action={loadError?<Button onClick={()=>setLoadRevision(value=>value+1)}>{t.retry}</Button>:undefined}>{errorText}</Alert>}
 {checks.vat&&<Alert severity="warning">{checkText.vat}</Alert>}{checks.difference&&<Alert severity="warning">{checkText.difference}</Alert>}
 <Box component="form" id="ledger-entry-form" onSubmit={submit} noValidate><Paper variant="outlined" sx={{overflow:'hidden',borderRadius:2.5}}>
 {appEvidenceOpen&&<LedgerAppEvidencePicker linkedRows={entryId?rows:[]} directFiles={entryId?evidenceFiles:[]} orgId={orgId} editingEntryId={canonicalSourceId.current||entryId} languageCode={languageCode} maxSelected={50-rows.length+rows.filter(isEmptyEvidenceRow).length} onSelectMany={applyEvidenceDocuments} disabled={locked||attachmentBusy} onClose={()=>setAppEvidenceOpen(false)}/>}
 <DocumentEvidenceFiles registered={rows.some(row=>Boolean(row.document||row.evidenceNumber))} onOpenAppEvidence={()=>setAppEvidenceOpen(true)} orgId={orgId} purpose="BANK_LEDGER" onBusyChange={setAttachmentBusy} value={evidenceFiles} previous={originalEvidenceFiles} disabled={locked} languageCode={languageCode} managementNumber={rows[0]?.managementNumber} onChange={files=>{batchKey.current=crypto.randomUUID();setEvidenceFiles(files);}} renderHeader={actions=><DocumentEntryHeader actions={actions} approval={<ApprovalLineSummary cells={[{key:'drafter',label:bands.drafter,name:(entryId&&snapshot(rows,remark,evidenceFiles)===initial.current?sourceDrafter?.name:approvalData?.drafter?.name)||'\u2014',status:'drafter',stateLabel:(approvalStepLabels[languageCode]||approvalStepLabels.en)[entryId&&snapshot(rows,remark,evidenceFiles)===initial.current?'submitted':'draft']},...(approvalPreview?.stages||approvalData?.settings?.registrationStages||[]).map((stage,index,array)=>({key:stage.key||index,label:index===array.length-1?bands.final:bands.middle,name:stage.name||[bands[stage.role],stage.gradeMatch==='ANY'?reg.ANY:[approvalData?.grades?.find(g=>g.id===(stage.minimumGradeId||stage.gradeId))?.[languageCode==='ko'?'nameKo':languageCode==='vi'?'nameVi':'nameEn'],stage.gradeMatch==='MINIMUM'?reg.above:null].filter(Boolean).join(' ')].filter(Boolean).join(' / '),status:'unconfirmed'}))]} languageCode={languageCode} disabled={locked||attachmentBusy||!rows[0]?.accountId} onClick={async()=>{const body={documentVersion:1,evidenceFiles,schemaVersion:2,accountingCodeVersion:1,clientKey:batchKey.current,rows:payload()};const result=await changeRef.current.prepare({menu:'BANK_LEDGER',operation:entryId?'UPDATE':'CREATE',sourceKind:entryId?'ledger':'batch',sourceId:canonicalSourceId.current||entryId||body.clientKey,revision:sourceRevision.current,payload:body,selection:approvalSelection,selectionOnly:true});if(result){setApprovalSelection(result.selection);setApprovalPreview(result.preview);}}} label={reg.approval}/>} >
 <Stack spacing={1.5}><CustomDatePicker allowEmpty label={t.transactionDate} value={rows[0]?.transactionDate} adapterLocale={languageCode} maxDate={today()} disabled={locked} slotProps={{textField:{fullWidth:true,size:'small'}}} onChange={(date,context)=>{const transactionDate=date?.isValid()&&!context?.validationError?date.format('YYYY-MM-DD'):'';mutate(current=>current.map(row=>row.entryKind==='BANK'?{...row,transactionDate}:row));}}/>
 <ReadOnlyField data-entry-field="number" label={(ledgerReferenceText[languageCode]||ledgerReferenceText.en).number} value={rows[0]?.managementNumber||(ledgerReferenceText[languageCode]||ledgerReferenceText.en).automatic}/>
 {entryId&&<LedgerReferences fields row={{...rows[0],managementNumber:null}} languageCode={languageCode}/>}
 </Stack>
 </DocumentEntryHeader>}/>
 <DocumentItemsSection><LedgerEntryGrid editingEntryId={canonicalSourceId.current||entryId} documentEvidence onAccountingCodeSelect={selectAccountingCode} onExpenseCodeChange={entryId?correctExpenseCode:undefined} expenseCodeRevision={expenseCodeRevision} defaultVatRate={vatSettings?.defaultVatRate} errorRow={errorRow} errorMessage={errorText} rows={rows} accounts={accounts} codes={codes} parties={parties} documentRemark onAddRow={addRow} headerFields languageCode={languageCode} orgId={orgId} locked={locked} expanded={expanded} setExpanded={setExpanded} edit={edit} resetEvidence={resetEvidence} selectDocument={selectDocument} addChild={addChild} onAddFee={addFee} mutate={mutate}/></DocumentItemsSection>
 <DocumentEntrySummary remarkNotes={entryId?<AccountingReviewNotes orgId={orgId} path={"/bank-ledger/edit/"+(canonicalSourceId.current||entryId)} languageCode={languageCode}/>:undefined} data-testid="ledger-summary" totalsProps={{'data-testid':'ledger-totals'}} totals={totals.map(total=><Box key={total.currency} data-currency={total.currency}><DocumentCurrencyTotal currency={total.currency} rows={[{key:'incoming',label:t.IN,value:formatLedgerMoney(total.incoming,total.currency)},{key:'outgoing',label:t.OUT,value:formatLedgerMoney(total.outgoing,total.currency)}]} totalLabel={l.netChange} total={formatLedgerMoney(total.net,total.currency)}/></Box>)}>
  <TranslatedRemarkField kind={rows[0]?.documentId?"BANK_LEDGER":"BANK_ENTRY"} id={rows[0]?.documentId||entryId} languageCode={languageCode} fullWidth multiline minRows={4} required placeholder={(accountingRemarkText[languageCode]||accountingRemarkText.en).hint} error={Boolean(error||checks.difference)&&!remark.trim()} label={checks.difference?checkText.reason:l.documentRemark} value={remark} disabled={locked} inputProps={{maxLength:1000}} onChange={event=>{if(locked)return;batchKey.current=crypto.randomUUID();setRemark(event.target.value);}}/>
 </DocumentEntrySummary>
 </Paper></Box><MaterialSelectionDialog ref={materialRef} orgId={orgId} languageCode={languageCode}/><ChangeApprovalDialog onLedgerPreviewError={err=>setError(explainUserNotice(err,changeApprovalError(err,changeApprovalText[languageCode]||changeApprovalText.en),languageCode))} summary={codeCorrectionSummary} ref={changeRef} orgId={orgId} languageCode={languageCode}/></PageContentStack></AppPageContainer>;
}
