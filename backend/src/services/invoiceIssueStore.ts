import {orderShipmentBasis,invoiceSourceWithShipments,assertFinalShipmentContent} from './orderShipmentSettlement';
import {money4,decimal4} from './invoiceSettlement';
import {invoiceCollectionDate} from './invoiceCashSchedule';
import {requiredCashScheduleDate} from './cashSchedule';
import {companyBranding} from './companyBranding';
import {invoiceCurrencyAmount} from './invoiceCurrencies';
import {orderInvoiceAccounting} from './invoiceAccounting';
import {assertInvoiceDeletable,assertInvoicePaymentUnlinked} from './invoiceDeletion';
import {resolveInvoicePaymentAccount,invoiceBankLinks} from './invoicePaymentAccount';
import { createHttpError } from "../utils/http";
import {issueGeneralInvoice} from './generalInvoice';
import {allocateDocumentNumber} from './documentNumber';
import { editTransaction, retryEditTransaction, STALE_EDIT } from "../utils/editRevision";
import { buildInvoiceSource } from "./invoiceSource";
import { rebaseInvoiceFinalLocks } from "./invoiceFinalLock";
import { invoiceFamily, invoiceSettlement } from "./invoiceSettlement";

const fail = (code: string): never => { throw createHttpError(409, code); };
export const INVOICE_TEMPLATE_VERSION = "BARO_INVOICE_V1";
const parseQuantity = (value: unknown) => {
  if (!/^\d+$/.test(String(value ?? ""))) fail("INVOICE_ISSUE_INVALID_QUANTITY");
  const quantity = Number(value);
  if (!Number.isSafeInteger(quantity) || quantity > 2147483647) fail("INVOICE_ISSUE_INVALID_QUANTITY");
  return quantity;
};
const parsePriceMinor = (value: unknown) => {
  if (!/^\d+(\.\d{1,4})?$/.test(String(value ?? ""))) return null;
  const [whole, fraction = ""] = String(value).split(".");
  const minor = BigInt(whole!) * 10000n + BigInt(fraction.padEnd(4, "0"));
  return minor > 0n ? minor : null;
};
const parseMoneyScale4 = (value: unknown) => {
  if (!/^\d+(\.\d{1,4})?$/.test(String(value ?? ""))) return null;
  const [whole, fraction = ""] = String(value).split(".");
  return BigInt(whole!) * 10000n + BigInt(fraction.padEnd(4, "0"));
};
const scale4Decimal = (value: bigint) => { const text = value.toString().padStart(5, "0"); return `${text.slice(0, -4)}.${text.slice(-4)}`; };
const currencyDigits = (currencyCode: string) => {
  try { return new Intl.NumberFormat("en", { style: "currency", currency: currencyCode }).resolvedOptions().maximumFractionDigits ?? 2; }
  catch { fail("INVOICE_ISSUE_INVALID_CURRENCY"); }
  return 2;
};
const decimal = (minor: bigint, digits: number) => {
  const sign = minor < 0n ? "-" : "";
  const padded = (minor < 0n ? -minor : minor).toString().padStart(digits + 1, "0");
  return sign + (digits ? `${padded.slice(0, -digits)}.${padded.slice(-digits)}` : padded);
};
const percentage = (value: unknown) => {
  const raw = String(value ?? "").trim() || "100";
  if (!/^\d+(\.\d{1,2})?$/.test(raw) || Number(raw) <= 0 || Number(raw) > 100) fail("INVOICE_ISSUE_INVALID_PERCENTAGE");
  const [whole, fraction = ""] = raw.split(".");
  return { raw, basisPoints: BigInt(whole!) * 100n + BigInt(fraction.padEnd(2, "0")) };
};

