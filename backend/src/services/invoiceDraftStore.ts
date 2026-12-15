import {orderShipmentBasis,invoiceSourceWithShipments} from './orderShipmentSettlement';
import {assertUnusedRecord} from './deletionPolicy';
import {shippingChargeReference,linkShippingCharge} from './shippingChargeDocuments';
import {requiredCashScheduleDate} from './cashSchedule';
import {resolveInvoicePaymentAccount,invoiceBankLinks} from './invoicePaymentAccount';
import {normalizeStoredAddress} from './companyDocumentContact';
import {generalInvoiceSource,normalizeGeneralInvoiceLines,validateGeneralInvoiceCodes} from './generalInvoice';
import { createHttpError } from "../utils/http";
import { editTransaction, STALE_EDIT } from "../utils/editRevision";
import { buildInvoiceSource } from "./invoiceSource";
import { isDeepStrictEqual } from "node:util";

const bad = (): never => { throw createHttpError(400, "INVOICE_DRAFT_INVALID"); };
const text = (value: unknown, max = 1000): string => {
  if (typeof value !== "string" || value.length > max) return bad();
  return value;
};
const object = (value: any) => {
  if (!value || typeof value !== "object" || Array.isArray(value)) return bad();
  return value;
};
const pickText = (value: any, keys: string[], max = 1000) => {
  object(value);
  return Object.fromEntries(keys.map(key => [key, text(value[key] ?? "", max)]));
};
export const normalizeInvoiceDraftContent = (body: any) => {
  object(body);
  if (!Number.isSafeInteger(body.buyerOrgId) || body.buyerOrgId <= 0) return bad();
  const general=body.documentKind==='GENERAL';
  if(body.shippingChargeId!==undefined&&!general)return bad();
  if(body.documentKind!==undefined&&!['GENERAL','ORDER'].includes(body.documentKind))return bad();
  if (!Array.isArray(body.orders) || (!general&&!body.orders.length) || body.orders.length > 100 || general&&body.orders.length) return bad();
  const orders = body.orders.map((row: any) => {
    object(row);
    const orderId = text(row.orderId, 200), sourceUpdatedAt = text(row.sourceUpdatedAt, 40);
    if (!orderId || !Number.isFinite(Date.parse(sourceUpdatedAt))) return bad();
    if(row.billingComplete!==undefined&&typeof row.billingComplete!=='boolean')return bad();
    if(row.shippingRevision!==undefined&&!/^[a-f0-9]{64}$/.test(row.shippingRevision))return bad();
    return { ...(row.shippingRevision?{shippingRevision:row.shippingRevision}:{}), orderId, sourceUpdatedAt: new Date(sourceUpdatedAt).toISOString(), billingComplete:row.billingComplete===true };
  });
  if (new Set(orders.map((row: any) => row.orderId)).size !== orders.length) return bad();
  if (!general&&!["MANUFACTURING_SERVICE_PRICE", "FINISHED_GOODS_PRICE"].includes(body.basis)) return bad();
  const currency = text(body.currency, 3);
  if (currency && !/^[A-Z]{3}$/.test(currency)) return bad();
  if (!Array.isArray(body.lines) || !body.lines.length || body.lines.length > 5000) return bad();
  // Incomplete numeric inputs may be saved, but are never issued or totaled here.
  const lines = general?normalizeGeneralInvoiceLines(body.lines):body.lines.map((row: any) => ({
    ...pickText(row, ["key", "remark", "adjustmentReason", "hsCode", "origin"]),
    quantity: text(row.quantity, 32),
    ...(row.unitPriceOverride !== undefined ? { unitPriceOverride: text(row.unitPriceOverride, 32) } : {}),
  }));
  if (new Set(lines.map((row: any) => row.key)).size !== lines.length) return bad();
  const expectedCollectionDate=requiredCashScheduleDate(body.fields?.expectedCollectionDate);
  if(body.fields?.billingMode!==undefined&&(general||!['INSTALLMENT','FINAL_SHIPMENT'].includes(body.fields.billingMode)))return bad();
  const fields:any = { ...(body.fields?.billingMode?{billingMode:body.fields.billingMode}:{}), ...(body.fields?.vatTreatment!==undefined?{vatTreatment:text(body.fields.vatTreatment,1),vatRate:text(body.fields.vatRate??'0',8)}:{}), ...(expectedCollectionDate?{expectedCollectionDate}:{}), ...pickText(body.fields, ["number", "date", "shipTo", "shipmentDate", "dueDate", "incoterm", "paymentTerms", "bank", "notes", "bankAccountRevision"], 5000),
    seller: { ...pickText(body.fields.seller, ["name", "address", "country", "taxId", "email", "phone"]),
      address:normalizeStoredAddress(text(body.fields.seller.address??'')),
      ...(body.fields.seller.contactName!==undefined?{contactName:text(body.fields.seller.contactName,200)}:{}),
      ...(body.fields.seller.code !== undefined ? { code: text(body.fields.seller.code, 200) } : {}) },
    buyer: { ...pickText(body.fields.buyer, ["name", "address", "country", "taxId", "email", "phone"]),
      address:normalizeStoredAddress(text(body.fields.buyer.address??'')),
      ...(body.fields.buyer.contactName!==undefined?{contactName:text(body.fields.buyer.contactName,200)}:{}),
      ...(body.fields.buyer.code !== undefined ? { code: text(body.fields.buyer.code, 200) } : {}) },
  };
  if(!general)object(body.percentages);
  const percentages = Object.fromEntries(orders.map((row: any) => [row.orderId, text(body.percentages[row.orderId] ?? "", 32)]));
  const settlementInput = body.settlements == null ? {} : object(body.settlements);
  const settlements = Object.fromEntries(orders.map((row: any) => {
    const value = settlementInput[row.orderId] == null ? {} : object(settlementInput[row.orderId]);
    return [row.orderId, { deduction: text(value.deduction ?? "", 32), reason: text(value.reason ?? "", 2000), ...(value.adjustment !== undefined ? { adjustment: text(value.adjustment, 32) } : {}) }];
  }));
  if(body.fields.bankAccounts!==undefined){if(!Array.isArray(body.fields.bankAccounts)||body.fields.bankAccounts.length>3)return bad();fields.bankAccounts=body.fields.bankAccounts.map((row:any)=>({id:text(row?.id,100),revision:text(row?.revision??'',100)}));}
  if(body.fields.bankAccountId!==undefined){const id=body.fields.bankAccountId;if(id!==null&&(typeof id!=='string'||!id||id.length>100))return bad();fields.bankAccountId=id;}
  return { ...shippingChargeReference(body),version: 2,...(general?{documentKind:'GENERAL'}:{}), buyerOrgId: body.buyerOrgId, orders, basis: general?null:body.basis, currency, fields, percentages, settlements, lines };
};

