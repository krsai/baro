import {orderFinalSettlementText} from '../../../constants/orderFinalSettlement';
import {explainUserNotice} from '../../../utils/userNotice';
import NumericTextField from '../../../components/NumericTextField';
import PersonalDocumentDrafts from '../../../components/PersonalDocumentDrafts';
import ChangeApprovalDialog from '../../../components/ChangeApprovalDialog';
import {changeApprovalText} from '../../../constants/changeApprovals';
import {invoiceBillingCompletionText} from '../../../constants/invoiceBillingCompletion';
import {isDefinitiveRequestError} from '../../../utils/requestFailure.mjs';
import {invoiceEditKey} from '../../../utils/invoiceEditComparison.mjs';
import {invoiceEditText} from '../../../constants/invoiceEdit';
import {paymentAccountError} from '../../../utils/invoicePaymentAccount.mjs';
import {invoiceAccountingText} from '../../../constants/invoiceAccounting';
import {managementTargetText} from '../../../constants/managementTargets';
import {cashScheduleText} from '../../../constants/cashSchedule';
import {useAppActions} from '../../../context/AppContext';
import InvoiceFormHeader from '../../../components/InvoiceFormHeader';
import InvoiceEntrySettings from '../../../components/InvoiceEntrySettings';
import InvoiceDocumentField from '../../../components/InvoiceDocumentField';
import InvoiceFormSummary from '../../../components/InvoiceFormSummary';
import {invoiceDocumentText} from '../../../constants/invoiceDocument';
import {documentNumberText,documentNumberError} from '../../../constants/documentNumber';
import { usePageDialogs } from '../../../components/PageDialogProvider';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {Box,Button,CircularProgress,Stack,MenuItem,Table,TableBody,TableCell,TableHead,TableRow,TextField,Typography} from '@mui/material';
import Alert from "../../../components/AppNotice";
import AppPageContainer from '../../../components/AppPageContainer';
import InvoiceSheet from '../../../components/InvoiceSheet';
import DecimalAmountField from '../../../components/DecimalAmountField';
import {invoiceStyleRows,invoiceNumber,distributeInvoiceQuantity} from '../../../utils/invoiceStyleRows.mjs';
import {invoiceUi,invoiceSubmissionUi} from '../../../constants/invoiceUi';
import { requestJSON, buildQueryString } from '../../../utils/apiClient';
import { INVOICE_BASES, calculateInvoiceDraft, combineInvoiceSources, applyOrderBillingPercentages } from '../../../utils/invoiceDraft.mjs';
import { invoiceMessages } from '../../../constants/invoiceMessages';
import useUnsavedChanges from '../../../hooks/useUnsavedChanges';
import { emitWorkspaceDataChanged, WORKSPACE_DATA_TOPICS } from '../../../utils/workspaceDataEvents';
import { restoreInvoiceDraftLines } from '../../../utils/invoiceDraftRestore.mjs';
import { formatInvoiceMoney } from '../../../utils/invoiceItemGrid.mjs';
import { invoiceProductionReview } from '../../../utils/invoiceProductionReview.mjs';
import { invoiceProductionMessages } from '../../../constants/invoiceProductionMessages';
import { LABEL_PALETTE } from '../../../theme/labelPalette';
import QuantityReviewDrawer from '../../../components/QuantityReviewDrawer';