export const calculateInvoiceIssueSnapshot = (content: any, sources: any[], settlementContext: Record<string, any> = {}) => {
  const digits = currencyDigits(content.currency);
  const rateText=String(content.fields?.vatRate??'0');
  if(!/^\d+(\.\d{1,2})?$/.test(rateText)||Number(rateText)>100||!['E','Z','V'].includes(content.fields?.vatTreatment||'E')||(content.fields?.vatTreatment||'E')!=='V'&&Number(rateText)!==0)fail('INVOICE_DRAFT_INVALID');
  const rate=BigInt(Math.round(Number(rateText)*100));
  const sourceLines = new Map<string, any>();
  const sourceStyles = new Map<string, any>();
  const sourceOrders = new Map<string, any>();
  for (const source of sources) {
    sourceOrders.set(source.orderId, source);
    for (const style of source.styles) sourceStyles.set(JSON.stringify([source.orderId, style.styleId]), style);
    for (const line of source.lines) sourceLines.set(JSON.stringify([source.orderId, line.key]), { ...line, orderId: source.orderId });
  }
  if (content.lines.length !== sourceLines.size) fail("INVOICE_SOURCE_CHANGED");
  const quantities = new Map<string, number>();
  for (const input of content.lines) {
    const source = sourceLines.get(input.key);
    if (!source) fail("INVOICE_SOURCE_CHANGED");
    const quantity = parseQuantity(input.quantity);
    if (quantity !== source.orderedQuantity && !String(input.adjustmentReason || "").trim()) fail("INVOICE_ISSUE_ADJUSTMENT_REASON_REQUIRED");
    const styleKey = JSON.stringify([source.orderId, source.styleId]);
    quantities.set(styleKey, (quantities.get(styleKey) || 0) + quantity);
  }
  const orderMinor = new Map<string, bigint>();
  const divisor = 10n ** BigInt(4 - Math.min(4, digits));
  const lines = content.lines.map((input: any) => {
    const source = sourceLines.get(input.key)!;
    const quantity = parseQuantity(input.quantity);
    const styleKey = JSON.stringify([source.orderId, source.styleId]);
    const style = sourceStyles.get(styleKey);
    const list = style?.prices?.find((row: any) => row.pricingBasis === content.basis && row.currencyCode === content.currency);
    const entries = [...(list?.entries || [])].sort((a: any, b: any) => a.quantity - b.quantity);
    const styleQuantity = quantities.get(styleKey) || 0;
    const entry = entries.filter((row: any) => row.quantity <= styleQuantity).at(-1) || entries[0];
    const manual = input.unitPriceOverride !== undefined;
    const unitPrice = manual ? input.unitPriceOverride : entry?.unitPrice;
    const priceMinor = parsePriceMinor(unitPrice);
    if (quantity > 0 && priceMinor == null) fail("INVOICE_ISSUE_PRICE_MISSING");
    const amountMinor = priceMinor == null ? 0n : (priceMinor * BigInt(quantity) + divisor / 2n) / divisor;
    orderMinor.set(source.orderId, (orderMinor.get(source.orderId) || 0n) + amountMinor);
    return { orderId: source.orderId, workOrderItemId: source.itemId, sourceItemId: source.itemId,
      lineKey: input.key, styleId: source.styleId ?? null, styleCode: source.styleCode || "",
      styleName: source.description || "", description: source.description || "", color: source.color || "",
      gender: source.gender || "", size: source.size || "", quantity, bucketQuantity: entry?.quantity ?? 0,
      unitPrice: priceMinor == null ? "0" : unitPrice, amount: decimal(amountMinor, digits), priceId: manual ? null : entry?.priceId ?? null,
      bucketVersionId: list?.versionId ?? null, remark: input.remark || "", adjustmentReason: input.adjustmentReason || "",
      hsCode: input.hsCode || "", origin: input.origin || "" };
  });
  const finalShipment=content.fields?.billingMode==='FINAL_SHIPMENT';
  if (!finalShipment&&!lines.some((line: any) => line.quantity > 0)) fail("INVOICE_ISSUE_EMPTY");
  let totalMinor = 0n;
  let receivableAddedMinor = 0n;
  const orders = content.orders.map((input: any) => {
    const source = sourceOrders.get(input.orderId); if (!source) fail("INVOICE_SOURCE_CHANGED");
    const percent = percentage(content.percentages?.[input.orderId]);
    const basisMinor = orderMinor.get(input.orderId) || 0n;
    const adjustmentText = String(content.settlements?.[input.orderId]?.adjustment ?? '').trim() || '0';
    const adjustmentScale4 = /^[+-]?\d+(\.\d{1,4})?$/.test(adjustmentText) ? parseMoneyScale4(adjustmentText.replace(/^[+-]/, '')) : null;
    if (adjustmentScale4 === null) fail("INVOICE_ISSUE_INVALID_ADJUSTMENT");
    const adjustmentMinor = (adjustmentText.startsWith('-') ? -1n : 1n) * ((adjustmentScale4! + divisor / 2n) / divisor);
    if (adjustmentMinor !== 0n && !String(content.fields?.notes || '').trim()) fail("INVOICE_ISSUE_ADJUSTMENT_REASON_REQUIRED");
    const context = settlementContext[input.orderId] || {};
    const priorBilledMinor = ((parseMoneyScale4(context.priorBilledAmount) ?? 0n) + divisor / 2n) / divisor;
    const supplyMinor = (basisMinor * percent.basisPoints + 5000n) / 10000n + adjustmentMinor;
    const vatMinor = (supplyMinor * rate + 5000n) / 10000n;
    const billedMinor = supplyMinor + vatMinor + (content.fields?.billingMode==='INSTALLMENT'?priorBilledMinor:0n);
    if(content.fields?.billingMode==='INSTALLMENT'&&billedMinor>basisMinor+(basisMinor*rate+5000n)/10000n+adjustmentMinor+1n)fail('INVOICE_INSTALLMENT_EXCEEDS_TOTAL');
    if (billedMinor < 0n) fail("INVOICE_ISSUE_INVALID_ADJUSTMENT");
    const defaultScale4 = parseMoneyScale4(finalShipment?context.priorBilledAmount:context.defaultDeductionAmount) ?? 0n;
    const defaultMinor = (defaultScale4 + divisor / 2n) / divisor;
    const deductionText = String(content.settlements?.[input.orderId]?.deduction ?? "").trim();
    const appliedScale4 = finalShipment?defaultScale4:deductionText ? parseMoneyScale4(deductionText) : defaultScale4;
    if (appliedScale4 === null) throw createHttpError(409, "INVOICE_ISSUE_INVALID_DEDUCTION");
    const appliedMinor = (appliedScale4 + divisor / 2n) / divisor;
    const deductionReason = String(content.settlements?.[input.orderId]?.reason || "").trim();
    if (appliedMinor !== defaultMinor && !deductionReason) fail("INVOICE_ISSUE_DEDUCTION_REASON_REQUIRED");
    if (!finalShipment&&appliedMinor > billedMinor) fail("INVOICE_ISSUE_EXCESS_DEDUCTION_REVIEW");
    const netMinor = billedMinor - appliedMinor;
    const priorReceivedMinor = ((parseMoneyScale4(context.priorReceivedAmount) ?? 0n) + divisor / 2n) / divisor;
    const priorOutstandingMinor = priorBilledMinor > priorReceivedMinor ? priorBilledMinor - priorReceivedMinor : 0n;
    // The statement deduction must not change the debt incurred. Existing debt
    // is subtracted exactly once, regardless of whether it has been paid.
    if (!finalShipment&&billedMinor < priorBilledMinor) fail("INVOICE_CREDIT_REVIEW_REQUIRED");
    const differenceMinor = billedMinor - priorBilledMinor;
    const newReceivableMinor = differenceMinor>0n?differenceMinor:0n;
    totalMinor += netMinor;
    receivableAddedMinor += newReceivableMinor;
    return { workOrderId: source.workOrderId, sourceOrderId: source.orderId, sourceOrderNumber: source.orderNumber,
      sourceUpdatedAt: source.sourceUpdatedAt, billingPercentage: percent.raw, billingComplete:input.billingComplete===true,
      vatRate:rateText,vatAmount:decimal(vatMinor,digits),supplyAmount:decimal(supplyMinor,digits),
      ...(finalShipment?{creditAmount:decimal(differenceMinor<0n?-differenceMinor:0n,digits)}:{}),
      adjustmentAmount: decimal(adjustmentMinor, digits),
      basisAmount: decimal(basisMinor, digits), billedAmount: decimal(billedMinor, digits),
      priorBilledAmount: String(context.priorBilledAmount || "0"), priorReceivedAmount: String(context.priorReceivedAmount || "0"),
      defaultDeductionAmount: decimal(defaultMinor, digits), appliedDeductionAmount: decimal(appliedMinor, digits),
      deductionReason, netAmount: decimal(netMinor, digits), priorOutstandingAmount: decimal(priorOutstandingMinor, digits),
      receivableAdded: decimal(newReceivableMinor, digits) };
  });
  const subtotalMinor = [...orderMinor.values()].reduce((sum, value) => sum + value, 0n);
  return { pricingBasis: content.basis, currencyCode: content.currency, subtotal: decimal(subtotalMinor, digits),
    total: decimal(totalMinor, digits), receivableAdded: decimal(receivableAddedMinor, digits), orders, lines, snapshot: { version: 3,
      ...(finalShipment?{shippingFinal:structuredClone(sources[0].shipping)}:{}),
      templateVersion: INVOICE_TEMPLATE_VERSION,
      rendering: { format: "HTML_PRINT", originalPdfStored: false },
      fields: structuredClone(content.fields),
      pricingBasis: content.basis, currencyCode: content.currency, subtotal: decimal(subtotalMinor, digits),
      total: decimal(totalMinor, digits), receivableAdded: decimal(receivableAddedMinor, digits), orders, lines } };
};

