import {expenseOwnerFailureText} from '../../constants/expenseOwnerFailure';
import {usePageDialogs} from '../../components/PageDialogProvider';
import BulkExpenseApprovals from '../../components/BulkExpenseApprovals';
import SearchableSelect from '../../components/SearchableSelect';
import {expenseBulkText} from '../../constants/expenseBulk';
import {bulkPayeeLines,bulkExpenseEntries,changeExpenseLines} from '../../utils/expenseBulk.mjs';
import {explainUserNotice} from '../../utils/userNotice';
import AccountingReviewNotes from '../../components/AccountingReviewNotes';
import PersonalDocumentDrafts from '../../components/PersonalDocumentDrafts';
import TranslatedRemarkField from '../../components/TranslatedRemarkField';
import ExpenseEntryTable from '../../components/ExpenseEntryTable';
import {uploadDeferredEvidence} from '../../utils/deferredEvidence.mjs';
import DocumentEntryCard from '../../components/DocumentEntryCard';
import DocumentEntrySummary,{DocumentCurrencyTotal} from '../../components/DocumentEntrySummary';
import PageActions from '../../components/PageActions';
import DocumentItemsSection from '../../components/DocumentItemsSection';
import {getRowActionsLabel} from '../../constants/rowActions';
import DocumentEvidenceFiles from '../../components/DocumentEvidenceFiles';
import {evidenceSplitError} from '../../constants/evidenceSplit';
import {validDocumentEvidence,documentEvidenceText} from '../../utils/documentEvidence.mjs';
import LocalizedDateField from '../../components/LocalizedDateField';
import {accountingRemarkText} from '../../constants/accountingRemark';
import {materialItemText} from '../../constants/materialItems';
import useWorkspaceRefreshOnEvent from '../../hooks/useWorkspaceRefreshOnEvent';
import {accountingCompactText} from '../../constants/accountingCompact';
import {paymentScheduleError} from '../../utils/expensePaymentSchedule.mjs';
import {expensePaymentText} from '../../constants/expensePaymentSchedule';
import ReadOnlyField from '../../components/ReadOnlyField';
import {cashScheduleText} from '../../constants/cashSchedule';
import ChangeApprovalDialog from '../../components/ChangeApprovalDialog';
import {changeApprovalText} from '../../constants/changeApprovals';
import DocumentEntryHeader from '../../components/DocumentEntryHeader';
import {ledgerEvidenceText,ledgerEvidenceErrors} from '../../constants/ledgerEvidence';
import ExpenseApprovalActions from '../../components/ExpenseApprovalActions';
import { useRequestScopeContext } from '../../context/RequestScopeContext';
import ExpenseApprovalSettings from '../../components/ExpenseApprovalSettings';
import {approvalSettingsText} from '../../constants/approvalSettings';
import {documentNumberError,documentNumberText} from '../../constants/documentNumber';
import { ENTITY_TEXT } from '../../constants/entityProfile';
import PageContentStack from '../../components/PageContentStack';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useParams,useLocation } from 'react-router-dom';
import {Button,Stack,TableBody,TableCell,TableContainer,TableHead,TableRow,TextField} from '@mui/material';
import Alert from "../../components/AppNotice";
import { DragDropContext, Draggable, Droppable } from '@hello-pangea/dnd';
import AppPageContainer from '../../components/AppPageContainer';
import SaveButton from '../../components/SaveButton';
import { getUiMessage } from '../../constants/uiMessages';
import ExpensePayeePicker,{payeeAccountPath} from '../../components/ExpensePayeePicker';
import { EXPENSE_LOOKUP_TEXT } from '../../constants/expenseLookup';
import './expenseRequests.css';

import ExpenseRequestLine from '../../components/ExpenseRequestLine';
import { useManagementPeriod } from '../../context/ManagementPeriodContext';
import { useAuth } from '../../context/AuthContext';
import { canAccessFeature } from '../../utils/accessControl';
import { useLanguage } from '../../context/LanguageContext';
import { useAppActions } from '../../context/AppContext';
import useUnsavedChanges from '../../hooks/useUnsavedChanges';
import { EXPENSE_REQUEST_TEXT, EXPENSE_HEADER_TEXT } from '../../constants/expenseRequest';
import { requestJSON, buildQueryString } from '../../utils/apiClient';
import { formatCurrency } from '../../utils/currencyFormat';
import { expenseTotalsByCurrency, expenseLinePayload, expenseEvidenceOnlyChange, newExpenseLine, expenseCodeForLine, inputMode } from '../../utils/expenseRequest.mjs';
import {TRANSACTION_TEXT} from '../../components/OutsourcingServiceDialog';
import { emitWorkspaceDataChanged, subscribeWorkspaceDataChanged, WORKSPACE_DATA_TOPICS } from '../../utils/workspaceDataEvents';

const ENTRY_TITLES = { ko: '비용 신청 등록', en: 'New Payment Request', vi: 'Tạo đề nghị thanh toán' };
const EDIT_TITLES = { ko: '비용 신청 상세', en: 'Payment Request Details', vi: 'Chi tiết đề nghị thanh toán' };
const LOCKED_TEXT = { ko: '최종 마감된 주문의 비용 신청은 수정할 수 없습니다.', en: 'This request is read-only because its order is finally locked.', vi: 'Không thể sửa đề nghị vì đơn hàng đã khóa quyết toán.' };
const CHANGED_TEXT = { ko: '다른 사용자가 신청서를 수정했습니다. 화면을 다시 열어 최신 내용을 확인한 뒤 저장해 주세요.', en: 'This request was changed by another user. Reopen it to review the latest version before saving.', vi: 'Đề nghị đã được người khác sửa. Vui lòng mở lại để kiểm tra phiên bản mới nhất trước khi lưu.' };
const FORM_TEXT={ko:{auto:'등록 시 자동 부여',required:'필수 입력 항목을 확인해 주세요',number:'관리번호는 자동으로 부여됩니다.'},en:{auto:'Assigned automatically on registration',required:'Please complete the required fields',number:'Management numbers are assigned automatically.'},vi:{auto:'Tự động cấp khi đăng ký',required:'Vui lòng điền các trường bắt buộc',number:'Mã quản lý được cấp tự động.'}};