const messages = {
  "ko": {
    "load": "주문·생산 실적·단가표를 불러오지 못했습니다.",
    "review": "생산 수량과 청구 수량의 차이, 세부 수량 및 단가를 확인했습니다.",
    "ordered": "주문",
    "quantity": "청구 수량",
    "reason": "수량 변경 사유",
    "price": "단가",
    "amount": "금액",
    "scope": "단가 기준",
    "currency": "통화",
    "metadata": "문서 및 결제 정보",
    "seller": "판매자",
    "buyer": "구매자",
    "retry": "다시 조회",
    "issues": {
      "PRODUCTION": "완료되지 않았거나 생산 근거 확인이 필요한 스타일/배정이 있습니다.",
      "QUANTITY": "수량은 0 이상의 정수로 입력하세요.",
      "REASON": "주문 수량과 달라진 행에는 변경 사유가 필요합니다.",
      "PRICE": "단가는 0보다 큰 숫자로 소수 넷째 자리까지 입력하세요.",
      "EMPTY": "청구 수량이 없습니다.",
      "CURRENCY": "통화를 선택하세요.",
      "DEDUCTION": "차감액은 이번 기준액 이하의 유효한 금액이어야 합니다.",
      "DEDUCTION_REASON": "기본 차감액을 변경하면 사유가 필요합니다."
    }
  },
  "en": {
    "load": "Unable to load order, production and prices.",
    "review": "I reviewed production differences, detailed quantities and prices.",
    "ordered": "Ordered",
    "quantity": "Invoice qty",
    "reason": "Adjustment reason",
    "price": "Unit price",
    "amount": "Amount",
    "scope": "Price basis",
    "currency": "Currency",
    "metadata": "Document and payment details",
    "seller": "Seller",
    "buyer": "Buyer",
    "retry": "Reload",
    "issues": {
      "PRODUCTION": "Some styles/assignments are incomplete or require production review.",
      "QUANTITY": "Enter a nonnegative integer quantity.",
      "REASON": "Explain each quantity adjustment.",
      "PRICE": "Enter a positive unit price with up to four decimal places.",
      "EMPTY": "No quantity to invoice.",
      "CURRENCY": "Select a currency.",
      "DEDUCTION": "Deduction must be valid and no greater than the current amount.",
      "DEDUCTION_REASON": "Explain changes from the default deduction."
    }
  },
  "vi": {
    "load": "Không thể tải đơn hàng, sản lượng và đơn giá.",
    "review": "Tôi đã kiểm tra chênh lệch sản lượng, số lượng chi tiết và đơn giá.",
    "ordered": "Đặt hàng",
    "quantity": "SL hóa đơn",
    "reason": "Lý do điều chỉnh",
    "price": "Đơn giá",
    "amount": "Thành tiền",
    "scope": "Cơ sở giá",
    "currency": "Tiền tệ",
    "metadata": "Thông tin hóa đơn và thanh toán",
    "seller": "Bên bán",
    "buyer": "Bên mua",
    "retry": "Tải lại",
    "issues": {
      "PRODUCTION": "Có mã hàng/phân công chưa hoàn thành hoặc cần kiểm tra.",
      "QUANTITY": "Nhập số nguyên không âm.",
      "REASON": "Cần lý do điều chỉnh số lượng.",
      "PRICE": "Nhập đơn giá lớn hơn 0, tối đa bốn chữ số thập phân.",
      "EMPTY": "Chưa có số lượng xuất hóa đơn.",
      "CURRENCY": "Chọn tiền tệ.",
      "DEDUCTION": "Khoản khấu trừ phải hợp lệ và không vượt quá số tiền hiện tại.",
      "DEDUCTION_REASON": "Cần lý do khi thay đổi khoản khấu trừ mặc định."
    }
  }
};