export async function issueInvoiceDraft(db: any, sellerOrgId: number, actor: string, draftId: string, revision: unknown, preview=false) {
  if (!Number.isSafeInteger(revision) || Number(revision) < 1) fail("INVOICE_ISSUE_INVALID_REVISION");
  return retryEditTransaction(db, async (tx: any) => {
    const draft = await tx.invoiceDraft.findFirst({ where: { id: draftId, sellerOrgId }, include: { orders: true, lines: true } });
    if (!draft) throw createHttpError(404, "INVOICE_DRAFT_NOT_FOUND");
    const issueKey = `${draft.id}:${revision}`;
    const existing = await tx.invoice.findFirst({ where: { sellerOrgId, clientKey: issueKey } });
    if (existing) return existing;
    if (draft.revision !== revision) throw createHttpError(409, STALE_EDIT);
    const content: any = structuredClone(draft.content);
    requiredCashScheduleDate(content.fields?.expectedCollectionDate);
    if(content.documentKind==='GENERAL')return issueGeneralInvoice(tx,sellerOrgId,actor,{...draft,content},issueKey,preview);
    const revisionReason = String(draft.revisionReason || "").trim();
    const revisedFrom = draft.revisionOfInvoiceId ? await tx.invoice.findFirst({
      where: { id: draft.revisionOfInvoiceId, sellerOrgId }, include: { orders: true },
    }) : null;
    if (draft.revisionOfInvoiceId && (!revisedFrom || revisedFrom.status !== "ISSUED" || !revisionReason)) {
      fail("INVOICE_REVISION_SOURCE_INVALID");
    }
    if (revisedFrom) {
      await assertInvoicePaymentUnlinked(tx,revisedFrom.id);
      if (await tx.invoiceCredit.count({ where: { invoiceId: revisedFrom.id, voidedAt: null } })) fail('INVOICE_CREDIT_VOID_BEFORE_REVISION');
      const originalIds = revisedFrom.orders.map((row: any) => row.sourceOrderId).sort();
      const requestedIds = content.orders.map((row: any) => row.orderId).sort();
      if (revisedFrom.buyerOrgId !== draft.buyerOrgId || revisedFrom.currencyCode !== content.currency
        || JSON.stringify(originalIds) !== JSON.stringify(requestedIds)) fail("INVOICE_REVISION_SCOPE_CHANGED");
      const later = await tx.invoiceOrder.findFirst({ where: { sourceOrderId: { in: originalIds },
        invoice: { sellerOrgId, status: "ISSUED", sequenceNumber: { gt: revisedFrom.sequenceNumber } } } });
      if (later) fail("INVOICE_REVISION_REVERSE_ORDER_REQUIRED");
    }
    if (!Number.isFinite(Date.parse(content.fields?.date || ""))) fail("INVOICE_ISSUE_DOCUMENT_FIELDS_REQUIRED");
    const orders = await tx.workOrder.findMany({ where: { sellerOrgId, buyerOrgId: draft.buyerOrgId,
      orderId: { in: content.orders.map((row: any) => row.orderId) } },
      include: { workOrderItems: { include: { style: true, color: true } }, priorCompletions: { where: { canceledAt: null } }, buyerOrg: true, sellerOrg: true } });
    if (orders.length !== content.orders.length) fail("INVOICE_SOURCE_CHANGED");
    if (!revisedFrom) {
      for (const order of [...orders].sort((a: any, b: any) => a.id - b.id)) {
        await tx.$queryRawUnsafe('SELECT id FROM "WorkOrder" WHERE id = $1 AND "sellerOrgId" = $2 FOR UPDATE', order.id, sellerOrgId);
      }
      if(await tx.orderInvoicePolicy.findFirst({where:{orgId:sellerOrgId,workOrderId:{in:orders.map((order:any)=>order.id)},excluded:true}})) fail("INVOICE_ORDER_MANAGEMENT_EXCLUDED");
      const fullyBilled = await tx.invoiceOrder.findFirst({ where: {
        workOrderId: { in: orders.map((order: any) => order.id) }, billingComplete: true,
        invoice: { sellerOrgId, buyerOrgId: draft.buyerOrgId, status: "ISSUED" },
      } });
      if (fullyBilled) fail("INVOICE_ORDER_BILLING_COMPLETE");
    }
    for (const requested of content.orders) {
      const row = orders.find((order: any) => order.orderId === requested.orderId);
      if (!row || row.updatedAt.toISOString() !== requested.sourceUpdatedAt) fail("INVOICE_SOURCE_CHANGED");
    }
    const styleIds = [...new Set(orders.flatMap((order: any) => order.workOrderItems.map((item: any) => item.styleId).filter(Boolean)))];
    const relationship = await tx.orgRelationship.findFirst({ where: { manufacturerOrgId: sellerOrgId, brandOrgId: draft.buyerOrgId },
      include: { salesBucketSetVersion: { include: { entries: true } },
        salesBucketOverrides: { include: { quantityBucketSetVersion: { include: { entries: true } } } },
        salesPriceLists: { where: { styleId: { in: styleIds } }, include: { currency: true, prices: true } } } });
    const sources = await Promise.all(orders.map(async(order: any) => ({ ...(content.fields?.billingMode?invoiceSourceWithShipments(order,[],[],relationship,await orderShipmentBasis(tx,sellerOrgId,order)):buildInvoiceSource(order, [], [], relationship)), workOrderId: order.id })));
    assertFinalShipmentContent(content,sources);
    if(content.fields?.billingMode==='FINAL_SHIPMENT'&&revisedFrom)fail('INVOICE_FINAL_SETTLEMENT_IMMUTABLE');
    const settlementContext: Record<string, any> = {};
    for (const source of sources) {
      const previous = await tx.invoiceOrder.findMany({ where: { sourceOrderId: source.orderId,
        invoice: { sellerOrgId, currencyCode: content.currency } },
        include: { invoice: { include: { credits: true, payments: { where: { voidedAt: null }, include: {
          allocations: { where: { voidedAt: null }, select: { invoiceOrderId: true, amount: true } },
        } }, orders: { select: { id: true } } } } } });
      settlementContext[source.orderId] = invoiceSettlement(previous, revisedFrom ? invoiceFamily(revisedFrom) : undefined);
    }
    await resolveInvoicePaymentAccount(tx,sellerOrgId,content.fields);
    if(content.basis==='MANUFACTURING_SERVICE_PRICE'){content.fields.vatTreatment??='E';content.fields.vatRate??='0';}
    const accounting = await orderInvoiceAccounting(tx,sellerOrgId,content);
    const calculated = calculateInvoiceIssueSnapshot(content, sources, settlementContext);
    if(accounting)(calculated.snapshot as any).accounting=accounting;
    for (const order of calculated.orders) {
      const revisedOrder = revisedFrom?.orders.find((row: any) => row.sourceOrderId === order.sourceOrderId);
      const prior = revisedOrder ? null : await tx.invoiceOrder.findFirst({ where: { sourceOrderId: order.sourceOrderId,
        invoice: { sellerOrgId } }, orderBy: { installmentNumber: "desc" }, select: { installmentNumber: true } });
      (order as any).installmentNumber = revisedOrder?.installmentNumber ?? ((prior?.installmentNumber || 0) + 1);
    }
    calculated.snapshot.orders = calculated.orders;
    if(preview)return {...calculated,documentKind:'ORDER',buyerOrgId:draft.buyerOrgId};
    const invoiceNumber=await allocateDocumentNumber(tx,sellerOrgId,'INV',content.fields.date,'');
    calculated.snapshot.fields={...calculated.snapshot.fields,number:invoiceNumber,logoDataUrl:(await companyBranding(tx,sellerOrgId)).logoDataUrl};
    const latest = await tx.invoice.findFirst({ where: { sellerOrgId }, orderBy: { sequenceNumber: "desc" }, select: { sequenceNumber: true } });
    const invoice = await tx.invoice.create({ data: { ...invoiceBankLinks(content.fields), sellerOrgId, buyerOrgId: draft.buyerOrgId, invoiceNumber,
      clientKey: issueKey, sequenceNumber: (latest?.sequenceNumber || 0) + 1, pricingBasis: calculated.pricingBasis,
      transactionCodeId:accounting?.transactionCodeId??null,
      currencyCode: calculated.currencyCode, subtotal: calculated.subtotal, total: calculated.total, receivableAdded: calculated.receivableAdded,
      snapshot: calculated.snapshot, issuedBy: actor, revisionOfInvoiceId: revisedFrom?.id ?? null,
      rootInvoiceId: revisedFrom ? (revisedFrom.rootInvoiceId || revisedFrom.id) : null,
      revisionNumber: revisedFrom ? revisedFrom.revisionNumber + 1 : 1, revisionReason } });
    for (const order of calculated.orders) {
      const { creditAmount:_creditAmount, adjustmentAmount: _adjustmentAmount, vatRate:_vatRate,vatAmount:_vatAmount,supplyAmount:_supplyAmount, ...storedOrder } = order;
      const orderRow = await tx.invoiceOrder.create({ data: { invoiceId: invoice.id, ...storedOrder } });
      const related = calculated.lines.filter((line: any) => line.orderId === order.sourceOrderId);
      if (related.length) await tx.invoiceLine.createMany({ data: related.map(({ orderId: _orderId, ...line }: any) => ({
        ...line, invoiceId: invoice.id, invoiceOrderId: orderRow.id,
      })) });
    }
    if(content.fields?.billingMode==='FINAL_SHIPMENT'){
      for(const finalOrder of calculated.orders){
        let remaining=money4((finalOrder as any).creditAmount||'0');
        const prior=await tx.invoiceOrder.findMany({where:{sourceOrderId:finalOrder.sourceOrderId,invoice:{sellerOrgId,currencyCode:content.currency,status:'ISSUED',id:{not:invoice.id}}},include:{invoice:{include:{credits:true}}},orderBy:{installmentNumber:'desc'}});
        for(const row of prior){
          if(remaining===0n)break;
          const credited=row.invoice.credits.filter((credit:any)=>credit.invoiceOrderId===row.id&&!credit.voidedAt).reduce((sum:bigint,credit:any)=>sum+money4(credit.amount),0n);
          const available=money4(row.receivableAdded)-credited,amount=remaining<available?remaining:available;
          if(amount<=0n)continue;
          const credit=await tx.invoiceCredit.create({data:{invoiceId:row.invoiceId,invoiceOrderId:row.id,clientKey:`settlement-${invoice.id}`,amount:decimal4(amount),reason:content.fields.notes,createdBy:actor,snapshot:{version:1,settlementInvoiceId:invoice.id,invoiceNumber:row.invoice.invoiceNumber,sourceOrderId:row.sourceOrderId,sourceOrderNumber:row.sourceOrderNumber,currencyCode:content.currency,amount:decimal4(amount),reason:content.fields.notes,seller:content.fields.seller,buyer:content.fields.buyer}}});
          await tx.$executeRawUnsafe('INSERT INTO "InvoiceSettlementCredit"("invoiceId","orgId","creditId") VALUES($1,$2,$3)',invoice.id,sellerOrgId,credit.id);
          remaining-=amount;
        }
        if(remaining!==0n)fail('INVOICE_CREDIT_EXCEEDS_DEBT');
      }
    }
    if (revisedFrom) {
      await rebaseInvoiceFinalLocks(tx, sellerOrgId, actor, revisedFrom.id, invoice.id);
      const superseded = await tx.invoice.updateMany({ where: { id: revisedFrom.id, sellerOrgId, status: "ISSUED" },
        data: { status: "SUPERSEDED" } });
      if (superseded.count !== 1) throw createHttpError(409, STALE_EDIT);
    }
    return invoice;
  });
}