export const REQUEST_FORM_TEXT = EXPENSE_REQUEST_TEXT;
const today = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Ho_Chi_Minh' });
const newDocument = () => { const date = today(); return { evidenceFiles:[], originalEvidenceFiles:[], managementNumber:'', scheduledPaymentDate:'', remark: '', approverEmployeeIds: [], approvalSelection:null, requestDate: date, partnerOrgId: '', clientKey: crypto.randomUUID(), items: [newExpenseLine()] }; };
const documentSnapshot = form => JSON.stringify({bulkMode:form.bulkMode,bulkPayeeIds:form.bulkPayeeIds,bulkApprovalSelections:form.bulkApprovalSelections,bulkRowPayees:form.items.map(line=>line.payeeKey),evidenceFiles:form.evidenceFiles,managementNumber:form.managementNumber,scheduledPaymentDate:form.scheduledPaymentDate,remark:form.remark,approverEmployeeIds:form.approverEmployeeIds,approvalSelection:form.approvalSelection,requestDate:form.requestDate,partnerOrgId:form.partnerOrgId,payeeEmployeeId:form.payeeEmployeeId,items:form.items.map(expenseLinePayload)});

export default function TransactionRequestEntry() {
  const personalDraft=useRef(null),[personalDraftBusy,setPersonalDraftBusy]=useState(false);
  const { sourceKind, sourceId } = useParams();
  const location=useLocation(),shippingChargeId=new URLSearchParams(location.search).get('shippingChargeId'),shippingSource=useRef(null);
  const { active: isTabActive } = useRequestScopeContext();
  const isTabActiveRef = useRef(isTabActive), mountedRef = useRef(true);
  isTabActiveRef.current = isTabActive;
  useEffect(()=>{mountedRef.current=true;return()=>{mountedRef.current=false;};},[]);
  const editing = Boolean(sourceKind && sourceId);
  const formPath = editing ? `/outsourcing-record/edit/${encodeURIComponent(sourceKind)}/${encodeURIComponent(sourceId)}` : '/outsourcing-record/new';
  const editorPath = editing ? `/expense-request-editor/${encodeURIComponent(sourceKind)}/${encodeURIComponent(sourceId)}` : '/expense-requests';
  const authState = useAuth();
  const { activeOrgId, activeProfile } = authState, { languageCode } = useLanguage();
  const period = useManagementPeriod(), { navigateToPath, showNotification } = useAppActions();
  const labels = EXPENSE_REQUEST_TEXT[languageCode] || EXPENSE_REQUEST_TEXT.ko;
  const header = EXPENSE_HEADER_TEXT[languageCode] || EXPENSE_HEADER_TEXT.en;
  const formText=FORM_TEXT[languageCode]||FORM_TEXT.en;
  const bankText = ENTITY_TEXT[languageCode] || ENTITY_TEXT.en;
  const isServiceCompany=activeProfile?.orgType==='SERVICE';
  const canReadOrders = !isServiceCompany && canAccessFeature('ORDER', authState);
  const dialogs=usePageDialogs();
  const bulkApprovalRef=useRef(null);
  const bulkText=expenseBulkText[languageCode]||expenseBulkText.en;
  const approvalRef=useRef(null),changeRef=useRef(null),saveLock=useRef(false);
  const [payeeBanks, setPayeeBanks] = useState({ entityId: null, accounts: [], loaded: false });
  const [bankReload,setBankReload] = useState(0);
  useEffect(()=>subscribeWorkspaceDataChanged(detail=>{
    if(Number(detail?.orgId)===Number(activeOrgId) && detail?.topics?.includes('business-partners'))setBankReload(value=>value+1);
  }),[activeOrgId]);
  const lookup = EXPENSE_LOOKUP_TEXT[languageCode] || EXPENSE_LOOKUP_TEXT.ko;
  const organizationRef = useRef(activeOrgId);
  const tableContainerRef = useRef(null), dragColumnWidths = useRef([]);
  organizationRef.current = activeOrgId;
  const [form, setForm] = useState(newDocument), [data, setData] = useState({ partners: [], codes: [], orders: [], settings: { defaultVatRate: '10' } });
  const [loading, setLoading] = useState(true), [loadError, setLoadError] = useState(false), [reload, setReload] = useState(0);
 const [noticeLoadErrorCause,setNoticeLoadErrorCause]=useState(null);
  const documentScope = `${activeOrgId}:${editorPath}:${reload}`;
  const [loadedDocumentScope, setLoadedDocumentScope] = useState(null);
  const documentLoading = editing && loadedDocumentScope !== documentScope;
  const [attachmentBusy,setAttachmentBusy]=useState(false);
  const [saving, setSaving] = useState(false), [error, setError] = useState(''), [submission, setSubmission] = useState(null), [statuses, setStatuses] = useState({});
  const [validationAttempt,setValidationAttempt]=useState(0),[validation,setValidation]=useState(''),[approvalStatus,setApprovalStatus]=useState(null);
  const [initialSnapshot,setInitialSnapshot] = useState(()=>documentSnapshot(newDocument()));
  const dirty = documentSnapshot(form) !== initialSnapshot;
  useWorkspaceRefreshOnEvent({orgId:activeOrgId,topics:['bank-ledger','ledger-entries','expense-requests','expense-approvals'],isActive:isTabActive&&editing,isBlocked:dirty||saving||attachmentBusy,onRefresh:()=>setReload(value=>value+1)});
  useWorkspaceRefreshOnEvent({orgId:activeOrgId,topics:['business-partners','expense-settings','accounting-codes'],isActive:isTabActive,isBlocked:dirty||saving||attachmentBusy,onRefresh:async()=>{const [partners,codes]=await Promise.all([requestJSON('/expense-payees'+buildQueryString({orgId:activeOrgId}),{skipCache:true}),requestJSON('/transaction-codes'+buildQueryString({orgId:activeOrgId,forExpenseRequest:'1'}),{skipCache:true})]);setData(previous=>({...previous,partners,codes}));}});
  useUnsavedChanges(dirty||attachmentBusy);
  useEffect(() => { const draft=newDocument();shippingSource.current=null;setForm(draft);setInitialSnapshot(documentSnapshot(draft));setStatuses({}); setApprovalStatus(null); setSubmission(null); setError(''); setSaving(false); }, [activeOrgId,sourceKind,sourceId,shippingChargeId]);
  useEffect(() => {
    let alive = true; setLoading(true); (setNoticeLoadErrorCause(null), setLoadError(false));
    const query = buildQueryString({ orgId: activeOrgId });
    Promise.all([
      ...['expense-payees','transaction-codes','app-settings','orders','expense-units'].map(path => !canReadOrders && path==='orders' ? Promise.resolve([]) : requestJSON(`/${path}${path === 'transaction-codes' ? buildQueryString({orgId:activeOrgId,forExpenseRequest:'1'}) : query}`, { skipCache: true })),
      editing ? requestJSON(`${editorPath}${query}`,{skipCache:true}).then(loaded=>{
        if(alive){
          const draft={...loaded,originalEvidenceFiles:loaded.evidenceFiles||[],approvalSelection:loaded.approvalSelection||null,clientKey:crypto.randomUUID(),items:loaded.items.map(item=>({...newExpenseLine(),...item,key:crypto.randomUUID()}))};
          setForm(draft);setInitialSnapshot(documentSnapshot(draft));setLoadedDocumentScope(documentScope);
        }
        return loaded;
      }) : Promise.resolve(null),
      ...(!editing&&shippingChargeId?[requestJSON('/shipping-requests/charge-sources/'+encodeURIComponent(shippingChargeId)+query,{skipCache:true}).then(charge=>{if(charge.direction!=='PURCHASE')throw new Error('SHIPPING_CHARGE_DOCUMENT_SCOPE');if(alive&&!shippingSource.current){shippingSource.current=charge;const seeded={...newDocument(),partnerOrgId:charge.partyId||'',evidenceFiles:charge.evidenceFiles||[],originalEvidenceFiles:[],remark:charge.remark||charge.description,items:(charge.items||[{quantity:charge.quantity,unitPrice:charge.unitPrice}]).map(item=>({...newExpenseLine(),transactionCodeId:item.transactionCodeId||null,currency:item.currencyCode||charge.currencyCode,description:item.description||'',quantity:item.quantity,unitPrice:item.unitPrice,vatRate:item.vatRate??'0',details:{reference:charge.jobNumber}}))};setForm(seeded);setInitialSnapshot(documentSnapshot(seeded));}return charge;})]:[]),
    ])
      .then(([partners,codes,settings,orders,units,loaded]) => { if (alive) {
        if (loaded?.partner && !partners.some(row=>row.id===loaded.partner.id)) partners=[...partners,{...loaded.partner,isActive:false}];
        setData({ partners, codes, settings, units, orders: orders.filter(row => row.ownerOrgId === Number(activeOrgId)) });
      } })
      .catch((noticeFailure) => { if (alive) (setNoticeLoadErrorCause(noticeFailure), setLoadError(true)); }).finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [activeOrgId, reload,editing,editorPath,canReadOrders,shippingChargeId]);
  const update = patch => {if(personalDraftBusy)return;setValidation('');setForm(current => ({ ...current, ...patch }));};
  const changeLine = useCallback((key, patch) => {setValidation('');setForm(current => ({ ...current,
    items:changeExpenseLines(current.items,key,patch,current.bulkMode) }));}, []);
  const lineStatus = useCallback((key, valid) => setStatuses(current => current[key] === valid ? current : { ...current, [key]: valid }), []);
  const reorderLines = ({ source, destination }) => {
    if (disabled || !destination || source.index === destination.index) return;
    setForm(current => {
      const items = [...current.items];
      const [moved] = items.splice(source.index, 1);
      items.splice(destination.index, 0, moved);
      return { ...current, items };
    });
  };
  const removeLine = key => {
    const target = form.items.find(line=>line.key===key);
    if (disabled || form.items[0]?.key === key || target?.sourceRecordId && !target.itemId) return;
    setForm(current => current.items[0]?.key === key ? current : { ...current, items: current.items.filter(line => line.key !== key) });
  };
  const totals = useMemo(() => expenseTotalsByCurrency(form.items), [form.items]);
  const partner = data.partners.find(row => row.id === (form.payeeEmployeeId?`EMP:${form.payeeEmployeeId}`:form.partnerOrgId));
  const bulkPayees=(form.bulkPayeeIds||[]).map(id=>data.partners.find(row=>row.id===id)).filter(Boolean);
  const [bulkBanks,setBulkBanks]=useState(null);
  const bulkScope=JSON.stringify([activeOrgId,form.bulkMode,form.bulkPayeeIds]);
  useEffect(()=>{let alive=true;setBulkBanks(null);if(!form.bulkMode||!bulkPayees.length)return;
   Promise.all(bulkPayees.map(payee=>requestJSON(payeeAccountPath(payee)+buildQueryString({orgId:activeOrgId}),{skipCache:true}).then(result=>({id:payee.id,accounts:result.accounts||[]})))).then(rows=>{if(alive)setBulkBanks({scope:bulkScope,rows});}).catch(()=>{if(alive)setBulkBanks({scope:bulkScope,rows:[]});});
   return()=>{alive=false;};
  },[bulkScope,bankReload]);
  const bulkValid=form.bulkMode&&bulkPayees.length===form.bulkPayeeIds?.length&&form.items.length===bulkPayees.length&&new Set(form.items.map(line=>line.payeeKey)).size===form.items.length&&form.items.every(line=>bulkPayees.some(payee=>payee.id===line.payeeKey&&payee.isActive!==false))&&new Set(form.items.map(line=>line.transactionCodeId)).size===1;
  const applyPayees=async(payees,accounts,multiple)=>{
   const items=multiple?bulkPayeeLines(form,payees,partner):[{...(form.items.find(line=>line.payeeKey===payees[0]?.id)||form.items[0]),payeeKey:undefined}];
   const removed=form.items.filter(line=>!items.some(next=>next.key===line.key));
   if(removed.some(line=>line.unitPrice||line.transactionCodeId)&&!await dialogs.confirm(bulkText.discard))return false;
   if(organizationRef.current!==activeOrgId||!mountedRef.current)return false;
   const selected=payees[0];update({bulkMode:multiple,bulkPayeeIds:multiple?payees.map(row=>row.id):[],bulkApprovalSelections:{},items,partnerOrgId:selected?.employeeId?null:selected?.id||null,payeeEmployeeId:selected?.employeeId||null});
   setPayeeBanks({entityId:selected?.id,accounts:accounts[selected?.id]||[],loaded:true});return true;
  };

  useEffect(() => {
    let alive = true;
    setPayeeBanks({entityId:partner?.id,accounts:[],loaded:false});
    if (partner?.id) requestJSON(`${payeeAccountPath(partner)}${buildQueryString({orgId:activeOrgId})}`,{skipCache:true})
      .then(result=>{if(alive)setPayeeBanks({entityId:partner.id,accounts:result.accounts,loaded:true});})
      .catch(()=>{if(alive)setPayeeBanks({entityId:partner.id,accounts:[],loaded:false,error:true});});
    return ()=>{alive=false;};
  },[partner?.id,activeOrgId,bankReload,form.bulkMode]);
  const bankAccounts = payeeBanks.entityId === partner?.id ? payeeBanks.accounts : [];
  const hasPayeeBank = form.bulkMode?bulkBanks?.scope===bulkScope&&bulkBanks.rows.length===bulkPayees.length&&bulkBanks.rows.every(row=>row.accounts.length>0):bankAccounts.length>0;
  const disabled = personalDraftBusy || loading || loadError || saving || Boolean(submission) || Boolean(form.readOnly);
  const remarkValid=Boolean(form.remark?.trim())&&(form.remark||'').length<=500;
  const evidenceOnly=editing&&expenseEvidenceOnlyChange(documentSnapshot(form),initialSnapshot);
  const evidenceValid=validDocumentEvidence(form.evidenceFiles||[],form.originalEvidenceFiles||[],true);
  const valid = evidenceValid && (evidenceOnly || hasPayeeBank && !period.loading && !period.error && (form.paidCorrectionOnly||remarkValid) && partner?.isActive &&
    form.requestDate && (!period.startDate || form.requestDate >= period.startDate) && form.items.every(line => statuses[line.key])&&(!form.bulkMode||bulkValid));
  const money = (value, currency) => formatCurrency(value, { currencyCode: currency, languageCode });
  const close = () => navigateToPath('/outsourcing-record', { label: labels.document, closeTabId: formPath });
  const addLine = sourceKey => {
    if(disabled||form.bulkMode)return;
    if(form.items.length>=50){showNotification(labels.limit,'warning');return;}
    setForm(current=>{if(current.items.length>=50)return current;const index=current.items.findIndex(line=>line.key===sourceKey);return {...current,items:[...current.items.slice(0,index+1),newExpenseLine(),...current.items.slice(index+1)]};});
  };
  const addProcess = sourceKey => {
    if(disabled)return;if(form.items.length>=50){showNotification(labels.limit,'warning');return;}
    setForm(current=>{
      if(current.items.length>=50)return current;
      const index=current.items.findIndex(line=>line.key===sourceKey),source=current.items[index];
      if(!source || data.codes.find(code=>code.id===source.transactionCodeId)?.base?.entryMode!=='PROCESS')return current;
      const next={...newExpenseLine(),transactionCodeId:source.transactionCodeId,description:source.description,currency:source.currency,vatRate:source.vatRate,
        workOrderId:data.orders.some(order=>order.dbId===source.workOrderId)?source.workOrderId:'',expandLinks:true};
      return {...current,items:[...current.items.slice(0,index+1),next,...current.items.slice(index+1)]};
    });
  };
  const save = async () => {
    if(attachmentBusy)return;
    if(!submission&&!evidenceOnly&&!form.scheduledPaymentDate&&!form.paidCorrectionOnly){setError((cashScheduleText[languageCode]||cashScheduleText.en).invalid);return;}
    if (saveLock.current || disabled && !submission || saving || !submission && valid && editing && !dirty) return;
    if(!submission&&!valid){
      setValidationAttempt(value=>value+1);
      const missing=[];
      if(form.bulkMode&&!bulkValid)missing.push(bulkText.duplicate);
      if(!form.paidCorrectionOnly&&!remarkValid)missing.push(header.remark);
      if(!form.requestDate||period.startDate&&form.requestDate<period.startDate)missing.push(labels.date);
      if(!partner?.isActive)missing.push(labels.payee);
      if(!hasPayeeBank)missing.push(bankText.required);
      const detailLabels={...(TRANSACTION_TEXT[languageCode]||TRANSACTION_TEXT.en),reference:(ledgerEvidenceText[languageCode]||ledgerEvidenceText.en).supplierReference,evidenceFile:(ledgerEvidenceText[languageCode]||ledgerEvidenceText.en).reference};
      if(!evidenceValid)missing.push((documentEvidenceText[languageCode]||documentEvidenceText.en).required);
      form.items.forEach((line,index)=>{
        if(statuses[line.key])return;
        const code=expenseCodeForLine(line,data.codes.find(code=>code.id===line.transactionCodeId)),fields=[];
        if(!code)fields.push(labels.code);
        if(line.materialSelectionRequired&&!line.materialItemSnapshot?.variantId||code?.base?.materialSettings?.enabled&&!line.materialItemId&&(!line.itemId||line.materialItemWasRequired))fields.push((materialItemText[languageCode]||materialItemText.en).title);
        if(!Number(line.quantity)||Number(line.quantity)<0)fields.push(labels.quantity);
        if(!Number(line.unitPrice)||Number(line.unitPrice)<0)fields.push(labels.price);
        for(const key of ['order','style','process'])if(inputMode(code,key)==='REQUIRED'&&!line[{order:'workOrderId',style:'styleId',process:'styleProcessId'}[key]]&&!(key==='process'&&line.styleProcessIds?.length))fields.push(labels[key]);

        for(const key of (code?.base?.requiredFields||[]).filter(key=>!['reference','evidenceFile'].includes(key)))if(!line.details?.[key]?.trim())fields.push(detailLabels[key]||key);
        if(code?.base?.requiredFields?.includes('length')&&!line.details?.height&&!(line.itemId&&['length','width','height'].every(key=>(line.details?.[key]||'')===(line.originalDetails?.[key]||''))))fields.push(detailLabels.height);
        if(code?.base?.entryMode==='PROCESS'&&!line.assignmentPlanId)fields.push(labels.assignment);
        missing.push(`${labels.row} ${index+1}: ${fields.join(', ')||labels.invalid}`);
      });
      setValidation(`${formText.required}: ${missing.join(' / ')}`);
      setTimeout(()=>tableContainerRef.current?.querySelector('input[required]:invalid')?.focus(),0);
      return;
    }
    const scheduleLine=!evidenceOnly&&form.items.find(line=>paymentScheduleError(line.paymentSchedule,expenseTotalsByCurrency([line])));
    const scheduleError=scheduleLine?paymentScheduleError(scheduleLine.paymentSchedule,expenseTotalsByCurrency([scheduleLine])):null;
    if(form.bulkMode&&(!bulkValid||form.evidenceFiles?.some(file=>file.sourceId))){setValidation(form.evidenceFiles?.some(file=>file.sourceId)?bulkText.source:bulkText.duplicate);return;}
    if(scheduleError){setValidation((expensePaymentText[languageCode]||expensePaymentText.en)[scheduleError]);return;}
    setValidation('');
    saveLock.current=true;
    try {
    const selection=submission?(submission.entries?Object.fromEntries(form.items.map((line,index)=>[line.key,submission.entries[index]?.approvalSelection])):submission.approvalSelection):editing?(form.approvalSelection||{}):form.bulkMode?await bulkApprovalRef.current?.prepare():await approvalRef.current?.prepare();
    if(selection==null||organizationRef.current!==activeOrgId||!mountedRef.current)return;
    let body = submission || { ...(!editing&&shippingSource.current?{shippingChargeId:shippingSource.current.id,shippingChargeVersion:shippingSource.current.version}:{}),evidenceFiles:form.evidenceFiles||[], scheduledPaymentDate:form.scheduledPaymentDate||null, remark: form.remark, approverEmployeeIds: form.approverEmployeeIds, approvalSelection:selection, automaticRequestDate:true, partnerOrgId:form.partnerOrgId||null,...(form.payeeEmployeeId?{payeeEmployeeId:form.payeeEmployeeId}:{}), clientKey: form.clientKey, ...(editing ? {revision:form.revision,version:form.version} : {}), items: form.items.map(expenseLinePayload) };
    if(!submission&&form.bulkMode)body={...body,items:undefined,partnerOrgId:undefined,payeeEmployeeId:undefined,approvalSelection:undefined,entries:bulkExpenseEntries(form.items,bulkPayees,selection)};
    if(!submission&&evidenceOnly)body={evidenceOnly:true,evidenceFiles:body.evidenceFiles,clientKey:body.clientKey,revision:body.revision,version:body.version};
    setSubmission(body); setSaving(true); setError('');
    try {
      const evidenceFiles=await uploadDeferredEvidence(body.evidenceFiles||[],payload=>{if(organizationRef.current!==activeOrgId||!mountedRef.current)throw Object.assign(Error('AbortError'),{name:'AbortError'});return requestJSON('/evidence-attachments'+buildQueryString({orgId:activeOrgId,purpose:'EXPENSE'}),{method:'POST',body:JSON.stringify({...payload,expenseDocument:{documentKey:body.clientKey,...(editing?{sourceKind,sourceId,revision:body.revision,version:body.version}:{})}})});},(pending,ready)=>{
        if(organizationRef.current===activeOrgId&&mountedRef.current)setForm(current=>({...current,evidenceFiles:current.evidenceFiles.map(item=>item.path===pending.path?ready:item)}));
      });
      if(organizationRef.current!==activeOrgId||!mountedRef.current)return;
      body={...body,evidenceFiles};setSubmission(body);
      if(editing){const request=await changeRef.current.prepare({menu:'EXPENSE',operation:'UPDATE',sourceKind,sourceId,revision:form.revision,version:form.version,payload:body});if(!request){setSubmission(null);return;}}else await requestJSON(`${form.bulkMode?'/expense-requests/bulk':editorPath}${buildQueryString({orgId:activeOrgId})}`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
      emitWorkspaceDataChanged({ orgId: activeOrgId, topics: ['expense-approvals',WORKSPACE_DATA_TOPICS.ORDERS, WORKSPACE_DATA_TOPICS.ASSIGNMENT_BOARD], source: 'transaction-request' });
      if (organizationRef.current !== activeOrgId || !mountedRef.current) return;
      await personalDraft.current?.clear().catch(()=>{});
      setInitialSnapshot(documentSnapshot({...form,evidenceFiles:body.evidenceFiles,approvalSelection:selection})); showNotification(editing?(changeApprovalText[languageCode]||changeApprovalText.en).submitted:labels.saved, 'success');
      if (isTabActiveRef.current) navigateToPath('/outsourcing-record', {label:labels.document,closeTabId:formPath,skipUnsavedChangesCheck:true});
    } catch (failure) {
      if (organizationRef.current !== activeOrgId || !mountedRef.current) return;
      if ([400,403,404,409,422].includes(failure.status)) {
        setSubmission(null);
        const code=failure.details?.error || failure.message;
        if(String(code).startsWith('BULK_EXPENSE_')){setError(code==='BULK_EXPENSE_INVALID_SOURCE'?bulkText.source:bulkText.duplicate);return;}
        const line=String(code).match(/^EXPENSE_LINE:(\d+):(.+)$/);
        if(evidenceSplitError(code,languageCode)){setError(explainUserNotice(failure, evidenceSplitError(code,languageCode), languageCode));return;}
        if((line?.[2]||code)==='MATERIAL_UNIT_OWNER_UNAVAILABLE'){setError(explainUserNotice(failure, expenseOwnerFailureText[languageCode]||expenseOwnerFailureText.en, languageCode));return;}
        if((line?.[2]||code)==='MATERIAL_ITEM_REQUIRED'){setError(explainUserNotice(failure, (materialItemText[languageCode]||materialItemText.en).required, languageCode));return;}
        if((line?.[2]||code)==='INVALID_MATERIAL_ITEM'){setError(explainUserNotice(failure, (materialItemText[languageCode]||materialItemText.en).changed, languageCode));return;}
        if((changeApprovalText[languageCode]||changeApprovalText.en)[code]){setError(explainUserNotice(failure, (changeApprovalText[languageCode]||changeApprovalText.en)[code], languageCode));return;}
        if(['INVALID_EXPENSE_PAYMENT_SCHEDULE','EXPENSE_PAYMENT_SCHEDULE_TOTAL_MISMATCH','EXPENSE_PAYMENT_SCHEDULE_REFERENCED'].includes(code)){const t=expensePaymentText[languageCode]||expensePaymentText.en;setError(explainUserNotice(failure, code==='EXPENSE_PAYMENT_SCHEDULE_TOTAL_MISMATCH'?t.mismatch:code==='EXPENSE_PAYMENT_SCHEDULE_REFERENCED'?t.referenced:t.invalid, languageCode));return;}
        if(code==='INVALID_EXPENSE_REMARK'){setError(explainUserNotice(failure, labels.required+' (REMARK)', languageCode));return;}
        if(code==='INVALID_CASH_SCHEDULE_DATE'){setError(explainUserNotice(failure, (cashScheduleText[languageCode]||cashScheduleText.en).invalid, languageCode));return;}
        const field=line&&({REQUIRED_REQUEST_ORDER:'order',REQUIRED_REQUEST_STYLE:'style',REQUIRED_REQUEST_PROCESS:'process',SELECT_ASSIGNMENT_PLAN:'assignment',ELIGIBLE_ASSIGNMENT_REQUIRED:'assignment'})[line[2]];
        const requiredDetail=line?.[2]?.match(/^REQUIRED_TRANSACTION_FIELD:(.+)$/);
        if(field||requiredDetail){
          const detailLabels={...(TRANSACTION_TEXT[languageCode]||TRANSACTION_TEXT.en),reference:(ledgerEvidenceText[languageCode]||ledgerEvidenceText.en).supplierReference,evidenceFile:(ledgerEvidenceText[languageCode]||ledgerEvidenceText.en).reference};
          setValidationAttempt(value=>value+1);setError('');
          setValidation(`${formText.required}: ${labels.row} ${line[1]} · ${field?labels[field]:detailLabels[requiredDetail[1]]||requiredDetail[1]}`);
          return;
        }
        const approvalText=approvalSettingsText[languageCode]||approvalSettingsText.en;
        setError(explainUserNotice(failure, (code==='DOCUMENT_NUMBER_AUTOMATIC'?formText.number:documentNumberError(code,languageCode)) || (code==='APPROVAL_CURRENCY_LIMIT_REQUIRED' ? approvalText.limitMissing : code==='EXPENSE_SELF_APPROVAL' ? approvalText.selfError : code==='EXPENSE_APPROVER_REQUIRED' ? approvalText.missing : code==='INVALID_EXPENSE_APPROVERS' ? approvalText.error : code==='PAYEE_BANK_ACCOUNT_REQUIRED' ? bankText.required : code==='EXPENSE_REQUEST_CHANGED' ? CHANGED_TEXT[languageCode] || CHANGED_TEXT.en : line ? `${labels.row} ${line[1]} · ${labels.invalid}${field?` (${labels[field]})`:''}` : labels.invalid), languageCode));
      }
      else setError(explainUserNotice(failure, labels.saveError, languageCode));
    } finally { if (organizationRef.current === activeOrgId && mountedRef.current) setSaving(false); }
    } finally {saveLock.current=false;}
  };
  return <AppPageContainer keyboardEntry
    title={(editing ? EDIT_TITLES : ENTRY_TITLES)[languageCode] || ENTRY_TITLES.en}
    titleActions={<PageActions secondary={<>{!editing&&!shippingChargeId&&<PersonalDocumentDrafts key={activeOrgId} controller={personalDraft} orgId={activeOrgId} kind="EXPENSE" summary={{party:form.bulkMode?bulkPayees.map(row=>row.name).join(', '):partner?.name}} languageCode={languageCode} disabled={loading||loadError||saving||attachmentBusy||Boolean(submission)} onBusy={setPersonalDraftBusy} value={form} onSaved={()=>setInitialSnapshot(documentSnapshot(form))} onRestore={value=>{setForm(value);setInitialSnapshot(documentSnapshot(value));}}/>}<Button disabled={saving||personalDraftBusy} onClick={close}>{labels.cancel}</Button></>}
      primary={<SaveButton loading={saving} disabled={personalDraftBusy || attachmentBusy || loading || loadError || form.readOnly || !form.evidenceFiles?.length || !submission && valid && editing && !dirty} onClick={save}>
        {submission ? labels.retry : getUiMessage('common.save', 'Save', languageCode)}
      </SaveButton>}/>}
  >
    <PageContentStack>
      {loadError && <Alert cause={noticeLoadErrorCause} languageCode={languageCode} severity="error" action={<Button onClick={() => setReload(value => value + 1)}>{labels.retryLoad}</Button>}>{labels.loadError}</Alert>}
      {error && <Alert severity="error">{error}</Alert>}
      {validation && <Alert severity="warning" data-testid="expense-validation">{validation}</Alert>}
      {period.error && <Alert severity="error">{labels.loadError}</Alert>}
      {form.bankReconciled && <Alert severity="info">{(changeApprovalText[languageCode]||changeApprovalText.en).PAID_EXPENSE_EVIDENCE_LOCKED}</Alert>}
      {form.readOnly && <Alert severity="info">{form.bankReconciled?(ledgerEvidenceErrors[languageCode]||ledgerEvidenceErrors.en).EXPENSE_ALREADY_RECONCILED:LOCKED_TEXT[languageCode] || LOCKED_TEXT.en}</Alert>}
      <DocumentEntryCard>
        <DocumentEvidenceFiles documentKey={form.clientKey} deferUpload orgId={activeOrgId} purpose="EXPENSE" onBusyChange={setAttachmentBusy} value={form.evidenceFiles||[]} previous={form.originalEvidenceFiles||[]} onChange={form.bankReconciled?undefined:evidenceFiles=>update({evidenceFiles})} disabled={disabled||form.bankReconciled} languageCode={languageCode} managementNumber={form.managementNumber} renderHeader={actions=><DocumentEntryHeader actions={actions} approval={<Stack spacing={1}>
          <>{form.bulkMode?<BulkExpenseApprovals ref={bulkApprovalRef} orgId={activeOrgId} languageCode={languageCode} items={form.items} payees={bulkPayees} selections={form.bulkApprovalSelections} onChange={bulkApprovalSelections=>update({bulkApprovalSelections})} disabled={disabled}/>:<ExpenseApprovalSettings horizontalStages draftDirty={dirty} existingDocument={editing && (documentLoading || Boolean(form.version))} documentLoading={documentLoading} ref={approvalRef} orgId={activeOrgId} languageCode={languageCode} steps={form.approvalSteps} approvalStatus={approvalStatus} drafter={editing && (form.version || !dirty) ? form.createdByEmployee : null} items={form.items.map(expenseLinePayload)} sourceKind={sourceKind} sourceId={sourceId} value={form.approvalSelection} onChange={approvalSelection=>update({approvalSelection})} disabled={loading||loadError||saving||attachmentBusy||Boolean(submission)}/>}</>
          <ExpenseApprovalActions compact requestId={!documentLoading&&form.canonicalSource?.kind==='request'?form.canonicalSource.id:null} version={form.version} orgId={activeOrgId} languageCode={languageCode} drafter={form.createdByEmployee} onState={setApprovalStatus} disabled={loading||loadError||saving||attachmentBusy||Boolean(submission)||dirty} dirty={dirty} onRefresh={()=>setReload(value=>value+1)}/>
        </Stack>}>
          <Stack spacing={1.5}>
          <ReadOnlyField data-entry-field="date" label={labels.date} value={form.requestDate||today()}/>
          <ReadOnlyField data-entry-field="number" label={(documentNumberText[languageCode]||documentNumberText.en).expense} value={form.managementNumber||(!editing?FORM_TEXT[languageCode]?.auto||FORM_TEXT.en.auto:'')}/>
          <ExpensePayeePicker allowMultiple={!editing&&!shippingChargeId} multiple={Boolean(form.bulkMode)} values={bulkPayees} onSelectMany={applyPayees} data-entry-field="payee" orgId={activeOrgId} languageCode={languageCode} options={data.partners} value={partner} disabled={disabled||form.paidCorrectionOnly} lockSelection={form.items.some(line=>line.productionLocked)}
            onChange={(selected,accounts)=>{update({partnerOrgId:selected?.employeeId?null:selected?.id||null,payeeEmployeeId:selected?.employeeId||null});setPayeeBanks({entityId:selected?.id,accounts,loaded:true});}}
            onSaved={saved=>{if(organizationRef.current===activeOrgId&&mountedRef.current)setData(current=>({...current,partners:current.partners.map(row=>row.id===saved.id?saved:row)}));}}/>
          <LocalizedDateField required data-entry-field="schedule" fullWidth size="small" type="date" label={(cashScheduleText[languageCode]||cashScheduleText.en).payment} value={form.scheduledPaymentDate||''} disabled={disabled||form.paidCorrectionOnly} slotProps={{inputLabel:{shrink:true}}} onChange={event=>update({scheduledPaymentDate:event.target.value})}/>
          </Stack>
        </DocumentEntryHeader>}/>
        <DocumentItemsSection><DragDropContext onBeforeCapture={() => {
          dragColumnWidths.current = Array.from(tableContainerRef.current?.querySelector('[data-testid="expense-line"]')?.cells || []).map(cell => cell.getBoundingClientRect().width);
        }} onDragEnd={reorderLines}>
          <Droppable droppableId="expense-items" isDropDisabled={disabled||form.paidCorrectionOnly}>{provided => (
            <TableContainer ref={tableContainerRef}><ExpenseEntryTable payeeLabel={form.bulkMode?bulkText.payee:undefined} labels={labels} languageCode={languageCode} data-testid="expense-entry-table" data-table-layout="wide" ref={provided.innerRef} {...provided.droppableProps}>
              {form.items.map((line,index) => <Draggable key={line.key} draggableId={line.key} index={index} disableInteractiveElementBlocking isDragDisabled={disabled||form.paidCorrectionOnly}>{(drag,state) => (
                <TableBody ref={drag.innerRef} {...drag.draggableProps} style={{...drag.draggableProps.style,...(state.isDragging ? {display:'table',tableLayout:'fixed'} : {})}} sx={{ bgcolor:'background.paper', boxShadow:state.isDragging ? 3 : 'none', ...(state.isDragging ? Object.fromEntries(dragColumnWidths.current.map((width,column)=>['& tr:first-of-type > td:nth-of-type('+(column+1)+')',{width}])) : {}) }}>
                  <ExpenseRequestLine bulk={Boolean(form.bulkMode)} lockCode={form.bulkMode&&index>0} payeeField={form.bulkMode?<SearchableSelect label={bulkText.payee} options={bulkPayees} value={bulkPayees.find(row=>row.id===line.payeeKey)||null} disabled={disabled} getOptionLabel={row=>[row.name,row.code&&' ('+row.code+')'].filter(Boolean).join('')} isOptionEqualToValue={(a,b)=>a.id===b.id} onChange={(_,row)=>changeLine(line.key,{payeeKey:row?.id||null})}/>:undefined} line={line} index={index} {...data} validationAttempt={validationAttempt} dragHandleProps={drag.dragHandleProps} partner={partner} orgId={activeOrgId} labels={labels} languageCode={languageCode} paidCorrectionOnly={form.paidCorrectionOnly} disabled={disabled||form.evidenceCorrectionOnly} onChange={changeLine} onRemove={removeLine} onStatus={lineStatus} onAdd={addLine} onAddProcess={addProcess} canAddProcess={!disabled} />
                </TableBody>
              )}</Draggable>)}
              {provided.placeholder}
            </ExpenseEntryTable></TableContainer>
          )}</Droppable>
        </DragDropContext></DocumentItemsSection>
        <DocumentEntrySummary remarkNotes={editing&&['request','cost'].includes(sourceKind)?<AccountingReviewNotes orgId={activeOrgId} path={formPath} languageCode={languageCode}/>:undefined} data-testid="expense-summary" totalsProps={{'data-testid':'expense-totals'}} totals={totals.map(total=><DocumentCurrencyTotal key={total.currency} currency={total.currency} rows={[{key:'subtotal',label:labels.subtotal,value:money(total.subtotal,total.currency)},{key:'vat',label:labels.tax,value:money(total.vatAmount,total.currency)}]} totalLabel={labels.total} total={money(total.amount,total.currency)}/>)}>
          <TranslatedRemarkField kind="EXPENSE" id={editing&&form.canonicalSource?.kind==='request'?form.canonicalSource.id:null} languageCode={languageCode} fullWidth multiline minRows={4} required={!form.paidCorrectionOnly} error={validationAttempt>0&&!form.paidCorrectionOnly&&!remarkValid} placeholder={(accountingRemarkText[languageCode]||accountingRemarkText.en).hint} label={header.remark} value={form.remark || ''} disabled={disabled||form.paidCorrectionOnly} inputProps={{maxLength:500}} onChange={event=>update({remark:event.target.value})}/>
        </DocumentEntrySummary>

      </DocumentEntryCard>
    </PageContentStack>
  <ChangeApprovalDialog ref={changeRef} orgId={activeOrgId} languageCode={languageCode}/></AppPageContainer>;
}
