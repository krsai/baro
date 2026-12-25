import {FINANCIAL_CURRENCIES} from '../services/financialCurrency';
import {invoiceWorkflowIndex,invoiceWorkflowPendingRows,workflowOrigin,invoiceDraftReview,INVOICE_WORKFLOW_STATUSES,INVOICE_ORIGINS} from '../services/invoiceFinancialWorkflow';
import {invoiceCollectionDate} from '../services/invoiceCashSchedule';
import {orderInvoiceListScope} from '../services/orderInvoiceList';
import {invoiceListItemSummary} from '../services/invoiceListSummary';
import {loadInvoiceBuyerNames} from '../services/invoiceBuyerNames';
import {invoiceReceivedTotals,invoiceEditRevision,invoiceEditLock} from '../services/invoiceEdit';
import { saveInvoiceDraft, deleteInvoiceDraft } from "../services/invoiceDraftStore";
import { createInvoiceRevisionDraft, recordInvoicePayment, replaceInvoicePaymentAllocations, voidInvoicePayment } from "../services/invoiceIssueStore";
import { approveInvoiceFinalLock, unlockInvoiceFinalLock, unlockInvoiceFinalLocksForInvoice } from "../services/invoiceFinalLock";
import { invoiceFinalReview } from '../services/invoiceFinalReview';
import { invoiceFamily, invoiceFamilyBalance, attachInvoiceBankReceipts } from '../services/invoiceSettlement';
import {generalInvoiceSource} from '../services/generalInvoice';
import {ACCOUNTING_CODE_INCLUDE,resolveAccountingCode} from '../services/accountingCode';
import {issuedBankAddresses,listInvoicePaymentAccounts} from '../services/invoicePaymentAccount';
import { createInvoiceCredit, voidInvoiceCredit } from '../services/invoiceCredit';
import {companyNameCodeSearch} from '../services/companySearch';
import {attachLedgerActorNames} from '../services/ledgerActors';

const invoicePaymentMoney = (payments: any[], values: (payment: any) => unknown[]) => {
  const total = payments.reduce((sum: bigint, payment: any) => {
    const minor = values(payment).reduce((subtotal: bigint, value: unknown) => {
      const [whole, fraction = ""] = String(value ?? "0").split(".");
      return subtotal + BigInt(whole || "0") * 10000n + BigInt(fraction.padEnd(4, "0").slice(0, 4));
    }, 0n);
    return sum + (payment.kind === "REFUND" ? -minor : minor);
  }, 0n);
  const negative = total < 0n, absolute = negative ? -total : total;
  const text = absolute.toString().padStart(5, "0");
  return `${negative ? "-" : ""}${text.slice(0, -4)}.${text.slice(-4)}`;
};