export async function cancelIssuedInvoice(db: any, sellerOrgId: number, actor: string, invoiceId: string, reason: unknown, approvedTransaction = false) {
  if (!approvedTransaction) fail("CHANGE_APPROVAL_REQUIRED");
  const cancellationReason = String(reason || "").trim();
  if (!cancellationReason || cancellationReason.length > 1000) fail("INVOICE_CANCELLATION_REASON_REQUIRED");
  const work = async (tx: any) => {
    const invoice = await tx.invoice.findFirst({ where: { id: invoiceId, sellerOrgId }, include: { orders: true } });
    if (!invoice) throw createHttpError(404, "INVOICE_NOT_FOUND");
    if (invoice.status === "CANCELLED") return invoice;
    if(invoice.snapshot?.fields?.billingMode==='FINAL_SHIPMENT')fail("INVOICE_FINAL_SETTLEMENT_IMMUTABLE");
    const lockedOrder = await tx.workOrder.findFirst({
      where: { sellerOrgId, invoiceFinalLockInvoiceId: invoice.id },
      select: { id: true },
    });
    if (lockedOrder) fail("INVOICE_FINAL_LOCK_UNLOCK_REQUIRED");
    const later = await tx.invoiceOrder.findFirst({ where: { sourceOrderId: { in: invoice.orders.map((row: any) => row.sourceOrderId) },
      invoice: { sellerOrgId, status: "ISSUED", sequenceNumber: { gt: invoice.sequenceNumber } } } });
    if (later) fail("INVOICE_CANCEL_REVERSE_ORDER_REQUIRED");
    const updated = await tx.invoice.updateMany({ where: { id: invoiceId, sellerOrgId, status: "ISSUED" },
      data: { status: "CANCELLED", cancelledBy: actor, cancelledAt: new Date(), cancellationReason } });
    if (updated.count !== 1) throw createHttpError(409, STALE_EDIT);
    return tx.invoice.findFirst({ where: { id: invoiceId, sellerOrgId } });
  };
  return approvedTransaction ? work(db) : editTransaction(db,work);
}