export default function InvoiceEditor({ open = true, onClose, onIssued, orderId, orderIds, orgId, buyerOrgId, draftId, revisionInvoice, renderSelection, languageCode = 'ko', editInvoice=false,documentActions }) {
  const personalDraft=useRef(null),[personalDraftBusy,setPersonalDraftBusy]=useState(false);
  const editText=invoiceEditText[languageCode]||invoiceEditText.en;
  const pageDialogs = usePageDialogs();
  const {showNotification}=useAppActions();
  const productionText = invoiceProductionMessages[languageCode] || invoiceProductionMessages.en;
  const [reviewAssignment,setReviewAssignment] = useState(null);
  const ui = invoiceUi[languageCode] || invoiceUi.en;
  const sheetText=invoiceDocumentText[languageCode]||invoiceDocumentText.en;
  const t = messages[languageCode] || messages.en;
  const billingText = invoiceMessages[languageCode] || invoiceMessages.en;
  const storageText = invoiceSubmissionUi[languageCode] || invoiceSubmissionUi.en;
  const adjustmentErrors = languageCode==='ko'?{ADJUSTMENT:'\uc870\uc815 \uae08\uc561\uc744 \ud655\uc778\ud558\uc138\uc694. \uccad\uad6c \uae08\uc561\uc740 0 \uc774\uc0c1\uc774\uc5b4\uc57c \ud569\ub2c8\ub2e4.',ADJUSTMENT_REASON:'REMARK\uc5d0 \uae08\uc561 \uc870\uc815 \uc0ac\uc720\ub97c \uc785\ub825\ud558\uc138\uc694.'}:languageCode==='vi'?{ADJUSTMENT:'Ki\u1ec3m tra s\u1ed1 ti\u1ec1n \u0111i\u1ec1u ch\u1ec9nh. T\u1ed5ng ph\u1ea3i t\u1eeb 0 tr\u1edf l\u00ean.',ADJUSTMENT_REASON:'Nh\u1eadp l\u00fd do \u0111i\u1ec1u ch\u1ec9nh trong REMARK.'}:{ADJUSTMENT:'Check the adjustment amount. The total must be nonnegative.',ADJUSTMENT_REASON:'Enter the adjustment reason in REMARK.'};
  const [savedDraft, setSavedDraft] = useState(null);
  const [saving, setSaving] = useState(false);
  const [uncertain, setUncertain] = useState(false);
  const draftRef = useRef(null);
  const clientKey = useRef(globalThis.crypto.randomUUID());
  const [source, setSource] = useState(null);
  const [lines, setLines] = useState([]);
  const [basis, setBasis] = useState(INVOICE_BASES[0].value);
  const [currency, setCurrency] = useState('');
  const [fields, setFields] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [reload, setReload] = useState(0);
  const [percentages, setPercentages] = useState({});
  const [settlements, setSettlements] = useState({});
  const [billingComplete,setBillingComplete]=useState({});
  const completionText=invoiceBillingCompletionText[languageCode]||invoiceBillingCompletionText.en;
  const finalText=orderFinalSettlementText[languageCode]||orderFinalSettlementText.en;
  const [allPercentage, setAllPercentage] = useState('');
  const [touched, setDirty] = useState(false);
  const [originalKey, setOriginalKey] = useState(null);
  const dirty = touched && (!editInvoice || originalKey !== invoiceEditKey({
    fields, lines, basis, currency, percentages, settlements, billingComplete
  }));
  useUnsavedChanges(open && (dirty || saving || uncertain || personalDraftBusy || Boolean(savedDraft)));

  const orderIdsKey = JSON.stringify(orderIds);
  useEffect(() => {
    setReviewAssignment(null);
    if (!open) {
      draftRef.current = null; setSavedDraft(null); clientKey.current = globalThis.crypto.randomUUID();
      return;
    }
    if (!revisionInvoice && !draftId && !orderId && !orderIds?.length) {
      setSource(null); setFields(null); setLines([]); setLoading(false); setError(''); 
      setDirty(false); setSavedDraft(null); draftRef.current=null; clientKey.current=globalThis.crypto.randomUUID();
      return;
    }
    let cancelled = false;
    setLoading(true); setSource(null); setFields(null); setError(''); 
    setDirty(false);
    setPercentages({}); setSettlements({}); setBillingComplete({}); setAllPercentage(''); setUncertain(false);
    const load = async () => {
      const resumeId = draftId || draftRef.current?.id;
      const stored = resumeId ? await requestJSON(`/invoices/drafts/${encodeURIComponent(resumeId)}${buildQueryString({ orgId })}`, { skipCache: true }) : null;
      const restored = stored || (revisionInvoice ? {buyerOrgId:revisionInvoice.buyerOrgId,revisionOfInvoiceId:revisionInvoice.id,content:{
        version:2,buyerOrgId:revisionInvoice.buyerOrgId,basis:revisionInvoice.pricingBasis,currency:revisionInvoice.currencyCode,
        fields:{...revisionInvoice.snapshot.fields,expectedCollectionDate:revisionInvoice.expectedCollectionDate??revisionInvoice.snapshot.fields?.expectedCollectionDate??'',number:editInvoice?revisionInvoice.invoiceNumber:revisionInvoice.invoiceNumber+'-R'+(Number(revisionInvoice.revisionNumber||1)+1)},
        orders:revisionInvoice.orders.map(row=>({orderId:row.sourceOrderId,sourceUpdatedAt:row.sourceUpdatedAt,billingComplete:row.billingComplete===true})),
        percentages:Object.fromEntries(revisionInvoice.orders.map(row=>[row.sourceOrderId,String(row.billingPercentage)])),
        settlements:Object.fromEntries(revisionInvoice.orders.map(row=>[row.sourceOrderId,{deduction:String(row.appliedDeductionAmount),reason:revisionInvoice.snapshot.fields.notes||row.deductionReason||'',adjustment:String(revisionInvoice.snapshot.orders?.find(order=>order.sourceOrderId===row.sourceOrderId)?.adjustmentAmount||'')}])),
        lines:revisionInvoice.snapshot.lines.map(row=>({key:row.lineKey,quantity:String(row.quantity),unitPriceOverride:String(row.unitPrice),remark:row.remark||'',adjustmentReason:row.adjustmentReason||'',hsCode:row.hsCode||'',origin:row.origin||''})),
      }} : null);
      if (cancelled) return;
      draftRef.current = stored; setSavedDraft(stored);
      if (stored) clientKey.current = stored.clientKey;
      const ids = restored ? restored.content.orders.map(row => row.orderId) : (orderIds || [orderId]);
      const buyer = restored?.buyerOrgId ?? buyerOrgId;
      const data = combineInvoiceSources(await Promise.all(ids.map(id => requestJSON(`/invoices/order-source/${encodeURIComponent(id)}${buildQueryString({ orgId, buyerOrgId: buyer, billingMode:restored?restored.content.fields?.billingMode:'INSTALLMENT', revisionOfInvoiceId: restored?.revisionOfInvoiceId })}`, { skipCache: true }))));
      const vatSettings = await requestJSON(`/app-settings${buildQueryString({orgId})}`, {skipCache:true});
      data.defaultVatRate=String(vatSettings.defaultVatRate);
      const restoredLines = restored ? restoreInvoiceDraftLines(restored.content, data) : data.lines;
        if (cancelled) return;
        setSource(data); setLines(data.lines);
        if (restored) {
          setLines(restoredLines);
          const completion = Object.fromEntries(restored.content.orders.map(row=>[row.orderId,row.billingComplete===true]));
          setBillingComplete(completion);
          if (editInvoice) setOriginalKey(invoiceEditKey({...restored.content, lines: restoredLines, billingComplete: completion}));
          setBasis(restored.content.basis); setCurrency(restored.content.currency);
          setFields(restored.content.fields); setPercentages(restored.content.percentages); setSettlements(restored.content.settlements || {});
          return;
        }
        const prices = data.styles.flatMap((style) => style.prices);
        const first = prices.find((p) => p.pricingBasis === INVOICE_BASES[0].value && p.currencyCode === 'USD') || prices[0];
        setBasis(first?.pricingBasis || INVOICE_BASES[0].value); setCurrency(first?.currencyCode || data.currencies?.[0] || 'USD');
        const date = new Date().toLocaleDateString('sv-SE');
        setFields({ billingMode:'INSTALLMENT', number: '', date, seller: data.seller, buyer: data.buyer,
          vatTreatment: data.seller?.country && data.buyer?.country && data.seller.country.trim().toUpperCase()===data.buyer.country.trim().toUpperCase() ? 'V' : 'Z',
          vatRate: data.seller?.country && data.buyer?.country && data.seller.country.trim().toUpperCase()===data.buyer.country.trim().toUpperCase() ? data.defaultVatRate : '0',
          shipTo: '',
          shipmentDate: '', dueDate: '', expectedCollectionDate:'', incoterm: '', paymentTerms: '', bank:'',bankAccountId:null, notes: '' });
        setSettlements(Object.fromEntries(data.orders.map(order => [order.orderId, { deduction: order.settlementsByCurrency?.[first?.currencyCode]?.defaultDeductionAmount || '', reason: '' }])));
    };
    load().catch((e) => { if (!cancelled) setError(explainUserNotice(e, e.message==='INVOICE_INSTALLMENT_EXCEEDS_TOTAL'?finalText.exceeds:e.message==='INVOICE_SHIPPING_CHANGED'?finalText.sourceChanged:String(e.message).includes('INVOICE_SOURCE_CHANGED') || /404|403/.test(String(e.status)) ? ui.sourceChanged : t.load, languageCode)); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [open, orderId, orderIdsKey, orgId, buyerOrgId, draftId, revisionInvoice, reload]);
  const calculation = useMemo(() => !source ? null : applyOrderBillingPercentages(source,
    calculateInvoiceDraft(source, lines, basis, currency), percentages, settlements, currency, fields||{}), [source, lines, basis, currency, percentages, settlements, fields]);
  const [focusedPrice, setFocusedPrice] = useState(null);
  const styleRows = useMemo(() => invoiceStyleRows(calculation?.lines || []), [calculation]);
  const draftLinesByKey = useMemo(() => new Map(lines.map(line => [line.key, line])), [lines]);
  const changeBilling = (setter, value) => { if (saving||uncertain||personalDraftBusy) return; setter(value);  setDirty(true); };
  const changeField = (key, value) => { if (saving||uncertain||personalDraftBusy) return; setFields((f) => ({ ...f, [key]: value }));  setDirty(true); };
  const changeRemark = value => {
    if(saving||uncertain||personalDraftBusy)return;
    changeField('notes',value);
    setSettlements(rows=>Object.fromEntries(Object.entries(rows).map(([key,row])=>[key,{...row,reason:value}])));
    setLines(rows=>rows.map(row=>Number(row.quantity)!==row.orderedQuantity?{...row,adjustmentReason:value}:row));
  };
  const requestSelectionChange = async change => {
    if (personalDraftBusy || saving || uncertain || personalDraftBusy) return;
    if ((dirty || savedDraft) && !await pageDialogs.confirm(ui.discard,{purpose:'discard'})) return;
    draftRef.current = null; setSavedDraft(null); clientKey.current = globalThis.crypto.randomUUID();
    setDirty(false);  setSource(null); setFields(null); setError('');
    change();
  };
  const revisionRequest = useRef(null);
  const revisionNeedsSave = useRef(false);

    const billingOrders=source?.orders.map(order=>({...order,...(fields?.billingMode==='FINAL_SHIPMENT'?{shippingRevision:order.shipping?.revision}:{}),billingComplete:billingComplete[order.orderId]===true}));
   const invoiceApproval=useRef(null);
  const issue = async (options={}) => {
    if ((editInvoice && !dirty) || personalDraftBusy || !source || saving || calculation?.issues.length || !fields?.date) return;
    if(!fields?.expectedCollectionDate){setError((cashScheduleText[languageCode]||cashScheduleText.en).invalid);return;}
    const issueFields={...fields};
    if(editInvoice){
      setSaving(true);setError('');
      try{const approved=await invoiceApproval.current.prepare({menu:'INVOICE',operation:'UPDATE',sourceKind:'invoice',sourceId:revisionInvoice.id,payload:{clientKey:clientKey.current,editRevision:revisionInvoice.editRevision,buyerOrgId:source.buyerOrgId,orders:billingOrders,lines,basis,currency,fields:issueFields,percentages,settlements}});if(!approved)return;setDirty(false);setUncertain(false);showNotification(approved.status==='APPROVED'?editText.reissued:(changeApprovalText[languageCode]||changeApprovalText.en).submitted,'success');emitWorkspaceDataChanged({orgId,topics:[WORKSPACE_DATA_TOPICS.ISSUED_INVOICES]});onIssued?.();}catch(e){setUncertain(!isDefinitiveRequestError(e));setError(explainUserNotice(e, e.message?.startsWith('INVOICE_DELETE_')?editText.locked:ui.failed, languageCode));}finally{setSaving(false);}return;
    }
    if (!uncertain && !await pageDialogs.confirm(storageText.confirmIssue)) return;
    if (revisionInvoice && !draftRef.current && !revisionRequest.current) {
      const reason = await pageDialogs.prompt(languageCode==='ko'?'개정 사유를 입력하세요.':languageCode==='vi'?'Nhập lý do sửa đổi.':'Enter a revision reason.');
      if (!reason?.trim()) return;
      revisionRequest.current={clientKey:clientKey.current,reason:reason.trim()};
    }
    setSaving(true); setError('');
    try {
      let current = draftRef.current;
      if (revisionInvoice && !current) {
        current = await requestJSON('/invoices/issued/'+encodeURIComponent(revisionInvoice.id)+'/revision-draft'+buildQueryString({orgId}),{method:'POST',body:JSON.stringify(revisionRequest.current)});
        clientKey.current=current.clientKey;
        draftRef.current=current; setSavedDraft(current); revisionNeedsSave.current=true;
      }
      if (!current || revisionNeedsSave.current || (!uncertain && (dirty||issueFields.bank!==fields.bank))) {
        current = await requestJSON(`/invoices/drafts${current ? `/${encodeURIComponent(current.id)}` : ''}${buildQueryString({ orgId })}`, {
          method: current ? 'PUT' : 'POST', body: JSON.stringify({ clientKey: clientKey.current, revision: current?.revision,
            buyerOrgId: source.buyerOrgId, orders: billingOrders, lines, basis, currency, fields:issueFields, percentages, settlements }),
        });
        draftRef.current = current; setSavedDraft(current); revisionNeedsSave.current=false; setDirty(false);
      }
      const approved=await invoiceApproval.current.prepare({menu:'INVOICE',operation:'CREATE',sourceKind:'invoiceDraft',sourceId:current.id,payload:{draftRevision:current.revision}});if(!approved)return;
      emitWorkspaceDataChanged({ topics: [WORKSPACE_DATA_TOPICS.INVOICE_DRAFTS, WORKSPACE_DATA_TOPICS.ISSUED_INVOICES], orgId });
      await personalDraft.current?.clear().catch(()=>{});setDirty(false); setUncertain(false); setSavedDraft(null);
      showNotification(approved.status==='APPROVED'?storageText.issued:(changeApprovalText[languageCode]||changeApprovalText.en).submitted,'success'); (onIssued || onClose)();
    } catch (e) {
      const unknown = !isDefinitiveRequestError(e);
      setUncertain(unknown);
      setError(explainUserNotice(e, (e.message==='INVOICE_INSTALLMENT_EXCEEDS_TOTAL'?finalText.exceeds:e.message==='INVOICE_SHIPPING_CHANGED'?finalText.sourceChanged:e.message==='INVOICE_FINAL_SETTLEMENT_IMMUTABLE'?finalText.locked:'')||paymentAccountError(e.details?.error||e.message,languageCode)||(managementTargetText[languageCode]||managementTargetText.en)[e.message] || (e.message==='INVALID_CASH_SCHEDULE_DATE'?(cashScheduleText[languageCode]||cashScheduleText.en).invalid:'') || documentNumberError(e.details?.error||e.message,languageCode) || (e.message==='INVOICE_CMT_CODE_UNAVAILABLE'?(invoiceAccountingText[languageCode]||invoiceAccountingText.en).unavailable:'') || (String(e.message).includes('INVOICE_ORDER_BILLING_COMPLETE') ? completionText.closed : String(e.message).includes('INVOICE_ORDER_FULLY_BILLED') ? (languageCode==='ko'?'이미 100% 이상 청구된 주문이 있습니다. 청구 대상을 다시 선택하세요.':languageCode==='vi'?'Có đơn hàng đã được lập hóa đơn đủ 100%. Vui lòng chọn lại đơn hàng.':'An order is already fully billed. Please select the orders again.') : unknown ? ui.uncertain : String(e.message).includes('INVOICE_CREDIT_') ? ui.credit : String(e.message).includes('SOURCE_CHANGED') ? ui.sourceChanged : ui.failed), languageCode));
    } finally { setSaving(false); }
  };
  return <AppPageContainer keyboardEntry title={revisionInvoice ? (languageCode==='ko'?'청구서 상세':languageCode==='vi'?'Chi tiết hóa đơn':'Invoice detail') : draftId ? ui.edit : ui.create} titleActions={<Stack direction="row" spacing={1}>{!draftId&&!revisionInvoice&&<PersonalDocumentDrafts key={orgId+':'+JSON.stringify(orderIds||[orderId])} controller={personalDraft} orgId={orgId} kind="ORDER_INVOICE" scope={JSON.stringify(orderIds||[orderId])} languageCode={languageCode} disabled={saving||uncertain||loading} onBusy={setPersonalDraftBusy} value={{fields,lines,basis,currency,percentages,settlements,billingComplete,allPercentage,clientKey:clientKey.current}} onSaved={()=>setDirty(false)} onRestore={value=>{setFields(value.fields);setLines(value.lines);setBasis(value.basis);setCurrency(value.currency);setPercentages(value.percentages);setSettlements(value.settlements);setBillingComplete(value.billingComplete);setAllPercentage(value.allPercentage);clientKey.current=value.clientKey;setDirty(false);}}/>}{documentActions}
    {!revisionInvoice&&fields?.billingMode&&source?.orders.length===1&&source.orders[0].shipping?.final&&<Button variant="outlined" disabled={loading||saving||uncertain||personalDraftBusy||fields?.billingMode==='FINAL_SHIPMENT'} onClick={()=>{
      setFields(current=>({...current,billingMode:'FINAL_SHIPMENT',notes:current.notes||finalText.reason}));
      setPercentages(Object.fromEntries(source.orders.map(order=>[order.orderId,'100'])));
      setBillingComplete(Object.fromEntries(source.orders.map(order=>[order.orderId,true])));
      setSettlements(Object.fromEntries(source.orders.map(order=>[order.orderId,{reason:fields.notes||finalText.reason}])));
      setLines(current=>current.map(line=>({...line,quantity:String(line.shippedQuantity||0),adjustmentReason:fields.notes||finalText.reason})));
      setDirty(true);
    }}>{finalText.settle}</Button>}
    <Button variant="contained" onClick={issue} disabled={personalDraftBusy||(editInvoice&&!dirty) || loading || saving || !source || !!calculation?.issues.length || !fields?.date}>{saving ? <CircularProgress size={18}/> : editInvoice?editText.save:ui.issue}</Button>
  </Stack>}>
    <ChangeApprovalDialog ref={invoiceApproval} orgId={orgId} languageCode={languageCode}/>
    <InvoiceSheet>
      <Stack spacing={0} sx={{minWidth:0}}>
        <InvoiceEntrySettings selection={renderSelection?.({requestChange:requestSelectionChange,disabled:saving||uncertain||personalDraftBusy})}/>
        {loading && <CircularProgress />}
        {error && <Alert severity="error" action={<Button disabled={saving || uncertain || personalDraftBusy} onClick={async () => { if (!dirty || await pageDialogs.confirm(storageText.discard,{purpose:'discard'})) setReload((v) => v + 1); }}>{t.retry}</Button>}>{error}</Alert>}
        {source && fields && <Box component="fieldset" disabled={saving || uncertain || personalDraftBusy} sx={{ border: 0, m: 0, p: 0, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 0 }}>
          <InvoiceFormHeader compactParties disabled={saving||uncertain||personalDraftBusy} hideNumber={!editInvoice} numberReadOnly={editInvoice} fields={fields} languageCode={languageCode} onChange={changeField}/>
          <Typography className="invoice-section-title">{ui.details} · {invoiceNumber(styleRows.length)}</Typography>
          <Box sx={{overflowX:'auto'}}><Table data-table-kind="entry" data-table-layout="document" className="invoice-lines" size="small" sx={{minWidth:basis==='MANUFACTURING_SERVICE_PRICE'?1180:820,'& td':{verticalAlign:'middle'},'& th':{whiteSpace:'nowrap'}}}><colgroup>{[40,110,null,100,120,130,...(basis==='MANUFACTURING_SERVICE_PRICE'?[130,110]:[]),150].map((width,index)=><col key={index} style={width?{width}:undefined}/>)}</colgroup><TableHead><TableRow>
            {[sheetText.row,sheetText.orderNumber,sheetText.style,sheetText.orderedQuantity,t.quantity,...(basis==='MANUFACTURING_SERVICE_PRICE'?[(languageCode==='ko'?'\uD68C\uACC4 \uCF54\uB4DC':languageCode==='vi'?'M\u00e3 k\u1ebf to\u00e1n':'Accounting code'), ]:[]),t.price,...(basis==='MANUFACTURING_SERVICE_PRICE'?['VAT (%)']:[]),t.amount].map((label,index)=><TableCell key={label} align={index===0||index>=3&&!(basis==='MANUFACTURING_SERVICE_PRICE'&&index===5)?'right':'left'}>{label}</TableCell>)}
          </TableRow></TableHead><TableBody>{styleRows.map((group,index)=>{const first=group.lines[0],production=invoiceProductionReview(source,first);
            const invalidPrice=focusedPrice!==first.key && group.lines.some(line=>line.quantity>0 && line.amount==null);
            return <React.Fragment key={first.key}><TableRow key={first.key} data-invoice-line="true" data-production-review={production?'true':undefined} sx={production?{bgcolor:LABEL_PALETTE.yellow.background}:undefined}>
            <TableCell align="right">{invoiceNumber(index+1)}</TableCell>
            <TableCell>{first.orderNumber}</TableCell><TableCell>{first.description||first.styleName}
              {production?.problems.filter(assignment=>assignment.externalId).map(assignment=><Button key={assignment.externalId} size="small" title={assignment.factoryName} onClick={()=>setReviewAssignment({externalId:assignment.externalId,orderNumber:first.orderNumber,styleLabel:first.description||first.styleName,quantity:assignment.plannedQuantity})}>{productionText.open}</Button>)}
            </TableCell>
            <TableCell align="right">{invoiceNumber(group.orderedQuantity)}</TableCell><TableCell align="right"><DecimalAmountField size="small" value={String(group.quantity??'')} disabled={fields.billingMode==='FINAL_SHIPMENT'} onValueChange={value=>{const distributed=distributeInvoiceQuantity(group,value);if(!distributed||saving||uncertain||personalDraftBusy)return;const values=new Map(distributed.map(row=>[row.key,row.quantity]));setLines(previous=>previous.map(row=>values.has(row.key)?{...row,quantity:values.get(row.key),adjustmentReason:fields.notes||row.adjustmentReason||row.remark||''}:row));setDirty(true);}} inputProps={{'aria-label':t.quantity+' '+first.key,style:{textAlign:'right'}}} sx={{width:110}}/></TableCell>
            {basis==='MANUFACTURING_SERVICE_PRICE'&&<><TableCell data-invoice-vat-treatment><TextField select fullWidth size="small" value={fields.vatTreatment||'E'} slotProps={{select:{inputProps:{'aria-label':(invoiceAccountingText[languageCode]||invoiceAccountingText.en).treatment+' '+(first.description||first.styleName)}}}} onChange={event=>{if(saving||uncertain||personalDraftBusy)return;changeBilling(setFields,{...fields,vatTreatment:event.target.value,vatRate:event.target.value==='V'?source.defaultVatRate:'0'});}}>{['E','Z','V'].map(value=><MenuItem key={value} value={value}>{'CMT'+value}</MenuItem>)}</TextField></TableCell></>}
            <TableCell align="right"><DecimalAmountField currencyCode={currency} size="small" onFocus={()=>setFocusedPrice(first.key)} onBlur={()=>setFocusedPrice(null)}
              error={invalidPrice} title={invalidPrice?t.issues.PRICE:undefined}
              value={draftLinesByKey.get(first.key)?.unitPriceOverride??first.unitPrice??''} onValueChange={value=>{if(saving||uncertain||personalDraftBusy)return;const keys=new Set(group.lines.map(line=>line.key));setLines(previous=>previous.map(line=>keys.has(line.key)?{...line,unitPriceOverride:value}:line));setDirty(true);}} inputProps={{'aria-label':t.price+' '+first.key,style:{textAlign:'right'}}} sx={{width:120}}/></TableCell>
            {basis==='MANUFACTURING_SERVICE_PRICE'&&<><TableCell align="right" data-invoice-vat-rate><DecimalAmountField fullWidth size="small" inputProps={{'aria-label':'VAT (%) '+(first.description||first.styleName),style:{textAlign:'right'}}} value={fields.vatRate??'0'} onValueChange={value=>changeField('vatRate',value)} disabled={(fields.vatTreatment||'E')!=='V'}/></TableCell></>}
            <TableCell align="right" sx={{whiteSpace:'nowrap'}}>{formatInvoiceMoney(group.amount,currency)}</TableCell>

          </TableRow></React.Fragment>;})}</TableBody></Table></Box>
          <InvoiceFormSummary remarkTranslation={{kind:"INVOICE_DRAFT",id:savedDraft?.id}} orderControls={<Stack spacing={2}>{source.orders.map(order=><Stack key={order.orderId} data-invoice-order-controls={order.orderId} spacing={1.5} sx={{display:'grid',gridTemplateColumns:{xs:'minmax(0,1fr)',sm:'minmax(0,1fr) minmax(0,1fr)'},gap:1.5,alignItems:'center','& > *':{minWidth:0},'& > :not(style) ~ :not(style)':{marginTop:'0 !important'}}}>{source.orders.length>1&&<Typography variant="caption" color="text.secondary" sx={{gridColumn:'1 / -1'}}>{order.orderNumber}</Typography>}<DecimalAmountField size="small" currencyCode={currency} allowNegative allowPositiveSign label={languageCode==='ko'?'\uAE08\uC561 \uC870\uC815 (+/-)':languageCode==='vi'?'Điều chỉnh (+/-)':'Amount adjustment (+/-)'} disabled={fields.billingMode==='FINAL_SHIPMENT'} value={settlements[order.orderId]?.adjustment??''} onValueChange={value=>changeBilling(setSettlements,{...settlements,[order.orderId]:{...settlements[order.orderId],adjustment:value,reason:fields.notes||''}})} placeholder="0" fullWidth/><NumericTextField fullWidth size="small" disabled={fields.billingMode==='FINAL_SHIPMENT'} label={fields.billingMode==='INSTALLMENT'?finalText.installment:finalText.cumulative} inputProps={{inputMode:'decimal',maxLength:6,'aria-label':billingText.percentage+' '+order.orderNumber}} slotProps={{inputLabel:{shrink:true},input:{endAdornment:<Typography variant="body2" color="text.secondary">%</Typography>}}} placeholder="100" value={percentages[order.orderId]??''} onChange={event=>changeBilling(setPercentages,{...percentages,[order.orderId]:event.target.value})}/></Stack>)}</Stack>} orgId={orgId} fields={fields} total={calculation.total} orders={calculation.orders} currencyCode={currency} languageCode={languageCode} onRemark={changeRemark} bankAccounts={source.sellerBankAccounts} disabled={saving||uncertain||personalDraftBusy} onBankChange={patch=>{if(!saving&&!uncertain)changeBilling(setFields,{...fields,...patch});}}/>
          {calculation.issues.filter(issue=>issue!=='PRICE').map((issue) => <Alert severity="warning" key={issue}>{(issue==='INSTALLMENT_EXCEEDS_TOTAL'?finalText.exceeds:'') || billingText.errors[issue] || t.issues[issue] || adjustmentErrors[issue] || (issue==='VAT'?(invoiceAccountingText[languageCode]||invoiceAccountingText.en).invalid:'')}</Alert>)}
          {calculation.warnings.filter(issue=>issue!=='PRODUCTION').map((issue) => <Alert severity="warning" key={issue}>{t.issues[issue]}</Alert>)}
        </Box>}
      </Stack>
    </InvoiceSheet>
    <QuantityReviewDrawer externalId={reviewAssignment?.externalId} orgId={orgId} languageCode={languageCode} headerOrderNo={reviewAssignment?.orderNumber} headerStyleLabel={reviewAssignment?.styleLabel} headerQuantity={reviewAssignment?.quantity} onClose={()=>setReviewAssignment(null)}/>
  </AppPageContainer>;
}
