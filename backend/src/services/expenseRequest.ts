import {validateApprovalReason} from './approvalReason';
import {reservedExpenseNumber} from './expenseEvidenceNaming';
import {validateAttachmentEvidence} from './evidenceAttachments';
import {shippingChargeReference,linkShippingCharge} from './shippingChargeDocuments';
import {normalizeDocumentEvidence,storedDocumentEvidence} from './documentEvidence';
import {normalizeExpensePaymentSchedule,replaceExpensePaymentSchedule} from './expensePaymentSchedule';
import {requiredCashScheduleDate} from './cashSchedule';
import {companyBusinessTimeZone} from './serviceCompany';
import { requirePayeeBankAccount } from './entityBankAccount';
import {expensePayeeIds,expenseApplicationDate} from './expensePayee';
import {allocateDocumentNumber,normalizeDocumentNumber} from './documentNumber';
import { resolveExpenseApproval, replaceExpenseApprovers } from './expenseApproval';
import { createHash } from 'node:crypto';
import { Prisma } from '@prisma/client';
import { createHttpError } from '../utils/http';
import { validateCostDate } from './partnerTransactionCost';
import { loadManagementPeriod, assertManagedDate } from '../factories/factoryManagementStart';
import { registerTransactionRequest, REQUEST_INCLUDE } from './transactionRequest';
import { loadExpenseEditorSource } from './expenseRequestEditor';
import {financialCurrencySupported} from './financialCurrency';

export const EXPENSE_REQUEST_INCLUDE = {
  paymentSchedule:{where:{active:true},orderBy:[{expenseItemId:'asc'},{position:'asc'}] as Prisma.ExpensePaymentScheduleOrderByWithRelationInput[]},
  deletionRequests:{where:{status:'PENDING'},select:{version:true}},
  payeeEmployee:{select:{id:true,name:true,employeeNo:true,status:true}},
  approvalSteps:{orderBy:{position:'asc' as const},include:{employee:{select:{id:true,name:true}}}},
  partner: { select: { id: true, name: true } },
  createdByEmployee: { select: { id: true, name: true,orgId:true,orgRole:true,status:true } },
  items: { include: REQUEST_INCLUDE, orderBy: { expenseRequestLine: 'asc' as const } },
} as const;

// Canonicalize property order only. The hash protects retries, never identifies relationships.
function canonical(value: any): any {
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value === 'object') return Object.fromEntries(Object.keys(value).sort().map(key => [key, canonical(value[key])]));
  return value;
}

export function expenseRequestTotals(items: any[]) {
  const currencies = [...new Set(items.map(item => item.currency))].sort();
  const currencyTotals = currencies.map(currency => {
    const rows = items.filter(item => item.currency === currency);
    const sum = (field: string) => rows.reduce((total, item) => total.add(item[field] ?? 0), new Prisma.Decimal(0)).toString();
    return { currency, subtotal: sum('subtotal'), vatAmount: sum('vatAmount'), amount: sum('amount') };
  });
  const single = currencyTotals.length === 1 ? currencyTotals[0] : undefined;
  return { currencyTotals, currency: single?.currency ?? null,
    subtotal: single?.subtotal ?? null, vatAmount: single?.vatAmount ?? null, amount: single?.amount ?? null };
}