export async function deleteIssuedInvoice(db: any, sellerOrgId: number, actor: string, invoiceId: string, reason: unknown, approvedTransaction = false) {
  const deletionReason = String(reason || "").trim();
  if (!deletionReason || deletionReason.length > 1000) fail("INVOICE_CANCELLATION_REASON_REQUIRED");
  if (!approvedTransaction) fail("CHANGE_APPROVAL_REQUIRED");
  const work = async (tx: any) => {
    const invoice = await tx.invoice.findFirst({ where: { id: invoiceId, sellerOrgId }, include: { orders: true } });
    if (!invoice) throw createHttpError(404, "INVOICE_NOT_FOUND");
    if (invoice.status === "DELETED") return invoice;
    if (!["ISSUED", "CANCELLED"].includes(invoice.status)) fail("CHANGE_SOURCE_CHANGED");
    const lockedOrder = await tx.workOrder.findFirst({
      where: { sellerOrgId, invoiceFinalLockInvoiceId: invoice.id },
      select: { id: true },
    });
    if (lockedOrder) fail("INVOICE_FINAL_LOCK_UNLOCK_REQUIRED");
    const later = await tx.invoiceOrder.findFirst({ where: { sourceOrderId: { in: invoice.orders.map((row: any) => row.sourceOrderId) },
      invoice: { sellerOrgId, status: "ISSUED", sequenceNumber: { gt: invoice.sequenceNumber } } } });
    if (later) fail("INVOICE_CANCEL_REVERSE_ORDER_REQUIRED");
    await assertInvoiceDeletable(tx,sellerOrgId,invoiceId);
    await tx.accountingOpeningItem.deleteMany({where:{orgId:sellerOrgId,invoiceId,side:'AR',kind:{in:['SETTLED','EXCLUDED']},voidedAt:{not:null}}});
    // sourceId and beforeSnapshot retain the approval evidence after detaching its live FK.
    await tx.changeApprovalRequest.updateMany({where:{orgId:sellerOrgId,invoiceId},data:{invoiceId:null}});
    await tx.invoiceLine.deleteMany({where:{invoiceId}});
    await tx.invoiceOrder.deleteMany({where:{invoiceId}});
    await tx.invoiceGeneralLine.deleteMany({where:{invoiceId,sellerOrgId}});
    await tx.$executeRawUnsafe('UPDATE "InvoiceEditEvent" SET "invoiceId"=NULL WHERE "invoiceId"=$1 AND "orgId"=$2',invoiceId,sellerOrgId);
    await tx.invoice.delete({where:{id:invoiceId}});
    return {id:invoiceId,deleted:true};
  };
  return approvedTransaction ? work(db) : editTransaction(db,work);
}