export async function saveInvoiceDraft(db: any, sellerOrgId: number, actor: string, body: any, id?: string) {
  const content = normalizeInvoiceDraftContent(body);
  const clientKey = text(body.clientKey, 100);
  if (!/^[A-Za-z0-9_-]{16,100}$/.test(clientKey)) return bad();
  if (id && (!Number.isSafeInteger(body.revision) || body.revision < 1)) return bad();
  return editTransaction(db, async (tx: any) => {
    const existing = await tx.invoiceDraft.findFirst({ where: id ? { id, sellerOrgId } : { sellerOrgId, clientKey } });
    if (id && !existing) throw createHttpError(404, "INVOICE_DRAFT_NOT_FOUND");
    if (existing) {
      if (!id && isDeepStrictEqual(normalizeInvoiceDraftContent(existing.content), content)) return existing;
      if(id&&content.documentKind==='GENERAL'&&existing.clientKey===clientKey&&existing.revision===body.revision+1&&isDeepStrictEqual(normalizeInvoiceDraftContent(existing.content),content))return existing;
      if (!id || existing.revision !== body.revision || existing.clientKey !== clientKey) throw createHttpError(409, STALE_EDIT);
      if((existing.content?.shippingChargeId||null)!==(content.shippingChargeId||null))return bad();
      if((existing.content?.documentKind||'ORDER')!==(content.documentKind||'ORDER'))return bad();
    }
    await resolveInvoicePaymentAccount(tx,sellerOrgId,content.fields);
    const bankLink=invoiceBankLinks(content.fields);
    if(content.documentKind==='GENERAL'){
      await generalInvoiceSource(tx,sellerOrgId,content.buyerOrgId);
      await validateGeneralInvoiceCodes(tx,sellerOrgId,content.lines);
      if(!id){const saved=await tx.invoiceDraft.create({data:{...bankLink,sellerOrgId,buyerOrgId:content.buyerOrgId,clientKey,content,createdBy:actor,updatedBy:actor}});await linkShippingCharge(tx,sellerOrgId,shippingChargeReference(content),'SALES',{invoiceDraftId:saved.id});return saved;}
      const result=await tx.invoiceDraft.updateMany({where:{id,sellerOrgId,revision:body.revision},data:{...bankLink,content,buyerOrgId:content.buyerOrgId,updatedBy:actor,revision:{increment:1}}});
      if(result.count!==1)throw createHttpError(409,STALE_EDIT);
      await linkShippingCharge(tx,sellerOrgId,shippingChargeReference(content),'SALES',{invoiceDraftId:id});
      return tx.invoiceDraft.findFirst({where:{id,sellerOrgId}});
    }
    const rows = await tx.workOrder.findMany({
      where: { sellerOrgId, buyerOrgId: content.buyerOrgId, orderId: { in: content.orders.map((row: any) => row.orderId) } },
      include: { workOrderItems: { include: { style: true, color: true } } },
    });
    const orderLinks: any[] = [], expectedLines = new Map<string, number>(), labels = new Map<string, string>();
    for (const requested of content.orders) {
      const matches = rows.filter((row: any) => row.orderId === requested.orderId);
      if (matches.length !== 1) throw createHttpError(409, "INVOICE_SOURCE_CHANGED");
      const row = matches[0];
      if (row.updatedAt.toISOString() !== requested.sourceUpdatedAt) throw createHttpError(409, "INVOICE_SOURCE_CHANGED");
      orderLinks.push({ workOrderId: row.id, sourceOrderId: row.orderId, sourceUpdatedAt: row.updatedAt });
      for (const line of (content.fields.billingMode?invoiceSourceWithShipments(row,[],[],null,await orderShipmentBasis(tx,sellerOrgId,row)):buildInvoiceSource(row, [], [], null)).lines) {
        expectedLines.set(JSON.stringify([row.orderId, line.key]), line.itemId);
        labels.set(JSON.stringify([row.orderId, line.key]), [row.orderNumber, line.styleCode, line.description,
          line.color, line.gender, line.size].filter(Boolean).join(" / "));
      }
    }
    if (content.lines.length !== expectedLines.size || content.lines.some((line: any) => !expectedLines.has(line.key))) {
      throw createHttpError(409, "INVOICE_SOURCE_CHANGED");
    }
    const lineLinks = content.lines.map((line: any) => ({ lineKey: line.key,
      workOrderItemId: expectedLines.get(line.key), sourceItemId: expectedLines.get(line.key) }));
    content.lines.forEach((line: any) => { line.label = labels.get(line.key); });
    if (!id) return tx.invoiceDraft.create({ data: {
      ...bankLink, sellerOrgId, buyerOrgId: content.buyerOrgId, clientKey, content, createdBy: actor, updatedBy: actor,
      orders: { create: orderLinks }, lines: { create: lineLinks },
    } });
    const updated = await tx.invoiceDraft.updateMany({ where: { id, sellerOrgId, revision: body.revision },
      data: { ...bankLink, content, buyerOrgId: content.buyerOrgId, updatedBy: actor, revision: { increment: 1 } } });
    if (updated.count !== 1) throw createHttpError(409, STALE_EDIT);
    await tx.invoiceDraftOrder.deleteMany({ where: { draftId: id } });
    await tx.invoiceDraftLine.deleteMany({ where: { draftId: id } });
    await tx.invoiceDraftOrder.createMany({ data: orderLinks.map(row => ({ ...row, draftId: id })) });
    await tx.invoiceDraftLine.createMany({ data: lineLinks.map((row: any) => ({ ...row, draftId: id })) });
    return tx.invoiceDraft.findFirst({ where: { id, sellerOrgId } });
  });
}

export async function deleteInvoiceDraft(db: any, sellerOrgId: number, id: string, revision: unknown) {
  if (!Number.isSafeInteger(revision) || Number(revision) < 1) return bad();
  return editTransaction(db, async (tx: any) => {
    const source=await tx.invoiceDraft.findFirst({where:{id,sellerOrgId},select:{revision:true}});
    if(!source||source.revision!==revision)throw createHttpError(409,STALE_EDIT);
    await assertUnusedRecord(tx,'InvoiceDraft',id,sellerOrgId);
    const result = await tx.invoiceDraft.deleteMany({ where: { id, sellerOrgId, revision } });
    if (result.count !== 1) throw createHttpError(409, STALE_EDIT);
  });
}