export async function registerExpenseRequest(tx: any, orgId: number, actorId: number, body: any, appendQuantityRemark?: (args: any) => Promise<string | null>) {
  const organization=await tx.organization.findFirst({where:{id:orgId},select:{type:true,country:true}});
  const orgType=organization?.type,timeZone=companyBusinessTimeZone(organization);
  const fail = (message: string): never => { throw createHttpError(400, message); };
  const previous = typeof body?.clientKey==='string'?await tx.expenseRequest.findUnique({ where: { orgId_clientKey: { orgId, clientKey: body.clientKey } }, include: { ...EXPENSE_REQUEST_INCLUDE, approvalSteps:{orderBy:{position:'asc'}} } }):null;
  const requestDate = validateCostDate(body?.automaticRequestDate ? previous?.requestDate||expenseApplicationDate() : body?.requestDate??previous?.requestDate??expenseApplicationDate());
  const period = await loadManagementPeriod(tx, orgId);
  assertManagedDate(requestDate, period.startDate);
  const evidenceFiles=body.evidenceFiles===undefined?undefined:normalizeDocumentEvidence(body.evidenceFiles,previous?storedDocumentEvidence(previous,previous.items):[],true);
  await validateAttachmentEvidence(tx,orgId,evidenceFiles,'EXPENSE');
  const paymentSchedule:any[]=[];
  const scheduledPaymentDate=requiredCashScheduleDate(body?.scheduledPaymentDate);
  const remark = typeof body?.remark === 'string' ? body.remark.trim() : '';
  if ((!remark && !previous) || remark.length > 500) fail('INVALID_EXPENSE_REMARK');
  const payeeIds=expensePayeeIds(body);
  if (typeof body?.clientKey !== 'string' || !/^[\w-]{8,64}$/.test(body.clientKey)) fail('INVALID_TRANSACTION_KEY');
  if (!Array.isArray(body?.items) || !body.items.length || body.items.length > 50) fail('EXPENSE_REQUEST_ITEMS_REQUIRED');
  const lineSchedules=body.items.map((item:any)=>normalizeExpensePaymentSchedule(item?.paymentSchedule));
  const items = body.items.map((item: any, index: number) => {
    if (!item || typeof item !== 'object' || Array.isArray(item)) fail('INVALID_EXPENSE_REQUEST_ITEM');
    // The payee is shared; each line owns its currency. Legacy clients may supply a header fallback.
    const currency = item.currency ?? body.currency;
    if (!financialCurrencySupported(currency)) fail('INVALID_CURRENCY');
    if (item.partnerOrgId != null && item.partnerOrgId !== body.partnerOrgId) fail('EXPENSE_REQUEST_HEADER_MISMATCH');
    if (item.transactionDate != null && item.transactionDate !== requestDate) fail('EXPENSE_REQUEST_DATE_MISMATCH');
    return { transactionDate: requestDate, transactionCodeId: item.transactionCodeId,...(item.materialItemId?{materialItemId:item.materialItemId}:{}),
      ...(item.materialVariantId?{materialVariantId:item.materialVariantId,materialVariantRevision:item.materialVariantRevision}:{}),
      ...(item.materialMeasure===undefined?{}:{materialMeasure:item.materialMeasure}),
      unitPrice: item.unitPrice, quantity: item.quantity, vatRate: item.vatRate,
      workOrderId: item.workOrderId ?? null, styleId: item.styleId ?? null, styleProcessId: item.styleProcessId ?? null,
      ...(item.styleProcessIds===undefined?{}:{styleProcessIds:item.styleProcessIds}), assignmentPlanId: item.assignmentPlanId ?? null, details: item.details,
      ...(item.unitId===undefined?{}:{unitId:item.unitId}),
      ...(item.itemCustomerId===undefined?{}:{itemCustomerId:item.itemCustomerId}),
      ...(item.itemOwnerOrgId===undefined?{}:{itemOwnerOrgId:item.itemOwnerOrgId}),
      ...(item.itemTypeId===undefined?{}:{itemTypeId:item.itemTypeId}),
      ...(item.linkedOrderIds===undefined?{}:{linkedOrderIds:item.linkedOrderIds}),
      ...(item.linkedStyles===undefined?{}:{linkedStyles:item.linkedStyles}),
      ...payeeIds, currency, clientKey: `${body.clientKey}-${index + 1}` };
  });
  const approval=previous ? {ids:(previous.approvalSteps || []).map((step:any)=>step.employeeId),policy:null} : await resolveExpenseApproval(tx,orgId,actorId,items,body.approvalSelection);
  const approverEmployeeIds=approval.ids;
  const requestedNumber=normalizeDocumentNumber(body.managementNumber);
  const shippingReference=shippingChargeReference(body);
  const submissionHash = createHash('sha256').update(JSON.stringify(canonical({...shippingReference, requestDate, remark,...(evidenceFiles===undefined?{}:{evidenceFiles}),...(lineSchedules.some((rows:any[])=>rows.length)?{lineSchedules}:{}),...(scheduledPaymentDate?{scheduledPaymentDate}:{}), approverEmployeeIds, items,...(body.approvalSelection===undefined?{}:{approvalSelection:body.approvalSelection}),...(body.managementNumber===undefined?{}:{managementNumber:requestedNumber}) }))).digest('hex');
  if (previous) {
    if (previous.createdByEmployeeId !== actorId || previous.submissionHash !== submissionHash) throw createHttpError(409, 'EXPENSE_REQUEST_RETRY_MISMATCH');
    return { ...previous, ...expenseRequestTotals(previous.items) };
  }
  const requestReason=validateApprovalReason(actorId,approverEmployeeIds,body.approvalSelection?.requestReason);
  if(requestedNumber)throw createHttpError(400,'DOCUMENT_NUMBER_AUTOMATIC');
  await requirePayeeBankAccount(tx,orgId,payeeIds.partnerOrgId,payeeIds.payeeEmployeeId);
  const auditKey = `EXPENSE_REQUEST_CREATE:${orgId}:${body.clientKey}`;
  await tx.$queryRaw`SELECT set_config('baro.expense_editor_org',${String(orgId)},true),set_config('baro.expense_editor_actor',${String(actorId)},true),set_config('baro.expense_editor_key',${auditKey},true),set_config('baro.expense_editor_timezone',${timeZone},true)`;
  const managementNumber=await reservedExpenseNumber(tx,orgId,actorId,body.clientKey)||await allocateDocumentNumber(tx,orgId,'EXP',requestDate,requestedNumber);
  const document = await tx.expenseRequest.create({ data: { orgId, managementNumber, ...payeeIds, createdByEmployeeId: actorId, updatedByEmployeeId: actorId, updatedAt: new Date(),
    requestDate, remark,...(evidenceFiles===undefined?{}:{evidenceFiles}), scheduledPaymentDate, currency: items.every((item: any) => item.currency === items[0].currency) ? items[0].currency : null, clientKey: body.clientKey, submissionHash } });
  await linkShippingCharge(tx,orgId,shippingReference,'PURCHASE',{expenseRequestId:document.id});
  await replaceExpenseApprovers(tx,orgId,document.id,approverEmployeeIds);
  // Caller owns the Serializable transaction: every cost and production write rolls back together.
  for (const [index, item] of items.entries()) {
    try {
      const cost=await registerTransactionRequest(tx, orgId, actorId, item, appendQuantityRemark, true, {request:{id:document.id,line:index+1,...(evidenceFiles===undefined?{}:{evidenceFiles})}},orgType);
      paymentSchedule.push(...lineSchedules[index].map((row:any)=>({...row,expenseItemId:cost.id})));
    } catch(error: any) {
      error.expenseLine=index+1;
      error.message=`EXPENSE_LINE:${index+1}:${error.message}`;
      throw error;
    }
  }
  if(paymentSchedule.length)await replaceExpensePaymentSchedule(tx,orgId,document.id,paymentSchedule);
  const saved = await tx.expenseRequest.findUnique({ where: { id: document.id }, include: EXPENSE_REQUEST_INCLUDE });
  const after = await loadExpenseEditorSource(tx,orgId,'request',String(document.id));
  await tx.expenseRequestAudit.create({ data: { orgId,requestId:document.id,actorId,version:document.version,action:'CREATE',
    clientKey:auditKey,inputHash:submissionHash,beforeSnapshot:{costs:[],record:null},afterSnapshot:JSON.parse(JSON.stringify({...after,approvalPolicy:approval.policy,...(requestReason?{requestReason}:{})})) } });
  return { ...saved, ...expenseRequestTotals(saved.items) };
}