import { guardInvoiceCashCorrection } from './invoiceCashGuard';

export async function recordInvoicePayment(db: any, sellerOrgId: number, actor: string, invoiceId: string, body: any) {
  const rawAmount = String(body?.amount || "").trim();
  const clientKey = String(body?.clientKey || "").trim();
  const receivedAt = new Date(String(body?.receivedAt || ""));
  if (!/^\d+(\.\d{1,4})?$/.test(rawAmount) || Number(rawAmount) <= 0 || !/^[A-Za-z0-9_-]{16,100}$/.test(clientKey) || !Number.isFinite(receivedAt.getTime())) {
    fail("INVOICE_PAYMENT_INVALID");
  }
  const reference = String(body?.reference || "").trim(), note = String(body?.note || "").trim();
  const kind = body?.kind === "REFUND" ? "REFUND"
    : body?.kind == null || body?.kind === "RECEIPT" ? "RECEIPT" : fail("INVOICE_PAYMENT_INVALID");
  if (reference.length > 500 || note.length > 2000) fail("INVOICE_PAYMENT_INVALID");
  return editTransaction(db, async (tx: any) => {
    const invoice = await tx.invoice.findFirst({ where: { id: invoiceId, sellerOrgId },include:{openingAdjustments:{where:{voidedAt:null},select:{id:true}}} });
    if (!invoice) throw createHttpError(404, "INVOICE_NOT_FOUND");
    const paymentCurrency=invoice.currencyCode==='MIX'?String(body.currencyCode||''):invoice.currencyCode;
    invoiceCurrencyAmount(invoice,paymentCurrency);
    const existing = await tx.invoicePayment.findFirst({ where: { invoiceId, clientKey } });
    if (existing) {
      if (existing.currencyCode!==paymentCurrency || (parseMoneyScale4(existing.amount) ?? -1n) !== (parseMoneyScale4(rawAmount) ?? -2n)
        || new Date(existing.receivedAt).getTime() !== receivedAt.getTime()
        || existing.kind !== kind || existing.reference !== reference || existing.note !== note) fail("INVOICE_PAYMENT_RETRY_MISMATCH");
      return existing;
    }
    if (invoice.openingAdjustments?.length) throw createHttpError(409,"OPENING_SOURCE_LOCKED");
    if (kind === "RECEIPT" && invoice.status !== "ISSUED") fail("INVOICE_PAYMENT_CANCELLED_INVOICE");
    if (kind === "REFUND") {
      const familyId = invoiceFamily(invoice);
      const family = await tx.invoice.findMany({ where: { sellerOrgId,
        OR: [{ id: familyId }, { rootInvoiceId: familyId }] }, include: { payments: true } });
      const available = family.reduce((sum: bigint, row: any) => sum + row.payments.filter((payment: any) => !payment.voidedAt&&payment.currencyCode===paymentCurrency)
        .reduce((paymentSum: bigint, payment: any) => paymentSum
          + (payment.kind === "REFUND" ? -1n : 1n) * (parseMoneyScale4(payment.amount) ?? 0n), 0n), 0n);
      if ((parseMoneyScale4(rawAmount) ?? 0n) > available) fail("INVOICE_REFUND_EXCEEDS_RECEIPTS");
    }
    return tx.invoicePayment.create({ data: { invoiceId, clientKey, amount: rawAmount,
      kind, currencyCode: paymentCurrency, receivedAt, reference, note, createdBy: actor } });
  });
}

