import type { NextFunction, Request, Response } from 'express';
import { deletionBlockedCode } from '../services/deletionPolicy';
import { getErrorCode, getErrorMessage, getErrorStatus, toErrorRecord } from '../utils/http';
import { resolveOptionalString } from '../utils/common';


// ───────────────────────────────────────────────────────────────────────────

export const apiErrorHandler = (error: unknown, req: Request, res: Response, _next: NextFunction) => {
  const errorRecord = toErrorRecord(error);
  const deleteCode=deletionBlockedCode(error);if(deleteCode)return res.status(409).json({error:deleteCode});
  const numberCode=error instanceof Error?error.message.match(/\bDOCUMENT_NUMBER_(?:PREFIX_REQUIRED|EXHAUSTED|ALREADY_EXISTS)\b/)?.[0]:null;
  if(numberCode)return res.status(409).json({error:numberCode});
  if (Array.isArray((error as any)?.quantityReviewItems)) return res.status(409).json({error:'WORK_QUANTITY_REVIEW_REQUIRED',quantityReviewItems:(error as any).quantityReviewItems,quantityAlternatives:(error as any).quantityAlternatives||[]});
  const shippingCode=error instanceof Error?error.message.match(/\bSHIPPING_[A-Z_]+\b/)?.[0]:null;
  if(shippingCode)return res.status(getErrorStatus(error)??(shippingCode.includes('DENIED')||shippingCode.includes('SCOPE')?403:409)).json({error:shippingCode,...(shippingCode==='SHIPPING_DELETE_BLOCKED'&&(errorRecord?.shippingDeletionIssue as any)?.version===1?{shippingDeletionIssue:errorRecord!.shippingDeletionIssue}:{})});
  if (error instanceof Error && error.message.startsWith("ORDER_ITEM_ID_CONFLICT:")) {
    return res.status(409).json({ error: error.message });
  }
  const prismaErrorCode = getErrorCode(error);
  const prismaMeta =
    errorRecord && typeof errorRecord.meta === "object" && errorRecord.meta !== null
      ? (errorRecord.meta as Record<string, unknown>)
      : null;
  const prismaErrorTargetRaw = prismaMeta?.target;
  const prismaErrorTarget = Array.isArray(prismaErrorTargetRaw)
    ? prismaErrorTargetRaw.map((item) => String(item))
    : [String(prismaErrorTargetRaw || "")];
  const prismaConstraint = String(prismaMeta?.constraint || "");
  const hasCompositeTargetFields =
    prismaErrorTarget.includes("orgId") &&
    prismaErrorTarget.includes("customerId") &&
    prismaErrorTarget.includes("orderNumber");
  const hasSharedOrderTargetFields =
    prismaErrorTarget.includes("buyerOrgId") &&
    prismaErrorTarget.includes("sellerOrgId") &&
    prismaErrorTarget.includes("orderNumber");
  const hasAttributeCodeTargetFields =
    prismaErrorTarget.includes("orgId") &&
    prismaErrorTarget.includes("code");
  const hasGlobalColorCodeTargetField =
    prismaErrorTarget.includes("code") &&
    !prismaErrorTarget.includes("orgId");
  const isOrderNumberByPairUniqueError =
    prismaErrorCode === "P2002" &&
    (hasSharedOrderTargetFields ||
      prismaErrorTarget.some((item) =>
        /WorkOrder_.*buyerOrgId.*sellerOrgId.*orderNumber.*_key/i.test(item)
      ));
  if (isOrderNumberByPairUniqueError) {
    return res.status(409).json({
      ok: false,
      error: "order already exists for this buyer/seller pair",
    });
  }
  const isOrderNumberByCustomerUniqueError =
    prismaErrorCode === "P2002" &&
    (hasCompositeTargetFields ||
      prismaErrorTarget.some((item) =>
        /WorkOrder_orgId_customerId_orderNumber_key/i.test(item)
      ));
  if (isOrderNumberByCustomerUniqueError) {
    return res.status(409).json({
      ok: false,
      error: "order number already exists for this customer",
    });
  }
  const isGlobalColorCodeUniqueError =
    prismaErrorCode === "P2002" &&
    (hasGlobalColorCodeTargetField ||
      prismaErrorTarget.some((item) => /AttrColor_code_key/i.test(item)));
  if (prismaErrorCode === 'P2002' && prismaErrorTarget.some(item=>item==='code'||/Organization_code_key/i.test(item)) && (prismaMeta?.modelName==='Organization'||/^\/(customers|organizations|business-partners|auth\/workspaces)(\/|\?|$)/.test(req.originalUrl))) {
    return res.status(409).json({ok:false,error:'PARTNER_CODE_CONFLICT'});
  }
  if (isGlobalColorCodeUniqueError) {
    return res.status(409).json({
      ok: false,
      error: "color code already exists",
    });
  }
  const isAttributeCodeUniqueError =
    prismaErrorCode === "P2002" &&
    (hasAttributeCodeTargetFields ||
      prismaErrorTarget.some((item) =>
        /Attr(Category|Role|Process)_orgId_code_key/i.test(item)
      ));
  if (isAttributeCodeUniqueError) {
    return res.status(409).json({
      ok: false,
      error: "attribute code already exists in this organization",
    });
  }
  if (prismaErrorCode === "P2002") {
    return res.status(409).json({
      ok: false,
      error: "same data already exists. Refresh and try again",
    });
  }
  const isForeignKeyConstraintError = prismaErrorCode === "P2003";
  if (isForeignKeyConstraintError) {
    if (/WorkOrderItem_styleId_fkey/i.test(prismaConstraint)) {
      return res.status(409).json({
        ok: false,
        error:
          "one or more selected styles are out of date. Re-select the style and save again",
      });
    }
    if (/WorkOrderItem_colorId_fkey/i.test(prismaConstraint)) {
      return res.status(409).json({
        ok: false,
        error:
          "one or more selected colors are out of date. Re-select the color and save again",
      });
    }
    if (
      /WorkOrder_(buyerOrgId|sellerOrgId|customerId)_fkey/i.test(prismaConstraint)
    ) {
      return res.status(409).json({
        ok: false,
        error:
          "linked buyer or seller information is out of date. Refresh and try again",
      });
    }
    return res.status(409).json({
      ok: false,
      error: "linked data is out of date. Refresh and try again",
    });
  }
  if (prismaErrorCode === "P2025") {
    return res.status(404).json({
      ok: false,
      error: "the requested record no longer exists. Refresh and try again",
    });
  }
  if (prismaErrorCode === "P2034") {
    return res.status(409).json({
      ok: false,
      error: "another update completed first. Refresh and try again",
    });
  }
  const rawErrorMessage = getErrorMessage(error, String(error));
  const evidenceSourceError=rawErrorMessage.match(/EVIDENCE_SOURCE_(INVALID|EXCEEDED|TOTAL_MISMATCH|CHANGED|SCOPE|IMMUTABLE)/)?.[0];
  if(evidenceSourceError)return res.status(409).json({ok:false,error:evidenceSourceError});
  const shippingError = rawErrorMessage.match(/SHIPPING_(NOT_ACCEPTED|REQUEST_SCOPE|ACTOR_REQUIRED|OWNER_REQUIRED|CUSTOMER_IMMUTABLE|IDENTITY_IMMUTABLE|PUBLIC_FIELDS_REQUIRED|HISTORY_IMMUTABLE|CHARGE_SCOPE|CUSTOMER_AMBIGUOUS)/)?.[0];
  if (shippingError) return res.status(/SCOPE|ACTOR_REQUIRED|OWNER_REQUIRED/.test(shippingError) ? 403 : 409).json({ ok: false, error: shippingError });
  const productError = rawErrorMessage.match(/STYLE_PRODUCT_(OWNER_REQUIRED|REVISION_CONFLICT|LINK_IMMUTABLE|LINK_INVALID|SPEC_MISMATCH|TRADING_RELATIONSHIP_REQUIRED|FIELDS_INVALID|DELETE_REQUIRES_SEPARATE_WORKFLOW|HISTORY_APPEND_ONLY)/)?.[0];
  if (productError) return res.status(productError === 'STYLE_PRODUCT_OWNER_REQUIRED' ? 403 : 409).json({ ok: false, error: productError });
  if (rawErrorMessage.includes("INVOICE_FINAL_LOCKED")) {
    return res.status(409).json({
      ok: false,
      error: "INVOICE_FINAL_LOCKED",
    });
  }
  const workLogTrace = (req as any)?.__workLogTrace;
  const workLogRequestId = resolveOptionalString(workLogTrace?.requestId, null);
  if (workLogRequestId) {
    res.setHeader("X-WorkLog-Request-Id", workLogRequestId);
  }
  const respondWithTrackedError = (
    statusCode: number,
    body: Record<string, unknown>
  ) => {
    if (workLogRequestId && body.requestId === undefined) {
      return res.status(statusCode).json({
        ...body,
        requestId: workLogRequestId,
      });
    }
    return res.status(statusCode).json(body);
  };
  if (workLogTrace && typeof workLogTrace === "object") {
    console.error(
      `[work-logs:${String(workLogTrace.mode || "unknown")}] req=${String(
        workLogTrace.requestId || "unknown"
      )} failed at step=${String(workLogTrace.step || "unknown")}`,
      {
        method: req.method,
        path: req.originalUrl,
        workLogId: workLogTrace.workLogId ?? null,
        status: getErrorStatus(error),
        code: getErrorCode(error),
        message: rawErrorMessage,
        payloadSummary: workLogTrace.payloadSummary ?? null,
      }
    );
  }
  if (prismaErrorCode === "P2022") {
    const missingColumn = resolveOptionalString((error as any)?.meta?.column, null);
    const suffix = missingColumn ? ` (missing column: ${missingColumn})` : "";
    return res.status(503).json({
      ok: false,
      error:
        `server database schema is out of sync with backend code${suffix}. ` +
        `Apply migration_fix.sql and redeploy backend, then retry`,
    });
  }
  if (prismaErrorCode === "P2021") {
    const missingTableMessage =
      /QuantitySettlementSnapshot/i.test(rawErrorMessage)
        ? "quantity settlement storage is not ready on server. Apply the backend database update first"
        : "server database schema is missing a required table. Update the backend and database schema, then try again";
    return res.status(503).json({
      ok: false,
      error: missingTableMessage,
    });
  }
  if (prismaErrorCode === "P2011") {
    return res.status(400).json({
      ok: false,
      error: "required data is missing. Check the form and try again",
    });
  }
  if (
    /invalid input value for enum\s+"?WorkOrderStatus"?/i.test(rawErrorMessage) &&
    /EDITING/i.test(rawErrorMessage)
  ) {
    return res.status(409).json({
      ok: false,
      error:
        "order status schema is out of date on the server. Retry after backend migration/deploy sync",
    });
  }

  const normalizedRequestPath = String(
    String(req.originalUrl || "").split("?")[0] || ""
  ).trim();
  if (
    normalizedRequestPath === "/assignment-plans" ||
    normalizedRequestPath === "/assignment-plan-progress"
  ) {
    if (/WorkRecord|work record|work log/i.test(rawErrorMessage)) {
      return res.status(409).json({
        ok: false,
        error:
          "production batch data is missing linked work log rows. Check work log and assignment connections first",
      });
    }
    if (/WorkOrder|order|Style|style/i.test(rawErrorMessage)) {
      return res.status(409).json({
        ok: false,
        error:
          "production batch data is missing linked order or style rows. Check order and style setup first",
      });
    }
    if (/Factory|factoryId/i.test(rawErrorMessage)) {
      return res.status(409).json({
        ok: false,
        error:
          "production batch data is missing linked factory rows. Check organization setup first",
      });
    }
    if (/AssignmentPlan|AssignmentBoardState|assignment plan|assignment board|cardId|externalId/i.test(rawErrorMessage)) {
      return res.status(409).json({
        ok: false,
        error:
          "production batch data is incomplete. Check assignment plan and board source data first",
      });
    }
  }
  if (/^\/assignment-plans\/[^/]+\/qc-history$/i.test(normalizedRequestPath)) {
    return res.status(409).json({
      ok: false,
      error:
        "qc history data is incomplete. Check batch, color, and qc event references first",
    });
  }
  if (
    normalizedRequestPath === "/qc-pass-events" ||
    /^\/qc-pass-events\/[^/]+\/cancel$/i.test(normalizedRequestPath)
  ) {
    return res.status(409).json({
      ok: false,
      error:
        "qc event could not be processed because linked batch or reference data is missing",
    });
  }

  const status = getErrorStatus(error);
  if (status !== null) {
    return respondWithTrackedError(status, {
      ok: false,
      error: getErrorMessage(error, "request failed"),
      ...(/^(?:LEDGER_ROW:\d+:)?LEDGER_EXCEEDS_DOCUMENT$/.test(getErrorMessage(error,''))&&(errorRecord?.ledgerEvidenceIssue as any)?.version===1?{ledgerEvidenceIssue:errorRecord!.ledgerEvidenceIssue}:{}),
    });
  }
  console.error(`[api] ${req.method} ${req.originalUrl}`, error);
  return respondWithTrackedError(500, {
    ok: false,
    error: "internal server error",
  });
};