export function registerInvoiceDraftRoutes(app: any, { db, requireAccess, actor }: any) {
  app.get('/invoices/payment-accounts',async(req:any,res:any)=>{const access=await requireAccess(req,res);if(!access)return;res.setHeader('Cache-Control','no-store');res.json(await listInvoicePaymentAccounts(db,access.organization.id));});
  app.get('/invoices/general-source',async(req:any,res:any)=>{
    const access=await requireAccess(req,res);if(!access)return;
    const orgId=access.organization.id;
    const buyerOrgId=Number(req.query.buyerOrgId);
    if(!Number.isSafeInteger(buyerOrgId)||buyerOrgId<=0)return res.status(400).json({error:'GENERAL_INVOICE_BUYER_INVALID'});
    const [source,rawCodes]=await Promise.all([generalInvoiceSource(db,orgId,buyerOrgId),db.transactionCode.findMany({where:{ownerOrgId:orgId,isActive:true},include:ACCOUNTING_CODE_INCLUDE,orderBy:{id:'asc'}})]);
      const codes=rawCodes.map(resolveAccountingCode).filter(Boolean).map((row:any)=>({id:row.id,code:row.code,nameKo:row.nameKo,nameEn:row.nameEn,nameVi:row.nameVi,vatEnabled:row.vatEnabled,cashDirection:row.cashDirection,baseId:row.baseId,base:{nameKo:row.base?.nameKo,nameEn:row.base?.nameEn,nameVi:row.base?.nameVi,materialSettings:row.base?.materialSettings}}));
      const units=await db.expenseUnit.findMany({where:{isActive:true},orderBy:{sortOrder:'asc'}});
      res.setHeader('Cache-Control','no-store');res.json({...source,codes,units,currencies:[...FINANCIAL_CURRENCIES]});
  });
  app.post('/invoices/issued/:id/credits', async (req: any, res: any) => {
    const access = await requireAccess(req, res); if (!access) return;
    const row = await createInvoiceCredit(db, access.organization.id, actor(req) || 'unknown', req.params.id, req.body);
    res.setHeader('Cache-Control', 'no-store'); return res.status(201).json(row);
  });
  app.post('/invoices/credits/:id/void', async (req: any, res: any) => {
    const access = await requireAccess(req, res); if (!access) return;
    const row = await voidInvoiceCredit(db, access.organization.id, actor(req) || 'unknown', req.params.id, req.body?.reason);
    res.setHeader('Cache-Control', 'no-store'); return res.json(row);
  });
  app.get('/invoices/issued/:id/final-review', async (req: any, res: any) => {
    const access = await requireAccess(req, res); if (!access) return;
    const review = await invoiceFinalReview(db, access.organization.id, req.params.id);
    res.setHeader('Cache-Control', 'no-store'); return res.json(review);
  });
  app.get("/invoices/drafts", async (req: any, res: any) => {
    const access = await requireAccess(req, res); if (!access) return;
    const page = Number(req.query.page ?? 0);
    if (!Number.isSafeInteger(page) || page < 0 || page > 10000) return res.status(400).json({ error: "invalid page" });
    const rows = await db.invoiceDraft.findMany({ where: { sellerOrgId: access.organization.id },
      orderBy: [{ updatedAt: "desc" }, { id: "desc" }], skip: page * 30, take: 31,
      include: { buyer: { select: { id:true,name: true,nameKo:true,nameVi:true,createdAt:true } }, orders: { select: { sourceOrderId: true } } },
    });
    const buyerNames=await loadInvoiceBuyerNames(db,access.organization.id,rows.slice(0,30));
    res.setHeader("Cache-Control", "no-store");
    return res.json({ rows: rows.slice(0, 30).map((row: any) => ({ id: row.id, revision: row.revision,
      buyerOrgId:row.buyerOrgId,buyerDisplayNames:buyerNames.get(row.buyerOrgId)||null,buyerName: row.buyer.name, number: row.content?.fields?.number ?? "", updatedAt: row.updatedAt,
      updatedBy: row.updatedBy, orderIds: row.orders.map((order: any) => order.sourceOrderId) })), hasMore: rows.length > 30 });
  });
  app.get('/invoices/drafts/:id/review',async(req:any,res:any)=>{const access=await requireAccess(req,res);if(!access)return;res.setHeader('Cache-Control','no-store');res.json(await invoiceDraftReview(db,access.organization.id,req.params.id));});
  app.get("/invoices/drafts/:id", async (req: any, res: any) => {
    const access = await requireAccess(req, res); if (!access) return;
    const row = await db.invoiceDraft.findFirst({ where: { id: req.params.id, sellerOrgId: access.organization.id } });
    if (!row) return res.status(404).json({ error: "INVOICE_DRAFT_NOT_FOUND" });
    res.setHeader("Cache-Control", "no-store"); return res.json(row);
  });
  for (const [method, path] of [["post", "/invoices/drafts"], ["put", "/invoices/drafts/:id"]]) {
    app[method!](path, async (req: any, res: any) => {
      const access = await requireAccess(req, res); if (!access) return;
      const row = await saveInvoiceDraft(db, access.organization.id, actor(req) || "unknown", req.body, req.params.id);
      res.setHeader("Cache-Control", "no-store"); return res.json(row);
    });
  }
  app.delete("/invoices/drafts/:id", async (req: any, res: any) => {
    const access = await requireAccess(req, res); if (!access) return;
    await deleteInvoiceDraft(db, access.organization.id, req.params.id, req.body?.revision);
    return res.status(204).send();
  });
  app.post("/invoices/drafts/:id/issue", async (req: any, res: any) => {
    const access = await requireAccess(req, res); if (!access) return;
    return res.status(409).json({error:"INVOICE_APPROVAL_REQUIRED"});
  });
  app.get("/invoices/issued", async (req: any, res: any) => {
    const access = await requireAccess(req, res); if (!access) return;
    const orderId=String(req.query.orderId||'');
    const orderScope=await orderInvoiceListScope(db,access.organization.id,orderId);
    const page = Number(req.query.page ?? 0);
    if (!Number.isSafeInteger(page) || page < 0 || page > 10000) return res.status(400).json({ error: "invalid page" });
    const workspace=String(req.query.includeDrafts||'')==='1',origin=String(req.query.origin||'');
    const search = String(req.query.search ?? '').trim();
    const status = String(req.query.status ?? '');
    const start=String(req.query.start||''),end=String(req.query.end||'');
    if([start,end].some(value=>value&&(!/^\d{4}-\d{2}-\d{2}$/.test(value)||!Number.isFinite(Date.parse(value))))||start&&end&&start>end)return res.status(400).json({error:'invalid invoice filter'});
    const endExclusive=end?new Date(Date.parse(end+'T00:00:00+07:00')+86400000):undefined;
    if (search.length > 200 || (status && !(workspace?INVOICE_WORKFLOW_STATUSES:['ISSUED', 'CANCELLED', 'SUPERSEDED']).includes(status))||workspace&&origin&&!INVOICE_ORIGINS.includes(origin)) return res.status(400).json({ error: 'invalid invoice filter' });
    const workflowEntries=workspace?await invoiceWorkflowIndex(db,access.organization.id,{page,search,status,start,end,origin,orderScope}):null;
    const rows = await db.invoice.findMany({ where: { sellerOrgId: access.organization.id, status: { not: "DELETED" },...(workspace?{id:{in:workflowEntries.filter((row:any)=>row.kind==='ISSUED').slice(0,30).map((row:any)=>row.id)}}:{}),
      ...(orderScope?{orders:{some:{workOrderId:orderScope.id,sourceOrderId:orderScope.orderId}}}:{}),
      ...(!workspace&&(start||end)?{issuedAt:{...(start?{gte:new Date(start+'T00:00:00+07:00')} :{}),...(endExclusive?{lt:endExclusive}:{})}}:{}),
      ...(!workspace&&status ? { status } : {}),
      ...(!workspace&&search ? { OR: [
        { invoiceNumber: { contains: search, mode: 'insensitive' } },
        { snapshot: { path: ['fields', 'number'], string_contains: search, mode: 'insensitive' } },
        { buyer: companyNameCodeSearch(access.organization.id,search) },
        { snapshot: { path: ['fields', 'buyer', 'name'], string_contains: search, mode: 'insensitive' } },
        { snapshot: { path: ['fields', 'buyer', 'code'], string_contains: search, mode: 'insensitive' } },
        { snapshot: { path: ['fields', 'seller', 'name'], string_contains: search, mode: 'insensitive' } },
        { generalLines: { some: { OR: ['code','codeDescription','description'].map(field=>({[field]:{contains:search,mode:'insensitive'}})) } } },
        { lines: { some: { OR: ['description','styleCode','styleName'].map(field=>({[field]:{contains:search,mode:'insensitive'}})) } } },
        { orders: { some: { sourceOrderNumber: { contains: search, mode: 'insensitive' } } } },
      ] } : {}),
    },
      orderBy: [{ issuedAt: "desc" }, { id: "desc" }], skip: workspace?0:page * 30, take: workspace?30:31,
      include: { cashScheduleEvents:{orderBy:{revision:'desc'},take:1},buyer: { select: { id:true,name: true,nameKo:true,nameVi:true,createdAt:true } }, orders: { select: { id: true, sourceOrderId: true, sourceOrderNumber: true, installmentNumber: true,
        workOrder: { select: { totalQuantity: true, invoiceFinalLockedAt: true, invoiceFinalLockInvoiceId: true, invoiceFinalRecognizedQuantity: true } } } },
        payments: { where: { voidedAt: null }, select: { amount: true, kind: true,
          allocations: { where: { voidedAt: null }, select: { amount: true } } } } },
    });
    const visible = rows.slice(0, 30);
    const buyerNames=await loadInvoiceBuyerNames(db,access.organization.id,visible);
    const actors=await attachLedgerActorNames(db,access.organization.id,visible.map((row:any)=>({id:row.id,createdBy:row.issuedBy})));
    const familyIds = [...new Set(visible.map((row: any) => invoiceFamily(row)))];
    const familyInvoices = familyIds.length ? await db.invoice.findMany({ where: { sellerOrgId: access.organization.id,
      OR: [{ id: { in: familyIds } }, { rootInvoiceId: { in: familyIds } }] },
      select: { id: true, rootInvoiceId: true, status: true, currencyCode:true,snapshot:true,receivableAdded: true, credits: true, openingAdjustments:{where:{voidedAt:null}},
        payments: { select: { amount: true, kind: true,currencyCode:true, voidedAt: true } } } }) : [];
    await attachInvoiceBankReceipts(db,access.organization.id,familyInvoices);
    res.setHeader("Cache-Control", "no-store");
    const issuedRows=visible.map((row: any) => { const familyBalance = invoiceFamilyBalance(familyInvoices, invoiceFamily(row)); return ({ id: row.id,documentKind:row.documentKind||'ORDER', invoiceNumber: row.invoiceNumber,
      bankReconciled:familyInvoices.some((invoice:any)=>invoiceFamily(invoice)===invoiceFamily(row)&&invoice.bankReceipts?.length>0),
      expectedCollectionDate:invoiceCollectionDate(row), status: row.status,buyerOrgId:row.buyerOrgId,buyerDisplayNames:buyerNames.get(row.buyerOrgId)||null, buyerName: (row.snapshot as any)?.fields?.buyer?.name ?? row.buyer.name, currencyCode: row.currencyCode, total: row.currencyCode==='MIX'?null:String(row.total),
      receivableAdded: row.currencyCode==='MIX'?null:String(row.receivableAdded),currencyTotals:(row.snapshot as any)?.currencyTotals,currencyBalances:familyBalance.currencyBalances,
      issuedAt: row.issuedAt, issuedBy: row.issuedBy, issuedByName:actors.find((actor:any)=>actor.id===row.id)?.createdByName||null, orders: row.orders,
      sellerName:(row.snapshot as any)?.fields?.seller?.name||access.organization.name,
      accountingCodes:[...new Set([(row.snapshot as any)?.accounting?.code,...((row.snapshot as any)?.lines||[]).map((line:any)=>line.code)].filter(Boolean))],
      descriptions:[...new Set(((row.snapshot as any)?.lines||[]).map((line:any)=>line.description||line.styleCode).filter(Boolean))],
      itemSummary:invoiceListItemSummary(row.snapshot,row.documentKind||'ORDER'),
      revisionOfInvoiceId: row.revisionOfInvoiceId, revisionNumber: row.revisionNumber, revisionReason: row.revisionReason,
      // A partially unlocked document must still offer Unlock for its remaining
      // locks. Locks belonging to a later invoice are not this document's locks.
      isFinalLocked: row.orders.some((order: any) => Boolean(order.workOrder?.invoiceFinalLockedAt)
        && order.workOrder.invoiceFinalLockInvoiceId === row.id),
      openingSettlementAmount: String(familyInvoices.find((invoice:any)=>invoice.id===familyBalance.currentInvoiceId)?.openingAdjustments?.[0]?.amount||'0'),
      openingSettlementKind: familyInvoices.find((invoice:any)=>invoice.id===familyBalance.currentInvoiceId)?.openingAdjustments?.[0]?.kind||null,
      receivedAmount: familyBalance.receivedAmount, familyDebtAmount: familyBalance.debtAmount,
      familyBalanceAmount: familyBalance.balanceAmount, familyBalanceKind: familyBalance.balanceKind,
      isCurrentRevision: familyBalance.currentInvoiceId === row.id,
      directReceivedAmount: row.currencyCode==='MIX'?null:invoicePaymentMoney(row.payments, payment => [payment.amount]),
      allocatedAmount: row.currencyCode==='MIX'?null:invoicePaymentMoney(row.payments, payment => payment.allocations.map((allocation: any) => allocation.amount)) }); });
    const summaryOrders=orderScope&&!workspace?await db.invoiceOrder.findMany({where:{workOrderId:orderScope.id,sourceOrderId:orderScope.orderId,invoice:{sellerOrgId:access.organization.id,status:'ISSUED'}},include:{invoice:{select:{id:true,invoiceNumber:true,currencyCode:true,issuedAt:true}}},orderBy:{invoice:{issuedAt:'desc'}}}):[];
    const orderSummary=[...new Set<string>(summaryOrders.map((row:any)=>row.invoice.currencyCode))].map(currencyCode=>{
      const entries=summaryOrders.filter((row:any)=>row.invoice.currencyCode===currencyCode);
      return {currencyCode,orderAmount:String(entries[0].basisAmount),billedAmount:invoicePaymentMoney(entries,row=>[row.billedAmount]),invoices:entries.map((row:any)=>({id:row.invoice.id,invoiceNumber:row.invoice.invoiceNumber,amount:String(row.billedAmount)}))};
    });
    const scopeInfo=orderScope?{orderId:orderScope.orderId,orderNumber:orderScope.orderNumber}:null;
    if(workspace){const selected=workflowEntries.slice(0,30),pending=await invoiceWorkflowPendingRows(db,access.organization.id,selected);const combined=selected.map((entry:any)=>entry.kind==='ISSUED'?{...issuedRows.find((row:any)=>row.id===entry.id),rowKind:'ISSUED',origin:workflowOrigin(entry)}:pending.find((row:any)=>row.id===entry.id&&row.rowKind===entry.kind)).filter((row:any)=>row?.id);return res.json({orderScope:scopeInfo,rows:combined,hasMore:workflowEntries.length>30});}
    return res.json({orderScope:scopeInfo,rows:issuedRows,orderSummary,hasMore:rows.length>30});
  });
  app.get("/invoices/issued/:id", async (req: any, res: any) => {
    const access = await requireAccess(req, res); if (!access) return;
    const row = await db.invoice.findFirst({ where: { id: req.params.id, sellerOrgId: access.organization.id, status: { not: "DELETED" } },
      include: { cashScheduleEvents:{orderBy:{revision:'desc'},take:1},openingAdjustments:{where:{voidedAt:null}}, orders: { include: { workOrder: { select: { invoiceFinalLockedAt: true, invoiceFinalLockedBy: true,
        invoiceFinalLockInvoiceId: true, invoiceFinalLockReason: true, invoiceFinalRecognizedQuantity: true } } } }, payments: { orderBy: [{ receivedAt: "asc" }, { id: "asc" }], include: {
        allocations: { orderBy: [{ createdAt: "asc" }, { id: "asc" }] },
      } }, revisedFrom: { select: { id: true, invoiceNumber: true, revisionNumber: true } },
      revision: { select: { id: true, invoiceNumber: true, revisionNumber: true, status: true } },
      credits: { orderBy: [{ createdAt: "asc" }, { id: "asc" }] },
      finalLockEvents: { orderBy: [{ createdAt: "asc" }, { id: "asc" }] } } });
    if (!row) return res.status(404).json({ error: "INVOICE_NOT_FOUND" });
    res.setHeader("Cache-Control", "no-store"); return res.json({ ...row, issuedBankAddresses:await issuedBankAddresses(db,access.organization.id,row), expectedCollectionDate:invoiceCollectionDate(row),receivedTotals:await invoiceReceivedTotals(db,access.organization.id,row.id),editRevision:invoiceEditRevision(row),editLockedReason:await invoiceEditLock(db,row),currencyTotals:(row.snapshot as any)?.currencyTotals,subtotal:row.currencyCode==='MIX'?null:String(row.subtotal),total:row.currencyCode==='MIX'?null:String(row.total) });
  });
  app.put('/invoices/issued/:id',async(req:any,res:any)=>{
    const access=await requireAccess(req,res);if(!access)return;
    return res.status(409).json({error:'INVOICE_APPROVAL_REQUIRED'});
  });
  app.post("/invoices/issued/:id/cancel", async (req: any, res: any) => {
    const access = await requireAccess(req, res); if (!access) return;
    return res.status(409).json({error:"CHANGE_APPROVAL_REQUIRED"});
  });
  app.post("/invoices/issued/:id/payments", async (req: any, res: any) => {
    const access = await requireAccess(req, res); if (!access) return;
    const row = await recordInvoicePayment(db, access.organization.id, actor(req) || "unknown", req.params.id, req.body);
    res.setHeader("Cache-Control", "no-store"); return res.status(201).json(row);
  });
  app.post("/invoices/payments/:id/allocations", async (req: any, res: any) => {
    const access = await requireAccess(req, res); if (!access) return;
    const rows = await replaceInvoicePaymentAllocations(db, access.organization.id, actor(req) || "unknown", req.params.id, req.body);
    res.setHeader("Cache-Control", "no-store"); return res.json({ rows });
  });
  app.post("/invoices/payments/:id/void", async (req: any, res: any) => {
    const access = await requireAccess(req, res); if (!access) return;
    const row = await voidInvoicePayment(db, access.organization.id, actor(req) || "unknown", req.params.id, req.body?.reason);
    res.setHeader("Cache-Control", "no-store"); return res.json(row);
  });
  app.post("/invoices/issued/:id/revision-draft", async (req: any, res: any) => {
    const access = await requireAccess(req, res); if (!access) return;
    const row = await createInvoiceRevisionDraft(db, access.organization.id, actor(req) || "unknown", req.params.id, req.body);
    res.setHeader("Cache-Control", "no-store"); return res.status(201).json(row);
  });
  app.post("/invoices/issued/:id/final-lock", async (req: any, res: any) => {
    const access = await requireAccess(req, res); if (!access) return;
    const rows = await approveInvoiceFinalLock(db, access.organization.id, actor(req) || "unknown", req.params.id, req.body);
    res.setHeader("Cache-Control", "no-store"); return res.json({ rows });
  });
  app.post("/invoices/orders/:orderId/final-unlock", async (req: any, res: any) => {
    const access = await requireAccess(req, res); if (!access) return;
    const row = await unlockInvoiceFinalLock(db, access.organization.id, actor(req) || "unknown", req.params.orderId, req.body);
    res.setHeader("Cache-Control", "no-store"); return res.json(row);
  });
  app.post("/invoices/issued/:id/final-unlock", async (req: any, res: any) => {
    const access = await requireAccess(req, res); if (!access) return;
    const rows = await unlockInvoiceFinalLocksForInvoice(db, access.organization.id, actor(req) || "unknown", req.params.id, req.body);
    res.setHeader("Cache-Control", "no-store"); return res.json({ rows });
  });
}