export async function voidInvoicePayment(db: any, sellerOrgId: number, actor: string, paymentId: string, reason: unknown) {
  const voidReason = String(reason || "").trim();
  if (!voidReason || voidReason.length > 1000) fail("INVOICE_PAYMENT_VOID_REASON_REQUIRED");
  return editTransaction(db, async (tx: any) => {
    const payment = await tx.invoicePayment.findFirst({ where: { id: paymentId, invoice: { sellerOrgId } } });
    if (!payment) throw createHttpError(404, "INVOICE_PAYMENT_NOT_FOUND");
    if (payment.voidedAt) {
      if (payment.voidReason !== voidReason) fail("INVOICE_PAYMENT_VOID_RETRY_MISMATCH");
      return payment;
    }
    const updated = await tx.invoicePayment.updateMany({ where: { id: paymentId, voidedAt: null },
      data: { voidedAt: new Date(), voidedBy: actor, voidReason } });
    if (updated.count !== 1) throw createHttpError(409, STALE_EDIT);
    await guardInvoiceCashCorrection(tx, sellerOrgId, payment.invoiceId);
    return tx.invoicePayment.findFirst({ where: { id: paymentId } });
  });
}

export async function replaceInvoicePaymentAllocations(db: any, sellerOrgId: number, actor: string, paymentId: string, body: any) {
  const batchKey = String(body?.clientKey || "").trim();
  const changeReason = String(body?.reason || "").trim();
  if (!/^[A-Za-z0-9_-]{16,100}$/.test(batchKey) || changeReason.length > 1000 || !Array.isArray(body?.allocations)) {
    fail("INVOICE_PAYMENT_ALLOCATION_INVALID");
  }
  const parsed = body.allocations.map((row: any) => ({
    invoiceOrderId: Number(row?.invoiceOrderId), amount: String(row?.amount || "").trim(),
  }));
  if (!parsed.length || parsed.some((row: any) => !Number.isSafeInteger(row.invoiceOrderId)
    || !/^\d+(\.\d{1,4})?$/.test(row.amount) || (parseMoneyScale4(row.amount) ?? 0n) <= 0n)
    || new Set(parsed.map((row: any) => row.invoiceOrderId)).size !== parsed.length) {
    fail("INVOICE_PAYMENT_ALLOCATION_INVALID");
  }
  return editTransaction(db, async (tx: any) => {
    const payment = await tx.invoicePayment.findFirst({ where: { id: paymentId, invoice: { sellerOrgId } },
      include: { invoice: { include: { orders: { select: { id: true } } } } } });
    if (!payment) throw createHttpError(404, "INVOICE_PAYMENT_NOT_FOUND");
    if (payment.voidedAt) {
      fail("INVOICE_PAYMENT_ALLOCATION_CLOSED");
    }
    const allowed = new Set(payment.invoice.orders.map((row: any) => row.id));
    if (parsed.some((row: any) => !allowed.has(row.invoiceOrderId))) fail("INVOICE_PAYMENT_ALLOCATION_ORDER_SCOPE");
    const total = parsed.reduce((sum: bigint, row: any) => sum + (parseMoneyScale4(row.amount) ?? 0n), 0n);
    if (total > (parseMoneyScale4(payment.amount) ?? 0n)) fail("INVOICE_PAYMENT_ALLOCATION_EXCEEDS_PAYMENT");
    const retried = await tx.invoicePaymentAllocation.findMany({ where: { paymentId, batchKey }, orderBy: { invoiceOrderId: "asc" } });
    if (retried.length) {
      const expected = [...parsed].sort((a: any, b: any) => a.invoiceOrderId - b.invoiceOrderId);
      if (retried.length !== expected.length || retried.some((row: any, index: number) =>
        row.invoiceOrderId !== expected[index].invoiceOrderId || (parseMoneyScale4(row.amount) ?? 0n) !== (parseMoneyScale4(expected[index].amount) ?? 0n))) {
        fail("INVOICE_PAYMENT_ALLOCATION_RETRY_MISMATCH");
      }
      return retried;
    }
    const active = await tx.invoicePaymentAllocation.findMany({ where: { paymentId, voidedAt: null } });
    if (active.length && !changeReason) fail("INVOICE_PAYMENT_ALLOCATION_REASON_REQUIRED");
    if (active.length) await tx.invoicePaymentAllocation.updateMany({ where: { paymentId, voidedAt: null },
      data: { voidedAt: new Date(), voidedBy: actor, voidReason: changeReason } });
    await tx.invoicePaymentAllocation.createMany({ data: parsed.map((row: any) => ({ ...row, paymentId,
      invoiceId: payment.invoice.id, batchKey, createdBy: actor })) });
    await guardInvoiceCashCorrection(tx, sellerOrgId, payment.invoice.id);
    return tx.invoicePaymentAllocation.findMany({ where: { paymentId, batchKey }, orderBy: { invoiceOrderId: "asc" } });
  });
}

export async function createInvoiceRevisionDraft(db: any, sellerOrgId: number, actor: string, invoiceId: string, body: any) {
  const clientKey = String(body?.clientKey || "").trim();
  const revisionReason = String(body?.reason || "").trim();
  if (!/^[A-Za-z0-9_-]{16,100}$/.test(clientKey) || !revisionReason || revisionReason.length > 1000) {
    fail("INVOICE_REVISION_INVALID");
  }
  return editTransaction(db, async (tx: any) => {
    const retried = await tx.invoiceDraft.findFirst({ where: { sellerOrgId, clientKey } });
    if (retried) {
      if (retried.revisionOfInvoiceId !== invoiceId || retried.revisionReason !== revisionReason) fail("INVOICE_REVISION_RETRY_MISMATCH");
      return retried;
    }
    const invoice = await tx.invoice.findFirst({ where: { id: invoiceId, sellerOrgId }, include: { cashScheduleEvents:{orderBy:{revision:'desc'},take:1},openingAdjustments:{where:{voidedAt:null},select:{id:true}}, orders: true, lines: true } });
    if (!invoice) throw createHttpError(404, "INVOICE_NOT_FOUND");
    if (invoice.openingAdjustments?.length) throw createHttpError(409,"OPENING_SOURCE_LOCKED");
    if (invoice.status !== "ISSUED") fail("INVOICE_REVISION_SOURCE_INVALID");
    await assertInvoicePaymentUnlinked(tx,invoice.id);
    if (invoice.orders.some((row: any) => row.workOrderId == null)
      || invoice.lines.some((row: any) => row.workOrderItemId == null)) {
      fail("INVOICE_REVISION_SOURCE_REMOVED");
    }
    const existingRevision = await tx.invoice.findFirst({ where: { revisionOfInvoiceId: invoiceId } });
    if (existingRevision) fail("INVOICE_REVISION_ALREADY_ISSUED");
    const existingDraft = await tx.invoiceDraft.findFirst({ where: { revisionOfInvoiceId: invoiceId } });
    if (existingDraft) return existingDraft;
    const snapshot: any = invoice.snapshot || {};
    const content:any = invoice.documentKind==='GENERAL'?{documentKind:'GENERAL',basis:null,currency:invoice.snapshot?.currencyTotals?.[0]?.currencyCode||invoice.currencyCode,fields:{...(snapshot.fields||{}),number:`${invoice.invoiceNumber}-R${Number(invoice.revisionNumber||1)+1}`},orders:[],percentages:{},settlements:{},lines:(snapshot.lines||[]).map((line:any)=>({key:line.lineKey,transactionCodeId:line.transactionCodeId,description:line.description,unit:line.unit||'',quantity:String(line.quantity),unitPrice:String(line.unitPrice),vatRate:String(line.vatRate),remark:line.remark||'',...(line.currencyCode?{currencyCode:line.currencyCode}:{}),...(line.unitId?{unitId:line.unitId}:{}),...(line.materialItemId?{materialItemId:line.materialItemId,materialVariantId:line.materialItemSnapshot?.variantId,materialVariantRevision:line.materialItemSnapshot?.variantRevision}: {})}))}:{
      basis: invoice.pricingBasis, currency: invoice.currencyCode, fields: {
        ...(snapshot.fields || {}), number: `${invoice.invoiceNumber}-R${Number(invoice.revisionNumber || 1) + 1}`,
      },
      orders: invoice.orders.map((row: any) => ({ orderId: row.sourceOrderId, sourceUpdatedAt: row.sourceUpdatedAt.toISOString(), billingComplete:row.billingComplete===true })),
      percentages: Object.fromEntries(invoice.orders.map((row: any) => [row.sourceOrderId, String(row.billingPercentage)])),
      settlements: Object.fromEntries(invoice.orders.map((row: any) => [row.sourceOrderId, {
        deduction: String(row.appliedDeductionAmount), reason: snapshot.fields?.notes || row.deductionReason || "",
        adjustment: String(snapshot.orders?.find((order: any) => order.sourceOrderId === row.sourceOrderId)?.adjustmentAmount || ""),
      }])),
      lines: invoice.lines.map((line: any) => ({ key: line.lineKey, quantity: String(line.quantity), unitPriceOverride: String(line.unitPrice), remark: line.remark || "",
        adjustmentReason: line.adjustmentReason || "", hsCode: line.hsCode || "", origin: line.origin || "" })),
    };
    content.fields.expectedCollectionDate=invoiceCollectionDate(invoice)||'';
    const draft = await tx.invoiceDraft.create({ data: { ...invoiceBankLinks(content.fields),sellerOrgId, buyerOrgId: invoice.buyerOrgId, clientKey,
      content, createdBy: actor, updatedBy: actor, revisionOfInvoiceId: invoice.id, revisionReason } });
    if (invoice.orders.length) await tx.invoiceDraftOrder.createMany({ data: invoice.orders.map((row: any) => ({ draftId: draft.id,
      workOrderId: row.workOrderId, sourceOrderId: row.sourceOrderId, sourceUpdatedAt: row.sourceUpdatedAt })) });
    if (invoice.lines.length) await tx.invoiceDraftLine.createMany({ data: invoice.lines.map((line: any) => ({ draftId: draft.id,
      workOrderItemId: line.workOrderItemId, sourceItemId: line.sourceItemId, lineKey: line.lineKey })) });
    return draft;
  });
}
