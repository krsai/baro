import {registerOrderInstructions,attachInstructions} from './services/orderInstructions';
import { attendanceReview } from './employees/attendanceReview';
import {loadReferenceExchangeRates} from './services/referenceExchangeRates';
import {assertOutsourcedAssignmentScope,assertOutsourcedAssignmentChanges} from './work-records/outsourcedAssignment';
import {saveOutsourcedRecordEdits} from './work-records/outsourcedRecordEditing';
import {isEmployeeWorkLogImport} from './work-records/workLogImportKind';
import {orderShipmentBasis,invoiceSourceWithShipments} from './services/orderShipmentSettlement';
import { scheduledPayrollRelocks } from './services/payrollPaymentLock';
import {saveWorkRecordEdits} from './services/workRecordEditing';
import {expenseEvidenceSource} from './services/expenseEvidenceSource';
import {
  StyleAtParams,
  StyleStBucket,
  buildStyleProcessLocalizedNamesFromComposition,
  findStyleProcessExactStBucket,
  normalizeProcessNameKey,
  normalizeStyleProcess,
  normalizeStyleProcessComposition,
  normalizeStyleProcessCompositionEntry,
  normalizeStyleProcessStBuckets,
  normalizeStyleProcesses,
  resolveStBucketQuantityFromValues,
  toStyleAtParams,
} from './style/processValues';
import {
  AtSyncRunOptions,
  AtTrainingBucketDraft,
  AtTrainingBucketStoreClient,
  buildAtTrainingBucketDraftsFromRawSource,
  collectWorkRecordAssignmentPlanIds,
  createAtTrainingSourceDiagnostics,
  isWorkLogCoverageMissingColumnError,
  resolveAssignmentPlanStyleMetaById,
  resolveAtSyncTrainingMonthKey,
  resolveStyleSyncTargetOrgIds,
  resolveWorkLogCoverageEndDate,
  resolveWorkLogCoverageStartDate,
  toAtTrainingSourceGroupKey,
} from './services/atTrainingSource';
import {
  AT_V2_MODEL_VERSION,
  ProductionStageValue,
  StyleStorageClient,
  applyRelationshipTimeBucketContexts,
  buildStyleProcessMirrorFromRows,
  ensureStyleProcessStorageForStyles,
  loadRelationshipTimeBucketContextByStyleId,
  loadStyleAtPredictions,
  loadStyleProcessNameLookup,
  loadStyleProcessRowsByStyleId,
  normalizeProductionStage,
  syncStyleProcessStorageForStyle,
  toNonNegativeInt,
} from './style/processStorage';
import {
  ORGANIZATION_TYPE_KEYS,
  OrganizationTypeKey,
  ROLE_ACCESS_POLICY_SETTING_KEY,
  ensureSystemSettingStorageReady,
  hasRoleAccessPolicyFeature,
  loadRoleAccessPolicySetting,
  sanitizeRoleAccessPolicy,
  serializeRoleAccessPolicy,
} from './services/roleAccessPolicy';
import { assertGeneratedPrismaClientShape } from './runtime/clientShape';
import {
  ASSIGNMENT_PLAN_SELECT_CORE,
  ASSIGNMENT_PLAN_SELECT_LEGACY,
  ASSIGNMENT_PLAN_SELECT_WITH_CLOSE,
  ASSIGNMENT_PLAN_SELECT_WITH_CLOSE_LEGACY,
  ASSIGNMENT_PLAN_SELECT_WITH_SCHEDULE_REALIZATION,
  BUSINESS_TIME_ZONE,
  collectPositiveIntSet,
  countDateRangeDaysInclusiveForAssignmentSchedule,
  diffDateKeysByDaysForAssignmentSchedule,
  findAssignmentPlansWithSelectFallback,
  isAssignmentPlanMissingColumnError,
  loadAssignmentPlanProgressWorkRows,
  normalizeAssignmentCtSnapshot,
  normalizeAssignmentCtSnapshotProcess,
  normalizeDateKey,
  normalizeMonthKey,
  normalizeProcessCodeKey,
  normalizeProcessGenderScope,
  resolveAssignmentPlanRequiredProcessApplicableQuantities,
  resolveAssignmentPlanRequiredProcessGroups,
  resolveAssignmentQuantity,
  resolveNormalizedAssignmentCtSnapshot,
  resolvePersistedAssignmentPlanStTotalSeconds,
  resolveProducedQtyFromProcessKeyTotals,
  resolveWorkRecordProcessBucketKeyForAssignmentSchedule,
  roundToScale,
  shiftDateKeyByDaysForAssignmentSchedule,
  toDateKeyInTimeZone,
  toIsoDateStringOrNull,
  toOptionalDateValue,
  toOptionalFloat,
  toOptionalNonNegativeInt,
  toOptionalProcessSeconds,
  toOptionalSeconds,
  toSignedInt,
  toUtcDateFromDateKeyForAssignmentSchedule,
} from './production/assignmentProgressCore';
import {
  ASSIGNMENT_FORECAST_BASIS_UNAVAILABLE,
  ASSIGNMENT_STATUS_IN_PROGRESS,
  ASSIGNMENT_STATUS_PRODUCTION_COMPLETED,
  ASSIGNMENT_STATUS_REVIEW_REQUIRED,
  buildAssignmentPlanProgressRows,
  loadLockedPayrollMonthSet,
  resolveAssignmentPlanCloseBasis,
  resolveAssignmentPlanCloseMode,
  resolveAssignmentPlanClosedAtValue,
  resolveAssignmentPlanClosedQty,
  resolveAssignmentPlanLatestQcDate,
  resolveAssignmentPlanPayrollLockMonth,
  resolveAssignmentPlanQcPassedTotal,
} from './production/assignmentProgress';
import { buildFactoryMonthCapacityRows, buildMonthKeyRangeForFactoryMonthCapacity, toDateValueFromDateKeyForAssignmentSchedule, todayDateKey } from './production/factoryMonthCapacity';
import { ensureRuntimeSchemaReady } from './runtime/schemaChecks';
import { scheduledDepartures, scheduleDepartureRollover } from './employees/scheduledDeparture';
import { apiErrorHandler } from './middleware/apiErrorHandler';

import {deleteUnusedWorkLog} from './services/workLogDeletion';
import {deletionBlockedCode} from './services/deletionPolicy';

import {registerEvidenceAttachmentRoutes} from './services/evidenceAttachments';
import {registerLocalAiWorkerRoutes,registerLocalAiRemarkRoutes} from './services/localAiRemarks';
import {registerPersonalDocumentDraftRoutes} from './services/personalDocumentDrafts';
import {registerEmployeeFeedbackRoutes} from './services/employeeFeedback';
import {registerFeedbackAutomationRoutes,startFeedbackAutomation} from './services/employeeFeedbackAutomation';
import {registerTaskReportRoutes} from './services/taskReports';
import {loadOrderInvoiceCounts} from './services/orderInvoiceList';
import {loadOrderReceiptSettlement} from './services/orderReceiptSettlement';
import {registerOrderProductionControl} from './services/orderProductionControl';
import {productionCompletionRange,lastProductionCompletion,loadAccessibleOrders,loadOrderBilling,loadOrderNumberKeys} from './services/orderListCandidates';
import {retryAssignmentProgress,startAssignmentProgressRetry} from './services/assignmentProgressRetry';
import {startExpenseEvidencePublication} from './services/expenseEvidencePublication';
import {registerLogisticsStatusRoutes} from './services/logisticsStatus';
import { installShutdown } from './services/serverLifecycle';
import {createWorkspaceEvents} from './services/workspaceEvents';
import {savePartnerContacts} from './services/partnerContacts';
import {companyDocumentContact,entityDocumentContactUpdate,companyDocumentContactUpdate,entityDocumentContactBaseline} from './services/companyDocumentContact';
import {registerManagementTargetRoutes} from './services/managementTargets';
import {attachExpensePaymentCompletion} from './services/expensePaymentCompletion';
import {importAttendanceFile} from './services/attendanceImport';
import {registerWorkTimeRoutes} from './services/workTimeRequests';
import {registerAccountingAlertRoutes} from './services/accountingAlerts';
import {registerDashboardRecipientRoutes} from './services/dashboardAlertRecipients';
import {workLogStyleOverview} from './services/workLogStyleOverview';
import {registerDashboardWorkRequestRoutes} from './services/dashboardWorkRequests';
import {registerTransportExchangeRoutes} from './services/transportExchange';
import {registerShippingRequestRoutes} from './services/shippingRequests';
import {registerStyleProductRoutes,styleOwnershipDto} from './services/styleProducts';
import {brandSewingMiddleware,registerBrandSewingRoutes} from './services/brandSewing';
import {registerSystemShippingPortRoutes} from './services/systemShippingPorts';
import {registerSystemEntityRoutes} from './services/systemEntities';
import {registerEmployeeLeaveRoutes,assertCompanyLeaveBalances} from './employees/employeeLeave';
import {registerProductionExcessRoutes} from './services/productionExcess';
import {registerOrderShipmentRoutes,loadOrderShippingExclusions} from './services/orderShipments';
import {registerCategoryPackagingRoutes} from './services/categoryPackaging';
import {registerTenureRecognitionRoutes} from './employees/tenureRecognition';
import {registerIndustryMenuRoutes,industryMenuMiddleware,companyIndustryMenuFeatures} from './services/industryMenuPolicy';
import {registerNavigationOrderRoutes} from './services/navigationOrder';
import {registerCompanyIndustryRoutes} from './services/companyIndustries';
import {registerApprovalReviewRoutes} from './services/approvalReview';
import {laborQuotationMiddleware} from './services/laborQuotationAccess';
import {registerQuotationRoutes} from './services/freightQuotations';
import {registerFreightRoutes} from './services/freightOperations';
import {readStylePackaging,saveStylePackaging,validatePackedCbm} from './services/stylePackaging';
import {registerApprovalActionRoutes} from './services/approvalActions';
import {registerRevenueAnalysisRoutes} from './services/revenueAnalysis';
import {registerChangeApprovalRoutes} from './services/changeApprovals';
import {supportsWorkplaces} from './services/serviceCompany';
import {loadIssuedOrderSalesValues} from './services/issuedOrderSalesValue';
import {employeePayee,registerExpensePayeeRoutes} from './services/expensePayee';
import { loadAssignmentStyleDetails } from './services/assignmentStyleLoading';
import {registerBankLedgerRoutes} from './services/bankLedger';
import {registerCompanyWorkspaceRoutes,resolveCompanyWorkspace} from './services/companyWorkspaces';
import { confirmCurrentProcessVersion, processVersionSignature } from './services/styleProcessVersionLifecycle';
import { missingProcessRecords } from './services/missingProcessRecords';
import { toStyleListResponse } from './services/styleListResponse';
import { coalesceInFlightRead } from './services/inFlightRead';
import { contentMemo } from './services/contentMemo';
import { normalizeLocalizedName } from './utils/localizedName';
import { entityProfile, partnerProfilePatch, subscriberProfilePatch, resolvePartnerIdentity } from './services/entityProfile';
import {registerPartnerClassificationRoutes,attachPartnerClassifications,validateClassification,saveClassification,requireClassificationActor} from './services/partnerClassification';
import { registerEntityBankRoutes } from './services/entityBankAccount';
import {saveNewPartnerBankAccounts} from './services/newPartnerBankAccounts';
import {registerPartnerEditorRoutes} from './services/partnerEditor';
import {registerCompanyConnectionRoutes,connectPartnerCompany,assertPartnerProfileEditable,linkedPartnerCompany} from './services/companyConnections';

import { loadInvoiceBillingCoverage, billingCoversProduction } from './services/invoiceWorkflow';
import {groupOrderPlans} from "./services/orderAssignments";
import { loadOrderWorkflowStatuses, orderWorkflowState, orderWorkflowStatus } from "./services/orderWorkflow";
import { assignmentCardNeedsWrite } from "./utils/assignmentCardWrite";
import { annotateProcessVersionProtection } from "./services/processVersionProtection";
import { payrollManagementInclude, resolvePayrollManagement } from "./employees/payrollManagement";
import { registerTransactionSettingRoutes } from './services/transactionSettingRoutes';
import { getCustomerUsage, deleteUnusedCustomer, deleteUnusedBusinessPartner, getBusinessPartnerUsage } from './services/businessPartnerDeletion';
import { REQUEST_INCLUDE } from './services/transactionRequest';
import {expensePaymentScheduleStatus} from './services/expensePaymentSchedule';
import {registerBulkExpenseRequests} from './services/expenseBulk';
import { EXPENSE_REQUEST_INCLUDE, registerExpenseRequest, expenseRequestTotals } from './services/expenseRequest';
import {attachExpenseOrigins} from './services/financialDocumentOrigin';
import {attachExpenseApprovalStates} from './services/bankEvidence';
import {registerExpenseDeletionRoutes,attachExpenseDeletionAvailability} from './services/expenseDeletion';
import { registerExpenseEditorRoutes } from './services/expenseRequestEditor';
import { garmentOutsourcingPartnerWhere } from './services/garmentOutsourcingPartner';
import { costInclude, historicalOutsourcingRows } from './services/partnerTransactionCost';
import { resolveStyleCategory, syncCategoryCopies } from './services/styleIdentity';
import { priorCompletionInclude, registerPriorCompletion, cancelPriorCompletion } from './services/priorProductionCompletion';
import { planOrderItemWrites } from "./utils/orderItemIdentity";
import { styleAccessWhere, canManageStyle } from "./utils/styleOwnership";
import { reconcileAssignmentCards } from "./utils/reconcileAssignmentCards";
import { sharedAtPerPieceSeconds } from "./services/atSharedPrior";
import { hasValidAssignmentProcessRefs, invalidAssignmentProcessRefIds, snapshotProcessIds, assertAssignmentProcessRefs, SNAPSHOT_REFERENCE_ERROR } from "./utils/assignmentSnapshotIntegrity";
import { assignmentBoardRevision, assertEditRevision, editTransaction, retryEditTransaction, commitAssignmentCardRebuild, STALE_EDIT } from "./utils/editRevision";
import express, { type NextFunction, type Request, type Response } from "express";
import cors from "cors";
import compression from "compression";
import "./config/env";
import { Prisma, type OrgUserRole, type SalesPricingBasis } from "@prisma/client";
import {
  populateVerifiedRequestAuth,
  resolveRequestAuthErrorMessage,
} from "./auth/requestAuth";
import { prisma } from "./db";
import { normalizeCurrencyCode, SUPPORTED_CURRENCY_CODES } from "./currency";
import {
  EMPLOYEE_PAY_TYPE,
  type EmployeePayType,
  normalizePayType,
  resolveEmployeeEffectivePayType,
  resolveOrgRoleLabel,
  resolveRoleDefaultPayType,
} from "./employees/employeeCompensation";
import { normalizeEmployeeNo } from "./employees/employeeNumber";
import { createEmployeeRouter } from "./employees/employee.routes";
import { createFactoryRouter } from "./factories/factory.routes";
import {
  DEFAULT_FACTORY_MANAGEMENT_START_DATE_KEY,
  normalizeFactoryManagementStartDateKey,
  loadManagementPeriod,
  managedWorkLogWhere,
  managedDateRange,
  assertManagedDate,
} from "./factories/factoryManagementStart";
import { createOrgMembershipRouter } from "./org-memberships/orgMembership.routes";
import { createOrganizationRouter } from "./organizations/organization.routes";
import {
  attachOrganizationSubscription,
  ensureOrganizationSubscription,
  getHardCodedSystemAdminEmail,
  getSystemAdminContactEmail,
  getOrganizationByQuery,
  getRequestedOrgIdText,
  getRequesterEmail,
  requireOrgRole,
  requireSystemAdmin,
} from "./middleware/access";
import { payrollRouter } from "./payroll/payroll.routes";
import { quantitySettlementRouter } from "./quantity-settlement/quantitySettlement.routes";
import {
  getCurrentRequestActor,
  getCurrentRequestActorEmployeeId,
  runWithRequestActor,
} from "./requestActor";
import {
  parseDateKeyParts,
  shiftMonthKey,
} from "./utils/atTrainingMonthKey";

import {
  ensureArray,
  isNumericId,
  normalizeComparableText,
  normalizeEmail,
  resolveOptionalString,
  toId,
  toNumberOrNull,
  toPositiveInt,
  toPositiveIntOrNull,
  wait,
} from "./utils/common";
import {
  createHttpError,
  getErrorCode,
  getErrorMessage,
  getErrorStatus,
  toErrorRecord,
} from "./utils/http";
import {
  createQuantityBucketSetVersion as createRelationshipBucketSetVersion,
  normalizeQuantityBucketValues,
  syncStyleStandardsForBucketVersion as syncRelationshipStyleStandards,
} from "./services/relationshipTimeBuckets";
import { partitionRelationshipBucketStyles } from "./services/relationshipBucketStyles";
import {generalInvoiceBuyerScope} from './services/generalInvoice';
import {attachLinkedCompanies} from './services/companyConnections';
import { registerInvoiceDraftRoutes } from "./routes/invoiceDraft.routes";
import { buildInvoiceSource } from "./services/invoiceSource";
import { invoiceFamily, invoiceSettlement } from "./services/invoiceSettlement";
import { createInvoiceOrderProgressReader, invoiceProducedQuantity } from "./services/invoiceOrderProgress";
import { isOrderReadyForAssignment } from "./utils/orderAssignmentReadiness";
import { calculateOrderSalesValue } from "./utils/orderSalesValue";
import { guardOrderSaveAssignments } from "./services/orderSaveAssignmentGuard";
import { recordOrderQuantityReduction } from './services/orderQuantityChange';
import {
  resolveWorkRecordProcessCode,
  resolveWorkRecordProcessName,
  resolveWorkRecordResponseStyleName,
  resolveWorkRecordStyleCode,
  resolveWorkRecordStyleName,
  resolveWorkRecordStyleRefId,
  WORK_RECORD_WITH_REFS_INCLUDE,
  OUTSOURCED_WORK_RECORD_WITH_REFS_INCLUDE,
} from "./work-records/workRecord.shared";
import {
  buildWorkLogNoteWithEmploymentAdjustments,
  resolveWorkRecordEmploymentCoverage,
  type WorkRecordEmploymentAdjustment,
} from "./work-records/workRecordEmployment";
import {
  validateWorkLogSingleMonthRange,
  validateEmployeeWorkLogDailyCoverage,
  assertEmployeeWorkLogCoverageAvailable,
  WORK_LOG_DAILY_ONLY_ERROR,
  WORK_LOG_CROSS_MONTH_ERROR,
} from "./work-records/workLogCoverage";
import { validateDailyWorkLogRoster } from "./work-records/dailyWorkLogRoster";
import {
  AT_MONTHLY_A_CLAMP_RATIO,
  fitAtParamsWithProportionalAllocation,
  type AtFittedParams,
  type AtTrainingDayBucket,
  type AtTrainingDayProcessRow,
} from "./services/atTraining";
import { AT_SOURCE_POLICY_VERSION, loadCompletedAtFactoryMonths, completedAtBucketSql, completedAtSourceSql, atSourceSignature } from './services/atTrainingEligibility';
import { STYLE_DELETION_COUNTS, styleDeletionState } from './services/styleDeletion';
import { startAtSyncJob, getAtSyncJob, assertNoAtSyncJob } from './services/atSyncJob';


import {createHumanTextCaseInput} from './middleware/humanTextCase';
import {registerTextAcronymRoutes} from './services/textAcronyms';
import {normalizeTextField} from './utils/humanTextCase';

const app = express();
// Keep authenticated event streams uncompressed through the HTTP/2 proxy.
app.use(compression({filter:(req,res)=>req.path==='/workspace-events'||req.path==='/system-setting-events'?false:compression.filter(req,res)}));
app.use(cors());
const JSON_BODY_LIMIT =
  String(process.env.JSON_BODY_LIMIT || "10mb").trim() || "10mb";
app.use(express.json({ limit: JSON_BODY_LIMIT }));
app.use(express.urlencoded({ extended: true, limit: JSON_BODY_LIMIT }));
registerLocalAiWorkerRoutes(app,prisma,{canAccess:(scope:any)=>hasRoleAccessPolicyFeature(scope)});
app.use(async (req, res, next) => {
  try {
    const auth = await populateVerifiedRequestAuth(req);
    return runWithRequestActor(auth?.email, () => next());
  } catch (error) {
    const status = getErrorStatus(error) ?? 401;
    return res.status(status).json({
      ok: false,
      error: resolveRequestAuthErrorMessage(error),
    });
  }
});

const refreshScheduledDepartures = scheduledDepartures(prisma);
const refreshPayrollRelocks = scheduledPayrollRelocks(prisma);
// At the date boundary the first request waits for the same update as the timer.
app.use(async (_req, _res, next) => {
  try { await refreshScheduledDepartures(); await refreshPayrollRelocks(); next(); } catch (error) { next(error); }
});
app.use(createHumanTextCaseInput(prisma));
const workspaceEvents=createWorkspaceEvents(prisma,{requireSystemAdmin,requireOrgRole,actorId:getCurrentRequestActorEmployeeId,canAccess:(scope:any)=>hasRoleAccessPolicyFeature(scope)});
app.use(workspaceEvents.middleware);
app.get('/workspace-events',workspaceEvents.stream);
app.get('/system-setting-events',workspaceEvents.streamSystem);
app.use(laborQuotationMiddleware({requireOrgRole,canAccess:(scope:any)=>hasRoleAccessPolicyFeature(scope)}));
app.use(industryMenuMiddleware(prisma,requireOrgRole,(scope:any)=>hasRoleAccessPolicyFeature(scope)));
app.use(brandSewingMiddleware(prisma,{getEmail:getRequesterEmail,getOrganization:getOrganizationByQuery,requireOrgRole,loadPolicy:()=>loadRoleAccessPolicySetting()}));

const WORK_LOG_RECORD_INCLUDE = WORK_RECORD_WITH_REFS_INCLUDE;
const WORK_LOG_DETAIL_RECORD_SELECT = WORK_RECORD_WITH_REFS_INCLUDE;
const WORK_LOG_OUTSOURCED_RECORD_INCLUDE = OUTSOURCED_WORK_RECORD_WITH_REFS_INCLUDE;

assertGeneratedPrismaClientShape();

const WORK_ORDER_ITEM_GENDER_CODES = new Set(["M", "W", "U"]);
const WORK_ORDER_STATUS_CODES = new Set([
  "EDITING",
  "ORDER_RECEIVED",
  "IN_PROGRESS",
  "PRODUCTION_DONE",
  "SHIPPED",
  "SETTLED",
]);
const WORK_ORDER_CONFIRMATION_STATUS_CODES = new Set([
  "PLANNED",
  "CONFIRMED",
]);
let supportsWorkOrderEditingStatus = false;
const ORDER_MODIFICATION_LOCK_ERROR =
  "order modification is locked";
const DEFAULT_EMPLOYEE_ROLE_CODE_SEWING = "WORKER_SEWING";
const DEFAULT_EMPLOYEE_ROLES = [
  {
    code: "WORKER_SUPERVISOR",
    name: "감독",
    defaultPayType: "GENERAL",
    sortOrder: 1,
  },
  {
    code: "WORKER_CUTTING",
    name: "재단",
    defaultPayType: "OUTPUT",
    sortOrder: 2,
  },
  {
    code: DEFAULT_EMPLOYEE_ROLE_CODE_SEWING,
    name: "봉제",
    defaultPayType: "OUTPUT",
    sortOrder: 3,
  },
  {
    code: "WORKER_IRONING",
    name: "다림",
    defaultPayType: "OUTPUT",
    sortOrder: 4,
  },
  {
    code: "WORKER_INSPECTION",
    name: "검수",
    defaultPayType: "OUTPUT",
    sortOrder: 5,
  },
  {
    code: "WORKER_PACKING",
    name: "포장",
    defaultPayType: "OUTPUT",
    sortOrder: 6,
  },
  {
    code: "WORKER_OTHER",
    name: "기타",
    defaultPayType: "OUTPUT",
    sortOrder: 7,
  },
] as const;
const DEFAULT_EMPLOYEE_ROLE_CODES = new Set<string>(
  DEFAULT_EMPLOYEE_ROLES.map((role) => role.code)
);

const DEFAULT_ATTRIBUTES = {
  colors: [] as { code: string; name: string }[],
  categories: [
    {
      code: "01-CHEF",
      name: "Chef Uniform",
      nameKo: "쉐프복",
      nameEn: "Chef Uniform",
      nameVi: "Đồng phục đầu bếp",
    },
    {
      code: "02-APRON",
      name: "Apron",
      nameKo: "앞치마",
      nameEn: "Apron",
      nameVi: "Tạp dề",
    },
    {
      code: "03-WINDBREAKER",
      name: "Windbreaker",
      nameKo: "바람막이",
      nameEn: "Windbreaker",
      nameVi: "Áo khoác gió",
    },
    {
      code: "04-SS-TSHIRT",
      name: "Short Sleeve T-Shirt",
      nameKo: "반팔 티셔츠",
      nameEn: "Short Sleeve T-Shirt",
      nameVi: "Áo thun ngắn tay",
    },
    {
      code: "05-LS-TSHIRT",
      name: "Long Sleeve T-Shirt",
      nameKo: "긴팔 티셔츠",
      nameEn: "Long Sleeve T-Shirt",
      nameVi: "Áo thun dài tay",
    },
    {
      code: "06-SCRUB",
      name: "Scrub",
      nameKo: "스크럽",
      nameEn: "Scrub",
      nameVi: "Đồng phục scrub",
    },
  ],
  roles: DEFAULT_EMPLOYEE_ROLES,
  processes: [
    { code: "P01", name: "테스트 공정 01" },
    { code: "P02", name: "테스트 공정 02" },
    { code: "P03", name: "테스트 공정 03" },
    { code: "P04", name: "테스트 공정 04" },
    { code: "P05", name: "테스트 공정 05" },
    { code: "P06", name: "테스트 공정 06" },
    { code: "P07", name: "테스트 공정 07" },
    { code: "P08", name: "테스트 공정 08" },
    { code: "P09", name: "테스트 공정 09" },
    { code: "P10", name: "테스트 공정 10" },
  ],
};

const normalizeWorkOrderItemGender = (
  value: unknown,
  fallback: "M" | "W" | "U" | null = "M"
): "M" | "W" | "U" | null => {
  if (value === "" || value === null || value === undefined) return fallback;
  const normalized = String(value).trim().toUpperCase();
  if (!normalized) return fallback;
  if (WORK_ORDER_ITEM_GENDER_CODES.has(normalized)) {
    return normalized as "M" | "W" | "U";
  }
  if (normalized === "MEN" || normalized === "MALE" || normalized === "남성") {
    return "M";
  }
  if (normalized === "WOMEN" || normalized === "FEMALE" || normalized === "여성") {
    return "W";
  }
  if (normalized === "UNISEX" || normalized === "공용") {
    return "U";
  }
  return fallback;
};
const resolveWorkOrderConfirmationStatus = (
  value: unknown,
  fallback: "PLANNED" | "CONFIRMED" = "PLANNED"
): "PLANNED" | "CONFIRMED" => {
  if (value === "" || value === null || value === undefined) return fallback;
  const normalized = String(value).replace(/\s+/g, "").trim().toUpperCase();
  if (!normalized) return fallback;
  if (WORK_ORDER_CONFIRMATION_STATUS_CODES.has(normalized)) {
    return normalized as "PLANNED" | "CONFIRMED";
  }
  return fallback;
};
const toSortOrder = (value: unknown, fallback = 0): number => {
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.max(0, Math.trunc(parsed));
};
const isWorkerEmployeeRoleCode = (value: unknown): boolean =>
  DEFAULT_EMPLOYEE_ROLE_CODES.has(String(value ?? "").trim().toUpperCase());
const DEFAULT_ST_BUCKET_QUANTITY = 1;
const ST_STANDARD_BUCKETS = Object.freeze([
  DEFAULT_ST_BUCKET_QUANTITY,
  3,
  5,
  10,
  30,
  50,
  100,
  300,
  500,
  1000,
  3000,
  5000,
  10000,
]);
const AT_MONTHLY_A_CLAMP_BREAKOUT_RATIO = (() => {
  const parsed = Number(process.env.AT_MONTHLY_A_CLAMP_BREAKOUT_RATIO);
  if (!Number.isFinite(parsed) || parsed <= 1) return 8;
  return parsed;
})();
const AT_MONTHLY_A_CLAMP_BREAKOUT_MIN_OBSERVATIONS = toPositiveInt(
  process.env.AT_MONTHLY_A_CLAMP_BREAKOUT_MIN_OBSERVATIONS,
  8
);
const STARTUP_DB_MAX_RETRIES = toPositiveInt(
  process.env.STARTUP_DB_MAX_RETRIES,
  5
);
const STARTUP_DB_RETRY_DELAY_MS = toPositiveInt(
  process.env.STARTUP_DB_RETRY_DELAY_MS,
  1500
);
const ROLE_OPTIONS = new Set(["ADMIN", "OPERATOR", "ACCOUNTANT", "WORKER"]);
const ORG_MANAGEMENT_ROLES: OrgUserRole[] = ["ADMIN", "OPERATOR", "ACCOUNTANT"];
const MEMBERSHIP_STATUSES = new Set([
  "PENDING",
  "ACTIVE",
  "REJECTED",
  "SUSPENDED",
  "TERMINATED",
]);
const SUBSCRIPTION_STATUSES = new Set([
  "NOT_SUBSCRIBED",
  "TRIAL",
  "ACTIVE",
  "GRACE",
  "SUSPENDED",
]);
const TRIAL_DAYS = 30;
const GRACE_DAYS = 30;
const SUBSCRIPTION_NULL_DATE_CUTOFF_MS = Date.UTC(1971, 0, 1);

const ONBOARDING_ORGANIZATION_TYPE_OPTIONS = new Set<OrganizationTypeKey>(
  [ORGANIZATION_TYPE_KEYS.MANUFACTURER,ORGANIZATION_TYPE_KEYS.SERVICE]
);
const ONBOARDING_ORGANIZATION_TYPE_TOKENS: Record<string, OrganizationTypeKey> = {
  manufacturer: ORGANIZATION_TYPE_KEYS.MANUFACTURER,
  factory: ORGANIZATION_TYPE_KEYS.MANUFACTURER,
  "공장": ORGANIZATION_TYPE_KEYS.MANUFACTURER,
  "수주자": ORGANIZATION_TYPE_KEYS.MANUFACTURER,
  "테스트수주자": ORGANIZATION_TYPE_KEYS.MANUFACTURER,
  brand: ORGANIZATION_TYPE_KEYS.BRAND,
  "브랜드": ORGANIZATION_TYPE_KEYS.BRAND,
  "발주자": ORGANIZATION_TYPE_KEYS.BRAND,
  "테스트발주자": ORGANIZATION_TYPE_KEYS.BRAND,
};
const ONBOARDING_COUNTRY_OPTIONS = new Set(["KR", "VN"]);
const ONBOARDING_COMPANY_NAME_MIN_LENGTH = 2;
const ONBOARDING_COMPANY_NAME_MAX_LENGTH = 120;
const ONBOARDING_COMPANY_ADDRESS_MAX_LENGTH = 240;
const ONBOARDING_REPRESENTATIVE_NAME_MAX_LENGTH = 80;
const ONBOARDING_REPRESENTATIVE_CONTACT_MAX_LENGTH = 40;
const ONBOARDING_KR_BUSINESS_NUMBER_REGEX = /^(?:\d{10}|\d{3}-\d{2}-\d{5})$/;
const ONBOARDING_VN_BUSINESS_NUMBER_REGEX = /^(?:\d{10}|\d{13}|\d{10}-\d{3})$/;
const resolveRole = (value: any, fallback: OrgUserRole = "WORKER"): OrgUserRole =>
  ROLE_OPTIONS.has(value) ? (value as OrgUserRole) : fallback;
const resolveStatus = (value: any) =>
  MEMBERSHIP_STATUSES.has(value) ? value : null;
const resolveSubscriptionStatus = (value: any) =>
  SUBSCRIPTION_STATUSES.has(value) ? value : null;
const isManufacturerOrg = (org: { type?: string | null } | null | undefined) =>
  org?.type === "MANUFACTURER";
const isBrandOrg = (org: { type?: string | null } | null | undefined) =>
  org?.type === "BRAND";
const resolveCustomerPerspective = (
  org: { type?: string | null } | null | undefined
): "MANUFACTURER" | "BRAND" | null => {
  if (isManufacturerOrg(org) || org?.type === "SERVICE") return "MANUFACTURER";
  if (isBrandOrg(org)) return "BRAND";
  return null;
};
const addDays = (date: Date, days: number): Date =>
  new Date(date.getTime() + days * 24 * 60 * 60 * 1000);

const normalizeSubscriptionDateOrNull = (value: unknown): Date | null => {
  if (value === null || value === undefined || value === "") return null;
  const date = new Date(value as any);
  if (Number.isNaN(date.getTime())) return null;
  return date.getTime() < SUBSCRIPTION_NULL_DATE_CUTOFF_MS ? null : date;
};

const buildSubscriptionResponse = (subscription: any) => {
  if (!subscription || typeof subscription !== "object") return null;
  const trialStartedAt = normalizeSubscriptionDateOrNull(subscription.trialStartedAt);
  const trialEndsAt = normalizeSubscriptionDateOrNull(subscription.trialEndsAt);
  const activatedAt = normalizeSubscriptionDateOrNull(subscription.activatedAt);
  const activeEndsAt = normalizeSubscriptionDateOrNull(subscription.activeEndsAt);
  const suspendedAt = normalizeSubscriptionDateOrNull(subscription.suspendedAt);
  const graceEndsAt = activeEndsAt ? addDays(new Date(activeEndsAt), GRACE_DAYS) : null;
  return {
    id: subscription.id,
    status: subscription.status,
    serviceContactEmail: subscription.membershipEmail ?? null,
    membershipEmail: subscription.membershipEmail ?? null,
    billingEmail: subscription.billingEmail ?? null,
    trialStartedAt,
    trialEndsAt,
    activatedAt,
    activeEndsAt,
    graceEndsAt,
    suspendedAt,
    updatedAt: subscription.updatedAt ?? null,
    createdAt: subscription.createdAt ?? null,
  };
};

const normalizeSubscriptionEmailInput = (
  value: unknown,
  fieldName: string,
  fallback: string | null
) => {
  if (value === undefined) return { value: fallback };
  if (value === null) return { value: null };
  if (typeof value !== "string") {
    return { error: `${fieldName} must be a string` };
  }
  const normalized = normalizeEmail(value);
  if (!normalized) return { value: null };
  if (!normalized.includes("@")) {
    return { error: `${fieldName} is invalid` };
  }
  return { value: normalized };
};

const normalizeDateInput = (
  value: unknown,
  fieldName: string,
  fallback: Date | null
) => {
  if (value === undefined) return { value: fallback };
  if (value === null || value === "") return { value: null };
  const rawDate = new Date(value as any);
  if (Number.isNaN(rawDate.getTime())) {
    return { error: `${fieldName} is invalid` };
  }
  const date = normalizeSubscriptionDateOrNull(value);
  return { value: date };
};

const toOrganizationResponse = (organization: any) => {
  if (!organization) return organization;
  const { subscription, representativeEmployee, ...rest } = organization;
  const representativeEmployeeResponse =
    representativeEmployee && typeof representativeEmployee === "object"
      ? {
          id: representativeEmployee.id ?? null,
          name: resolveOptionalString(representativeEmployee.name, null),
          employeeNo: normalizeEmployeeNo(representativeEmployee.employeeNo) ?? null,
          phone: resolveOptionalString(representativeEmployee.phone, null),
          email: resolveOptionalString(representativeEmployee.email, null),
        }
      : null;
  return {
    ...rest,
    representativeEmployee: representativeEmployeeResponse,
    representativeEmployeeId:
      representativeEmployeeResponse?.id ?? rest.representativeEmployeeId ?? null,
    ...companyDocumentContact(rest),
    subscription: buildSubscriptionResponse(subscription),
  };
};

const hasSubscriptionPayload = (payload: any = {}) =>
  payload.subscriptionStatus !== undefined ||
  payload.status !== undefined ||
  payload.serviceContactEmail !== undefined ||
  payload.membershipEmail !== undefined ||
  payload.billingEmail !== undefined ||
  payload.trialStartedAt !== undefined ||
  payload.trialEndsAt !== undefined ||
  payload.activeEndsAt !== undefined;

const applySubscriptionPayload = async (organization: any, payload: any = {}) => {
  const current = await ensureOrganizationSubscription(organization);
  if (!current) {
    throw createHttpError(404, "subscription not found");
  }
  if (!hasSubscriptionPayload(payload)) {
    return current;
  }

  const rawStatus = payload.subscriptionStatus ?? payload.status;
  let nextStatus = current.status;
  if (rawStatus !== undefined) {
    const resolved = resolveSubscriptionStatus(rawStatus);
    if (!resolved) {
      throw createHttpError(400, "invalid subscription status");
    }
    nextStatus = resolved;
  }

  const serviceContactEmailInput =
    payload.serviceContactEmail !== undefined
      ? payload.serviceContactEmail
      : payload.membershipEmail;

  const serviceContactEmailResolved = normalizeSubscriptionEmailInput(
    serviceContactEmailInput,
    "serviceContactEmail",
    current.membershipEmail ?? null
  );
  if (serviceContactEmailResolved.error) {
    throw createHttpError(400, serviceContactEmailResolved.error);
  }
  const billingEmailResolved = normalizeSubscriptionEmailInput(
    payload.billingEmail,
    "billingEmail",
    current.billingEmail ?? null
  );
  if (billingEmailResolved.error) {
    throw createHttpError(400, billingEmailResolved.error);
  }

  const trialStartedAtResolved = normalizeDateInput(
    payload.trialStartedAt,
    "trialStartedAt",
    current.trialStartedAt
  );
  if (trialStartedAtResolved.error) {
    throw createHttpError(400, trialStartedAtResolved.error);
  }
  const trialEndsAtResolved = normalizeDateInput(
    payload.trialEndsAt,
    "trialEndsAt",
    current.trialEndsAt
  );
  if (trialEndsAtResolved.error) {
    throw createHttpError(400, trialEndsAtResolved.error);
  }
  const activeEndsAtResolved = normalizeDateInput(
    payload.activeEndsAt,
    "activeEndsAt",
    current.activeEndsAt
  );
  if (activeEndsAtResolved.error) {
    throw createHttpError(400, activeEndsAtResolved.error);
  }

  const now = new Date();
  let serviceContactEmail = serviceContactEmailResolved.value;
  let billingEmail = billingEmailResolved.value;
  let trialStartedAt = trialStartedAtResolved.value;
  let trialEndsAt = trialEndsAtResolved.value;
  let activatedAt = current.activatedAt;
  let activeEndsAt = activeEndsAtResolved.value;
  let suspendedAt = current.suspendedAt;

  if (nextStatus === "TRIAL") {
    if (!trialStartedAt) {
      trialStartedAt = now;
    }
    if (!trialEndsAt) {
      trialEndsAt = addDays(trialStartedAt, TRIAL_DAYS);
    }
    activeEndsAt = null;
    suspendedAt = null;
  }

  if (nextStatus === "ACTIVE") {
    if (!serviceContactEmail || !billingEmail) {
      throw createHttpError(
        400,
        "serviceContactEmail and billingEmail are required for ACTIVE"
      );
    }
    if (!activatedAt) {
      activatedAt = now;
    }
    if (rawStatus !== undefined && current.status !== "ACTIVE" && payload.activeEndsAt === undefined) {
      activeEndsAt = null;
    }
    suspendedAt = null;
  }

  if (nextStatus === "GRACE") {
    if (!activeEndsAt) {
      activeEndsAt = current.activeEndsAt ?? now;
    }
    suspendedAt = null;
  }

  if (nextStatus === "SUSPENDED") {
    suspendedAt = now;
  } else if (nextStatus === "NOT_SUBSCRIBED") {
    suspendedAt = null;
    activeEndsAt = null;
  } else if (rawStatus !== undefined) {
    suspendedAt = null;
  }

  const updateData: any = {
    status: nextStatus,
    activatedAt,
    activeEndsAt,
    suspendedAt,
    ...(serviceContactEmail !== undefined
      ? { membershipEmail: serviceContactEmail }
      : {}),
    ...(billingEmail !== undefined ? { billingEmail } : {}),
    ...(trialStartedAt !== undefined ? { trialStartedAt } : {}),
    ...(trialEndsAt !== undefined ? { trialEndsAt } : {}),
  };
  return prisma.organizationSubscription.update({
    where: { id: current.id },
    data: updateData,
  });
};

const ensureHardcodedSystemAdmin = async () => {
  const email = getHardCodedSystemAdminEmail();
  if (!email) return null;

  return prisma.systemUser.upsert({
    where: { email },
    update: { systemRole: "SYSTEM_ADMIN" },
    create: { email, systemRole: "SYSTEM_ADMIN" },
  });
};

const combineOrganizationPhone = (countryCode: unknown, phoneNumber: unknown) => {
  const normalizedCountryCode = resolveOptionalString(countryCode, null);
  const normalizedPhoneNumber = resolveOptionalString(phoneNumber, null);
  return [normalizedCountryCode, normalizedPhoneNumber].filter(Boolean).join(" ");
};

const buildSharedCustomerOrganizationData = (
  payload: any = {},
  fallbackOrganization: any = null, linkedCompany:any = null
) => {
  if(linkedCompany)payload={...payload,...Object.fromEntries(['name','nameKo','nameVi','address'].map(key=>[key,linkedCompany[key]??null])),...subscriberProfilePatch(linkedCompany),...(linkedCompany.subscriberOrgId?{manager:linkedCompany.representative,phoneNumber:linkedCompany.phone}:{})};
  const contact=entityDocumentContactUpdate(payload,entityDocumentContactBaseline(fallbackOrganization,linkedCompany));
  return {
    businessNumber: payload?.businessNumber !== undefined ? resolveOptionalString(payload.businessNumber,null) : fallbackOrganization?.businessNumber ?? null,
    ...resolvePartnerIdentity(payload,normalizeLocalizedName({ ...fallbackOrganization, ...payload }, "name").name,fallbackOrganization,linkedCompany),
    name:
      normalizeLocalizedName({ ...fallbackOrganization, ...payload }, "name").name,
    nameKo:
      payload?.nameKo !== undefined
        ? resolveOptionalString(payload.nameKo, null)
        : resolveOptionalString(fallbackOrganization?.nameKo, null),
    nameVi:
      payload?.nameVi !== undefined
        ? resolveOptionalString(payload.nameVi, null)
        : resolveOptionalString(fallbackOrganization?.nameVi, null),
    address:
      payload?.address !== undefined
        ? resolveOptionalString(payload.address, null)
        : resolveOptionalString(fallbackOrganization?.address, null),
    country:
      payload?.country !== undefined
        ? resolveOptionalString(payload.country, null)
        : resolveOptionalString((fallbackOrganization as any)?.country, null),
    countryCode:
      payload?.countryCode !== undefined
        ? resolveOptionalString(payload.countryCode, null)
        : resolveOptionalString((fallbackOrganization as any)?.countryCode, null),
    phone:
      payload?.phoneNumber !== undefined || payload?.phone !== undefined
        ? resolveOptionalString(payload.phoneNumber ?? payload.phone, null)
        : resolveOptionalString(fallbackOrganization?.phone, null),
    representative:
      payload?.manager !== undefined || payload?.representative !== undefined
        ? resolveOptionalString(payload.manager ?? payload.representative, null)
        : resolveOptionalString(fallbackOrganization?.representative, null),
    email:
      payload?.email !== undefined
        ? resolveOptionalString(payload.email, null)
        : resolveOptionalString(fallbackOrganization?.email, null),
    ...contact,
  };
};

const toCustomerResponse = (relationship: any, perspective: string = "MANUFACTURER") => {
  const targetOrg =
    perspective === "BRAND" ? relationship.manufacturer ?? {} : relationship.brand ?? {};
  const targetCode = targetOrg.partyKind==='INDIVIDUAL'?targetOrg.code??'':targetOrg.code ?? relationship.customerCode ?? "";
  const phone = combineOrganizationPhone(
    (targetOrg as any)?.countryCode ?? null,
    targetOrg.phone ?? relationship.managerPhone ?? null
  );
  return {
    ...entityProfile(targetOrg),
    id: relationship.id,
    brandOrgId: relationship.brandOrgId,
    manufacturerOrgId: relationship.manufacturerOrgId,
    code: targetCode,
    name: targetOrg.name ?? "",
    nameKo: (targetOrg as any)?.nameKo ?? null,
    nameVi: (targetOrg as any)?.nameVi ?? null,
    industry: targetOrg.type ?? null,
    systemIndustryId: relationship.systemIndustryId ?? null,
    systemIndustry: relationship.systemIndustry ?? null,
    type: targetOrg.type ?? null,
    address: targetOrg.address ?? "",
    country: (targetOrg as any)?.country ?? null,
    countryCode: (targetOrg as any)?.countryCode ?? null,
    phoneNumber: targetOrg.phone ?? relationship.managerPhone ?? "",
    phone,
    manager: targetOrg.representative ?? relationship.managerName ?? "",
    email: targetOrg.email ?? relationship.managerEmail ?? "",
    defaultSizeSetCode: normalizeCustomerDefaultSizeSetCode(
      relationship.defaultSizeSetCode
    ),
    targetMonthlyWage: (targetOrg as any)?.targetMonthlyWage ?? null,
    wagePerSecond: (targetOrg as any)?.wagePerSecond ?? null,
    registeredAt: relationship.createdAt,
    brand: relationship.brand ?? null,
    manufacturer: relationship.manufacturer ?? null,
  };
};


const createStyleId = () =>
  `S-${Date.now().toString(36).toUpperCase()}-${Math.random()
    .toString(36)
    .slice(2, 6)
    .toUpperCase()}`;

const toStyleIdentityKey = (customer: any, value: any) =>
  `${(customer ?? "").trim()}::${(value ?? "").trim()}`;


const copyRetainedSalesPricesToVersion = async ({
  db,
  relationshipId,
  styleIds,
  previousVersionId,
  nextVersion,
  retainedQuantities,
  actor,
}: {
  db: Prisma.TransactionClient;
  relationshipId: number;
  styleIds: number[];
  previousVersionId: number | null;
  nextVersion: any;
  retainedQuantities: number[];
  actor: string;
}) => {
  if (!previousVersionId || styleIds.length === 0 || retainedQuantities.length === 0) return 0;
  const oldLists = await db.customerSalesPriceList.findMany({
    where: {
      orgRelationshipId: relationshipId,
      styleId: { in: styleIds },
      quantityBucketSetVersionId: previousVersionId,
    },
    include: {
      prices: {
        include: {
          quantityBucketEntry: { select: { id: true, bucketQuantity: true } },
        },
      },
    },
  });
  const nextEntryByQuantity = new Map(
    ensureArray(nextVersion?.entries).map((entry: any) => [entry.bucketQuantity, entry])
  );
  let copiedCount = 0;
  for (const oldList of oldLists) {
    const nextList = await db.customerSalesPriceList.upsert({
      where: {
        orgRelationshipId_styleId_pricingBasis_currencyId_quantityBucketSetVersionId: {
          orgRelationshipId: relationshipId,
          styleId: oldList.styleId,
          pricingBasis: oldList.pricingBasis,
          currencyId: oldList.currencyId,
          quantityBucketSetVersionId: nextVersion.id,
        },
      },
      update: {},
      create: {
        orgRelationshipId: relationshipId,
        manufacturerOrgId: oldList.manufacturerOrgId,
        brandOrgId: oldList.brandOrgId,
        styleId: oldList.styleId,
        pricingBasis: oldList.pricingBasis,
        currencyId: oldList.currencyId,
        quantityBucketSetVersionId: nextVersion.id,
        createdBy: actor,
      },
    });
    for (const oldPrice of oldList.prices) {
      const quantity = oldPrice.quantityBucketEntry?.bucketQuantity;
      if (!retainedQuantities.includes(quantity)) continue;
      const nextEntry: any = nextEntryByQuantity.get(quantity);
      if (!nextEntry) continue;
      await db.customerSalesPrice.upsert({
        where: {
          salesPriceListId_quantityBucketEntryId: {
            salesPriceListId: nextList.id,
            quantityBucketEntryId: nextEntry.id,
          },
        },
        update: { unitPrice: oldPrice.unitPrice },
        create: {
          salesPriceListId: nextList.id,
          quantityBucketEntryId: nextEntry.id,
          quantityBucketSetVersionId: nextVersion.id,
          unitPrice: oldPrice.unitPrice,
          createdBy: actor,
        },
      });
      copiedCount += 1;
    }
  }
  return copiedCount;
};

const normalizeCustomerDefaultSizeSetCode = (value: unknown) =>
  value === "URD_NUMERIC" ? "URD_NUMERIC" : "LEGACY_APPAREL";

const resolveStyleProcessAtTotalSecondsForOrderQuantity = (
  process: any,
  orderQuantity = 1
) => {
  if (!process || typeof process !== "object" || Array.isArray(process)) {
    return null;
  }
  const resolvedOrderQuantity = toPositiveInt(orderQuantity, 1);
  const grouped = new Map<
    number,
    { quantity: number; producedQuantity: number; laborInputSeconds: number }
  >();
  const atModelObservations: Array<{
    quantity: number;
    perPieceSeconds: number;
    attendanceCoverage: number | null;
    singleProcessLaborShare: number | null;
  }> = [];
  ensureArray((process as any).atV2Observations).forEach((observation) => {
    const quantity = toPositiveIntOrNull(observation?.quantity);
    const laborInputSeconds = toNumberOrNull(
      observation?.allocatedLaborInputSeconds
    );
    if (
      quantity === null ||
      laborInputSeconds === null ||
      laborInputSeconds <= 0
    ) {
      return;
    }
    atModelObservations.push({
      quantity,
      perPieceSeconds: laborInputSeconds / quantity,
      attendanceCoverage: toNumberOrNull(observation?.attendanceCoverage),
      singleProcessLaborShare: toNumberOrNull(
        observation?.singleProcessLaborShare
      ),
    });
    const current = grouped.get(quantity) ?? {
      quantity,
      producedQuantity: 0,
      laborInputSeconds: 0,
    };
    current.producedQuantity += quantity;
    current.laborInputSeconds += laborInputSeconds;
    grouped.set(quantity, current);
  });
  const points = Array.from(grouped.values())
    .map((point) => ({
      quantity: point.quantity,
      producedQuantity: point.producedQuantity,
      perPieceSeconds: point.laborInputSeconds / point.producedQuantity,
      totalSeconds:
        (point.laborInputSeconds / point.producedQuantity) * point.quantity,
    }))
    .sort((left, right) => left.quantity - right.quantity);
  if (atModelObservations.length >= 2) {
    const sortedQuantities = atModelObservations
      .map((row) => row.quantity)
      .sort((left, right) => left - right);
    const middle = Math.floor(sortedQuantities.length / 2);
    const medianQuantity =
      sortedQuantities.length % 2 === 0
        ? (sortedQuantities[middle - 1]! + sortedQuantities[middle]!) / 2
        : sortedQuantities[middle]!;
    const samples = atModelObservations.map((row) => {
      const attendanceWeight =
        row.attendanceCoverage === null
          ? 1
          : 0.4 + 0.6 * Math.min(1, Math.max(0, row.attendanceCoverage));
      const allocationWeight =
        row.singleProcessLaborShare === null
          ? 1
          : 1 - 0.5 * Math.min(1, Math.max(0, row.singleProcessLaborShare));
      const quantityWeight = Math.min(
        2,
        Math.sqrt(row.quantity / medianQuantity)
      );
      return {
        x: 1 / row.quantity,
        y: row.perPieceSeconds,
        baseWeight: Math.min(
          2,
          Math.max(0.25, quantityWeight * attendanceWeight * allocationWeight)
        ),
      };
    });
    const solveConstrainedAtFit = (robustWeights = samples.map(() => 1)) => {
      const weightedSamples = samples.map((sample, index) => ({
        ...sample,
        weight: sample.baseWeight * robustWeights[index]!,
      }));
    const sumWeight = weightedSamples.reduce((sum, sample) => sum + sample.weight, 0);
    const sumWeightX = weightedSamples.reduce(
      (sum, sample) => sum + sample.weight * sample.x,
      0
    );
    const sumWeightY = weightedSamples.reduce(
      (sum, sample) => sum + sample.weight * sample.y,
      0
    );
    const sumWeightXX = weightedSamples.reduce(
      (sum, sample) => sum + sample.weight * sample.x * sample.x,
      0
    );
    const sumWeightXY = weightedSamples.reduce(
      (sum, sample) => sum + sample.weight * sample.x * sample.y,
      0
    );
    const constrainedAtCandidates: Array<{ a: number; b: number }> = [];
    const denominator = sumWeight * sumWeightXX - sumWeightX ** 2;
    if (Number.isFinite(denominator) && denominator > Number.EPSILON) {
      const b =
        (sumWeight * sumWeightXY - sumWeightX * sumWeightY) / denominator;
      const a = (sumWeightY - b * sumWeightX) / sumWeight;
      if (Number.isFinite(a) && a > 0 && Number.isFinite(b) && b >= 0) {
        constrainedAtCandidates.push({ a, b });
      }
    }
    constrainedAtCandidates.push({ a: sumWeightY / sumWeight, b: 0 });
    if (sumWeightXX > 0) {
      const minimumA = Number.EPSILON;
      constrainedAtCandidates.push({
        a: minimumA,
        b: Math.max(0, (sumWeightXY - minimumA * sumWeightX) / sumWeightXX),
      });
    }
    const constrainedAtFit = constrainedAtCandidates
      .filter(({ a, b }) => Number.isFinite(a) && a > 0 && Number.isFinite(b) && b >= 0)
      .map((candidate) => ({
        ...candidate,
        error: weightedSamples.reduce(
          (sum, sample) =>
            sum +
            sample.weight *
              (sample.y - candidate.a - candidate.b * sample.x) ** 2,
          0
        ),
      }))
      .sort((left, right) => left.error - right.error)[0];
    return constrainedAtFit;
    };
    const resolveMedian = (values: number[]) => {
      const sorted = values.slice().sort((left, right) => left - right);
      const medianIndex = Math.floor(sorted.length / 2);
      return sorted.length % 2 === 0
        ? (sorted[medianIndex - 1]! + sorted[medianIndex]!) / 2
        : sorted[medianIndex]!;
    };
    let constrainedAtFit = solveConstrainedAtFit();
    for (
      let iteration = 0;
      constrainedAtFit && iteration < 8;
      iteration += 1
    ) {
      const residuals = samples.map(
        (sample) =>
          sample.y - constrainedAtFit!.a - constrainedAtFit!.b * sample.x
      );
      const center = resolveMedian(residuals);
      const scale =
        resolveMedian(residuals.map((value) => Math.abs(value - center))) *
        1.4826;
      if (!Number.isFinite(scale) || scale <= 1e-6) break;
      const threshold = 1.345 * scale;
      const nextFit = solveConstrainedAtFit(
        residuals.map((residual) =>
          Math.abs(residual) <= threshold
            ? 1
            : threshold / Math.abs(residual)
        )
      );
      if (!nextFit) break;
      const converged =
        Math.abs(nextFit.a - constrainedAtFit.a) <= 1e-6 &&
        Math.abs(nextFit.b - constrainedAtFit.b) <= 1e-6;
      constrainedAtFit = nextFit;
      if (converged) break;
    }
    if (constrainedAtFit) {
      points.forEach((point) => {
        point.perPieceSeconds =
          constrainedAtFit.a + constrainedAtFit.b / point.quantity;
        point.totalSeconds = point.perPieceSeconds * point.quantity;
      });
    }
  }
  if (points.length === 0) return null;
  const exact = points.find(
    (point) => point.quantity === resolvedOrderQuantity
  );
  if (exact) return exact.totalSeconds;
  if (points.length === 1) {
    const bucketQuantities = normalizeStyleProcessStBuckets(
      ensureArray((process as any).stBuckets)
    ).map((bucket) => bucket.bucketQuantity);
    if (bucketQuantities.length === 0) return null;
    const requestedBucket = resolveStBucketQuantityFromValues(
      resolvedOrderQuantity,
      bucketQuantities
    );
    const observedBucket = resolveStBucketQuantityFromValues(
      points[0]!.quantity,
      bucketQuantities
    );
    return requestedBucket === observedBucket
      ? (points[0]!.totalSeconds / points[0]!.quantity) *
          resolvedOrderQuantity
      : null;
  }
  const upperIndex = points.findIndex(
    (point) => point.quantity > resolvedOrderQuantity
  );
  let totalSeconds: number;
  if (upperIndex > 0) {
    const lower = points[upperIndex - 1]!;
    const upper = points[upperIndex]!;
    const slope =
      (upper.totalSeconds - lower.totalSeconds) /
      (upper.quantity - lower.quantity);
    if (!Number.isFinite(slope) || slope <= 0) {
      return null;
    }
    const intercept = lower.totalSeconds - slope * lower.quantity;
    totalSeconds = slope * resolvedOrderQuantity + intercept;
  } else {
    const minQuantity = points[0]!.quantity;
    const maxQuantity = points[points.length - 1]!.quantity;
    if (
      resolvedOrderQuantity < minQuantity / 2 ||
      resolvedOrderQuantity > maxQuantity * 4
    ) {
      return null;
    }
    const nearestPoint =
      resolvedOrderQuantity < minQuantity
        ? points[0]!
        : points[points.length - 1]!;
    totalSeconds =
      (nearestPoint.totalSeconds / nearestPoint.quantity) *
      resolvedOrderQuantity;
  }
  if (!Number.isFinite(totalSeconds) || totalSeconds <= 0) return null;
  const stBucket = findStyleProcessExactStBucket(
    normalizeStyleProcessStBuckets(ensureArray((process as any).stBuckets)),
    resolvedOrderQuantity
  );
  const minimumPerPieceSeconds =
    stBucket && stBucket.bucketStSeconds > 0
      ? Math.max(1, stBucket.bucketStSeconds * 0.2)
      : 1;
  return totalSeconds / resolvedOrderQuantity >= minimumPerPieceSeconds
    ? totalSeconds
    : null;
};


const isSameStyleAtParams = (
  left: StyleAtParams | null,
  right: StyleAtParams | null
) => {
  if (left === null && right === null) return true;
  if (left === null || right === null) return false;
  const sameNumberArray = (leftValues: number[], rightValues: number[]) =>
    leftValues.length === rightValues.length &&
    leftValues.every((value, index) => value === rightValues[index]);
  return (
    left.a === right.a &&
    left.b === right.b &&
    left.version === right.version &&
    left.updatedAt === right.updatedAt &&
    left.trainedPeriod === right.trainedPeriod &&
    left.attendanceCoverage === right.attendanceCoverage &&
    left.attendanceFallbackShare === right.attendanceFallbackShare &&
    left.observationCount === right.observationCount &&
    left.fitStatus === right.fitStatus &&
    left.isProvisional === right.isProvisional &&
    left.fallbackReason === right.fallbackReason &&
    left.weightedPointCount === right.weightedPointCount &&
    left.distinctQuantityCount === right.distinctQuantityCount &&
    left.distinctEventCount === right.distinctEventCount &&
    left.distinctSourceGroupCount === right.distinctSourceGroupCount &&
    left.minQuantity === right.minQuantity &&
    left.maxQuantity === right.maxQuantity &&
    left.minEventCount === right.minEventCount &&
    left.maxEventCount === right.maxEventCount &&
    sameNumberArray(left.quantitySamples, right.quantitySamples) &&
    sameNumberArray(left.eventCountSamples, right.eventCountSamples)
  );
};

const clampAtSlopeByMonthlyChange = (
  nextAInput: number,
  currentAtParams: StyleAtParams | null,
  options: { observationCount?: number | null } = {}
): number => {
  const nextA = toOptionalSeconds(nextAInput);
  if (nextA == null) return nextAInput;
  if (!currentAtParams || currentAtParams.a <= 0) return nextA;

  const observationCountRaw = Number(options.observationCount);
  const observationCount =
    Number.isFinite(observationCountRaw) && observationCountRaw > 0
      ? Math.trunc(observationCountRaw)
      : 0;
  const currentA = currentAtParams.a;
  const divergenceRatio = Math.max(
    nextA / currentA,
    currentA / Math.max(nextA, Number.EPSILON)
  );
  if (
    observationCount >= AT_MONTHLY_A_CLAMP_BREAKOUT_MIN_OBSERVATIONS &&
    Number.isFinite(divergenceRatio) &&
    divergenceRatio >= AT_MONTHLY_A_CLAMP_BREAKOUT_RATIO
  ) {
    return nextA;
  }

  const minA = currentA * (1 - AT_MONTHLY_A_CLAMP_RATIO);
  const maxA = currentA * (1 + AT_MONTHLY_A_CLAMP_RATIO);
  return roundToScale(Math.min(maxA, Math.max(minA, nextA)), 4);
};

const resolveOnboardingRequesterEmail = (req: Request, fallbackEmail?: unknown) => {
  const requesterEmail = normalizeEmail(getRequesterEmail(req));
  const requestedEmail = normalizeEmail(fallbackEmail);
  if (requesterEmail && requestedEmail && requesterEmail !== requestedEmail) {
    throw createHttpError(403, "email does not match authenticated user");
  }
  return requesterEmail;
};

const resolveOnboardingOrganizationType = (
  value: unknown
): OrganizationTypeKey | null => {
  const token = String(value ?? "")
    .trim()
    .toLowerCase()
    .replace(/[\s_-]+/g, "");
  if (!token) return null;
  if (ONBOARDING_ORGANIZATION_TYPE_TOKENS[token]) {
    const mapped=ONBOARDING_ORGANIZATION_TYPE_TOKENS[token];
    return ONBOARDING_ORGANIZATION_TYPE_OPTIONS.has(mapped)?mapped:null;
  }
  const normalized = token.toUpperCase() as OrganizationTypeKey;
  return ONBOARDING_ORGANIZATION_TYPE_OPTIONS.has(normalized)
    ? normalized
    : null;
};

const resolveOnboardingCountry = (value: unknown): "KR" | "VN" | null => {
  if (typeof value !== "string") return null;
  const normalized = value.trim().toUpperCase();
  if (!normalized) return null;
  if (normalized === "KR" || normalized === "KOREA" || normalized === "SOUTH KOREA") {
    return "KR";
  }
  if (
    normalized === "VN" ||
    normalized === "VIETNAM" ||
    normalized === "VIET NAM"
  ) {
    return "VN";
  }
  return ONBOARDING_COUNTRY_OPTIONS.has(normalized) ? (normalized as "KR" | "VN") : null;
};

const normalizeOnboardingBusinessNumber = (value: unknown) =>
  String(resolveOptionalString(value, "") || "")
    .trim()
    .replace(/[\s-]+/g, "");

const getOnboardingBusinessNumberIdentity = (value: unknown) =>
  normalizeOnboardingBusinessNumber(value).replace(/\D+/g, "");

const findOrganizationByBusinessNumberIdentity = async (
  businessNumberIdentity: string
) => {
  if (!businessNumberIdentity) return null;
  const organizations = await prisma.organization.findMany({
    where: {
      businessNumber: {
        not: null,
      },
    },
    select: {
      id: true,
      name: true,
      businessNumber: true,
    },
    orderBy: { id: "asc" },
  });
  return (
    organizations.find(
      (organization) =>
        getOnboardingBusinessNumberIdentity(organization.businessNumber) ===
        businessNumberIdentity
    ) ?? null
  );
};

const findPendingOnboardingRequestByBusinessNumberIdentity = async (
  businessNumberIdentity: string,
  options: { excludeRequestId?: number } = {}
) => {
  if (!businessNumberIdentity) return null;
  const pendingRequests = await prisma.onboardingRequest.findMany({
    where: {
      status: "PENDING",
      requestType: "REGISTER_ORG",
      ...(options.excludeRequestId ? { NOT: { id: options.excludeRequestId } } : {}),
    },
    select: {
      id: true,
      requesterEmail: true,
      organizationNameEn: true,
      businessNumber: true,
    },
    orderBy: { id: "desc" },
  });
  return (
    pendingRequests.find(
      (request) =>
        getOnboardingBusinessNumberIdentity(request.businessNumber) ===
        businessNumberIdentity
    ) ?? null
  );
};

const isValidOnboardingBusinessNumber = (
  country: "KR" | "VN",
  businessNumber: string
) => {
  if (country === "KR") {
    return ONBOARDING_KR_BUSINESS_NUMBER_REGEX.test(businessNumber);
  }
  if (country === "VN") {
    return ONBOARDING_VN_BUSINESS_NUMBER_REGEX.test(businessNumber);
  }
  return false;
};

const toOnboardingRequestSummary = (request: any) => ({
  id: request.id,
  requesterEmail: request.requesterEmail,
  organizationNameEn: request.organizationNameEn,
  organizationType: request.organizationType ?? null,
  country: request.country ?? null,
  companyAddress: request.companyAddress ?? null,
  businessNumber: request.businessNumber,
  contactName: request.contactName ?? null,
  contactEmail: request.contactEmail,
  contactPhone: request.contactPhone,
  status: request.status,
  createdAt: request.createdAt,
  updatedAt: request.updatedAt,
  approvedBy: request.approvedBy ?? null,
  approvedAt: request.approvedAt ?? null,
  rejectedBy: request.rejectedBy ?? null,
  rejectedAt: request.rejectedAt ?? null,
  rejectionReason: request.rejectionReason ?? null,
  organizationId: request.organizationId ?? null,
  organizationName: request.organization?.name ?? null,
  approvedOrganizationType: request.organization?.type ?? null,
});

const resolveStyleProcessExactStPerPieceSeconds = (
  process: any,
  orderQuantity = 1
) => {
  const normalized = normalizeStyleProcess(process);
  const exactStBucket = findStyleProcessExactStBucket(
    ensureArray((normalized as any)?.stBuckets) as StyleStBucket[],
    orderQuantity
  );
  if (exactStBucket) return exactStBucket.bucketStSeconds;

  return null;
};

const resolveStyleProcessVersionStPerPieceSeconds = (
  process: any,
  orderQuantity = 1
) => {
  const normalized = normalizeStyleProcess(process);
  const stBuckets = normalizeStyleProcessStBuckets(
    ensureArray((normalized as any)?.stBuckets)
  );
  if (stBuckets.length === 0) return null;
  const bucketQuantity = resolveStBucketQuantityFromValues(
    orderQuantity,
    stBuckets.map((bucket) => bucket.bucketQuantity)
  );
  return (
    stBuckets.find((bucket) => bucket.bucketQuantity === bucketQuantity)
      ?.bucketStSeconds ?? null
  );
};

type StyleProcessDuplicateIdentity = {
  identityKey: string;
  firstIndex: number;
  duplicateIndex: number;
};

const getStyleProcessIdentityKey = (process: any): string => {
  const codeKey = normalizeProcessCodeKey(process?.code);
  if (codeKey) return `code:${codeKey}`;
  const nameKey = normalizeProcessNameKey(process?.name);
  if (nameKey) return `name:${nameKey}`;
  return "";
};

const findStyleProcessDuplicateIdentity = (
  processes: any[]
): StyleProcessDuplicateIdentity | null => {
  const firstIndexByIdentity = new Map<string, number>();
  for (let index = 0; index < processes.length; index += 1) {
    const identityKey = getStyleProcessIdentityKey(processes[index]);
    if (!identityKey) continue;
    const firstIndex = firstIndexByIdentity.get(identityKey);
    if (firstIndex !== undefined) {
      return {
        identityKey,
        firstIndex,
        duplicateIndex: index,
      };
    }
    firstIndexByIdentity.set(identityKey, index);
  }
  return null;
};

const createStyleProcessDuplicateError = (
  duplicate: StyleProcessDuplicateIdentity,
  scope = "processes"
) =>
  `${scope} contains duplicate process entries (${duplicate.identityKey}, first index ${duplicate.firstIndex}, duplicate index ${duplicate.duplicateIndex})`;
const resolveWorkOrderItemStyleId = (item: any) =>
  toPositiveIntOrNull(item?.style?.id ?? item?.styleId);
const resolveWorkOrderItemStyleCode = (item: any) =>
  resolveOptionalString(item?.style?.code ?? item?.styleCode, null);
const resolveWorkOrderItemStyleName = (item: any) =>
  resolveOptionalString(item?.style?.name ?? item?.styleName, null);
const resolveWorkOrderItemColorName = (item: any) =>
  resolveOptionalString(item?.color?.name ?? item?.colorName, null) ??
  resolveOptionalString(item?.color?.code ?? item?.colorCode, null) ??
  "";
type AtTrainingMetricQuality = {
  totalQuantity: number;
  weightedCoverageQuantity: number;
  observationCount: number;
};

const toAtTrainingStyleProcessMetricKey = (styleProcessId: number) =>
  `STYLE_PROCESS:${styleProcessId}`;

const AT_SYNC_RUNTIME_MARKER = "at-sync-runtime-2026-10-19-completed-months";

const replaceAtTrainingBucketsForMonth = async ({
  orgId,
  trainingMonthKey,
  drafts,
  db = prisma,
}: {
  orgId: number;
  trainingMonthKey: string;
  drafts: AtTrainingBucketDraft[];
  db?: AtTrainingBucketStoreClient;
}) => {
  const actor = getCurrentRequestActor();
  await db.$executeRaw(
    Prisma.sql`DELETE FROM "AtTrainingBucket" WHERE "orgId" = ${orgId} AND "monthKey" = ${trainingMonthKey}`
  );

  for (const draft of drafts) {
    const insertedRows = await db.$queryRaw<Array<{ id: number }>>(Prisma.sql`
      INSERT INTO "AtTrainingBucket" (
        "orgId",
        "monthKey",
        "sourceWorkLogId",
        "workerId",
        "productionStage",
        "workDate",
        "factoryId",
        "laborInputSeconds",
        "attendanceCoverage",
        "createdBy",
        "createdAt",
        "updatedAt"
      )
      VALUES (
        ${orgId},
        ${draft.monthKey},
        ${draft.sourceWorkLogId},
        ${draft.workerId},
        ${draft.productionStage}::"ProductionStage",
        ${draft.workDate},
        ${draft.factoryId},
        ${draft.laborInputSeconds},
        ${draft.attendanceCoverage},
        ${actor},
        NOW(),
        NOW()
      )
      RETURNING "id"
    `);
    const bucketId = toPositiveIntOrNull(insertedRows[0]?.id);
    if (bucketId === null || draft.processRows.length === 0) continue;

    await db.$executeRaw(
      Prisma.sql`
        INSERT INTO "AtTrainingBucketProcess" (
          "orgId",
          "bucketId",
          "styleId",
          "styleProcessId",
          "assignmentPlanId",
          "sourceGroupKey",
          "quantity",
          "eventCount",
          "createdBy",
          "createdAt",
          "updatedAt"
        )
        VALUES ${Prisma.join(
          draft.processRows.map((processRow) => {
            const quantity = Math.max(1, Math.round(processRow.quantity));
            const eventCount = Math.max(1, roundToScale(processRow.eventCount, 4));
            const sourceGroupKey = String(processRow.sourceGroupKey || "").trim() || "legacy";
            return Prisma.sql`(
              ${orgId},
              ${bucketId},
              ${processRow.styleId},
              ${processRow.styleProcessId},
              ${processRow.assignmentPlanId},
              ${sourceGroupKey},
              ${quantity},
              ${eventCount},
              ${actor},
              NOW(),
              NOW()
            )`;
          })
        )}
      `
    );
  }
};

const syncAtTrainingBucketsForMonth = async ({
  orgId,
  trainingMonthKey,
  db = prisma,
}: {
  orgId: number;
  trainingMonthKey: string;
  db?: AtTrainingBucketStoreClient;
}) => {
  const normalizedTrainingMonthKey = normalizeMonthKey(trainingMonthKey);
  if (!normalizedTrainingMonthKey) {
    return {
      draftCount: 0,
      diagnostics: createAtTrainingSourceDiagnostics(null),
    };
  }
  const buildResult = await buildAtTrainingBucketDraftsFromRawSource({
    orgId,
    trainingMonthKey: normalizedTrainingMonthKey,
    db,
  });
  await replaceAtTrainingBucketsForMonth({
    orgId,
    trainingMonthKey: normalizedTrainingMonthKey,
    drafts: buildResult.drafts,
    db,
  });
  return {
    draftCount: buildResult.drafts.length,
    diagnostics: buildResult.diagnostics,
  };
};

const collectRawAtTrainingMonthKeysForOrg = async (orgId: number) => {
  const rows = await prisma.workLog.findMany({
    where: { orgId },
    select: { displayDate: true },
    orderBy: [{ displayDate: "asc" }, { id: "asc" }],
  });
  return Array.from(
    new Set(
      rows
        .map((row) => normalizeMonthKey(normalizeDateKey(row.displayDate).slice(0, 7)))
        .filter((monthKey) => monthKey !== "")
    )
  ).sort();
};

const collectStoredAtTrainingMonthKeysForOrg = async (orgId: number) => {
  const rows = await prisma.$queryRaw<Array<{ monthKey: string }>>(Prisma.sql`
    SELECT DISTINCT "monthKey"
    FROM "AtTrainingBucket"
    WHERE "orgId" = ${orgId}
    ORDER BY "monthKey" ASC
  `);
  return Array.from(
    new Set(
      rows
        .map((row: { monthKey: string }) => normalizeMonthKey(row.monthKey))
        .filter((monthKey: string) => monthKey !== "")
    )
  ).sort();
};

// Mirrors the staleness definition used by buildAtSyncStatusForOrg's
// stale_month_count (source WorkLog/WorkRecord/AttendanceEntry updated after
// the month's AtTrainingBucket rows were last written). Only returns months
// that already have bucket rows - fully missing months are handled by the
// caller via collectStoredAtTrainingMonthKeysForOrg/rawMonthKeys instead.
const collectStaleStoredAtTrainingMonthKeysForOrg = async ({
  orgId,
  maxMonthKey,
}: {
  orgId: number;
  maxMonthKey: string;
}) => {
  const rows = await prisma.$queryRaw<Array<{ month_key: string }>>(Prisma.sql`
    WITH work_log_months AS (
      SELECT
        LEFT(wl."workDate", 7) AS month_key,
        MAX(wl."updatedAt") AS latest_work_log_updated_at
      FROM "WorkLog" wl
      WHERE wl."orgId" = ${orgId}
        AND LEFT(wl."workDate", 7) <= ${maxMonthKey}
      GROUP BY LEFT(wl."workDate", 7)
    ),
    work_record_months AS (
      SELECT
        LEFT(wl."workDate", 7) AS month_key,
        MAX(GREATEST(wr."updatedAt", CASE WHEN ap."atTrainingExcluded" OR ap."completionAdjustmentHistory" @> '[{"source":"ORDER_ADMIN"}]'::jsonb THEN ap."updatedAt" END)) AS latest_work_record_updated_at
      FROM "WorkLog" wl
      JOIN "WorkRecord" wr ON wr."workLogId" = wl.id
      LEFT JOIN "AssignmentPlan" ap ON ap.id = wr."assignmentPlanId" AND ap."orgId" = wl."orgId"
      WHERE wl."orgId" = ${orgId}
        AND LEFT(wl."workDate", 7) <= ${maxMonthKey}
      GROUP BY LEFT(wl."workDate", 7)
    ),
    attendance_months AS (
      SELECT
        LEFT(a."workDate", 7) AS month_key,
        MAX(a."updatedAt") AS latest_attendance_updated_at
      FROM "AttendanceEntry" a
      WHERE a."orgId" = ${orgId}
        AND LEFT(a."workDate", 7) <= ${maxMonthKey}
      GROUP BY LEFT(a."workDate", 7)
    ),
    source_months AS (
      SELECT
        wlm.month_key,
        GREATEST(
          COALESCE(wlm.latest_work_log_updated_at, TIMESTAMPTZ 'epoch'),
          COALESCE(wrm.latest_work_record_updated_at, TIMESTAMPTZ 'epoch'),
          COALESCE(am.latest_attendance_updated_at, TIMESTAMPTZ 'epoch')
        ) AS latest_source_updated_at
      FROM work_log_months wlm
      LEFT JOIN work_record_months wrm ON wrm.month_key = wlm.month_key
      LEFT JOIN attendance_months am ON am.month_key = wlm.month_key
    ),
    bucket_months AS (
      SELECT
        b."monthKey" AS month_key,
        MAX(b."updatedAt") AS latest_bucket_updated_at
      FROM "AtTrainingBucket" b
      WHERE b."orgId" = ${orgId}
        AND b."monthKey" <= ${maxMonthKey}
      GROUP BY b."monthKey"
    )
    SELECT sm.month_key
    FROM source_months sm
    JOIN bucket_months bm ON bm.month_key = sm.month_key
    WHERE sm.latest_source_updated_at > bm.latest_bucket_updated_at
    ORDER BY sm.month_key ASC
  `);
  return Array.from(
    new Set(
      rows
        .map((row: { month_key: string }) => normalizeMonthKey(row.month_key))
        .filter((monthKey: string) => monthKey !== "")
    )
  ).sort();
};

const ensureHistoricalAtTrainingBucketsForOrg = async ({
  orgId,
  maxMonthKey,
  excludeMonthKeys = [],
}: {
  orgId: number;
  maxMonthKey: string;
  excludeMonthKeys?: string[];
}) => {
  const normalizedMaxMonthKey = normalizeMonthKey(maxMonthKey);
  if (!normalizedMaxMonthKey) return [] as string[];
  const [scopes, sourcePolicy] = await Promise.all([
    loadCompletedAtFactoryMonths(prisma,orgId,normalizedMaxMonthKey),
    prisma.systemSetting.findUnique({ where: { key: `AT_SOURCE_POLICY:${orgId}` } }),
  ]);
  const eligibleMonths = new Set(scopes.map(scope => scope.monthKey));
  const rebuildForPolicy = (sourcePolicy?.value as any)?.version !== AT_SOURCE_POLICY_VERSION ||
    (sourcePolicy?.value as any)?.sourceSignature !== atSourceSignature(scopes);

  const [rawMonthKeys, storedMonthKeys, staleStoredMonthKeys] = await Promise.all([
    collectRawAtTrainingMonthKeysForOrg(orgId),
    collectStoredAtTrainingMonthKeysForOrg(orgId),
    collectStaleStoredAtTrainingMonthKeysForOrg({
      orgId,
      maxMonthKey: normalizedMaxMonthKey,
    }),
  ]);
  const storedMonthKeySet = new Set(storedMonthKeys);
  const excludeMonthKeySet = new Set(
    ensureArray(excludeMonthKeys)
      .map((monthKey) => normalizeMonthKey(monthKey))
      .filter((monthKey) => monthKey !== "")
  );
  const missingMonthKeys = rawMonthKeys.filter(
    (monthKey) =>
      monthKey <= normalizedMaxMonthKey &&
      (!storedMonthKeySet.has(monthKey) || rebuildForPolicy) &&
      !excludeMonthKeySet.has(monthKey)
  );
  // A month can already have AtTrainingBucket rows yet still be stale if its
  // source WorkLog/WorkRecord/AttendanceEntry data was corrected/added after
  // the bucket was last built. buildAtSyncStatusForOrg's needsUpdate check
  // treats this the same as a fully missing month, so resync must too -
  // otherwise the AT sync button stays perpetually enabled even after a
  // successful run because the target month is fresh but an older month
  // never gets rebuilt.
  const staleMonthKeys = staleStoredMonthKeys.filter(
    (monthKey) => !excludeMonthKeySet.has(monthKey)
  );
  const monthKeysToResync = Array.from(
    new Set([...missingMonthKeys, ...staleMonthKeys])
  ).filter(monthKey => eligibleMonths.has(monthKey)).sort();

  for (const monthKey of monthKeysToResync) {
    await prisma.$transaction(
      async (tx) => {
        await syncAtTrainingBucketsForMonth({
          orgId,
          trainingMonthKey: monthKey,
          db: tx,
        });
      },
      { timeout: 120000 }
    );
  }

  return monthKeysToResync;
};

const loadAtTrainingDataFromBuckets = async ({
  orgId,
  upToMonthKey,
}: {
  orgId: number;
  upToMonthKey: string;
}) => {
  const normalizedUpToMonthKey = normalizeMonthKey(upToMonthKey);
  if (!normalizedUpToMonthKey) {
    return {
      trainingDayBuckets: [] as AtTrainingDayBucket[],
      metricTrainingQualityByMetricKey: new Map<string, AtTrainingMetricQuality>(),
      styleProcessRowsById: new Map<number, any>(),
    };
  }

  type StoredAtTrainingBucketRow = {
    id: number;
    workDate: string;
    workerId: number;
    productionStage: ProductionStageValue;
    laborInputSeconds: number;
    attendanceCoverage: number | null;
  };
  type StoredAtTrainingBucketProcessRow = {
    bucketId: number;
    styleProcessId: number;
    assignmentPlanId: number | null;
    sourceGroupKey: string | null;
    quantity: number;
    eventCount: number | null;
  };

  const scopes = await loadCompletedAtFactoryMonths(prisma, orgId, normalizedUpToMonthKey);
  const bucketRows = await prisma.$queryRaw<StoredAtTrainingBucketRow[]>(Prisma.sql`
    SELECT
      "id",
      "workDate",
      "workerId",
      "productionStage",
      "laborInputSeconds",
      "attendanceCoverage"
    FROM "AtTrainingBucket"
    WHERE "orgId" = ${orgId} AND "monthKey" <= ${normalizedUpToMonthKey} AND ${completedAtBucketSql(scopes)}
      AND NOT EXISTS (
        SELECT 1 FROM "AtTrainingBucketProcess" bp
        JOIN "AssignmentPlan" ap ON ap.id=bp."assignmentPlanId" AND ap."orgId"=bp."orgId"
        WHERE bp."bucketId"="AtTrainingBucket".id AND bp."orgId"="AtTrainingBucket"."orgId"
          AND ap."atTrainingExcluded"
      )
    ORDER BY "workDate" ASC, "id" ASC
  `);
  if (bucketRows.length === 0) {
    return {
      trainingDayBuckets: [] as AtTrainingDayBucket[],
      metricTrainingQualityByMetricKey: new Map<string, AtTrainingMetricQuality>(),
      styleProcessRowsById: new Map<number, any>(),
    };
  }

  const bucketIds = bucketRows
    .map((bucketRow: StoredAtTrainingBucketRow) => toPositiveIntOrNull(bucketRow.id))
    .filter((bucketId): bucketId is number => bucketId !== null);
  const bucketProcessRows =
    bucketIds.length > 0
      ? await prisma.$queryRaw<StoredAtTrainingBucketProcessRow[]>(Prisma.sql`
          SELECT
            "bucketId",
            "styleProcessId",
            "assignmentPlanId",
            "sourceGroupKey",
            "quantity",
            "eventCount"
          FROM "AtTrainingBucketProcess" process
          WHERE process."orgId" = ${orgId}
            AND process."bucketId" IN (${Prisma.join(bucketIds)})
          ORDER BY process."bucketId" ASC, process."styleProcessId" ASC, process."sourceGroupKey" ASC
        `)
      : [];
  const bucketProcessRowsByBucketId = bucketProcessRows.reduce((map, row) => {
    const bucketId = toPositiveIntOrNull(row?.bucketId);
    if (bucketId === null) return map;
    const current = map.get(bucketId) || [];
    current.push(row);
    map.set(bucketId, current);
    return map;
  }, new Map<number, StoredAtTrainingBucketProcessRow[]>());

  const styleProcessIds = Array.from(
    new Set(
      bucketProcessRows
        .map((row: StoredAtTrainingBucketProcessRow) =>
          toPositiveIntOrNull(row?.styleProcessId)
        )
        .filter((styleProcessId): styleProcessId is number => styleProcessId !== null)
    )
  );
  const styleProcessRows =
    styleProcessIds.length > 0
      ? await prisma.styleProcess.findMany({
          where: {
            orgId,
            id: { in: styleProcessIds },
            // AT (re)training candidate selection - a deactivated process
            // will never get new work records, so excluding it here stops
            // it from being retrained while leaving its last valid atParams
            // and all historical AtTrainingBucket/observation rows intact.
            isActive: true,
          },
          select: {
            id: true,
            styleId: true,
            productionStage: true,
            timesPerPiece: true,
            ptSeconds: true,
            atParams: true,
            style: {
              select: {
                id: true,
                orgId: true,
                customerOrgId: true,
                timeBucketSetVersionId: true,
                timeBucketSetVersion: {
                  select: {
                    entries: {
                      orderBy: { bucketQuantity: "asc" },
                      select: { id: true, bucketQuantity: true },
                    },
                  },
                },
              },
            },
            standards: {
              select: {
                bucketStSeconds: true,
                quantityBucketEntryId: true,
                quantityBucketSetVersionId: true,
                quantityBucketEntry: { select: { id: true, bucketQuantity: true } },
              },
            },
          },
        })
      : [];
  if (styleProcessRows.length > 0) {
    const styleRows = Array.from(
      new Map(
        styleProcessRows.map((row: any) => [Number(row.style.id), row.style])
      ).values()
    );
    const contextByStyleId = await loadRelationshipTimeBucketContextByStyleId({
      manufacturerOrgId: orgId,
      styles: styleRows,
    });
    styleProcessRows.forEach((row: any) => {
      row.style = applyRelationshipTimeBucketContexts({
        styles: [row.style],
        contextByStyleId,
      })[0];
    });
  }
  const styleProcessRowsById = new Map(
    styleProcessRows.map((row) => [Number(row.id), row])
  );

  const trainingDayBuckets: AtTrainingDayBucket[] = [];
  const metricTrainingQualityByMetricKey = new Map<
    string,
    AtTrainingMetricQuality
  >();

  bucketRows.forEach((bucketRow: StoredAtTrainingBucketRow, bucketOrder: number) => {
    const laborInputSeconds = toNumberOrNull(bucketRow.laborInputSeconds);
    if (laborInputSeconds === null || laborInputSeconds <= 0) return;
    const attendanceCoverage = toNumberOrNull(bucketRow.attendanceCoverage);
    const dayProcessRows: AtTrainingDayProcessRow[] = [];

    ensureArray(bucketProcessRowsByBucketId.get(Number(bucketRow.id))).forEach((processRow) => {
      const styleProcessId = toPositiveIntOrNull(processRow?.styleProcessId);
      const quantity = Number(processRow?.quantity) || 0;
      const eventCount = Number(processRow?.eventCount ?? 1) || 1;
      if (styleProcessId === null || quantity <= 0) return;
      const styleProcessRow = styleProcessRowsById.get(styleProcessId);
      if (!styleProcessRow) return;
      if (
        normalizeProductionStage(styleProcessRow.productionStage) !==
        normalizeProductionStage(bucketRow.productionStage)
      ) {
        return;
      }

      const metricKey = toAtTrainingStyleProcessMetricKey(styleProcessId);
      const sourceGroupKey =
        resolveOptionalString(processRow?.sourceGroupKey, null) ||
        toAtTrainingSourceGroupKey({
          assignmentPlanId: processRow?.assignmentPlanId,
          styleProcessId,
        });
      dayProcessRows.push({
        metricKey,
        quantity,
        eventCount: Math.max(1, roundToScale(eventCount, 4)),
        sourceGroupKey,
        assignmentPlanId: toPositiveIntOrNull(processRow?.assignmentPlanId),
        attendanceCoverage,
      });

      const qualityCurrent = metricTrainingQualityByMetricKey.get(metricKey) || {
        totalQuantity: 0,
        weightedCoverageQuantity: 0,
        observationCount: 0,
      };
      qualityCurrent.totalQuantity += quantity;
      if (attendanceCoverage !== null) {
        qualityCurrent.weightedCoverageQuantity += quantity * attendanceCoverage;
      }
      qualityCurrent.observationCount += 1;
      metricTrainingQualityByMetricKey.set(metricKey, qualityCurrent);

    });

    if (dayProcessRows.length === 0) return;
    trainingDayBuckets.push({
      dayKey: `${bucketRow.workDate}#${bucketRow.id}`,
      order: bucketOrder,
      workerId: toPositiveIntOrNull((bucketRow as any).workerId),
      productionStage: normalizeProductionStage(bucketRow.productionStage),
      laborInputSeconds: Math.max(1, Math.round(laborInputSeconds)),
      processRows: dayProcessRows,
    });
  });

  return {
    trainingDayBuckets,
    metricTrainingQualityByMetricKey,
    styleProcessRowsById,
  };
};

const buildAtTrainingInitialSeedFromSt = ({
  trainingDayBuckets,
  styleProcessRowsById,
}: {
  trainingDayBuckets: AtTrainingDayBucket[];
  styleProcessRowsById: Map<number, any>;
}) => {
  const styleProcessRowByMetricKey = new Map<string, any>();
  styleProcessRowsById.forEach((processRow, styleProcessId) => {
    const normalizedStyleProcessId = toPositiveIntOrNull(styleProcessId);
    if (normalizedStyleProcessId === null) return;
    styleProcessRowByMetricKey.set(
      toAtTrainingStyleProcessMetricKey(normalizedStyleProcessId),
      processRow
    );
  });

  const metricKeysFromTraining = new Set<string>();
  const weightedSeedStatsByMetricKey = new Map<
    string,
    { weightedStSeconds: number; totalQuantity: number; observationCount: number }
  >();
  const missingSeedSamples: Array<Record<string, any>> = [];
  const pushMissingSeedSample = (sample: Record<string, any>) => {
    if (missingSeedSamples.length >= 30) return;
    missingSeedSamples.push(sample);
  };

  ensureArray(trainingDayBuckets).forEach((dayBucket) => {
    ensureArray(dayBucket?.processRows).forEach((processRow) => {
      const metricKey = String(processRow?.metricKey || "").trim();
      const quantity = Number(processRow?.quantity) || 0;
      if (!metricKey || quantity <= 0) return;
      metricKeysFromTraining.add(metricKey);

      const styleProcessRow = styleProcessRowByMetricKey.get(metricKey) ?? null;
      if (!styleProcessRow) {
        pushMissingSeedSample({
          reason: "STYLE_PROCESS_ROW_NOT_FOUND",
          metricKey,
          dayKey: resolveOptionalString((dayBucket as any)?.dayKey, null),
          quantity,
        });
        return;
      }

      const bucketQuantity = resolveStBucketQuantityFromValues(
        quantity,
        ensureArray(styleProcessRow?.style?.timeBucketSetVersion?.entries).map(
          (entry) => entry.bucketQuantity
        )
      );
      if (bucketQuantity === null) {
        pushMissingSeedSample({
          reason: "ST_BUCKET_QUANTITY_NOT_RESOLVED",
          metricKey,
          styleProcessId: toPositiveIntOrNull(styleProcessRow?.id),
          dayKey: resolveOptionalString((dayBucket as any)?.dayKey, null),
          quantity,
        });
        return;
      }

      const bucketEntry = ensureArray(
        styleProcessRow?.style?.timeBucketSetVersion?.entries
      ).find((entry) => entry.bucketQuantity === bucketQuantity);
      const bucketStSeconds = resolveStyleProcessBucketStSecondsByEntryId(
        styleProcessRow,
        toPositiveInt(bucketEntry?.id, 0),
        toPositiveInt(styleProcessRow?.style?.timeBucketSetVersionId, 0)
      );
      if (bucketStSeconds === null || bucketStSeconds <= 0) {
        pushMissingSeedSample({
          reason: "ST_BUCKET_SECONDS_NOT_FOUND",
          metricKey,
          styleProcessId: toPositiveIntOrNull(styleProcessRow?.id),
          dayKey: resolveOptionalString((dayBucket as any)?.dayKey, null),
          quantity,
          bucketQuantity,
          availableBucketQuantities: ensureArray(styleProcessRow?.standards)
            .filter(
              (standard) =>
                standard?.quantityBucketSetVersionId ===
                styleProcessRow?.style?.timeBucketSetVersionId
            )
            .map((standard) =>
              toPositiveIntOrNull(standard?.quantityBucketEntry?.bucketQuantity)
            )
            .filter((value): value is number => value !== null),
        });
        return;
      }

      const current = weightedSeedStatsByMetricKey.get(metricKey) || {
        weightedStSeconds: 0,
        totalQuantity: 0,
        observationCount: 0,
      };
      current.weightedStSeconds += bucketStSeconds * quantity;
      current.totalQuantity += quantity;
      current.observationCount += 1;
      weightedSeedStatsByMetricKey.set(metricKey, current);
    });
  });

  const initialPerPieceByMetricKey = new Map<string, number>();
  weightedSeedStatsByMetricKey.forEach((stats, metricKey) => {
    if (stats.totalQuantity <= 0) return;
    const seedSeconds = roundToScale(stats.weightedStSeconds / stats.totalQuantity, 4);
    if (!Number.isFinite(seedSeconds) || seedSeconds <= 0) return;
    initialPerPieceByMetricKey.set(metricKey, seedSeconds);
  });

  const missingSeedMetricKeys = Array.from(metricKeysFromTraining.values()).filter(
    (metricKey) => !initialPerPieceByMetricKey.has(metricKey)
  );

  return {
    initialPerPieceByMetricKey,
    seedMetricCountFromSt: initialPerPieceByMetricKey.size,
    missingSeedMetricCount: missingSeedMetricKeys.length,
    missingSeedSamples,
  };
};

const clearStyleProcessAtObservations = async (orgId: number) => {
  const deleted = await prisma.$executeRaw(Prisma.sql`
    DELETE FROM "StyleProcessAtObservation"
    WHERE "orgId" = ${orgId} AND "modelVersion" = ${AT_V2_MODEL_VERSION}
  `);
  return Number(deleted || 0);
};

const replaceStyleProcessAtObservations = async ({
  orgId,
  trainingMonthKey,
  observations,
}: {
  orgId: number;
  trainingMonthKey: string;
  observations: Array<{
    dayKey: string;
    workerId: number | null;
    productionStage: string;
    metricKey: string;
    assignmentPlanId: number | null;
    quantity: number;
    eventCount: number;
    laborInputSeconds: number;
    sourceLaborInputSeconds: number;
    allocatableLaborInputSeconds: number;
    unexplainedLaborInputSeconds: number;
    attendanceCoverage: number | null;
    singleProcessDay: boolean;
  }>;
}) => {
  type ObservationAggregate = {
    styleProcessId: number;
    productionStage: ProductionStageValue;
    assignmentPlanId: number;
    quantity: number;
    laborInputSeconds: number;
    sourceLaborInputSeconds: number;
    unexplainedLaborInputSeconds: number;
    workerIds: Set<number>;
    eventCountMax: number;
    eventCountWeightedTotal: number;
    eventCountWeight: number;
    attendanceWeightedSeconds: number;
    attendanceWeightSeconds: number;
    singleProcessLaborSeconds: number;
    periodStartDate: string;
    periodEndDate: string;
  };
  const aggregates = new Map<string, ObservationAggregate>();
  observations.forEach((observation) => {
    const styleProcessId = toPositiveIntOrNull(
      String(observation.metricKey || "").replace(/^STYLE_PROCESS:/, "")
    );
    const assignmentPlanId = toPositiveIntOrNull(observation.assignmentPlanId);
    const quantity = Number(observation.quantity);
    const laborInputSeconds = Number(observation.laborInputSeconds);
    const productionStage = normalizeProductionStage(observation.productionStage);
    const eventCount = Number(observation.eventCount);
    const workDate = normalizeDateKey(String(observation.dayKey || "").split("#")[0]);
    if (
      styleProcessId === null ||
      assignmentPlanId === null ||
      !Number.isFinite(quantity) ||
      quantity <= 0 ||
      !Number.isFinite(laborInputSeconds) ||
      laborInputSeconds <= 0 ||
      !workDate
    ) {
      return;
    }
    const key = `${styleProcessId}:${assignmentPlanId}`;
    const current = aggregates.get(key) || {
      styleProcessId,
      productionStage,
      assignmentPlanId,
      quantity: 0,
      laborInputSeconds: 0,
      sourceLaborInputSeconds: 0,
      unexplainedLaborInputSeconds: 0,
      workerIds: new Set<number>(),
      eventCountMax: 0,
      eventCountWeightedTotal: 0,
      eventCountWeight: 0,
      attendanceWeightedSeconds: 0,
      attendanceWeightSeconds: 0,
      singleProcessLaborSeconds: 0,
      periodStartDate: workDate,
      periodEndDate: workDate,
    };
    current.quantity += quantity;
    current.laborInputSeconds += laborInputSeconds;
    current.sourceLaborInputSeconds += Math.max(
      0,
      Number(observation.sourceLaborInputSeconds) || 0
    );
    current.unexplainedLaborInputSeconds += Math.max(
      0,
      Number(observation.unexplainedLaborInputSeconds) || 0
    );
    const attendanceCoverage = toNumberOrNull(observation.attendanceCoverage);
    if (attendanceCoverage !== null) {
      current.attendanceWeightedSeconds +=
        Math.min(1, Math.max(0, attendanceCoverage)) * laborInputSeconds;
      current.attendanceWeightSeconds += laborInputSeconds;
    }
    if (observation.singleProcessDay === true) {
      current.singleProcessLaborSeconds += laborInputSeconds;
    }
    const workerId = toPositiveIntOrNull(observation.workerId);
    if (workerId !== null) current.workerIds.add(workerId);
    if (Number.isFinite(eventCount) && eventCount > 0) {
      current.eventCountMax = Math.max(current.eventCountMax, eventCount);
      current.eventCountWeightedTotal += eventCount * quantity;
      current.eventCountWeight += quantity;
    }
    current.periodStartDate =
      workDate < current.periodStartDate ? workDate : current.periodStartDate;
    current.periodEndDate =
      workDate > current.periodEndDate ? workDate : current.periodEndDate;
    aggregates.set(key, current);
  });

  const rows = Array.from(aggregates.values()).filter(
    (row) => row.quantity > 0 && row.laborInputSeconds > 0
  );
  await prisma.$transaction(
    async (tx) => {
      await tx.$executeRaw(Prisma.sql`
      DELETE FROM "StyleProcessAtObservation"
      WHERE "orgId" = ${orgId} AND "modelVersion" = ${AT_V2_MODEL_VERSION}
      `);
      for (const row of rows) {
        const perPieceObservedSeconds = roundToScale(
          row.laborInputSeconds / row.quantity,
          4
        );
        const eventCountWeighted =
          row.eventCountWeight > 0
            ? roundToScale(
                row.eventCountWeightedTotal / row.eventCountWeight,
                4
              )
            : 0;
        const attendanceCoverage =
          row.attendanceWeightSeconds > 0
            ? roundToScale(
                row.attendanceWeightedSeconds / row.attendanceWeightSeconds,
                4
              )
            : null;
        const singleProcessLaborShare = roundToScale(
          Math.min(1, row.singleProcessLaborSeconds / row.laborInputSeconds),
          4
        );
        await tx.$executeRaw(Prisma.sql`
        INSERT INTO "StyleProcessAtObservation" (
          "orgId",
          "styleProcessId",
          "productionStage",
          "assignmentPlanId",
          "quantity",
          "allocatedLaborInputSeconds",
          "sourceLaborInputSeconds",
          "unexplainedLaborInputSeconds",
          "perPieceObservedSeconds",
          "workerCount",
          "eventCountMax",
          "eventCountWeighted",
          "attendanceCoverage",
          "singleProcessLaborShare",
          "observationPeriodStartDate",
          "observationPeriodEndDate",
          "modelVersion",
          "trainedPeriod",
          "computedAt",
          "createdAt",
          "createdBy",
          "updatedAt"
        ) VALUES (
          ${orgId},
          ${row.styleProcessId},
          ${row.productionStage}::"ProductionStage",
          ${row.assignmentPlanId},
          ${Math.round(row.quantity)},
          ${row.laborInputSeconds},
          ${row.sourceLaborInputSeconds},
          ${row.unexplainedLaborInputSeconds},
          ${perPieceObservedSeconds},
          ${row.workerIds.size},
          ${row.eventCountMax},
          ${eventCountWeighted},
          ${attendanceCoverage},
          ${singleProcessLaborShare},
          ${row.periodStartDate},
          ${row.periodEndDate},
          ${AT_V2_MODEL_VERSION},
          ${trainingMonthKey},
          NOW(),
          NOW(),
          'SYSTEM:AT_V5_WORKER_PERIOD',
          NOW()
        )
        `);
      }
    },
    { timeout: 120000 }
  );
  return { observationCount: rows.length };
};


const applyAtTrainingResultsToStyleProcesses = async ({
  orgId,
  trainingMonthKey,
  fittedParamsByMetric,
  metricTrainingQualityByMetricKey,
  styleProcessRowsById,
}: {
  orgId: number;
  trainingMonthKey: string;
  fittedParamsByMetric: Map<string, AtFittedParams>;
  metricTrainingQualityByMetricKey: Map<string, AtTrainingMetricQuality>;
  styleProcessRowsById: Map<number, any>;
}) => {
  // A stage-aware run may intentionally reject mixed-stage periods. Preserve
  // the last usable AT for processes without a valid v4 observation instead of
  // erasing it merely because the stricter run excluded contaminated input.
  const staleCleanup = { clearedProcesses: 0, clearedStyleIds: [] as number[] };
  let updatedProcesses = 0;
  let clampAdjustedProcesses = 0;
  const changedStyleIds = new Set<number>(staleCleanup.clearedStyleIds);

  for (const processRow of styleProcessRowsById.values()) {
    const styleProcessId = toPositiveIntOrNull(processRow?.id);
    const styleId = toPositiveIntOrNull(processRow?.styleId);
    if (styleProcessId === null || styleId === null) continue;

    const metricKey = toAtTrainingStyleProcessMetricKey(styleProcessId);
    const fittedRaw = fittedParamsByMetric.get(metricKey);
    if (!fittedRaw) continue;

    const currentAtParams = toStyleAtParams((processRow as any).atParams);
    const qualityStats = metricTrainingQualityByMetricKey.get(metricKey) || null;
    const nextAttendanceCoverage =
      qualityStats && qualityStats.totalQuantity > 0
        ? roundToScale(
            Math.min(
              1,
              Math.max(
                0,
                qualityStats.weightedCoverageQuantity / qualityStats.totalQuantity
              )
            ),
            4
          )
        : null;
    const nextAttendanceFallbackShare =
      nextAttendanceCoverage == null
        ? null
        : roundToScale(Math.max(0, 1 - nextAttendanceCoverage), 4);
    const nextObservationCount =
      qualityStats && qualityStats.observationCount > 0
        ? Math.trunc(qualityStats.observationCount)
        : null;
    const clampedA = clampAtSlopeByMonthlyChange(fittedRaw.a, currentAtParams, {
      observationCount: nextObservationCount,
    });
    const fitted =
      clampedA !== fittedRaw.a ? { ...fittedRaw, a: clampedA } : fittedRaw;
    if (clampedA !== fittedRaw.a) {
      clampAdjustedProcesses += 1;
    }

    const hasAtParamDelta =
      currentAtParams === null ||
      currentAtParams.a !== fitted.a ||
      currentAtParams.b !== fitted.b;
    const hasQualityDelta =
      (currentAtParams?.attendanceCoverage ?? null) !==
        (nextAttendanceCoverage ?? null) ||
      (currentAtParams?.attendanceFallbackShare ?? null) !==
        (nextAttendanceFallbackShare ?? null) ||
      (currentAtParams?.observationCount ?? null) !==
        (nextObservationCount ?? null);
    const hasTrainingPeriodDelta =
      currentAtParams?.trainedPeriod !== trainingMonthKey;
    const hasFitMetadataDelta =
      (currentAtParams?.fitStatus ?? null) !== (fitted.fitStatus ?? null) ||
      (currentAtParams?.isProvisional ?? false) !== fitted.isProvisional ||
      (currentAtParams?.fallbackReason ?? null) !==
        (fitted.fallbackReason ?? null) ||
      (currentAtParams?.weightedPointCount ?? null) !==
        (fitted.weightedPointCount ?? null) ||
      (currentAtParams?.distinctQuantityCount ?? null) !==
        (fitted.distinctQuantityCount ?? null) ||
      (currentAtParams?.distinctEventCount ?? null) !==
        (fitted.distinctEventCount ?? null) ||
      (currentAtParams?.distinctSourceGroupCount ?? null) !==
        (fitted.distinctSourceGroupCount ?? null) ||
      (currentAtParams?.minQuantity ?? null) !== (fitted.minQuantity ?? null) ||
      (currentAtParams?.maxQuantity ?? null) !== (fitted.maxQuantity ?? null) ||
      (currentAtParams?.minEventCount ?? null) !==
        (fitted.minEventCount ?? null) ||
      (currentAtParams?.maxEventCount ?? null) !==
        (fitted.maxEventCount ?? null) ||
      JSON.stringify(currentAtParams?.quantitySamples ?? []) !==
        JSON.stringify(fitted.quantitySamples ?? []) ||
      JSON.stringify(currentAtParams?.eventCountSamples ?? []) !==
        JSON.stringify(fitted.eventCountSamples ?? []);
    const shouldRefreshAtParams =
      currentAtParams === null ||
      hasAtParamDelta ||
      hasQualityDelta ||
      hasTrainingPeriodDelta ||
      hasFitMetadataDelta;
    const nextAtParams = shouldRefreshAtParams
      ? {
          a: fitted.a,
          b: fitted.b,
          version:
            currentAtParams === null
              ? 1
              : currentAtParams.version + (hasAtParamDelta ? 1 : 0),
          updatedAt: new Date().toISOString(),
          trainedPeriod: trainingMonthKey,
          attendanceCoverage: nextAttendanceCoverage,
          attendanceFallbackShare: nextAttendanceFallbackShare,
          observationCount: nextObservationCount,
          fitStatus: fitted.fitStatus,
          isProvisional: fitted.isProvisional,
          fallbackReason: fitted.fallbackReason,
          weightedPointCount: fitted.weightedPointCount,
          distinctQuantityCount: fitted.distinctQuantityCount,
          distinctEventCount: fitted.distinctEventCount,
          distinctSourceGroupCount: fitted.distinctSourceGroupCount,
          minQuantity: fitted.minQuantity,
          maxQuantity: fitted.maxQuantity,
          minEventCount: fitted.minEventCount,
          maxEventCount: fitted.maxEventCount,
          quantitySamples: fitted.quantitySamples,
          eventCountSamples: fitted.eventCountSamples,
        }
      : currentAtParams;
    const atParamsChanged = !isSameStyleAtParams(currentAtParams, nextAtParams);
    if (!atParamsChanged) continue;

    updatedProcesses += 1;
    changedStyleIds.add(styleId);
    await prisma.styleProcess.update({
      where: { id: styleProcessId },
      data: {
        atParams: nextAtParams,
      },
    });
  }

  return {
    updatedStyles: changedStyleIds.size,
    updatedProcesses,
    clearedProcesses: staleCleanup.clearedProcesses,
    clampAdjustedProcesses,
  };
};

export const syncStyleProcessActualTimesFromWorkRecords = async (
  orgId: number,
  options: AtSyncRunOptions = {}
) => {
  const trainingMonthKey = resolveAtSyncTrainingMonthKey(options);
  const sourceSignature = atSourceSignature(await loadCompletedAtFactoryMonths(prisma,orgId,trainingMonthKey));
  const includeDebugDiagnostics = options.debug === true;
  const startedAt = Date.now();
  const finish = (
    updatedStyles: number,
    updatedProcesses: number,
    reason = "done",
    diagnostics: Record<string, any> | null = null
  ) => {
    console.log(
      `[AT sync] marker=${AT_SYNC_RUNTIME_MARKER} orgId=${orgId} month=${trainingMonthKey} updatedStyles=${updatedStyles} updatedProcesses=${updatedProcesses} reason=${reason} durationMs=${Date.now() - startedAt}`
    );
    if (includeDebugDiagnostics && diagnostics) {
      console.log("[AT sync] diagnostics summary", diagnostics);
      if (Array.isArray(diagnostics?.source?.sampleExcludedRecords)) {
        console.log(
          "[AT sync] excluded record samples",
          diagnostics.source.sampleExcludedRecords
        );
      }
      if (Array.isArray(diagnostics?.missingInitialSeedSamples)) {
        console.log(
          "[AT sync] missing initial ST seed samples",
          diagnostics.missingInitialSeedSamples
        );
      }
      if (Array.isArray(diagnostics?.fitting?.metricSamples)) {
        console.log(
          "[AT sync] fitting metric samples",
          diagnostics.fitting.metricSamples
        );
      }
    }
    return diagnostics
      ? { updatedStyles, updatedProcesses, reason, diagnostics }
      : { updatedStyles, updatedProcesses, reason };
  };
  const finishWithoutFittedMetrics = async (
    reason: string,
    diagnostics: Record<string, any> | null
  ) => {
    const clearedAtV2Observations = await clearStyleProcessAtObservations(orgId);
    await prisma.systemSetting.upsert({ where: { key: `AT_SOURCE_POLICY:${orgId}` },
      create: { key: `AT_SOURCE_POLICY:${orgId}`, value: { version: AT_SOURCE_POLICY_VERSION, sourceSignature, reason } },
      update: { value: { version: AT_SOURCE_POLICY_VERSION, sourceSignature, reason } } });
    const staleCleanup = { clearedProcesses: 0, clearedStyleIds: [] as number[] };
    const nextDiagnostics =
      diagnostics === null
        ? null
        : {
            ...diagnostics,
            clearedUnfittedProcesses: staleCleanup.clearedProcesses,
            clearedAtV2Observations,
          };
    return finish(
      staleCleanup.clearedStyleIds.length,
      staleCleanup.clearedProcesses,
      reason,
      nextDiagnostics
    );
  };
  console.log(
    `[AT sync] marker=${AT_SYNC_RUNTIME_MARKER} start orgId=${orgId} month=${trainingMonthKey}`
  );
  if (sourceSignature === '[]') return finishWithoutFittedMetrics('no_completed_factory_months',null);
  {
    const backfilledMonthKeys = await ensureHistoricalAtTrainingBucketsForOrg({
      orgId,
      maxMonthKey: trainingMonthKey,
      excludeMonthKeys: [trainingMonthKey],
    });
    if (backfilledMonthKeys.length > 0) {
      console.log(
        `[AT sync] orgId=${orgId} month=${trainingMonthKey} backfilledMonths=${backfilledMonthKeys.join(",")}`
      );
    }

    let stylesForStorageSync = await prisma.style.findMany({
      where: {
        orgId: orgId,
      },
      select: {
        id: true,
        customerOrgId: true, orgId: true,
        processes: true,
        timeBucketSetVersionId: true,
        timeBucketSetVersion: {
          select: {
            entries: {
              orderBy: { bucketQuantity: "asc" },
              select: { id: true, bucketQuantity: true },
            },
          },
        },
      },
    });
    if (stylesForStorageSync.length > 0) {
      stylesForStorageSync = applyRelationshipTimeBucketContexts({
        styles: stylesForStorageSync,
        contextByStyleId: await loadRelationshipTimeBucketContextByStyleId({
          manufacturerOrgId: orgId,
          styles: stylesForStorageSync,
        }),
      });
      await ensureStyleProcessStorageForStyles(stylesForStorageSync, {
        processOrgId: orgId,
      });
    }

    const bucketSyncResult = await prisma.$transaction(
      async (tx) => {
        return syncAtTrainingBucketsForMonth({
          orgId,
          trainingMonthKey,
          db: tx,
        });
      },
      { timeout: 120000 }
    );

    const bucketTrainingData = await loadAtTrainingDataFromBuckets({
      orgId,
      upToMonthKey: trainingMonthKey,
    });
    const diagnosticsSummary = includeDebugDiagnostics
      ? {
          trainingMonthKey,
          backfilledMonthKeys,
          source: bucketSyncResult.diagnostics,
          bucketDraftCount: Number(bucketSyncResult?.draftCount || 0),
          trainingDayBucketCount: bucketTrainingData.trainingDayBuckets.length,
          trainingMetricCount:
            bucketTrainingData.metricTrainingQualityByMetricKey.size,
          styleProcessCandidateCount:
            bucketTrainingData.styleProcessRowsById.size,
        }
      : null;
    if (bucketTrainingData.trainingDayBuckets.length === 0) {
      return finishWithoutFittedMetrics(
        "no_metric_observations",
        diagnosticsSummary
      );
    }

    const initialSeedResult = buildAtTrainingInitialSeedFromSt({
      trainingDayBuckets: bucketTrainingData.trainingDayBuckets,
      styleProcessRowsById: bucketTrainingData.styleProcessRowsById,
    });
    const seededDiagnosticsSummary =
      diagnosticsSummary === null
        ? null
        : {
            ...diagnosticsSummary,
            initialSeedMetricCount: initialSeedResult.initialPerPieceByMetricKey.size,
            initialSeedMetricCountFromSt: initialSeedResult.seedMetricCountFromSt,
            missingInitialSeedMetricCount: initialSeedResult.missingSeedMetricCount,
            missingInitialSeedSamples: initialSeedResult.missingSeedSamples,
          };
    if (initialSeedResult.initialPerPieceByMetricKey.size === 0) {
      return finishWithoutFittedMetrics(
        "no_initial_st_seeds",
        seededDiagnosticsSummary
      );
    }

    const fittingResult = fitAtParamsWithProportionalAllocation(
      bucketTrainingData.trainingDayBuckets,
      { initialPerPieceByMetricKey: initialSeedResult.initialPerPieceByMetricKey }
    );
    const fittedParamsByMetric = fittingResult.paramsByMetric;
    const atV2Result = await replaceStyleProcessAtObservations({
      orgId,
      trainingMonthKey,
      observations: fittingResult.allocatedObservations,
    });
    const fittedDiagnosticsSummary =
      seededDiagnosticsSummary === null
        ? null
        : {
            ...seededDiagnosticsSummary,
            fitting: fittingResult.diagnostics,
            atV2ObservationCount: atV2Result.observationCount,
          };
    if (fittedParamsByMetric.size === 0) {
      return finishWithoutFittedMetrics(
        "no_fitted_metrics",
        fittedDiagnosticsSummary
      );
    }
    console.log(
      `[AT sync] orgId=${orgId} month=${trainingMonthKey} metrics=${fittedParamsByMetric.size} dayBuckets=${bucketTrainingData.trainingDayBuckets.length} iterations=${fittingResult.iterationCount} converged=${fittingResult.converged}`
    );

    const applyResult = await applyAtTrainingResultsToStyleProcesses({
      orgId,
      trainingMonthKey,
      fittedParamsByMetric,
      metricTrainingQualityByMetricKey:
        bucketTrainingData.metricTrainingQualityByMetricKey,
      styleProcessRowsById: bucketTrainingData.styleProcessRowsById,
    });
    if (applyResult.clampAdjustedProcesses > 0) {
      console.log(
        `[AT sync] orgId=${orgId} month=${trainingMonthKey} clampAdjustedProcesses=${applyResult.clampAdjustedProcesses} clampRatio=${AT_MONTHLY_A_CLAMP_RATIO}`
      );
    }
    const nextDiagnosticsSummary =
      fittedDiagnosticsSummary === null
        ? null
        : {
            ...fittedDiagnosticsSummary,
            fittedMetricCount: fittedParamsByMetric.size,
            fittingIterationCount: fittingResult.iterationCount,
            fittingConverged: fittingResult.converged,
            atV2ObservationCount: atV2Result.observationCount,
            clearedUnfittedProcesses: applyResult.clearedProcesses,
            clampAdjustedProcesses: applyResult.clampAdjustedProcesses,
          };
    await prisma.systemSetting.upsert({ where: { key: `AT_SOURCE_POLICY:${orgId}` },
      create: { key: `AT_SOURCE_POLICY:${orgId}`, value: { version: AT_SOURCE_POLICY_VERSION, sourceSignature, reason: 'done' } },
      update: { value: { version: AT_SOURCE_POLICY_VERSION, sourceSignature, reason: 'done' } } });

    return finish(
      applyResult.updatedStyles,
      applyResult.updatedProcesses,
      backfilledMonthKeys.length > 0
        ? `done+backfilled_${backfilledMonthKeys.length}`
        : "done",
      nextDiagnosticsSummary
    );
  }
};

const buildAtSyncStatusForOrg = async (
  orgId: number,
  options: AtSyncRunOptions = {}
) => {
  const trainingMonthKey = resolveAtSyncTrainingMonthKey(options);
  const [sourceScopes, sourcePolicy] = await Promise.all([
    loadCompletedAtFactoryMonths(prisma,orgId,trainingMonthKey),
    prisma.systemSetting.findUnique({ where: { key: `AT_SOURCE_POLICY:${orgId}` } }),
  ]);
  if (!trainingMonthKey) {
    return {
      trainingMonthKey: "",
      needsUpdate: false,
      reason: "invalid_training_month",
      sourceMonthCount: 0,
      staleMonthCount: 0,
      sourceWorkLogCount: 0,
      sourceWorkRecordCount: 0,
      bucketCount: 0,
      latestSourceUpdatedAt: null,
      latestBucketUpdatedAt: null,
    };
  }

  const rows = await prisma.$queryRaw<
    Array<{
      source_month_count: bigint | number | null;
      stale_month_count: bigint | number | null;
      source_work_log_count: bigint | number | null;
      source_work_record_count: bigint | number | null;
      bucket_count: bigint | number | null;
      latest_source_updated_at: Date | null;
      latest_bucket_updated_at: Date | null;
      resettable_item_count: bigint | number | null;
    }>
  >(Prisma.sql`
    WITH work_log_months AS (
      SELECT
        LEFT(wl."workDate", 7) AS month_key,
        COUNT(*)::int AS work_log_count,
        MAX(wl."updatedAt") AS latest_work_log_updated_at
      FROM "WorkLog" wl
      WHERE wl."orgId" = ${orgId}
        AND LEFT(wl."workDate", 7) <= ${trainingMonthKey}
        AND wl."recordKind"='EMPLOYEE' AND ${completedAtSourceSql(sourceScopes,'wl')}
      GROUP BY LEFT(wl."workDate", 7)
    ),
    work_record_months AS (
      SELECT
        LEFT(wl."workDate", 7) AS month_key,
        COUNT(wr.id)::int AS work_record_count,
        MAX(GREATEST(wr."updatedAt", CASE WHEN ap."atTrainingExcluded" OR ap."completionAdjustmentHistory" @> '[{"source":"ORDER_ADMIN"}]'::jsonb THEN ap."updatedAt" END)) AS latest_work_record_updated_at
      FROM "WorkLog" wl
      JOIN "WorkRecord" wr ON wr."workLogId" = wl.id
      LEFT JOIN "AssignmentPlan" ap ON ap.id = wr."assignmentPlanId" AND ap."orgId" = wl."orgId"
      WHERE wl."orgId" = ${orgId}
        AND LEFT(wl."workDate", 7) <= ${trainingMonthKey}
        AND wl."recordKind"='EMPLOYEE' AND ${completedAtSourceSql(sourceScopes,'wl')}
      GROUP BY LEFT(wl."workDate", 7)
    ),
    attendance_months AS (
      SELECT
        LEFT(a."workDate", 7) AS month_key,
        MAX(a."updatedAt") AS latest_attendance_updated_at
      FROM "AttendanceEntry" a
      WHERE a."orgId" = ${orgId}
        AND LEFT(a."workDate", 7) <= ${trainingMonthKey}
        AND a."managementExcluded"=false AND ${completedAtSourceSql(sourceScopes,'a')}
      GROUP BY LEFT(a."workDate", 7)
    ),
    source_months AS (
      SELECT
        wlm.month_key,
        COALESCE(wlm.work_log_count, 0) AS work_log_count,
        COALESCE(wrm.work_record_count, 0) AS work_record_count,
        GREATEST(
          COALESCE(wlm.latest_work_log_updated_at, TIMESTAMPTZ 'epoch'),
          COALESCE(wrm.latest_work_record_updated_at, TIMESTAMPTZ 'epoch'),
          COALESCE(am.latest_attendance_updated_at, TIMESTAMPTZ 'epoch')
        ) AS latest_source_updated_at
      FROM work_log_months wlm
      LEFT JOIN work_record_months wrm ON wrm.month_key = wlm.month_key
      LEFT JOIN attendance_months am ON am.month_key = wlm.month_key
    ),
    bucket_months AS (
      SELECT
        b."monthKey" AS month_key,
        COUNT(*)::int AS bucket_count,
        MAX(b."updatedAt") AS latest_bucket_updated_at
      FROM "AtTrainingBucket" b
      WHERE b."orgId" = ${orgId}
        AND b."monthKey" <= ${trainingMonthKey}
        AND ${completedAtBucketSql(sourceScopes,'b')}
      GROUP BY b."monthKey"
    )
    SELECT
      COUNT(sm.month_key)::int AS source_month_count,
      COUNT(*) FILTER (
        WHERE COALESCE(bm.bucket_count, 0) = 0
          OR bm.latest_bucket_updated_at IS NULL
          OR sm.latest_source_updated_at > bm.latest_bucket_updated_at
      )::int AS stale_month_count,
      COALESCE(SUM(sm.work_log_count), 0)::int AS source_work_log_count,
      COALESCE(SUM(sm.work_record_count), 0)::int AS source_work_record_count,
      COALESCE(SUM(bm.bucket_count), 0)::int AS bucket_count,
      MAX(sm.latest_source_updated_at) AS latest_source_updated_at,
      MAX(bm.latest_bucket_updated_at) AS latest_bucket_updated_at,
      (
        (SELECT COUNT(*) FROM "AtTrainingBucket" b WHERE b."orgId" = ${orgId}) +
        (SELECT COUNT(*) FROM "StyleProcessAtObservation" o WHERE o."orgId" = ${orgId} AND o."modelVersion" = ${AT_V2_MODEL_VERSION}) +
        (SELECT COUNT(*) FROM "StyleProcess" p WHERE p."orgId" = ${orgId} AND p."atParams" IS NOT NULL)
      )::int AS resettable_item_count
    FROM source_months sm
    LEFT JOIN bucket_months bm ON bm.month_key = sm.month_key
  `);

  const row = rows[0] ?? null;
  const sourceMonthCount = Number(row?.source_month_count ?? 0);
  const staleMonthCount = Number(row?.stale_month_count ?? 0);
  const sourceWorkLogCount = Number(row?.source_work_log_count ?? 0);
  const sourceWorkRecordCount = Number(row?.source_work_record_count ?? 0);
  const bucketCount = Number(row?.bucket_count ?? 0);
  const latestSourceUpdatedAt = row?.latest_source_updated_at
    ? new Date(row.latest_source_updated_at).toISOString()
    : null;
  const latestBucketUpdatedAt = row?.latest_bucket_updated_at
    ? new Date(row.latest_bucket_updated_at).toISOString()
    : null;
  const resettableItemCount = Number(row?.resettable_item_count ?? 0);
  const sourceChanged = (sourcePolicy?.value as any)?.version !== AT_SOURCE_POLICY_VERSION ||
    (sourcePolicy?.value as any)?.sourceSignature !== atSourceSignature(sourceScopes);
  // Existing learned data alone cannot make an incomplete month eligible.
  const needsUpdate = sourceMonthCount > 0 &&
    (staleMonthCount > 0 || sourceChanged || (sourcePolicy?.value as any)?.reason !== 'done');
  const reason =
    sourceMonthCount <= 0
      ? "no_source_work_logs"
      : needsUpdate
        ? "source_newer_than_training_bucket"
        : "up_to_date";

  return {
    trainingMonthKey,
    needsUpdate,
    reason,
    sourceMonthCount,
    staleMonthCount,
    sourceWorkLogCount,
    sourceWorkRecordCount,
    bucketCount,
    resettableItemCount,
    latestSourceUpdatedAt,
    latestBucketUpdatedAt,
  };
};

const resetAtTrainingStateForOrg = async (orgId: number) => {
  const result = await prisma.$transaction(async (tx) => {
    const styleProcessAtParamsReset = await tx.$executeRaw(Prisma.sql`
      UPDATE "StyleProcess"
      SET "atParams" = NULL,
          "updatedAt" = NOW()
      WHERE "orgId" = ${orgId}
        AND "atParams" IS NOT NULL
    `);
    const styleProcessJsonAtParamsReset = await tx.$executeRaw(Prisma.sql`
      UPDATE "Style" AS s
      SET "processes" = (
            SELECT COALESCE(
              jsonb_agg(
                CASE
                  WHEN jsonb_typeof(proc.value) = 'object'
                    THEN proc.value - 'atParams' - 'at'
                  ELSE proc.value
                END
                ORDER BY proc.ordinality
              ),
              '[]'::jsonb
            )
            FROM jsonb_array_elements(s."processes"::jsonb) WITH ORDINALITY AS proc(value, ordinality)
          ),
          "updatedAt" = NOW()
      WHERE (
          s."orgId" = ${orgId}
          OR EXISTS (
            SELECT 1
            FROM "OrgRelationship" AS relationship
            WHERE relationship."manufacturerOrgId" = ${orgId}
              AND relationship."brandOrgId" = s."orgId"
          )
        )
        AND s."processes" IS NOT NULL
        AND jsonb_typeof(s."processes"::jsonb) = 'array'
        AND EXISTS (
          SELECT 1
          FROM jsonb_array_elements(s."processes"::jsonb) AS elem(value)
          WHERE jsonb_typeof(elem.value) = 'object'
            AND (elem.value ? 'atParams' OR elem.value ? 'at')
        )
    `);
    const atV2ObservationsDeleted = await tx.$executeRaw(Prisma.sql`
      DELETE FROM "StyleProcessAtObservation"
      WHERE "orgId" = ${orgId} AND "modelVersion" = ${AT_V2_MODEL_VERSION}
    `);
    const trainingBucketProcessesDeleted = await tx.$executeRaw(Prisma.sql`
      DELETE FROM "AtTrainingBucketProcess"
      WHERE "orgId" = ${orgId}
    `);
    const trainingBucketsDeleted = await tx.$executeRaw(Prisma.sql`
      DELETE FROM "AtTrainingBucket"
      WHERE "orgId" = ${orgId}
    `);

    return {
      styleProcessAtParamsReset: Number(styleProcessAtParamsReset || 0),
      styleProcessJsonAtParamsReset: Number(styleProcessJsonAtParamsReset || 0),
      atV2ObservationsDeleted: Number(atV2ObservationsDeleted || 0),
      trainingBucketProcessesDeleted: Number(trainingBucketProcessesDeleted || 0),
      trainingBucketsDeleted: Number(trainingBucketsDeleted || 0),
    };
  });

  return result;
};

const normalizeStylePayload = (
  payload: any,
  fallbackCode: string | null = null,
  options: { includeProcesses?: boolean } = {}
) => {
  const rawCode =
    resolveOptionalString(payload?.code, null) ??
    resolveOptionalString(payload?.styleCode, null) ??
    (toPositiveIntOrNull(payload?.id) === null
      ? resolveOptionalString(payload?.id, null)
      : null);
  const code = rawCode || fallbackCode || createStyleId();
  const name = typeof payload?.name === "string" ? payload.name.trim() : "";
  const customer =
    typeof payload?.customer === "string" ? payload.customer.trim() : "";
  const includeProcesses = options.includeProcesses !== false;
  if (payload?.categoryId != null && payload.categoryId !== "" && toPositiveIntOrNull(payload.categoryId) === null) {
    throw createHttpError(400, "invalid categoryId");
  }

  return {
    code,
    name,
    customer,
    registrationDate: resolveOptionalString(payload?.registrationDate, null),
    designer: resolveOptionalString(payload?.designer, null),
    categoryId: toPositiveIntOrNull(payload?.categoryId),
    collection: resolveOptionalString(payload?.collection, null),
    season: resolveOptionalString(payload?.season, null),
    imageUrls: ensureArray(payload?.imageUrls),
    processes: includeProcesses ? normalizeStyleProcesses(payload?.processes) : [],
    bom: ensureArray(payload?.bom),
    bomNotes: resolveOptionalString(payload?.bomNotes, null),
    revenueMemo: resolveOptionalString(payload?.revenueMemo, null),
  };
};
const toOrganizationOption = (organization: any) => ({
  id: organization?.id ?? null,
  name: organization?.name ?? "",
  nameKo: (organization as any)?.nameKo ?? null,
  nameVi: (organization as any)?.nameVi ?? null,
  code: organization?.code ?? null,
  type: organization?.type ?? null,
  defaultSizeSetCode: normalizeCustomerDefaultSizeSetCode(
    organization?.defaultSizeSetCode
  ),
});
const toUniqueOrganizationOptions = (organizations: any[] = []) => {
  const byId = new Map<number, any>();
  organizations.forEach((organization) => {
    const id = Number(organization?.id);
    if (!Number.isFinite(id) || byId.has(id)) return;
    byId.set(id, toOrganizationOption(organization));
  });
  return Array.from(byId.values());
};

const parseStyleOwnerOrgIdQuery = (rawValue: unknown): number | null => {
  if (rawValue === undefined || rawValue === null || rawValue === "") return null;
  const text = String(rawValue).trim();
  if (!/^\d+$/.test(text)) {
    throw createHttpError(400, "invalid ownerOrgId");
  }
  const parsed = Number(text);
  if (!Number.isSafeInteger(parsed) || parsed <= 0) {
    throw createHttpError(400, "invalid ownerOrgId");
  }
  return parsed;
};

const resolveStyleOwnerForCreateOrThrow = async ({
  organization,
  payload,
  allowImportName = false,
}: {
  organization: any;
  payload: any;
  allowImportName?: boolean;
}) => {
  if (!isManufacturerOrg(organization)) {
    throw createHttpError(400, "invalid organization type");
  }

  const customerOrgId = toPositiveIntOrNull(
    payload?.customerOrgId ?? payload?.buyerOrgId ?? payload?.customerId
  );
  const customerName =
    typeof payload?.customer === "string" ? payload.customer.trim() : "";

  if (customerOrgId) {
    const relationship = await prisma.orgRelationship.findFirst({
      where: {
        manufacturerOrgId: organization.id,
        brandOrgId: customerOrgId,
      },
      include: { brand: true },
    });
    if (!relationship?.brand) {
      throw createHttpError(400, "customer relationship not found");
    }
    return {
      ownerOrgId: organization.id,
      customerOrgId: relationship.brand.id,
      ownerOrgName: String(relationship.brand.name || "").trim(),
      ownerOrgNameKo: String((relationship.brand as any).nameKo || "").trim(),
      ownerOrgNameVi: String((relationship.brand as any).nameVi || "").trim(),
    };
  }

  if (!allowImportName) throw createHttpError(400, "customerOrgId is required");
  if (!customerName) {
    throw createHttpError(400, "customer is required");
  }

  const relationships = await prisma.orgRelationship.findMany({
    where: { manufacturerOrgId: organization.id },
    include: { brand: true },
    orderBy: { id: "asc" },
  });
  const normalizedCustomerName = customerName.toLowerCase();
  const matched = relationships.filter((relationship) => {
    const brandName =
      typeof relationship?.brand?.name === "string"
        ? relationship.brand.name.trim().toLowerCase()
        : "";
    return brandName !== "" && brandName === normalizedCustomerName;
  });

  if (matched.length === 0 || !matched[0]?.brand) {
    throw createHttpError(400, "customer relationship not found");
  }
  if (matched.length > 1) {
    throw createHttpError(409, "multiple customers matched; provide customerOrgId");
  }

  return {
    ownerOrgId: organization.id,
    customerOrgId: matched[0].brand.id,
    ownerOrgName: String(matched[0].brand.name || "").trim(),
    ownerOrgNameKo: String((matched[0].brand as any).nameKo || "").trim(),
    ownerOrgNameVi: String((matched[0].brand as any).nameVi || "").trim(),
  };
};

const resolveStyleByIdForAccess = async ({
  organization,
  styleId,
  ownerOrgId,
}: {
  organization: any;
  styleId: string;
  ownerOrgId: number | null;
}) => {
  const numericStyleId = toPositiveIntOrNull(styleId);
  if (numericStyleId === null) return null;
  const styles = await prisma.style.findMany({
    where: {
      id: numericStyleId,
      ...styleAccessWhere(organization, ownerOrgId),
    },
    include: {
      _count: { select: STYLE_DELETION_COUNTS },
      organization: { select: { id: true, name: true } },
      customerOrganization: {
        select: { id: true, name: true, nameKo: true, nameVi: true },
      },
      timeBucketSetVersion: {
        include: {
          entries: { orderBy: { bucketQuantity: "asc" } },
        },
      },
    },
    orderBy: { id: "asc" },
    take: ownerOrgId === null ? 2 : 1,
  });

  if (styles.length === 0) return null;
  if (ownerOrgId === null && styles.length > 1) {
    throw createHttpError(409, "multiple styles matched; specify ownerOrgId");
  }

  return styles[0];
};

const findStyleConflict = async ({
  orgId,
  name,
  styleCode,
  excludeStyleId = null,
  manufacturerOrgId,
}: {
  manufacturerOrgId?: number;
  orgId: number;
  name: string;
  styleCode: string;
  excludeStyleId?: number | null;
}) => {
  const where: any = {
    customerOrgId: orgId,
    ...(manufacturerOrgId ? { orgId: manufacturerOrgId } : {}),
    OR: [{ name }, { code: styleCode }],
  };
  if (Number.isFinite(excludeStyleId)) {
    where.NOT = { id: excludeStyleId as number };
  }
  const conflict = await prisma.style.findFirst({
    where,
    select: { id: true, name: true, code: true },
  });
  if (!conflict) return null;
  if (conflict.name === name) {
    return "style name already exists for this customer";
  }
  if (conflict.code === styleCode) {
    return "style code already exists for this customer";
  }
  return "style already exists for this customer";
};

const loadMissingSalesPriceStyleCountByRelationship = async ({
  manufacturerOrgId,
  relationshipIds,
  db = prisma,
}: {
  manufacturerOrgId: number;
  relationshipIds: number[];
  db?: any;
}) => {
  const normalizedRelationshipIds = Array.from(
    new Set(
      ensureArray(relationshipIds)
        .map(toPositiveIntOrNull)
        .filter((value): value is number => value !== null)
    )
  );
  if (normalizedRelationshipIds.length === 0) return new Map<number, number>();

  const rows = await db.$queryRaw(Prisma.sql`
    SELECT
      r."id" AS "relationshipId",
      ARRAY_AGG(s."id") AS "missingStyleIds"
    FROM "OrgRelationship" r
    INNER JOIN "Style" s
      ON s."orgId" = r."manufacturerOrgId"
      AND s."customerOrgId" = r."brandOrgId"
    LEFT JOIN "OrgRelationshipStyleSalesBucket" o
      ON o."orgRelationshipId" = r."id"
      AND o."styleId" = s."id"
    WHERE r."manufacturerOrgId" = ${manufacturerOrgId}
      AND r."id" IN (${Prisma.join(normalizedRelationshipIds)})
      AND NOT EXISTS (
        SELECT 1
        FROM "CustomerSalesPriceList" l
        INNER JOIN "CustomerSalesPrice" p
          ON p."salesPriceListId" = l."id"
          AND p."quantityBucketSetVersionId" = l."quantityBucketSetVersionId"
        WHERE l."orgRelationshipId" = r."id"
          AND l."styleId" = s."id"
          AND l."quantityBucketSetVersionId" = COALESCE(
            o."quantityBucketSetVersionId",
            r."salesBucketSetVersionId"
          )
      )
    GROUP BY r."id"
  `) as Array<{ relationshipId: number; missingStyleIds: number[] }>;
  const missingByRelationship = new Map<number, Set<number>>(
    rows.map(row => [Number(row.relationshipId), new Set(row.missingStyleIds.map(Number))])
  );
  // A price in a different tier is not enough for an actual order. Reuse the
  // order list's scope/version/tier calculation, grouping quantities per order
  // and style (not per color/size row, or across separate orders).
  const relationships = await db.orgRelationship.findMany({
    where: { manufacturerOrgId, id: { in: normalizedRelationshipIds } },
    select: { id: true, brandOrgId: true },
  });
  const relationshipByBuyer = new Map<number, number>(relationships.map((row: any) => [row.brandOrgId, row.id]));
  const orders = relationships.length ? await db.workOrder.findMany({
    where: {
      sellerOrgId: manufacturerOrgId,
      buyerOrgId: { in: relationships.map((row: any) => row.brandOrgId) },
      workOrderItems: { some: { totalQuantity: { gt: 0 } } },
    },
    select: {
      id: true, sellerOrgId: true, buyerOrgId: true,
      workOrderItems: { select: { styleId: true, totalQuantity: true } },
    },
  }) : [];
  const orderValues = await loadCurrentOrderValueByOrderDbId(orders, db);
  for (const order of orders) {
    const relationshipId = relationshipByBuyer.get(order.buyerOrgId);
    const value = orderValues.get(order.id);
    if (relationshipId === undefined || value?.status !== 'MISSING_PRICE') continue;
    const missing = missingByRelationship.get(relationshipId) ?? new Set<number>();
    for (const line of value.lines) {
      if (line.status === 'MISSING_PRICE') missing.add(line.styleId);
    }
    missingByRelationship.set(relationshipId, missing);
  }
  return new Map(Array.from(missingByRelationship, ([id, styles]) => [id, styles.size]));
};

// Per (workOrder x style) breakdown of order-item quantities by gender, used
// to scope MALE_ONLY/FEMALE_ONLY StyleProcess rows to only the units they
// actually apply to instead of the assignment's full quantity. `unspecified`
// tracks quantity from WorkOrderItem rows with no explicit gender (blank).
// Explicit "U" means unisex garments, distinct from a shared process, and is never
// guessed into male or female, since doing so would silently misattribute
// production. A style with any non-UNISEX process cannot be assigned while
// `unspecified > 0` for its order lines (see findStyleProcessGenderScopeAmbiguity).
type StyleProcessGenderQuantities = {
  total: number;
  male: number;
  female: number;
  unisex?: number;
  unspecified: number;
};

const resolveStyleProcessRowApplicableQuantity = (
  row: any,
  quantities: StyleProcessGenderQuantities
): number => {
  const scope = normalizeProcessGenderScope(row?.genderScope);
  if (scope === "MALE_ONLY") return quantities.male;
  if (scope === "FEMALE_ONLY") return quantities.female;
  return quantities.total;
};

const findStyleProcessGenderScopeAmbiguity = (
  processRows: any[],
  quantities: StyleProcessGenderQuantities | null | undefined
): boolean =>
  Boolean(quantities) &&
  (quantities as StyleProcessGenderQuantities).unspecified > 0 &&
  ensureArray(processRows).some(
    (row) => normalizeProcessGenderScope(row?.genderScope) !== "UNISEX"
  );

const loadStyleProcessMirrorMapForStyleIds = async (
  styleIds: number[],
  options: {
    processOrgId?: number | null;
    db?: StyleStorageClient;
    includePredictions?: boolean;
  } = {}
) => {
  const db = options.db ?? prisma;
  const processOrgId = toPositiveIntOrNull(options.processOrgId);
  const normalizedStyleIds = Array.from(
    new Set(
      ensureArray(styleIds)
        .map((styleId) => toPositiveIntOrNull(styleId))
        .filter((styleId): styleId is number => styleId !== null)
    )
  );
  if (normalizedStyleIds.length === 0) return new Map<number, any[]>();

  const rowsByStyleId = await loadStyleProcessRowsByStyleId(normalizedStyleIds, {
    processOrgId,
    db,
  });
  const processNameLookup = await loadStyleProcessNameLookup({
    orgId: processOrgId,
    processCodes: Array.from(rowsByStyleId.values()).flatMap((rows) =>
      ensureArray(rows).map((row) => row?.processCode)
    ),
    db,
  });

  const predictions = options.includePredictions === false ? new Map<number, any>() : await loadStyleAtPredictions(rowsByStyleId, db);

  return normalizedStyleIds.reduce((map, styleId) => {
    map.set(
      styleId,
      buildStyleProcessMirrorFromRows(
        rowsByStyleId.get(styleId) || [],
        processNameLookup
      ).map((process: any) => ({ ...process, atSharedPrediction: predictions.get(process.styleProcessId) ?? null }))
    );
    return map;
  }, new Map<number, any[]>());
};

const attachLiveStyleProcessMirrorsToAssignmentPlans = async ({
  orgId,
  plans,
  db = prisma,
}: {
  orgId: number;
  plans: any[];
  db?: StyleStorageClient;
}) => {
  const assignmentPlanStyleIds = Array.from(
    new Set(
      ensureArray(plans)
        .map((plan) => toPositiveIntOrNull(plan?.style?.id))
        .filter((styleId): styleId is number => styleId !== null)
    )
  );
  if (assignmentPlanStyleIds.length === 0) return plans;

  const liveProcessMirrorMap = await loadStyleProcessMirrorMapForStyleIds(
    assignmentPlanStyleIds,
    {
      processOrgId: orgId,
      db,
    }
  );

  return ensureArray(plans).map((plan) => {
    const styleId = toPositiveIntOrNull(plan?.style?.id);
    if (styleId === null) return plan;
    const liveProcesses = liveProcessMirrorMap.get(styleId) ?? [];
    if (liveProcesses.length === 0) return plan;
    return {
      ...plan,
      style: {
        ...(plan?.style ?? {}),
        processes: liveProcesses,
      },
    };
  });
};

const collectStyleQuantityRequirementsFromOrders = ({
  orders,
  styles,
}: {
  orders: any[];
  styles: any[];
}) => {
  const quantityByStyleId = new Map<number, Set<number>>();
  const bucketQuantitiesByStyleId = new Map(
    ensureArray(styles).map((style) => [
      Number(style.id),
      ensureArray(style?.timeBucketSetVersion?.entries).map(
        (entry) => entry.bucketQuantity
      ),
    ])
  );

  ensureArray(orders).forEach((order) => {
    const quantityByStyleIdInOrder = new Map<number, number>();
    const itemsFromRelation =
      Array.isArray(order?.workOrderItems) && order.workOrderItems.length > 0
        ? [...order.workOrderItems]
            .sort((a: any, b: any) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0))
            .map(workOrderItemToItemShape)
        : null;
    const items = itemsFromRelation ?? [];
    items.forEach((item) => {
      // item.styleId is the numeric Style FK - look it up directly instead of
      // via a style.code candidate map (that mismatch was the root cause of
      // AssignmentCard staying empty, see buildAssignmentCardsFromOrders).
      const styleId = toPositiveIntOrNull(item?.styleId);
      if (styleId === null) return;
      const normalizedQuantity = toPositiveIntOrNull(sumOrderItemQuantity(item));
      if (normalizedQuantity === null) return;
      quantityByStyleIdInOrder.set(
        styleId,
        (quantityByStyleIdInOrder.get(styleId) || 0) + normalizedQuantity
      );
    });

    quantityByStyleIdInOrder.forEach((quantity, styleId) => {
      const current = quantityByStyleId.get(styleId) || new Set<number>();
      current.add(
        resolveStBucketQuantityFromValues(
          quantity,
          bucketQuantitiesByStyleId.get(styleId) ?? []
        )
      );
      quantityByStyleId.set(styleId, current);
    });
  });

  return quantityByStyleId;
};

const ensureStyleStandardsForQuantities = async ({
  styles,
  quantityByStyleId,
  preparedProcessMirror,
  processOrgId = null,
  db = prisma,
}: {
  styles: any[];
  quantityByStyleId: Map<number, Set<number>>;
  preparedProcessMirror?: Map<number, any[]>;
  processOrgId?: number | null;
  db?: StyleStorageClient;
}) => {
  const mirror = preparedProcessMirror ?? await ensureStyleProcessStorageForStyles(styles, { processOrgId, db });
  const styleIds = Array.from(quantityByStyleId.keys());
  if (styleIds.length === 0) {
    return mirror;
  }

  const rowsByStyleId = await loadStyleProcessRowsByStyleId(styleIds, {
    processOrgId,
    db,
  });

  for (const styleId of styleIds) {
    const requiredQuantities = Array.from(quantityByStyleId.get(styleId) || []);
    const processRows = rowsByStyleId.get(styleId) || [];
    for (const processRow of processRows) {
      const existingQuantities = new Set(
        ensureArray(processRow.standards).map((standard) =>
          toPositiveIntOrNull(
            (standard as any)?.quantityBucketEntry?.bucketQuantity
          )
        )
      );
      const missingQuantities = requiredQuantities.filter(
        (quantity) => !existingQuantities.has(quantity)
      );
      if (missingQuantities.length === 0) continue;
      throw createHttpError(
        409,
        `ST bucket rows are missing for styleProcessId=${processRow.id}: ${missingQuantities.join(", ")}`
      );
    }
  }


  return mirror;
};

const toStyleResponse = (
  style: any,
  options: {
    includeProcesses?: boolean;
    processMirrorMap?: Map<number, any[]>;
  } = {}
) => {
  const owner = style.customerOrganization ?? null;
  const ownerOrgName = resolveOptionalString(owner?.name, "") ?? "";
  return {
    id: style.id,
    styleId: style.id,
    ownerOrgId: style.orgId ?? null,
    ...styleOwnershipDto(style),
    customerOrgId: style.customerOrgId ?? null,
    ownerOrgName: style.organization?.name ?? "",
    code: style.code ?? "",
    styleCode: style.code ?? "",
    name: style.name ?? "",
    customer: ownerOrgName,
    customerNameKo: resolveOptionalString(owner?.nameKo, "") ?? "",
    customerNameVi: resolveOptionalString(owner?.nameVi, "") ?? "",
    registrationDate: style.registrationDate ?? "",
    designer: style.designer ?? "",
    categoryId: options.includeProcesses === false ? null : style.categoryId ?? null,
    collection: options.includeProcesses === false ? "" : style.collection ?? "",
    season: style.season ?? "",
    imageUrls: ensureArray(style.imageUrls),
    processes:
      options.includeProcesses === false
        ? []
        : options.processMirrorMap?.get(Number(style.id)) ?? [],
    bom: options.includeProcesses === false ? [] : ensureArray(style.bom),
    bomNotes: options.includeProcesses === false ? "" : style.bomNotes ?? "",
    revenueMemo: options.includeProcesses === false ? "" : style.revenueMemo ?? "",
    timeBucketSource: options.includeProcesses === false ? null : style.timeBucketSource ?? null,
    timeBucketSetVersionId: options.includeProcesses === false ? null : style.timeBucketSetVersionId ?? null,
    timeBucketQuantities: ensureArray(options.includeProcesses === false ? [] : style.timeBucketSetVersion?.entries).map(
      (entry) => entry.bucketQuantity
    ),
    createdAt: style.createdAt,
    updatedAt: style.updatedAt,
    ...(options.includeProcesses === false
      ? { workRecordCount: 0, hasWorkRecords: false, canDelete: false, deleteBlockedReason: 'READ_ONLY' }
      : styleDeletionState(style._count)),
  };
};

const sumOrderItemQuantity = (item: any = {}) => {
  const direct = Number(item?.totalQuantity);
  if (Number.isFinite(direct) && direct > 0) return Math.round(direct);

  const fromSizeQuantities = Object.values(item?.sizeQuantities ?? {}).reduce(
    (sum: number, value: any) => sum + (Number(value) || 0),
    0
  );
  if (fromSizeQuantities > 0) return Math.round(fromSizeQuantities);

  const fromLegacyRows = ensureArray(item?.quantities).reduce(
    (sum: number, row: any) => sum + (Number(row?.quantity) || 0),
    0
  );
  if (fromLegacyRows > 0) return Math.round(fromLegacyRows);

  return 0;
};

const normalizeOrderItemSizeKey = (value: unknown): string => {
  const raw = String(value || "")
    .toUpperCase()
    .replace(/\s+/g, "");
  if (!raw) return "";
  if (raw === "XXL" || raw === "2X") return "2XL";
  if (raw === "XXXL" || raw === "3X") return "3XL";
  if (raw === "XXXXL" || raw === "4X") return "4XL";
  if (
    raw === "FREE" ||
    raw === "FREESIZE" ||
    raw === "ONESIZE" ||
    raw === "ONESZ" ||
    raw === "F"
  ) {
    return "FREE";
  }
  return raw;
};

const normalizeOrderItemSizeQuantities = (item: any = {}) => {
  const next: Record<string, number> = {};
  const directEntries =
    item?.sizeQuantities && typeof item.sizeQuantities === "object"
      ? Object.entries(item.sizeQuantities)
      : [];
  directEntries.forEach(([rawKey, rawValue]) => {
    const sizeKey = normalizeOrderItemSizeKey(rawKey);
    if (!sizeKey) return;
    const quantity = Math.max(0, Math.round(Number(rawValue) || 0));
    next[sizeKey] = quantity;
  });
  if (Object.values(next).some((quantity) => quantity > 0)) {
    return next;
  }

  ensureArray(item?.quantities).forEach((row: any) => {
    const sizeKey = normalizeOrderItemSizeKey(
      row?.sizeId ?? row?.sizeName ?? row?.size
    );
    if (!sizeKey) return;
    const quantity = Math.max(0, Math.round(Number(row?.quantity) || 0));
    if (quantity <= 0) return;
    next[sizeKey] = (next[sizeKey] || 0) + quantity;
  });
  return next;
};

const resolveOrderItemColorCode = (item: any = {}, sizeQuantities: Record<string, number>) => {
  const directColorCode =
    resolveOptionalString(item?.colorCode ?? item?.color, null) ?? "";
  if (directColorCode) return directColorCode;

  for (const row of ensureArray(item?.quantities)) {
    const rowColorCode =
      resolveOptionalString(row?.colorCode ?? row?.color, null) ?? "";
    if (rowColorCode) return rowColorCode;
    const rowColorId = resolveOptionalString(row?.colorId, null) ?? "";
    if (rowColorId && !WORK_ORDER_ITEM_GENDER_CODES.has(rowColorId.toUpperCase())) {
      return rowColorId;
    }
  }

  if (Object.values(sizeQuantities).some((quantity) => quantity > 0)) {
    const rawColorId = resolveOptionalString(item?.colorId, null) ?? "";
    if (rawColorId && !WORK_ORDER_ITEM_GENDER_CODES.has(rawColorId.toUpperCase())) {
      return rawColorId;
    }
  }

  return "";
};

const resolveOrderItemColorId = (item: any = {}) => {
  const directColorId = toPositiveIntOrNull(item?.colorId);
  if (directColorId !== null) return directColorId;
  for (const row of ensureArray(item?.quantities)) {
    const legacyColorId = toPositiveIntOrNull(row?.colorId);
    if (legacyColorId !== null) return legacyColorId;
  }
  return null;
};

const resolveOrderItemColorName = (item: any = {}, fallbackCode = "") => {
  const directName = resolveOptionalString(item?.colorName, null);
  if (directName) return directName;
  for (const row of ensureArray(item?.quantities)) {
    const legacyName = resolveOptionalString(row?.colorName ?? row?.color, null);
    if (legacyName) return legacyName;
  }
  return fallbackCode;
};

const resolveOrderItemGender = (item: any = {}) => {
  const directGender = normalizeWorkOrderItemGender(item?.gender, null);
  if (directGender) return directGender;
  for (const row of ensureArray(item?.quantities)) {
    const legacyGender = normalizeWorkOrderItemGender(
      row?.gender ?? row?.colorId,
      null
    );
    if (legacyGender) return legacyGender;
  }
  return "M";
};

const normalizeOrderItems = (value: any): any[] =>
  ensureArray(value)
    .filter((item) => item && typeof item === "object")
    .map((item) => {
      const { quantities: _legacyQuantities, ...rest } = item as Record<string, unknown>;
      const sizeQuantities = normalizeOrderItemSizeQuantities(item);
      const colorCode = resolveOrderItemColorCode(item, sizeQuantities);
      return {
        ...rest,
        colorId: resolveOrderItemColorId(item),
        colorCode,
        colorName: resolveOrderItemColorName(item, colorCode),
        gender: resolveOrderItemGender(item),
        sizeQuantities,
        totalQuantity: sumOrderItemQuantity({
          ...item,
          sizeQuantities,
        }),
      };
    });

const syncOrderItemColorSnapshots = async (items: any) => {
  const normalizedItems = normalizeOrderItems(items);
  const colorIds = Array.from(
    new Set(
      normalizedItems
        .map((item) => toPositiveIntOrNull(item?.colorId))
        .filter((value): value is number => value !== null)
    )
  );

  if (colorIds.length === 0) {
    return normalizedItems.map((item) => {
      const colorCode =
        resolveOptionalString(item?.colorCode ?? item?.color, null) ?? "";
      return {
        ...item,
        colorId: toPositiveIntOrNull(item?.colorId),
        colorCode,
        colorName: resolveOrderItemColorName(item, colorCode),
      };
    });
  }

  const colors = await prisma.attrColor.findMany({
    where: { id: { in: colorIds } },
    select: { id: true, code: true, name: true },
  });
  const colorById = colors.reduce((map, color) => {
    map.set(color.id, color);
    return map;
  }, new Map<number, { id: number; code: string; name: string }>());

  return normalizedItems.map((item) => {
    const colorId = toPositiveIntOrNull(item?.colorId);
    const linkedColor = colorId ? colorById.get(colorId) ?? null : null;
    if (colorId && !linkedColor) throw createHttpError(409, "color ID not found");
    const colorCode =
      resolveOptionalString(linkedColor?.code, null) ??
      resolveOptionalString(item?.colorCode ?? item?.color, null) ??
      "";

    return {
      ...item,
      colorId: linkedColor?.id ?? null,
      colorCode,
      colorName:
        resolveOptionalString(linkedColor?.name, null) ??
        resolveOrderItemColorName(item, colorCode),
    };
  });
};
const syncOrderItemStyleRefs = async (items: any, orgIds: any[]) => {
  const normalizedItems = normalizeOrderItems(items);
  void orgIds;
  return normalizedItems.map((item) => ({
    ...item,
    styleId: toPositiveIntOrNull(item?.style?.id ?? item?.styleId),
    styleName: resolveOptionalString(item?.style?.name ?? item?.styleName, null),
    styleCode: resolveOptionalString(item?.style?.code ?? item?.styleCode, null),
  }));
};

const buildOrderId = () =>
  `order-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
const ORDER_CREATE_SERIALIZABLE_RETRIES = 2;
const WORK_ORDER_ITEM_WITH_COLOR_INCLUDE = {
  orderBy: { sortOrder: "asc" as const },
  include: {
    style: {
      select: {
        id: true,
        code: true,
        name: true,
      },
    },
    color: {
      select: {
        id: true,
        code: true,
        name: true,
      },
    },
  },
};
const WORK_ORDER_PARTY_INCLUDE = {
  buyerOrg: {
    select: { id: true, name: true, nameKo: true, nameVi: true },
  },
  sellerOrg: {
    select: { id: true, name: true, nameKo: true, nameVi: true },
  },
  customerOrg: {
    select: { id: true, name: true, nameKo: true, nameVi: true },
  },
};
const WORK_ORDER_RESPONSE_INCLUDE = {
  ...WORK_ORDER_PARTY_INCLUDE,
  workOrderItems: WORK_ORDER_ITEM_WITH_COLOR_INCLUDE,
  priorCompletions: { include: priorCompletionInclude },
  invoiceTargetPolicy: { select: { orgId: true, excluded: true } },
};

const resolveCurrencyIdOrThrow = async (
  currencyCode: string,
  db: Prisma.TransactionClient | typeof prisma = prisma
) => {
  const currency = await db.currency.findUnique({
    where: { code: currencyCode },
    select: { id: true },
  });
  if (!currency) throw createHttpError(409, `currency ${currencyCode} is not configured`);
  return currency.id;
};

const normalizeOrderPayload = (payload: any = {}, fallback: any = null): any => {
  const fallbackOrderId =
    typeof fallback?.orderId === "string" ? fallback.orderId.trim() : "";
  const payloadOrderId =
    typeof payload?.id === "string" ? payload.id.trim() : "";
  const orderId = payloadOrderId || fallbackOrderId || buildOrderId();

  const fallbackOrderNumber =
    typeof fallback?.orderNumber === "string" ? fallback.orderNumber : "";
  const orderNumber =
    typeof payload?.orderNumber === "string"
      ? payload.orderNumber.trim()
      : fallbackOrderNumber;

  const fallbackItemsFromRelation =
    Array.isArray(fallback?.workOrderItems) && fallback.workOrderItems.length > 0
      ? [...fallback.workOrderItems]
          .sort((a: any, b: any) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0))
          .map(workOrderItemToItemShape)
      : [];
  const items = normalizeOrderItems(
    payload?.items !== undefined ? payload.items : fallbackItemsFromRelation
  );
  const computedTotalQuantity = items.reduce(
    (sum, item) => sum + (Number(item?.totalQuantity) || 0),
    0
  );
  const buyerOrgId = toPositiveIntOrNull(
    payload?.buyerOrgId !== undefined ? payload.buyerOrgId : fallback?.buyerOrgId
  );
  const customerId = toPositiveIntOrNull(
    payload?.customerId !== undefined ? payload.customerId : fallback?.customerId
  );
  const resolvedCustomerId = customerId ?? buyerOrgId;
  const resolvedBuyerOrgId = buyerOrgId ?? resolvedCustomerId;
  const confirmationStatus = resolveWorkOrderConfirmationStatus(
    fallback?.confirmationStatus ?? payload?.confirmationStatus,
    "PLANNED"
  );
  // Legacy storage is preserved, never client-editable or a workflow input.
  const status = fallback?.status ?? "ORDER_RECEIVED";

  return {
    orderId,
    orderNumber,
    buyerOrgId: resolvedBuyerOrgId,
    sellerOrgId: toNumberOrNull(
      payload?.sellerOrgId !== undefined
        ? payload.sellerOrgId
        : fallback?.sellerOrgId
    ),
    customerId: resolvedCustomerId,
    dueDate: resolveOptionalString(payload?.dueDate, fallback?.dueDate ?? null),
    status,
    confirmationStatus,
    items,
    totalQuantity: toNonNegativeInt(
      payload?.totalQuantity !== undefined
        ? payload.totalQuantity
        : fallback?.totalQuantity,
      computedTotalQuantity
    ),
  };
};

const getOrderAccessWhere = (orgId: number) => [
  { orgId },
  { buyerOrgId: orgId },
  { sellerOrgId: orgId },
];

const resolveOrderPartiesOrThrow = async ({
  buyerOrgId,
  sellerOrgId,
  requesterOrgId,
}: {
  buyerOrgId: number | null;
  sellerOrgId: number | null;
  requesterOrgId: number;
}) => {
  if (!buyerOrgId) {
    throw createHttpError(400, "buyerOrgId is required");
  }
  if (!sellerOrgId) {
    throw createHttpError(400, "sellerOrgId is required");
  }
  if (buyerOrgId === sellerOrgId) {
    throw createHttpError(400, "buyer and seller must be different organizations");
  }
  if (requesterOrgId !== buyerOrgId && requesterOrgId !== sellerOrgId) {
    throw createHttpError(403, "request organization must be buyer or seller");
  }

  const organizations = await prisma.organization.findMany({
    where: { id: { in: [buyerOrgId, sellerOrgId] } },
    select: { id: true, name: true, nameKo: true, nameVi: true, type: true },
  });

  const buyer = organizations.find((item) => item.id === buyerOrgId) ?? null;
  const seller = organizations.find((item) => item.id === sellerOrgId) ?? null;
  if (!buyer || !seller) {
    throw createHttpError(400, "buyer or seller organization not found");
  }
  if (!isBrandOrg(buyer)) {
    throw createHttpError(400, "buyer organization must be BRAND");
  }
  if (!isManufacturerOrg(seller)) {
    throw createHttpError(400, "seller organization must be MANUFACTURER");
  }

  const relationship = await prisma.orgRelationship.findFirst({
    where: {
      brandOrgId: buyerOrgId,
      manufacturerOrgId: sellerOrgId,
    },
    select: { id: true },
  });
  if (!relationship) {
    throw createHttpError(400, "buyer and seller must have an active relationship");
  }

  return { buyer, seller };
};

const findSharedOrderConflict = async ({
  buyerOrgId,
  sellerOrgId,
  orderNumber,
  excludeOrderRecordId = null,
}: {
  buyerOrgId: number;
  sellerOrgId: number;
  orderNumber: string;
  excludeOrderRecordId?: number | null;
}) => {
  const normalizedOrderNumber = String(orderNumber || "").trim();
  if (!normalizedOrderNumber) return null;

  return prisma.workOrder.findFirst({
    where: {
      buyerOrgId,
      sellerOrgId,
      orderNumber: normalizedOrderNumber,
      ...(excludeOrderRecordId ? { NOT: { id: excludeOrderRecordId } } : {}),
    },
    select: { id: true, orderId: true },
    orderBy: { id: "asc" },
  });
};

const createOrReuseSharedOrder = async ({
  normalized,instructions,
}: {
  instructions?:{orgId:number,ids:unknown};
  normalized: any;
}) => {
  const resolvedOwnerOrgId = toPositiveIntOrNull(normalized?.sellerOrgId);
  if (!resolvedOwnerOrgId) {
    throw createHttpError(400, "sellerOrgId is required");
  }

  for (let attempt = 0; attempt <= ORDER_CREATE_SERIALIZABLE_RETRIES; attempt += 1) {
    try {
      return await prisma.$transaction(
        async (tx) => {
          // Every successful create/reuse branch commits both organizations'
          // cards with the order. Never refresh existing CT/ST on order save.
          const finish = async (order: any, created: boolean, previousOrgId?: number) => {
            if(instructions)await attachInstructions(tx,order,instructions.orgId,getCurrentRequestActorEmployeeId(),instructions.ids,!created);
            await rebuildOrderPartyCardsTx(tx, [
              previousOrgId, order.orgId, order.buyerOrgId, order.sellerOrgId,
            ], [order.id]);
            return { order, created };
          };
          const existing = await tx.workOrder.findFirst({
            where: {
              buyerOrgId: normalized.buyerOrgId,
              sellerOrgId: normalized.sellerOrgId,
              orderNumber: normalized.orderNumber,
            },
            include: WORK_ORDER_RESPONSE_INCLUDE,
            orderBy: { id: "asc" },
          });
          if (existing) {
            if (existing.orgId !== resolvedOwnerOrgId) {
              const normalizedExisting = await tx.workOrder.update({
                where: { id: existing.id },
                data: { orgId: resolvedOwnerOrgId },
                include: WORK_ORDER_RESPONSE_INCLUDE,
              });
              return finish(normalizedExisting, false, existing.orgId);
            }
            return finish(existing, false);
          }

          const { items: _createItems, ...workOrderCreateData } = normalized;
          const created = await tx.workOrder.create({
            data: {
              ...workOrderCreateData,
              orgId: resolvedOwnerOrgId,
              // WorkOrderItem (created below) is the source of truth; do not
              // duplicate the items array into the WorkOrder.items JSON column.
              items: Prisma.JsonNull,
            },
          });
          const itemsToCreate = normalizeOrderItems(normalized.items);
          if (itemsToCreate.length > 0) {
            await tx.workOrderItem.createMany({
              data: itemsToCreate.map((item: any, idx: number) => ({
                workOrderId: created.id,
                itemId: item.id || "",
                styleId: toPositiveIntOrNull(item.styleId),
                colorId: toPositiveIntOrNull(item.colorId),
                gender: normalizeWorkOrderItemGender(item.gender, "M"),
                sizeQuantities: item.sizeQuantities ?? null,
                totalQuantity: toNonNegativeInt(item.totalQuantity, 0),
                sortOrder: idx,
              })),
            });
          }
          const createdWithItems = await tx.workOrder.findUnique({
            where: { id: created.id },
            include: WORK_ORDER_RESPONSE_INCLUDE,
          });
          return finish(createdWithItems ?? created, true);
        },
        { isolationLevel: Prisma.TransactionIsolationLevel.Serializable, timeout: 30000 }
      );
    } catch (error) {
      const code = getErrorCode(error);
      if ((code === "P2034" || code === "P2002") && attempt < ORDER_CREATE_SERIALIZABLE_RETRIES) {
        continue;
      }
      throw error;
    }
  }

  throw createHttpError(409, "failed to create order due to concurrent updates");
};

const workOrderItemToItemShape = (row: any) => ({
  id: row.itemId || String(row.id),
  styleId: resolveWorkOrderItemStyleId(row),
  styleName: resolveWorkOrderItemStyleName(row) ?? "",
  styleCode: resolveWorkOrderItemStyleCode(row) ?? "",
  colorId: toPositiveIntOrNull(row?.color?.id ?? row?.colorId),
  colorCode: row?.color?.code ?? "",
  colorName: resolveWorkOrderItemColorName(row),
  gender: normalizeWorkOrderItemGender(row?.gender, "M") ?? "M",
  sizeQuantities: row.sizeQuantities ?? {},
  totalQuantity: row.totalQuantity ?? 0,
});

const toOrderResponse = (
  order: any,
  options: {
    isAssignmentModificationLocked?: boolean;
    currentOrderValue?: any;
  } = {}
) => {
  const itemsFromRelation = Array.isArray(order?.workOrderItems) && order.workOrderItems.length > 0
    ? [...order.workOrderItems]
        .sort((a: any, b: any) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0))
        .map(workOrderItemToItemShape)
    : null;
  const items = itemsFromRelation ?? [];
  const ownerOrgId = order.orgId ?? order.sellerOrgId ?? null;
  const buyerOrg = order.buyerOrg ?? null;
  const sellerOrg = order.sellerOrg ?? null;
  const customerOrg = order.customerOrg ?? buyerOrg;
  const buyerOrgName = resolveOptionalString(buyerOrg?.name, "") ?? "";
  const customerName = resolveOptionalString(customerOrg?.name, buyerOrgName) ?? "";
  const isManualModificationLocked = Boolean(order?.invoiceFinalLockedAt);
  const isAssignmentModificationLocked = Boolean(options.isAssignmentModificationLocked);
  const isModificationLocked = isManualModificationLocked;
  const status = order.status; // Compatibility field; workflowStatus is authoritative.
  return {
    id: order.orderId,
    dbId: toPositiveIntOrNull(order.id),
    ownerOrgId,
    orderNumber: order.orderNumber ?? "",
    buyerOrgId: order.buyerOrgId ?? null,
    buyerOrgName,
    buyerOrgNameKo: resolveOptionalString(buyerOrg?.nameKo, "") ?? "",
    buyerOrgNameVi: resolveOptionalString(buyerOrg?.nameVi, "") ?? "",
    sellerOrgId: order.sellerOrgId ?? null,
    sellerOrgName: resolveOptionalString(sellerOrg?.name, "") ?? "",
    customerId: order.customerId ?? order.buyerOrgId ?? null,
    customerName,
    customer: customerName,
    dueDate: order.dueDate ?? "",
    status,
    confirmationStatus: resolveWorkOrderConfirmationStatus(
      order.confirmationStatus,
      "PLANNED"
    ),
    items,
    totalQuantity: toNonNegativeInt(order.totalQuantity, 0),
    currentOrderValue: options.currentOrderValue ?? { status: "MISSING_PRICE" },
    isModificationLocked,
    isManualModificationLocked,
    isAssignmentModificationLocked,
    canToggleModificationLock: false,
    modificationLockedAt: order.modificationLockedAt ?? null,
    modificationLockedBy: order.modificationLockedBy ?? "",
    invoiceFinalLockedAt: order.invoiceFinalLockedAt ?? null,
    invoiceFinalLockedBy: order.invoiceFinalLockedBy ?? "",
    invoiceFinalLockInvoiceId: order.invoiceFinalLockInvoiceId ?? null,
    invoiceFinalLockReason: order.invoiceFinalLockReason ?? "",
    invoiceFinalRecognizedQuantity: order.invoiceFinalRecognizedQuantity ?? null,
    createdAt: order.createdAt,
    updatedAt: order.updatedAt,
  };
};

const loadCurrentOrderValueByOrderDbId = async (orders: any[], db = prisma) => {
  const issuedOrderValues = await loadIssuedOrderSalesValues(db, orders);
  const result = new Map<number, any>();
  const unpriced = orders.filter(order=>!issuedOrderValues.has(order.id));
  const pairs = Array.from(new Map(unpriced.map((order) => [
    `${order?.sellerOrgId}:${order?.buyerOrgId}`,
    { manufacturerOrgId: toPositiveIntOrNull(order?.sellerOrgId), brandOrgId: toPositiveIntOrNull(order?.buyerOrgId) },
  ] as const)).values()).filter((pair) => pair.manufacturerOrgId && pair.brandOrgId);
  const styleIds = Array.from(new Set(unpriced.flatMap((order) =>
    ensureArray(order?.workOrderItems).map((item) => toPositiveIntOrNull(item?.styleId)).filter(Boolean)
  ))) as number[];
  const relationships = pairs.length && styleIds.length ? await db.orgRelationship.findMany({
    where: { OR: pairs as any },
    include: {
      salesBucketSetVersion: { include: { entries: true } },
      salesBucketOverrides: {
        where: { styleId: { in: styleIds } },
        include: { quantityBucketSetVersion: { include: { entries: true } } },
      },
      salesPriceLists: {
        where: { styleId: { in: styleIds } },
        include: { currency: true, prices: { include: { quantityBucketEntry: true } } },
      },
    },
  }) : [];
  const relationshipByPair = new Map(relationships.map((row) => [`${row.manufacturerOrgId}:${row.brandOrgId}`, row] as const));
  ensureArray(orders).forEach((order) => {
    const orderDbId = toPositiveIntOrNull(order?.id);
    if (!orderDbId) return;
    const relationship: any = relationshipByPair.get(`${order?.sellerOrgId}:${order?.buyerOrgId}`);
    result.set(orderDbId, issuedOrderValues.get(orderDbId) ?? {...calculateOrderSalesValue(order, relationship),source:'CURRENT_PRICE'});
  });
  return result;
};

const evaluateWorkerEmploymentInDateRange = ({
  joinedAt,
  leftAt,
  startDateKey,
  endDateKey,
}: {
  joinedAt?: unknown;
  leftAt?: unknown;
  startDateKey?: string | null;
  endDateKey?: string | null;
}) => {
  const normalizedStartDateKey = normalizeDateKey(startDateKey);
  const normalizedEndDateKey = normalizeDateKey(endDateKey);
  const joinedDateKey = toDateKeyInTimeZone(joinedAt, BUSINESS_TIME_ZONE);
  const leftDateKey = toDateKeyInTimeZone(leftAt, BUSINESS_TIME_ZONE);
  if (!normalizedStartDateKey || !normalizedEndDateKey) {
    return { passed: false, reason: "invalid_workDate", joinedDateKey, leftDateKey } as const;
  }
  if (joinedDateKey && joinedDateKey > normalizedEndDateKey) {
    return { passed: false, reason: "joinedAt_after_range", joinedDateKey, leftDateKey } as const;
  }
  if (leftDateKey && leftDateKey < normalizedStartDateKey) {
    return { passed: false, reason: "leftAt_before_range", joinedDateKey, leftDateKey } as const;
  }
  return { passed: true, reason: "pass", joinedDateKey, leftDateKey } as const;
};
const normalizeTimeText = (value: any): string | null => {
  if (value === null || value === undefined) return null;
  const trimmed = String(value).trim();
  if (!trimmed) return null;
  if (!/^\d{2}:\d{2}$/.test(trimmed)) return null;
  const [hoursText, minutesText] = trimmed.split(":");
  const hours = Number(hoursText);
  const minutes = Number(minutesText);
  if (!Number.isFinite(hours) || !Number.isFinite(minutes)) return null;
  if (hours < 0 || hours > 23 || minutes < 0 || minutes > 59) return null;
  return `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}`;
};
const parseTimeToMinutes = (value: any): number | null => {
  const normalized = normalizeTimeText(value);
  if (!normalized) return null;
  const [hoursText, minutesText] = normalized.split(":");
  const hours = Number(hoursText);
  const minutes = Number(minutesText);
  if (!Number.isFinite(hours) || !Number.isFinite(minutes)) return null;
  return hours * 60 + minutes;
};
const ATTENDANCE_DEFAULT_CLOCK_IN = "08:00";
const ATTENDANCE_DEFAULT_CLOCK_OUT = "18:00";
const resolveAttendanceWorkedMinuteRange = (
  clockIn: any,
  clockOut: any
): { inMinutes: number; outMinutes: number } | null => {
  const inMinutes = parseTimeToMinutes(clockIn);
  const outMinutes = parseTimeToMinutes(clockOut);
  if (inMinutes === null && outMinutes === null) return null;

  // One-sided punches are treated as the standard workday boundary.
  const resolvedInMinutes =
    inMinutes ?? parseTimeToMinutes(ATTENDANCE_DEFAULT_CLOCK_IN);
  const resolvedOutMinutes =
    outMinutes ?? parseTimeToMinutes(ATTENDANCE_DEFAULT_CLOCK_OUT);
  if (resolvedInMinutes === null || resolvedOutMinutes === null) return null;

  return {
    inMinutes: resolvedInMinutes,
    outMinutes: resolvedOutMinutes,
  };
};
const calculateWorkedSeconds = (clockIn: any, clockOut: any): number | null => {
  const resolvedRange = resolveAttendanceWorkedMinuteRange(clockIn, clockOut);
  if (!resolvedRange) return null;
  const { inMinutes, outMinutes } = resolvedRange;
  const diffMinutes =
    outMinutes >= inMinutes
      ? outMinutes - inMinutes
      : 24 * 60 - inMinutes + outMinutes;
  return Math.max(0, Math.round(diffMinutes * 60));
};

const normalizeAttendanceEntryPayloadList = (entries: any) => {
  const rows: Array<{
    workerId: number;
    clockIn: string | null;
    clockOut: string | null;
    workedSeconds: number | null;
    note: string | null;
  }> = [];
  const seenWorkerIds = new Set<number>();
  let invalidWorkerEntryIndex = -1;
  let invalidClockInEntryIndex = -1;
  let invalidClockOutEntryIndex = -1;
  let duplicateWorkerId: number | null = null;

  ensureArray(entries).forEach((entry, index) => {
    if (!entry || typeof entry !== "object") return;

    const clockInInput = resolveOptionalString(entry.clockIn, null);
    const clockOutInput = resolveOptionalString(entry.clockOut, null);
    const note = resolveOptionalString(entry.note, null);
    const hasAnyInput = typeof entry.confirmedAbsent === "boolean" || clockInInput !== null || clockOutInput !== null || note !== null;
    if (!hasAnyInput) return;

    const workerId = toPositiveIntOrNull(entry.workerId);
    if (workerId === null) {
      if (invalidWorkerEntryIndex < 0) invalidWorkerEntryIndex = index;
      return;
    }

    const clockIn = normalizeTimeText(clockInInput);
    const clockOut = normalizeTimeText(clockOutInput);
    if (clockInInput !== null && clockIn === null) {
      if (invalidClockInEntryIndex < 0) invalidClockInEntryIndex = index;
      return;
    }
    if (clockOutInput !== null && clockOut === null) {
      if (invalidClockOutEntryIndex < 0) invalidClockOutEntryIndex = index;
      return;
    }

    if (seenWorkerIds.has(workerId)) {
      duplicateWorkerId = workerId;
      return;
    }
    seenWorkerIds.add(workerId);

    rows.push({
      workerId,
      clockIn,
      clockOut,
      workedSeconds: !clockIn && !clockOut && entry.confirmedAbsent === true ? 0 : calculateWorkedSeconds(clockIn, clockOut),
      note,
    });
  });

  return {
    rows,
    invalidWorkerEntryIndex,
    invalidClockInEntryIndex,
    invalidClockOutEntryIndex,
    duplicateWorkerId,
  };
};
const normalizeHolidayDateKeyList = (holidays: any): string[] =>
  Array.from(
    new Set(
      ensureArray(holidays)
        .map((value) => normalizeDateKey(value))
        .filter((value): value is string => Boolean(value))
    )
  ).sort((left, right) => left.localeCompare(right));
const toAttendanceEntryResponse = (entry: any) => ({
  id: entry?.id ?? null,
  orgId: entry?.orgId ?? null,
  factoryId: entry?.factoryId ?? null,
  workerId: entry?.workerId ?? null,
  workDate: entry?.workDate ?? "",
  clockIn: entry?.clockIn ?? null,
  clockOut: entry?.clockOut ?? null,
  workedSeconds:
    entry?.workedSeconds == null ? null : toNonNegativeInt(entry?.workedSeconds, 0),
  note: entry?.note ?? null,
  createdAt: entry?.createdAt ?? null,
  updatedAt: entry?.updatedAt ?? null,
});
const toOptionalFiniteNumber = (value: any, fallback: any = null) => {
  if (value === undefined) return fallback;
  if (value === null || value === "") return null;
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return fallback;
  return parsed;
};
const normalizeWorkRecordPayloadList = (records: any) => {
  const rows: any[] = [];
  let invalidWorkerRecordIndex = -1;

  ensureArray(records).forEach((record, index) => {
    if (!record || typeof record !== "object") return;
    const quantity = toNonNegativeInt(record.quantity, 0);
    if (quantity <= 0) return;

    const workerId = toPositiveIntOrNull(record.workerId);
    if (!workerId) {
      if (invalidWorkerRecordIndex < 0) invalidWorkerRecordIndex = index;
      return;
    }

    rows.push({
      workerId,
      sourceRecordId: toPositiveIntOrNull(record.sourceRecordId),
      factoryId: toPositiveIntOrNull(record.factoryId),
      styleId: toPositiveIntOrNull(record.styleId),
      styleCode: resolveOptionalString(record.styleCode, null),
      styleProcessId: toPositiveIntOrNull(record.styleProcessId),
      processCode: resolveOptionalString(record.processCode, null),
      processName: resolveOptionalString(record.processName, null),
      ctSeconds: toNonNegativeInt(record.ctSeconds, 0),
      quantity,
      assignmentPlanId: toPositiveIntOrNull(record.assignmentPlanId),
    });
  });

  return { rows, invalidWorkerRecordIndex };
};
const buildCanonicalWorkRecordWriteData = ({
  orgId,
  workLogId,
  record,
  defaultCoverageStartDate = null,
  defaultCoverageEndDate = null,
}: {
  orgId: number;
  workLogId: number;
  record: any;
  defaultCoverageStartDate?: string | null;
  defaultCoverageEndDate?: string | null;
}): Prisma.WorkRecordCreateManyInput => {
  const styleId = toPositiveIntOrNull(record?.styleId);
  const styleProcessId = toPositiveIntOrNull(record?.styleProcessId);
  const assignmentPlanId = toPositiveIntOrNull(record?.assignmentPlanId);
  if (styleId === null || styleProcessId === null || assignmentPlanId === null) {
    throw createHttpError(409, "work record canonical references are required");
  }
  return {
    orgId,
    workLogId,
    workerId: toPositiveIntOrNull(record?.workerId),
    styleId,
    styleProcessId,
    effectiveCoverageStartDate:
      resolveOptionalString(record?.effectiveCoverageStartDate, null) ??
      resolveOptionalString(defaultCoverageStartDate, null),
    effectiveCoverageEndDate:
      resolveOptionalString(record?.effectiveCoverageEndDate, null) ??
      resolveOptionalString(defaultCoverageEndDate, null),
    ctSeconds: toNonNegativeInt(record?.ctSeconds, 0),
    quantity: toNonNegativeInt(record?.quantity, 0),
    assignmentPlanId,
  };
};
// Shared by both the employee (WorkRecord) and outsourcing (OutsourcedWorkRecord)
// write pipelines: resolves assignmentPlanId -> canonical style/styleProcess refs.
// Actor-specific validation (workerId vs outsourcingPartnerId) happens in the
// caller before/after this, not here.
const resolveWorkRecordCanonicalStyleRefs = async ({
  orgId,
  records,
}: {
  orgId: number;
  records: any[];
}) => {
  const normalizedRecords = ensureArray(records).filter(
    (record) => record && typeof record === "object"
  );
  if (normalizedRecords.length === 0) return [];

  const assignmentPlanIds = collectWorkRecordAssignmentPlanIds(normalizedRecords);
  const styleMetaByPlanId = await resolveAssignmentPlanStyleMetaById({
    orgId,
    assignmentPlanIds,
  });
  const normalizedWithPlanStyle = normalizedRecords.map((record) => {
    const assignmentPlanId = toPositiveIntOrNull(record?.assignmentPlanId);
    const planStyleMeta =
      assignmentPlanId !== null ? styleMetaByPlanId.get(assignmentPlanId) ?? null : null;
    const recordStyleId = toPositiveIntOrNull(record?.styleId);
    if (
      planStyleMeta?.styleId != null &&
      recordStyleId !== null &&
      recordStyleId !== planStyleMeta.styleId
    ) {
      throw createHttpError(
        409,
        `work record styleId ${recordStyleId} does not match assignment plan styleId ${planStyleMeta.styleId}`
      );
    }
    return {
      ...record,
      styleId: planStyleMeta?.styleId ?? null,
      styleCode: resolveOptionalString(planStyleMeta?.styleCode, null),
      styleName: resolveOptionalString(planStyleMeta?.styleName, null),
    };
  });

  const styleIds = collectPositiveIntSet(
    ...normalizedWithPlanStyle.map((record) => record?.styleId)
  );
  const styleProcessIds = collectPositiveIntSet(
    ...normalizedWithPlanStyle.map((record) => record?.styleProcessId)
  );

  const [styles, styleProcessRowsById] =
    await Promise.all([
    styleIds.length > 0
      ? prisma.style.findMany({
          where: { id: { in: styleIds } },
          select: {
            id: true,
            code: true,
            name: true,
          },
        })
      : Promise.resolve([]),
    styleProcessIds.length > 0
      ? prisma.styleProcess.findMany({
          where: {
            orgId,
            id: { in: styleProcessIds },
          },
          select: {
            id: true,
            styleId: true,
            processCode: true,
            processName: true,
          },
        })
      : Promise.resolve([]),
  ]);

  const styleById = new Map(styles.map((style) => [style.id, style]));
  const styleProcessById = new Map(
    styleProcessRowsById.map((row) => [Number(row.id), row])
  );
  return normalizedWithPlanStyle.map((record) => {
    const recordStyleId = toPositiveIntOrNull(record?.styleId);
    const linkedStyle =
      recordStyleId !== null ? styleById.get(recordStyleId) ?? null : null;
    const directStyleProcessId = toPositiveIntOrNull(record?.styleProcessId);
    const directStyleProcess =
      directStyleProcessId !== null
        ? styleProcessById.get(directStyleProcessId) ?? null
        : null;
    const directStyleProcessMatchesStyle =
      directStyleProcess &&
      (recordStyleId === null ||
        toPositiveIntOrNull(directStyleProcess?.styleId) === recordStyleId);
    const linkedStyleProcess =
      directStyleProcessMatchesStyle ? directStyleProcess : null;
    return {
      ...record,
      factoryId: toPositiveIntOrNull(record?.factoryId),
      styleId: recordStyleId,
      styleCode: resolveOptionalString(linkedStyle?.code, null),
      styleName: resolveOptionalString(linkedStyle?.name, null),
      styleProcessId:
        toPositiveIntOrNull(linkedStyleProcess?.id),
      processCode: resolveOptionalString(
        linkedStyleProcess?.processCode,
        null
      ),
      processName: resolveOptionalString(
        linkedStyleProcess?.processName,
        null
      ),
      processNameKo: resolveOptionalString(
        record?.processNameKo,
        null
      ),
      processNameEn: resolveOptionalString(
        record?.processNameEn,
        null
      ),
      processNameVi: resolveOptionalString(
        record?.processNameVi,
        null
      ),
    };
  });
};
const syncWorkRecordRefs = async ({
  orgId,
  records,
}: {
  orgId: number;
  records: any[];
}) => resolveWorkRecordCanonicalStyleRefs({ orgId, records });

// Outsourcing (OutsourcedWorkRecord) write pipeline - parallel to the
// employee-only normalize/build/sync functions above, but always requires an
// active garment outsourcing partner instead of a workerId, and has
// no CT/coverage concept at all.
const normalizeOutsourcedRecordPayloadList = (records: any) => {
  const rows: any[] = [];
  let invalidRecordIndex = -1;

  ensureArray(records).forEach((record, index) => {
    if (!record || typeof record !== "object") return;
    const quantity = toNonNegativeInt(record.quantity, 0);
    if (quantity <= 0) return;

    const outsourcingPartnerId = toPositiveIntOrNull(record?.outsourcingPartnerId);
    const outsourceUnitPrice = toOptionalFiniteNumber(record?.outsourceUnitPrice, null);
    if (!outsourcingPartnerId || outsourceUnitPrice === null || outsourceUnitPrice < 0) {
      if (invalidRecordIndex < 0) invalidRecordIndex = index;
      return;
    }

    rows.push({
      outsourcingPartnerId,
      sourceRecordId: toPositiveIntOrNull(record?.sourceRecordId),
      outsourceVendorName: resolveOptionalString(record?.outsourceVendorName, null),
      outsourceUnitPrice,
      factoryId: toPositiveIntOrNull(record.factoryId),
      styleId: toPositiveIntOrNull(record.styleId),
      styleCode: resolveOptionalString(record.styleCode, null),
      styleProcessId: toPositiveIntOrNull(record.styleProcessId),
      processCode: resolveOptionalString(record.processCode, null),
      processName: resolveOptionalString(record.processName, null),
      quantity,
      assignmentPlanId: toPositiveIntOrNull(record.assignmentPlanId),
    });
  });

  return { rows, invalidRecordIndex };
};
const buildCanonicalOutsourcedRecordWriteData = ({
  orgId,
  workLogId,
  record,
}: {
  orgId: number;
  workLogId: number;
  record: any;
}): Prisma.OutsourcedWorkRecordCreateManyInput => {
  const styleId = toPositiveIntOrNull(record?.styleId);
  const styleProcessId = toPositiveIntOrNull(record?.styleProcessId);
  const assignmentPlanId = toPositiveIntOrNull(record?.assignmentPlanId);
  const outsourcingPartnerId = toPositiveIntOrNull(record?.outsourcingPartnerId);
  const outsourceVendorName = resolveOptionalString(record?.outsourceVendorName, null);
  const outsourceUnitPrice = toOptionalFiniteNumber(record?.outsourceUnitPrice, null);
  if (
    styleId === null ||
    styleProcessId === null ||
    assignmentPlanId === null ||
    outsourcingPartnerId === null ||
    !outsourceVendorName ||
    outsourceUnitPrice === null
  ) {
    throw createHttpError(409, "outsourced record canonical references are required");
  }
  return {
    orgId,
    workLogId,
    outsourcingPartnerId,
    outsourceVendorName,
    outsourceUnitPrice,
    styleId,
    styleProcessId,
    quantity: toNonNegativeInt(record?.quantity, 0),
    assignmentPlanId,
  };
};
const syncOutsourcedRecordRefs = async ({
  orgId,
  records,
}: {
  orgId: number;
  records: any[];
}) => {
  const normalizedRecords = ensureArray(records).filter(
    (record) => record && typeof record === "object"
  );
  if (normalizedRecords.length === 0) return [];

  const outsourcingPartnerIds = collectPositiveIntSet(
    ...normalizedRecords.map((record) => record?.outsourcingPartnerId)
  );
  const outsourcingPartners = outsourcingPartnerIds.length > 0
    ? await prisma.organization.findMany({
        where: {
          ...garmentOutsourcingPartnerWhere(orgId),
          id: { in: outsourcingPartnerIds },
        },
        select: { id: true, name: true },
      })
    : [];
  const outsourcingPartnerById = new Map(
    outsourcingPartners.map((partner) => [partner.id, partner])
  );
  if (outsourcingPartnerById.size !== outsourcingPartnerIds.length) {
    throw createHttpError(409, "invalid process outsourcing partner");
  }

  const recordsWithVendorSnapshot = normalizedRecords.map((record) => ({
    ...record,
    outsourceVendorName:
      outsourcingPartnerById.get(toPositiveIntOrNull(record?.outsourcingPartnerId)!)?.name ??
      record?.outsourceVendorName,
  }));

  return resolveWorkRecordCanonicalStyleRefs({ orgId, records: recordsWithVendorSnapshot });
};

const attachCanonicalFieldsToWorkRecords = async ({
  orgId,
  factoryId,
  records,
  db = prisma,
}: {
  orgId: number;
  factoryId: number | null;
  records: any[];
  db?: any;
}) => {
  const normalizedRecords = ensureArray(records).filter(
    (record) => record && typeof record === "object"
  );
  if (normalizedRecords.length === 0) return [];

  const normalizedFactoryId = toPositiveIntOrNull(factoryId);
  const assignmentPlanIds = collectWorkRecordAssignmentPlanIds(normalizedRecords);
  const styleMetaByPlanId = await resolveAssignmentPlanStyleMetaById({
    orgId,
    assignmentPlanIds,
    db,
  });

  const withResolvedStyleId = normalizedRecords.map((record) => {
    const assignmentPlanId = toPositiveIntOrNull(record?.assignmentPlanId);
    const planStyleMeta =
      assignmentPlanId != null ? styleMetaByPlanId.get(assignmentPlanId) ?? null : null;
    const recordStyleId = toPositiveIntOrNull(record?.styleId);
    if (
      planStyleMeta?.styleId != null &&
      recordStyleId !== null &&
      recordStyleId !== planStyleMeta.styleId
    ) {
      throw createHttpError(
        409,
        `work record styleId ${recordStyleId} does not match assignment plan styleId ${planStyleMeta.styleId}`
      );
    }
    const nextStyleId = planStyleMeta?.styleId ?? null;
    const canonicalStyleIdSource =
      planStyleMeta?.styleId != null
        ? "AssignmentPlan.workOrderItem.styleId"
        : null;
    return {
      ...record,
      factoryId: normalizedFactoryId ?? toPositiveIntOrNull(record?.factoryId),
      styleId: nextStyleId,
      styleCode: resolveOptionalString(planStyleMeta?.styleCode, null),
      styleName: resolveOptionalString(planStyleMeta?.styleName, null),
      _canonicalStyleIdSource: canonicalStyleIdSource,
    };
  });

  // Callers that resolve a process only from an AssignmentPlan's CT snapshot (e.g. the
  // work-log Excel import) may not have a real StyleProcess.id yet, since persisted
  // snapshots do not carry styleProcessId. Backfill it here from (styleId, processCode)
  // now that styleId is resolved above, instead of leaving it null.
  const styleProcessLookupKeys = new Set<string>();
  withResolvedStyleId.forEach((record) => {
    if (toPositiveIntOrNull(record?.styleProcessId) !== null) return;
    const styleId = toPositiveIntOrNull(record?.styleId);
    const processCode = normalizeProcessCodeKey(record?.processCode);
    if (styleId === null || !processCode) return;
    styleProcessLookupKeys.add(`${styleId}:${processCode}`);
  });
  const styleProcessIdByKey = new Map<string, number>();
  if (styleProcessLookupKeys.size > 0) {
    const lookupStyleIds = Array.from(
      new Set(Array.from(styleProcessLookupKeys).map((key) => Number(key.split(":")[0])))
    );
    const candidateProcesses = await db.styleProcess.findMany({
      where: { orgId, styleId: { in: lookupStyleIds }, isActive: true },
      select: { id: true, styleId: true, processCode: true },
    });
    ensureArray(candidateProcesses).forEach((process: any) => {
      const styleId = toPositiveIntOrNull(process?.styleId);
      const processCode = normalizeProcessCodeKey(process?.processCode);
      const processId = toPositiveIntOrNull(process?.id);
      if (styleId === null || !processCode || processId === null) return;
      const key = `${styleId}:${processCode}`;
      if (!styleProcessIdByKey.has(key)) styleProcessIdByKey.set(key, processId);
    });
  }

  const result = withResolvedStyleId.map((record) => {
    const existingStyleProcessId = toPositiveIntOrNull(record?.styleProcessId);
    if (existingStyleProcessId !== null) return record;
    const styleId = toPositiveIntOrNull(record?.styleId);
    const processCode = normalizeProcessCodeKey(record?.processCode);
    if (styleId === null || !processCode) return record;
    const resolvedStyleProcessId = styleProcessIdByKey.get(`${styleId}:${processCode}`) ?? null;
    if (resolvedStyleProcessId === null) return record;
    return { ...record, styleProcessId: resolvedStyleProcessId };
  });
  const stillMissing = result.filter(
    (record) => toPositiveIntOrNull(record?.styleProcessId) === null
  );
  if (stillMissing.length > 0) {
    console.warn(
      `[attachCanonicalFieldsToWorkRecords] orgId=${orgId} styleProcessId still missing for ${stillMissing.length}/${result.length} records`,
      JSON.stringify(
        stillMissing.slice(0, 10).map((record) => ({
          assignmentPlanId: record?.assignmentPlanId ?? null,
          styleId: record?.styleId ?? null,
          styleCode: record?.styleCode ?? null,
          processCode: record?.processCode ?? null,
          rawStyleProcessId: record?.styleProcessId ?? null,
        }))
      )
    );
  }
  return result;
};

const buildWorkDateRange = (workDate: any) => {
  const normalized = normalizeDateKey(workDate);
  if (!normalized) return null;
  const startAt = new Date(`${normalized}T00:00:00`);
  if (Number.isNaN(startAt.getTime())) return null;
  const endAt = new Date(startAt);
  endAt.setDate(endAt.getDate() + 1);
  endAt.setMilliseconds(endAt.getMilliseconds() - 1);
  return { dateKey: normalized, startAt, endAt };
};
const shiftDateKeyByDays = (dateKey: string, days: number): string | null => {
  const parts = parseDateKeyParts(dateKey);
  if (!parts) return null;
  const utcDate = new Date(Date.UTC(parts.year, parts.month - 1, parts.day));
  if (Number.isNaN(utcDate.getTime())) return null;
  utcDate.setUTCDate(utcDate.getUTCDate() + Math.trunc(days));
  return utcDate.toISOString().slice(0, 10);
};

const buildWorkLogSelectWithOptionalCoverage = ({
  includeCoverage,
  includeRecords,
}: {
  includeCoverage: boolean;
  includeRecords: boolean;
}) => {
  const select: Record<string, any> = {
    id: true,
    displayDate: true,
    recordKind: true,
    factoryId: true,
    factory: {
      select: { id: true, name: true },
    },
    factoryWagePerSecond: true,
    ctBasis: true,
    workerCount: true,
    itemCount: true,
    totalCtSeconds: true,
    note: true,
    records: true,
    createdAt: true,
    updatedAt: true,
    updatedBy: true,
    workerReviews: { select: { workerId: true, noWork: true } },
  };
  if (includeCoverage) {
    select.coverageStartDate = true;
    select.coverageEndDate = true;
    select.entryMode = true;
  }
  if (includeRecords) {
    select.workRecords = WORK_LOG_RECORD_INCLUDE;
    select.outsourcedWorkRecords = WORK_LOG_OUTSOURCED_RECORD_INCLUDE;
  }
  return select;
};

const fetchWorkLogByIdWithRecordsSafe = async ({
  orgId,
  workLogId,
  recordSelect,
  warnLabel,
  recordRelationName = "workRecords",
}: {
  orgId: number;
  workLogId: number;
  recordSelect: any;
  warnLabel: string;
  recordRelationName?: "workRecords" | "outsourcedWorkRecords";
}) => {
  try {
    return await prisma.workLog.findFirst({
      where: { id: workLogId, orgId },
      select: {
        ...buildWorkLogSelectWithOptionalCoverage({
          includeCoverage: true,
          includeRecords: false,
        }),
        [recordRelationName]: recordSelect,
      },
    });
  } catch (error) {
    if (!isWorkLogCoverageMissingColumnError(error)) throw error;
    const fallbackRow = await prisma.workLog.findFirst({
      where: { id: workLogId, orgId },
      select: {
        ...buildWorkLogSelectWithOptionalCoverage({
          includeCoverage: false,
          includeRecords: false,
        }),
        [recordRelationName]: recordSelect,
      },
    });
    console.warn(
      `[${warnLabel}] orgId=${orgId} workLogId=${workLogId} missing work-log coverage columns; fallback record projection activated`
    );
    return fallbackRow;
  }
};
const findPreviousWorkLogCoverageForFactoryScope = async ({
  orgId,
  factoryId = null,
  beforeWorkDate,
}: {
  orgId: number;
  factoryId?: number | null;
  beforeWorkDate: string;
}) => {
  const normalizedBeforeWorkDate = normalizeDateKey(beforeWorkDate);
  const normalizedFactoryId = toPositiveIntOrNull(factoryId);
  if (!normalizedFactoryId || !normalizedBeforeWorkDate) {
    return null;
  }

  const pageSize = 200;
  for (let skip = 0; skip < 2000; skip += pageSize) {
    let candidates: any[] = [];
    try {
      candidates = await prisma.workLog.findMany({
        where: {
          orgId,
          ...(normalizedFactoryId ? { factoryId: normalizedFactoryId } : {}),
          displayDate: { lt: normalizedBeforeWorkDate },
        },
        select: {
          id: true,
          displayDate: true,
          coverageStartDate: true,
          coverageEndDate: true,
          entryMode: true,
          records: true,
        },
        orderBy: [{ displayDate: "desc" }, { id: "desc" }],
        skip,
        take: pageSize,
      });
    } catch (error) {
      if (!isWorkLogCoverageMissingColumnError(error)) throw error;
      candidates = await prisma.workLog.findMany({
        where: {
          orgId,
          ...(normalizedFactoryId ? { factoryId: normalizedFactoryId } : {}),
          displayDate: { lt: normalizedBeforeWorkDate },
        },
        select: {
          id: true,
          displayDate: true,
          records: true,
        },
        orderBy: [{ displayDate: "desc" }, { id: "desc" }],
        skip,
        take: pageSize,
      });
      if (skip === 0) {
        console.warn(
          `[work-log-context] orgId=${orgId} factoryId=${factoryId} missing work-log coverage columns; fallback previous-coverage query activated`
        );
      }
    }
    if (candidates.length === 0) break;

    for (const candidate of candidates) {
      const coverageEndDate = resolveWorkLogCoverageEndDate(candidate, candidate?.displayDate);
      const coverageStartDate = resolveWorkLogCoverageStartDate(
        candidate,
        coverageEndDate
      );
      return {
        workLogId: toPositiveIntOrNull(candidate?.id),
        displayDate: normalizeDateKey(candidate?.displayDate),
        coverageStartDate,
        coverageEndDate,
        entryMode: resolveWorkLogEntryMode({
          coverageStartDate,
          coverageEndDate,
          requestedEntryMode: candidate?.entryMode,
        }),
      };
    }

    if (candidates.length < pageSize) break;
  }

  return null;
};
const resolveWorkLogRecordResponses = (workLog: any) => {
  // WorkRecord/OutsourcedWorkRecord are the sole source of truth for record
  // data, chosen by WorkLog.recordKind. WorkLog.records JSON only ever stores
  // header metadata ({ factoryId, factoryName }), never row data, so it must not be
  // read here as a fallback.
  if (workLog?.recordKind === "OUTSOURCING") {
    return Array.isArray(workLog?.outsourcedWorkRecords) ? workLog.outsourcedWorkRecords : [];
  }
  if (Array.isArray(workLog?.workRecords)) {
    // Keep the relational rows intact until buildWorkLogResponseRecordList.
    // Converting here used to strip styleProcess/style relations, and the second
    // conversion then lost their display code/name.
    return workLog.workRecords;
  }
  return [];
};
const collectWorkRecordWorkerIds = (records: any): number[] =>
  Array.from(
    new Set(
      ensureArray(records)
        .map((record) => toPositiveIntOrNull(record?.workerId))
        .filter((workerId): workerId is number => workerId !== null)
    )
  );

const summarizeWorkLogRecordsForDebug = (records: any) =>
  ensureArray(records).slice(0, 5).map((record, index) => ({
    index,
    workerId: toPositiveIntOrNull(record?.workerId),
    factoryId: toPositiveIntOrNull(record?.factoryId),
    styleId: toPositiveIntOrNull(record?.styleId),
    styleCode: resolveOptionalString(record?.styleCode, null),
    processCode: resolveOptionalString(record?.processCode, null),
    quantity: toNonNegativeInt(record?.quantity, 0),
    assignmentPlanId: toPositiveIntOrNull(record?.assignmentPlanId),
  }));
const buildWorkLogRecordTraceRows = (records: any, limit = 40) =>
  ensureArray(records)
    .slice(0, limit)
    .map((record, index) => ({
      index: index + 1,
      workerId: toPositiveIntOrNull(record?.workerId),
      assignmentPlanId: toPositiveIntOrNull(record?.assignmentPlanId),
      factoryId: toPositiveIntOrNull(record?.factoryId),
      styleId: toPositiveIntOrNull(record?.styleId),
      styleCode: resolveOptionalString(record?.styleCode, null),
      processCode: resolveOptionalString(record?.processCode, null),
      quantity: toNonNegativeInt(record?.quantity, 0),
      ctSeconds: toNonNegativeInt(record?.ctSeconds, 0),
    }));
const logWorkLogRecordTrace = (label: string, records: any) => {
  const rows = buildWorkLogRecordTraceRows(records);
  if (rows.length === 0) return;
  console.log(`${label} recordRows=${rows.length}`);
  console.table(rows);
};
const summarizeWorkLogPayloadForDebug = (payload: any = {}) => {
  const records = ensureArray(payload?.records);
  return {
    workDate: normalizeDateKey(payload?.workDate),
    coverageStartDate: normalizeDateKey(payload?.coverageStartDate),
    coverageEndDate: normalizeDateKey(payload?.coverageEndDate),
    entryMode: resolveOptionalString(payload?.entryMode, null),
    factoryId: toPositiveIntOrNull(payload?.factoryId),

    workerCount: toNonNegativeInt(payload?.workerCount, 0),
    itemCount: toNonNegativeInt(payload?.itemCount, records.length),
    totalCtSeconds: toNonNegativeInt(payload?.totalCtSeconds, 0),
    noteLength: resolveOptionalString(payload?.note, "")?.length ?? 0,
    recordCount: records.length,
    assignmentPlanIds: collectWorkRecordAssignmentPlanIds(records).slice(0, 10),
    recordsPreview: summarizeWorkLogRecordsForDebug(records),
  };
};
const validateWorkLogOperationStartDateRange = ({
  coverageStartDate,
  coverageEndDate,
  operationStartDateKey = DEFAULT_FACTORY_MANAGEMENT_START_DATE_KEY,
}: {
  coverageStartDate?: string | null;
  coverageEndDate?: string | null;
  operationStartDateKey?: string | null;
}) => {
  const startDate = normalizeDateKey(coverageStartDate);
  const endDate = normalizeDateKey(coverageEndDate);
  const resolvedOperationStartDateKey =
    normalizeFactoryManagementStartDateKey(operationStartDateKey) ||
    DEFAULT_FACTORY_MANAGEMENT_START_DATE_KEY;
  if (
    (startDate && startDate < resolvedOperationStartDateKey) ||
    (endDate && endDate < resolvedOperationStartDateKey)
  ) {
    return `Work logs before ${resolvedOperationStartDateKey} are not accepted.`;
  }
  return null;
};
const createWorkLogMutationTrace = ({
  req,
  mode,
  payload,
  workLogId = null,
}: {
  req: any;
  mode: "create" | "update" | "delete";
  payload?: any;
  workLogId?: number | null;
}) => {
  const requestId = `wl-${Date.now().toString(36)}-${Math.random()
    .toString(36)
    .slice(2, 8)}`;
  const trace = {
    requestId,
    mode,
    step: "start",
    workLogId,
    payloadSummary: summarizeWorkLogPayloadForDebug(payload),
  };
  req.__workLogTrace = trace;
  console.log(
    `[work-logs:${mode}] req=${requestId} step=start`,
    trace.payloadSummary
  );
  logWorkLogRecordTrace(
    `[work-logs:${mode}] req=${requestId} step=start`,
    payload?.records
  );
  return trace;
};
const updateWorkLogMutationTrace = (
  trace: {
    requestId: string;
    mode: "create" | "update" | "delete";
    step: string;
    workLogId?: number | null;
    payloadSummary?: any;
  } | null,
  step: string,
  details: Record<string, unknown> | null = null
) => {
  if (!trace) return;
  trace.step = step;
  if (details && Object.keys(details).length > 0) {
    console.log(
      `[work-logs:${trace.mode}] req=${trace.requestId} step=${step}`,
      details
    );
    return;
  }
  console.log(`[work-logs:${trace.mode}] req=${trace.requestId} step=${step}`);
};
const trySyncAssignmentPlanSideEffectsAfterWorkLogMutation = async ({
  orgId,
  assignmentPlanIds,
  mode,
}: {
  orgId: number;
  assignmentPlanIds: any;
  mode: "create" | "update" | "delete";
}) => {
  const normalizedPlanIds = Array.from(
    new Set(
      ensureArray(assignmentPlanIds)
        .map((value) => toPositiveIntOrNull(value))
        .filter((value): value is number => value !== null)
    )
  );
  if (normalizedPlanIds.length === 0) return;

  // Important:
  // Mutating persisted board/plan schedule from work-log deltas can accumulate drift
  // when users edit or delete logs repeatedly across environments.
  // Keep schedule mutation disabled by default and rely on deterministic
  // progress snapshot recomputation for rendering.
  const shouldMutateScheduleFromWorkLogs =
    resolveOptionalString(process.env.ENABLE_WORKLOG_SCHEDULE_SYNC, "")?.toLowerCase?.() ===
    "true";
  if (shouldMutateScheduleFromWorkLogs) {
    // Work-log mutation is already committed at this point.
    // Downstream assignment sync should not flip the API response to a failure.
    try {
      await syncAssignmentSchedulesFromWorkRecordPlans({
        orgId,
        assignmentPlanIds: normalizedPlanIds,
      });
    } catch (error) {
      console.warn(
        `[work-logs:${mode}] orgId=${orgId} assignment schedule sync failed: ${getErrorMessage(
          error,
          "failed to sync assignment schedules after work-log mutation"
        )}`
      );
    }
  }

  try {
    await retryAssignmentProgress(prisma, (companyId, planIds) => persistAssignmentPlanProgressSnapshot({orgId:companyId,assignmentPlanIds:planIds}), 20, {orgId,planIds:normalizedPlanIds});
  } catch (error) {
    console.warn(
      `[work-logs:${mode}] orgId=${orgId} assignment progress snapshot sync failed: ${getErrorMessage(
        error,
        "failed to persist assignment progress snapshot after work-log mutation"
      )}`
    );
  }
};
const toEpochDayFromDateKeyForAssignmentSchedule = (
  dateKeyInput: any
): number | null => {
  const date = toUtcDateFromDateKeyForAssignmentSchedule(dateKeyInput);
  if (!date) return null;
  return Math.trunc(date.getTime() / (24 * 60 * 60 * 1000));
};

const resolveAssignmentPlanClosedAt = (plan: any) =>
  toIsoDateStringOrNull(resolveAssignmentPlanClosedAtValue(plan));

const normalizeQcPassEventSizeKey = (value: any) => {
  const raw = resolveOptionalString(value, null);
  if (!raw) return null;
  return raw.toUpperCase().replace(/\s+/g, "") || null;
};

const buildQcPassEventResponse = (event: any) => ({
  id: toPositiveIntOrNull(event?.id),
  assignmentPlanId: toPositiveIntOrNull(event?.assignmentPlanId),
  inspectedOn: normalizeDateKey(event?.inspectedOn) || null,
  passedQuantity: Math.max(0, Math.round(Number(event?.passedQuantity ?? 0) || 0)),
  colorId: toPositiveIntOrNull(event?.colorId),
  colorName:
    resolveOptionalString(event?.attrColor?.name, null) ??
    resolveOptionalString(event?.attrColor?.nameKo, null) ??
    resolveOptionalString(event?.attrColor?.code, null),
  sizeKey: normalizeQcPassEventSizeKey(event?.sizeKey),
  note: resolveOptionalString(event?.note, null),
  sourceType:
    resolveOptionalString(event?.sourceType, null) === "MIGRATED_LEGACY"
      ? "MIGRATED_LEGACY"
      : "MANUAL",
  cancelledAt: toIsoDateStringOrNull(toOptionalDateValue(event?.cancelledAt, null)),
  cancelledBy: resolveOptionalString(event?.cancelledBy, null),
  createdAt: toIsoDateStringOrNull(toOptionalDateValue(event?.createdAt, null)),
  createdBy: resolveOptionalString(event?.createdBy, null),
});

const syncAssignmentPlanQcAggregate = async ({
  orgId,
  planId,
  db = prisma,
}: {
  orgId: number;
  planId: number;
  db?: any;
}) => {
  const normalizedPlanId = toPositiveIntOrNull(planId);
  if (normalizedPlanId == null) {
    return { qcPassedTotal: 0, latestQcDate: null };
  }

  const aggregate = await db.qcPassEvent.aggregate({
    where: {
      orgId,
      assignmentPlanId: normalizedPlanId,
      cancelledAt: null,
    },
    _sum: { passedQuantity: true },
    _max: { inspectedOn: true },
  });

  const qcPassedTotal = Math.max(
    0,
    Math.round(Number(aggregate?._sum?.passedQuantity ?? 0) || 0)
  );
  const latestQcDate = normalizeDateKey(aggregate?._max?.inspectedOn) || null;

  try {
    await db.assignmentPlan.update({
      where: { id: normalizedPlanId },
      data: {
        qcPassedTotal,
        latestQcDate,
        updatedAt: new Date(),
      },
    });
  } catch (error) {
    if (!isAssignmentPlanMissingColumnError(error)) {
      throw error;
    }
    console.warn(
      "[assignment-plan][qc-aggregate] skip legacy qc summary column update (schema out of sync)"
    );
  }

  return { qcPassedTotal, latestQcDate };
};

const findAssignmentPlanForQcEvent = async ({
  orgId,
  assignmentPlanRef,
  db = prisma,
}: {
  orgId: number;
  assignmentPlanRef: any;
  db?: any;
}) => {
  const externalId = resolveOptionalString(assignmentPlanRef, null);
  if (externalId) {
    const byExternalId = await db.assignmentPlan.findFirst({
      where: { orgId, externalId },
      select: {
        id: true,
        externalId: true,
        assignmentQuantity: true,
        isCompleted: true,
        finalQuantity: true,
        completedAt: true,
        closedQty: true,
        closedAt: true,
      },
    });
    if (byExternalId) return byExternalId;
  }

  const numericId = toPositiveIntOrNull(assignmentPlanRef);
  if (numericId == null) return null;
  return db.assignmentPlan.findFirst({
    where: { orgId, id: numericId },
    select: {
      id: true,
      externalId: true,
      assignmentQuantity: true,
      isCompleted: true,
      finalQuantity: true,
      completedAt: true,
      closedQty: true,
      closedAt: true,
    },
  });
};
const allocateExtendedDurationsByPlannedRatio = (
  plannedDurations: number[],
  targetTotalDays: number
): number[] => {
  const normalizedPlanned = ensureArray(plannedDurations).map((value) =>
    Math.max(1, Math.round(Number(value) || 1))
  );
  if (normalizedPlanned.length === 0) return [];
  const plannedTotal = normalizedPlanned.reduce((sum, value) => sum + value, 0);
  if (targetTotalDays <= plannedTotal) {
    return [...normalizedPlanned];
  }

  const extraDays = targetTotalDays - plannedTotal;
  const baseAdds = normalizedPlanned.map((duration) =>
    Math.floor((duration / plannedTotal) * extraDays)
  );
  let remaining = extraDays - baseAdds.reduce((sum, value) => sum + value, 0);
  const rankedByRemainder = normalizedPlanned
    .map((duration, index) => ({
      index,
      remainder: (duration / plannedTotal) * extraDays - (baseAdds[index] || 0),
    }))
    .sort((a, b) => {
      if (b.remainder !== a.remainder) return b.remainder - a.remainder;
      return a.index - b.index;
    });
  for (let i = 0; i < rankedByRemainder.length && remaining > 0; i += 1) {
    const targetIndex = rankedByRemainder[i]!.index;
    baseAdds[targetIndex] = (baseAdds[targetIndex] || 0) + 1;
    remaining -= 1;
  }

  return normalizedPlanned.map((duration, index) => duration + (baseAdds[index] || 0));
};
const syncAssignmentSchedulesFromWorkRecordPlans = async ({
  orgId,
  assignmentPlanIds,
}: {
  orgId: number;
  assignmentPlanIds: any;
}): Promise<{ updatedAssignmentCount: number }> => {
  const normalizedPlanIds = normalizePlanIdList(assignmentPlanIds);
  if (normalizedPlanIds.length === 0) {
    return { updatedAssignmentCount: 0 };
  }

  const affectedPlans = await prisma.assignmentPlan.findMany({
      where: { orgId, id: { in: normalizedPlanIds } },
      select: { id: true, externalId: true, factoryId: true },
    });
  if (affectedPlans.length === 0) {
    return { updatedAssignmentCount: 0 };
  }

  const factoryIds = Array.from(
    new Set(
      affectedPlans
        .map((plan) => toPositiveIntOrNull(plan?.factoryId))
        .filter((factoryId): factoryId is number => factoryId !== null)
    )
  );
  if (factoryIds.length === 0) {
    return { updatedAssignmentCount: 0 };
  }

  const factoryScopePlans = await prisma.assignmentPlan.findMany({
    where: {
      orgId,
      factoryId: { in: factoryIds },
    },
    select: {
      id: true,
      externalId: true,
      factoryId: true,
      assignmentQuantity: true,
      assignmentCtSnapshot: true,
      startIndex: true,
      endIndex: true,
      startDayOffsetPercent: true,
      startDayPercent: true,
      endDayPercent: true,
    },
    orderBy: [{ factoryId: "asc" }, { startIndex: "asc" }, { id: "asc" }],
  });
  if (factoryScopePlans.length === 0) {
    return { updatedAssignmentCount: 0 };
  }

  const factoryScopePlanIds = factoryScopePlans.map((plan) => plan.id);
  const workRecordSelect = {
    assignmentPlanId: true,
    styleProcess: {
      select: {
        processCode: true,
      },
    },
    quantity: true,
    workLog: {
      select: {
        displayDate: true,
      },
    },
  } as const;
  // Union employee (WorkRecord) and outsourced (OutsourcedWorkRecord)
  // production - both advance the same assignment schedule reflow.
  const workRecords =
    factoryScopePlanIds.length > 0
      ? await Promise.all([
          prisma.workRecord.findMany({
            where: { orgId, assignmentPlanId: { in: factoryScopePlanIds } },
            select: workRecordSelect,
          }),
          prisma.outsourcedWorkRecord.findMany({
            where: { orgId, assignmentPlanId: { in: factoryScopePlanIds } },
            select: workRecordSelect,
          }),
        ]).then(([employeeRows, outsourcedRows]) => [...employeeRows, ...outsourcedRows])
      : [];

  const baselineQuantityByPlanId = factoryScopePlans.reduce((map, plan) => {
    const baselineQuantity = resolveAssignmentQuantity(plan);
    if (baselineQuantity != null && baselineQuantity > 0) {
      map.set(plan.id, baselineQuantity);
    }
    return map;
  }, new Map<number, number>());

  const processBucketsByPlanDate = new Map<
    number,
    Map<string, Map<string, number>>
  >();
  let skippedScheduleWorkRecordCount = 0;
  workRecords.forEach((record) => {
    const planId = toPositiveIntOrNull(record?.assignmentPlanId);
    if (!planId || !baselineQuantityByPlanId.has(planId)) return;
    const workDateKey = normalizeDateKey(record?.workLog?.displayDate);
    if (!workDateKey) return;
    const quantity = Math.max(0, Math.round(Number(record?.quantity ?? 0)));
    if (quantity <= 0) return;

    const processKey = resolveWorkRecordProcessBucketKeyForAssignmentSchedule(record);
    if (!processKey) {
      skippedScheduleWorkRecordCount += 1;
      return;
    }
    const byDate = processBucketsByPlanDate.get(planId) || new Map<string, Map<string, number>>();
    const byProcess =
      byDate.get(workDateKey) || new Map<string, number>();
    byProcess.set(processKey, (byProcess.get(processKey) || 0) + quantity);
    byDate.set(workDateKey, byProcess);
    processBucketsByPlanDate.set(planId, byDate);
  });
  if (skippedScheduleWorkRecordCount > 0) {
    console.warn(
      `[assignment-schedule-sync] orgId=${orgId} skipped ${skippedScheduleWorkRecordCount} work records without WorkRecord.styleProcessId`
    );
  }

  const completionDateByPlanId = new Map<number, string>();
  factoryScopePlans.forEach((plan) => {
    const baselineQuantity = baselineQuantityByPlanId.get(plan.id);
    if (baselineQuantity == null || baselineQuantity <= 0) return;
    const processKeyGroups = resolveAssignmentPlanRequiredProcessGroups(plan);
    const applicableQuantityByKey = resolveAssignmentPlanRequiredProcessApplicableQuantities(plan);

    const byDate = processBucketsByPlanDate.get(plan.id);
    if (!byDate || byDate.size === 0) return;

    const cumulativeByProcess = new Map<string, number>();
    const sortedDateKeys = Array.from(byDate.keys()).sort((a, b) => a.localeCompare(b));
    for (const dateKey of sortedDateKeys) {
      const byProcess = byDate.get(dateKey);
      if (!byProcess) continue;
      byProcess.forEach((value, processKey) => {
        cumulativeByProcess.set(
          processKey,
          (cumulativeByProcess.get(processKey) || 0) + Math.max(0, Math.round(value))
        );
      });

      const producedQuantity = resolveProducedQtyFromProcessKeyTotals({
        processTotalsByKey: cumulativeByProcess,
        processKeyGroups,
        applicableQuantityByKey,
        plannedQuantity: baselineQuantity,
      });
      if (producedQuantity >= baselineQuantity) {
        completionDateByPlanId.set(plan.id, dateKey);
        break;
      }
    }
  });

  const planByExternalId = factoryScopePlans.reduce((map, plan) => {
    if (!plan?.externalId || map.has(plan.externalId)) return map;
    map.set(plan.externalId, plan);
    return map;
  }, new Map<string, any>());
  const targetFactoryIdSet = new Set(factoryIds.map((factoryId) => String(factoryId)));

  const stateAssignments = normalizeStateAssignments(
    factoryScopePlans.map((plan) => toAssignmentPlanResponse(plan))
  );
  const changedExternalIds = new Set<string>();

  const updateAssignmentRange = ({
    entry,
    nextStartDateKey,
    nextEndDateKey,
    epochOffset,
  }: {
    entry: any;
    nextStartDateKey: string;
    nextEndDateKey: string;
    epochOffset: number | null;
  }) => {
    const nextStartEpochDay = toEpochDayFromDateKeyForAssignmentSchedule(nextStartDateKey);
    const nextEndEpochDay = toEpochDayFromDateKeyForAssignmentSchedule(nextEndDateKey);
    if (nextStartEpochDay == null || nextEndEpochDay == null) return;

    const nextStartIndexRaw =
      epochOffset == null ? toSignedInt(entry.assignment?.startIndex, 0) : nextStartEpochDay - epochOffset;
    const nextEndIndexRaw =
      epochOffset == null ? toSignedInt(entry.assignment?.endIndex, nextStartIndexRaw) : nextEndEpochDay - epochOffset;
    const nextStartIndex = Math.max(0, Math.trunc(nextStartIndexRaw));
    const nextEndIndex = Math.max(nextStartIndex, Math.trunc(nextEndIndexRaw));

    const prevStartDateKey = normalizeDateKey(entry.assignment?.startDateKey) || entry.startDateKey;
    const prevEndDateKey = normalizeDateKey(entry.assignment?.endDateKey) || entry.endDateKey;
    const prevStartIndex = toSignedInt(entry.assignment?.startIndex, 0);
    const prevEndIndex = Math.max(
      prevStartIndex,
      toSignedInt(entry.assignment?.endIndex, prevStartIndex)
    );

    const isChanged =
      prevStartDateKey !== nextStartDateKey ||
      prevEndDateKey !== nextEndDateKey ||
      prevStartIndex !== nextStartIndex ||
      prevEndIndex !== nextEndIndex;
    if (!isChanged) return;

    entry.startDateKey = nextStartDateKey;
    entry.endDateKey = nextEndDateKey;
    entry.assignment = {
      ...entry.assignment,
      startDateKey: nextStartDateKey,
      endDateKey: nextEndDateKey,
      startIndex: nextStartIndex,
      endIndex: nextEndIndex,
    };
    changedExternalIds.add(entry.externalId);
  };

  factoryIds.forEach((factoryId) => {
    const factoryIdText = String(factoryId);
    if (!targetFactoryIdSet.has(factoryIdText)) return;

    const factoryScopeCandidates = stateAssignments
      .map((assignment, stateIndex) => ({ assignment, stateIndex }))
      .filter(({ assignment }) => String(assignment?.factoryId ?? "") === factoryIdText)
      .filter(({ assignment }) => {
        const externalId = resolveAssignmentExternalId(assignment);
        if (!externalId) return false;
        const plan = planByExternalId.get(externalId);
        return Boolean(plan && Number(plan.factoryId) === Number(factoryId));
      });
    if (factoryScopeCandidates.length === 0) return;

    let missingDateCandidateCount = 0;
    const factoryScopeEntries = factoryScopeCandidates
      .map(({ assignment, stateIndex }) => {
        const externalId = resolveAssignmentExternalId(assignment);
        if (!externalId) return null;
        const plan = planByExternalId.get(externalId);
        if (!plan || Number(plan.factoryId) !== Number(factoryId)) return null;

        const startDateKey =
          normalizeDateKey(assignment?.startDateKey) ||
          normalizeDateKey(resolveAssignmentStartDateKey(assignment));
        const endDateKeyFromState = normalizeDateKey(assignment?.endDateKey);
        const startIndex = toSignedInt(assignment?.startIndex, 0);
        const endIndex = Math.max(startIndex, toSignedInt(assignment?.endIndex, startIndex));
        const fallbackSpanDays = Math.max(0, endIndex - startIndex);
        const endDateKey =
          endDateKeyFromState ||
          (startDateKey
            ? shiftDateKeyByDaysForAssignmentSchedule(startDateKey, fallbackSpanDays)
            : null);
        if (!startDateKey || !endDateKey) {
          missingDateCandidateCount += 1;
          return null;
        }

        const plannedDurationDays = Math.max(
          1,
          countDateRangeDaysInclusiveForAssignmentSchedule(startDateKey, endDateKey)
        );
        return {
          externalId,
          planId: plan.id,
          stateIndex,
          assignment: { ...assignment },
          startDateKey,
          endDateKey,
          plannedDurationDays,
          completionDateKey:
            normalizeDateKey(completionDateByPlanId.get(plan.id) || "") || null,
        };
      })
      .filter((entry): entry is any => Boolean(entry))
      .sort((a, b) => {
        const startCompare = a.startDateKey.localeCompare(b.startDateKey);
        if (startCompare !== 0) return startCompare;
        const endCompare = a.endDateKey.localeCompare(b.endDateKey);
        if (endCompare !== 0) return endCompare;
        return String(a.externalId).localeCompare(String(b.externalId));
      });
    if (missingDateCandidateCount > 0) return;
    if (factoryScopeEntries.length === 0) return;

    const anchorEpochOffsets = factoryScopeEntries
      .map((entry) => {
        const startEpochDay = toEpochDayFromDateKeyForAssignmentSchedule(entry.startDateKey);
        if (startEpochDay == null) return null;
        const startIndex = toSignedInt(entry.assignment?.startIndex, 0);
        return startEpochDay - startIndex;
      })
      .filter((value): value is number => Number.isFinite(value));
    const epochOffset = anchorEpochOffsets.length > 0 ? anchorEpochOffsets[0]! : null;

    const chains: any[][] = [];
    factoryScopeEntries.forEach((entry) => {
      const lastChain = chains.length > 0 ? chains[chains.length - 1]! : null;
      if (!lastChain || lastChain.length === 0) {
        chains.push([entry]);
        return;
      }
      const prev = lastChain[lastChain.length - 1];
      const gapFromPrev = diffDateKeysByDaysForAssignmentSchedule(
        prev.endDateKey,
        entry.startDateKey
      );
      if (gapFromPrev != null && gapFromPrev <= 1) {
        lastChain.push(entry);
        return;
      }
      chains.push([entry]);
    });

    chains.forEach((chain) => {
      let cursor = 0;
      while (cursor < chain.length) {
        const first = chain[cursor];
        if (!first?.completionDateKey) {
          cursor += 1;
          continue;
        }
        let blockEndIndex = cursor;
        while (blockEndIndex + 1 < chain.length && chain[blockEndIndex + 1]?.completionDateKey) {
          blockEndIndex += 1;
        }
        const block = chain.slice(cursor, blockEndIndex + 1);
        const oldBlockEndDateKey = block[block.length - 1]!.endDateKey;
        const blockCompletionKeys = block
          .map((entry) => normalizeDateKey(entry?.completionDateKey))
          .filter((value): value is string => Boolean(value));
        if (blockCompletionKeys.length === 0) {
          cursor = blockEndIndex + 1;
          continue;
        }
        const actualBlockEndDateKey = blockCompletionKeys.reduce((max, key) =>
          key > max ? key : max
        );
        const overrunDays = diffDateKeysByDaysForAssignmentSchedule(
          oldBlockEndDateKey,
          actualBlockEndDateKey
        );
        if (overrunDays == null || overrunDays <= 0) {
          cursor = blockEndIndex + 1;
          continue;
        }

        const uniqueCompletionDates = new Set(blockCompletionKeys);
        const shouldDistributeByRatio =
          block.length > 1 && uniqueCompletionDates.size === 1;

        if (shouldDistributeByRatio) {
          const blockStartDateKey = block[0]!.startDateKey;
          const targetTotalDays = countDateRangeDaysInclusiveForAssignmentSchedule(
            blockStartDateKey,
            actualBlockEndDateKey
          );
          if (targetTotalDays > 0) {
            const plannedDurations = block.map((entry) =>
              Math.max(
                1,
                countDateRangeDaysInclusiveForAssignmentSchedule(
                  entry.startDateKey,
                  entry.endDateKey
                )
              )
            );
            const allocatedDurations = allocateExtendedDurationsByPlannedRatio(
              plannedDurations,
              targetTotalDays
            );
            let nextStartDateKey: string | null = blockStartDateKey;
            block.forEach((entry, index) => {
              if (!nextStartDateKey) return;
              const allocatedDays = Math.max(1, allocatedDurations[index] || 1);
              const nextEndDateKey =
                shiftDateKeyByDaysForAssignmentSchedule(
                  nextStartDateKey,
                  allocatedDays - 1
                ) || nextStartDateKey;
              updateAssignmentRange({
                entry,
                nextStartDateKey,
                nextEndDateKey,
                epochOffset,
              });
              nextStartDateKey =
                shiftDateKeyByDaysForAssignmentSchedule(nextEndDateKey, 1) || null;
            });
          }
        } else {
          let nextStartDateKey: string | null = block[0]!.startDateKey;
          block.forEach((entry) => {
            if (!nextStartDateKey) return;
            const plannedDays = Math.max(
              1,
              countDateRangeDaysInclusiveForAssignmentSchedule(
                entry.startDateKey,
                entry.endDateKey
              )
            );
            const minEndDateKey =
              shiftDateKeyByDaysForAssignmentSchedule(nextStartDateKey, plannedDays - 1) ||
              nextStartDateKey;
            const completionDateKey = normalizeDateKey(entry?.completionDateKey);
            const nextEndDateKey =
              completionDateKey && completionDateKey > minEndDateKey
                ? completionDateKey
                : minEndDateKey;
            updateAssignmentRange({
              entry,
              nextStartDateKey,
              nextEndDateKey,
              epochOffset,
            });
            nextStartDateKey =
              shiftDateKeyByDaysForAssignmentSchedule(nextEndDateKey, 1) || null;
          });
        }

        const newBlockEndDateKey = block[block.length - 1]!.endDateKey;
        const shiftedDays = diffDateKeysByDaysForAssignmentSchedule(
          oldBlockEndDateKey,
          newBlockEndDateKey
        );
        if (shiftedDays != null && shiftedDays > 0) {
          for (let i = blockEndIndex + 1; i < chain.length; i += 1) {
            const target = chain[i]!;
            const shiftedStart =
              shiftDateKeyByDaysForAssignmentSchedule(target.startDateKey, shiftedDays) ||
              target.startDateKey;
            const shiftedEnd =
              shiftDateKeyByDaysForAssignmentSchedule(target.endDateKey, shiftedDays) ||
              target.endDateKey;
            updateAssignmentRange({
              entry: target,
              nextStartDateKey: shiftedStart,
              nextEndDateKey: shiftedEnd,
              epochOffset,
            });
          }
        }

        cursor = blockEndIndex + 1;
      }
    });

    factoryScopeEntries.forEach((entry) => {
      stateAssignments[entry.stateIndex] = normalizeStateAssignmentItem(entry.assignment);
    });
  });

  if (changedExternalIds.size === 0) {
    return { updatedAssignmentCount: 0 };
  }

  const nextAssignments = stateAssignments.map((assignment) => {
    const externalId = resolveAssignmentExternalId(assignment);
    if (!externalId || !changedExternalIds.has(externalId)) {
      return normalizeStateAssignmentItem(assignment);
    }
    return normalizeStateAssignmentItem({
      ...assignment,
      id: externalId,
    });
  });

  const nextAssignmentByExternalId = nextAssignments.reduce((map, item) => {
    const externalId = resolveAssignmentExternalId(item);
    if (!externalId || map.has(externalId)) return map;
    map.set(externalId, item);
    return map;
  }, new Map<string, any>());
  const planUpdates = factoryScopePlans
    .filter((plan) => changedExternalIds.has(plan.externalId))
    .map((plan) => {
      const assignment = nextAssignmentByExternalId.get(plan.externalId);
      if (!assignment) return null;
      const startIndex = toSignedInt(assignment?.startIndex, plan.startIndex);
      const endIndex = Math.max(
        startIndex,
        toSignedInt(assignment?.endIndex, Math.max(startIndex, plan.endIndex))
      );
      return {
        id: plan.id,
        data: {
          startIndex,
          endIndex,
          startDayOffsetPercent: toOptionalFloat(
            assignment?.startDayOffsetPercent,
            plan.startDayOffsetPercent ?? null
          ),
          startDayPercent: toOptionalFloat(
            assignment?.startDayPercent,
            plan.startDayPercent ?? null
          ),
          endDayPercent: toOptionalFloat(
            assignment?.endDayPercent,
            plan.endDayPercent ?? null
          ),
          updatedAt: new Date(),
        } as Prisma.AssignmentPlanUncheckedUpdateInput,
      };
    })
    .filter((item): item is { id: number; data: Prisma.AssignmentPlanUncheckedUpdateInput } =>
      Boolean(item)
    );

  if (planUpdates.length > 0) {
    await prisma.$transaction(
      planUpdates.map((row) =>
        prisma.assignmentPlan.update({
          where: { id: row.id },
          data: row.data,
        })
      )
    );
  }

  return {
    updatedAssignmentCount: changedExternalIds.size,
  };
};


const resolveWorkRecordProcessMetricFromRecord = (record: any) =>
  (() => {
    const styleProcessId = toPositiveIntOrNull(record?.styleProcessId);
    if (styleProcessId !== null) {
      return {
        processMetricKey: `styleProcess:${styleProcessId}`,
        processLabel:
          resolveWorkRecordProcessCode(record) ??
          resolveWorkRecordProcessName(record) ??
          `StyleProcess#${styleProcessId}`,
      };
    }
    return {
      processMetricKey: "",
      processLabel: "미계산 공정",
    };
  })();
const resolveWorkRecordStyleMetric = (record: any) => {
  const styleId = toPositiveIntOrNull(record?.styleId);
  if (styleId) {
    return {
      styleMetricKey: `style:${styleId}`,
      styleLabel:
        resolveWorkRecordStyleCode(record) ??
        resolveOptionalString(record?.styleName, null) ??
        `Style#${styleId}`,
    };
  }
  return { styleMetricKey: "", styleLabel: "미지정 스타일" };
};
// Scoped by assignmentPlanId (order x style), not styleId alone: the same
// style can legitimately be produced under two different orders in the
// same period, each with its own AssignmentPlan. Using styleId here used to
// flag "same actor did the same process for the same style under two
// different orders" as a false-positive duplicate. assignmentPlanId is
// mandatory on every record by the time this runs (rows without it are
// already rejected earlier in the save/import pipeline), so this still
// reliably catches a true duplicate: the same actor entering the same
// order/style/process twice.
const buildWorkRecordActorProcessSignature = (
  actorKey: string | null,
  record: any
) => {
  if (!actorKey) return null;
  const assignmentPlanId = toPositiveIntOrNull(record?.assignmentPlanId);
  if (!assignmentPlanId) return null;
  const styleProcessId = toPositiveIntOrNull(record?.styleProcessId);
  if (!styleProcessId) return null;
  return `${actorKey}::assignmentPlan:${assignmentPlanId}::style-process:${styleProcessId}`;
};
const buildWorkRecordWorkerStyleProcessSignature = (record: any) => {
  const workerId = toPositiveIntOrNull(record?.workerId);
  return buildWorkRecordActorProcessSignature(
    workerId ? `worker:${workerId}` : null,
    record
  );
};
const buildOutsourcedWorkRecordSignature = (record: any) => {
  const outsourcingPartnerId = toPositiveIntOrNull(record?.outsourcingPartnerId);
  return buildWorkRecordActorProcessSignature(
    outsourcingPartnerId ? `outsource:${outsourcingPartnerId}` : null,
    record
  );
};
const formatWorkerStyleProcessIdentityLabel = (record: any) => {
  const workerId = toPositiveIntOrNull(record?.workerId);
  const workerLabel =
    resolveOptionalString(record?.workerName, null) ??
    (workerId ? `worker#${workerId}` : "미지정 작업자");
  const styleLabel = resolveWorkRecordStyleMetric(record).styleLabel;
  const processLabel = resolveWorkRecordProcessMetricFromRecord(record).processLabel;
  return [workerLabel, styleLabel, processLabel].filter(Boolean).join(" / ");
};
const formatOutsourcedRecordIdentityLabel = (record: any) => {
  const vendorLabel = resolveOptionalString(record?.outsourceVendorName, null) ?? "미지정 거래처";
  const styleLabel = resolveWorkRecordStyleMetric(record).styleLabel;
  const processLabel = resolveWorkRecordProcessMetricFromRecord(record).processLabel;
  return [vendorLabel, styleLabel, processLabel].filter(Boolean).join(" / ");
};
const formatAssignmentPlanLabel = (plan: any) => {
  // orderNo/label dropped in Phase E - workOrder.orderNumber/style.name are
  // the only source now (see ASSIGNMENT_PLAN_DISPLAY_JOIN_INCLUDE).
  const parts = [
    resolveOptionalString(plan?.workOrder?.orderNumber, null),
    resolveOptionalString(plan?.style?.name, null),
  ].filter((part): part is string => Boolean(part));
  if (parts.length > 0) return parts.join(" · ");
  return resolveOptionalString(plan?.externalId, null) || `assignmentPlan#${plan?.id ?? "?"}`;
};
const validateAssignmentPlanPayrollLock = async ({
  orgId,
  assignmentPlanIds,
}: {
  orgId: number;
  assignmentPlanIds: number[];
}) => {
  const normalizedPlanIds = normalizePlanIdList(assignmentPlanIds);
  if (normalizedPlanIds.length === 0) {
    return { status: 200, error: null as string | null };
  }

  const plans = await prisma.assignmentPlan.findMany({
    where: { orgId, id: { in: normalizedPlanIds } },
    select: {
      id: true,
      externalId: true,
      completedAt: true,
      closedAt: true,
      productionCompletedAt: true,
      // orderNo/label dropped in Phase E - see ASSIGNMENT_PLAN_DISPLAY_JOIN_INCLUDE.
      ...ASSIGNMENT_PLAN_DISPLAY_JOIN_INCLUDE,
    },
  });
  const monthByPlanId = new Map<number, string>();
  plans.forEach((plan) => {
    const monthKey = resolveAssignmentPlanPayrollLockMonth(plan);
    if (monthKey) monthByPlanId.set(Number(plan.id), monthKey);
  });
  const lockedMonthSet = await loadLockedPayrollMonthSet(
    orgId,
    Array.from(monthByPlanId.values())
  );
  const lockedPlans = plans.filter((plan) => {
    const monthKey = monthByPlanId.get(Number(plan.id));
    return monthKey ? lockedMonthSet.has(monthKey) : false;
  });
  if (lockedPlans.length === 0) {
    return { status: 200, error: null as string | null };
  }

  const preview = lockedPlans
    .slice(0, 3)
    .map((plan) => {
      const label = formatAssignmentPlanLabel(plan);
      const monthKey = monthByPlanId.get(Number(plan.id));
      return monthKey ? `${label} [${monthKey}]` : label;
    })
    .join(", ");
  const extraText =
    lockedPlans.length > 3 ? ` (+${lockedPlans.length - 3} more)` : "";
  return {
    status: 409,
    error: `assignment plan payroll locked (${preview}${extraText})`,
  };
};
const validateWorkLogAssignmentPlanCtSnapshot = async ({
  orgId,
  factoryId,
  records,
  allowCompletedAssignmentPlanIds = [],
}: {
  orgId: number;
  factoryId: number | null;
  records: any;
  allowCompletedAssignmentPlanIds?: number[];
}) => {
  const assignmentPlanIds = collectWorkRecordAssignmentPlanIds(records);
  if (assignmentPlanIds.length === 0) {
    return { status: 200, error: null as string | null };
  }
  if (!factoryId) return { status: 400, error: "factoryId is required" };
  const allowedCompletedPlanIdSet = new Set(
    normalizePlanIdList(allowCompletedAssignmentPlanIds)
  );

  let plans: any[] = [];
  try {
    plans = await prisma.assignmentPlan.findMany({
      where: { orgId, factoryId, id: { in: assignmentPlanIds } },
      select: {
        id: true,
        externalId: true,
        factoryId: true,
        assignmentCtSnapshot: true,
        assignmentCtTotalSeconds: true,
        isCompleted: true,
        completedAt: true,
        // orderNo/label dropped in Phase E - see ASSIGNMENT_PLAN_DISPLAY_JOIN_INCLUDE.
        ...ASSIGNMENT_PLAN_DISPLAY_JOIN_INCLUDE,
      },
    });
  } catch (error) {
    if (!isAssignmentPlanMissingColumnError(error)) throw error;
    plans = await prisma.assignmentPlan.findMany({
      where: { orgId, factoryId, id: { in: assignmentPlanIds } },
      select: {
        id: true,
        externalId: true,
        factoryId: true,
        assignmentCtSnapshot: true,
        isCompleted: true,
        completedAt: true,
        ...ASSIGNMENT_PLAN_DISPLAY_JOIN_INCLUDE,
      },
    });
  }
  const planById = new Map(plans.map((plan: any) => [plan.id, plan]));

  const missingPlanIds = assignmentPlanIds.filter(
    (planId) => !planById.has(planId)
  );
  if (missingPlanIds.length > 0) {
    return {
      status: 400,
      error: `assignment plan not found (${missingPlanIds.join(",")})`,
    };
  }

  const newlySelectedCompletedPlans = plans.filter((plan) => {
    if (plan?.isCompleted !== true) return false;
    return !allowedCompletedPlanIdSet.has(Number(plan.id));
  });
  if (newlySelectedCompletedPlans.length > 0) {
    const preview = newlySelectedCompletedPlans
      .slice(0, 3)
      .map((plan) => formatAssignmentPlanLabel(plan))
      .join(", ");
    const extraText =
      newlySelectedCompletedPlans.length > 3
        ? ` (+${newlySelectedCompletedPlans.length - 3} more)`
        : "";
    return {
      status: 409,
      error: `assignment plan already completed (${preview}${extraText})`,
    };
  }

  const missingSnapshotPlans = plans.filter((plan) => {
    const ctSnapshot = resolveNormalizedAssignmentCtSnapshot(plan);
    return !ctSnapshot || resolveAssignmentCtTotalSeconds(plan) == null;
  });
  if (missingSnapshotPlans.length > 0) {
    const preview = missingSnapshotPlans
      .slice(0, 3)
      .map((plan) => formatAssignmentPlanLabel(plan))
      .join(", ");
    const extraText =
      missingSnapshotPlans.length > 3
        ? ` (+${missingSnapshotPlans.length - 3} more)`
        : "";
    return {
      status: 400,
      error: `ct snapshot required before work log (${preview}${extraText})`,
    };
  }

  return { status: 200, error: null as string | null };
};
const validateWorkLogWorkerStyleProcessDuplicates = async ({
  orgId,
  workDate,
  records,
  excludedWorkLogId = null,
  recordKind = "EMPLOYEE",
}: {
  orgId: number;
  workDate: string;
  records: any;
  excludedWorkLogId?: number | null;
  recordKind?: WorkLogRecordKindValue;
}) => {
  const buildSignature =
    recordKind === "OUTSOURCING"
      ? buildOutsourcedWorkRecordSignature
      : buildWorkRecordWorkerStyleProcessSignature;
  const formatIdentityLabel =
    recordKind === "OUTSOURCING"
      ? formatOutsourcedRecordIdentityLabel
      : formatWorkerStyleProcessIdentityLabel;

  const normalizedWorkDate = normalizeDateKey(workDate);
  if (!normalizedWorkDate) {
    return {
      status: 400,
      error: "invalid workDate",
      incomingDuplicateRows: [],
      conflictRows: [],
    };
  }

  const incomingRecords = ensureArray(records).filter(
    (record) => record && typeof record === "object"
  );
  if (incomingRecords.length === 0) {
    return {
      status: 200,
      error: null as string | null,
      incomingDuplicateRows: [],
      conflictRows: [],
    };
  }

  const firstIncomingRecordBySignature = new Map<string, any>();
  const incomingDuplicateRows: any[] = [];
  incomingRecords.forEach((record) => {
    const signature = buildSignature(record);
    if (!signature) return;
    if (firstIncomingRecordBySignature.has(signature)) {
      incomingDuplicateRows.push(record);
      return;
    }
    firstIncomingRecordBySignature.set(signature, record);
  });

  if (incomingDuplicateRows.length > 0) {
    const preview = incomingDuplicateRows
      .slice(0, 3)
      .map((record) => formatIdentityLabel(record))
      .join("; ");
    const extraText =
      incomingDuplicateRows.length > 3
        ? ` (+${incomingDuplicateRows.length - 3} more)`
        : "";
    return {
      status: 400,
      error: `duplicate worker-style-process on workDate: ${preview}${extraText}`,
      incomingDuplicateRows,
      conflictRows: [],
    };
  }

  const existingRows: any[] =
    recordKind === "OUTSOURCING"
      ? await (async () => {
          const outsourcingPartnerIds = collectPositiveIntSet(
            ...incomingRecords.map((row) => row?.outsourcingPartnerId)
          );
          if (outsourcingPartnerIds.length === 0 || firstIncomingRecordBySignature.size === 0) return [];
          return prisma.outsourcedWorkRecord.findMany({
            where: {
              orgId,
              outsourcingPartnerId: { in: outsourcingPartnerIds },
              workLog: {
                orgId,
                displayDate: normalizedWorkDate,
                ...(excludedWorkLogId ? { id: { not: excludedWorkLogId } } : {}),
              },
            },
            select: {
              outsourcingPartnerId: true,
              outsourceVendorName: true,
              styleId: true,
              styleProcessId: true,
              assignmentPlanId: true,
              quantity: true,
              workLog: { select: { id: true, displayDate: true, factory: { select: { name: true } } } },
              style: { select: { id: true, code: true, name: true } },
              styleProcess: { select: { id: true, processCode: true, processName: true } },
            } as any,
          });
        })()
      : await (async () => {
          const workerIds = collectPositiveIntSet(
            ...incomingRecords.map((record) => record?.workerId)
          );
          if (workerIds.length === 0 || firstIncomingRecordBySignature.size === 0) return [];
          return prisma.workRecord.findMany({
            where: {
              orgId,
              workerId: { in: workerIds },
              workLog: {
                orgId,
                displayDate: normalizedWorkDate,
                ...(excludedWorkLogId ? { id: { not: excludedWorkLogId } } : {}),
              },
            },
            select: {
              workerId: true,
              styleId: true,
              styleProcessId: true,
              assignmentPlanId: true,
              quantity: true,
              workLog: { select: { id: true, displayDate: true, factory: { select: { name: true } } } },
              worker: { select: { name: true } },
              style: { select: { id: true, code: true, name: true } },
              styleProcess: { select: { id: true, processCode: true, processName: true } },
            } as any,
          });
        })();

  const existingSignatureSet = new Set<string>();
  existingRows.forEach((row) => {
    const signature = buildSignature(row);
    if (signature) existingSignatureSet.add(signature);
  });

  const conflictRows = Array.from(firstIncomingRecordBySignature.entries())
    .filter(([signature]) => existingSignatureSet.has(signature))
    .map(([, record]) => record);
  if (conflictRows.length > 0) {
    const preview = conflictRows
      .slice(0, 3)
      .map((record) => formatIdentityLabel(record))
      .join("; ");
    const extraText =
      conflictRows.length > 3 ? ` (+${conflictRows.length - 3} more)` : "";
    return {
      status: 400,
      error: `duplicate worker-style-process on workDate: ${preview}${extraText}`,
      incomingDuplicateRows: [],
      conflictRows,
      existingConflictRows: existingRows.filter((row) => {
        const signature = buildSignature(row);
        return signature && firstIncomingRecordBySignature.has(signature);
      }),
    };
  }

  return {
    status: 200,
    error: null as string | null,
    incomingDuplicateRows: [],
    conflictRows: [],
  };
};
const validateWorkLogFactoryScopeWorkers = async ({ orgId, factoryId, workDate, coverageEndDate = null }: {
  orgId: number; factoryId: number | null;
  workDate: string; coverageEndDate?: string | null; workerIds: number[];
}) => {
  const date = normalizeDateKey(workDate);
  const end = normalizeDateKey(coverageEndDate) || date;
  const factoryScope = factoryId ? await prisma.factory.findFirst({ where: { id: factoryId, orgId }, select: { id: true, name: true } }) : null;
  return {
    status: !date || date > end || !factoryId ? 400 : !factoryScope ? 404 : 200,
    error: !date || date > end ? "invalid workDate" : !factoryId ? "factoryId is required" : !factoryScope ? "factory not found" : null,
    factoryScope, missingWorkerIds: [] as number[],
  };
};
const validateWorkLogWorkerEmploymentWindow = async ({
  orgId,
  factoryId,
  coverageStartDate,
  coverageEndDate,
  workerIds,
}: {
  orgId: number;
  factoryId?: number | null;
  coverageStartDate: string;
  coverageEndDate: string;
  workerIds: number[];
}) => {
  const normalizedCoverageStartDate = normalizeDateKey(coverageStartDate);
  const normalizedCoverageEndDate = normalizeDateKey(coverageEndDate);
  if (
    !normalizedCoverageStartDate ||
    !normalizedCoverageEndDate ||
    normalizedCoverageStartDate > normalizedCoverageEndDate
  ) {
    return {
      status: 400,
      error: "invalid workDate",
      invalidWorkerIds: [] as number[],
      coverageByWorkerId: new Map<
        number,
        { effectiveStartDate: string; effectiveEndDate: string }
      >(),
      adjustments: [] as WorkRecordEmploymentAdjustment[],
    };
  }

  if (workerIds.length === 0) {
    return {
      status: 200,
      error: null as string | null,
      invalidWorkerIds: [] as number[],
      coverageByWorkerId: new Map<
        number,
        { effectiveStartDate: string; effectiveEndDate: string }
      >(),
      adjustments: [] as WorkRecordEmploymentAdjustment[],
    };
  }

  const workers = await prisma.employee.findMany({
    where: {
      orgId,
      id: { in: workerIds },
      orgRole: "WORKER",
      ...(factoryId ? { factoryId } : {}),
    },
    select: {
      id: true,
      name: true,
      joinedAt: true,
      leftAt: true,
    },
  });
  const workerById = new Map<
    number,
    { name: string; joinedAt: unknown; leftAt: unknown }
  >();
  workers.forEach((worker) => {
    const workerId = toPositiveIntOrNull(worker.id);
    if (workerId === null) return;
    workerById.set(workerId, {
      name: resolveOptionalString(worker.name, "") || "",
      joinedAt: worker.joinedAt,
      leftAt: worker.leftAt,
    });
  });

  const invalidWorkerIds: number[] = [];
  const coverageByWorkerId = new Map<
    number,
    { effectiveStartDate: string; effectiveEndDate: string }
  >();
  const adjustments: WorkRecordEmploymentAdjustment[] = [];
  workerIds.forEach((workerId) => {
    const worker = workerById.get(workerId);
    if (!worker) {
      invalidWorkerIds.push(workerId);
      return;
    }
    const coverage = resolveWorkRecordEmploymentCoverage({
      coverageStartDate: normalizedCoverageStartDate,
      coverageEndDate: normalizedCoverageEndDate,
      joinedDateKey: toDateKeyInTimeZone(worker.joinedAt, BUSINESS_TIME_ZONE),
      leftDateKey: toDateKeyInTimeZone(worker.leftAt, BUSINESS_TIME_ZONE),
    });
    if (!coverage.valid) {
      invalidWorkerIds.push(workerId);
      return;
    }
    coverageByWorkerId.set(workerId, {
      effectiveStartDate: coverage.effectiveStartDate,
      effectiveEndDate: coverage.effectiveEndDate,
    });
    if (coverage.adjusted) {
      adjustments.push({
        workerId,
        workerName: worker.name,
        ...coverage,
      });
    }
  });

  return {
    status: 200,
    error: null as string | null,
    invalidWorkerIds,
    coverageByWorkerId,
    adjustments,
  };
};
const translateWorkLogErrorMessage = (error: any) => {
  const text = resolveOptionalString(error, "") || "";
  const missingAssignmentPlanMatch = text.match(
    /^records\[(\d+)\]\.assignmentPlanId is required$/
  );
  if (missingAssignmentPlanMatch) {
    const displayIndex = Number(missingAssignmentPlanMatch[1]) + 1;
    return `Work log row ${displayIndex} is missing an assignment link. Select an assignment card and save again.`;
  }
  if (!text) return "작업 기록 처리 중 오류가 발생했습니다.";
  const invalidWorkerMatch = text.match(/^records\[(\d+)\]\.workerId is required$/);
  if (invalidWorkerMatch) {
    const displayIndex = Number(invalidWorkerMatch[1]) + 1;
    return `${displayIndex}번째 작업 기록에 작업자가 없습니다. 작업자를 다시 선택해 주세요.`;
  }

  if (text === "organization not found") return "조직 정보를 찾을 수 없습니다.";
  if (text === "invalid id") return "작업 기록 ID가 올바르지 않습니다.";
  if (text === "factory not found") return "선택한 공장을 찾을 수 없습니다.";
  if (text === "work log not found") return "작업 기록을 찾을 수 없습니다.";
  if (text === "factoryId is required") return "공장을 선택해 주세요.";
  if (text === "invalid workDate") return "작업일자가 올바르지 않습니다.";
  if (text.startsWith("duplicate worker-style-process on workDate")) {
    const detail = resolveOptionalString(text.split(":").slice(1).join(":").trim(), null);
    if (detail) {
      return `같은 작업자가 같은 배정의 같은 공정을 같은 날짜에 중복 입력할 수 없습니다. (${detail})`;
    }
    return "같은 작업자가 같은 배정의 같은 공정을 같은 날짜에 중복 입력할 수 없습니다.";
  }
  if (text.startsWith("factory worker mismatch for workDate")) {
    return "선택한 작업일 기준으로 현재 공장에 속하지 않은 작업자가 포함되어 있습니다. 공장과 작업자를 다시 확인해 주세요.";
  }
  if (text.startsWith("worker employment mismatch for workDate")) {
    return "퇴사일(또는 입사일) 기준으로 입력할 수 없는 작업자가 포함되어 있습니다.";
  }
  if (text.startsWith("assignment plan not found")) {
    return "선택한 배정카드를 찾을 수 없습니다.";
  }
  if (text.startsWith("assignment plan factory mismatch")) {
    return "선택한 공장과 맞지 않는 배정카드가 포함되어 있습니다.";
  }
  if (text.startsWith("assignment plan already completed")) {
    return "이미 마감완료된 배정카드가 포함되어 있습니다. 관리자에게 확인해 주세요.";
  }
  if (text.startsWith("assignment plan payroll locked")) {
    return "급여 잠금이 끝난 배정카드가 포함되어 있어 작업기록을 수정할 수 없습니다.";
  }
  if (
    text.startsWith("ct snapshot required before work log") ||
    text.startsWith("ct agreement required before work log")
  ) {
    return "CT snapshot이 저장된 배정 카드만 작업 기록으로 저장할 수 있습니다.";
  }
  if (/records\[\d+\]\.styleId is required/i.test(text)) {
    return "작업기록의 스타일 참조(styleId)를 확정할 수 없습니다. 배정 카드와 주문 스타일 연결을 확인해 주세요.";
  }
  if (/records\[\d+\]\.styleProcessId is required/i.test(text)) {
    return "작업기록의 스타일별 공정 참조(styleProcessId)를 확정할 수 없습니다. 스타일 공정과 배정 카드 연결을 확인해 주세요.";
  }

  return text;
};
const loadWorkRecordResponseDisplayContext = async ({
  orgId,
  records,
  db = prisma,
}: {
  orgId: number | null;
  records: any;
  db?: any;
}) => {
  const normalizedOrgId = toPositiveIntOrNull(orgId);
  const normalizedRecords = ensureArray(records).filter(
    (record) => record && typeof record === "object"
  );
  if (normalizedOrgId === null || normalizedRecords.length === 0) {
    return {
      workerNameById: new Map<number, string>(),
      assignmentPlanMetaById: new Map<number, any>(),
    };
  }

  const workerIds = collectWorkRecordWorkerIds(normalizedRecords);
  const assignmentPlanIds = collectWorkRecordAssignmentPlanIds(normalizedRecords);
  const [workers, plans] = await Promise.all([
    workerIds.length > 0
      ? db.employee.findMany({
          where: { orgId: normalizedOrgId, id: { in: workerIds } },
          select: { id: true, name: true },
        })
      : Promise.resolve([]),
    assignmentPlanIds.length > 0
      ? db.assignmentPlan.findMany({
          where: { orgId: normalizedOrgId, id: { in: assignmentPlanIds } },
          select: {
            id: true,
            factoryId: true,
            // orderNo/customer/label dropped in Phase E - workOrder.orderNumber/
            // buyerOrg.name/style.name are the only source now.
            workOrder: { select: { orderNumber: true } },
            buyerOrg: { select: { name: true } },
            style: { select: { name: true } },
          },
        })
      : Promise.resolve([]),
  ]);
  const styleMetaByPlanId = await resolveAssignmentPlanStyleMetaById({
    orgId: normalizedOrgId,
    assignmentPlanIds,
    db,
  });

  const workerNameById = new Map<number, string>();
  ensureArray(workers).forEach((worker) => {
    const workerId = toPositiveIntOrNull(worker?.id);
    const workerName = resolveOptionalString(worker?.name, null);
    if (workerId === null || !workerName) return;
    workerNameById.set(workerId, workerName);
  });

  const assignmentPlanMetaById = new Map<number, any>();
  ensureArray(plans).forEach((plan) => {
    const planId = toPositiveIntOrNull(plan?.id);
    if (planId === null) return;
    const styleMeta = styleMetaByPlanId.get(planId) ?? null;
    assignmentPlanMetaById.set(planId, {
      ...plan,
      // orderNo/customer/label dropped in Phase E - resolved here from the
      // workOrder/buyerOrg/style relations fetched above instead.
      orderNo: resolveOptionalString((plan as any)?.workOrder?.orderNumber, null),
      customer: resolveOptionalString((plan as any)?.buyerOrg?.name, null),
      label: resolveOptionalString((plan as any)?.style?.name, null),
      styleId: toPositiveIntOrNull(styleMeta?.styleId),
      styleCode: resolveOptionalString(styleMeta?.styleCode, null),
      styleName: resolveOptionalString(styleMeta?.styleName, null),
    });
  });

  return {
    workerNameById,
    assignmentPlanMetaById,
  };
};
const hydrateWorkRecordResponseDisplayFields = (
  record: any,
  displayContext?: {
    workerNameById?: Map<number, string>;
    assignmentPlanMetaById?: Map<number, any>;
  } | null
) => {
  const workerId = toPositiveIntOrNull(record?.workerId);
  const assignmentPlanId = toPositiveIntOrNull(record?.assignmentPlanId);
  const workerName =
    resolveOptionalString(record?.workerName, null) ??
    (workerId !== null
      ? resolveOptionalString(displayContext?.workerNameById?.get(workerId), null)
      : null);
  const assignmentPlanMeta =
    assignmentPlanId !== null
      ? displayContext?.assignmentPlanMetaById?.get(assignmentPlanId) ??
        record?.assignmentPlan ??
        null
      : record?.assignmentPlan ?? null;

  return {
    ...record,
    workerName:
      workerName ?? resolveOptionalString(record?.worker?.name, null),
    // assignmentPlanMeta is either the pre-resolved flat map entry from
    // loadWorkRecordResponseDisplayContext (already has orderNo/customer
    // flattened from the join) or the raw WorkRecord.assignmentPlan relation
    // (WORK_RECORD_WITH_REFS_INCLUDE - only has the nested workOrder/
    // buyerOrg/style relations, no flat orderNo/customer/label columns
    // anymore). Handle both shapes.
    customerName: resolveOptionalString(
      assignmentPlanMeta?.customer ?? assignmentPlanMeta?.buyerOrg?.name,
      null
    ),
    orderNo: resolveOptionalString(
      assignmentPlanMeta?.orderNo ?? assignmentPlanMeta?.workOrder?.orderNumber,
      null
    ),
    factoryId:
      toPositiveIntOrNull(record?.factoryId) ??
      toPositiveIntOrNull(assignmentPlanMeta?.factoryId),
    styleId:
      resolveWorkRecordStyleRefId(record) ??
      toPositiveIntOrNull(assignmentPlanMeta?.styleId),
    styleCode:
      resolveWorkRecordStyleCode(record) ??
      resolveOptionalString(assignmentPlanMeta?.styleCode, null),
    styleName:
      resolveWorkRecordStyleName(record) ??
      resolveOptionalString(
        assignmentPlanMeta?.styleName ??
          assignmentPlanMeta?.label ??
          assignmentPlanMeta?.style?.name,
        null
      ),
    assignmentPlan: assignmentPlanMeta,
  };
};
const toWorkRecordResponse = (record: any) => {
  const hydrated = hydrateWorkRecordResponseDisplayFields(record);
  return {
    workerId: hydrated?.workerId ?? null,
    workerName: hydrated?.workerName ?? "",
    isOutsourced: false,
    customerName: hydrated?.customerName ?? "",
    orderNo: resolveOptionalString(hydrated?.orderNo, "") ?? "",
    factoryId: toPositiveIntOrNull(hydrated?.factoryId),
    styleRefId: resolveWorkRecordStyleRefId(hydrated),
    styleId: resolveWorkRecordStyleRefId(hydrated),
    styleCode: resolveWorkRecordStyleCode(hydrated) ?? "",
    styleName: resolveWorkRecordResponseStyleName(hydrated) ?? "",
    styleProcessId: toPositiveIntOrNull(
      hydrated?.styleProcess?.id ?? hydrated?.styleProcessId
    ),
    processCode: resolveWorkRecordProcessCode(hydrated) ?? "",
    processName: resolveWorkRecordProcessName(hydrated) ?? "",
    processNameKo: resolveOptionalString(hydrated?.processNameKo, null) ?? "",
    processNameEn: resolveOptionalString(hydrated?.processNameEn, null) ?? "",
    processNameVi: resolveOptionalString(hydrated?.processNameVi, null) ?? "",
    ctSeconds: toNonNegativeInt(hydrated?.ctSeconds, 0),
    quantity: toNonNegativeInt(hydrated?.quantity, 0),
    assignmentPlanId: hydrated?.assignmentPlanId ?? null,
    effectiveCoverageStartDate:
      normalizeDateKey(hydrated?.effectiveCoverageStartDate) || null,
    effectiveCoverageEndDate:
      normalizeDateKey(hydrated?.effectiveCoverageEndDate) || null,
  };
};
// Outsourcing (OutsourcedWorkRecord) response DTO - parallel to
// toWorkRecordResponse, but no workerId/ctSeconds/effectiveCoverage at all
// (unit-price x quantity based instead).
const toOutsourcedWorkRecordResponse = (record: any) => {
  const hydrated = hydrateWorkRecordResponseDisplayFields(record);
  const currentVendorName = resolveOptionalString(
    hydrated?.outsourcingPartner?.name,
    null
  );
  return {
    workerId: null,
    workerName: currentVendorName ?? resolveOptionalString(hydrated?.outsourceVendorName, "") ?? "",
    isOutsourced: true,
    outsourcingPartnerId: toPositiveIntOrNull(hydrated?.outsourcingPartnerId),
    outsourceVendorName: currentVendorName ?? resolveOptionalString(hydrated?.outsourceVendorName, null),
    outsourceVendorNameSnapshot: resolveOptionalString(hydrated?.outsourceVendorName, null),
    outsourceUnitPrice: toOptionalFiniteNumber(hydrated?.outsourceUnitPrice, null),
    outsourceAmount:
      Number(hydrated?.outsourceUnitPrice || 0) * toNonNegativeInt(hydrated?.quantity, 0),
    customerName: hydrated?.customerName ?? "",
    orderNo: resolveOptionalString(hydrated?.orderNo, "") ?? "",
    factoryId: toPositiveIntOrNull(hydrated?.factoryId),
    styleRefId: resolveWorkRecordStyleRefId(hydrated),
    styleId: resolveWorkRecordStyleRefId(hydrated),
    styleCode: resolveWorkRecordStyleCode(hydrated) ?? "",
    styleName: resolveWorkRecordResponseStyleName(hydrated) ?? "",
    styleProcessId: toPositiveIntOrNull(
      hydrated?.styleProcess?.id ?? hydrated?.styleProcessId
    ),
    processCode: resolveWorkRecordProcessCode(hydrated) ?? "",
    processName: resolveWorkRecordProcessName(hydrated) ?? "",
    processNameKo: resolveOptionalString(hydrated?.processNameKo, null) ?? "",
    processNameEn: resolveOptionalString(hydrated?.processNameEn, null) ?? "",
    processNameVi: resolveOptionalString(hydrated?.processNameVi, null) ?? "",
    ctSeconds: 0,
    quantity: toNonNegativeInt(hydrated?.quantity, 0),
    assignmentPlanId: hydrated?.assignmentPlanId ?? null,
    effectiveCoverageStartDate: null,
    effectiveCoverageEndDate: null,
  };
};

const resolveWorkLogEntryMode = ({
  coverageStartDate,
  coverageEndDate,
  requestedEntryMode = null,
}: {
  coverageStartDate: string | null;
  coverageEndDate: string | null;
  requestedEntryMode?: any;
}): "daily" | "period_summary" => {
  const normalizedRequested = resolveOptionalString(requestedEntryMode, null)?.toLowerCase();
  if (normalizedRequested === "daily" || normalizedRequested === "period_summary") {
    return normalizedRequested;
  }
  if (!coverageStartDate || !coverageEndDate) return "daily";
  return coverageStartDate === coverageEndDate ? "daily" : "period_summary";
};
const WORK_LOG_RECORD_KINDS = ["EMPLOYEE", "OUTSOURCING"] as const;
type WorkLogRecordKindValue = (typeof WORK_LOG_RECORD_KINDS)[number];
const normalizeWorkLogRecordKind = (
  value: any,
  fallback: WorkLogRecordKindValue = "EMPLOYEE"
): WorkLogRecordKindValue =>
  WORK_LOG_RECORD_KINDS.includes(value) ? value : fallback;
const normalizeWorkLogPayload = (payload: any = {}, fallback: any = null) => {
  const recordKind = normalizeWorkLogRecordKind(
    payload?.recordKind !== undefined ? payload.recordKind : fallback?.recordKind,
    "EMPLOYEE"
  );
  const coverageEndInput =
    payload?.coverageEndDate !== undefined
      ? payload.coverageEndDate
      : payload?.workDate !== undefined
        ? payload.workDate
        : fallback?.coverageEndDate !== undefined
          ? fallback?.coverageEndDate
          : fallback?.displayDate;
  const normalizedCoverageEndDate = normalizeDateKey(coverageEndInput) || todayDateKey();
  const coverageStartInput =
    payload?.coverageStartDate !== undefined
      ? payload.coverageStartDate
      : fallback?.coverageStartDate !== undefined
        ? fallback?.coverageStartDate
        : normalizedCoverageEndDate;
  const normalizedCoverageStartDateCandidate =
    normalizeDateKey(coverageStartInput) || normalizedCoverageEndDate;
  const normalizedCoverageStartDate =
    normalizedCoverageStartDateCandidate <= normalizedCoverageEndDate
      ? normalizedCoverageStartDateCandidate
      : normalizedCoverageEndDate;
  const entryMode = resolveWorkLogEntryMode({
    coverageStartDate: normalizedCoverageStartDate,
    coverageEndDate: normalizedCoverageEndDate,
    requestedEntryMode:
      payload?.entryMode !== undefined ? payload.entryMode : fallback?.entryMode,
  });
  const rawRecords = payload?.records !== undefined ? payload.records : fallback?.records;
  const normalizedRecords =
    recordKind === "OUTSOURCING"
      ? (() => {
          const outsourced = normalizeOutsourcedRecordPayloadList(rawRecords);
          return { rows: outsourced.rows, invalidWorkerRecordIndex: outsourced.invalidRecordIndex };
        })()
      : normalizeWorkRecordPayloadList(rawRecords);
  const records = normalizedRecords.rows;

  return {
    recordKind,
    displayDate: normalizedCoverageEndDate,
    coverageStartDate: normalizedCoverageStartDate,
    coverageEndDate: normalizedCoverageEndDate,
    entryMode,
    factoryId: toNumberOrNull(
      payload?.factoryId !== undefined ? payload.factoryId : fallback?.factoryId
    ),

    factoryName: resolveOptionalString(
      payload?.factoryName,
      fallback?.factory?.name ?? null
    ),
    factoryWagePerSecond: toOptionalFiniteNumber(
      payload?.factoryWagePerSecond,
      fallback?.factoryWagePerSecond ?? null
    ),
    ctBasis:
      resolveOptionalString(payload?.ctBasis, fallback?.ctBasis ?? "CT") ?? "CT",
    workerCount: toNonNegativeInt(
      payload?.workerCount !== undefined
        ? payload.workerCount
        : fallback?.workerCount,
      0
    ),
    itemCount: toNonNegativeInt(
      payload?.itemCount !== undefined ? payload.itemCount : fallback?.itemCount,
      0
    ),
    totalCtSeconds: toNonNegativeInt(
      payload?.totalCtSeconds !== undefined
        ? payload.totalCtSeconds
        : fallback?.totalCtSeconds,
      0
    ),
    note: resolveOptionalString(payload?.note, fallback?.note ?? null),
    records,
    invalidWorkerRecordIndex: normalizedRecords.invalidWorkerRecordIndex,
  };
};
const appendWorkLogQuantityRemark = async ({ db, orgId, records, note, excludedWorkLogId = null, reviewItems = null, comparisonItems = null, approvedBy = null, approvedAt = null, lockOrders = true }: any) => {
  const cleaned = String(note || "").replace(/\n?\[생산 수량 확인\][\s\S]*?\[\/생산 수량 확인\]/g, '').trim();
  const planIds = collectWorkRecordAssignmentPlanIds(records);
  if (!planIds.length) return cleaned || null;
  const plans = await db.assignmentPlan.findMany({ where: { orgId, id: { in: planIds } },
    select: { id: true, styleId: true, workOrderId: true, assignmentCtSnapshot: true, style: { select: { name: true } }, workOrder: { select: { orderNumber: true } } } });
  const orders = [...new Set(plans.map((p: any) => p.workOrderId).filter(Boolean))] as number[];
  if (!orders.length) return cleaned || null;
  // Serializes cumulative remarks with other writes on the same orders.
  if (lockOrders) await db.$queryRawUnsafe('SELECT id FROM "WorkOrder" WHERE "orgId"=$1 AND id=ANY($2::int[]) ORDER BY id FOR UPDATE', orgId, orders);
  const processIds = [...new Set(records.map((r: any) => r.styleProcessId).filter(Boolean))];
  const requiredIdsByPlan = new Map<number, number[]>();
  const completeRequiredPlanIds = new Set<number>();
  if (Array.isArray(comparisonItems)) plans.forEach((plan: any) => {
    const snapshot = resolveNormalizedAssignmentCtSnapshot(plan);
    const ids = ensureArray(snapshot?.processes).map((p: any) => toPositiveIntOrNull(p.styleProcessId)).filter(Boolean) as number[];
    requiredIdsByPlan.set(plan.id, ids);
    if (ids.length > 0 && ids.length === ensureArray(snapshot?.processes).length) completeRequiredPlanIds.add(plan.id);
    ids.forEach(id => { if (!processIds.includes(id)) processIds.push(id); });
  });
  const processes = await db.styleProcess.findMany({ where: { orgId, id: { in: processIds } }, select: { id: true, processCode: true, processName: true, genderScope: true } });
  const quantities = await loadStyleGenderQuantityMapForWorkOrderIds(orders, db);
  const existingWhere = { orgId, assignmentPlan: { workOrderId: { in: orders } }, styleProcessId: { in: processIds }, ...(excludedWorkLogId ? { workLogId: { not: excludedWorkLogId } } : {}) };
  const select = { quantity: true, styleProcessId: true, assignmentPlan: { select: { workOrderId: true, styleId: true } }, workLog: { select: { displayDate: true } } };
  const [employeeHistory, outsourcedHistory] = await Promise.all([db.workRecord.findMany({ where: existingWhere, select }), db.outsourcedWorkRecord.findMany({ where: existingWhere, select })]);
  const key = (orderId: any, styleId: any, processId: any) => `${orderId}:${styleId}:${processId}`;
  const incoming = new Map<string, any>();
  records.forEach((r: any) => {
    const plan = plans.find((p: any) => p.id === r.assignmentPlanId);
    const process = processes.find((p: any) => p.id === r.styleProcessId);
    if (!plan?.workOrderId || !plan.styleId || !process) return;
    const k = key(plan.workOrderId, plan.styleId, process.id);
    const group = incoming.get(k) || { plan, process, quantity: 0 };
    group.quantity += Number(r.quantity || 0);
    incoming.set(k, group);
  });
  if (Array.isArray(comparisonItems)) plans.forEach((plan: any) => {
    (requiredIdsByPlan.get(plan.id) || []).forEach(id => {
      const process = processes.find((p: any) => p.id === id);
      if (process && !incoming.has(key(plan.workOrderId, plan.styleId, id))) incoming.set(key(plan.workOrderId, plan.styleId, id), { plan, process, quantity: 0 });
    });
  });
  const remarks: string[] = [];
  for (const [k, group] of incoming) {
    const history = [...employeeHistory, ...outsourcedHistory].filter((r: any) => key(r.assignmentPlan?.workOrderId, r.assignmentPlan?.styleId, r.styleProcessId) === k);
    const previous = history.reduce((sum: number, r: any) => sum + Number(r.quantity || 0), 0);
    const target = quantities.get(`${group.plan.workOrderId}:${group.plan.styleId}`);
    if (!target) continue;
    if (target.unspecified > 0 && group.process.genderScope !== "UNISEX") continue;
    const limit = resolveStyleProcessRowApplicableQuantity(group.process, target);
    const total = previous + group.quantity;
    if (Array.isArray(comparisonItems)) comparisonItems.push({ history: history.map((r: any) => ({ date: r.workLog?.displayDate || '', quantity: Number(r.quantity || 0) })), incomingHistory: records.filter((r: any) => {
      const plan = plans.find((p: any) => p.id === r.assignmentPlanId);
      return plan?.workOrderId === group.plan.workOrderId && plan?.styleId === group.plan.styleId && r.styleProcessId === group.process.id;
    }).map((r: any) => ({ date: r.coverageEndDate || '', quantity: Number(r.quantity || 0) })), requiredSetComplete: plans.filter((p: any) => p.workOrderId === group.plan.workOrderId && p.styleId === group.plan.styleId).every((p: any) => completeRequiredPlanIds.has(p.id) && (requiredIdsByPlan.get(p.id) || []).every(id => processes.some((process: any) => process.id === id))), orderId: group.plan.workOrderId, styleId: group.plan.styleId, styleProcessId: group.process.id, orderNumber: group.plan.workOrder?.orderNumber, styleName: group.plan.style?.name, processCode: group.process.processCode, processName: group.process.processName, genderScope: group.process.genderScope, target: limit, orderQuantity: target.total, orderMaleQuantity: target.male, orderFemaleQuantity: target.female, orderUnisexQuantity: target.unisex || 0, orderUnspecifiedQuantity: target.unspecified || 0, previous, incoming: group.quantity, total, difference: total - limit, required: plans.some((p: any) => p.workOrderId === group.plan.workOrderId && p.styleId === group.plan.styleId && (requiredIdsByPlan.get(p.id) || []).includes(group.process.id)) });
    if (group.quantity <= 0 || total <= limit) continue;
    const byDate = new Map<string, number>();
    history.forEach((r: any) => { const date = r.workLog?.displayDate || ""; byDate.set(date, (byDate.get(date) || 0) + Number(r.quantity || 0)); });
    const dates = [...byDate].sort(([a], [b]) => a.localeCompare(b)).map(([date, quantity]) => `${date} ${quantity}개`).join(', ');
    const reviewKey = JSON.stringify([k, group.process.genderScope, limit, previous, group.quantity, dates]);
    const description = `주문 ${group.plan.workOrder?.orderNumber || ""} / 스타일 ${group.plan.style?.name || ""} / 공정 ${group.process.processCode} ${group.process.processName || ""}: 기존 ${previous}개${dates ? ` (${dates})` : ""} + 이번 ${group.quantity}개 = ${total}개, 주문 대상 ${limit}개 대비 ${total - limit}개 초과.`;
    if (Array.isArray(reviewItems)) reviewItems.push({ key: reviewKey, orderId: group.plan.workOrderId, styleId: group.plan.styleId, assignmentPlanIds: records.filter((r: any) => { const plan = plans.find((p: any) => p.id === r.assignmentPlanId); return plan?.workOrderId === group.plan.workOrderId && plan?.styleId === group.plan.styleId && r.styleProcessId === group.process.id; }).map((r: any) => r.assignmentPlanId), styleProcessId: group.process.id, orderNumber: group.plan.workOrder?.orderNumber, styleName: group.plan.style?.name, processCode: group.process.processCode, processName: group.process.processName, genderScope: group.process.genderScope, previous, incoming: group.quantity, target: limit, total, excess: total - limit, history: [...byDate].map(([date, quantity]) => ({ date, quantity })), description });
    remarks.push(`${description} ${approvedBy ? `이상 없음 승인: ${approvedBy} / ${approvedAt}.` : "초과 생산으로 저장함."}`);
  }
  // Rebuild just this automatic section when editing; user notes remain intact.
  return [cleaned, remarks.length ? `[생산 수량 확인]\n${remarks.join('\n')}\n[/생산 수량 확인]` : ""].filter(Boolean).join('\n') || null;
};
// A failed review rolls the entire write transaction back. Confirmation keys
// include the freshly calculated quantities, so concurrent changes require review again.
const reviewWorkLogQuantityBeforeSave = async (args: any, req: Request) => {
 const reviewItems: any[] = [];
 const note = await appendWorkLogQuantityRemark({...args, reviewItems});
 const approved = new Set(ensureArray(req.body?.approvedQuantityKeys).filter(key => typeof key === 'string'));
 const pending = reviewItems.filter(item => !approved.has(item.key));
 if (!pending.length) return note;
 const alternatives: any[] = [];
 for (const item of pending) {
  const plans = await args.db.assignmentPlan.findMany({where:{orgId:args.orgId,styleId:item.styleId,isCompleted:false,workOrderId:{not:item.orderId},factoryId:toPositiveIntOrNull(req.body?.factoryId)||undefined},select:{id:true,workOrderId:true,factoryId:true,assignmentCtSnapshot:true}});
  const seen = new Set<number>();
  const candidates = plans.filter((plan: any)=>{
   if(!plan.workOrderId||seen.has(plan.workOrderId)||!ensureArray(resolveNormalizedAssignmentCtSnapshot(plan)?.processes).some((process: any)=>Number(process.styleProcessId)===item.styleProcessId))return false;
   seen.add(plan.workOrderId);return true;
  });
  if(!candidates.length)continue;
  const affected=(record: any)=>item.assignmentPlanIds.includes(record.assignmentPlanId)&&record.styleProcessId===item.styleProcessId;
  const source=args.records.filter(affected),comparisonItems: any[]=[];
  // Compare all alternative orders in one read rather than querying each order.
  const mapped=[...args.records.filter((record: any)=>!affected(record)),...candidates.flatMap((plan: any)=>source.map((record: any)=>({...record,assignmentPlanId:plan.id})))];
  await appendWorkLogQuantityRemark({...args,records:mapped,note:null,comparisonItems,lockOrders:false});
  for(const plan of candidates){
   const comparison=comparisonItems.find(row=>row.orderId===plan.workOrderId&&row.styleId===item.styleId&&row.styleProcessId===item.styleProcessId);
   if(comparison)alternatives.push({...comparison,reviewKey:item.key,assignmentPlanId:plan.id,factoryId:plan.factoryId});
  }
 }
 throw Object.assign(new Error('WORK_QUANTITY_REVIEW_REQUIRED'),{quantityReviewItems:pending,quantityAlternatives:alternatives});
};


const combineImportedWorkRecords = (records: any[]) => {
  const combined: any[] = [];
  const sourceIndices: number[][] = [];
  const indexBySignature = new Map<string, number>();
  records.forEach((record, index) => {
    const signature = buildWorkRecordWorkerStyleProcessSignature(record);
    const targetIndex = signature ? indexBySignature.get(signature) : undefined;
    if (targetIndex === undefined) {
      if (signature) indexBySignature.set(signature, combined.length);
      combined.push({ ...record });
      sourceIndices.push([index]);
    } else {
      const total = Number(combined[targetIndex].quantity) + Number(record.quantity);
      if (!Number.isSafeInteger(total) || total > 2147483647) throw createHttpError(400, "combined import quantity is too large");
      combined[targetIndex].quantity = total;
      sourceIndices[targetIndex]!.push(index);
    }
  });
  return { records: combined, sourceIndices };
};

type WorkLogImportIssue = {
  rowNumber: number;
  sheetName: string | null;
  code: string;
  message: string;
  duplicate?: any;
};

const formatWorkLogImportIssueLocation = (row: {
  rowNumber?: number | null;
  sheetName?: string | null;
}) => {
  const parts = [
    resolveOptionalString(row?.sheetName, null),
    row?.rowNumber ? `row ${row.rowNumber}` : null,
  ].filter((part): part is string => Boolean(part));
  return parts.length > 0 ? parts.join(" / ") : "import row";
};

const buildWorkLogImportIssue = ({
  row,
  code,
  message,
}: {
  row: { rowNumber?: number | null; sheetName?: string | null };
  code: string;
  message: string;
}): WorkLogImportIssue => ({
  rowNumber: toPositiveIntOrNull(row?.rowNumber) ?? 0,
  sheetName: resolveOptionalString(row?.sheetName, null),
  code,
  message: `${formatWorkLogImportIssueLocation(row)}: ${message}`,
});

const summarizeWorkLogImportIssues = (
  issues: WorkLogImportIssue[],
  prefix = "Work-log import failed"
) => {
  const safeIssues = ensureArray(issues).filter(
    (issue) => issue && typeof issue === "object"
  ) as WorkLogImportIssue[];
  if (safeIssues.length === 0) return prefix;
  const preview = safeIssues
    .slice(0, 5)
    .map((issue) => issue.message)
    .join("; ");
  const extraCount = safeIssues.length - 5;
  return `${prefix} (${safeIssues.length} issues): ${preview}${
    extraCount > 0 ? `; +${extraCount} more` : ""
  }`;
};

const normalizeImportedWorkLogRows = (rows: any) =>
  ensureArray(rows)
    .filter((row) => row && typeof row === "object")
    .map((row: any, index: number) => {
      const rowNumber = toPositiveIntOrNull(row?.rowNumber) ?? index + 2;
      const coverageEndDate =
        normalizeDateKey(row?.coverageEndDate) ??
        normalizeDateKey(row?.workDate) ??
        null;
      const rawCoverageStartDate =
        normalizeDateKey(row?.coverageStartDate) ??
        normalizeDateKey(row?.dateStart) ??
        null;
      const coverageStartDate = rawCoverageStartDate || coverageEndDate;
      return {
        rowNumber,
        sheetName: resolveOptionalString(row?.sheetName, null),
        coverageStartDate,
        coverageEndDate,
        employeeNo: normalizeEmployeeNo(row?.employeeNo),
        employeeName: resolveOptionalString(row?.employeeName, null),
        orderNo: resolveOptionalString(row?.orderNo, null),
        styleId: resolveOptionalString(row?.styleId, null),
        processCode: resolveOptionalString(row?.processCode, null),
        quantity: toNonNegativeInt(row?.quantity, 0),
      };
    });


const resolveWorkLogImportFactoryScopeForEmployee = ({ employee }: { employee: any; coverageStartDate?: string; coverageEndDate?: string }) => {
  const factory = employee?.factory;
  return factory && Number(factory.id) === Number(employee.factoryId)
    ? { factoryScope: factory, error: null as string | null }
    : { factoryScope: null, error: "factory could not be resolved for employee" };
};

const buildWorkLogImportProcessCodeCandidates = (process: any): string[] =>
  Array.from(
    new Set(
      [
        process?.processCode,
        process?.code,
        process?.storageCode,
        process?.processKey,
      ]
        .map((value) => normalizeProcessCodeKey(value))
        .filter((value): value is string => Boolean(value))
    )
  );

const buildWorkLogImportProcessOptionIdentity = (process: any): string => {
  const codeKey = buildWorkLogImportProcessCodeCandidates(process)[0] ?? null;
  if (codeKey) return `code:${codeKey}`;
  const styleProcessId = toPositiveIntOrNull(process?.styleProcessId);
  if (styleProcessId !== null) return `style-process:${styleProcessId}`;
  const nameKey = normalizeProcessNameKey(
    process?.processName ?? process?.name ?? process?.nameEn
  );
  if (nameKey) return `name:${nameKey}`;
  return "";
};

const buildWorkLogImportOrderStyleKey = (orderKey: string, styleKey: string) =>
  `${orderKey}\u0000${styleKey}`;

const buildWorkLogImportLiveStyleProcessOptions = (plan: any) => {
  const orderQuantity = toPositiveInt(
    resolveAssignmentQuantity(plan) ??
      plan?.assignmentCtSnapshot?.quantity ??
      plan?.assignmentQuantity ??
      1,
    1
  );
  return normalizeStyleProcesses(plan?.style?.processes).map(
    (process: any, index: number) => ({
      styleProcessId: toPositiveIntOrNull(process?.styleProcessId ?? process?.id),
      processCode:
        resolveOptionalString(
          process?.code ?? process?.storageCode ?? process?.instanceId,
          null
        ) ?? `PROCESS-${index + 1}`,
      processName:
        resolveOptionalString(
          process?.name ??
            process?.processName ??
            process?.nameEn ??
            process?.nameKo ??
            process?.nameVi,
          null
        ) ?? `process ${index + 1}`,
      ctSeconds: Math.max(
        0,
        Math.round(
          Number(
            resolveStyleProcessExactStPerPieceSeconds(process, orderQuantity) ?? 0
          ) || 0
        )
      ),
    })
  );
};

const buildWorkLogImportPlanProcessOptions = (plan: any) => {
  const snapshot = resolveNormalizedAssignmentCtSnapshot(plan);
  const merged = new Map<string, any>();
  ensureArray(snapshot?.processes).forEach((process: any, index: number) => {
    const fallbackName =
      resolveOptionalString(process?.name, null) ??
      resolveOptionalString(process?.processName, null) ??
      `process ${index + 1}`;
    const option = {
      styleProcessId: toPositiveIntOrNull(process?.styleProcessId),
      processCode:
        resolveOptionalString(process?.processCode ?? process?.code, null) ??
        resolveOptionalString(process?.processKey, null),
      processName: fallbackName,
      ctSeconds: Math.max(
        0,
        Math.round(
          Number(
            process?.pieceCtSeconds ??
              process?.snapshotCtSeconds ??
              process?.ctPerPieceSeconds ??
              process?.ctSeconds
          ) || 0
        )
      ),
    };
    const identity = buildWorkLogImportProcessOptionIdentity(option);
    if (identity) merged.set(identity, option);
  });
  buildWorkLogImportLiveStyleProcessOptions(plan).forEach((option) => {
    const identity = buildWorkLogImportProcessOptionIdentity(option);
    if (!identity) return;
    const current = merged.get(identity);
    if (!current) {
      merged.set(identity, option);
      return;
    }
    merged.set(identity, {
      styleProcessId:
        toPositiveIntOrNull(option?.styleProcessId) ??
        toPositiveIntOrNull(current?.styleProcessId),
      processCode:
        resolveOptionalString(current?.processCode, null) ??
        resolveOptionalString(option?.processCode, null),
      processName:
        resolveOptionalString(current?.processName, null) ??
        resolveOptionalString(option?.processName, null),
      ctSeconds:
        Math.max(0, Math.round(Number(current?.ctSeconds ?? 0) || 0)) > 0
          ? Math.max(0, Math.round(Number(current?.ctSeconds ?? 0) || 0))
          : Math.max(0, Math.round(Number(option?.ctSeconds ?? 0) || 0)),
    });
  });
  return Array.from(merged.values());
};

const resolveWorkLogImportMatchedProcess = ({
  plan,
  processCode,
}: {
  plan: any;
  processCode: string;
}) => {
  const processToken = resolveOptionalString(processCode, null);
  if (!processToken) return null;
  const normalizedProcessCode = normalizeProcessCodeKey(processToken);
  const normalizedProcessName = normalizeProcessNameKey(processToken);
  const matches = buildWorkLogImportPlanProcessOptions(plan).filter((process) =>
      buildWorkLogImportProcessCodeCandidates(process).includes(normalizedProcessCode) ||
      normalizeProcessNameKey(process?.processName) === normalizedProcessName
  );
  if (matches.length > 1) {
    throw createHttpError(409, "ambiguous process code/name in assignment; provide a unique process code");
  }
  return matches[0] ?? null;
};

const resolveWorkLogImportAssignmentCandidate = ({
  row,
  factoryId,
  plans,
  assignmentCardsByOrderKey,
  assignmentCardsByOrderStyleKey,
}: {
  row: any;
  factoryId: number;
  plans: any[];
  assignmentCardsByOrderKey?: Map<string, any[]>;
  assignmentCardsByOrderStyleKey?: Map<string, any[]>;
}) => {
  const orderKey = normalizeComparableText(row?.orderNo);
  const styleKey = normalizeComparableText(row?.styleId);
  if (!orderKey || !styleKey || !normalizeProcessCodeKey(row?.processCode)) {
    return {
      plan: null,
      process: null,
      error: "order, style, and process are required to match an assignment",
    };
  }

  const orderCandidates = ensureArray(plans).filter(
    (plan) =>
      toPositiveIntOrNull(plan?.factoryId) === factoryId &&
      // orderNo column dropped in Phase E - workOrder.orderNumber is the only
      // source now.
      normalizeComparableText(plan?.workOrder?.orderNumber) === orderKey
  );
  if (orderCandidates.length === 0) {
    if (ensureArray(assignmentCardsByOrderKey?.get(orderKey)).length > 0) {
      return {
        plan: null,
        process: null,
        error: `order ${row.orderNo} / style ${row.styleId} has assignment cards but is not assigned to the worker factory`,
      };
    }
    return {
      plan: null,
      process: null,
      error: `order ${row.orderNo} / style ${row.styleId} has no assignment card in the worker factory`,
    };
  }

  const styleCandidates = orderCandidates.filter((plan) =>
    resolveAssignmentPlanStyleQueryValues(plan).some((value) => {
      return normalizeComparableText(value) === styleKey;
    })
  );
  if (styleCandidates.length === 0) {
    if (
      ensureArray(
        assignmentCardsByOrderStyleKey?.get(
          buildWorkLogImportOrderStyleKey(orderKey, styleKey)
        )
      ).length > 0
    ) {
      return {
        plan: null,
        process: null,
        error: `style ${row.styleId} for order ${row.orderNo} has an assignment card but is not assigned to the worker factory`,
      };
    }
    return {
      plan: null,
      process: null,
      error: `style ${row.styleId} is not assigned for order ${row.orderNo} in the worker factory`,
    };
  }

  const findProcessMatches = (candidatePlans: any[]) =>
    candidatePlans
      .map((plan) => ({
        plan,
        process: resolveWorkLogImportMatchedProcess({
          plan,
          processCode: row.processCode,
        }),
      }))
      .filter((item) => item.process !== null);
  const matches = findProcessMatches(styleCandidates);
  if (matches.length !== 1) {
    return {
      plan: null, process: null,
      error: matches.length > 1
        ? 'multiple assignment plans matched the order, style and process'
        : 'process is not assigned for this order and style in the worker factory',
    };
  }
  return { plan: matches[0]!.plan, process: matches[0]!.process, error: null as string | null };
};

const collectMissingWorkRecordAssignmentPlanLinkIndices = (records: any): number[] =>
  ensureArray(records).reduce((indices, record, index) => {
    if (!record || typeof record !== "object") return indices;
    if (toPositiveIntOrNull(record?.assignmentPlanId) !== null) return indices;
    indices.push(index);
    return indices;
  }, [] as number[]);
const collectMissingWorkRecordCanonicalRefIssues = (records: any) =>
  ensureArray(records).reduce(
    (
      issues: Array<{
        index: number;
        field: "styleId" | "styleProcessId";
      }>,
      record,
      index
    ) => {
      if (!record || typeof record !== "object") return issues;
      if (toPositiveIntOrNull(record?.styleId) === null) {
        issues.push({ index, field: "styleId" });
      }
      if (toPositiveIntOrNull(record?.styleProcessId) === null) {
        issues.push({ index, field: "styleProcessId" });
      }
      return issues;
    },
    []
  );
const stripCoverageFieldsFromWorkLogData = <T extends Record<string, any>>(
  workLogData: T
): Omit<T, "coverageStartDate" | "coverageEndDate" | "entryMode"> => {
  const {
    coverageStartDate: _coverageStartDate,
    coverageEndDate: _coverageEndDate,
    entryMode: _entryMode,
    ...rest
  } = workLogData || {};
  return rest as Omit<T, "coverageStartDate" | "coverageEndDate" | "entryMode">;
};
const buildWorkLogWriteDataWithOptionalCoverage = <T extends Record<string, any>>(
  workLogData: T,
  options: { includeCoverage: boolean }
) =>
  options.includeCoverage
    ? workLogData
    : stripCoverageFieldsFromWorkLogData(workLogData);
const buildWorkLogResponseRecordList = async ({
  orgId,
  workLog,
  recordDisplayContext = null,
}: {
  orgId: number | null;
  workLog: any;
  recordDisplayContext?: {
    workerNameById?: Map<number, string>;
    assignmentPlanMetaById?: Map<number, any>;
  } | null;
}) => {
  const sourceRecords = resolveWorkLogRecordResponses(workLog);
  if (sourceRecords.length === 0) return [];
  const displayContext =
    recordDisplayContext ??
    (await loadWorkRecordResponseDisplayContext({
      orgId,
      records: sourceRecords,
    }));
  const responseBuilder =
    workLog?.recordKind === "OUTSOURCING" ? toOutsourcedWorkRecordResponse : toWorkRecordResponse;
  return sourceRecords.map((record: any) =>
    responseBuilder(hydrateWorkRecordResponseDisplayFields(record, displayContext))
  );
};
// Outsourcing WorkLogs have no workerId/ctSeconds (OutsourcedWorkRecord is
// unit-price x quantity, not CT-based), so the employee-mode summary fields
// workerCount/totalCtSeconds are structurally meaningless there (always 0).
// The 외주 내역 list instead needs "how many vendors" and "average unit
// price", computed live from OutsourcedWorkRecord rather than stored on
// WorkLog, since there is no vendor-count/price-total column to snapshot.
const buildOutsourcedWorkLogStatsByWorkLogId = async ({
  orgId,
  workLogIds,
}: {
  orgId: number;
  workLogIds: number[];
}): Promise<Map<number, { partnerCount: number; averageUnitPrice: number | null }>> => {
  const statsByWorkLogId = new Map<
    number,
    { partnerCount: number; averageUnitPrice: number | null }
  >();
  const normalizedIds = Array.from(
    new Set(
      ensureArray(workLogIds)
        .map((id) => toPositiveIntOrNull(id))
        .filter((id): id is number => id !== null)
    )
  );
  if (normalizedIds.length === 0) return statsByWorkLogId;

  const rows = await prisma.outsourcedWorkRecord.findMany({
    where: { orgId, workLogId: { in: normalizedIds } },
    select: {
      workLogId: true,
      outsourcingPartnerId: true,
      outsourceUnitPrice: true,
      quantity: true,
    },
  });
  const partnerIdsByWorkLogId = new Map<number, Set<number>>();
  const totalAmountByWorkLogId = new Map<number, number>();
  const totalQuantityByWorkLogId = new Map<number, number>();
  rows.forEach((row) => {
    const workLogId = row.workLogId;
    const partnerIds = partnerIdsByWorkLogId.get(workLogId) ?? new Set<number>();
    partnerIds.add(row.outsourcingPartnerId);
    partnerIdsByWorkLogId.set(workLogId, partnerIds);
    const quantity = Math.max(0, Math.round(Number(row.quantity) || 0));
    const unitPrice = Math.max(0, toOptionalFiniteNumber(row.outsourceUnitPrice, 0) || 0);
    totalAmountByWorkLogId.set(
      workLogId,
      (totalAmountByWorkLogId.get(workLogId) || 0) + unitPrice * quantity
    );
    totalQuantityByWorkLogId.set(
      workLogId,
      (totalQuantityByWorkLogId.get(workLogId) || 0) + quantity
    );
  });
  normalizedIds.forEach((workLogId) => {
    const totalQuantity = totalQuantityByWorkLogId.get(workLogId) || 0;
    const totalAmount = totalAmountByWorkLogId.get(workLogId) || 0;
    statsByWorkLogId.set(workLogId, {
      partnerCount: partnerIdsByWorkLogId.get(workLogId)?.size || 0,
      averageUnitPrice: totalQuantity > 0 ? totalAmount / totalQuantity : null,
    });
  });
  return statsByWorkLogId;
};
const buildWorkLogResponseList = async ({
  orgId,
  workLogs,
}: {
  orgId: number;
  workLogs: any[];
}) => {
  const normalizedWorkLogs = ensureArray(workLogs).filter(
    (workLog) => workLog && typeof workLog === "object"
  );
  if (normalizedWorkLogs.length === 0) return [];
  const recordDisplayContext = await loadWorkRecordResponseDisplayContext({
    orgId,
    records: normalizedWorkLogs.flatMap((workLog) => resolveWorkLogRecordResponses(workLog)),
  });
  const outsourcedStatsByWorkLogId = await buildOutsourcedWorkLogStatsByWorkLogId({
    orgId,
    workLogIds: normalizedWorkLogs
      .filter((workLog) => workLog.recordKind === "OUTSOURCING")
      .map((workLog) => workLog.id),
  });
  return Promise.all(
    normalizedWorkLogs.map(async (workLog) => {
      const response = await toWorkLogResponse(workLog, { orgId, recordDisplayContext });
      if (workLog.recordKind !== "OUTSOURCING") return response;
      const stats = outsourcedStatsByWorkLogId.get(workLog.id) ?? {
        partnerCount: 0,
        averageUnitPrice: null,
      };
      return { ...response, partnerCount: stats.partnerCount, averageUnitPrice: stats.averageUnitPrice };
    })
  );
};
const toWorkLogResponse = async (
  workLog: any,
  options: {
    orgId?: number | null;
    recordDisplayContext?: {
      workerNameById?: Map<number, string>;
      assignmentPlanMetaById?: Map<number, any>;
    } | null;
  } = {}
) => {
  const coverageEndDate = resolveWorkLogCoverageEndDate(workLog, workLog?.displayDate);
  const coverageStartDate = resolveWorkLogCoverageStartDate(workLog, coverageEndDate);
  const entryMode = resolveWorkLogEntryMode({
    coverageStartDate,
    coverageEndDate,
    requestedEntryMode: workLog?.entryMode,
  });
  return {
    id: workLog.id,
    workDate: coverageEndDate || workLog.displayDate,
    coverageStartDate,
    coverageEndDate,
    entryMode,
    factoryId: workLog.factoryId ?? null,
    factoryName: resolveOptionalString(workLog.factory?.name, "") ?? "",


    factoryWagePerSecond: workLog.factoryWagePerSecond ?? null,
    ctBasis: workLog.ctBasis ?? "CT",
    workerCount: workLog.workerCount ?? 0,
    itemCount: workLog.itemCount ?? 0,
    totalCtSeconds: workLog.totalCtSeconds ?? 0,
    note: workLog.note ?? "",
    workerReviews: workLog.workerReviews ?? [],
    records: await buildWorkLogResponseRecordList({
      orgId: toPositiveIntOrNull(options.orgId),
      workLog,
      recordDisplayContext: options.recordDisplayContext ?? null,
    }),
    createdAt: workLog.createdAt,
    updatedAt: workLog.updatedAt,
    updatedBy: resolveOptionalString(workLog.updatedBy, null),
  };
};
const toWorkLogContextWorkerResponse = (row: any) => ({
  id: row?.employee?.id ?? row?.employeeId ?? null,
  orgMembershipId: row?.employee?.id ?? row?.employeeId ?? null,
  employeeNo: resolveOptionalString(row?.employee?.employeeNo, "") ?? "",
  name: resolveOptionalString(row?.employee?.name, "") ?? "",
  email: resolveOptionalString(row?.employee?.email, "") ?? "",
  factoryId: row?.employee?.factoryId ?? null,
});
const toWorkLogContextAssignmentResponse = (plan: any) => {
  const contextDateKey = normalizeDateKey(plan?._workLogContextDateKey);
  const currentSnapshot = resolveNormalizedAssignmentCtSnapshot(plan);
  const hasAssignedProcessVersion =
    toPositiveIntOrNull(plan?.styleProcessVersionId) !== null ||
    toPositiveIntOrNull(currentSnapshot?.styleProcessVersionId) !== null;
  const historicalSnapshot = ensureArray(plan?.assignmentProcessRevisionHistory)
    .map((snapshot) => normalizeAssignmentCtSnapshot(snapshot))
    .filter(Boolean)
    .sort((left, right) =>
      String(right?.effectiveFrom || "").localeCompare(String(left?.effectiveFrom || ""))
    )
    .find((snapshot) => {
      if (!contextDateKey) return false;
      const from = normalizeDateKey(snapshot?.effectiveFrom);
      const to = normalizeDateKey((snapshot as any)?.effectiveTo);
      return (!from || from <= contextDateKey) && (!to || contextDateKey <= to);
    });
  const normalizedSnapshot =
    !hasAssignedProcessVersion &&
    contextDateKey &&
    currentSnapshot?.effectiveFrom &&
    contextDateKey < currentSnapshot.effectiveFrom
      ? historicalSnapshot ?? currentSnapshot
      : currentSnapshot;
  const finalQuantity = toOptionalNonNegativeInt(plan?.finalQuantity, null);
  const closedQty = resolveAssignmentPlanClosedQty(plan);
  const closedAt = resolveAssignmentPlanClosedAt(plan);
  const closeMode =
    resolveOptionalString(plan?.closeMode, null) ??
    resolveAssignmentPlanCloseMode({
      closedQty,
      targetQty: resolveAssignmentQuantity(plan),
    });
  const closeBasis = resolveAssignmentPlanCloseBasis(plan);
  const completedAt = closedAt;
  const isCompleted = plan?.isCompleted === true;
  // Phase E (AssignmentCard/AssignmentPlan FK+join redesign): orderNo/
  // customer/label columns are gone - these joins are the only source now.
  const joinedOrderNo = resolveOptionalString(plan?.workOrder?.orderNumber, null);
  const joinedCustomer = resolveOptionalString(plan?.buyerOrg?.name, null);
  const joinedCustomerNameKo = resolveOptionalString(plan?.buyerOrg?.nameKo, null);
  const joinedCustomerNameVi = resolveOptionalString(plan?.buyerOrg?.nameVi, null);
  const joinedLabel = resolveOptionalString(plan?.style?.name, null);
  return {
    dbId: plan?.id ?? null,
    id: resolveOptionalString(plan?.externalId, "") ?? "",
    factoryId: String(plan?.factoryId ?? ""),
    factoryName: resolveOptionalString(plan?.factoryName, "") ?? "",
    styleId: joinedLabel ?? joinedOrderNo ?? "",
    styleCode: joinedLabel ?? joinedOrderNo ?? "",
    orderNo: joinedOrderNo ?? "",
    label: joinedLabel ?? "",
    customer: joinedCustomer ?? "",
    customerNameKo: joinedCustomerNameKo ?? "",
    customerNameVi: joinedCustomerNameVi ?? "",
    // colorId/colorName/color dropped in Phase D - see the comment in
    // toAssignmentPlanResponse for why these are static now.
    colorId: null,
    colorName: "",
    color: "",
    assignmentQuantity: resolveAssignmentQuantity(plan),
    assignmentCtTotalSeconds: resolveAssignmentCtTotalSeconds(plan),
    assignmentStTotalSeconds: resolvePersistedAssignmentPlanStTotalSeconds(plan),
    assignmentStSnapshot: plan?.assignmentStSnapshot ?? null,
    styleProcessVersionId: toPositiveIntOrNull(plan?.styleProcessVersionId),
    styleProcessVersionNumber: toPositiveIntOrNull(
      plan?.styleProcessVersion?.versionNumber
    ),
    styleProcessVersionConfirmedDate: normalizeDateKey(
      plan?.styleProcessVersion?.confirmedDate
    ),
    ctReviewRequired: plan?.ctReviewRequired === true,
    ctReviewedAt: plan?.ctReviewedAt ?? null,
    ctReviewedByEmployeeId: plan?.ctReviewedByEmployeeId ?? null,
    assignmentCtSnapshot: normalizedSnapshot,
    ctUpdatedBy: normalizedSnapshot?.updatedBy ?? "",
    ctUpdatedAt: normalizedSnapshot?.updatedAt ?? null,
    startIndex: plan?.startIndex ?? 0,
    endIndex: plan?.endIndex ?? 0,
    isCompleted,
    finalQuantity,
    closedQty,
    completedAt,
    closedAt,
    closeMode,
    closeBasis,
    closedBy: resolveOptionalString(plan?.closedBy, null),
  };
};
const buildWorkLogContextResponse = async ({ orgId, factoryId, workDate, coverageStartDate, recordKind = "EMPLOYEE" }: {
  orgId: number; factoryId?: number | null; workDate?: string | null;
  coverageStartDate?: string | null; recordKind?: WorkLogRecordKindValue; debug?: boolean;
   factoryName?: string | null;
}) => {
  const date = normalizeDateKey(workDate);
  const factory = factoryId ? await prisma.factory.findFirst({ where: { id: factoryId, orgId }, select: { id: true, name: true } }) : null;
  if (!factory || !date) return { factory, workers: [], assignments: [], previousCoverageEndDate: null, suggestedCoverageStartDate: null, isFirstFactoryWorkLog: true };
  const previous = await findPreviousWorkLogCoverageForFactoryScope({ orgId, factoryId: factory.id, beforeWorkDate: date });
  const period = await loadManagementPeriod(prisma,orgId,factory.id);
  assertManagedDate(date,period.startDate);
  const previousEnd = resolveWorkLogCoverageEndDate(previous, previous?.displayDate) || null;
  const previousCoverageEndDate = previousEnd && previousEnd >= period.startDate ? previousEnd : null;
  const suggestedCoverageStartDate = previousCoverageEndDate ? shiftDateKeyByDays(previousCoverageEndDate, 1) : null;
  const start = normalizeDateKey(coverageStartDate) || suggestedCoverageStartDate || date;
  const [employees, rawPlans, vendors, styleOverview] = await Promise.all([
    prisma.employee.findMany({ where: { orgId, factoryId: factory.id, orgRole: "WORKER", status: { in: ["ACTIVE", "TERMINATED", "SUSPENDED"] } }, orderBy: [{ name: "asc" }, { id: "asc" }] }),
    prisma.assignmentPlan.findMany({ where: { orgId, factoryId: factory.id, isCompleted: false }, select: { ...ASSIGNMENT_PLAN_SELECT_WITH_CLOSE, assignmentProcessRevisionHistory: true, ...ASSIGNMENT_PLAN_DISPLAY_JOIN_INCLUDE }, orderBy: [{ startIndex: "asc" }, { id: "asc" }] }),
    recordKind === "OUTSOURCING" ? prisma.organization.findMany({ where: garmentOutsourcingPartnerWhere(orgId), select: { id: true, name: true }, orderBy: [{ name: "asc" }, { id: "asc" }] }) : Promise.resolve([]),
    workLogStyleOverview(prisma,orgId,ids=>buildAssignmentPlanProgressRows(orgId,ids)),
  ]);
  const plans = await attachLiveStyleProcessMirrorsToAssignmentPlans({ orgId, plans: rawPlans });
  return {
    factory,
    workers: recordKind === "OUTSOURCING" ? vendors.map(row => ({ id: `partner:${row.id}`, partnerId: row.id, name: row.name, vendorName: row.name, isOutsourced: true })) : employees.filter(employee => evaluateWorkerEmploymentInDateRange({ joinedAt: employee.joinedAt, leftAt: employee.leftAt, startDateKey: start, endDateKey: date }).passed).map(employee => toWorkLogContextWorkerResponse({ employee })),
    styleOverview,
    assignments: plans.map(plan => toWorkLogContextAssignmentResponse({ ...plan, _workLogContextDateKey: date })),
    previousCoverageEndDate, suggestedCoverageStartDate, isFirstFactoryWorkLog: !previousCoverageEndDate,
  };
};
const loadDailyRosterWorkerIds = async (tx: any, orgId: number, factoryId: number, date: string): Promise<number[]> => {
  const employees = await tx.employee.findMany({ where: { orgId, factoryId, orgRole: 'WORKER', status: { in: ['ACTIVE', 'TERMINATED', 'SUSPENDED'] } }, select: { id: true, joinedAt: true, leftAt: true } });
  return employees.filter((employee: any) => evaluateWorkerEmploymentInDateRange({ joinedAt: employee.joinedAt, leftAt: employee.leftAt, startDateKey: date, endDateKey: date }).passed).map((employee: any) => employee.id);
};
const saveDailyWorkerReviews = async (tx: any, orgId: number, workLogId: number, normalized: any, rawReviews: unknown, isNew: boolean) => {
  const existingReviews = await tx.workLogWorkerReview.findMany({ where: { workLogId, orgId } });
  if (!isNew && existingReviews.length === 0) return;
  await tx.$queryRawUnsafe('SELECT id FROM "Factory" WHERE id=$1 AND "orgId"=$2 FOR UPDATE', normalized.factoryId, orgId);
  const other = await tx.workLog.findFirst({ where: { orgId, factoryId: normalized.factoryId, recordKind: 'EMPLOYEE', displayDate: normalized.displayDate, id: { not: workLogId } }, select: { id: true } });
  if (other) throw createHttpError(409, 'A work log already exists for this factory and day. Open the existing work log.');
  // Manual creates and edits preserve saved reviews without requiring a roster.
  // Only the explicit import path validates and writes worker reviews.
  if (rawReviews === undefined) return;
  const workerIds = await loadDailyRosterWorkerIds(tx, orgId, normalized.factoryId, normalized.displayDate);
  const reviews = Array.isArray(rawReviews) ? rawReviews.map(row => ({ workerId: Number(row?.workerId), noWork: row?.noWork })) : [];
  const error = validateDailyWorkLogRoster({ workerIds, records: normalized.records, reviews });
  if (error || workerIds.length === 0) throw createHttpError(400, 'Complete all workers for the selected factory and day, or explicitly confirm no work for each worker without production.');
  await tx.workLogWorkerReview.deleteMany({ where: { workLogId, orgId } });
  await tx.workLogWorkerReview.createMany({ data: reviews.map(review => ({ ...review, workLogId, orgId })) });
};

const resolveWorkLogUpdatedBy = async (orgId: number, req: Request): Promise<string | null> => {
  const requesterEmail = resolveOptionalString(getRequesterEmail(req), null);
  if (!requesterEmail) return null;

  const employee = await prisma.employee.findFirst({
    where: {
      orgId,
      email: requesterEmail,
    },
  });

  const employeeName = resolveOptionalString(employee?.name, null);
  if (employeeName) return employeeName;
  return requesterEmail;
};
const resolveAssignmentExternalId = (item: any): string | null =>
  resolveOptionalString(item?.id ?? item?.externalId, null);
const toComparableAssignmentCtSnapshot = (snapshot: any) => {
  if (!snapshot || typeof snapshot !== "object" || Array.isArray(snapshot)) {
    return null;
  }
  const {
    updatedAt: _updatedAt,
    updatedBy: _updatedBy,
    unresolvedProcessKeys: _unresolvedProcessKeys,
    coverageIncomplete: _coverageIncomplete,
    ...rest
  } = snapshot;
  return rest;
};
const resolveAssignmentCtSnapshotProcessSeconds = (process: any): number | null =>
  toOptionalProcessSeconds(
    process?.pieceCtSeconds ??
      process?.snapshotCtSeconds ??
      process?.ctPerPieceSeconds ??
      process?.ctSeconds
  );

const resolveAssignmentCtTotalSeconds = (item: any) => {
  const snapshot = resolveNormalizedAssignmentCtSnapshot(item);
  if (snapshot?.assignmentCtTotalSeconds != null) {
    return Math.max(0, Math.round(Number(snapshot.assignmentCtTotalSeconds) || 0));
  }
  const ctTotalSeconds = toOptionalNonNegativeInt(
    item?.assignmentCtTotalSeconds ?? item?.ctTotalSeconds,
    null
  );
  if (ctTotalSeconds != null) return ctTotalSeconds;
  return null;
};
const resolveStateAssignmentStTotalSeconds = (item: any): number | null => {
  const canonical = toOptionalNonNegativeInt(item?.stTotalSeconds, null);
  if (canonical != null && canonical > 0) return canonical;
  const compatibility = toOptionalNonNegativeInt(
    item?.assignmentStTotalSeconds,
    null
  );
  if (compatibility != null && compatibility > 0) return compatibility;
  return canonical ?? compatibility ?? null;
};
const resolveComparableAssignmentStTotalSeconds = (item: any): number | null => {
  const stateStTotalSeconds = resolveStateAssignmentStTotalSeconds(item);
  if (stateStTotalSeconds != null && stateStTotalSeconds > 0) {
    return stateStTotalSeconds;
  }
  const persistedStTotalSeconds = resolvePersistedAssignmentPlanStTotalSeconds(item);
  if (persistedStTotalSeconds != null && persistedStTotalSeconds > 0) {
    return persistedStTotalSeconds;
  }
  return stateStTotalSeconds ?? persistedStTotalSeconds ?? null;
};

const normalizeStateAssignmentItem = (item: any): any => {
  if (!item || typeof item !== "object") return item;
  const externalId = resolveAssignmentExternalId(item);
  const ctTotalSeconds = resolveAssignmentCtTotalSeconds(item);
  const stTotalSeconds = resolveStateAssignmentStTotalSeconds(item);
  const version = toNonNegativeInt(item?.version, 0);
  const versionUpdatedAt = toIsoDateStringOrNull(item?.versionUpdatedAt);
  const assignmentCtSnapshot = resolveNormalizedAssignmentCtSnapshot(item);
  const {
    ctSnapshot: _ctSnapshot,
    assignmentCtSnapshot: _assignmentCtSnapshot,
    assignmentStTotalSeconds: _assignmentStTotalSeconds,
    proposalSeconds: _proposalSeconds,
    ctStatus: _ctStatus,
    ctSource: _ctSource,
    ctAgreedBy: _ctAgreedBy,
    ctAgreedAt: _ctAgreedAt,
    ctNote: _ctNote,
    ctSentAt: _ctSentAt,
    ctEscalatedAt: _ctEscalatedAt,
    ctEscalationReason: _ctEscalationReason,
    ctEscalationTargetRole: _ctEscalationTargetRole,
    ctEscalationStatus: _ctEscalationStatus,
    ctAgreedSnapshot: _ctAgreedSnapshot,
    ctOverride: _ctOverride,
    plannedQuantity: _plannedQuantity,
    plannedStTotalSeconds: _plannedStTotalSeconds,
    remainingStTotalSeconds: _remainingStTotalSeconds,
    completedStTotalSeconds: _completedStTotalSeconds,
    progressBasis: _progressBasis,
    plannedAtTotalSeconds: _plannedAtTotalSeconds,
    completedAtTotalSeconds: _completedAtTotalSeconds,
    atProgressRatio: _atProgressRatio,
    isAtProgressUnknown: _isAtProgressUnknown,
    progressPercent: _progressPercent,
    schedulerProgressPercent: _schedulerProgressPercent,
    operationalProgressPercent: _operationalProgressPercent,
    operationalProgressRatio: _operationalProgressRatio,
    producedRatio: _producedRatio,
    progressForRemainingRatio: _progressForRemainingRatio,
    progressImbalanceGapRatio: _progressImbalanceGapRatio,
    hasProgressImbalanceWarning: _hasProgressImbalanceWarning,
    producedQuantity: _producedQuantity,
    candidateEndDate: _candidateEndDate,
    renderStartDate: _renderStartDate,
    renderEndDate: _renderEndDate,
    actualProducedCompletedAt: _actualProducedCompletedAt,
    forecastCompletedAt: _forecastCompletedAt,
    forecastBasis: _forecastBasis,
    firstWorkDate: _firstWorkDate,
    lastWorkDate: _lastWorkDate,
    elapsedDays: _elapsedDays,
    confidence: _confidence,
    scheduleStatus: _scheduleStatus,
    isStUnknown: _isStUnknown,
    isProgressUnknown: _isProgressUnknown,
    useRenderDateRange: _useRenderDateRange,
    renderStartIndex: _renderStartIndex,
    renderEndIndex: _renderEndIndex,
    workProgressPercent: _workProgressPercent,
    qcDisplayQuantity: _qcDisplayQuantity,
    qcProgressPercent: _qcProgressPercent,
    completionDateIsEstimated: _completionDateIsEstimated,
    queuePosition: _queuePosition,
    queueStatus: _queueStatus,
    estimatedRemainingWorkDays: _estimatedRemainingWorkDays,
    forecastStartDateKey: _forecastStartDateKey,
    forecastEndDateKey: _forecastEndDateKey,
    statusType: _statusType,
    hasOrphanWorkRecords: _hasOrphanWorkRecords,
    ...rest
  } = item;

  return {
    ...rest,
    ...(externalId ? { id: externalId } : {}),
    ctTotalSeconds,
    assignmentCtSnapshot,
    stTotalSeconds,
    version,
    versionUpdatedAt,
  };
};
const normalizeStateAssignments = (items: any): any[] =>
  ensureArray(items).map((item) => normalizeStateAssignmentItem(item));

const toStableJsonText = (value: any): string => {
  if (value === null || value === undefined) {
    return JSON.stringify(value);
  }
  if (typeof value !== "object") {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => toStableJsonText(item)).join(",")}]`;
  }
  const keys = Object.keys(value).sort();
  return `{${keys
    .map((key) => `${JSON.stringify(key)}:${toStableJsonText((value as any)[key])}`)
    .join(",")}}`;
};
const isDeepEqualByStableJson = (left: any, right: any) =>
  toStableJsonText(left) === toStableJsonText(right);
const toComparableAssignmentStateItem = (item: any) => {
  const normalized = normalizeStateAssignmentItem(item);
  if (!normalized || typeof normalized !== "object" || Array.isArray(normalized)) {
    return normalized;
  }
  const {
    version: _version,
    versionUpdatedAt: _versionUpdatedAt,
    // assignmentPlan merge 과정에서 변하는 메타 필드는 버전 충돌/변경감지에서 제외한다.
    dbId: _dbId,
    createdAt: _createdAt,
    updatedAt: _updatedAt,
    isCompleted: _isCompleted,
    finalQuantity: _finalQuantity,
    completedAt: _completedAt,
    // Read-only display copies now come only from FK joins. Ignore them here
    // so malformed client strings never look like write-relevant changes.
    orderNo: _orderNo,
    customer: _customer,
    customerNameKo: _customerNameKo,
    customerNameVi: _customerNameVi,
    label: _label,
    previewUrl: _previewUrl,
    colorId: _colorId,
    colorName: _colorName,
    imageUrl: _imageUrl,
    thumbnailUrl: _thumbnailUrl,
    color: _color,
    stripeColor: _stripeColor,
    ...rest
  } = normalized;
  return rest;
};
const isSameAssignmentStateContent = (left: any, right: any) =>
  isDeepEqualByStableJson(
    toComparableAssignmentStateItem(left),
    toComparableAssignmentStateItem(right)
  );
// Schedule-only fields (startIndex/endIndex/day percents/factory ordering)
// change on every assignment a factory queue reflow touches (AGENTS.md
// "Scheduler Serial Reflow Lock"), which previously made
// isSameAssignmentStateContent report a change for every reflowed
// assignment in the factory - including ones whose CT/ST/process identity was
// never touched by this save. That pulled long-since-broken, untouched
// assignments back into assertAssignmentProcessRefs on every unrelated
// save in the same factory (e.g. dropping a new card), blocking the whole
// board save. Only these fields actually determine process-reference
// validity, so re-validate an existing plan's process refs only when one
// of them actually changed in this save.
const PROCESS_REFERENCE_RELEVANT_ASSIGNMENT_FIELDS = [
  "assignmentCtSnapshot",
  "assignmentStSnapshot",
  "styleProcessVersionId",
  "styleId",
  "quantity",
] as const;
const hasProcessReferenceRelevantAssignmentChange = (previous: any, next: any) =>
  PROCESS_REFERENCE_RELEVANT_ASSIGNMENT_FIELDS.some(
    (field) => !isDeepEqualByStableJson(previous?.[field] ?? null, next?.[field] ?? null)
  );
const buildAssignmentByExternalId = (items: any[]) =>
  ensureArray(items).reduce((map, item) => {
    const externalId = resolveAssignmentExternalId(item);
    if (!externalId || map.has(externalId)) return map;
    map.set(externalId, item);
    return map;
  }, new Map<string, any>());


const resolveAssignmentCardAtTotalSecondsForOrderQuantity = (
  process: any,
  orderQuantity = 1
) => {
  const normalized = normalizeStyleProcess(process);
  return resolveStyleProcessAtTotalSecondsForOrderQuantity(normalized, orderQuantity);
};

const resolveAssignmentCardStSeedSeconds = ({
  process,
  orderQuantity = 1,
  bucketQuantities,
}: {
  process: any;
  orderQuantity?: number;
  bucketQuantities: number[];
}) => {
  const normalized = normalizeStyleProcess(process);
  const bucketQuantity = resolveStBucketQuantityFromValues(
    orderQuantity,
    bucketQuantities
  );
  return (
    normalizeStyleProcessStBuckets(normalized?.stBuckets).find(
      (bucket) => bucket.bucketQuantity === bucketQuantity
    )?.bucketStSeconds ?? null
  );
};
const calculateAssignmentCardTotalForOrderQuantity = (
  processes: any,
  key: "pt" | "at",
  orderQuantity = 1
) => {
  const normalizedProcesses = normalizeStyleProcesses(processes);
  if (key === "at") {
    if (normalizedProcesses.length === 0) return null;
    let totalAt = 0;
    for (const process of normalizedProcesses) {
      const atTotal = resolveAssignmentCardAtTotalSecondsForOrderQuantity(
        process,
        orderQuantity
      );
      if (atTotal == null) return null;
      totalAt += atTotal;
    }
    return Math.round(totalAt);
  }
  const total = normalizedProcesses.reduce((acc, process) => {
    const resolvedOrderQuantity = toPositiveInt(orderQuantity, 1);
    const time = toOptionalSeconds((process as any)?.pt);
    if (time == null) return acc;
    return acc + time * resolvedOrderQuantity;
  }, 0);
  return Math.round(total);
};
const calculateAssignmentCardStTotalForOrderQuantity = (
  processes: any,
  orderQuantity = 1,
  bucketQuantities: number[]
) => {
  const normalizedProcesses = normalizeStyleProcesses(processes);
  if (normalizedProcesses.length === 0) return null;
  let hasMissingSt = false;
  const total = normalizedProcesses.reduce((acc, process) => {
    const stPerPiece = resolveAssignmentCardStSeedSeconds({
      process,
      orderQuantity,
      bucketQuantities,
    });
    if (stPerPiece == null) {
      hasMissingSt = true;
      return acc;
    }
    return acc + stPerPiece * toPositiveInt(orderQuantity, 1);
  }, 0);
  if (hasMissingSt) return null;
  return Math.round(total);
};
const resolveAssignmentCardStatus = ({
  totalPt,
  cardStTotalSeconds,
}: {
  totalPt: number;
  cardStTotalSeconds: number;
}) => {
  if (Number(cardStTotalSeconds) > 0) return "ST";
  if (Number(totalPt) > 0) return "PT";
  return "NONE";
};
const createAssignmentCardId = (orderId: any, styleId: any) =>
  `${String(orderId ?? "").trim()}::${String(styleId ?? "").trim()}`;
const buildAssignmentCardsFromOrders = ({
  orders,
  styles,
}: {
  orders: any[];
  styles: any[];
}) => {
  const cards: any[] = [];
  // Style.id uniquely identifies one row, so this is a plain FK lookup - no
  // candidate disambiguation needed. This used to be keyed by style.code
  // (a string) while item.styleId is the numeric FK, so resolveOptionalString
  // silently returned "" for every item (it only accepts real strings) and
  // every order item was skipped before a card could ever be built. That is
  // the root cause AssignmentCard stayed empty even before the 2026-07-03
  // incident (see AGENTS.md 39/40).
  const styleById = ensureArray(styles).reduce((map, style) => {
    const styleId = toPositiveIntOrNull(style?.id);
    if (styleId === null) return map;
    map.set(styleId, style);
    return map;
  }, new Map<number, any>());

  ensureArray(orders).forEach((order, orderIndex) => {
    if (!isOrderReadyForAssignment(order)) return;
    const itemsFromRelation = Array.isArray(order?.workOrderItems) && order.workOrderItems.length > 0
      ? [...order.workOrderItems]
          .sort((a: any, b: any) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0))
          .map(workOrderItemToItemShape)
      : null;
    const items = itemsFromRelation ?? [];
    const groupedByStyleId = new Map<
      number,
      {
        quantity: number;
        itemIndex: number;
        style: any;
        styleId: number | null;
        styleName: string | null;
        styleCode: string | null;
      }
    >();

    items.forEach((item, itemIndex) => {
      const styleId = toPositiveIntOrNull(item?.styleId);
      if (styleId === null) return;
      const quantity = toPositiveIntOrNull(sumOrderItemQuantity(item));
      if (quantity === null) return;

      const style = styleById.get(styleId) ?? null;
      const current = groupedByStyleId.get(styleId);
      if (!current) {
        groupedByStyleId.set(styleId, {
          quantity,
          itemIndex,
          style,
          styleId,
          styleName: resolveOptionalString(item?.styleName, null),
          styleCode: resolveOptionalString(item?.styleCode, null),
        });
        return;
      }
      current.quantity += quantity;
      if (!current.style && style) current.style = style;
      if (current.styleId === null) {
        current.styleId = styleId;
      }
      if (!current.styleName) {
        current.styleName = resolveOptionalString(item?.styleName, null);
      }
      if (!current.styleCode) {
        current.styleCode = resolveOptionalString(item?.styleCode, null);
      }
    });

    groupedByStyleId.forEach((group, styleId) => {
      const processes = normalizeStyleProcesses(group.style?.processes);
      const processCount = processes.length;
      const previewUrl =
        ensureArray(group.style?.imageUrls).length > 0 ? group.style.imageUrls[0] : "";
      const totalPt = calculateAssignmentCardTotalForOrderQuantity(
        processes,
        "pt",
        group.quantity
      ) ?? 0;
      const totalAt = calculateAssignmentCardTotalForOrderQuantity(
        processes,
        "at",
        group.quantity
      );
      const totalSt = calculateAssignmentCardStTotalForOrderQuantity(
        processes,
        group.quantity,
        group.style?.timeBucketQuantities
      );
      const status = resolveAssignmentCardStatus({
        totalPt,
        cardStTotalSeconds: totalSt ?? 0,
      });
      const resolvedOrderId =
        resolveOptionalString(order?.orderId ?? order?.id, null) ??
        `order-${orderIndex}`;
      const cardId = createAssignmentCardId(resolvedOrderId, styleId);

      cards.push({
        id: cardId,
        originOrderId: cardId,
        workOrderId: toPositiveIntOrNull(order?.id),
        orderNo: resolveOptionalString(order?.orderNumber, null) || resolvedOrderId || "-",
        dueDate: resolveOptionalString(order?.dueDate, null) || "",
        // order.customerName/order.customer never existed on this query's
        // select shape (it only fetches the buyerOrg/customerOrg relations) -
        // reading them here always fell through to "-". Same styleId-style
        // mismatch as AGENTS.md 42: the FK+join was already correct, this
        // card-building code just never read the join result.
        // customer stays the default/English name for backward compatibility
        // (older card consumers only read this field). customerNameKo/Vi are
        // sent alongside so the frontend can show the viewer's own UI
        // language instead of always English - see resolveCardCustomerDisplay.
        customer:
          resolveOptionalString(order?.customerOrg?.name ?? order?.buyerOrg?.name, null) ||
          "-",
        customerNameKo: resolveOptionalString(
          order?.customerOrg?.nameKo ?? order?.buyerOrg?.nameKo,
          null
        ),
        customerNameVi: resolveOptionalString(
          order?.customerOrg?.nameVi ?? order?.buyerOrg?.nameVi,
          null
        ),
        // Real FK (Phase B of the AssignmentCard/AssignmentPlan FK+join
        // redesign) - same buyer-org identity the customer display name
        // above already resolves, just as an id instead of a name.
        buyerOrgId: toPositiveIntOrNull(order?.customerOrg?.id ?? order?.buyerOrg?.id),
        styleId: toPositiveIntOrNull(group.style?.id ?? group.styleId),
        styleName:
          resolveOptionalString(group.style?.name, null) ??
          group.styleName ??
          `스타일 ${group.itemIndex + 1}`,
        styleCode:
          resolveOptionalString(group.style?.code, null) ??
          group.styleCode ??
          "",
        // colorId/colorName/gender dropped in Phase D (AssignmentCard/
        // AssignmentPlan FK+join redesign) - color/gender were never
        // tracked at the assignment-card level (cards group only by
        // style+quantity), so these were always hardcoded null anyway.
        cardQuantity: group.quantity,
        processCount,
        status,
        cardPtTotalSeconds: totalPt,
        cardAtTotalSeconds: totalAt,
        cardStTotalSeconds: totalSt ?? 0,
        previewUrl,
      });
    });
  });

  return cards;
};
type AssignmentCardStoreClient = Prisma.TransactionClient | typeof prisma;
const resolveAssignmentCardPayloadStatus = (card: any) => {
  const status = (resolveOptionalString(card?.status, "") ?? "").toUpperCase();
  if (status === "ST" || status === "PT" || status === "CT" || status === "AT") {
    return status === "ST" ? "ST" : "PT";
  }
  const cardStTotalSeconds = toOptionalNonNegativeInt(
    card?.cardStTotalSeconds ?? card?.totalSt,
    null
  );
  if (cardStTotalSeconds !== null && cardStTotalSeconds > 0) return "ST";
  const cardPtTotalSeconds = toOptionalNonNegativeInt(
    card?.cardPtTotalSeconds ?? card?.totalPt,
    null
  );
  if (cardPtTotalSeconds !== null && cardPtTotalSeconds > 0) return "PT";
  return status || "NONE";
};

const stripLegacyAssignmentCardPayload = (card: any) => {
  if (!card || typeof card !== "object" || Array.isArray(card)) return card;
  const status = resolveAssignmentCardPayloadStatus(card);
  const cardQuantity = toOptionalNonNegativeInt(
    card?.cardQuantity ?? card?.quantity,
    null
  );
  const cardPtTotalSeconds = toOptionalNonNegativeInt(
    card?.cardPtTotalSeconds ??
      card?.totalPt ??
      (status !== "ST" ? card?.stTotalSeconds : null),
    null
  );
  const cardAtTotalSeconds = toOptionalNonNegativeInt(
    card?.cardAtTotalSeconds ?? card?.totalAt,
    null
  );
  const cardStTotalSeconds = toOptionalNonNegativeInt(
    card?.cardStTotalSeconds ??
      card?.totalSt ??
      (status === "ST" ? card?.stTotalSeconds : null),
    null
  );
  const {
    quantity: _quantity,
    totalPt: _totalPt,
    totalAt: _totalAt,
    totalSt: _totalSt,
    stTotalSeconds: _stTotalSeconds,
    totalSeconds: _totalSeconds,
    stSeconds: _stSeconds,
    contractedSeconds: _contractedSeconds,
    operatorCtProposal: _operatorCtProposal,
    pendingCtProposal: _pendingCtProposal,
    ctAgreedSnapshot: _ctAgreedSnapshot,
    ctAgreementHistory: _ctAgreementHistory,
    // styleCode/styleName/previewUrl/orderNo/dueDate/customer/customerNameKo/
    // customerNameVi/colorName/gender/styleId/workOrderId/buyerOrgId dropped
    // from the stored payload (AssignmentCard/AssignmentPlan FK+join redesign).
    // The first group are pure text copies already reachable through the real
    // styleId/workOrderId/buyerOrgId FK columns; color/gender are no longer an
    // assignment-card identity dimension. toAssignmentCardFromStoreRow resolves
    // display fields from joins at read time. styleId/workOrderId/
    // buyerOrgId themselves are also stripped here so the row's real FK
    // columns are the only place they're stored - normalizeAssignmentCardsForStore
    // captures them from the incoming card BEFORE calling this function and
    // writes them straight to the AssignmentCard row columns, and
    // toAssignmentCardFromStoreRow reattaches them from those same row
    // columns on read, so a duplicate copy inside payload would just be a
    // second, driftable source of truth. Not stripped: cardQuantity/
    // cardPtTotalSeconds/cardAtTotalSeconds/cardStTotalSeconds/processCount/
    // status, which are computed aggregates (not pure duplicates of joinable
    // data) and out of scope for this phase.
    styleCode: _styleCode,
    styleName: _styleName,
    previewUrl: _previewUrl,
    orderNo: _orderNo,
    dueDate: _dueDate,
    customer: _customer,
    customerNameKo: _customerNameKo,
    customerNameVi: _customerNameVi,
    colorName: _colorName,
    gender: _gender,
    styleId: _payloadStyleId,
    workOrderId: _payloadWorkOrderId,
    buyerOrgId: _payloadBuyerOrgId,
    ...rest
  } = card as Record<string, unknown>;
  return {
    ...rest,
    status,
    ...(cardQuantity !== null ? { cardQuantity } : {}),
    ...(cardPtTotalSeconds !== null ? { cardPtTotalSeconds } : {}),
    ...(cardAtTotalSeconds !== null ? { cardAtTotalSeconds } : {}),
    ...(cardStTotalSeconds !== null ? { cardStTotalSeconds } : {}),
  };
};

type NormalizedAssignmentCardForStore = {
  payload: Record<string, unknown>;
  styleId: number | null;
  workOrderId: number | null;
  buyerOrgId: number | null;
};

const normalizeAssignmentCardsForStore = (
  cards: any
): NormalizedAssignmentCardForStore[] => {
  const seen = new Set<string>();
  const normalized: NormalizedAssignmentCardForStore[] = [];
  ensureArray(cards).forEach((card) => {
    if (!card || typeof card !== "object" || Array.isArray(card)) return;
    const cardId = resolveOptionalString((card as any)?.id, null);
    if (!cardId || seen.has(cardId)) return;
    seen.add(cardId);
    // AssignmentCard.styleId/workOrderId/buyerOrgId are the real FK columns
    // (AGENTS.md AssignmentCard/AssignmentPlan FK+join redesign) - capture
    // them from the incoming card here, before stripLegacyAssignmentCardPayload
    // strips them out of the persisted JSON payload below, so the row's FK
    // columns stay the single write source instead of a second copy inside
    // payload.
    const styleId = toPositiveIntOrNull((card as any)?.styleId);
    const workOrderId = toPositiveIntOrNull((card as any)?.workOrderId);
    const buyerOrgId = toPositiveIntOrNull((card as any)?.buyerOrgId);
    const sanitizedCard = stripLegacyAssignmentCardPayload(card);
    const payload = {
      ...(sanitizedCard as Record<string, unknown>),
      id: cardId,
      originOrderId:
        resolveOptionalString((sanitizedCard as any)?.originOrderId, null) ?? cardId,
    };
    normalized.push({ payload, styleId, workOrderId, buyerOrgId });
  });
  return normalized;
};
const toAssignmentCardFromStoreRow = (row: any): any | null => {
  if (!row || typeof row !== "object") return null;
  const payload =
    row.payload && typeof row.payload === "object" && !Array.isArray(row.payload)
      ? row.payload
      : null;
  if (!payload) return null;
  const cardId =
    resolveOptionalString((payload as any)?.id, null) ??
    resolveOptionalString(row.cardId, null);
  if (!cardId) return null;
  const sanitizedPayload = stripLegacyAssignmentCardPayload(payload);
  // Phase C/E + 2026-07-11 follow-up: use only the live joins through the
  // row's real FK columns for display fields. Legacy payload text copies are
  // intentionally not read here anymore; if the joins are missing, the row
  // should surface that problem instead of silently rendering stale text.
  const style = row.style ?? null;
  const workOrder = row.workOrder ?? null;
  const buyerOrg = row.buyerOrg ?? null;
  const previewUrl =
    Array.isArray(style?.imageUrls) && style.imageUrls.length > 0
      ? style.imageUrls[0]
      : null;
  return {
    ...(sanitizedPayload as Record<string, unknown>),
    id: cardId,
    originOrderId:
      resolveOptionalString((sanitizedPayload as any)?.originOrderId, null) ?? cardId,
    // styleId/workOrderId/buyerOrgId are the row's real FK columns - the
    // single source of truth now that normalizeAssignmentCardsForStore no
    // longer persists them inside payload.
    styleId: toPositiveIntOrNull(row.styleId),
    workOrderId: toPositiveIntOrNull(row.workOrderId),
    buyerOrgId: toPositiveIntOrNull(row.buyerOrgId),
    styleName: resolveOptionalString(style?.name, null),
    styleCode: resolveOptionalString(style?.code, null),
    previewUrl: previewUrl ?? "",
    orderNo: resolveOptionalString(workOrder?.orderNumber, null),
    dueDate: resolveOptionalString(workOrder?.dueDate, null),
    customer: resolveOptionalString(buyerOrg?.name, null),
    customerNameKo: resolveOptionalString(buyerOrg?.nameKo, null),
    customerNameVi: resolveOptionalString(buyerOrg?.nameVi, null),
  };
};
const syncAssignmentCardsForOrg = async ({
  orgId,
  cards,
  db = prisma,
  preserveAssignedCards = false,
}: {
  orgId: number;
  cards: any;
  db?: AssignmentCardStoreClient;
  preserveAssignedCards?: boolean;
}): Promise<any[]> => {
  const normalizedCards = normalizeAssignmentCardsForStore(cards);
  const nextCardIdSet = new Set(
    normalizedCards.map((card) => String(card.payload.id))
  );
  await db.assignmentCard.deleteMany({
    where: {
      orgId,
      ...(preserveAssignedCards ? { assignmentPlans: { none: {} } } : {}),
      ...(nextCardIdSet.size > 0
        ? { cardId: { notIn: Array.from(nextCardIdSet.values()) } }
        : {}),
    },
  });
  const existingById = new Map<string, any>();
  if (preserveAssignedCards && normalizedCards.length) {
    const existing = await db.assignmentCard.findMany({ where: { orgId },
      select: { cardId: true, sortOrder: true, payload: true, styleId: true, workOrderId: true, buyerOrgId: true } });
    existing.forEach(row => existingById.set(row.cardId, row));
  }
  for (const [index, entry] of normalizedCards.entries()) {
    const { payload, styleId, workOrderId, buyerOrgId } = entry;
    const cardId = String(payload.id);
    if (preserveAssignedCards && !assignmentCardNeedsWrite(existingById.get(cardId),
      { sortOrder: index, payload, styleId, workOrderId, buyerOrgId })) continue;
    await db.assignmentCard.upsert({
      where: {
        orgId_cardId: {
          orgId,
          cardId,
        },
      },
      update: {
        sortOrder: index,
        payload: payload as Prisma.InputJsonValue,
        styleId,
        workOrderId,
        buyerOrgId,
      },
      create: {
        orgId,
        cardId,
        sortOrder: index,
        payload: payload as Prisma.InputJsonValue,
        styleId,
        workOrderId,
        buyerOrgId,
      },
    });
  }

  // The stored JSON intentionally excludes joinable display fields
  // (orderNo/styleName/customer/etc.). Return the freshly persisted rows
  // through the same FK+join read path as normal GET responses, otherwise
  // board-save responses temporarily show stripped cards until the next reload.
  return loadAssignmentCardsForOrg({ orgId, db });
};
const hydrateAssignmentFkRefsFromCards = (assignments: any[], cards: any[]): any[] => {
  const cardById = new Map<string, any>();
  ensureArray(cards).forEach((card) => {
    const cardId = resolveOptionalString(card?.id ?? card?.cardId, null);
    if (cardId && !cardById.has(cardId)) cardById.set(cardId, card);
  });
  return ensureArray(assignments).map((assignment) => {
    if (!assignment || typeof assignment !== "object" || Array.isArray(assignment)) {
      return assignment;
    }
    const cardId = resolveOptionalString(assignment?.cardId, null);
    const card = cardId ? cardById.get(cardId) ?? null : null;
    if (!card) return assignment;
    return {
      ...assignment,
      workOrderId:
        toPositiveIntOrNull(assignment?.workOrderId) ?? toPositiveIntOrNull(card?.workOrderId),
      styleId: toPositiveIntOrNull(assignment?.styleId) ?? toPositiveIntOrNull(card?.styleId),
      buyerOrgId:
        toPositiveIntOrNull(assignment?.buyerOrgId) ?? toPositiveIntOrNull(card?.buyerOrgId),
    };
  });
};
const loadAssignmentCardsForOrg = async ({
  orgId,
  db = prisma,
}: {
  orgId: number;
  db?: AssignmentCardStoreClient;
}): Promise<any[]> => {
  const rows = await db.assignmentCard.findMany({
    where: { orgId },
    orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
    select: {
      cardId: true,
      styleId: true,
      workOrderId: true,
      buyerOrgId: true,
      payload: true,
      // Phase C (AssignmentCard/AssignmentPlan FK+join redesign): join
      // through the real FK columns instead of trusting the payload JSON
      // copies. Selected here so toAssignmentCardFromStoreRow can prefer
      // these over payload's baked-in strings.
      style: { select: { id: true, name: true, code: true, imageUrls: true } },
      workOrder: { select: { id: true, orderNumber: true, dueDate: true } },
      buyerOrg: { select: { id: true, name: true, nameKo: true, nameVi: true } },
    },
  });
  const cards = rows
    .map((row) => toAssignmentCardFromStoreRow(row))
    .filter((row): row is Record<string, unknown> => Boolean(row));
  return cards;
};
type AssignmentCardRebuildOptions = {
  refreshExistingAssignmentSnapshots?: boolean;
};

// Uses the caller's transaction for source reads, process storage and card writes.
// Does not commit or refresh existing assignment snapshots.
const rebuildAssignmentCardsForOrgTx = async (
  orgId: number,
  db: Prisma.TransactionClient,
  preserveAssignedCards = false,
  sourceOrderIds?: number[]
) => {
  const diagPrefix = `[rebuildAssignmentCardsForOrg] orgId=${orgId}`;
  const organization = await db.organization.findUnique({
    where: { id: orgId },
    select: { id: true, type: true },
  });
  if (!organization) {
    console.warn(`${diagPrefix} organization not found, skipping`);
    return null;
  }

  if (!isManufacturerOrg(organization)) return null;
  const [styles, orders, savedCards] = await Promise.all([
    db.style.findMany({
      where: { AND: [styleAccessWhere(organization), ...(sourceOrderIds ? [{ workOrderItems: { some: { workOrderId: { in: sourceOrderIds } } } }] : [])] },
      orderBy: { id: "asc" },
      select: {
        id: true,
        customerOrgId: true, orgId: true,
        code: true,
        name: true,
        imageUrls: true,
        processes: true,
        updatedAt: true,
        timeBucketSetVersionId: true,
        timeBucketSetVersion: {
          select: {
            entries: {
              orderBy: { bucketQuantity: "asc" },
              select: { id: true, bucketQuantity: true },
            },
          },
        },
        customerOrganization: {
          select: { id: true, name: true, nameKo: true, nameVi: true },
        },
      },
    }),
    db.workOrder.findMany({
      where: { OR: getOrderAccessWhere(orgId), ...(sourceOrderIds ? { id: { in: sourceOrderIds } } : {}) },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      select: {
        id: true,
        orderId: true,
        orderNumber: true,
        dueDate: true,
        buyerOrg: {
          select: { id: true, name: true, nameKo: true, nameVi: true },
        },
        customerOrg: {
          select: { id: true, name: true, nameKo: true, nameVi: true },
        },
        items: true,
        workOrderItems: WORK_ORDER_ITEM_WITH_COLOR_INCLUDE,
      },
    }),
    loadAssignmentCardsForOrg({ orgId, db }),
  ]);
  const manufacturerScope = isManufacturerOrg(organization);
  const relationshipStyles = manufacturerScope
    ? applyRelationshipTimeBucketContexts({
        styles,
        contextByStyleId: await loadRelationshipTimeBucketContextByStyleId({
          db,
          manufacturerOrgId: orgId,
          styles,
        }),
      })
    : styles;
  let initialProcessMirrorMap = new Map<number, any[]>();
  if (manufacturerScope) {
    try {
      initialProcessMirrorMap = await ensureStyleProcessStorageForStyles(
        relationshipStyles,
        {
          db,
          processOrgId: orgId,
        }
      );
    } catch (error) {
      console.error(`${diagPrefix} ensureStyleProcessStorageForStyles threw`, error);
      throw error;
    }
  }
  const stylesWithProcesses = relationshipStyles.map((style) => ({
    ...style,
    processes: initialProcessMirrorMap.get(Number(style.id)) ?? [],
    timeBucketQuantities: ensureArray(style.timeBucketSetVersion?.entries).map(
      (entry) => entry.bucketQuantity
    ),
  }));
  let processMirrorMap = new Map<number, any[]>();
  if (manufacturerScope) {
    const quantityByStyleId = collectStyleQuantityRequirementsFromOrders({
      orders,
      styles: stylesWithProcesses,
    });
    try {
      processMirrorMap = await ensureStyleStandardsForQuantities({
        db,
        styles: relationshipStyles,
        quantityByStyleId,
        preparedProcessMirror: initialProcessMirrorMap,
        processOrgId: orgId,
      });
    } catch (error) {
      console.error(`${diagPrefix} ensureStyleStandardsForQuantities threw`, error);
      throw error;
    }
  }
  const hydratedStyles = relationshipStyles.map((style) => ({
    ...style,
    timeBucketQuantities: ensureArray(style.timeBucketSetVersion?.entries).map(
      (entry) => entry.bucketQuantity
    ),
    processes:
      processMirrorMap.get(Number(style.id)) ??
      initialProcessMirrorMap.get(Number(style.id)) ??
      [],
  }));

  const baseCards = buildAssignmentCardsFromOrders({
    orders,
    styles: hydratedStyles,
  });
  const plans = await db.assignmentPlan.findMany({
    where: { orgId },
    select: { id: true, workOrderId: true, styleId: true, assignmentQuantity: true,
      assignmentCard: { select: { cardId: true } } },
  });
  const cards = reconcileAssignmentCards({ baseCards, savedCards: savedCards as any[], plans,
    sourceOrderIds: sourceOrderIds ?? orders.map(order => order.id) });
  const syncedCards = await syncAssignmentCardsForOrg({ orgId, cards, db, preserveAssignedCards });
  return { syncedCards, hydratedStyles, manufacturerScope };
};

const rebuildAssignmentCardsForOrg = async (
  orgId: number,
  options: AssignmentCardRebuildOptions = {}
) => {
  const diagPrefix = `[rebuildAssignmentCardsForOrg] orgId=${orgId}`;
  const rebuildRevision = await assignmentBoardRevision(prisma, orgId);
  const rebuilt = await commitAssignmentCardRebuild(
    prisma, orgId, rebuildRevision,
    tx => rebuildAssignmentCardsForOrgTx(orgId, tx)
  );
  if (!rebuilt) return [];
  const { syncedCards, hydratedStyles, manufacturerScope } = rebuilt;
  try {
    if (
      manufacturerScope &&
      options.refreshExistingAssignmentSnapshots !== false
    ) {
      await refreshUnlinkedAssignmentPlanSnapshotsForOrg({
        orgId,
        cards: syncedCards,
        styles: hydratedStyles,
      });
    }
  } catch (error) {
    console.error(
      `${diagPrefix} post-sync step (refreshUnlinkedAssignmentPlanSnapshotsForOrg) threw`,
      error
    );
    throw error;
  }
  return syncedCards;
};

// The caller owns the transaction across all parties. Sequential, stable ordering
// avoids independent commits and reduces lock-order inversions between requests.
const rebuildOrderPartyCardsTx = async (
  db: Prisma.TransactionClient,
  orgIds: Array<number | null | undefined>,
  sourceOrderIds?: number[]
) => {
  const ids = [...new Set(orgIds.map(toPositiveIntOrNull)
    .filter((id): id is number => id !== null))].sort((a, b) => a - b);
  for (const orgId of ids) {
    const organization = await db.organization.findUnique({
      where: { id: orgId },
      select: { id: true, type: true },
    });
    if (!organization) throw createHttpError(409, "order organization no longer exists");
    // Customers remain order parties, but only manufacturers own production cards.
    if (!isManufacturerOrg(organization)) continue;
    const result = await rebuildAssignmentCardsForOrgTx(orgId, db, true, sourceOrderIds);
    if (!result) throw createHttpError(409, "order organization no longer exists");
  }
};
const ASSIGNMENT_CARD_REBUILD_RETRYABLE_PRISMA_CODES = new Set([
  "P2034",
  "P2024",
  "P1008",
]);
const ASSIGNMENT_CARD_REBUILD_MAX_ATTEMPTS = 3;
const ASSIGNMENT_CARD_REBUILD_RETRY_DELAY_MS = 120;
const assignmentCardRebuildChainByOrgId = new Map<number, Promise<any>>();
const waitMs = async (ms: number) =>
  new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
const isRetryableAssignmentCardRebuildError = (error: unknown) => {
  if (error instanceof Error && error.message === STALE_EDIT) return true;
  const code = getErrorCode(error);
  if (!code) return false;
  return ASSIGNMENT_CARD_REBUILD_RETRYABLE_PRISMA_CODES.has(code);
};
const rebuildAssignmentCardsForOrgWithRetry = async (
  orgId: number,
  options: AssignmentCardRebuildOptions = {}
) => {
  let lastError: unknown = null;
  for (let attempt = 1; attempt <= ASSIGNMENT_CARD_REBUILD_MAX_ATTEMPTS; attempt += 1) {
    try {
      return await rebuildAssignmentCardsForOrg(orgId, options);
    } catch (error) {
      lastError = error;
      if (
        attempt >= ASSIGNMENT_CARD_REBUILD_MAX_ATTEMPTS ||
        !isRetryableAssignmentCardRebuildError(error)
      ) {
        throw error;
      }
      await waitMs(ASSIGNMENT_CARD_REBUILD_RETRY_DELAY_MS * attempt);
    }
  }
  throw lastError;
};
const enqueueAssignmentCardRebuildForOrg = async (
  orgId: number,
  options: AssignmentCardRebuildOptions = {}
) => {
  const previous = assignmentCardRebuildChainByOrgId.get(orgId) ?? Promise.resolve();
  const current = previous
    .catch(() => null)
    .then(() => rebuildAssignmentCardsForOrgWithRetry(orgId, options));
  assignmentCardRebuildChainByOrgId.set(orgId, current);
  try {
    return await current;
  } finally {
    if (assignmentCardRebuildChainByOrgId.get(orgId) === current) {
      assignmentCardRebuildChainByOrgId.delete(orgId);
    }
  }
};
const rebuildAssignmentCardsForOrgIds = async (
  orgIds: Array<number | null | undefined>,
  options: AssignmentCardRebuildOptions = {}
) => {
  const uniqueOrgIds = Array.from(
    new Set(
      orgIds
        .map((orgId) => toPositiveIntOrNull(orgId))
        .filter((orgId): orgId is number => orgId !== null)
    )
  );
  await Promise.all(
    uniqueOrgIds.map((orgId) => enqueueAssignmentCardRebuildForOrg(orgId, options))
  );
};
const getOrderRelatedOrgIds = (order: any): number[] =>
  Array.from(
    new Set(
      [order?.orgId, order?.buyerOrgId, order?.sellerOrgId]
        .map((value) => toPositiveIntOrNull(value))
        .filter((value): value is number => value !== null)
    )
  );

const resolveAssignmentStartDateKey = (assignment: any): string | null => {
  const direct = normalizeDateKey(assignment?.startDateKey);
  if (direct) return direct;
  const snapshot = resolveNormalizedAssignmentCtSnapshot(assignment);
  return normalizeDateKey(snapshot?.schedule?.startDateKey);
};
const normalizePlanIdList = (planIds: any): number[] =>
  Array.from(
    new Set(
      ensureArray(planIds)
        .map((value) => toPositiveIntOrNull(value))
        .filter((value): value is number => value !== null)
    )
  );
const loadLinkedWorkRecordPlanIds = async ({
  planIds,
  db = prisma,
}: {
  planIds: any;
  db?: any;
}): Promise<number[]> => {
  const normalizedPlanIds = normalizePlanIdList(planIds);
  if (normalizedPlanIds.length === 0) return [];
  const [employeeRows, outsourcedRows] = await Promise.all([
    db.workRecord.findMany({
      where: { assignmentPlanId: { in: normalizedPlanIds } },
      select: { assignmentPlanId: true },
      distinct: ["assignmentPlanId"],
    }),
    db.outsourcedWorkRecord.findMany({
      where: { assignmentPlanId: { in: normalizedPlanIds } },
      select: { assignmentPlanId: true },
      distinct: ["assignmentPlanId"],
    }),
  ]);
  return normalizePlanIdList([
    ...employeeRows.map((row: any) => row?.assignmentPlanId),
    ...outsourcedRows.map((row: any) => row?.assignmentPlanId),
  ]);
};

const toTimestampMsOrNull = (value: any): number | null => {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return date.getTime();
};

const resolveStyleProcessSnapshotKeyForAssignment = (process: any, index: number) =>
  resolveOptionalString(
    process?.instanceId ?? process?.id ?? process?.code,
    null
  ) ?? `PROCESS-${index + 1}`;

const buildAssignmentCtSnapshotProcessLookup = (snapshot: any) => {
  const byStyleProcessId = new Map<number, any>();
  const processes = ensureArray(snapshot?.processes)
    .map((process, index) => normalizeAssignmentCtSnapshotProcess(process, index))
    .filter((process): process is any => Boolean(process));

  processes.forEach((process) => {
    const styleProcessId = toPositiveIntOrNull(
      process?.styleProcessId ?? process?.processId
    );
    if (styleProcessId !== null && !byStyleProcessId.has(styleProcessId)) {
      byStyleProcessId.set(styleProcessId, process);
    }
  });

  return {
    processes,
    byStyleProcessId,
  };
};

const resolveSnapshotProcessForLiveStyleProcess = ({
  styleProcess,
  lookup,
}: {
  styleProcess: any;
  lookup: ReturnType<typeof buildAssignmentCtSnapshotProcessLookup>;
}) => {
  const styleProcessId = toPositiveIntOrNull(
    styleProcess?.styleProcessId ?? styleProcess?.id
  );
  if (styleProcessId !== null) {
    const matchedById = lookup.byStyleProcessId.get(styleProcessId) ?? null;
    if (matchedById) return matchedById;
  }
  return null;
};

const buildAssignmentCtSnapshotScheduleForSave = (assignment: any) => {
  const startIndex = toSignedInt(assignment?.startIndex, 0);
  const endIndex = Math.max(
    startIndex,
    toSignedInt(assignment?.endIndex, startIndex)
  );
  return {
    startIndex,
    endIndex,
    startDayOffsetPercent: toOptionalFloat(
      assignment?.startDayOffsetPercent,
      null
    ),
    startDayPercent: toOptionalFloat(assignment?.startDayPercent, null),
    endDayPercent: toOptionalFloat(assignment?.endDayPercent, null),
    startDateKey: normalizeDateKey(assignment?.startDateKey),
    endDateKey: normalizeDateKey(assignment?.endDateKey),
  };
};

const buildEditableAssignmentCtSnapshotFromLiveStyle = ({
  assignment,
  card,
  style,
  existingSnapshot = null,
  updatedAt,
  updatedBy,
  genderQuantities = null,
}: {
  assignment: any;
  card: any;
  style: any;
  existingSnapshot?: any;
  updatedAt: string;
  updatedBy: string;
  genderQuantities?: StyleProcessGenderQuantities | null;
}) => {
  const liveProcesses = normalizeStyleProcesses(style?.processes);
  const incomingSnapshot = resolveNormalizedAssignmentCtSnapshot(assignment);
  const normalizedExistingSnapshot = normalizeAssignmentCtSnapshot(existingSnapshot);
  const incomingLookup = buildAssignmentCtSnapshotProcessLookup(incomingSnapshot);
  const existingLookup = buildAssignmentCtSnapshotProcessLookup(
    normalizedExistingSnapshot
  );
  const assignmentStProcessByStyleProcessId = ensureArray(
    assignment?.assignmentStSnapshot?.processes
  ).reduce((map, process) => {
    const styleProcessId = toPositiveIntOrNull(
      process?.styleProcessId ?? process?.processId
    );
    if (styleProcessId !== null && !map.has(styleProcessId)) {
      map.set(styleProcessId, process);
    }
    return map;
  }, new Map<number, any>());
  const orderQuantity = toPositiveInt(
    resolveAssignmentQuantity(assignment) ??
      card?.cardQuantity ??
      card?.quantity ??
      incomingSnapshot?.quantity ??
      normalizedExistingSnapshot?.quantity ??
      1,
    1
  );
  const versionBucketQuantities = Array.from(
    new Set(
      liveProcesses
        .flatMap((process: any) =>
          normalizeStyleProcessStBuckets(process?.stBuckets).map(
            (bucket) => bucket.bucketQuantity
          )
        )
        .filter((quantity): quantity is number => Number(quantity) > 0)
    )
  ).sort((left, right) => left - right);
  const timeBucketQuantities = ensureArray(style?.timeBucketQuantities)
    .map((quantity) => toPositiveIntOrNull(quantity))
    .filter((quantity): quantity is number => quantity !== null);
  const effectiveBucketQuantities =
    timeBucketQuantities.length > 0
      ? timeBucketQuantities
      : versionBucketQuantities;
  const incomingAssignmentStTotalSeconds = resolveStateAssignmentStTotalSeconds(
    assignment
  );
  const fallbackAssignmentStTotalSeconds =
    resolveAssignmentCardStTotalSecondsForSnapshot(card) ??
    (effectiveBucketQuantities.length > 0
      ? calculateAssignmentCardStTotalForOrderQuantity(
          liveProcesses,
          orderQuantity,
          effectiveBucketQuantities
        )
      : null);
  const assignmentStTotalSeconds =
    incomingAssignmentStTotalSeconds != null
      ? incomingAssignmentStTotalSeconds
      : fallbackAssignmentStTotalSeconds;
  const unresolvedProcessKeys: string[] = [];
  const processes = liveProcesses
    .map((process, index) => {
      const processKey = resolveStyleProcessSnapshotKeyForAssignment(process, index);
      const styleProcessId = toPositiveIntOrNull(
        process?.styleProcessId ?? process?.id
      );
      const incomingProcess = resolveSnapshotProcessForLiveStyleProcess({
        styleProcess: process,
        lookup: incomingLookup,
      });
      const existingProcess = resolveSnapshotProcessForLiveStyleProcess({
        styleProcess: process,
        lookup: existingLookup,
      });
      const manualCtSeconds =
        resolveAssignmentCtSnapshotProcessSeconds(incomingProcess) ??
        resolveAssignmentCtSnapshotProcessSeconds(existingProcess);
      const assignmentStProcess =
        styleProcessId === null
          ? null
          : assignmentStProcessByStyleProcessId.get(styleProcessId) ?? null;
      const assignmentStSeedCandidate = toOptionalProcessSeconds(
        assignmentStProcess?.stSeconds ??
          assignmentStProcess?.bucketStSeconds ??
          assignmentStProcess?.snapshotStSeconds
      );
      const assignmentStSeedSeconds =
        assignmentStSeedCandidate !== null && assignmentStSeedCandidate > 0
          ? assignmentStSeedCandidate
          : null;
      const stSeedSeconds =
        effectiveBucketQuantities.length > 0
          ? resolveAssignmentCardStSeedSeconds({
              process,
              orderQuantity,
              bucketQuantities: effectiveBucketQuantities,
            })
          : null;
      const resolvedCtSeconds =
        manualCtSeconds ?? assignmentStSeedSeconds ?? stSeedSeconds;
      if (resolvedCtSeconds === null || resolvedCtSeconds <= 0) {
        unresolvedProcessKeys.push(processKey);
        return null;
      }
      const genderScope = normalizeProcessGenderScope(process?.genderScope);
      if (
        genderQuantities &&
        genderQuantities.unspecified > 0 &&
        genderScope !== "UNISEX"
      ) {
        // Order lines for this style include quantity with no explicit M/W
        // gender, so a male-only/female-only process can't be scoped safely -
        // fail closed the same way an unresolved CT seed does.
        unresolvedProcessKeys.push(processKey);
        return null;
      }
      const applicableQuantity = genderQuantities
        ? resolveStyleProcessRowApplicableQuantity(process, genderQuantities)
        : orderQuantity;

      return {
        styleProcessId,
        genderScope,
        applicableQuantity,
        processCode:
          resolveOptionalString(
            process?.code ??
              process?.storageCode ??
              incomingProcess?.processCode ??
              existingProcess?.processCode,
            null
          ) ?? null,
        name:
          resolveOptionalString(
            process?.name ??
              process?.processName ??
              incomingProcess?.name ??
              existingProcess?.name,
            null
          ) ?? `Process ${index + 1}`,
        nameKo: resolveOptionalString(
          process?.nameKo ??
            process?.processNameKo ??
            incomingProcess?.nameKo ??
            existingProcess?.nameKo,
          null
        ),
        nameEn: resolveOptionalString(
          process?.nameEn ??
            process?.processNameEn ??
            incomingProcess?.nameEn ??
            existingProcess?.nameEn,
          null
        ),
        nameVi: resolveOptionalString(
          process?.nameVi ??
            process?.processNameVi ??
            incomingProcess?.nameVi ??
            existingProcess?.nameVi,
          null
        ),
        timesPerPiece: Math.max(
          1,
          toOptionalNonNegativeInt(
            process?.timesPerPiece ??
              process?.quantity ??
              incomingProcess?.timesPerPiece ??
              existingProcess?.timesPerPiece,
            1
          ) ?? 1
        ),
        basis:
          resolveOptionalString(
            incomingProcess?.basis ?? existingProcess?.basis,
            null
          ) ??
          (assignmentStSeedSeconds !== null || stSeedSeconds !== null
            ? "ST"
            : "CT"),
        snapshotCtSeconds: resolvedCtSeconds,
        pieceCtSeconds: resolvedCtSeconds,
      };
    })
    .filter((process): process is any => Boolean(process));

  const pieceCtTotalSeconds =
    processes.length > 0
      ? processes.reduce(
          (sum, process) => sum + (Number(process?.pieceCtSeconds) || 0),
          0
        )
      : null;
  // Weighted by each process's own applicable quantity (full orderQuantity
  // for UNISEX, the male/female sub-quantity for a gender-restricted
  // process) rather than pieceCtTotalSeconds * orderQuantity, so a
  // MALE_ONLY/FEMALE_ONLY process only contributes for the units it
  // actually applies to.
  const assignmentCtTotalSeconds =
    processes.length > 0
      ? Math.max(
          0,
          Math.round(
            processes.reduce(
              (sum, process) =>
                sum +
                (Number(process?.pieceCtSeconds) || 0) *
                  Number(process?.applicableQuantity ?? orderQuantity),
              0
            )
          )
        )
      : null;
  const snapshotCore =
    processes.length > 0
      ? {
          sourceAssignmentId: resolveAssignmentExternalId(assignment),
          factoryId: assignment?.factoryId ?? null,
          quantity: orderQuantity,
          schedule: buildAssignmentCtSnapshotScheduleForSave(assignment),
          pieceCtTotalSeconds,
          assignmentCtTotalSeconds,
          processes,
        }
      : null;
  const comparableSnapshotCore = toComparableAssignmentCtSnapshot(snapshotCore);
  const previousSnapshotForMeta =
    comparableSnapshotCore === null
      ? null
      : [incomingSnapshot, normalizedExistingSnapshot].find((snapshot) => {
          const comparableSnapshot = toComparableAssignmentCtSnapshot(snapshot);
          return (
            comparableSnapshot !== null &&
            toStableJsonText(comparableSnapshot) ===
              toStableJsonText(comparableSnapshotCore)
          );
        }) ?? null;
  const normalizedSnapshot = snapshotCore
    ? normalizeAssignmentCtSnapshot({
        ...snapshotCore,
        updatedAt: previousSnapshotForMeta?.updatedAt ?? updatedAt ?? null,
        updatedBy: previousSnapshotForMeta?.updatedBy ?? updatedBy ?? null,
      })
    : null;
  const readinessReason =
    liveProcesses.length === 0
      ? "style processes missing"
      : !normalizedSnapshot
        ? "missing snapshot"
        : normalizedSnapshot.quantity !== orderQuantity
          ? "snapshot quantity mismatch"
          : unresolvedProcessKeys.length > 0
            ? "live style process CT unresolved"
            : normalizedSnapshot.processes.length !== liveProcesses.length
              ? "snapshot process coverage mismatch"
              : pieceCtTotalSeconds === null || pieceCtTotalSeconds <= 0
                ? "snapshot piece CT total missing"
                : assignmentCtTotalSeconds === null
                  ? "snapshot assignment CT total missing"
                  : null;

  return {
    assignment: {
      ...assignment,
      quantity: orderQuantity,
      ...(assignmentStTotalSeconds != null
        ? {
            stTotalSeconds: assignmentStTotalSeconds,
            assignmentStTotalSeconds: assignmentStTotalSeconds,
          }
        : {}),
      assignmentCtSnapshot: normalizedSnapshot,
      assignmentCtTotalSeconds,
      ctTotalSeconds: assignmentCtTotalSeconds,
    },
    readiness: {
      ready: readinessReason === null,
      reason: readinessReason,
      expectedProcessCount: liveProcesses.length,
      resolvedProcessCount: normalizedSnapshot?.processes?.length ?? 0,
      missingProcessKeys: unresolvedProcessKeys,
    },
  };
};

const shouldRefreshAssignmentSnapshotFromStyle = ({
  style,
  existingSnapshot,
  styleProcesses,
}: {
  style: any;
  existingSnapshot: any;
  styleProcesses: any[];
}) => {
  if (!style || !Array.isArray(styleProcesses) || styleProcesses.length === 0) {
    return false;
  }
  const existingProcesses = ensureArray(existingSnapshot?.processes);
  if (existingProcesses.length === 0) return true;

  const styleKeys = styleProcesses.map((process, index) =>
    resolveStyleProcessSnapshotKeyForAssignment(process, index)
  );
  const snapshotKeys = existingProcesses.map(
    (process, index) =>
      resolveOptionalString(process?.processKey, null) ?? `PROCESS-${index + 1}`
  );
  if (
    styleKeys.length !== snapshotKeys.length ||
    styleKeys.some((key, index) => key !== snapshotKeys[index])
  ) {
    return true;
  }

  const styleUpdatedAt = toTimestampMsOrNull(style?.updatedAt);
  const snapshotUpdatedAt = toTimestampMsOrNull(existingSnapshot?.updatedAt);
  if (styleUpdatedAt === null) return false;
  if (snapshotUpdatedAt === null) return true;
  return styleUpdatedAt > snapshotUpdatedAt + 1000;
};

const resolveAssignmentCardStTotalSecondsForSnapshot = (card: any): number | null => {
  const direct = toOptionalNonNegativeInt(card?.cardStTotalSeconds ?? card?.totalSt, null);
  if (direct !== null && direct > 0) return direct;
  const status = resolveAssignmentCardPayloadStatus(card);
  if (status === "ST") {
    const legacy = toOptionalNonNegativeInt(card?.stTotalSeconds, null);
    if (legacy !== null && legacy > 0) return legacy;
  }
  return null;
};

const buildRefreshedUnlinkedAssignmentSnapshot = ({
  assignment,
  card,
  style,
  existingSnapshot = null,
  updatedAt,
  updatedBy,
}: {
  assignment: any;
  card: any;
  style: any;
  existingSnapshot?: any;
  updatedAt: string;
  updatedBy: string;
}) => {
  const styleProcesses = normalizeStyleProcesses(style?.processes);
  const currentSnapshot =
    normalizeAssignmentCtSnapshot(existingSnapshot) ??
    resolveNormalizedAssignmentCtSnapshot(assignment);
  if (
    !shouldRefreshAssignmentSnapshotFromStyle({
      style,
      existingSnapshot: currentSnapshot,
      styleProcesses,
    })
  ) {
    return assignment;
  }
  const refreshed = buildEditableAssignmentCtSnapshotFromLiveStyle({
    assignment,
    card,
    style,
    existingSnapshot: currentSnapshot,
    updatedAt,
    updatedBy,
  });
  return refreshed.readiness.ready ? refreshed.assignment : assignment;
};

const refreshUnlinkedAssignmentPlanSnapshotsForOrg = async ({
  orgId,
  cards,
  styles,
}: {
  orgId: number;
  cards: any[];
  styles: any[];
}) => {
  const plans = await prisma.assignmentPlan.findMany({
    where: { orgId },
    select: ASSIGNMENT_PLAN_SELECT_WITH_CLOSE as any,
  });
  if (plans.length === 0) return;
  const assignments = plans.map((plan: any) => toAssignmentPlanResponse(plan));
  const linkedPlanIds = await loadLinkedWorkRecordPlanIds({
    planIds: plans.map((plan: any) => plan?.id),
  });
  const linkedPlanIdSet = new Set(linkedPlanIds);
  const planByExternalId = ensureArray(plans).reduce((map, plan) => {
    const externalId = resolveOptionalString(plan?.externalId, null);
    if (externalId && !map.has(externalId)) map.set(externalId, plan);
    return map;
  }, new Map<string, any>());
  const cardById = ensureArray(cards).reduce((map, card) => {
    const cardId = resolveOptionalString(card?.id, null);
    if (cardId && !map.has(cardId)) map.set(cardId, card);
    return map;
  }, new Map<string, any>());
  // Style.id (numeric FK) uniquely identifies a style - keying by style.code
  // here while looking it up by the numeric card.styleId (see
  // buildAssignmentCardsFromOrders) meant this map lookup always missed and
  // this function was silently a no-op for every assignment.
  const styleByStyleId = ensureArray(styles).reduce((map, style) => {
    const styleId = toPositiveIntOrNull(style?.id);
    if (styleId !== null && !map.has(styleId)) map.set(styleId, style);
    return map;
  }, new Map<number, any>());

  const updatedAt = new Date().toISOString();
  const updatedBy = "SYSTEM:STYLE_SYNC";
  const refreshedAssignments = assignments.map((assignment) => {
    const externalId = resolveAssignmentExternalId(assignment);
    const plan = externalId ? planByExternalId.get(externalId) ?? null : null;
    if (Boolean(assignment?.isCompleted) || Boolean(plan?.isCompleted)) return assignment;
    if (toPositiveIntOrNull(plan?.styleProcessVersionId) !== null) return assignment;
    if (plan?.id && linkedPlanIdSet.has(Number(plan.id))) return assignment;

    const cardId =
      resolveOptionalString(assignment?.cardId, null) ??
      resolveOptionalString(plan?.cardId, null);
    const card = cardId ? cardById.get(cardId) ?? null : null;
    if (!card) return assignment;
    const styleId = toPositiveIntOrNull(card?.styleId);
    const style = styleId !== null ? styleByStyleId.get(styleId) ?? null : null;
    if (!style) return assignment;
    const planCtTotalSeconds = resolveAssignmentCtTotalSeconds(plan);
    const planStTotalSeconds = resolvePersistedAssignmentPlanStTotalSeconds(plan);

    const mergedAssignment = {
      ...assignment,
      ...(plan
        ? {
            assignmentCtSnapshot:
              assignment?.assignmentCtSnapshot ?? plan?.assignmentCtSnapshot,
            assignmentCtTotalSeconds:
              (assignment as any)?.assignmentCtTotalSeconds ?? planCtTotalSeconds,
            ctTotalSeconds: assignment?.ctTotalSeconds ?? planCtTotalSeconds,
            assignmentStTotalSeconds:
              (assignment as any)?.assignmentStTotalSeconds ?? planStTotalSeconds,
            stTotalSeconds: assignment?.stTotalSeconds ?? planStTotalSeconds,
          }
        : {}),
    };
    const refreshed = buildRefreshedUnlinkedAssignmentSnapshot({
      assignment: mergedAssignment,
      card,
      style,
      existingSnapshot: plan?.assignmentCtSnapshot ?? null,
      updatedAt,
      updatedBy,
    });
    return refreshed;
  });

  const planUpdates = refreshedAssignments
    .map((assignment) => {
      const externalId = resolveAssignmentExternalId(assignment);
      const plan = externalId ? planByExternalId.get(externalId) ?? null : null;
      if (!plan?.id || linkedPlanIdSet.has(Number(plan.id))) return null;
      const before = {
        quantity: resolveAssignmentQuantity({
          assignmentQuantity: plan.assignmentQuantity,
        }),
        stTotalSeconds: plan.assignmentStTotalSeconds,
        ctTotalSeconds: plan.assignmentCtTotalSeconds,
        assignmentCtSnapshot: resolveNormalizedAssignmentCtSnapshot(plan),
      };
      const after = {
        quantity: resolveAssignmentQuantity(assignment),
        stTotalSeconds: resolveStateAssignmentStTotalSeconds(assignment),
        ctTotalSeconds: resolveAssignmentCtTotalSeconds(assignment),
        assignmentCtSnapshot: resolveNormalizedAssignmentCtSnapshot(assignment),
      };
      if (isDeepEqualByStableJson(before, after)) return null;
      return {
        id: Number(plan.id),
        data: {
          assignmentQuantity: resolveAssignmentQuantity(assignment),
          assignmentStTotalSeconds: resolveStateAssignmentStTotalSeconds(assignment),
          assignmentCtTotalSeconds: resolveAssignmentCtTotalSeconds(assignment),
          assignmentCtSnapshot: (resolveNormalizedAssignmentCtSnapshot(assignment) ??
            Prisma.JsonNull) as Prisma.InputJsonValue | Prisma.NullableJsonNullValueInput,
          updatedAt: new Date(updatedAt),
        },
      };
    })
    .filter((value): value is { id: number; data: any } => Boolean(value));

  if (planUpdates.length === 0) return;

  await prisma.$transaction(async (tx) => {
    for (const update of planUpdates) {
      await tx.assignmentPlan.update({
        where: { id: update.id },
        data: update.data,
      });
    }
  });
};

const refreshIncomingAssignmentCtSnapshotsFromStyles = async ({
  organization,
  cards,
  assignments,
  skippedExternalIds = new Set<string>(),
  existingPlanByExternalId = new Map<string, any>(),
  db,
}: {
  organization: any;
  cards: any[];
  assignments: any[];
  skippedExternalIds?: Set<string>;
  existingPlanByExternalId?: Map<string, any>;
  db: any;
}) => {
  const normalizedAssignments = ensureArray(assignments).filter(
    (assignment) => assignment && typeof assignment === "object"
  );
  const emptyCardById = new Map<string, any>();
  const emptyStyleByStyleId = new Map<number, any>();
  if (normalizedAssignments.length === 0) {
    return {
      assignments: normalizedAssignments,
      cardById: emptyCardById,
      styleByStyleId: emptyStyleByStyleId,
    };
  }

  const cardById = ensureArray(cards).reduce((map, card) => {
    const cardId = resolveOptionalString(card?.id, null);
    if (!cardId || map.has(cardId)) return map;
    map.set(cardId, card);
    return map;
  }, new Map<string, any>());

  const quantityByStyleId = new Map<number, Set<number>>();
  const targetStyleIds = Array.from(
    new Set(
      normalizedAssignments
        .map((assignment) => {
          const externalId = resolveAssignmentExternalId(assignment);
          if (!externalId || skippedExternalIds.has(externalId)) return null;
          if (Boolean(assignment?.isCompleted)) return null;
          const styleId = resolveAssignmentStyleIdForStCalculation({
            assignment,
            cardById,
          });
          if (styleId === null) return null;
          return styleId;
        })
        .filter((styleId): styleId is number => styleId !== null)
    )
  );
  if (targetStyleIds.length === 0) {
    return {
      assignments: normalizedAssignments,
      cardById,
      styleByStyleId: emptyStyleByStyleId,
    };
  }

  let styles = await db.style.findMany({
    where: {
      id: { in: targetStyleIds },
    },
    orderBy: { id: "asc" },
    select: {
      id: true,
      customerOrgId: true, orgId: true,
      updatedAt: true,
      processes: true,
      timeBucketSetVersionId: true,
      timeBucketSetVersion: {
        select: {
          entries: {
            orderBy: { bucketQuantity: "asc" },
            select: { id: true, bucketQuantity: true },
          },
        },
      },
    },
  });
  if (styles.length === 0) {
    return {
      assignments: normalizedAssignments,
      cardById,
      styleByStyleId: emptyStyleByStyleId,
    };
  }

  styles = applyRelationshipTimeBucketContexts({
    styles,
    contextByStyleId: await loadRelationshipTimeBucketContextByStyleId({
      db,
      manufacturerOrgId: organization.id,
      styles,
    }),
  });
  const rawStyleById = new Map<number, any>(
    styles.map((style: any) => [Number(style.id), style])
  );
  normalizedAssignments.forEach((assignment: any) => {
    const externalId = resolveAssignmentExternalId(assignment);
    if (
      !externalId ||
      skippedExternalIds.has(externalId) ||
      Boolean(assignment?.isCompleted)
    ) {
      return;
    }
    const styleId = resolveAssignmentStyleIdForStCalculation({
      assignment,
      cardById,
    });
    const style = styleId !== null ? rawStyleById.get(styleId) ?? null : null;
    if (!style || styleId === null) return;
    const assignmentQuantity = toPositiveInt(resolveAssignmentQuantity(assignment), 1);
    const bucketQuantity = resolveStBucketQuantityFromValues(
      assignmentQuantity,
      ensureArray(style.timeBucketSetVersion?.entries).map(
        (entry) => entry.bucketQuantity
      )
    );
    const current = quantityByStyleId.get(styleId) ?? new Set<number>();
    current.add(bucketQuantity);
    quantityByStyleId.set(styleId, current);
  });

  const processMirrorMap = await ensureStyleStandardsForQuantities({
    styles,
    quantityByStyleId,
    processOrgId: organization.id,
    db,
  });
  const styleByStyleId = ensureArray(styles).reduce((map, style) => {
    const styleId = toPositiveIntOrNull(style?.id);
    if (styleId === null || map.has(styleId)) return map;
    map.set(styleId, {
      ...style,
      timeBucketQuantities: ensureArray(style?.timeBucketSetVersion?.entries).map(
        (entry) => entry.bucketQuantity
      ),
      processes:
        processMirrorMap.get(styleId) ?? normalizeStyleProcesses(style?.processes),
    });
    return map;
  }, new Map<number, any>());

  // A style with structurally-changing assignments may have been assigned
  // before the process-version-confirmation feature existed (or before
  // anyone opened its "process version manager" screen), so it can have
  // zero StyleProcessVersion rows even though it already has live
  // StyleProcess rows and pre-existing AssignmentPlan rows. Auto-creating
  // Ver.1 from the current live processes without adopting historical
  // styleProcessVersionId=null legacy plans here - the same helper
  // used when a brand new assignment is first created - means saving a
  // structural change never dead-ends on "confirm Ver.1 first" for a style
  // that was simply never confirmed.
  const confirmedVersionByStyleId = new Map<number, any>();
  for (const styleId of targetStyleIds) {
    const version = await ensureInitialStyleProcessVersion({
      orgId: organization.id,
      styleId,
      db,
    });
    confirmedVersionByStyleId.set(styleId, version);
  }

  const updatedAt = new Date().toISOString();
  const updatedBy = "SYSTEM:BOARD_SAVE_STYLE_SYNC";
  return {
    cardById,
    styleByStyleId,
    assignments: normalizedAssignments.map((assignment) => {
      const externalId = resolveAssignmentExternalId(assignment);
      if (!externalId || skippedExternalIds.has(externalId)) return assignment;
      if (Boolean(assignment?.isCompleted)) return assignment;
      const existingPlan = existingPlanByExternalId.get(externalId) ?? null;
      if (toPositiveIntOrNull(existingPlan?.styleProcessVersionId) !== null) {
        return {
          ...assignment,
          styleProcessVersionId: existingPlan.styleProcessVersionId,
          assignmentCtSnapshot: existingPlan.assignmentCtSnapshot,
          assignmentCtTotalSeconds: existingPlan.assignmentCtTotalSeconds,
          ctTotalSeconds: existingPlan.assignmentCtTotalSeconds,
          assignmentStSnapshot: existingPlan.assignmentStSnapshot,
          assignmentStTotalSeconds: existingPlan.assignmentStTotalSeconds,
          stTotalSeconds: existingPlan.assignmentStTotalSeconds,
        };
      }

      const cardId = resolveOptionalString(assignment?.cardId, null);
      const card = cardId ? cardById.get(cardId) ?? null : null;
      if (!card) return assignment;
      const styleId = toPositiveIntOrNull(assignment?.styleId ?? card?.styleId);
      if (styleId === null) return assignment;
      const style = styleByStyleId.get(styleId) ?? null;
      if (!style) return assignment;
      const version = confirmedVersionByStyleId.get(styleId) ?? null;
      if (!version) {
        throw createHttpError(
          409,
          `style ${styleId} has no confirmed process version; confirm Ver.1 before assignment`
        );
      }

      const refreshed = buildEditableAssignmentCtSnapshotFromLiveStyle({
        assignment,
        card,
        style: {
          ...style,
          processes: normalizeStyleProcesses(version.processSnapshot),
        },
        existingSnapshot: resolveNormalizedAssignmentCtSnapshot(
          existingPlanByExternalId.get(externalId) ?? null
        ),
        updatedAt,
        updatedBy,
      });
      if (!refreshed.readiness.ready || !refreshed.assignment.assignmentCtSnapshot) {
        return refreshed.assignment;
      }
      const assignmentCtSnapshot = normalizeAssignmentCtSnapshot({
        ...refreshed.assignment.assignmentCtSnapshot,
        styleProcessVersionId: version.id,
        revision: version.versionNumber,
        effectiveFrom: version.confirmedDate,
      });
      return {
        ...refreshed.assignment,
        styleProcessVersionId: version.id,
        assignmentCtSnapshot,
        assignmentCtTotalSeconds: assignmentCtSnapshot?.assignmentCtTotalSeconds ?? null,
        ctTotalSeconds: assignmentCtSnapshot?.assignmentCtTotalSeconds ?? null,
      };
    }),
  };
};

const resolveAssignmentCtSnapshotSaveReadiness = ({
  assignment,
  cardById = new Map<string, any>(),
  styleByStyleId = new Map<number, any>(),
  existingPlanByExternalId = new Map<string, any>(),
}: {
  assignment: any;
  cardById?: Map<string, any>;
  styleByStyleId?: Map<number, any>;
  existingPlanByExternalId?: Map<string, any>;
}) => {
  const externalId = resolveAssignmentExternalId(assignment);
  const snapshot = resolveNormalizedAssignmentCtSnapshot(assignment);
  const processes = ensureArray(snapshot?.processes);
  const pieceCtTotalSeconds = toOptionalFloat(snapshot?.pieceCtTotalSeconds, null);
  const ctTotalSeconds =
    snapshot && processes.length > 0
      ? resolveAssignmentCtTotalSeconds({
          ...assignment,
          assignmentCtSnapshot: snapshot,
        })
      : null;
  const cardId = resolveOptionalString(assignment?.cardId, null);
  const card = cardId ? cardById.get(cardId) ?? null : null;
  const styleId = toPositiveIntOrNull(assignment?.styleId ?? card?.styleId);
  const style = styleId !== null ? styleByStyleId.get(styleId) ?? null : null;

  let reason: string | null = null;
  let canonicalSnapshotResult:
    | ReturnType<typeof buildEditableAssignmentCtSnapshotFromLiveStyle>
    | null = null;
  if (!cardId || !card) {
    reason = "assignment card missing";
  } else if (styleId === null || !style) {
    reason = "assignment style missing";
  } else if (!snapshot) {
    reason = "missing snapshot";
  } else if (processes.length === 0) {
    reason = "snapshot has no processes";
  } else if (pieceCtTotalSeconds === null || pieceCtTotalSeconds <= 0) {
    reason = "snapshot piece CT total missing";
  } else if (ctTotalSeconds === null) {
    reason = "snapshot assignment CT total missing";
  } else if (!hasValidAssignmentProcessRefs(assignment, false)) {
    reason = SNAPSHOT_REFERENCE_ERROR;
  } else if (toPositiveIntOrNull(snapshot?.styleProcessVersionId) !== null) {
    // A versioned assignment is validated against its immutable stored snapshot.
    // The current StyleProcess rows may be a newer, still-unconfirmed draft.
    reason = null;
  } else {
    canonicalSnapshotResult = buildEditableAssignmentCtSnapshotFromLiveStyle({
      assignment,
      card,
      style,
      existingSnapshot: resolveNormalizedAssignmentCtSnapshot(
        (externalId ? existingPlanByExternalId.get(externalId) : null) ?? null
      ),
      updatedAt:
        snapshot?.updatedAt ?? assignment?.ctUpdatedAt ?? new Date(0).toISOString(),
      updatedBy:
        snapshot?.updatedBy ??
        resolveOptionalString(assignment?.ctUpdatedBy, null) ??
        "SYSTEM:VALIDATION",
    });
    if (!canonicalSnapshotResult.readiness.ready) {
      reason =
        canonicalSnapshotResult.readiness.reason ?? "live style CT unresolved";
    } else {
      const comparableCurrentSnapshot = toComparableAssignmentCtSnapshot(snapshot);
      const comparableCanonicalSnapshot = toComparableAssignmentCtSnapshot(
        canonicalSnapshotResult.assignment.assignmentCtSnapshot
      );
      if (
        comparableCurrentSnapshot === null ||
        comparableCanonicalSnapshot === null ||
        toStableJsonText(comparableCurrentSnapshot) !==
          toStableJsonText(comparableCanonicalSnapshot)
      ) {
        reason = "snapshot mismatch with live style";
      } else {
        const expectedCtTotalSeconds = resolveAssignmentCtTotalSeconds(
          canonicalSnapshotResult.assignment
        );
        if (
          expectedCtTotalSeconds === null ||
          expectedCtTotalSeconds !== ctTotalSeconds
        ) {
          reason = "snapshot assignment CT total mismatch";
        }
      }
    }
  }

  return {
    ready: reason === null,
    reason,
    snapshot,
    ctTotalSeconds,
    processCount: processes.length,
    pieceCtTotalSeconds,
    expectedProcessCount:
      canonicalSnapshotResult?.readiness.expectedProcessCount ?? null,
    resolvedProcessCount:
      canonicalSnapshotResult?.readiness.resolvedProcessCount ?? null,
    missingProcessKeys:
      canonicalSnapshotResult?.readiness.missingProcessKeys ?? [],
  };
};

const assertAssignmentCtSnapshotsReadyForBoardSave = ({
  orgId,
  assignments,
  skippedExternalIds = new Set<string>(),
  cardById = new Map<string, any>(),
  styleByStyleId = new Map<number, any>(),
  existingPlanByExternalId = new Map<string, any>(),
}: {
  orgId: number;
  assignments: any[];
  skippedExternalIds?: Set<string>;
  cardById?: Map<string, any>;
  styleByStyleId?: Map<number, any>;
  existingPlanByExternalId?: Map<string, any>;
}) => {
  const issues = ensureArray(assignments)
    .map((assignment) => {
      const externalId = resolveAssignmentExternalId(assignment);
      if (!externalId) return null;
      if (Boolean(assignment?.isCompleted)) return null;
      if (skippedExternalIds.has(externalId)) return null;
      const cardId = resolveOptionalString(assignment?.cardId, null);
      const card = cardId ? cardById.get(cardId) ?? null : null;

      const readiness = resolveAssignmentCtSnapshotSaveReadiness({
        assignment,
        cardById,
        styleByStyleId,
        existingPlanByExternalId,
      });
      if (readiness.ready) return null;
      return {
        externalId,
        cardId,
        styleId: toPositiveIntOrNull(assignment?.styleId ?? card?.styleId),
        workOrderId: toPositiveIntOrNull(assignment?.workOrderId),
        quantity: resolveAssignmentQuantity(assignment),
        reason: readiness.reason ?? "unknown CT snapshot issue",
      };
    })
    .filter((issue): issue is {
      externalId: string;
      cardId: string | null;
      styleId: number | null;
      workOrderId: number | null;
      quantity: number | null;
      reason: string;
    } => Boolean(issue));

  if (issues.length === 0) return;

  console.warn(
    `[assignment-board-state] orgId=${orgId} blocked save because editable assignments have no usable CT snapshot: ${issues
      .slice(0, 20)
      .map(
        (issue) =>
          `${issue.externalId} card=${issue.cardId ?? "-"} styleId=${issue.styleId ?? "-"} workOrderId=${issue.workOrderId ?? "-"} qty=${issue.quantity ?? "-"} reason=${issue.reason}`
      )
      .join("; ")}${issues.length > 20 ? `; ... +${issues.length - 20}` : ""}`
  );

  throw createHttpError(
    409,
    `assignment CT snapshot required before save: ${issues
      .slice(0, 10)
      .map((issue) => `${issue.externalId} (${issue.reason})`)
      .join(", ")}`
  );
};

const assertAssignmentPlansCanBeDetached = async ({
  planIds,
  db = prisma,
}: {
  planIds: any;
  db?: any;
}) => {
  const usedPlan=await db.assignmentPlan.findFirst({where:{id:{in:normalizePlanIdList(planIds)},OR:[{isCompleted:true},{completedAt:{not:null}},{productionCompletedAt:{not:null}},{closedAt:{not:null}}]},select:{id:true}});
  if(usedPlan)throw createHttpError(409,'RECORD_DELETE_IN_USE');
  const linkedPlanIds = await loadLinkedWorkRecordPlanIds({ planIds, db });
  if (linkedPlanIds.length === 0) return;
  throw createHttpError(
    409,
    `assignment plan has linked work records and cannot be removed (${linkedPlanIds
      .slice(0, 10)
      .join(",")})`
  );
};
const detachWorkRecordsAndDeleteAssignmentPlans = async ({
  planIds,
  db = prisma,
  requireIncomplete = false,
}: {
  planIds: any;
  db?: any;
  // When true, the delete only removes plans that are still isCompleted:false
  // at the moment of deletion (compare-and-swap), and throws 409 if a plan
  // was completed between the caller's earlier read and this delete. Callers
  // including full board reset and order cleanup never remove used plans.
  // Keep the atomic comparison when cancelling an unused plan - see AGENTS.md "완료된 assignment는
  // 읽기 전용" invariant and the 2026-09 assignment-cancel race fix.
  requireIncomplete?: boolean;
}): Promise<{ detachedCount: number; deletedCount: number }> => {
  const normalizedPlanIds = normalizePlanIdList(planIds);
  if (normalizedPlanIds.length === 0) {
    return { detachedCount: 0, deletedCount: 0 };
  }
  await assertAssignmentPlansCanBeDetached({
    planIds: normalizedPlanIds,
    db,
  });
  const deletedResult = await db.assignmentPlan.deleteMany({
    where: requireIncomplete
      ? { id: { in: normalizedPlanIds }, isCompleted: false }
      : { id: { in: normalizedPlanIds } },
  });
  const deletedCount = toNonNegativeInt(deletedResult?.count, 0);
  if (requireIncomplete && deletedCount !== normalizedPlanIds.length) {
    throw createHttpError(
      409,
      "assignment was completed before it could be cancelled"
    );
  }
  return {
    detachedCount: 0,
    deletedCount,
  };
};
type OrderStyleRemovalIssue = {
  styleId: number;
  styleCode: string;
  styleName: string;
  code: string;
  message: string;
};
const accumulateStyleProcessGenderQuantity = (
  bucket: StyleProcessGenderQuantities,
  rawGender: "M" | "W" | "U" | null,
  quantity: number
) => {
  bucket.total += quantity;
  if (rawGender === "M") bucket.male += quantity;
  else if (rawGender === "W") bucket.female += quantity;
  else if (rawGender === "U") bucket.unisex = (bucket.unisex || 0) + quantity;
  else bucket.unspecified += quantity;
};

// Fetch WorkOrderItem rows
// directly for a set of workOrderIds (board-save paths don't have a loaded
// `order` object with workOrderItems attached). Keyed by "workOrderId:styleId"
// since the same style can appear in multiple orders with different splits.
const loadStyleGenderQuantityMapForWorkOrderIds = async (
  workOrderIds: number[],
  db: any
): Promise<Map<string, StyleProcessGenderQuantities>> => {
  const map = new Map<string, StyleProcessGenderQuantities>();
  const ids = Array.from(
    new Set(
      ensureArray(workOrderIds)
        .map((id) => toPositiveIntOrNull(id))
        .filter((id): id is number => id !== null)
    )
  );
  if (ids.length === 0) return map;
  const rows = await db.workOrderItem.findMany({
    where: { workOrderId: { in: ids } },
    select: {
      workOrderId: true,
      styleId: true,
      gender: true,
      totalQuantity: true,
      sizeQuantities: true,
    },
  });
  rows.forEach((row: any) => {
    const workOrderId = toPositiveIntOrNull(row?.workOrderId);
    const styleId = toPositiveIntOrNull(row?.styleId);
    if (workOrderId === null || styleId === null) return;
    const item = workOrderItemToItemShape(row);
    const quantity = Math.max(0, Math.round(Number(sumOrderItemQuantity(item)) || 0));
    if (quantity <= 0) return;
    const key = `${workOrderId}:${styleId}`;
    const bucket =
      map.get(key) ?? { total: 0, male: 0, female: 0, unspecified: 0 };
    accumulateStyleProcessGenderQuantity(
      bucket,
      normalizeWorkOrderItemGender(row?.gender, null),
      quantity
    );
    map.set(key, bucket);
  });
  return map;
};

const buildOrderModificationLockState = ({
  order,
  isAssignmentLocked = false,
}: {
  order: any;
  isAssignmentLocked?: boolean;
}) => {
  const isManualLocked = Boolean(order?.invoiceFinalLockedAt);
  const assignmentLocked = Boolean(isAssignmentLocked);
  return {
    isManualLocked,
    isAssignmentLocked: assignmentLocked,
    canToggle: false,
    isLocked: isManualLocked,
  };
};
const loadOrderAssignmentModificationLockMap = async (
  orders: any[]
): Promise<Map<string, boolean>> => {
  const safeOrders = ensureArray(orders).filter((order) => order && typeof order === "object");
  const orderIds = Array.from(
    new Set(
      safeOrders
        .map((order) => resolveOptionalString(order?.orderId ?? order?.id, null))
        .filter((value): value is string => Boolean(value))
    )
  );
  const lockMap = new Map<string, boolean>();
  if (orderIds.length === 0) return lockMap;

  const workOrderIdSet = new Set(
    safeOrders
      .map((order) => toPositiveIntOrNull(order?.id))
      .filter((value): value is number => value !== null)
  );
  if (workOrderIdSet.size === 0) return lockMap;
  const workOrderIds = Array.from(workOrderIdSet);
  const orgIds = Array.from(
    new Set(safeOrders.flatMap((order) => getOrderRelatedOrgIds(order)))
  );
  if (orgIds.length === 0) return lockMap;

  let lockedPlans: Array<{
    workOrderId: number | null;
    assignmentCard: { workOrderId: number | null } | null;
  }> = [];
  try {
    lockedPlans = await prisma.assignmentPlan.findMany({
      where: {
        orgId: { in: orgIds },
        assignmentCtTotalSeconds: { not: null },
        OR: [
          { workOrderId: { in: workOrderIds } },
          { assignmentCard: { is: { workOrderId: { in: workOrderIds } } } },
        ],
      },
      select: {
        workOrderId: true,
        assignmentCard: { select: { workOrderId: true } },
      },
    });
  } catch (error) {
    if (!isAssignmentPlanMissingColumnError(error)) throw error;
    lockedPlans = await prisma.assignmentPlan.findMany({
      where: {
        orgId: { in: orgIds },
        assignmentCtSnapshot: { not: Prisma.JsonNull },
        OR: [
          { workOrderId: { in: workOrderIds } },
          { assignmentCard: { is: { workOrderId: { in: workOrderIds } } } },
        ],
      },
      select: {
        workOrderId: true,
        assignmentCard: { select: { workOrderId: true } },
      },
    });
  }
  lockedPlans.forEach((plan) => {
    const planWorkOrderId = toPositiveIntOrNull(plan?.workOrderId);
    const cardWorkOrderId = toPositiveIntOrNull(plan?.assignmentCard?.workOrderId);
    if (
      planWorkOrderId !== null &&
      cardWorkOrderId !== null &&
      planWorkOrderId !== cardWorkOrderId
    ) {
      console.warn(
        `[order-lock] AssignmentPlan.workOrderId drift: planWorkOrderId=${planWorkOrderId} cardWorkOrderId=${cardWorkOrderId}`
      );
    }
    const workOrderId =
      planWorkOrderId !== null && workOrderIdSet.has(planWorkOrderId)
        ? planWorkOrderId
        : cardWorkOrderId !== null && workOrderIdSet.has(cardWorkOrderId)
          ? cardWorkOrderId
          : null;
    if (workOrderId !== null && workOrderIdSet.has(workOrderId)) {
      const matchingOrder = safeOrders.find(
        (order) => toPositiveIntOrNull(order?.id) === workOrderId
      );
      const matchingOrderId = resolveOptionalString(matchingOrder?.orderId, null);
      if (matchingOrderId) {
        lockMap.set(matchingOrderId, true);
      }
      return;
    }
  });
  return lockMap;
};
const isOrderAssignmentModificationLocked = async (order: any, db: Prisma.TransactionClient = prisma): Promise<boolean> => {
  const workOrderId = toPositiveIntOrNull(order?.id);
  if (workOrderId === null) return false;
  const orgIds = getOrderRelatedOrgIds(order);
  if (orgIds.length === 0) return false;

  let lockedPlan: { id: number } | null = null;
  try {
    lockedPlan = await db.assignmentPlan.findFirst({
      where: {
        orgId: { in: orgIds },
        assignmentCtTotalSeconds: { not: null },
        OR: [
          { workOrderId },
          { assignmentCard: { is: { workOrderId } } },
        ],
      },
      select: { id: true },
    });
  } catch (error) {
    if (!isAssignmentPlanMissingColumnError(error)) throw error;
    lockedPlan = await db.assignmentPlan.findFirst({
      where: {
        orgId: { in: orgIds },
        assignmentCtSnapshot: { not: Prisma.JsonNull },
        OR: [
          { workOrderId },
          { assignmentCard: { is: { workOrderId } } },
        ],
      },
      select: { id: true },
    });
  }
  return Boolean(lockedPlan);
};
const getOrderModificationLockState = async (order: any, db: Prisma.TransactionClient = prisma) =>
  buildOrderModificationLockState({
    order,
    isAssignmentLocked: await isOrderAssignmentModificationLocked(order, db),
  });
const isOrderModificationLocked = async (order: any, db: Prisma.TransactionClient = prisma): Promise<boolean> => {
  return (await getOrderModificationLockState(order, db)).isLocked;
};
// repairAssignmentPlanDisplayRows was retired here (Phase C of the
// AssignmentCard/AssignmentPlan FK+join redesign): it re-derived
// orderNo/customer/label/colorName by string-parsing AssignmentPlan.cardId
// through string-derived identity matching, which had a known-broken style
// match (Style.code string key vs the numeric styleId embedded in cardId) -
// the same bug class as AGENTS.md 42. Now that toAssignmentPlanResponse/GET
// /assignment-plans join through the real workOrderId/styleId/buyerOrgId FKs
// directly, and PUT /assignment-board-state no longer tries to "repair"
// display text from parsed strings, there is no remaining server-side display
// fallback path for assignments.
const toAssignmentPlanResponse = (plan: any) => {
  const assignmentCtSnapshot = resolveNormalizedAssignmentCtSnapshot(plan);
  const snapshotSchedule =
    assignmentCtSnapshot && typeof assignmentCtSnapshot === "object"
      ? (assignmentCtSnapshot as any).schedule
      : null;
  const ctTotalSeconds = resolveAssignmentCtTotalSeconds({
    ...plan,
    assignmentCtSnapshot,
  });
  const finalQuantity = toOptionalNonNegativeInt(plan?.finalQuantity, null);
  const closedQty = resolveAssignmentPlanClosedQty(plan);
  const completedAt = resolveAssignmentPlanClosedAt(plan);
  const isCompleted = plan?.isCompleted === true;
  const closeMode =
    resolveOptionalString(plan?.closeMode, null) ??
    resolveAssignmentPlanCloseMode({
      closedQty,
      targetQty: resolveAssignmentQuantity(plan),
    });
  const closeBasis = resolveAssignmentPlanCloseBasis(plan);
  // Phase E (AssignmentCard/AssignmentPlan FK+join redesign): orderNo/
  // customer/label/previewUrl are no longer stored columns at all - these are
  // now the only source, resolved purely from workOrderId/styleId/buyerOrgId.
  const joinedOrderNo = resolveOptionalString(plan?.workOrder?.orderNumber, null);
  const joinedCustomer = resolveOptionalString(plan?.buyerOrg?.name, null);
  const joinedCustomerNameKo = resolveOptionalString(plan?.buyerOrg?.nameKo, null);
  const joinedCustomerNameVi = resolveOptionalString(plan?.buyerOrg?.nameVi, null);
  const joinedLabel = resolveOptionalString(plan?.style?.name, null);
  const joinedPreviewUrl =
    Array.isArray(plan?.style?.imageUrls) && plan.style.imageUrls.length > 0
      ? plan.style.imageUrls[0]
      : null;
  return {
    id: plan.externalId,
    factoryId: String(plan.factoryId),

    cardId: plan.cardId ?? "",
    workOrderId: toPositiveIntOrNull(plan?.workOrderId),
    // styleId/buyerOrgId: read via the joined relation first (every current
    // select variant includes `style`/`buyerOrg`), falling back to the raw
    // scalar for any caller that selects the FK column directly instead.
    // Without these, board-state comparisons (isSameAssignmentStateContent)
    // saw an extra key on the incoming side only (hydrateAssignmentFkRefsFromCards
    // always sets styleId/buyerOrgId from the card) and treated every
    // untouched assignment as "changed" - fatal for completed assignments,
    // whose write guard doesn't compare these fields either.
    styleId: toPositiveIntOrNull(plan?.style?.id ?? plan?.styleId),
    styleProcessVersionId: toPositiveIntOrNull(plan?.styleProcessVersionId),
    styleProcessVersionNumber: toPositiveIntOrNull(
      plan?.styleProcessVersion?.versionNumber
    ),
    styleProcessVersionConfirmedDate: normalizeDateKey(
      plan?.styleProcessVersion?.confirmedDate
    ),
    buyerOrgId: toPositiveIntOrNull(plan?.buyerOrg?.id ?? plan?.buyerOrgId),
    orderNo: joinedOrderNo ?? "",
    customer: joinedCustomer ?? "",
    // Organization.nameKo/nameVi via the buyerOrg FK - lets the frontend show
    // a localized name the same way AssignmentCard already does
    // (resolveCardCustomerDisplay), instead of always showing whatever
    // single language buyerOrg.name happens to be in.
    customerNameKo: joinedCustomerNameKo ?? "",
    customerNameVi: joinedCustomerNameVi ?? "",
    label: joinedLabel ?? "",
    // colorId/colorName/color/stripeColor/imageUrl/thumbnailUrl were dropped
    // in Phase D (AssignmentCard/AssignmentPlan FK+join redesign) - color/
    // gender were never tracked at the assignment level (confirmed always
    // empty), and color/stripeColor/imageUrl/thumbnailUrl were write-only
    // (never read back by the frontend, which recomputes basis-color at
    // render time and only ever reads previewUrl for the image). Kept as
    // static empty values here, not read from any column, so the response
    // shape is unchanged for any client still checking these fields.
    colorId: null,
    colorName: "",
    previewUrl: joinedPreviewUrl ?? "",
    imageUrl: "",
    thumbnailUrl: "",
    quantity: resolveAssignmentQuantity(plan),
    originOrderId: plan.originOrderId ?? "",
    basis: plan.basis ?? "",
    ctTotalSeconds,
    assignmentCtSnapshot,
    ctUpdatedBy: assignmentCtSnapshot?.updatedBy ?? "",
    ctUpdatedAt: assignmentCtSnapshot?.updatedAt ?? null,
    color: "",
    stripeColor: "",
    stTotalSeconds: resolvePersistedAssignmentPlanStTotalSeconds(plan),
    startIndex: plan.startIndex,
    endIndex: plan.endIndex,
    startDateKey: normalizeDateKey(snapshotSchedule?.startDateKey),
    endDateKey: normalizeDateKey(snapshotSchedule?.endDateKey),
    startDayOffsetPercent: plan.startDayOffsetPercent ?? null,
    startDayPercent: plan.startDayPercent ?? null,
    endDayPercent: plan.endDayPercent ?? null,
    isCompleted,
    finalQuantity,
    closedQty,
    completedAt,
    closedAt: completedAt,
    closedBy: resolveOptionalString(plan?.closedBy, null),
    closeMode,
    closeBasis,
    completionReason: resolveOptionalString(plan?.completionReason, null),
    completionAdjustmentHistory: ensureArray(plan?.completionAdjustmentHistory).filter((entry:any)=>entry?.source!=="ORDER_ADMIN"),
    atTrainingExcluded: plan?.atTrainingExcluded === true,
    atTrainingExclusionReason: resolveOptionalString(plan?.atTrainingExclusionReason, null),
    isPayrollLocked: Boolean(plan?.isPayrollLocked),
    payrollLockMonth: resolveOptionalString(plan?.payrollLockMonth, null),
    createdAt: plan.createdAt,
    updatedAt: plan.updatedAt,
  };
};
const annotateAssignmentPlanRowsWithPayrollLocks = async (
  orgId: number,
  plans: any[],
  db: Prisma.TransactionClient = prisma
) => {
  const monthByExternalId = new Map<string, string>();
  ensureArray(plans).forEach((plan) => {
    const externalId = resolveOptionalString(plan?.externalId, null);
    const monthKey = resolveAssignmentPlanPayrollLockMonth(plan);
    if (externalId && monthKey) monthByExternalId.set(externalId, monthKey);
  });
  const lockedMonthSet = await loadLockedPayrollMonthSet(
    orgId,
    Array.from(monthByExternalId.values()),
    db
  );
  return ensureArray(plans).map((plan) => {
    const externalId = resolveOptionalString(plan?.externalId, null);
    const payrollLockMonth = externalId ? monthByExternalId.get(externalId) || null : null;
    const isPayrollLocked = payrollLockMonth ? lockedMonthSet.has(payrollLockMonth) : false;
    return {
      ...plan,
      payrollLockMonth,
      isPayrollLocked,
    };
  });
};
const syncAssignmentPlanWorkOrderRefs = async (
  orgId: number,
  items: any[],
  db: any = prisma
) => {
  const normalizedItems = ensureArray(items).filter(
    (item) => item && typeof item === "object"
  );
  if (normalizedItems.length === 0) return [];

  const cardIds = Array.from(
    new Set(
      normalizedItems
        .map((item) => resolveOptionalString(item?.cardId, null))
        .filter((value): value is string => Boolean(value))
    )
  );
  const assignmentCardByCardId = new Map<string, any>();
  if (cardIds.length > 0) {
    const assignmentCards = await db.assignmentCard.findMany({
      where: { orgId, cardId: { in: cardIds } },
      select: {
        cardId: true,
        styleId: true,
        workOrderId: true,
        buyerOrgId: true,
      },
    });
    assignmentCards.forEach((card: any) => {
      const cardId = resolveOptionalString(card?.cardId, null);
      if (cardId) assignmentCardByCardId.set(cardId, card);
    });
  }
  const itemsWithCardRefs = normalizedItems.map((item) => {
    const cardId = resolveOptionalString(item?.cardId, null);
    const card = cardId ? assignmentCardByCardId.get(cardId) ?? null : null;
    return {
      ...item,
      workOrderId:
        toPositiveIntOrNull(item?.workOrderId) ?? toPositiveIntOrNull(card?.workOrderId),
      styleId: toPositiveIntOrNull(item?.styleId) ?? toPositiveIntOrNull(card?.styleId),
      buyerOrgId:
        toPositiveIntOrNull(item?.buyerOrgId) ?? toPositiveIntOrNull(card?.buyerOrgId),
    };
  });

  const directWorkOrderIds = collectPositiveIntSet(
    ...itemsWithCardRefs.map((item) => item?.workOrderId)
  );
  if (directWorkOrderIds.length === 0) {
    console.warn(
      `[assignment-board-state] orgId=${orgId} missing workOrderId FK after AssignmentCard lookup; cardIds=${cardIds
        .slice(0, 10)
        .join(",")}`
    );
    throw createHttpError(
      409,
      "assignment plan payload is missing workOrderId FK; cannot save assignment plans accurately"
    );
  }

  const workOrders = await db.workOrder.findMany({
    where: {
      AND: [
        { OR: getOrderAccessWhere(orgId) },
        { id: { in: directWorkOrderIds } },
      ],
    },
    select: {
      id: true,
      orgId: true,
      buyerOrgId: true,
      sellerOrgId: true,
      orderId: true,
      orderNumber: true,
      buyerOrg: {
        select: { id: true, name: true, nameKo: true, nameVi: true },
      },
      customerOrg: {
        select: { id: true, name: true, nameKo: true, nameVi: true },
      },
    },
  });
  const workOrderById = new Map<number, any>();
  ensureArray(workOrders).forEach((row) => {
    const workOrderId = toPositiveIntOrNull(row?.id);
    if (workOrderId !== null && !workOrderById.has(workOrderId)) {
      workOrderById.set(workOrderId, row);
    }
  });

  return itemsWithCardRefs.map((item) => {
    const externalId = resolveAssignmentExternalId(item) ?? "(unknown assignment)";
    const directWorkOrderId = toPositiveIntOrNull(item?.workOrderId);
    if (directWorkOrderId === null) {
      console.warn(
        `[assignment-board-state] orgId=${orgId} assignment=${externalId} cardId=${resolveOptionalString(item?.cardId, null) ?? ""} missing workOrderId FK`
      );
      throw createHttpError(
        409,
        `assignment ${externalId} is missing workOrderId FK; cannot save assignment plan accurately`
      );
    }
    const matchedWorkOrder = workOrderById.get(directWorkOrderId) ?? null;
    if (!matchedWorkOrder) {
      console.warn(
        `[assignment-board-state] orgId=${orgId} assignment=${externalId} inaccessible workOrderId=${directWorkOrderId}`
      );
      throw createHttpError(
        409,
        `assignment ${externalId} references an inaccessible or missing workOrderId FK (${directWorkOrderId})`
      );
    }
    // orderNo/customer display copies are not written to AssignmentPlan
    // anymore. This function only verifies workOrderId and resolves buyerOrgId
    // through the WorkOrder relation.
    return {
      ...item,
      workOrderId: toPositiveIntOrNull(matchedWorkOrder?.id),
      // Real FK (Phase B) - resolved from the same matchedWorkOrder used for
      // the orderNo/customer matching above.
      buyerOrgId:
        toPositiveIntOrNull(matchedWorkOrder?.customerOrg?.id ?? matchedWorkOrder?.buyerOrg?.id) ??
        toPositiveIntOrNull(item?.buyerOrgId),
    };
  });
};
const normalizeAssignmentPlanPayload = (
  items: any,
  scopeMaps: { byFactoryId: Map<number, { factoryId: number }> } | null = null
) =>
  ensureArray(items)
    .map((item) => {
      if (!item || typeof item !== "object") return null;

      const externalId = resolveOptionalString(item.id ?? item.externalId, null);
      const resolvedFactoryId = toPositiveIntOrNull(item.factoryId);
      if (!externalId || !resolvedFactoryId || (scopeMaps && !scopeMaps.byFactoryId.has(resolvedFactoryId))) {
        throw createHttpError(400, "assignment factoryId is invalid");
      }

      const startIndex = toSignedInt(item.startIndex, 0);
      const endIndex = Math.max(startIndex, toSignedInt(item.endIndex, startIndex));
      const assignmentCtSnapshot = resolveNormalizedAssignmentCtSnapshot(item);
      const assignmentStSnapshot =
        item?.assignmentStSnapshot &&
        typeof item.assignmentStSnapshot === "object" &&
        !Array.isArray(item.assignmentStSnapshot)
          ? item.assignmentStSnapshot
          : null;
      const ctTotalSeconds = resolveAssignmentCtTotalSeconds({
        ...item,
        assignmentCtSnapshot,
      });
      const stTotalSeconds = resolveStateAssignmentStTotalSeconds(item);
      return {
        factoryId: resolvedFactoryId,
        externalId,
        cardId: resolveOptionalString(item.cardId, null),
        workOrderId: toPositiveIntOrNull(item?.workOrderId),
        // customer/label/previewUrl and the already-dead
        // colorId/colorName/imageUrl/thumbnailUrl/color/stripeColor keys are
        // not carried through anymore: none of them are written to
        // AssignmentPlan (Phase D/E), so normalizing them here was pointless.
        orderNo: resolveOptionalString(item.orderNo, null),
        quantity: resolveAssignmentQuantity(item),
        originOrderId: resolveOptionalString(item.originOrderId, null),
        basis: resolveOptionalString(item.basis, null),
        ctTotalSeconds,
        assignmentCtSnapshot,
        assignmentStSnapshot,
        stTotalSeconds,
        startIndex,
        endIndex,
        startDayOffsetPercent: toOptionalFloat(item.startDayOffsetPercent, null),
        startDayPercent: toOptionalFloat(item.startDayPercent, null),
        endDayPercent: toOptionalFloat(item.endDayPercent, null),
        updatedAt: new Date(),
      };
    })
    .filter((item): item is any => Boolean(item))
    .reduce((acc: any, item: any) => {
      if (acc.seen.has(item.externalId)) return acc;
      acc.seen.add(item.externalId);
      acc.rows.push(item);
      return acc;
    }, { seen: new Set<string>(), rows: [] as any[] }).rows;
const assertFiniteAssignmentScheduleIndices = (items: any[]) => {
  ensureArray(items).forEach((item, index) => {
    const externalId = resolveAssignmentExternalId(item) ?? `#${index + 1}`;
    const startIndex = Number(item?.startIndex);
    const endIndex = Number(item?.endIndex);
    if (!Number.isFinite(startIndex)) {
      throw createHttpError(400, `assignment ${externalId} has invalid startIndex`);
    }
    if (!Number.isFinite(endIndex)) {
      throw createHttpError(400, `assignment ${externalId} has invalid endIndex`);
    }
  });
};

// syncAssignmentPlanColorRefs was retired in Phase D
// (AssignmentCard/AssignmentPlan FK+join redesign) along with
// AssignmentPlan.colorId/colorName - color/gender were never tracked at the
// assignment level (the frontend never sent a real color, so this function's
// AttrColor lookup always no-op'd in practice).
const toAssignmentPlanWriteData = (
  item: any,
  cardIdToAssignmentCardId?: Map<
    string,
    { id: number; styleId: number | null; workOrderId: number | null; buyerOrgId: number | null; orgRelationshipId: number | null }
  >
) => {
  const assignmentCtSnapshot = resolveNormalizedAssignmentCtSnapshot(item);
  const ctTotalSeconds = resolveAssignmentCtTotalSeconds({
    ...item,
    assignmentCtSnapshot,
  });
  const cardIdString = resolveOptionalString(item?.cardId, null);
  const matchedCard =
    cardIdString && cardIdToAssignmentCardId
      ? cardIdToAssignmentCardId.get(cardIdString) ?? null
      : null;
  // Real FK (AGENTS.md 43), replacing the "cardId string happens to match"
  // convention. cardId itself is still written below as the stable external
  // board identifier, but joins must use assignmentCardId/styleId/workOrderId.
  const assignmentCardId = matchedCard?.id ?? null;
  // Real FK (Phase B of the AssignmentCard/AssignmentPlan FK+join redesign):
  // styleId/buyerOrgId always come from the matched AssignmentCard, never
  // re-derived independently, so a plan always agrees with the card it was
  // scheduled from.
  const styleId = matchedCard?.styleId ?? null;
  const buyerOrgId = matchedCard?.buyerOrgId ?? null;
  const orgRelationshipId = matchedCard?.orgRelationshipId ?? null;
  const workOrderId =
    toPositiveIntOrNull(matchedCard?.workOrderId) ?? toPositiveIntOrNull(item?.workOrderId);
  const assignmentStSnapshot =
    item?.assignmentStSnapshot &&
    typeof item.assignmentStSnapshot === "object" &&
    !Array.isArray(item.assignmentStSnapshot)
      ? item.assignmentStSnapshot
      : null;
  const usesPtDerivedSt = ensureArray(assignmentStSnapshot?.processes).some(
    (process) =>
      process?.stSource === "PT_DERIVED" ||
      process?.stSource === "BUCKET_INHERITED_REVIEW"
  );
  const usesStSeedForCt = ensureArray(assignmentCtSnapshot?.processes).some(
    (process) => process?.source === "ST"
  );
  const ctReviewRequired = usesPtDerivedSt && usesStSeedForCt;
  // Completion state is owned by dedicated completion endpoints.
  // Assignment board save must not overwrite completion-related fields.
  return {
    factoryId: item.factoryId,

    cardId: item.cardId ?? null,
    assignmentCardId,
    styleId,
    buyerOrgId,
    orgRelationshipId,
    workOrderId,
    // orderNo/customer/label/previewUrl dropped in Phase E, and
    // colorId/colorName/color/stripeColor/imageUrl/thumbnailUrl dropped in
    // Phase D - see the comment in toAssignmentPlanResponse. Not written
    // anymore even if a client still sends them (harmless extra JSON keys).
    assignmentQuantity: item.assignmentQuantity ?? item.quantity ?? null,
    originOrderId: item.originOrderId ?? null,
    basis: item.basis ?? null,
    assignmentCtTotalSeconds: ctTotalSeconds,
    assignmentCtSnapshot: (assignmentCtSnapshot ?? Prisma.JsonNull) as Prisma.InputJsonValue | Prisma.NullableJsonNullValueInput,
    assignmentStTotalSeconds: resolveStateAssignmentStTotalSeconds(item),
    // A partial board update must never clear a previously frozen process list.
    // New plans are validated by assertAssignmentProcessRefs before createMany.
    ...(ensureArray(assignmentStSnapshot?.processes).length > 0
      ? { assignmentStSnapshot: assignmentStSnapshot as Prisma.InputJsonValue }
      : {}),
    ctReviewRequired,
    ...(ctReviewRequired
      ? { ctReviewedAt: null, ctReviewedByEmployeeId: null }
      : {}),
    startIndex: item.startIndex,
    endIndex: item.endIndex,
    startDayOffsetPercent: item.startDayOffsetPercent ?? null,
    startDayPercent: item.startDayPercent ?? null,
    endDayPercent: item.endDayPercent ?? null,
  };
};
// Diagnostic-only coverage check for newly created AssignmentPlan rows. The
// save path now refreshes editable CT snapshots from the live style-process
// mirror and then blocks if a usable CT snapshot still cannot be built, so
// this helper should not be the final safety gate. It remains useful for
// surfacing process-code coverage drift after a create.

const COMPLETED_ASSIGNMENT_PLAN_WRITE_SELECT = {
  id: true,
  externalId: true,
  factoryId: true,
  cardId: true,
  workOrderId: true,
  // styleId/buyerOrgId: real scalar FK columns on AssignmentPlan (not a join-
  // only value), so selecting them directly here is safe. Added alongside the
  // toAssignmentPlanResponse fix so a genuine attempt to change a completed
  // assignment's style/buyer FK is caught here with an explicit field name
  // instead of silently passing this guard and failing opaquely later at the
  // updateMany(isCompleted:false) fallback.
  styleId: true,
  buyerOrgId: true,
  // orderNo/customer/label/previewUrl dropped in Phase E - see the comment in
  // toAssignmentPlanResponse. They're no longer real write fields, so they're
  // no longer part of the completed-assignment structural-change comparison
  // below either.
  assignmentQuantity: true,
  originOrderId: true,
  basis: true,
  assignmentCtTotalSeconds: true,
  assignmentCtSnapshot: true,
  assignmentStTotalSeconds: true,
  assignmentStSnapshot: true,
  ctReviewRequired: true,
  ctReviewedAt: true,
  ctReviewedByEmployeeId: true,
  startIndex: true,
  endIndex: true,
  startDayOffsetPercent: true,
  startDayPercent: true,
  endDayPercent: true,
  isCompleted: true,
};
const normalizeAssignmentFactoryIdForWriteCompare = (value: any): number | null => {
  const factoryId = toNumberOrNull(value);
  return typeof factoryId === "number" && Number.isFinite(factoryId)
    ? Math.round(factoryId)
    : null;
};
const buildCompletedAssignmentWriteComparable = (item: any) => {
  const assignmentCtSnapshot = normalizeAssignmentCtSnapshot(
    item?.assignmentCtSnapshot ?? item?.ctSnapshot
  );
  const assignmentCtTotalSeconds = resolveAssignmentCtTotalSeconds({
    ...item,
    assignmentCtSnapshot,
  });
  return {
    factoryId: normalizeAssignmentFactoryIdForWriteCompare(item?.factoryId),
    cardId: resolveOptionalString(item?.cardId, null),
    workOrderId: toPositiveIntOrNull(item?.workOrderId),
    // Accept either shape: a raw AssignmentPlan row (scalar styleId/buyerOrgId,
    // e.g. COMPLETED_ASSIGNMENT_PLAN_WRITE_SELECT) or a normalized board-state
    // item (flat styleId/buyerOrgId once present, or the style/buyerOrg join
    // objects some callers still pass through).
    styleId: toPositiveIntOrNull(item?.styleId ?? item?.style?.id),
    buyerOrgId: toPositiveIntOrNull(item?.buyerOrgId ?? item?.buyerOrg?.id),
    assignmentQuantity: toOptionalNonNegativeInt(
      item?.assignmentQuantity ?? item?.quantity,
      null
    ),
    originOrderId: resolveOptionalString(item?.originOrderId, null),
    basis: resolveOptionalString(item?.basis, null),
    assignmentCtTotalSeconds,
    assignmentCtSnapshot,
    assignmentStTotalSeconds: resolveComparableAssignmentStTotalSeconds(item),
    assignmentStSnapshot: item?.assignmentStSnapshot ?? null,
    ctReviewRequired: item?.ctReviewRequired === true,
    ctReviewedAt: item?.ctReviewedAt ?? null,
    ctReviewedByEmployeeId: toPositiveIntOrNull(item?.ctReviewedByEmployeeId),
    startIndex: toSignedInt(item?.startIndex, 0),
    endIndex: Math.max(
      toSignedInt(item?.startIndex, 0),
      toSignedInt(item?.endIndex, toSignedInt(item?.startIndex, 0))
    ),
    startDayOffsetPercent: toOptionalFloat(item?.startDayOffsetPercent, null),
    startDayPercent: toOptionalFloat(item?.startDayPercent, null),
    endDayPercent: toOptionalFloat(item?.endDayPercent, null),
  };
};
const listCompletedAssignmentWriteDiffFields = (current: any, incoming: any): string[] => {
  const currentComparable = buildCompletedAssignmentWriteComparable(current);
  const incomingComparable = buildCompletedAssignmentWriteComparable(incoming);
  return Object.keys(currentComparable).filter(
    (key) =>
      toStableJsonText((currentComparable as any)[key]) !==
      toStableJsonText((incomingComparable as any)[key])
  );
};
const normalizeAssignmentStDraftsPayload = (value: any) => {
  if (value === undefined) return new Map<string, Map<string, number>>();
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    throw createHttpError(400, "invalid stDrafts payload");
  }

  const result = new Map<string, Map<string, number>>();
  Object.entries(value).forEach(([rawExternalId, rawDraft]) => {
    const externalId = resolveOptionalString(rawExternalId, null);
    if (!externalId) return;
    if (rawDraft === undefined) return;
    if (rawDraft === null || typeof rawDraft !== "object" || Array.isArray(rawDraft)) {
      throw createHttpError(400, "invalid stDrafts assignment entry");
    }

    const processDrafts = new Map<string, number>();
    Object.entries(rawDraft).forEach(([rawProcessKey, rawSeconds]) => {
      const processKey = resolveOptionalString(rawProcessKey, null);
      if (!processKey) return;
      const seconds = toOptionalProcessSeconds(rawSeconds);
      if (seconds === null || seconds <= 0) {
        throw createHttpError(400, "invalid stDrafts seconds");
      }
      processDrafts.set(processKey, seconds);
    });

    if (processDrafts.size > 0) {
      result.set(externalId, processDrafts);
    }
  });
  return result;
};

const buildAssignmentStDraftWarnings = ({
  assignmentExternalId,
  processKeys,
  reason,
}: {
  assignmentExternalId: string;
  processKeys: string[];
  reason: string;
}) =>
  processKeys.map((processKey) => ({
    type: "ST_DRAFT_PROCESS_IGNORED",
    assignmentId: assignmentExternalId,
    processKey,
    reason,
  }));

const resolveAssignmentStyleIdForStCalculation = ({
  assignment,
  cardById,
}: {
  assignment: any;
  cardById: Map<string, any>;
}) => {
  const cardId = resolveOptionalString(
    assignment?.cardId ?? assignment?.originOrderId,
    null
  );
  const linkedCard = cardId ? cardById.get(cardId) ?? null : null;
  return toPositiveIntOrNull(assignment?.styleId ?? linkedCard?.styleId);
};

const resolveAssignmentWorkOrderIdForStCalculation = ({
  assignment,
  cardById,
}: {
  assignment: any;
  cardById: Map<string, any>;
}) => {
  const cardId = resolveOptionalString(
    assignment?.cardId ?? assignment?.originOrderId,
    null
  );
  const linkedCard = cardId ? cardById.get(cardId) ?? null : null;
  return toPositiveIntOrNull(assignment?.workOrderId ?? linkedCard?.workOrderId);
};

const buildStyleProcessLookupForStCalculation = (styleProcessRows: any[]) => {
  const byStyleIdAndProcessId = new Map<string, any>();

  ensureArray(styleProcessRows).forEach((row) => {
    const styleId = toPositiveIntOrNull(row?.styleId);
    const rowId = toPositiveIntOrNull(row?.id);
    if (styleId === null || rowId === null) return;
    byStyleIdAndProcessId.set(`${styleId}::${rowId}`, row);
  });

  const resolveRowForSnapshotProcess = (styleId: number, process: any) => {
    const styleProcessId = toPositiveIntOrNull(
      process?.styleProcessId ?? process?.processId
    );
    if (styleProcessId !== null) {
      const byId = byStyleIdAndProcessId.get(`${styleId}::${styleProcessId}`);
      if (byId) return byId;
    }
    return null;
  };

  return {
    resolveRowForSnapshotProcess,
  };
};

const resolveStyleProcessBucketStandardByEntryId = (
  row: any,
  quantityBucketEntryId: number,
  quantityBucketSetVersionId?: number | null
) => {
  const entryId = toPositiveIntOrNull(quantityBucketEntryId);
  const versionId = toPositiveIntOrNull(quantityBucketSetVersionId);
  if (entryId === null) return null;
  return ensureArray(row?.standards).find(
    (item: any) =>
      toPositiveIntOrNull(item?.quantityBucketEntryId ?? item?.quantityBucketEntry?.id) ===
        entryId &&
      (versionId === null ||
        toPositiveIntOrNull(item?.quantityBucketSetVersionId) === versionId)
  ) ?? null;
};

const resolveStyleProcessBucketStSecondsByEntryId = (
  row: any,
  quantityBucketEntryId: number,
  quantityBucketSetVersionId?: number | null
) =>
  toOptionalProcessSeconds(
    resolveStyleProcessBucketStandardByEntryId(
      row,
      quantityBucketEntryId,
      quantityBucketSetVersionId
    )?.bucketStSeconds
  );

const calculateAssignmentStTotalSecondsFromStyleRows = ({
  styleProcessRows,
  assignmentQuantity,
  quantityBucketEntryId,
  quantityBucketSetVersionId,
  genderQuantities = null,
}: {
  styleProcessRows: any[];
  assignmentQuantity: number;
  quantityBucketEntryId: number;
  quantityBucketSetVersionId: number;
  genderQuantities?: StyleProcessGenderQuantities | null;
}) => {
  const rows = ensureArray(styleProcessRows);
  if (rows.length === 0) return null;
  if (findStyleProcessGenderScopeAmbiguity(rows, genderQuantities)) return null;
  let totalSeconds = 0;
  for (const row of rows) {
    const bucketStSeconds = resolveStyleProcessBucketStSecondsByEntryId(
      row,
      quantityBucketEntryId,
      quantityBucketSetVersionId
    );
    if (bucketStSeconds === null) return null;
    const rowQuantity = genderQuantities
      ? resolveStyleProcessRowApplicableQuantity(row, genderQuantities)
      : assignmentQuantity;
    totalSeconds += bucketStSeconds * rowQuantity;
  }
  return Math.max(0, Math.round(totalSeconds));
};

const calculateAssignmentStTotalSecondsFromSnapshotProcesses = ({
  snapshotProcesses,
  assignmentQuantity,
  quantityBucketEntryId,
  quantityBucketSetVersionId,
  styleId,
  styleProcessLookup,
  genderQuantities = null,
}: {
  snapshotProcesses: any[];
  assignmentQuantity: number;
  quantityBucketEntryId: number;
  quantityBucketSetVersionId: number;
  styleId: number | null;
  styleProcessLookup: ReturnType<typeof buildStyleProcessLookupForStCalculation>;
  genderQuantities?: StyleProcessGenderQuantities | null;
}) => {
  let totalSeconds = 0;
  const processes = ensureArray(snapshotProcesses);
  if (processes.length === 0) return null;
  for (const process of processes) {
    const matchedRow =
      styleId === null
        ? null
        : styleProcessLookup.resolveRowForSnapshotProcess(styleId, process);
    const bucketStSeconds =
      matchedRow !== null
        ? resolveStyleProcessBucketStSecondsByEntryId(
            matchedRow,
            quantityBucketEntryId,
            quantityBucketSetVersionId
          )
        : null;
    if (bucketStSeconds === null) return null;
    if (
      genderQuantities &&
      genderQuantities.unspecified > 0 &&
      normalizeProcessGenderScope(matchedRow?.genderScope) !== "UNISEX"
    ) {
      return null;
    }
    const rowQuantity = genderQuantities
      ? resolveStyleProcessRowApplicableQuantity(matchedRow, genderQuantities)
      : assignmentQuantity;
    totalSeconds += bucketStSeconds * rowQuantity;
  }
  return Math.max(0, Math.round(totalSeconds));
};

const hasAssignmentStBasisChange = ({
  assignment,
  existingPlan,
  styleId,
}: {
  assignment: any;
  existingPlan: any;
  styleId: number | null;
}) => {
  if (!existingPlan) return true;
  const assignmentQuantity = toOptionalNonNegativeInt(assignment?.quantity, null);
  const existingQuantity = resolveAssignmentQuantity(existingPlan);
  if (assignmentQuantity !== existingQuantity) return true;
  return styleId !== toPositiveIntOrNull(existingPlan?.styleId);
};
const prepareAssignmentBoardStTotalsForSave = async ({
  organization,
  cards,
  assignments,
  existingPlanByExternalId,
  stDraftsByExternalId,
  db,
}: {
  organization: any;
  cards: any[];
  assignments: any[];
  existingPlanByExternalId: Map<string, any>;
  stDraftsByExternalId: Map<string, Map<string, number>>;
  db: any;
}) => {
  const normalizedAssignments = ensureArray(assignments).filter(
    (item) => item && typeof item === "object"
  );
  const warnings: any[] = [];
  const changedExternalIds = new Set<string>();
  if (normalizedAssignments.length === 0) {
    return { assignments: normalizedAssignments, warnings, changedExternalIds };
  }

  const cardById = ensureArray(cards).reduce((map, card) => {
    const cardId = resolveOptionalString(card?.id, null);
    if (!cardId || map.has(cardId)) return map;
    map.set(cardId, card);
    return map;
  }, new Map<string, any>());

  const targetByExternalId = new Map<string, any>();
  const assignmentStyleIds = new Set<number>();
  normalizedAssignments.forEach((assignment) => {
    const externalId = resolveAssignmentExternalId(assignment);
    if (!externalId || Boolean(assignment?.isCompleted)) return;

    const existingPlan = existingPlanByExternalId.get(externalId) ?? null;
    const incomingAssignmentStTotalSeconds =
      resolveStateAssignmentStTotalSeconds(assignment);
    const stDrafts = stDraftsByExternalId.get(externalId) ?? new Map<string, number>();
    const hasStDrafts = stDrafts.size > 0;
    const styleId = resolveAssignmentStyleIdForStCalculation({
      assignment,
      cardById,
    });
    const hasStructuralChange = hasAssignmentStBasisChange({
      assignment,
      existingPlan,
      styleId,
    });
    const existingAssignmentStTotalSeconds =
      resolvePersistedAssignmentPlanStTotalSeconds(existingPlan);
    const hasUsableIncomingAssignmentSt =
      incomingAssignmentStTotalSeconds != null &&
      incomingAssignmentStTotalSeconds > 0;
    const isExistingAssignmentStMissingOrInvalid =
      existingAssignmentStTotalSeconds == null ||
      existingAssignmentStTotalSeconds <= 0;
    const isExistingAssignmentStSnapshotMissing =
      !existingPlan?.assignmentStSnapshot ||
      ensureArray(existingPlan?.assignmentStSnapshot?.processes).length === 0;
    const isNewAssignment = !existingPlan;

    const shouldRecalculate =
      hasStDrafts ||
      isNewAssignment ||
      (!hasUsableIncomingAssignmentSt &&
        (hasStructuralChange || isExistingAssignmentStMissingOrInvalid));
    if (isExistingAssignmentStSnapshotMissing && !isNewAssignment && shouldRecalculate) {
      throw createHttpError(
        409,
        `assignment ${externalId} has no persisted ST snapshot; repair it from its exact historical bucket version before modifying it`
      );
    }
    if (shouldRecalculate && styleId !== null) assignmentStyleIds.add(styleId);

    targetByExternalId.set(externalId, {
      assignment,
      existingPlan,
      incomingAssignmentStTotalSeconds,
      hasUsableIncomingAssignmentSt,
      existingAssignmentStTotalSeconds,
      stDrafts,
      hasStDrafts,
      hasStructuralChange,
      styleId,
      shouldRecalculate,
    });
  });

  const recalcTargets = Array.from(targetByExternalId.values()).filter(
    (target) => target.shouldRecalculate
  );
  if (assignmentStyleIds.size === 0 && recalcTargets.length === 0) {
    const assignmentsWithExistingTotals = normalizedAssignments.map((assignment) => {
      const externalId = resolveAssignmentExternalId(assignment);
      const target = externalId ? targetByExternalId.get(externalId) : null;
      const canonicalAssignmentStTotalSeconds =
        target?.hasUsableIncomingAssignmentSt
          ? target?.incomingAssignmentStTotalSeconds ?? null
          : target?.existingAssignmentStTotalSeconds ?? null;
      if (canonicalAssignmentStTotalSeconds === null) return assignment;
      if (
        externalId &&
        toOptionalNonNegativeInt(assignment?.stTotalSeconds, null) !==
        canonicalAssignmentStTotalSeconds
      ) {
        changedExternalIds.add(externalId);
      }
      return {
        ...assignment,
        stTotalSeconds: canonicalAssignmentStTotalSeconds,
      };
    });
    return { assignments: assignmentsWithExistingTotals, warnings, changedExternalIds };
  }

  let styles =
    assignmentStyleIds.size > 0
      ? await db.style.findMany({
          where: {
            id: { in: Array.from(assignmentStyleIds.values()) },
          },
          orderBy: { id: "asc" },
          select: {
            id: true,
            customerOrgId: true, orgId: true,
            processes: true,
            timeBucketSetVersionId: true,
            timeBucketSetVersion: {
              select: {
                id: true,
                entries: {
                  orderBy: { bucketQuantity: "asc" },
                  select: { id: true, bucketQuantity: true },
                },
              },
            },
          },
        })
      : [];
  if (styles.length > 0) {
    styles = applyRelationshipTimeBucketContexts({
      styles,
      contextByStyleId: await loadRelationshipTimeBucketContextByStyleId({
        db,
        manufacturerOrgId: organization.id,
        styles,
      }),
    });
  }
  const styleByStyleId = ensureArray(styles).reduce((map, style) => {
    const styleId = toPositiveIntOrNull(style?.id);
    if (!styleId || styleId === null || map.has(styleId)) return map;
    map.set(styleId, style);
    return map;
  }, new Map<number, any>());

  const quantityByStyleId = new Map<number, Set<number>>();
  recalcTargets.forEach((target) => {
    const style = target.styleId ? styleByStyleId.get(target.styleId) ?? null : null;
    const styleId = toPositiveIntOrNull(style?.id);
    if (styleId === null) return;
    const assignmentQuantity = toPositiveInt(target.assignment?.quantity, 1);
    const bucketQuantity = resolveStBucketQuantityFromValues(
      assignmentQuantity,
      ensureArray(style?.timeBucketSetVersion?.entries).map(
        (entry) => entry.bucketQuantity
      )
    );
    const quantityBucketEntryId = toPositiveIntOrNull(
      ensureArray(style?.timeBucketSetVersion?.entries).find(
        (entry) => entry.bucketQuantity === bucketQuantity
      )?.id
    );
    const quantityBucketSetVersionId = toPositiveIntOrNull(
      style?.timeBucketSetVersionId
    );
    if (quantityBucketEntryId === null || quantityBucketSetVersionId === null) {
      throw createHttpError(409, `style ${styleId ?? "-"} has no canonical ST bucket entry`);
    }
    const current = quantityByStyleId.get(styleId) ?? new Set<number>();
    current.add(bucketQuantity);
    quantityByStyleId.set(styleId, current);
  });

  const styleRowsForStCalculation = Array.from(styleByStyleId.values()) as any[];
  const styleIds = Array.from(
    new Set(
      styleRowsForStCalculation
        .map((style) => toPositiveIntOrNull(style?.id))
        .filter((styleId): styleId is number => styleId !== null)
    )
  );
  if (styleIds.length > 0) {
    await ensureStyleStandardsForQuantities({
      styles: styleRowsForStCalculation,
      quantityByStyleId,
      processOrgId: organization.id,
      db,
    });
  }

  let styleProcessRowsByStyleId =
    styleIds.length > 0
      ? await loadStyleProcessRowsByStyleId(styleIds, {
          processOrgId: organization.id,
          db,
        })
      : new Map<number, any[]>();
  let styleProcessLookup = buildStyleProcessLookupForStCalculation(
    Array.from(styleProcessRowsByStyleId.values()).flat()
  );

  const standardUpserts = new Map<
    string,
    {
      styleProcessId: number;
      bucketQuantity: number;
      bucketStSeconds: number;
      quantityBucketEntryId: number;
      quantityBucketSetVersionId: number;
    }
  >();
  recalcTargets.forEach((target) => {
    if (!target.hasStDrafts) return;
    const externalId = resolveAssignmentExternalId(target.assignment);
    if (!externalId) return;

    const style = target.styleId ? styleByStyleId.get(target.styleId) ?? null : null;
    const styleId = toPositiveIntOrNull(style?.id);
    const assignmentQuantity = toPositiveInt(target.assignment?.quantity, 1);
    const bucketQuantity = resolveStBucketQuantityFromValues(
      assignmentQuantity,
      ensureArray(style?.timeBucketSetVersion?.entries).map(
        (entry) => entry.bucketQuantity
      )
    );
    const quantityBucketEntryId = toPositiveIntOrNull(
      ensureArray(style?.timeBucketSetVersion?.entries).find(
        (entry) => entry.bucketQuantity === bucketQuantity
      )?.id
    );
    const quantityBucketSetVersionId = toPositiveIntOrNull(
      style?.timeBucketSetVersionId
    );
    if (quantityBucketEntryId === null || quantityBucketSetVersionId === null) {
      throw createHttpError(409, `style ${styleId ?? "-"} has no canonical ST bucket entry`);
    }
    const ctSnapshot = resolveNormalizedAssignmentCtSnapshot(target.assignment);
    const snapshotProcessByKey = ensureArray(ctSnapshot?.processes).reduce(
      (map, process) => {
        const styleProcessId = toPositiveIntOrNull(
          process?.styleProcessId ?? process?.processId
        );
        if (styleProcessId !== null) {
          const numericKey = String(styleProcessId);
          if (!map.has(numericKey)) map.set(numericKey, process);
          const canonicalKey = `style-process:${styleProcessId}`;
          if (!map.has(canonicalKey)) map.set(canonicalKey, process);
        }
        const processKey = resolveOptionalString(process?.processKey, null);
        if (!processKey || map.has(processKey)) return map;
        map.set(processKey, process);
        return map;
      },
      new Map<string, any>()
    );

    const missingProcessKeys: string[] = [];
    const unmatchedProcessKeys: string[] = [];
    target.stDrafts.forEach((bucketStSeconds: number, processKey: string) => {
      const snapshotProcess = snapshotProcessByKey.get(processKey) ?? null;
      if (!snapshotProcess) {
        missingProcessKeys.push(processKey);
        return;
      }
      if (styleId === null) {
        unmatchedProcessKeys.push(processKey);
        return;
      }
      const styleProcessRow = styleProcessLookup.resolveRowForSnapshotProcess(
        styleId,
        snapshotProcess
      );
      const styleProcessId = toPositiveIntOrNull(styleProcessRow?.id);
      if (styleProcessId === null) {
        unmatchedProcessKeys.push(processKey);
        return;
      }
      standardUpserts.set(`${styleProcessId}::${bucketQuantity}`, {
        styleProcessId,
        bucketQuantity,
        bucketStSeconds,
        quantityBucketEntryId,
        quantityBucketSetVersionId,
      });
    });

    warnings.push(
      ...buildAssignmentStDraftWarnings({
        assignmentExternalId: externalId,
        processKeys: missingProcessKeys,
        reason: "processKey not found in assignment snapshot",
      }),
      ...buildAssignmentStDraftWarnings({
        assignmentExternalId: externalId,
        processKeys: unmatchedProcessKeys,
        reason: "processKey not matched to style process standard",
      })
    );
  });

  if (standardUpserts.size > 0) {
    const now = new Date();
    await Promise.all(
      Array.from(standardUpserts.values()).map((item) =>
        db.styleProcessStandard.upsert({
          where: {
            styleProcessId_quantityBucketEntryId: {
              styleProcessId: item.styleProcessId,
              quantityBucketEntryId: item.quantityBucketEntryId,
            },
          },
          create: {
            orgId: organization.id,
            styleProcessId: item.styleProcessId,
            quantityBucketEntryId: item.quantityBucketEntryId,
            quantityBucketSetVersionId: item.quantityBucketSetVersionId,
            bucketStSeconds: item.bucketStSeconds,
            setBy: "ASSIGNMENT_DETAIL",
            setAt: now,
          },
          update: {
            bucketStSeconds: item.bucketStSeconds,
            setBy: "ASSIGNMENT_DETAIL",
            setAt: now,
          },
        })
      )
    );

    styleProcessRowsByStyleId = await loadStyleProcessRowsByStyleId(styleIds, {
      processOrgId: organization.id,
      db,
    });
    styleProcessLookup = buildStyleProcessLookupForStCalculation(
      Array.from(styleProcessRowsByStyleId.values()).flat()
    );
  }

  // See the matching comment in refreshIncomingAssignmentCtSnapshotsFromStyles:
  // a style can have live StyleProcess rows and pre-existing AssignmentPlan
  // rows with zero StyleProcessVersion rows if it predates (or never went
  // through) the process-version-confirmation screen. Auto-create Ver.1 here
  // instead of dead-ending the save.
  const effectiveVersionByStyleId = new Map<number, any>();
  for (const styleId of assignmentStyleIds) {
    const version = await ensureInitialStyleProcessVersion({
      orgId: organization.id,
      styleId,
      db,
    });
    effectiveVersionByStyleId.set(styleId, version);
  }
  const assignedVersionIds = Array.from(
    new Set(
      recalcTargets
        .map((target) => toPositiveIntOrNull(target.existingPlan?.styleProcessVersionId))
        .filter((versionId): versionId is number => versionId !== null)
    )
  );
  const assignedVersionById = new Map<number, any>(
    assignedVersionIds.length > 0
      ? (
          await db.styleProcessVersion.findMany({
            where: {
              orgId: organization.id,
              id: { in: assignedVersionIds },
            },
          })
        ).map((version: any) => [Number(version.id), version])
      : []
  );

  // Only styles with an actual MALE_ONLY/FEMALE_ONLY process need a gender
  // quantity breakdown - resolved once here (whichever process source -
  // confirmed version snapshot or live rows - a target will actually use
  // below) so the recalculation loop can stay synchronous.
  const styleIdsNeedingGenderQuantitiesForSave = new Set<number>();
  recalcTargets.forEach((target) => {
    const styleId = target.styleId;
    if (styleId === null) return;
    const assignedVersionId = toPositiveIntOrNull(
      target.existingPlan?.styleProcessVersionId
    );
    const effectiveVersionForTarget =
      (assignedVersionId === null
        ? null
        : assignedVersionById.get(assignedVersionId) ?? null) ??
      effectiveVersionByStyleId.get(styleId) ??
      null;
    const candidateProcesses = effectiveVersionForTarget
      ? normalizeStyleProcesses(effectiveVersionForTarget.processSnapshot)
      : styleProcessRowsByStyleId.get(styleId) ?? [];
    if (
      candidateProcesses.some(
        (process: any) => normalizeProcessGenderScope(process?.genderScope) !== "UNISEX"
      )
    ) {
      styleIdsNeedingGenderQuantitiesForSave.add(styleId);
    }
  });
  const workOrderIdsForGenderQuantitiesForSave = Array.from(
    new Set(
      recalcTargets
        .map((target) =>
          target.styleId !== null &&
          styleIdsNeedingGenderQuantitiesForSave.has(target.styleId)
            ? resolveAssignmentWorkOrderIdForStCalculation({
                assignment: target.assignment,
                cardById,
              })
            : null
        )
        .filter((id): id is number => id !== null)
    )
  );
  const styleGenderQuantityMapForSave =
    styleIdsNeedingGenderQuantitiesForSave.size > 0
      ? await loadStyleGenderQuantityMapForWorkOrderIds(
          workOrderIdsForGenderQuantitiesForSave,
          db
        )
      : new Map<string, StyleProcessGenderQuantities>();

  const assignmentStTotalSecondsByExternalId = new Map<string, number>();
  const assignmentStSnapshotByExternalId = new Map<string, any>();
  targetByExternalId.forEach((target, externalId) => {
    if (!target.shouldRecalculate) {
      const canonicalAssignmentStTotalSeconds =
        target.existingPlan
          ? target.existingAssignmentStTotalSeconds
          : target.incomingAssignmentStTotalSeconds;
      if (canonicalAssignmentStTotalSeconds !== null) {
        assignmentStTotalSecondsByExternalId.set(
          externalId,
          canonicalAssignmentStTotalSeconds
        );
      }
      return;
    }

    const style = target.styleId ? styleByStyleId.get(target.styleId) ?? null : null;
    const styleId = toPositiveIntOrNull(style?.id);
    const assignmentQuantity = toPositiveInt(target.assignment?.quantity, 1);
    const bucketQuantity = resolveStBucketQuantityFromValues(
      assignmentQuantity,
      ensureArray(style?.timeBucketSetVersion?.entries).map(
        (entry) => entry.bucketQuantity
      )
    );
    const quantityBucketEntryId = toPositiveInt(
      ensureArray(style?.timeBucketSetVersion?.entries).find(
        (entry) => entry.bucketQuantity === bucketQuantity
      )?.id,
      0
    );
    const quantityBucketSetVersionId = toPositiveInt(style?.timeBucketSetVersionId, 0);
    let assignmentStTotalSeconds: number | null = null;

    const needsGenderQuantities =
      styleId !== null && styleIdsNeedingGenderQuantitiesForSave.has(styleId);
    const genderQuantitiesWorkOrderId = needsGenderQuantities
      ? resolveAssignmentWorkOrderIdForStCalculation({
          assignment: target.assignment,
          cardById,
        })
      : null;
    const genderQuantities = needsGenderQuantities
      ? styleGenderQuantityMapForSave.get(`${genderQuantitiesWorkOrderId}:${styleId}`) ?? null
      : null;
    if (needsGenderQuantities && !genderQuantities) {
      throw createHttpError(
        409,
        `assignment ${externalId}: style ${styleId} has a male-only/female-only process but no order line quantity could be resolved for it`
      );
    }

    const assignedVersionId = toPositiveIntOrNull(
      target.existingPlan?.styleProcessVersionId
    );
    const effectiveVersion =
      (assignedVersionId === null
        ? null
        : assignedVersionById.get(assignedVersionId) ?? null) ??
      (styleId === null ? null : effectiveVersionByStyleId.get(styleId) ?? null);
    if (target.hasStructuralChange && effectiveVersion) {
      const versionProcesses = normalizeStyleProcesses(effectiveVersion.processSnapshot);
      if (findStyleProcessGenderScopeAmbiguity(versionProcesses, genderQuantities)) {
        throw createHttpError(
          409,
          `assignment ${externalId}: style ${styleId} has a male-only/female-only process but its order lines include ${genderQuantities?.unspecified} unit(s) without an explicit gender - specify M/W gender for every order line of this style`
        );
      }
      const totalSeconds = versionProcesses.reduce((sum, process) => {
        const stSeconds = resolveStyleProcessVersionStPerPieceSeconds(
          process,
          assignmentQuantity
        );
        if (stSeconds === null || stSeconds <= 0) {
          throw createHttpError(
            409,
            `assignment ${externalId} confirmed version ST is missing for a process`
          );
        }
        const rowQuantity = genderQuantities
          ? resolveStyleProcessRowApplicableQuantity(process, genderQuantities)
          : assignmentQuantity;
        return sum + stSeconds * rowQuantity;
      }, 0);
      assignmentStTotalSeconds = totalSeconds;
    } else if (target.hasStructuralChange) {
      const styleProcessRows =
        styleId === null ? [] : styleProcessRowsByStyleId.get(styleId) ?? [];
      assignmentStTotalSeconds = calculateAssignmentStTotalSecondsFromStyleRows({
        styleProcessRows,
        assignmentQuantity,
        quantityBucketEntryId,
        quantityBucketSetVersionId,
        genderQuantities,
      });
    } else {
      const ctSnapshot = resolveNormalizedAssignmentCtSnapshot(target.assignment);
      assignmentStTotalSeconds = calculateAssignmentStTotalSecondsFromSnapshotProcesses({
        snapshotProcesses: ensureArray(ctSnapshot?.processes),
        assignmentQuantity,
        quantityBucketEntryId,
        quantityBucketSetVersionId,
        styleId,
        styleProcessLookup,
        genderQuantities,
      });
    }

    if (assignmentStTotalSeconds === null) {
      throw createHttpError(
        409,
        `assignment ST total cannot be recalculated: ${externalId}`
      );
    }
    assignmentStTotalSecondsByExternalId.set(externalId, assignmentStTotalSeconds);
    if (effectiveVersion) {
      assignmentStSnapshotByExternalId.set(externalId, {
        styleProcessVersionId: effectiveVersion.id,
        revision: effectiveVersion.versionNumber,
        confirmedDate: effectiveVersion.confirmedDate,
        processes: normalizeStyleProcesses(effectiveVersion.processSnapshot).map(
          (process: any) => ({
            styleProcessId: toPositiveIntOrNull(process?.styleProcessId ?? process?.id),
            processCode: process?.code ?? process?.processCode,
            processName: process?.name ?? process?.processName,
            productionStage: process?.productionStage ?? "SEWING",
            genderScope: normalizeProcessGenderScope(process?.genderScope),
            applicableQuantity: genderQuantities
              ? resolveStyleProcessRowApplicableQuantity(process, genderQuantities)
              : assignmentQuantity,
            stSeconds: resolveStyleProcessVersionStPerPieceSeconds(
              process,
              assignmentQuantity
            ),
          })
        ),
      });
    } else {
      const styleProcessRows =
        styleId === null ? [] : styleProcessRowsByStyleId.get(styleId) ?? [];
      assignmentStSnapshotByExternalId.set(
        externalId,
        buildAssignmentStSnapshot({
          styleProcessRows,
          assignmentQuantity,
          bucketQuantity,
          quantityBucketEntryId,
          quantityBucketSetVersionId,
          actor: getCurrentRequestActor(),
        })
      );
    }
  });

  const nextAssignments = normalizedAssignments.map((assignment) => {
    const externalId = resolveAssignmentExternalId(assignment);
    if (!externalId || !assignmentStTotalSecondsByExternalId.has(externalId)) {
      return assignment;
    }
    const assignmentStTotalSeconds =
      assignmentStTotalSecondsByExternalId.get(externalId) ?? null;
    if (
      assignmentStTotalSeconds !== null &&
      toOptionalNonNegativeInt(assignment?.stTotalSeconds, null) !==
        assignmentStTotalSeconds
    ) {
      changedExternalIds.add(externalId);
    }
    return {
      ...assignment,
      stTotalSeconds: assignmentStTotalSeconds,
      assignmentStSnapshot:
        assignmentStSnapshotByExternalId.get(externalId) ??
        targetByExternalId.get(externalId)?.existingPlan?.assignmentStSnapshot ??
        null,
    };
  });

  return { assignments: nextAssignments, warnings, changedExternalIds };
};
const toAssignmentBoardStateResponse = (
  state: any,
  assignmentPlans: any[] | null = null,
  cards: any[] | null = null
) => {
  const planAssignments = Array.isArray(assignmentPlans)
    ? assignmentPlans.map((plan) => toAssignmentPlanResponse(plan))
    : [];
  return {
    cards: Array.isArray(cards) ? cards : [],
    assignments: normalizeStateAssignments(planAssignments),
    createdAt: state?.createdAt ?? null,
    updatedAt: state?.updatedAt ?? null,
    serverNow: new Date().toISOString(),
  };
};
// Shared relation shape for any `findUnique`/`findFirst` call that needs
// orderNo/customer/label/previewUrl (Phase E dropped those as stored
// columns - this is the only remaining source, same fields as
// ASSIGNMENT_PLAN_SELECT_CORE's relations below, just for `include` instead
// of `select` call sites that otherwise want every scalar column).
const ASSIGNMENT_PLAN_DISPLAY_JOIN_INCLUDE = {
  workOrder: { select: { id: true, orderNumber: true } },
  style: { select: { id: true, name: true, code: true, imageUrls: true } },
  buyerOrg: { select: { id: true, name: true, nameKo: true, nameVi: true } },
  styleProcessVersion: {
    select: { id: true, versionNumber: true, confirmedDate: true },
  },
} as const;
const ASSIGNMENT_PLAN_SELECT_FOR_BOARD_SAVE = {
  ...ASSIGNMENT_PLAN_SELECT_WITH_CLOSE,
  productionCompletedAt: true,
} as const;
const loadAssignmentPlansForBoardState = async (orgId: number) => {
  return findAssignmentPlansWithSelectFallback({
    where: { orgId },
    orderBy: [{ factoryId: "asc" }, { startIndex: "asc" }, { id: "asc" }],
    selectAttempts: [ASSIGNMENT_PLAN_SELECT_WITH_CLOSE, ASSIGNMENT_PLAN_SELECT_CORE, ASSIGNMENT_PLAN_SELECT_WITH_CLOSE_LEGACY, ASSIGNMENT_PLAN_SELECT_LEGACY],
    context: "loadAssignmentPlansForBoardState",
  });
};
const loadAssignmentPlanRowsForBoardTx = async (orgId: number, db: any) =>
  db.assignmentPlan.findMany({
    where: { orgId },
    orderBy: [{ factoryId: "asc" }, { startIndex: "asc" }, { id: "asc" }],
    select: ASSIGNMENT_PLAN_SELECT_FOR_BOARD_SAVE as any,
  });
const buildReadOnlyAssignmentBoardStateResponse = async (
  orgId: number,
  state: any,
  options: {
    includeCards?: boolean;
    includePlans?: boolean;
  } = {}
) => {
  const includeCards = options.includeCards !== false;
  const includePlans = options.includePlans !== false;
  const nextState = state ?? null;
  const [assignmentPlans, cards] = await Promise.all([
    includePlans
      ? loadAssignmentPlansForBoardState(orgId).then((plans) =>
          annotateAssignmentPlanRowsWithPayrollLocks(orgId, plans)
        )
      : Promise.resolve(null),
    includeCards ? loadAssignmentCardsForOrg({ orgId }) : Promise.resolve([]),
  ]);
  return toAssignmentBoardStateResponse(nextState, assignmentPlans, cards);
};


const seedAttributesIfEmpty = async (
  orgId: number,
  options: {
    includeColors?: boolean;
    includeCategories?: boolean;
    includeProcesses?: boolean;
  } = {}
) => {
  const includeColors = options.includeColors !== false;
  const includeCategories = options.includeCategories !== false;
  const includeProcesses = options.includeProcesses !== false;
  const [colorCount, categoryCount, processCount] = await Promise.all([
    includeColors ? prisma.attrColor.count() : Promise.resolve(0),
    includeCategories
      ? prisma.attrCategory.count({ where: { orgId } })
      : Promise.resolve(0),
    includeProcesses
      ? prisma.attrProcess.count({ where: { orgId } })
      : Promise.resolve(0),
  ]);

  const tasks: Prisma.PrismaPromise<any>[] = [];
  if (includeColors && colorCount === 0) {
    tasks.push(
      prisma.attrColor.createMany({
        data: DEFAULT_ATTRIBUTES.colors.map((item) => ({
          ...item,
          nameEn: item.name,
        })),
        skipDuplicates: true,
      })
    );
  }
  if (includeCategories && categoryCount === 0) {
    tasks.push(
      prisma.attrCategory.createMany({
        data: DEFAULT_ATTRIBUTES.categories.map((item) => ({
          ...item,
          orgId,
          nameEn: item.name,
        })),
        skipDuplicates: true,
      })
    );
  }
  if (includeProcesses && processCount === 0) {
    tasks.push(
      prisma.attrProcess.createMany({
        data: DEFAULT_ATTRIBUTES.processes.map((item) => ({
          ...item,
          orgId,
          nameEn: item.name,
        })),
        skipDuplicates: true,
      })
    );
  }
  if (tasks.length > 0) {
    await prisma.$transaction(tasks);
  }
};

const resolveEmployeeStoredPayType = async ({
  orgId,
  membershipRole,
  roleId,
  payType,
  role: providedRole,
}: {
  orgId: number;
  membershipRole: OrgUserRole;
  roleId: number | null;
  payType: unknown;
  role?: { code?: string | null; defaultPayType?: string | null } | null | undefined;
}): Promise<EmployeePayType> => {
  if (membershipRole !== "WORKER") return EMPLOYEE_PAY_TYPE.GENERAL;
  if(providedRole?.code==='WORKER_GENERAL')return EMPLOYEE_PAY_TYPE.GENERAL;

  const normalizedRoleId = Number(roleId);
  if (Number.isSafeInteger(normalizedRoleId) && normalizedRoleId > 0) {
    const role = providedRole !== undefined
      ? providedRole
      : await prisma.attrRole.findFirst({
          where: { id: normalizedRoleId, orgId },
          select: { code: true, defaultPayType: true },
        });
    const explicitPayType = normalizePayType(payType, null);
    if (explicitPayType) return explicitPayType;
    return resolveRoleDefaultPayType(role);
  }

  return normalizePayType(payType, EMPLOYEE_PAY_TYPE.GENERAL) ?? EMPLOYEE_PAY_TYPE.GENERAL;
};

const toAttrRoleResponse = (role: any) => ({
  id: role?.id ?? null,
  code: String(role?.code ?? "").trim(),
  name: String(role?.name ?? "").trim(),
  defaultPayType: resolveRoleDefaultPayType(role),
  sortOrder: toSortOrder(role?.sortOrder, 0),
});

const resolveManagedAttributeNameData = (item: any) => {
  const { name, nameKo, nameEn, nameVi } = normalizeLocalizedName(item);
  return {
    name,
    nameKo,
    nameEn,
    nameVi,
  };
};

const normalizeAttributeInputName = (value: string | null) => {
  const text = resolveOptionalString(value, null);
  if (!text) return null;
  return normalizeTextField(text,'name');
};

const resolveManagedColorNameData = (item: any) => {
  const base = resolveManagedAttributeNameData(item);
  const nameEn = normalizeAttributeInputName(base.nameEn);
  const nameVi = normalizeAttributeInputName(base.nameVi);
  const name = normalizeAttributeInputName(nameEn ?? base.name) ?? "";
  return {
    name,
    nameKo: base.nameKo,
    nameEn,
    nameVi,
  };
};

type ProcessMasterOptionType =
  | "LOCATION"
  | "TARGET"
  | "TARGET_SPEC"
  | "ACTION"
  | "ACTION_SPEC";

type ProcessMasterOptionGroupKey =
  | "locations"
  | "targets"
  | "targetSpecs"
  | "actions"
  | "actionSpecs";

type ProcessMasterRelationType =
  | "TARGET_TARGET_SPEC"
  | "ACTION_ACTION_SPEC"
  | "TARGET_TARGET";

type ProcessMasterRelationGroupKey =
  | "targetToTargetSpecs"
  | "actionToActionSpecs"
  | "targetToTargets";

type ProcessMasterOptionRow = {
  id: number;
  type: ProcessMasterOptionType;
  code: string;
  label: string;
  nameKo: string | null;
  nameEn: string | null;
  nameVi: string | null;
  sortOrder: number;
};

type ProcessMasterRelationRow = {
  id: number;
  type: ProcessMasterRelationType;
  parentOptionId: number;
  childOptionId: number;
  parentCode: string;
  childCode: string;
};

const PROCESS_MASTER_TYPE_KEYS = [
  "LOCATION",
  "TARGET",
  "TARGET_SPEC",
  "ACTION",
  "ACTION_SPEC",
] as const;

const PROCESS_MASTER_GROUP_BY_TYPE: Record<
  ProcessMasterOptionType,
  ProcessMasterOptionGroupKey
> = {
  LOCATION: "locations",
  TARGET: "targets",
  TARGET_SPEC: "targetSpecs",
  ACTION: "actions",
  ACTION_SPEC: "actionSpecs",
};


const PROCESS_MASTER_FALLBACK_CODE_BY_TYPE: Record<ProcessMasterOptionType, string> = {
  LOCATION: "LOCATION",
  TARGET: "TARGET",
  ACTION: "ACTION",
  TARGET_SPEC: "TARGET_SPEC",
  ACTION_SPEC: "ACTION_SPEC",
};

const PROCESS_MASTER_RELATION_TYPE_KEYS = [
  "TARGET_TARGET_SPEC",
  "ACTION_ACTION_SPEC",
  "TARGET_TARGET",
] as const;

const PROCESS_MASTER_RELATION_META: Record<
  ProcessMasterRelationType,
  {
    groupKey: ProcessMasterRelationGroupKey;
    parentType: ProcessMasterOptionType;
    childType: ProcessMasterOptionType;
  }
> = {
  TARGET_TARGET_SPEC: {
    groupKey: "targetToTargetSpecs",
    parentType: "TARGET",
    childType: "TARGET_SPEC",
  },
  ACTION_ACTION_SPEC: {
    groupKey: "actionToActionSpecs",
    parentType: "ACTION",
    childType: "ACTION_SPEC",
  },
  TARGET_TARGET: {
    groupKey: "targetToTargets",
    parentType: "TARGET",
    childType: "TARGET",
  },
};

type ProcessMasterSeedItem = {
  ko: string;
  en: string;
  vi: string;
};


const normalizeProcessMasterType = (value: any): ProcessMasterOptionType | null => {
  const normalized = String(value ?? "")
    .trim()
    .toUpperCase()
    .replace(/[\s-]+/g, "_");
  if (
    normalized === "LOCATION" ||
    normalized === "LOCATIONS" ||
    normalized === "PART" ||
    normalized === "PARTS"
  ) {
    return "LOCATION";
  }
  if (normalized === "TARGET" || normalized === "TARGETS") return "TARGET";
  if (
    normalized === "TARGET_SPEC" ||
    normalized === "TARGET_SPECS" ||
    normalized === "TARGETSPEC" ||
    normalized === "TARGETSPECS" ||
    normalized === "SPEC" ||
    normalized === "SPECS"
  ) {
    return "TARGET_SPEC";
  }
  if (normalized === "ACTION" || normalized === "ACTIONS") return "ACTION";
  if (
    normalized === "ACTION_SPEC" ||
    normalized === "ACTION_SPECS" ||
    normalized === "ACTIONSPEC" ||
    normalized === "ACTIONSPECS"
  ) {
    return "ACTION_SPEC";
  }
  return null;
};

const normalizeProcessMasterRelationType = (
  value: any
): ProcessMasterRelationType | null => {
  const normalized = String(value ?? "")
    .trim()
    .toUpperCase()
    .replace(/[\s-]+/g, "_");

  if (
    normalized === "TARGET_TARGET_SPEC" ||
    normalized === "TARGET_TO_TARGET_SPEC" ||
    normalized === "TARGET_SPEC_LINK"
  ) {
    return "TARGET_TARGET_SPEC";
  }
  if (
    normalized === "ACTION_ACTION_SPEC" ||
    normalized === "ACTION_TO_ACTION_SPEC" ||
    normalized === "ACTION_SPEC_LINK"
  ) {
    return "ACTION_ACTION_SPEC";
  }
  if (
    normalized === "TARGET_TARGET" ||
    normalized === "TARGET_TO_TARGET" ||
    normalized === "TARGET_LINK"
  ) {
    return "TARGET_TARGET";
  }
  return null;
};

const normalizeProcessMasterCode = (value: any): string =>
  normalizeManagedAttributeCode(value).replace(/-/g, "_");

const normalizeProcessMasterLabel = (value: any): string =>
  resolveOptionalString(value, null) ?? "";

const resolveProcessMasterNameData = (item: any) => {
  const nameKo = normalizeProcessMasterLabel(item?.nameKo);
  const nameEn = normalizeProcessMasterLabel(item?.nameEn);
  const nameVi = normalizeProcessMasterLabel(item?.nameVi);
  const fallback = normalizeProcessMasterLabel(
    item?.label ?? item?.name ?? item?.value
  );
  const resolvedNameKo = nameKo;
  const resolvedLabel = nameEn || nameKo || nameVi || fallback;

  return {
    nameKo: resolvedNameKo,
    nameEn: resolvedLabel,
    nameVi,
    label: resolvedLabel,
  };
};

const toProcessMasterOptionResponse = (row: any) => ({
  id: toPositiveIntOrNull(row?.id),
  type: normalizeProcessMasterType(row?.type),
  code: normalizeProcessMasterCode(row?.code),
  label: normalizeProcessMasterLabel(
    row?.label ?? row?.nameKo ?? row?.nameEn ?? row?.nameVi
  ),
  nameKo: normalizeProcessMasterLabel(row?.nameKo),
  nameEn: normalizeProcessMasterLabel(row?.nameEn) || normalizeProcessMasterLabel(row?.nameKo) || normalizeProcessMasterLabel(row?.nameVi) || normalizeProcessMasterLabel(row?.label),
  nameVi: normalizeProcessMasterLabel(row?.nameVi),
  sortOrder: toPositiveIntOrNull(row?.sortOrder) ?? 0,
});

const groupProcessMasterOptions = (rows: any[] = []) => {
  const grouped = {
    locations: [] as any[],
    targets: [] as any[],
    targetSpecs: [] as any[],
    actions: [] as any[],
    actionSpecs: [] as any[],
  };

  rows.forEach((row) => {
    // Legacy PART/SPEC rows remain available to historical FKs only.
    if (!(PROCESS_MASTER_TYPE_KEYS as readonly string[]).includes(row.type)) return;
    const normalized = toProcessMasterOptionResponse(row);
    const type = normalizeProcessMasterType(normalized.type);
    if (!type) return;
    const groupKey = PROCESS_MASTER_GROUP_BY_TYPE[type];
    if (!groupKey) return;
    grouped[groupKey].push(normalized);
  });

  return grouped;
};

const toProcessMasterRelationResponse = (row: any) => ({
  id: toPositiveIntOrNull(row?.id),
  type: normalizeProcessMasterRelationType(row?.type),
  parentOptionId: toPositiveIntOrNull(row?.parentOptionId),
  childOptionId: toPositiveIntOrNull(row?.childOptionId),
  parentCode: normalizeProcessMasterCode(row?.parentCode),
  childCode: normalizeProcessMasterCode(row?.childCode),
});

const groupProcessMasterRelations = (rows: any[] = []) => {
  const grouped = {
    targetToTargetSpecs: [] as any[],
    actionToActionSpecs: [] as any[],
    targetToTargets: [] as any[],
  };

  rows.forEach((row) => {
    const normalized = toProcessMasterRelationResponse(row);
    const type = normalizeProcessMasterRelationType(normalized.type);
    if (!type) return;
    const meta = PROCESS_MASTER_RELATION_META[type];
    if (!meta) return;
    const relation = {
      id: normalized.id,
      type,
      parentOptionId: normalized.parentOptionId,
      childOptionId: normalized.childOptionId,
      parentCode: normalized.parentCode,
      childCode: normalized.childCode,
      ...(type === "TARGET_TARGET_SPEC"
        ? {
            targetCode: normalized.parentCode,
            targetSpecCode: normalized.childCode,
          }
        : type === "ACTION_ACTION_SPEC"
          ? {
              actionCode: normalized.parentCode,
              actionSpecCode: normalized.childCode,
            }
          : {
              targetCode: normalized.parentCode,
              linkedTargetCode: normalized.childCode,
            }),
    };
    grouped[meta.groupKey].push(relation);
  });

  return grouped;
};

const buildProcessMasterOptionsResponse = (
  optionRows: any[] = [],
  relationRows: any[] = [],
  usageConflicts: any[] = []
) => {
  const groupedOptions = groupProcessMasterOptions(optionRows);
  const groupedRelations = groupProcessMasterRelations(relationRows);
  return {
    ...groupedOptions,
    ...groupedRelations,
    relations: groupedRelations,
    usageConflicts: ensureArray(usageConflicts),
  };
};

const generateUniqueProcessMasterCode = ({
  type,
  label,
  usedCodes,
}: {
  type: ProcessMasterOptionType;
  label: string;
  usedCodes: Set<string>;
}) => {
  const fallback = PROCESS_MASTER_FALLBACK_CODE_BY_TYPE[type];
  const baseCode = normalizeProcessMasterCode(label) || fallback;
  let candidate = baseCode;
  let suffix = 2;
  while (usedCodes.has(candidate)) {
    candidate = `${baseCode}_${suffix}`;
    suffix += 1;
  }
  return candidate;
};

const listProcessMasterOptionsWithDb = async (
  db: ProcessMasterStoreClient = prisma
): Promise<ProcessMasterOptionRow[]> =>
  db.$queryRaw<ProcessMasterOptionRow[]>(Prisma.sql`
    SELECT
      "id",
      "type",
      "code",
      "label",
      "nameKo",
      "nameEn",
      "nameVi",
      "sortOrder"
    FROM "ProcessMasterOption"
    ORDER BY "type" ASC, "sortOrder" ASC, "id" ASC
  `);

const listProcessMasterOptions = async (db: ProcessMasterStoreClient = prisma): Promise<ProcessMasterOptionRow[]> =>
  listProcessMasterOptionsWithDb(db);


const insertProcessMasterOptions = async (
  rows: Array<{
    type: ProcessMasterOptionType;
    code: string;
    label: string;
    nameKo: string;
    nameEn: string;
    nameVi: string;
    sortOrder: number;
  }>, db: ProcessMasterStoreClient = prisma
) => {
  if (rows.length === 0) return;
  const actor = getCurrentRequestActor();
  await db.$executeRaw(Prisma.sql`
    INSERT INTO "ProcessMasterOption" (
      "type",
      "code",
      "label",
      "nameKo",
      "nameEn",
      "nameVi",
      "sortOrder",
      "createdBy",
      "createdAt",
      "updatedAt"
    )
    VALUES ${Prisma.join(
      rows.map((row) => Prisma.sql`(
        ${row.type}::"ProcessMasterOptionType",
        ${row.code},
        ${row.label},
        ${row.nameKo || null},
        ${row.nameEn || null},
        ${row.nameVi || null},
        ${row.sortOrder},
        ${actor},
        NOW(),
        NOW()
      )`)
    )}
    ON CONFLICT ("type", "code") DO NOTHING
  `);
};

const deleteProcessMasterOptionsByIds = async (ids: number[], db: ProcessMasterStoreClient = prisma) => {
  if (ids.length === 0) return;
  await db.$executeRaw(
    Prisma.sql`DELETE FROM "ProcessMasterOption" WHERE "id" IN (${Prisma.join(ids)})`
  );
};

const updateProcessMasterOptionRow = async (row: {
  id: number;
  type: ProcessMasterOptionType;
  code: string;
  label: string;
  nameKo: string;
  nameEn: string;
  nameVi: string;
  sortOrder: number;
}, db: ProcessMasterStoreClient = prisma) => {
  await db.$executeRaw(Prisma.sql`
    UPDATE "ProcessMasterOption"
    SET
      "type" = ${row.type}::"ProcessMasterOptionType",
      "code" = ${row.code},
      "label" = ${row.label},
      "nameKo" = ${row.nameKo || null},
      "nameEn" = ${row.nameEn || null},
      "nameVi" = ${row.nameVi || null},
      "sortOrder" = ${row.sortOrder},
      "updatedAt" = NOW()
    WHERE "id" = ${row.id}
  `);
};

const listProcessMasterOptionRelations = async (db: ProcessMasterStoreClient = prisma): Promise<
  ProcessMasterRelationRow[]
> =>
  db.$queryRaw<ProcessMasterRelationRow[]>(Prisma.sql`
    SELECT
      relation."id",
      relation."type",
      relation."parentOptionId",
      relation."childOptionId",
      parent."code" AS "parentCode",
      child."code" AS "childCode"
    FROM "ProcessMasterOptionRelation" relation
    JOIN "ProcessMasterOption" parent
      ON parent."id" = relation."parentOptionId"
    JOIN "ProcessMasterOption" child
      ON child."id" = relation."childOptionId"
    ORDER BY
      relation."type" ASC,
      parent."sortOrder" ASC,
      parent."id" ASC,
      child."sortOrder" ASC,
      child."id" ASC,
      relation."id" ASC
  `);

const deleteProcessMasterOptionRelationsByIds = async (ids: number[], db: ProcessMasterStoreClient = prisma) => {
  if (ids.length === 0) return;
  await db.$executeRaw(
    Prisma.sql`
      DELETE FROM "ProcessMasterOptionRelation"
      WHERE "id" IN (${Prisma.join(ids)})
    `
  );
};

const insertProcessMasterOptionRelationsWithDb = async (
  db: ProcessMasterStoreClient,
  rows: Array<{
    type: ProcessMasterRelationType;
    parentOptionId: number;
    childOptionId: number;
  }>
) => {
  if (rows.length === 0) return;
  await db.$executeRaw(
    Prisma.sql`
      INSERT INTO "ProcessMasterOptionRelation" (
        "type",
        "parentOptionId",
        "childOptionId",
        "createdAt",
        "updatedAt"
      )
      VALUES ${Prisma.join(
        rows.map((row) => Prisma.sql`(
          ${row.type},
          ${row.parentOptionId},
          ${row.childOptionId},
          NOW(),
          NOW()
        )`)
      )}
      ON CONFLICT ("type", "parentOptionId", "childOptionId") DO NOTHING
    `
  );
};


const flattenProcessMasterPayloadItems = (payload: any) => {
  const pushItems = (
    items: any[],
    type: ProcessMasterOptionType,
    target: Array<{
      id: number | null;
      type: ProcessMasterOptionType;
      code: string;
      label: string;
      nameKo: string;
      nameEn: string;
      nameVi: string;
      sortOrder: number | null;
    }>
  ) => {
    ensureArray(items).forEach((item: any, index: number) => {
      if (typeof item === "string") {
        target.push({
          id: null,
          type,
          code: "",
          label: normalizeProcessMasterLabel(item),
          nameKo: normalizeProcessMasterLabel(item),
          nameEn: "",
          nameVi: "",
          sortOrder: index + 1,
        });
        return;
      }
      const itemType = normalizeProcessMasterType(item?.type) ?? type;
      if (!itemType) return;
      const nameData = resolveProcessMasterNameData(item);
      target.push({
        id: isNumericId(item?.id) ? toId(item.id) : null,
        type: itemType,
        code: normalizeProcessMasterCode(item?.code),
        label: nameData.label,
        nameKo: nameData.nameKo,
        nameEn: nameData.nameEn,
        nameVi: nameData.nameVi,
        sortOrder: toPositiveIntOrNull(item?.sortOrder),
      });
    });
  };

  const flattened: Array<{
    id: number | null;
    type: ProcessMasterOptionType;
    code: string;
    label: string;
    nameKo: string;
    nameEn: string;
    nameVi: string;
    sortOrder: number | null;
  }> = [];

  if (Array.isArray(payload)) {
    payload.forEach((item: any, index: number) => {
      const type = normalizeProcessMasterType(item?.type);
      if (!type) return;
      const nameData = resolveProcessMasterNameData(item);
      flattened.push({
        id: isNumericId(item?.id) ? toId(item.id) : null,
        type,
        code: normalizeProcessMasterCode(item?.code),
        label: nameData.label,
        nameKo: nameData.nameKo,
        nameEn: nameData.nameEn,
        nameVi: nameData.nameVi,
        sortOrder: toPositiveIntOrNull(item?.sortOrder) ?? index + 1,
      });
    });
    return flattened;
  }

  pushItems(payload?.locations ?? payload?.parts, "LOCATION", flattened);
  pushItems(payload?.targets, "TARGET", flattened);
  pushItems(payload?.targetSpecs ?? payload?.specs, "TARGET_SPEC", flattened);
  pushItems(payload?.actions, "ACTION", flattened);
  pushItems(payload?.actionSpecs, "ACTION_SPEC", flattened);
  return flattened;
};

type ProcessMasterDeletionUsageConflict = {
  id: number;
  type: ProcessMasterOptionType;
  code: string;
  label: string;
  nameKo: string;
  nameEn: string;
  nameVi: string;
  styleProcessCount: number;
  referenceCount: number;
  sampleStyleProcessIds: number[];
};

type ProcessMasterOptionInUseError = Error & {
  status: number;
  code: "PROCESS_MASTER_OPTION_IN_USE";
  reason: "PROCESS_MASTER_OPTION_IN_USE";
  usageCount: number;
  conflicts: ProcessMasterDeletionUsageConflict[];
};

const findProcessMasterDeletionUsageConflicts = async (
  deleteRows: ProcessMasterOptionRow[], db: ProcessMasterStoreClient = prisma
): Promise<ProcessMasterDeletionUsageConflict[]> => {
  if (!deleteRows.length) return [];
  const references = await db.styleProcessComponent.findMany({ where: { masterOptionId: { in: deleteRows.map(r => r.id) } } });
  return deleteRows.map(row => {
    const matched = references.filter(ref => ref.masterOptionId === row.id);
    const ids = [...new Set(matched.map(ref => ref.styleProcessId))];
    return { id: row.id, type: row.type, code: row.code, label: row.label,
      nameKo: row.nameKo || row.label, nameEn: row.nameEn || row.label, nameVi: row.nameVi || row.label,
      styleProcessCount: ids.length, referenceCount: matched.length, sampleStyleProcessIds: ids.slice(0, 5) };
  }).filter(row => row.referenceCount > 0);
};

const createProcessMasterOptionInUseError = (
  conflicts: ProcessMasterDeletionUsageConflict[]
): ProcessMasterOptionInUseError => {
  const usageCount = conflicts.reduce(
    (sum, item) => sum + (Number(item.referenceCount) || 0),
    0
  );
  const error = createHttpError(
    409,
    `사용 중인 공정 항목은 삭제할 수 없습니다. ${usageCount}건 참조 중입니다.`
  ) as ProcessMasterOptionInUseError;
  error.code = "PROCESS_MASTER_OPTION_IN_USE";
  error.reason = "PROCESS_MASTER_OPTION_IN_USE";
  error.usageCount = usageCount;
  error.conflicts = conflicts;
  return error;
};

const isProcessMasterOptionInUseError = (
  error: unknown
): error is ProcessMasterOptionInUseError => {
  const record = toErrorRecord(error);
  const code = String(record?.code || record?.reason || "");
  return code === "PROCESS_MASTER_OPTION_IN_USE";
};

const syncProcessMasterOptions = async (payload: any, db: ProcessMasterStoreClient = prisma) => {
  const incomingItems = flattenProcessMasterPayloadItems(payload).filter(
    (item) =>
      item.type &&
      (item.label || item.nameKo || item.nameEn || item.nameVi)
  );
  const incomingIds = incomingItems
    .filter((item) => item.id !== null)
    .map((item) => item.id as number);
  const incomingIdSet = new Set(incomingIds);

  const existing = (await listProcessMasterOptions(db)).filter(row =>
    (PROCESS_MASTER_TYPE_KEYS as readonly string[]).includes(row.type));
  const deleteRows = existing.filter((row) => !incomingIdSet.has(row.id));
  if (deleteRows.length > 0) {
    const conflicts = await findProcessMasterDeletionUsageConflicts(deleteRows, db);
    if (conflicts.length > 0) {
      throw createProcessMasterOptionInUseError(conflicts);
    }
  }
  const deleteIds = deleteRows.map((row) => row.id);
  if (deleteIds.length > 0) {
    await deleteProcessMasterOptionsByIds(deleteIds, db);
  }

  const existingById = new Map(
    existing.map((row) => [row.id, { type: row.type, code: row.code }])
  );
  if (incomingItems.some(item => item.id !== null && !existingById.has(item.id))) {
    throw createHttpError(400, "unknown or historical process master ID");
  }
  const usedCodesByType = PROCESS_MASTER_TYPE_KEYS.reduce((map, typeKey) => {
    map.set(typeKey as ProcessMasterOptionType, new Set<string>());
    return map;
  }, new Map<ProcessMasterOptionType, Set<string>>());

  existing.forEach((row) => {
    if (deleteIds.includes(row.id)) return;
    const type = normalizeProcessMasterType(row.type);
    if (!type) return;
    const used = usedCodesByType.get(type);
    if (!used) return;
    const code = normalizeProcessMasterCode(row.code);
    if (code) used.add(code);
  });

  const nextSortOrderByType = new Map<ProcessMasterOptionType, number>();
  const creates: Array<{
    type: ProcessMasterOptionType;
    code: string;
    label: string;
    nameKo: string;
    nameEn: string;
    nameVi: string;
    sortOrder: number;
  }> = [];
  const updates: Array<{
    id: number;
    type: ProcessMasterOptionType;
    code: string;
    label: string;
    nameKo: string;
    nameEn: string;
    nameVi: string;
    sortOrder: number;
  }> = [];

  incomingItems.forEach((item) => {
    const type = normalizeProcessMasterType(item.type);
    if (!type) return;
    const usedCodes = usedCodesByType.get(type) ?? new Set<string>();

    const itemId = item.id;
    const existingInfo = itemId ? existingById.get(itemId) : null;
    if (existingInfo && normalizeProcessMasterType(existingInfo.type) === type) {
      const currentCode = normalizeProcessMasterCode(existingInfo.code);
      if (currentCode) {
        usedCodes.delete(currentCode);
      }
    }

    let code = normalizeProcessMasterCode(item.code);
    if (!code || usedCodes.has(code)) {
      const codeSeedLabel =
        normalizeProcessMasterLabel(item.nameEn) ||
        normalizeProcessMasterLabel(item.label) ||
        normalizeProcessMasterLabel(item.nameKo) ||
        normalizeProcessMasterLabel(item.nameVi);
      code = generateUniqueProcessMasterCode({
        type,
        label: codeSeedLabel,
        usedCodes,
      });
    }
    usedCodes.add(code);
    usedCodesByType.set(type, usedCodes);

    const nextSortOrder =
      item.sortOrder ?? ((nextSortOrderByType.get(type) || 0) + 1);
    nextSortOrderByType.set(type, nextSortOrder);

    if (itemId) {
      updates.push({
        id: itemId,
        type,
        code,
        label: item.label,
        nameKo: item.nameKo,
        nameEn: item.nameEn,
        nameVi: item.nameVi,
        sortOrder: nextSortOrder,
      });
    } else {
      creates.push({
        type,
        code,
        label: item.label,
        nameKo: item.nameKo,
        nameEn: item.nameEn,
        nameVi: item.nameVi,
        sortOrder: nextSortOrder,
      });
    }
  });

  if (creates.length > 0) {
    await insertProcessMasterOptions(creates, db);
  }

  if (updates.length > 0) {
    for (const row of updates) {
      await updateProcessMasterOptionRow(row, db);
    }
  }

  return listProcessMasterOptions(db);
};

const parseProcessMasterRelationPayload = (payload: any) => {
  const relationContainer =
    payload && typeof payload === "object" && payload.relations && typeof payload.relations === "object"
      ? payload.relations
      : payload;
  const hasTargetSpecRelationKey = Boolean(
    relationContainer &&
      typeof relationContainer === "object" &&
      (Object.prototype.hasOwnProperty.call(
        relationContainer,
        "targetToTargetSpecs"
      ) ||
        Object.prototype.hasOwnProperty.call(
          relationContainer,
          "targetSpecLinks"
        ))
  );
  const hasTargetTargetRelationKey = Boolean(
    relationContainer &&
      typeof relationContainer === "object" &&
      (Object.prototype.hasOwnProperty.call(
        relationContainer,
        "targetToTargets"
      ) ||
        Object.prototype.hasOwnProperty.call(
          relationContainer,
          "targetLinks"
        ))
  );
  const hasActionRelationKey = Boolean(
    relationContainer &&
      typeof relationContainer === "object" &&
      (Object.prototype.hasOwnProperty.call(
        relationContainer,
        "actionToActionSpecs"
      ) ||
        Object.prototype.hasOwnProperty.call(
          relationContainer,
          "actionSpecLinks"
        ))
  );
  const providedTypes = new Set<ProcessMasterRelationType>();
  const entriesByType = new Map<
    ProcessMasterRelationType,
    Array<{ parentCode: string; childCode: string }>
  >();

  const collectEntries = (
    type: ProcessMasterRelationType,
    items: any[],
    resolveCodes: (item: any) => { parentCode: string; childCode: string }
  ) => {
    providedTypes.add(type);
    const dedup = new Set<string>();
    const collected: Array<{ parentCode: string; childCode: string }> = [];

    ensureArray(items).forEach((item) => {
      const { parentCode, childCode } = resolveCodes(item);
      if (!parentCode || !childCode) return;
      const key = `${parentCode}:${childCode}`;
      if (dedup.has(key)) return;
      dedup.add(key);
      collected.push({ parentCode, childCode });
    });

    entriesByType.set(type, collected);
  };

  if (hasTargetSpecRelationKey) {
    collectEntries(
      "TARGET_TARGET_SPEC",
      relationContainer?.targetToTargetSpecs ?? relationContainer?.targetSpecLinks,
      (item) => ({
        parentCode: normalizeProcessMasterCode(
          item?.parentCode ?? item?.targetCode ?? item?.target?.code ?? item?.target
        ),
        childCode: normalizeProcessMasterCode(
          item?.childCode ??
            item?.targetSpecCode ??
            item?.targetSpec?.code ??
            item?.targetSpec
        ),
      })
    );
  }

  if (hasTargetTargetRelationKey) {
    collectEntries(
      "TARGET_TARGET",
      relationContainer?.targetToTargets ?? relationContainer?.targetLinks,
      (item) => ({
        parentCode: normalizeProcessMasterCode(
          item?.parentCode ?? item?.targetCode ?? item?.target?.code ?? item?.target
        ),
        childCode: normalizeProcessMasterCode(
          item?.childCode ??
            item?.linkedTargetCode ??
            item?.linkedTarget?.code ??
            item?.linkedTarget
        ),
      })
    );
  }

  if (hasActionRelationKey) {
    collectEntries(
      "ACTION_ACTION_SPEC",
      relationContainer?.actionToActionSpecs ?? relationContainer?.actionSpecLinks,
      (item) => ({
        parentCode: normalizeProcessMasterCode(
          item?.parentCode ?? item?.actionCode ?? item?.action?.code ?? item?.action
        ),
        childCode: normalizeProcessMasterCode(
          item?.childCode ??
            item?.actionSpecCode ??
            item?.actionSpec?.code ??
            item?.actionSpec
        ),
      })
    );
  }

  return {
    hasProvidedKeys:
      hasTargetSpecRelationKey || hasTargetTargetRelationKey || hasActionRelationKey,
    providedTypes,
    entriesByType,
  };
};

const syncProcessMasterRelations = async ({
  payload,
  processMasterRows,
  db = prisma,
}: {
  payload: any;
  processMasterRows: ProcessMasterOptionRow[];
  db?: ProcessMasterStoreClient;
}) => {
  const parsedPayload = parseProcessMasterRelationPayload(payload);
  if (!parsedPayload.hasProvidedKeys) {
    return listProcessMasterOptionRelations(db);
  }

  const optionCodeLookupByType = new Map<
    ProcessMasterOptionType,
    Map<string, number>
  >();
  PROCESS_MASTER_TYPE_KEYS.forEach((typeKey) => {
    optionCodeLookupByType.set(typeKey as ProcessMasterOptionType, new Map());
  });
  processMasterRows.forEach((row) => {
    if (!(PROCESS_MASTER_TYPE_KEYS as readonly string[]).includes(row.type)) return;
    const type = normalizeProcessMasterType(row?.type);
    const code = normalizeProcessMasterCode(row?.code);
    if (!type || !code) return;
    const typeMap = optionCodeLookupByType.get(type);
    if (!typeMap) return;
    typeMap.set(code, row.id);
  });

  const existingRelations = await listProcessMasterOptionRelations(db);
  for (const relationType of parsedPayload.providedTypes) {
    const meta = PROCESS_MASTER_RELATION_META[relationType];
    if (!meta) continue;
    const parentLookup = optionCodeLookupByType.get(meta.parentType) ?? new Map();
    const childLookup = optionCodeLookupByType.get(meta.childType) ?? new Map();
    const desiredTuples = parsedPayload.entriesByType.get(relationType) ?? [];

    const desiredLinks: Array<{
      type: ProcessMasterRelationType;
      parentOptionId: number;
      childOptionId: number;
    }> = [];
    const desiredKeySet = new Set<string>();

    desiredTuples.forEach(({ parentCode, childCode }) => {
      const parentOptionId = parentLookup.get(parentCode);
      const childOptionId = childLookup.get(childCode);
      if (!parentOptionId || !childOptionId) throw createHttpError(409, "invalid process master relation references");
      if (
        relationType === "TARGET_TARGET" &&
        Number(parentOptionId) === Number(childOptionId)
      ) {
        return;
      }
      const key = `${parentOptionId}:${childOptionId}`;
      if (desiredKeySet.has(key)) return;
      desiredKeySet.add(key);
      desiredLinks.push({
        type: relationType,
        parentOptionId,
        childOptionId,
      });
    });

    const existingByType = existingRelations.filter(
      (row) => normalizeProcessMasterRelationType(row?.type) === relationType
    );
    const existingKeyToRow = new Map<string, ProcessMasterRelationRow>();
    existingByType.forEach((row) => {
      const parentOptionId = toPositiveIntOrNull(row?.parentOptionId);
      const childOptionId = toPositiveIntOrNull(row?.childOptionId);
      if (!parentOptionId || !childOptionId) return;
      existingKeyToRow.set(`${parentOptionId}:${childOptionId}`, row);
    });

    const deleteIds = existingByType
      .filter((row) => {
        const parentOptionId = toPositiveIntOrNull(row?.parentOptionId);
        const childOptionId = toPositiveIntOrNull(row?.childOptionId);
        if (!parentOptionId || !childOptionId) return true;
        return !desiredKeySet.has(`${parentOptionId}:${childOptionId}`);
      })
      .map((row) => toPositiveIntOrNull(row?.id))
      .filter((id): id is number => id !== null);

    const creates = desiredLinks.filter(
      (row) => !existingKeyToRow.has(`${row.parentOptionId}:${row.childOptionId}`)
    );

    if (deleteIds.length > 0) {
      await deleteProcessMasterOptionRelationsByIds(deleteIds, db);
    }
    if (creates.length > 0) {
      await insertProcessMasterOptionRelationsWithDb(db, creates);
    }
  }

  return listProcessMasterOptionRelations(db);
};

type ProcessMasterStoreClient = Prisma.TransactionClient | typeof prisma;
type ProcessCompositionKind =
  | "location"
  | "target"
  | "targetSpec"
  | "action"
  | "actionSpec"
  | "part"
  | "spec";


const insertProcessMasterOptionsWithDb = async (
  db: ProcessMasterStoreClient,
  rows: Array<{
    type: ProcessMasterOptionType;
    code: string;
    label: string;
    nameKo: string;
    nameEn: string;
    nameVi: string;
    sortOrder: number;
  }>
) => {
  if (rows.length === 0) return;
  const actor = getCurrentRequestActor();
  await db.$executeRaw(Prisma.sql`
    INSERT INTO "ProcessMasterOption" (
      "type",
      "code",
      "label",
      "nameKo",
      "nameEn",
      "nameVi",
      "sortOrder",
      "createdBy",
      "createdAt",
      "updatedAt"
    )
    VALUES ${Prisma.join(
      rows.map((row) => Prisma.sql`(
        ${row.type}::"ProcessMasterOptionType",
        ${row.code},
        ${row.label},
        ${row.nameKo || null},
        ${row.nameEn || null},
        ${row.nameVi || null},
        ${row.sortOrder},
        ${actor},
        NOW(),
        NOW()
      )`)
    )}
    ON CONFLICT ("type", "code") DO NOTHING
  `);
};


type ProcessMasterResolverState = {
  rowsByType: Map<ProcessMasterOptionType, ProcessMasterOptionRow[]>;
  usedCodesByType: Map<ProcessMasterOptionType, Set<string>>;
  nextSortOrderByType: Map<ProcessMasterOptionType, number>;
};

const createProcessMasterResolverState = (
  rows: ProcessMasterOptionRow[] = []
): ProcessMasterResolverState => {
  const rowsByType = new Map<ProcessMasterOptionType, ProcessMasterOptionRow[]>();
  const usedCodesByType = new Map<ProcessMasterOptionType, Set<string>>();
  const nextSortOrderByType = new Map<ProcessMasterOptionType, number>();

  PROCESS_MASTER_TYPE_KEYS.forEach((typeKey) => {
    rowsByType.set(typeKey as ProcessMasterOptionType, []);
    usedCodesByType.set(typeKey as ProcessMasterOptionType, new Set<string>());
    nextSortOrderByType.set(typeKey as ProcessMasterOptionType, 0);
  });

  rows.forEach((row) => {
    if (!(PROCESS_MASTER_TYPE_KEYS as readonly string[]).includes(row.type)) return;
    const type = normalizeProcessMasterType(row?.type);
    if (!type) return;
    const group = rowsByType.get(type) ?? [];
    group.push(row);
    rowsByType.set(type, group);

    const code = normalizeProcessMasterCode(row?.code);
    if (code) {
      const usedCodes = usedCodesByType.get(type) ?? new Set<string>();
      usedCodes.add(code);
      usedCodesByType.set(type, usedCodes);
    }

    const sortOrder = toPositiveIntOrNull(row?.sortOrder) ?? 0;
    const currentSort = nextSortOrderByType.get(type) ?? 0;
    if (sortOrder > currentSort) {
      nextSortOrderByType.set(type, sortOrder);
    }
  });

  return {
    rowsByType,
    usedCodesByType,
    nextSortOrderByType,
  };
};

const appendProcessMasterResolverRow = (
  state: ProcessMasterResolverState,
  row: ProcessMasterOptionRow
) => {
  const type = normalizeProcessMasterType(row?.type);
  if (!type) return;

  const currentRows = state.rowsByType.get(type) ?? [];
  const nextRows = [...currentRows, row].sort((left, right) => {
    const leftSort = toPositiveIntOrNull(left?.sortOrder) ?? 0;
    const rightSort = toPositiveIntOrNull(right?.sortOrder) ?? 0;
    if (leftSort !== rightSort) return leftSort - rightSort;
    return (toPositiveIntOrNull(left?.id) ?? 0) - (toPositiveIntOrNull(right?.id) ?? 0);
  });
  state.rowsByType.set(type, nextRows);

  const code = normalizeProcessMasterCode(row?.code);
  if (code) {
    const usedCodes = state.usedCodesByType.get(type) ?? new Set<string>();
    usedCodes.add(code);
    state.usedCodesByType.set(type, usedCodes);
  }

  const sortOrder = toPositiveIntOrNull(row?.sortOrder) ?? 0;
  const currentSort = state.nextSortOrderByType.get(type) ?? 0;
  if (sortOrder > currentSort) {
    state.nextSortOrderByType.set(type, sortOrder);
  }
};


const findMatchingProcessMasterOptionRow = ({ rows, entry }: { rows: ProcessMasterOptionRow[]; entry: any }): ProcessMasterOptionRow | null => {
  const id = toPositiveIntOrNull(entry?.masterOptionId);
  if (id) {
    const row = rows.find(row => row.id === id);
    if (!row) throw createHttpError(409, "process component master ID missing or wrong type");
    return row;
  }
  if (Boolean(entry?.isCustom)) return null;
  throw createHttpError(400, "masterOptionId is required for process components");
};

const findProcessMasterOptionByTypeAndCodeWithDb = async (
  db: ProcessMasterStoreClient,
  type: ProcessMasterOptionType,
  code: string
): Promise<ProcessMasterOptionRow | null> => {
  if (!code) return null;
  const rows = await db.$queryRaw<ProcessMasterOptionRow[]>(Prisma.sql`
    SELECT
      "id",
      "type",
      "code",
      "label",
      "nameKo",
      "nameEn",
      "nameVi",
      "sortOrder"
    FROM "ProcessMasterOption"
    WHERE "type" = ${type}::"ProcessMasterOptionType"
      AND "code" = ${code}
    ORDER BY "id" ASC
    LIMIT 1
  `);
  return rows[0] ?? null;
};

const toCanonicalStyleProcessCompositionEntry = (
  row: ProcessMasterOptionRow,
  fallbackEntry: any = null
) => {
  const code = normalizeProcessMasterCode(row?.code);
  const label =
    normalizeProcessMasterLabel(
      row?.label ??
        row?.nameKo ??
        row?.nameEn ??
        row?.nameVi ??
        fallbackEntry?.label ??
        fallbackEntry?.nameKo ??
        fallbackEntry?.nameEn ??
        fallbackEntry?.nameVi
    ) || code;
  return {
    masterOptionId: row.id,
    code: code || null,
    label,
    nameKo:
      normalizeProcessMasterLabel(row?.nameKo) ||
      normalizeProcessMasterLabel(fallbackEntry?.nameKo) ||
      label,
    nameEn:
      normalizeProcessMasterLabel(row?.nameEn) ||
      normalizeProcessMasterLabel(fallbackEntry?.nameEn) ||
      label,
    nameVi:
      normalizeProcessMasterLabel(row?.nameVi) ||
      normalizeProcessMasterLabel(fallbackEntry?.nameVi) ||
      label,
    isCustom: false,
  };
};

const resolveOrCreateProcessMasterOptionFromStyleEntry = async ({
  db,
  state,
  type,
  entry,
}: {
  db: ProcessMasterStoreClient;
  state: ProcessMasterResolverState;
  type: ProcessMasterOptionType;
  entry: any;
}): Promise<ProcessMasterOptionRow | null> => {
  if (!entry || typeof entry !== "object" || Array.isArray(entry)) return null;

  const rows = state.rowsByType.get(type) ?? [];
  const matchedRow = findMatchingProcessMasterOptionRow({ rows, entry });
  if (matchedRow) return matchedRow;

  if (!Boolean(entry?.isCustom)) {
    return null;
  }

  const usedCodes = state.usedCodesByType.get(type) ?? new Set<string>();
  const codeCandidate = normalizeProcessMasterCode(entry?.code);
  let code = codeCandidate;
  if (!code || usedCodes.has(code)) {
    const codeSeedLabel =
      normalizeProcessMasterLabel(entry?.nameEn) ||
      normalizeProcessMasterLabel(entry?.label) ||
      normalizeProcessMasterLabel(entry?.nameKo) ||
      normalizeProcessMasterLabel(entry?.nameVi);
    code = generateUniqueProcessMasterCode({
      type,
      label: codeSeedLabel,
      usedCodes,
    });
  }

  const label =
    normalizeProcessMasterLabel(
      entry?.label ?? entry?.nameKo ?? entry?.nameEn ?? entry?.nameVi
    ) || code;
  const nameKo = normalizeProcessMasterLabel(entry?.nameKo) || label;
  const nameEn = normalizeProcessMasterLabel(entry?.nameEn) || label;
  const nameVi = normalizeProcessMasterLabel(entry?.nameVi) || label;
  const nextSortOrder = (state.nextSortOrderByType.get(type) ?? 0) + 1;

  await insertProcessMasterOptionsWithDb(db, [
    {
      type,
      code,
      label,
      nameKo,
      nameEn,
      nameVi,
      sortOrder: nextSortOrder,
    },
  ]);

  const createdRow = await findProcessMasterOptionByTypeAndCodeWithDb(db, type, code);
  if (!createdRow) return null;

  appendProcessMasterResolverRow(state, createdRow);
  return createdRow;
};

const syncProcessMasterFromStyleProcesses = async ({
  processes,
  db,
  allowImportCodes = false,
}: {
  processes: any;
  db: ProcessMasterStoreClient;
  allowImportCodes?: boolean;
}) => {
  await ensureProcessMasterOptionTypeSchemaReady();
  await ensureProcessMasterOptionRelationSchemaReady();

  const normalizedProcesses = normalizeStyleProcesses(processes);
  if (allowImportCodes) {
    const rows = await listProcessMasterOptionsWithDb(db);
    const visit = (value: any, type: ProcessMasterOptionType | null = null): void => {
      if (Array.isArray(value)) { value.forEach(v => visit(v, type)); return; }
      if (!value || typeof value !== "object") return;
      if (type && (value.code || value.label)) {
        if (!value.masterOptionId && !value.isCustom) {
          const matches = rows.filter(row => row.type === type && normalizeProcessMasterCode(row.code) === normalizeProcessMasterCode(value.code));
          if (matches.length !== 1) throw createHttpError(409, "ambiguous or missing imported process component");
          value.masterOptionId = matches[0]!.id;
        }
        return;
      }
      const kinds: Record<string, ProcessMasterOptionType> = { locations: "LOCATION", target: "TARGET", targetSpec: "TARGET_SPEC", action: "ACTION", actionSpec: "ACTION_SPEC" };
      Object.entries(value).forEach(([key,v]) => visit(v,kinds[key] || type));
    };
    normalizedProcesses.forEach(p => visit((p as any).processComposition));
  }
  if (normalizedProcesses.length === 0) return normalizedProcesses;

  await db.$executeRawUnsafe('LOCK TABLE "ProcessMasterOption" IN SHARE ROW EXCLUSIVE MODE');
  const processMasterRows = await listProcessMasterOptionsWithDb(db);
  const resolverState = createProcessMasterResolverState(processMasterRows);
  const pendingTargetSpecRelations = new Map<string, { parentOptionId: number; childOptionId: number }>();
  const pendingActionSpecRelations = new Map<string, { parentOptionId: number; childOptionId: number }>();

  const canonicalizedProcesses: any[] = [];

  for (const process of normalizedProcesses) {
    const normalizedProcess = normalizeStyleProcess(process);
    const composition = normalizeStyleProcessComposition(
      (normalizedProcess as any)?.processComposition
    );
    if (!composition) {
      canonicalizedProcesses.push(normalizedProcess);
      continue;
    }

    const canonicalLocations: any[] = [];
    for (const rawLocationEntry of ensureArray((composition as any)?.locations)) {
      const locationEntry = normalizeStyleProcessCompositionEntry(rawLocationEntry, "location");
      if (!locationEntry) continue;
      const locationRow = await resolveOrCreateProcessMasterOptionFromStyleEntry({
        db,
        state: resolverState,
        type: "LOCATION",
        entry: locationEntry,
      });
      canonicalLocations.push(
        locationRow
          ? toCanonicalStyleProcessCompositionEntry(locationRow, locationEntry)
          : locationEntry
      );
    }

    const canonicalTargetPairs: Array<{ target: any; targetSpec: any | null }> = [];
    for (const rawPair of ensureArray((composition as any)?.targetPairs)) {
      if (!rawPair || typeof rawPair !== "object" || Array.isArray(rawPair)) continue;
      const targetEntry = normalizeStyleProcessCompositionEntry(
        (rawPair as any)?.target,
        "target"
      );
      if (!targetEntry) continue;
      const targetRow = await resolveOrCreateProcessMasterOptionFromStyleEntry({
        db,
        state: resolverState,
        type: "TARGET",
        entry: targetEntry,
      });
      const canonicalTarget = targetRow
        ? toCanonicalStyleProcessCompositionEntry(targetRow, targetEntry)
        : targetEntry;

      const targetSpecEntry = normalizeStyleProcessCompositionEntry(
        (rawPair as any)?.targetSpec,
        "targetSpec"
      );
      let targetSpecRow: ProcessMasterOptionRow | null = null;
      let canonicalTargetSpec: any | null = null;
      if (targetSpecEntry) {
        targetSpecRow = await resolveOrCreateProcessMasterOptionFromStyleEntry({
          db,
          state: resolverState,
          type: "TARGET_SPEC",
          entry: targetSpecEntry,
        });
        canonicalTargetSpec = targetSpecRow
          ? toCanonicalStyleProcessCompositionEntry(targetSpecRow, targetSpecEntry)
          : targetSpecEntry;
      }

      canonicalTargetPairs.push({
        target: canonicalTarget,
        targetSpec: canonicalTargetSpec,
      });

      if (targetRow && targetSpecRow) {
        pendingTargetSpecRelations.set(
          `${targetRow.id}:${targetSpecRow.id}`,
          {
            parentOptionId: targetRow.id,
            childOptionId: targetSpecRow.id,
          }
        );
      }
    }

    const canonicalActionPairs: Array<{ action: any; actionSpec: any | null }> = [];
    for (const rawPair of ensureArray((composition as any)?.actionPairs)) {
      if (!rawPair || typeof rawPair !== "object" || Array.isArray(rawPair)) continue;
      const actionEntry = normalizeStyleProcessCompositionEntry(
        (rawPair as any)?.action,
        "action"
      );
      if (!actionEntry) continue;
      const actionRow = await resolveOrCreateProcessMasterOptionFromStyleEntry({
        db,
        state: resolverState,
        type: "ACTION",
        entry: actionEntry,
      });
      const canonicalAction = actionRow
        ? toCanonicalStyleProcessCompositionEntry(actionRow, actionEntry)
        : actionEntry;

      const actionSpecEntry = normalizeStyleProcessCompositionEntry(
        (rawPair as any)?.actionSpec,
        "actionSpec"
      );
      let actionSpecRow: ProcessMasterOptionRow | null = null;
      let canonicalActionSpec: any | null = null;
      if (actionSpecEntry) {
        actionSpecRow = await resolveOrCreateProcessMasterOptionFromStyleEntry({
          db,
          state: resolverState,
          type: "ACTION_SPEC",
          entry: actionSpecEntry,
        });
        canonicalActionSpec = actionSpecRow
          ? toCanonicalStyleProcessCompositionEntry(actionSpecRow, actionSpecEntry)
          : actionSpecEntry;
      }

      canonicalActionPairs.push({
        action: canonicalAction,
        actionSpec: canonicalActionSpec,
      });

      if (actionRow && actionSpecRow) {
        pendingActionSpecRelations.set(
          `${actionRow.id}:${actionSpecRow.id}`,
          {
            parentOptionId: actionRow.id,
            childOptionId: actionSpecRow.id,
          }
        );
      }
    }

    const canonicalComposition = {
      locations: canonicalLocations,
      targetPairs: canonicalTargetPairs,
      actionPairs: canonicalActionPairs,
    };

    canonicalizedProcesses.push(
      normalizeStyleProcess({
        ...normalizedProcess,
        processComposition: canonicalComposition,
      })
    );
  }

  const relationCreates = [
    ...Array.from(pendingTargetSpecRelations.values()).map((item) => ({
      type: "TARGET_TARGET_SPEC" as ProcessMasterRelationType,
      parentOptionId: item.parentOptionId,
      childOptionId: item.childOptionId,
    })),
    ...Array.from(pendingActionSpecRelations.values()).map((item) => ({
      type: "ACTION_ACTION_SPEC" as ProcessMasterRelationType,
      parentOptionId: item.parentOptionId,
      childOptionId: item.childOptionId,
    })),
  ];
  if (relationCreates.length > 0) {
    await insertProcessMasterOptionRelationsWithDb(db, relationCreates);
  }

  return canonicalizedProcesses;
};

const PROCESS_COMPOSITION_KIND_BY_MASTER_TYPE: Record<
  ProcessMasterOptionType,
  "location" | "target" | "targetSpec" | "action" | "actionSpec"
> = {
  LOCATION: "location",
  TARGET: "target",
  ACTION: "action",
  TARGET_SPEC: "targetSpec",
  ACTION_SPEC: "actionSpec",
};

const buildProcessMasterNameLookupByTypeAndCode = (
  rows: Array<Partial<ProcessMasterOptionRow>> = []
) => {
  const lookup = new Map<
    ProcessMasterOptionType,
    Map<
      string,
      {
        code: string;
        label: string;
        nameKo: string;
        nameEn: string;
        nameVi: string;
      }
    >
  >();
  PROCESS_MASTER_TYPE_KEYS.forEach((typeKey) => {
    lookup.set(typeKey as ProcessMasterOptionType, new Map());
  });

  rows.forEach((row) => {
    const type = normalizeProcessMasterType(row?.type);
    if (!type) return;
    const codeKey = normalizeProcessMasterCode(row?.code);
    if (!codeKey) return;
    const typeLookup = lookup.get(type);
    if (!typeLookup) return;
    const label =
      normalizeProcessMasterLabel(row?.label ?? row?.nameKo ?? row?.nameEn ?? row?.nameVi) ||
      codeKey;
    typeLookup.set(String(row.id), {
      code: codeKey,
      label,
      nameKo: normalizeProcessMasterLabel(row?.nameKo) || label,
      nameEn: normalizeProcessMasterLabel(row?.nameEn) || label,
      nameVi: normalizeProcessMasterLabel(row?.nameVi) || label,
    });
  });

  return lookup;
};

const applyProcessMasterNamesToCompositionEntry = (
  entry: any,
  type: ProcessMasterOptionType,
  lookupByTypeAndCode: Map<
    ProcessMasterOptionType,
    Map<
      string,
      {
        code: string;
        label: string;
        nameKo: string;
        nameEn: string;
        nameVi: string;
      }
    >
  >
) => {
  const kind = PROCESS_COMPOSITION_KIND_BY_MASTER_TYPE[type];
  const normalizedEntry = normalizeStyleProcessCompositionEntry(entry, kind);
  if (!normalizedEntry) return null;

  const codeKey = String(normalizedEntry.masterOptionId || "");
  if (!codeKey) return normalizedEntry;

  const masterNames = lookupByTypeAndCode.get(type)?.get(codeKey);
  if (!masterNames) return normalizedEntry;

  const label = masterNames.label || normalizedEntry.label;
  return {
    ...normalizedEntry,
    code: masterNames.code || normalizedEntry.code,
    label: label || normalizedEntry.label,
    nameKo: masterNames.nameKo || label || normalizedEntry.nameKo,
    nameEn: masterNames.nameEn || label || normalizedEntry.nameEn,
    nameVi: masterNames.nameVi || label || normalizedEntry.nameVi,
  };
};

const applyProcessMasterNamesToComposition = (
  composition: any,
  lookupByTypeAndCode: Map<
    ProcessMasterOptionType,
    Map<
      string,
      {
        code: string;
        label: string;
        nameKo: string;
        nameEn: string;
        nameVi: string;
      }
    >
  >
) => {
  const normalizedComposition = normalizeStyleProcessComposition(composition);
  if (!normalizedComposition) return null;

  const locations = ensureArray(normalizedComposition.locations)
    .map((entry) =>
      applyProcessMasterNamesToCompositionEntry(entry, "LOCATION", lookupByTypeAndCode)
    )
    .filter(Boolean);
  const targetPairs = ensureArray((normalizedComposition as any)?.targetPairs)
    .map((pair: any) => {
      if (!pair || typeof pair !== "object" || Array.isArray(pair)) return null;
      const target = applyProcessMasterNamesToCompositionEntry(
        (pair as any)?.target,
        "TARGET",
        lookupByTypeAndCode
      );
      if (!target) return null;
      const targetSpec = applyProcessMasterNamesToCompositionEntry(
        (pair as any)?.targetSpec,
        "TARGET_SPEC",
        lookupByTypeAndCode
      );
      return {
        target,
        targetSpec: targetSpec ?? null,
      };
    })
    .filter(Boolean);
  const actionPairs = ensureArray((normalizedComposition as any)?.actionPairs)
    .map((pair: any) => {
      if (!pair || typeof pair !== "object" || Array.isArray(pair)) return null;
      const action = applyProcessMasterNamesToCompositionEntry(
        (pair as any)?.action,
        "ACTION",
        lookupByTypeAndCode
      );
      if (!action) return null;
      const actionSpec = applyProcessMasterNamesToCompositionEntry(
        (pair as any)?.actionSpec,
        "ACTION_SPEC",
        lookupByTypeAndCode
      );
      return {
        action,
        actionSpec: actionSpec ?? null,
      };
    })
    .filter(Boolean);

  if (
    locations.length === 0 &&
    targetPairs.length === 0 &&
    actionPairs.length === 0
  ) {
    return null;
  }

  return {
    locations,
    targetPairs,
    actionPairs,
  };
};

const syncStyleProcessCompositionNamesWithMasterOptions = async ({
  processMasterRows = null,
  db = prisma,
}: {
  processMasterRows?: Array<Partial<ProcessMasterOptionRow>> | null;
  db?: Prisma.TransactionClient | typeof prisma;
}) => {
  const rows =
    processMasterRows && processMasterRows.length > 0
      ? processMasterRows
      : await listProcessMasterOptions();
  if (rows.length === 0) return 0;

  const lookupByTypeAndCode = buildProcessMasterNameLookupByTypeAndCode(rows);
  const styleProcesses = await db.styleProcess.findMany({
    where: { sourceOrgId: 0 },
    select: {
      id: true,
      processCode: true,
      processName: true,
      processComposition: true,
    },
    orderBy: { id: "asc" },
  });

  let updatedCount = 0;
  for (const row of styleProcesses) {
    const previousComposition = normalizeStyleProcessComposition(row.processComposition);
    if (!previousComposition) continue;

    const nextComposition = applyProcessMasterNamesToComposition(
      previousComposition,
      lookupByTypeAndCode
    );
    if (!nextComposition) continue;

    const previousKey = JSON.stringify(previousComposition);
    const nextKey = JSON.stringify(nextComposition);
    const localizedNames = buildStyleProcessLocalizedNamesFromComposition(nextComposition, {
      name: row.processName,
      nameEn: row.processName,
    });
    const nextProcessName =
      resolveOptionalString(localizedNames.nameEn, null) ??
      resolveOptionalString(row.processName, null) ??
      resolveOptionalString(row.processCode, null) ??
      "";

    const isCompositionChanged = previousKey !== nextKey;
    const isProcessNameChanged =
      resolveOptionalString(row.processName, null) !== nextProcessName;
    if (!isCompositionChanged && !isProcessNameChanged) continue;

    await db.styleProcess.update({
      where: { id: row.id },
      data: {
        processComposition: nextComposition ?? Prisma.JsonNull,
        processName: nextProcessName,
      },
    });
    updatedCount += 1;
  }

  return updatedCount;
};

const PROCESS_TEXT_PLACEHOLDERS = {
  ko: {
    target: "((주대상 누락))",
    action: "((작업 누락))",
  },
  en: {
    target: "((Primary target missing))",
    action: "((Action missing))",
  },
  vi: {
    target: "((Thieu doi tuong chinh))",
    action: "((Thieu thao tac))",
  },
} as const;

const splitProcessTokens = (value: string, separatorPattern: RegExp): string[] =>
  String(value ?? "")
    .split(separatorPattern)
    .map((token) => token.trim())
    .filter(Boolean);

const normalizeOptionalProcessDisplayText = (
  value: any,
  placeholders: { target: string; action: string }
) => {
  const text = resolveOptionalString(value, null);
  if (!text) return null;
  return normalizeProcessDisplayText(text, placeholders);
};

const normalizeProcessPlaceholderText = (
  text: string,
  placeholders: { target: string; action: string }
) => {
  const normalized = String(text ?? "").trim();
  if (!normalized) return normalized;
  const compact = normalized
    .toLowerCase()
    .replace(/[^a-z0-9\uac00-\ud7af\u1100-\u11ff\u3130-\u318f\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (
    /(primary|주대상|doi tuong chinh)/i.test(compact) &&
    /(missing|누락|thieu)/i.test(compact)
  ) {
    return placeholders.target;
  }
  if (
    /(action|작업|thao tac)/i.test(compact) &&
    /(missing|누락|thieu)/i.test(compact)
  ) {
    return placeholders.action;
  }
  return normalized;
};

const normalizeProcessDisplayText = (
  value: any,
  placeholders: { target: string; action: string }
) => {
  const rawText = resolveOptionalString(value, null);
  if (!rawText) {
    return `${placeholders.target} - ${placeholders.action}`;
  }

  const [leftChunk, rightChunk] = String(rawText).split(/\s*-\s*/, 2);
  const rawLeft = normalizeProcessPlaceholderText(
    resolveOptionalString(leftChunk, null) ?? placeholders.target,
    placeholders
  );
  const rawRight = normalizeProcessPlaceholderText(
    resolveOptionalString(rightChunk, null) ?? placeholders.action,
    placeholders
  );

  let partText = rawLeft;
  let targetText = "";
  let shouldRequireTarget = false;
  const hasHangul = /[\u1100-\u11FF\u3130-\u318F\uAC00-\uD7AF]/.test(rawLeft);
  const isPlaceholderLeft = rawLeft.includes("((") && rawLeft.includes("))");

  const colonIndex = rawLeft.indexOf(":");
  if (!isPlaceholderLeft && colonIndex >= 0) {
    partText = rawLeft.slice(0, colonIndex).trim();
    targetText = rawLeft.slice(colonIndex + 1).trim();
    shouldRequireTarget = true;
  } else if (!isPlaceholderLeft && rawLeft.includes("/")) {
    const slashTokens = splitProcessTokens(rawLeft, /[·/]/g);
    if (slashTokens.length > 1) {
      partText = slashTokens[0] ?? "";
      targetText = slashTokens.slice(1).join("·");
      shouldRequireTarget = true;
    }
  } else {
    const firstSpaceMatch = rawLeft.match(/\s+/);
    const firstSpaceIndex = firstSpaceMatch?.index ?? -1;
    if (hasHangul && !isPlaceholderLeft && firstSpaceIndex > 0) {
      partText = rawLeft.slice(0, firstSpaceIndex).trim();
      targetText = rawLeft.slice(firstSpaceIndex + firstSpaceMatch![0].length).trim();
      shouldRequireTarget = true;
    }
  }

  const normalizedPart = partText || placeholders.target;
  const normalizedTargets = splitProcessTokens(targetText, /[·/]/g).join("·");
  const leftText =
    shouldRequireTarget || normalizedTargets
      ? `${normalizedPart}: ${normalizedTargets || placeholders.target}`
      : normalizedPart;

  const specTokens = Array.from(rawRight.matchAll(/\(([^)]*)\)/g))
    .map((match) => match?.[1] ?? "")
    .flatMap((specValue) => splitProcessTokens(specValue, /[·/+]/g));
  const normalizedSpec = specTokens.join("·");
  const actionChunk = rawRight.replace(/\([^)]*\)/g, " ");
  const normalizedActions = splitProcessTokens(actionChunk, /[·+]/g).join("·");
  const rightText = normalizedActions || placeholders.action;

  return normalizedSpec
    ? `${leftText} - ${rightText} (${normalizedSpec})`
    : `${leftText} - ${rightText}`;
};

const resolveManagedProcessNameData = (item: any) => {
  const base = resolveManagedAttributeNameData(item);
  const nameEn = normalizeProcessDisplayText(
    resolveOptionalString(base.nameEn, null) ?? base.name,
    PROCESS_TEXT_PLACEHOLDERS.en
  );
  const nameKo = normalizeOptionalProcessDisplayText(
    base.nameKo,
    PROCESS_TEXT_PLACEHOLDERS.ko
  );
  const nameVi = normalizeOptionalProcessDisplayText(
    base.nameVi,
    PROCESS_TEXT_PLACEHOLDERS.vi
  );
  return {
    name: nameEn,
    nameKo,
    nameEn,
    nameVi,
  };
};

const buildCombinedLocalizedProcessName = (item: {
  code?: any;
  nameEn?: any;
  nameKo?: any;
  nameVi?: any;
}) => {
  const nameKo = resolveOptionalString(item?.nameKo, null);
  const nameVi = resolveOptionalString(item?.nameVi, null);
  const nameEn = resolveOptionalString(item?.nameEn, null);
  const code = resolveOptionalString(item?.code, null);
  const localizedParts = [nameKo, nameVi].filter(Boolean);
  if (localizedParts.length > 0) {
    return localizedParts.join(" / ");
  }
  return (
    nameEn ??
    code ??
    `${PROCESS_TEXT_PLACEHOLDERS.ko.target} / ${PROCESS_TEXT_PLACEHOLDERS.vi.target}`
  );
};

const sameTrimmedText = (left: any, right: any) =>
  resolveOptionalString(left, "") === resolveOptionalString(right, "");

const syncStyleProcessNamesFromMaster = async ({
  orgId,
  processes,
  db = prisma,
}: {
  orgId: number;
  processes: any[];
  db?: Prisma.TransactionClient | typeof prisma;
}) => {
  const codeToName = new Map<string, string>();

  ensureArray(processes).forEach((item) => {
    const codeKey = normalizeProcessCodeKey(item?.code);
    if (!codeKey) return;
    const normalized = resolveManagedProcessNameData(item);
    const combinedName = buildCombinedLocalizedProcessName({
      code: item?.code,
      nameEn: normalized.nameEn,
      nameKo: normalized.nameKo,
      nameVi: normalized.nameVi,
    });
    if (!combinedName) return;
    codeToName.set(codeKey, combinedName);
  });

  if (codeToName.size === 0) {
    return {
      touchedCodes: 0,
      updatedStyleProcessCount: 0,
      updatedStyleCount: 0,
    };
  }

  const targetCodes = Array.from(codeToName.keys());
  const styleProcessRows = await db.styleProcess.findMany({
    where: {
      orgId,
      processCode: { in: targetCodes },
    },
    select: {
      id: true,
      processCode: true,
      processName: true,
    },
  });

  // StyleProcess.processName is the source of truth for process names; Style.processes
  // JSON is no longer written here (or anywhere else). Callers that need display names
  // read them from the StyleProcess relation, not from this JSON column.
  let updatedStyleProcessCount = 0;
  for (const row of styleProcessRows) {
    const nextName = codeToName.get(normalizeProcessCodeKey(row.processCode));
    if (!nextName || sameTrimmedText(row.processName, nextName)) continue;
    await db.styleProcess.update({
      where: { id: row.id },
      data: { processName: nextName },
    });
    updatedStyleProcessCount += 1;
  }

  return {
    touchedCodes: targetCodes.length,
    updatedStyleProcessCount,
    updatedStyleCount: 0,
  };
};

const ensureDefaultEmployeeRoles = async (orgId: number) => {
  const org=await prisma.organization.findUnique({where:{id:orgId},select:{type:true}});
  if(org?.type==='SERVICE')return [await prisma.attrRole.upsert({where:{orgId_code:{orgId,code:'WORKER_GENERAL'}},create:{orgId,code:'WORKER_GENERAL',name:'직원',defaultPayType:'GENERAL',sortOrder:0},update:{}})];
  const existingRoles = await prisma.attrRole.findMany({
    where: { orgId },
    select: { id: true, code: true, name: true, defaultPayType: true, sortOrder: true },
    orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
  });

  const usedRoleIds = new Set<number>();
  const writes: Prisma.PrismaPromise<any>[] = [];

  DEFAULT_EMPLOYEE_ROLES.forEach((defaultRole) => {
    const matchedRole =
      existingRoles.find(
        (role) => !usedRoleIds.has(role.id) && role.code === defaultRole.code
      ) ||
      existingRoles.find(
        (role) => !usedRoleIds.has(role.id) && role.name === defaultRole.name
      ) ||
      (defaultRole.code === DEFAULT_EMPLOYEE_ROLE_CODE_SEWING
        ? existingRoles.find(
            (role) =>
              !usedRoleIds.has(role.id) &&
              (role.code === "WORKER" || role.name === "작업자")
          )
        : null);

    if (matchedRole) {
      usedRoleIds.add(matchedRole.id);
      writes.push(
        prisma.attrRole.update({
          where: { id: matchedRole.id },
          data: {
            code: defaultRole.code,
            name: defaultRole.name,
            defaultPayType: defaultRole.defaultPayType,
            sortOrder: defaultRole.sortOrder,
          },
        })
      );
      return;
    }

    writes.push(
      prisma.attrRole.create({
        data: {
          orgId,
          code: defaultRole.code,
          name: defaultRole.name,
          defaultPayType: defaultRole.defaultPayType,
          sortOrder: defaultRole.sortOrder,
        },
      })
    );
  });

  if (writes.length > 0) {
    await prisma.$transaction(writes);
  }

  const roles = await prisma.attrRole.findMany({
    where: { orgId },
    orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
  });
  const sewingRole =
    roles.find((role) => role.code === DEFAULT_EMPLOYEE_ROLE_CODE_SEWING) ?? null;
  if (!sewingRole) return roles;

  const workerEmployees = await prisma.employee.findMany({
    where: {
      orgId,
    },
    include: {
      role: {
        select: { code: true, defaultPayType: true },
      },
    },
  });
  const migrateEmployeeIds = workerEmployees
    .filter(
      (employee) =>
        employee.orgRole === "WORKER" &&
        (!employee.roleId || !isWorkerEmployeeRoleCode(employee.role?.code))
    )
    .map((employee) => Number(employee.id))
    .filter((employeeId) => Number.isFinite(employeeId));
  const clearEmployeeRoleIds = workerEmployees
    .filter((employee) => employee.orgRole !== "WORKER" && employee.roleId !== null)
    .map((employee) => Number(employee.id))
    .filter((employeeId) => Number.isFinite(employeeId));
  const workerIdsNeedingOutputPayType = workerEmployees
    .filter((employee) => {
      if (employee.orgRole !== "WORKER") return false;
      if (normalizePayType(employee.payType, null)) return false;
      const nextPayType =
        employee.roleId && isWorkerEmployeeRoleCode(employee.role?.code)
          ? resolveRoleDefaultPayType(employee.role)
          : resolveRoleDefaultPayType(sewingRole);
      return nextPayType === EMPLOYEE_PAY_TYPE.OUTPUT;
    })
    .map((employee) => Number(employee.id))
    .filter((employeeId) => Number.isFinite(employeeId));
  const workerIdsNeedingGeneralPayType = workerEmployees
    .filter((employee) => {
      if (employee.orgRole !== "WORKER") return false;
      if (employee.role?.code === "WORKER_SUPERVISOR") {
        return normalizePayType(employee.payType, null) !== EMPLOYEE_PAY_TYPE.GENERAL;
      }
      if (normalizePayType(employee.payType, null)) return false;
      const nextPayType =
        employee.roleId && isWorkerEmployeeRoleCode(employee.role?.code)
          ? resolveRoleDefaultPayType(employee.role)
          : resolveRoleDefaultPayType(sewingRole);
      return nextPayType === EMPLOYEE_PAY_TYPE.GENERAL;
    })
    .map((employee) => Number(employee.id))
    .filter((employeeId) => Number.isFinite(employeeId));
  const nonWorkerIdsNeedingGeneralPayType = workerEmployees
    .filter(
      (employee) =>
        employee.orgRole !== "WORKER" &&
        normalizePayType(employee.payType, null) !== EMPLOYEE_PAY_TYPE.GENERAL
    )
    .map((employee) => Number(employee.id))
    .filter((employeeId) => Number.isFinite(employeeId));

  if (
    migrateEmployeeIds.length > 0 ||
    clearEmployeeRoleIds.length > 0 ||
    workerIdsNeedingOutputPayType.length > 0 ||
    workerIdsNeedingGeneralPayType.length > 0 ||
    nonWorkerIdsNeedingGeneralPayType.length > 0
  ) {
    const reconciliationWrites: Prisma.PrismaPromise<any>[] = [];
    if (migrateEmployeeIds.length > 0) {
      reconciliationWrites.push(
        prisma.employee.updateMany({
          where: { id: { in: migrateEmployeeIds } },
          data: { roleId: sewingRole.id },
        })
      );
    }
    if (clearEmployeeRoleIds.length > 0) {
      reconciliationWrites.push(
        prisma.employee.updateMany({
          where: { id: { in: clearEmployeeRoleIds } },
          data: { roleId: null },
        })
      );
    }
    if (workerIdsNeedingOutputPayType.length > 0) {
      reconciliationWrites.push(
        prisma.employee.updateMany({
          where: { id: { in: workerIdsNeedingOutputPayType } },
          data: { payType: EMPLOYEE_PAY_TYPE.OUTPUT },
        })
      );
    }
    if (workerIdsNeedingGeneralPayType.length > 0) {
      reconciliationWrites.push(
        prisma.employee.updateMany({
          where: { id: { in: workerIdsNeedingGeneralPayType } },
          data: { payType: EMPLOYEE_PAY_TYPE.GENERAL },
        })
      );
    }
    if (nonWorkerIdsNeedingGeneralPayType.length > 0) {
      reconciliationWrites.push(
        prisma.employee.updateMany({
          where: { id: { in: nonWorkerIdsNeedingGeneralPayType } },
          data: { payType: EMPLOYEE_PAY_TYPE.GENERAL },
        })
      );
    }
    await prisma.$transaction(reconciliationWrites);
  }

  return roles;
};

const resolveDefaultEmployeeRoleId = async (orgId: number) => {
  const roles = await ensureDefaultEmployeeRoles(orgId);
  const sewingRole = roles.find((role) => role.code === DEFAULT_EMPLOYEE_ROLE_CODE_SEWING);
  return sewingRole?.id ?? roles.find(role=>role.code==='WORKER_GENERAL')?.id ?? null;
};

const normalizeManagedAttributeCode = (value: any): string =>
  String(value ?? "")
    .trim()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .replace(/-{2,}/g, "-");

const buildAutoManagedAttributeCodeBase = (
  name: any,
  fallbackPrefix = "ITEM"
): string => normalizeManagedAttributeCode(name) || fallbackPrefix;

const generateUniqueManagedAttributeCode = ({
  usedCodes,
  name,
  fallbackPrefix = "ITEM",
}: {
  usedCodes: Set<string>;
  name: any;
  fallbackPrefix?: string;
}) => {
  const baseCode = buildAutoManagedAttributeCodeBase(name, fallbackPrefix);
  let candidate = baseCode;
  let suffix = 2;

  while (usedCodes.has(candidate)) {
    candidate = `${baseCode}-${suffix}`;
    suffix += 1;
  }

  return candidate;
};

const resolveColorAttributeCode = ({
  code,
  name,
  usedCodes,
}: {
  code: any;
  name: any;
  usedCodes: Set<string>;
}) => {
  const explicitCode = normalizeManagedAttributeCode(code);
  if (explicitCode) return explicitCode;
  if (!String(name ?? "").trim()) return "";
  return generateUniqueManagedAttributeCode({
    usedCodes,
    name,
    fallbackPrefix: "COLOR",
  });
};

const resolveCategoryAttributeCode = ({
  code,
  name,
  usedCodes,
}: {
  code: any;
  name: any;
  usedCodes: Set<string>;
}) => {
  const explicitCode = normalizeManagedAttributeCode(code);
  if (explicitCode) return explicitCode;
  if (!String(name ?? "").trim()) return "";
  return generateUniqueManagedAttributeCode({
    usedCodes,
    name,
    fallbackPrefix: "CATEGORY",
  });
};

const syncSection = async (model: any, orgId: number, items: any, options: any = {}) => {
  const safeItems = Array.isArray(items) ? items : [];
  const incomingIds = safeItems
    .filter((item) => isNumericId(item.id))
    .map((item) => toId(item.id));

  const existing = await model.findMany({
    where: { orgId },
    select: { id: true, code: true },
  });
  const existingIds = existing.map((item: any) => item.id);
  const incomingIdSet = new Set(incomingIds);
  const deleteIds = existingIds.filter((id: any) => !incomingIdSet.has(id));
  const deleteIdSet = new Set(deleteIds);
  if (deleteIds.length > 0 && typeof options.beforeDeleteIds === "function") {
    await options.beforeDeleteIds(deleteIds);
  }
  if (deleteIds.length > 0) {
    await model.deleteMany({ where: { orgId, id: { in: deleteIds } } });
  }

  const creates = [];
  const updates = [];
  const existingCodeById = existing.reduce((map: Map<number, string>, item: any) => {
    map.set(item.id, String(item.code ?? "").trim());
    return map;
  }, new Map<number, string>());
  const usedCodes = existing.reduce((set: Set<string>, item: any) => {
    if (deleteIdSet.has(item.id)) return set;
    const trackedCode =
      typeof options.trackCode === "function"
        ? options.trackCode(item.code)
        : String(item.code ?? "").trim();
    if (trackedCode) {
      set.add(trackedCode);
    }
    return set;
  }, new Set<string>());

  for (const item of safeItems) {
    const itemId = isNumericId(item.id) ? toId(item.id) : null;
    const existingCode = itemId ? existingCodeById.get(itemId) ?? "" : "";
    const trackedExistingCode =
      typeof options.trackCode === "function"
        ? options.trackCode(existingCode)
        : String(existingCode ?? "").trim();
    if (trackedExistingCode) {
      usedCodes.delete(trackedExistingCode);
    }

    let code = (item.code ?? "").trim();
    const {
      name,
      nameKo,
      nameEn,
      nameVi,
    } = (
      typeof options.resolveNameData === "function"
        ? options.resolveNameData(item, { orgId, itemId, existingCode })
        : resolveManagedColorNameData(item)
    ) as {
      name: string;
      nameKo: string | null;
      nameEn: string | null;
      nameVi: string | null;
    };
    if (typeof options.resolveCode === "function") {
      code = options.resolveCode({
        code,
        name,
        item,
        itemId,
        existingCode,
        usedCodes,
      });
    }

    if (!code && !name) {
      if (trackedExistingCode) {
        usedCodes.add(trackedExistingCode);
      }
      continue;
    }

    if (itemId) {
      updates.push(
        model.updateMany({
          where: { id: itemId, orgId },
          data: { code, name, nameKo, nameEn, nameVi },
        })
      );
    } else {
      creates.push({ orgId, code, name, nameKo, nameEn, nameVi });
    }

    const trackedNextCode =
      typeof options.trackCode === "function"
        ? options.trackCode(code)
        : String(code ?? "").trim();
    if (trackedNextCode) {
      usedCodes.add(trackedNextCode);
    }
  }

  if (creates.length > 0) {
    await model.createMany({ data: creates, skipDuplicates: true });
  }

  if (updates.length > 0) {
    if(options.tx)await Promise.all(updates);else await prisma.$transaction(updates);
  }

  return model.findMany({ where: { orgId }, orderBy: { id: "asc" } });
};
const syncGlobalColorSection = async (items: any, db?:Prisma.TransactionClient):Promise<any[]> => {
  if(!db)return editTransaction(prisma,tx=>syncGlobalColorSection(items,tx));
  const safeItems = Array.isArray(items) ? items : [];
  const incomingIds = safeItems
    .filter((item) => isNumericId(item.id))
    .map((item) => toId(item.id));

  const existing = await db.attrColor.findMany({
    select: { id: true, code: true, name: true },
    orderBy: { id: "asc" },
  });
  const existingIds = existing.map((item) => item.id);
  const incomingIdSet = new Set(incomingIds);
  const deleteIds = existingIds.filter((id) => !incomingIdSet.has(id));
  const deleteIdSet = new Set(deleteIds);
  if (deleteIds.length > 0) {
    await db.attrColor.deleteMany({ where: { id: { in: deleteIds } } });
  }

  const existingById = existing.reduce(
    (map: Map<number, { code: string; name: string }>, item) => {
      map.set(item.id, {
        code: String(item.code ?? "").trim(),
        name: String(item.name ?? "").trim(),
      });
      return map;
    },
    new Map<number, { code: string; name: string }>()
  );
  const usedCodes = existing.reduce((set: Set<string>, item) => {
    if (deleteIdSet.has(item.id)) return set;
    const trackedCode = normalizeManagedAttributeCode(item.code);
    if (trackedCode) set.add(trackedCode);
    return set;
  }, new Set<string>());

  const creates: Array<{
    code: string;
    name: string;
    nameKo: string | null;
    nameEn: string | null;
    nameVi: string | null;
  }> = [];
  const updates: Array<{
    id: number;
    code: string;
    name: string;
    nameKo: string | null;
    nameEn: string | null;
    nameVi: string | null;
  }> = [];
  const changedCodes: Array<{ id: number; code: string }> = [];
  const changedNames: Array<{ id: number; name: string }> = [];

  for (const item of safeItems) {
    const itemId = isNumericId(item.id) ? toId(item.id) : null;
    const existingRow = itemId
      ? existingById.get(itemId) ?? { code: "", name: "" }
      : { code: "", name: "" };
    const trackedExistingCode = normalizeManagedAttributeCode(existingRow.code);
    if (trackedExistingCode) {
      usedCodes.delete(trackedExistingCode);
    }

    const { name, nameKo, nameEn, nameVi } = resolveManagedAttributeNameData(item);
    const code = resolveColorAttributeCode({
      code: String(item?.code ?? "").trim(),
      name,
      usedCodes,
    });

    if (!code && !name) {
      if (trackedExistingCode) {
        usedCodes.add(trackedExistingCode);
      }
      continue;
    }

    if (itemId) {
      updates.push({
        id: itemId,
        code,
        name,
        nameKo,
        nameEn,
        nameVi,
      });
      if (existingRow.code !== code) {
        changedCodes.push({ id: itemId, code });
      }
      if (existingRow.name !== name) {
        changedNames.push({ id: itemId, name });
      }
    } else {
      creates.push({ code, name, nameKo, nameEn, nameVi });
    }

    const trackedNextCode = normalizeManagedAttributeCode(code);
    if (trackedNextCode) {
      usedCodes.add(trackedNextCode);
    }
  }

  if (creates.length > 0) {
    await db.attrColor.createMany({ data: creates, skipDuplicates: true });
  }

  if (updates.length > 0) {
    await Promise.all(
      updates.map((row) =>
        db.attrColor.update({
          where: { id: row.id },
          data: {
            code: row.code,
            name: row.name,
            nameKo: row.nameKo,
            nameEn: row.nameEn,
            nameVi: row.nameVi,
          },
        })
      )
    );
  }

  // AssignmentPlan.colorId/colorName were dropped in Phase D (see the comment
  // near AssignmentPlan.colorId/colorName in assertGeneratedPrismaClientShape) -
  // color/gender were never tracked at the assignment level, so there is no
  // longer a denormalized AssignmentPlan.colorName copy to keep in sync here.

  return db.attrColor.findMany({ orderBy: { id: "asc" } });
};

const listGlobalCategorySection = async (orgId: number | null = null) => {
  if (!orgId) return [];
  return prisma.attrCategory.findMany({ where: { orgId }, orderBy: { id: "asc" } });
};
const syncGlobalCategorySection = async (items: any, options: { fallbackOrgId?: number | null; db?:any } = {}) => {
  const orgId = toPositiveIntOrNull(options.fallbackOrgId);
  if (!orgId) throw createHttpError(400, "category manufacturer is required");
  return syncCategoryCopies(options.db||prisma, orgId, Array.isArray(items) ? items : [], resolveCategoryAttributeCode);
};

const syncRoleSection = async (orgId: number, items: any, db?:Prisma.TransactionClient):Promise<any[]> => {
  if(!db)return editTransaction(prisma,tx=>syncRoleSection(orgId,items,tx));
  const safeItems = Array.isArray(items) ? items : [];
  const incomingIds = safeItems
    .filter((item) => isNumericId(item.id))
    .map((item) => toId(item.id));

  const existing = await db.attrRole.findMany({
    where: { orgId },
    select: { id: true, code: true },
    orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
  });
  const existingIds = existing.map((item) => item.id);
  const incomingIdSet = new Set(incomingIds);
  const deleteIds = existingIds.filter((id) => !incomingIdSet.has(id));

  if (deleteIds.length > 0) {
    if(await db.employee.count({where:{orgId,roleId:{in:deleteIds}}}))throw createHttpError(409,'RECORD_DELETE_IN_USE');
    await db.attrRole.deleteMany({ where: { orgId, id: { in: deleteIds } } });
  }

  const creates = [];
  const updates = [];
  for (const [index, item] of safeItems.entries()) {
    const itemId = isNumericId(item.id) ? toId(item.id) : null;
    const code = resolveOptionalString(item.code, null);
    const name = resolveOptionalString(item.name, null);
    const defaultPayType =
      normalizePayType(item.defaultPayType, EMPLOYEE_PAY_TYPE.GENERAL) ??
      EMPLOYEE_PAY_TYPE.GENERAL;
    const sortOrder = toSortOrder(item.sortOrder, index + 1);

    if (!code && !name) continue;

    const data = {
      code: code ?? "",
      name: name ?? "",
      defaultPayType,
      sortOrder,
    };

    if (itemId) {
      updates.push(
        db.attrRole.updateMany({
          where: { id: itemId, orgId },
          data,
        })
      );
    } else {
      creates.push({
        orgId,
        ...data,
      });
    }
  }

  if (creates.length > 0) {
    await db.attrRole.createMany({ data: creates, skipDuplicates: true });
  }

  if (updates.length > 0) {
    await Promise.all(updates);
  }

  const roles = await db.attrRole.findMany({
    where: { orgId },
    orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
  });
  return roles.map(toAttrRoleResponse);
};

app.get("/health", (_req, res) => {
  res.json({
    ok: true,
    ready: startupLifecycleState === "ready",
    startupState: startupLifecycleState,
    capabilities: { warehouseManagement: true, documentNumberHistory: true },
  });
});

app.get("/ready", (_req, res) => {
  if (startupLifecycleState !== "ready") {
    return res.status(503).json({
      ok: false,
      ready: false,
      startupState: startupLifecycleState,
    });
  }
  return res.json({ ok: true, ready: true });
});

registerAccountingAlertRoutes(app,prisma,{requireOrgRole,actorId:getCurrentRequestActorEmployeeId,canAccess:hasRoleAccessPolicyFeature});
registerDashboardRecipientRoutes(app,prisma,{requireOrgRole,actorId:getCurrentRequestActorEmployeeId,canAccess:hasRoleAccessPolicyFeature});
registerDashboardWorkRequestRoutes(app,prisma,{requireOrgRole,actorId:getCurrentRequestActorEmployeeId,canAccess:hasRoleAccessPolicyFeature});
registerEmployeeFeedbackRoutes(app,prisma,{requireOrgRole,actorId:getCurrentRequestActorEmployeeId,canAccess:hasRoleAccessPolicyFeature,industryFeatures:companyIndustryMenuFeatures});
registerFeedbackAutomationRoutes(app,prisma,{requireOrgRole,actorId:getCurrentRequestActorEmployeeId,canAccess:hasRoleAccessPolicyFeature,industryFeatures:companyIndustryMenuFeatures});
registerTaskReportRoutes(app,prisma,{requireOrgRole,actorId:getCurrentRequestActorEmployeeId,canAccess:hasRoleAccessPolicyFeature,industryFeatures:companyIndustryMenuFeatures});
registerProductionExcessRoutes(app,prisma,{requireOrgRole,actorId:getCurrentRequestActorEmployeeId,canAccess:hasRoleAccessPolicyFeature,loadQuantities:loadStyleGenderQuantityMapForWorkOrderIds,targetForProcess:resolveStyleProcessRowApplicableQuantity});
registerOrderProductionControl(app,prisma,{requireOrgRole,actorId:getCurrentRequestActorEmployeeId,progress:buildAssignmentPlanProgressRows});
registerManagementTargetRoutes(app,prisma,{requireOrgRole,actorId:getCurrentRequestActorEmployeeId});
registerOrderShipmentRoutes(app,prisma,{requireOrgRole,actorId:getCurrentRequestActorEmployeeId,canAccess:hasRoleAccessPolicyFeature});
registerCompanyWorkspaceRoutes(app,prisma,{getEmail:getRequesterEmail,requireOrgRole});
registerBrandSewingRoutes(app,prisma,{requireOrgRole,loadPolicy:loadRoleAccessPolicySetting,loadProgress:(orgId:number,ids:any[])=>buildAssignmentPlanProgressRows(orgId,ids)});
registerEvidenceAttachmentRoutes(app,prisma,{requireOrgRole,canAccess:hasRoleAccessPolicyFeature,actorId:getCurrentRequestActorEmployeeId,expenseEvidenceSource:(orgId:number,context:any,input:any)=>expenseEvidenceSource(prisma,orgId,context,input)});
registerPersonalDocumentDraftRoutes(app,prisma,{requireOrgRole,canAccess:hasRoleAccessPolicyFeature,actorId:getCurrentRequestActorEmployeeId});
registerLocalAiRemarkRoutes(app,prisma,{requireSystemAdmin,requireOrgRole,canAccess:hasRoleAccessPolicyFeature,actorId:getCurrentRequestActorEmployeeId});
registerBankLedgerRoutes(app,prisma,{requireOrgRole,loadPolicy:loadRoleAccessPolicySetting});
app.get("/auth/context", async (req, res) => {
  const requesterEmail = getRequesterEmail(req);
  if (!requesterEmail || !requesterEmail.includes("@")) {
    return res.status(401).json({ ok: false, error: "authentication is required" });
  }
  const roleAccessPolicy = (await loadRoleAccessPolicySetting()).policy;

  const systemUser = await prisma.systemUser.findUnique({
    where: { email: requesterEmail },
    select: { systemRole: true },
  });
  if (systemUser?.systemRole === "SYSTEM_ADMIN" && !getRequestedOrgIdText(req)) {
    // SYSTEM is its own workspace, not an implicit membership of the first tenant.
    return res.json({
      email: requesterEmail,
      entryType: "SYSTEM",
      systemRole: systemUser.systemRole,
      orgId: null,
      orgName: null,
      orgType: null,
      orgRole: null,
      employeeName: null,
      subscription: null,
      accessPolicy: roleAccessPolicy,
      systemAdminContactEmail: getSystemAdminContactEmail(),
    });
  }

  const requestedOrgIdText = getRequestedOrgIdText(req);
  if (requestedOrgIdText) {
    if (!/^\d+$/.test(requestedOrgIdText)) return res.status(400).json({error:'COMPANY_INVALID_ID'});
    const company=await resolveCompanyWorkspace(prisma,requesterEmail,Number(requestedOrgIdText));
    const organization=await attachOrganizationSubscription(company.organization);
    return res.json({email:requesterEmail,entryType:'ORG',systemRole:'USER',orgId:organization.id,orgName:organization.name,orgType:organization.type,
      orgRole:company.orgRole,employeeName:company.employeeName,factoryId:company.factoryId,
      subscription:buildSubscriptionResponse(organization.subscription),accessPolicy:roleAccessPolicy,industryMenuFeatures:await companyIndustryMenuFeatures(prisma,organization.id,organization.type),systemAdminContactEmail:getSystemAdminContactEmail()});
  }

  const employee = await prisma.employee.findFirst({
    where: {
      email: requesterEmail,
      status: "ACTIVE",
    },
    include: { organization: true },
    orderBy: { id: "asc" },
  });
  if (!employee || !employee.organization) {
    const [pendingMembershipCount, latestRegistrationRequest] = await Promise.all([
      prisma.employee.count({
        where: {
          email: requesterEmail,
          status: "PENDING",
        },
      }),
      prisma.onboardingRequest.findFirst({
        where: {
          requesterEmail,
          status: "PENDING",
        },
        orderBy: { id: "desc" },
      }),
    ]);

    return res.json({
      email: requesterEmail,
      entryType: "ONBOARDING",
      systemRole: "USER",
      orgId: null,
      orgName: null,
      orgType: null,
      orgRole: null,
      employeeName: null,
      onboardingRequired: true,
      pendingMembershipCount,
      latestRegistrationRequest: latestRegistrationRequest
        ? toOnboardingRequestSummary(latestRegistrationRequest)
        : null,
      accessPolicy: roleAccessPolicy,
      systemAdminContactEmail: getSystemAdminContactEmail(),
    });
  }

  const organization = await attachOrganizationSubscription(employee.organization);
  res.json({
    email: requesterEmail,
    entryType: "ORG",
    systemRole: "USER",
    orgId: organization?.id ?? employee.organization.id,
    orgName: organization?.name ?? employee.organization.name ?? null,
    orgType: organization?.type ?? employee.organization.type ?? null,
    orgRole: employee.orgRole,
    factoryId: employee.factoryId ?? null,
    employeeName: employee.name ?? null,
    subscription: buildSubscriptionResponse(organization?.subscription),
    accessPolicy: roleAccessPolicy,
    industryMenuFeatures: await companyIndustryMenuFeatures(prisma,organization.id,organization.type),
    systemAdminContactEmail: getSystemAdminContactEmail(),
  });
});

app.get("/system/access-policy", async (req, res) => {
  if (!(await requireSystemAdmin(req, res))) return;
  return res.json(await loadRoleAccessPolicySetting());
});

app.put("/system/access-policy", async (req, res) => {
  const systemAdmin = await requireSystemAdmin(req, res);
  if (!systemAdmin) return;

  const policy = sanitizeRoleAccessPolicy(req.body?.policy ?? req.body);
  await ensureSystemSettingStorageReady();
  const saved = await prisma.systemSetting.upsert({
    where: { key: ROLE_ACCESS_POLICY_SETTING_KEY },
    create: {
      key: ROLE_ACCESS_POLICY_SETTING_KEY,
      value: serializeRoleAccessPolicy(policy) as Prisma.InputJsonValue,
      updatedBy: systemAdmin.requesterEmail,
    },
    update: {
      value: serializeRoleAccessPolicy(policy) as Prisma.InputJsonValue,
      updatedBy: systemAdmin.requesterEmail,
    },
    select: {
      value: true,
      updatedAt: true,
      updatedBy: true,
    },
  });

  return res.json({
    policy: serializeRoleAccessPolicy(sanitizeRoleAccessPolicy(saved.value)),
    stored: true,
    updatedAt: saved.updatedAt,
    updatedBy: saved.updatedBy,
  });
});

app.post("/onboarding/company-requests", async (req, res) => {
  let requesterEmail = "";
  try {
    requesterEmail = resolveOnboardingRequesterEmail(
      req,
      req.body?.requesterEmail ?? req.body?.email
    );
  } catch (error) {
    const status = getErrorStatus(error) ?? 400;
    const message = getErrorMessage(error, "failed to resolve requester email");
    return res.status(status).json({ ok: false, error: message });
  }
  if (!requesterEmail || !requesterEmail.includes("@")) {
    return res.status(401).json({ ok: false, error: "authentication is required" });
  }

  const organizationNameEn = resolveOptionalString(
    req.body?.organizationName ?? req.body?.organizationNameEn,
    null
  );
  if (
    !organizationNameEn ||
    organizationNameEn.length < ONBOARDING_COMPANY_NAME_MIN_LENGTH ||
    organizationNameEn.length > ONBOARDING_COMPANY_NAME_MAX_LENGTH
  ) {
    return res.status(400).json({
      ok: false,
      error: `organizationName must be ${ONBOARDING_COMPANY_NAME_MIN_LENGTH}-${ONBOARDING_COMPANY_NAME_MAX_LENGTH} chars`,
    });
  }

  const rawOrganizationType =
    req.body?.organizationType ?? req.body?.orgType ?? req.body?.industryType;
  const organizationType =
    rawOrganizationType === undefined || rawOrganizationType === null || rawOrganizationType === ""
      ? ORGANIZATION_TYPE_KEYS.MANUFACTURER
      : resolveOnboardingOrganizationType(rawOrganizationType);
  if (!organizationType) {
    return res.status(400).json({
      ok: false,
      error: `organizationType must be ${ORGANIZATION_TYPE_KEYS.MANUFACTURER} or ${ORGANIZATION_TYPE_KEYS.SERVICE}`,
    });
  }

  const country = resolveOnboardingCountry(req.body?.country ?? req.body?.countryCode);
  if (!country) {
    return res.status(400).json({ ok: false, error: "country must be KR or VN" });
  }

  const companyAddress = normalizeTextField(resolveOptionalString(
    req.body?.companyAddress ?? req.body?.address,
    null
  ),'address');
  if (!companyAddress || companyAddress.length > ONBOARDING_COMPANY_ADDRESS_MAX_LENGTH) {
    return res.status(400).json({
      ok: false,
      error: `companyAddress is required (max ${ONBOARDING_COMPANY_ADDRESS_MAX_LENGTH} chars)`,
    });
  }

  const businessNumber = normalizeOnboardingBusinessNumber(req.body?.businessNumber);
  if (!businessNumber) {
    return res.status(400).json({ ok: false, error: "businessNumber is required" });
  }
  if (!isValidOnboardingBusinessNumber(country, businessNumber)) {
    return res.status(400).json({
      ok: false,
      error:
        country === "KR"
          ? "invalid KR businessNumber format (10 digits or 3-2-5)"
          : "invalid VN businessNumber format (10 digits or 13 digits)",
    });
  }
  const businessNumberIdentity = getOnboardingBusinessNumberIdentity(businessNumber);

  const contactName = resolveOptionalString(
    req.body?.representativeName ?? req.body?.contactName,
    null
  );
  if (
    !contactName ||
    contactName.length > ONBOARDING_REPRESENTATIVE_NAME_MAX_LENGTH
  ) {
    return res.status(400).json({
      ok: false,
      error: `contactName is required (max ${ONBOARDING_REPRESENTATIVE_NAME_MAX_LENGTH} chars)`,
    });
  }

  const contactEmail = normalizeEmail(req.body?.representativeEmail ?? req.body?.contactEmail);
  if (!contactEmail || !contactEmail.includes("@")) {
    return res.status(400).json({ ok: false, error: "contactEmail is required" });
  }

  const contactPhone = resolveOptionalString(
    req.body?.representativeContact ?? req.body?.contactPhone,
    null
  );
  if (
    !contactPhone ||
    contactPhone.length > ONBOARDING_REPRESENTATIVE_CONTACT_MAX_LENGTH
  ) {
    return res.status(400).json({
      ok: false,
      error: `contactPhone is required (max ${ONBOARDING_REPRESENTATIVE_CONTACT_MAX_LENGTH} chars)`,
    });
  }

  companyDocumentContactUpdate({representative:contactName,address:companyAddress,phone:contactPhone,email:contactEmail},{});
  const hasActiveMembership = await prisma.employee.count({
    where: {
      email: requesterEmail,
      status: "ACTIVE",
    },
  });
  if (hasActiveMembership > 0) {
    return res.status(409).json({
      ok: false,
      error: "active org membership already exists",
    });
  }

  const existingPendingRequest = await prisma.onboardingRequest.findFirst({
    where: {
      requesterEmail,
      status: "PENDING",
      requestType: "REGISTER_ORG",
    },
    orderBy: { id: "desc" },
  });

  const [existingOrganization, duplicatePendingRequest] = await Promise.all([
    findOrganizationByBusinessNumberIdentity(businessNumberIdentity),
    findPendingOnboardingRequestByBusinessNumberIdentity(
      businessNumberIdentity,
      existingPendingRequest?.id
        ? { excludeRequestId: existingPendingRequest.id }
        : {}
    ),
  ]);

  if (existingOrganization) {
    return res.status(409).json({
      ok: false,
      error: "organization already exists for this businessNumber",
    });
  }

  if (duplicatePendingRequest) {
    return res.status(409).json({
      ok: false,
      error: "pending company request already exists for this businessNumber",
    });
  }

  const savedRequest = existingPendingRequest
    ? await prisma.onboardingRequest.update({
        where: { id: existingPendingRequest.id },
        data: {
          organizationNameEn,
          organizationType,
          country,
          companyAddress,
          businessNumber,
          contactName,
          contactEmail,
          contactPhone,
        },
      })
    : await prisma.onboardingRequest.create({
        data: {
          requesterEmail,
          requestType: "REGISTER_ORG",
          organizationNameEn,
          organizationType,
          country,
          companyAddress,
          businessNumber,
          contactName,
          contactEmail,
          contactPhone,
          status: "PENDING",
        },
      });

  return res.status(existingPendingRequest ? 200 : 201).json({
    ok: true,
    request: toOnboardingRequestSummary(savedRequest),
  });
});

app.get("/system/onboarding-requests", async (req, res) => {
  if (!(await requireSystemAdmin(req, res))) return;

  if (req.query.countOnly === "1") {
    return res.json({ total: await prisma.onboardingRequest.count({ where: { status: "PENDING" } }) });
  }
  const pendingCompanyRequests = await prisma.onboardingRequest.findMany({
    where: { status: "PENDING" },
    include: {
      organization: {
        select: {
          id: true,
          name: true,
          type: true,
        },
      },
    },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
  });

  return res.json({
    pendingMembershipRequests: [],
    pendingCompanyRequests: pendingCompanyRequests.map(toOnboardingRequestSummary),
  });
});

app.patch("/system/company-requests/:id/approve", async (req, res) => {
  const systemAdmin = await requireSystemAdmin(req, res);
  if (!systemAdmin) return;

  const id = Number(req.params.id);
  if (!Number.isFinite(id)) {
    return res.status(400).json({ ok: false, error: "invalid id" });
  }

  const companyRequest = await prisma.onboardingRequest.findUnique({
    where: { id },
  });
  if (!companyRequest) {
    return res.status(404).json({ ok: false, error: "request not found" });
  }
  if (companyRequest.status !== "PENDING") {
    return res.status(409).json({ ok: false, error: "request is not pending" });
  }

  const rawSubscriptionStatus = req.body?.subscriptionStatus ?? req.body?.status;
  const normalizedSubscriptionStatus =
    rawSubscriptionStatus === undefined
      ? undefined
      : resolveSubscriptionStatus(rawSubscriptionStatus);
  if (rawSubscriptionStatus !== undefined && !normalizedSubscriptionStatus) {
    return res.status(400).json({ ok: false, error: "invalid subscription status" });
  }

  const normalizedServiceContactEmail = normalizeEmail(
    req.body?.serviceContactEmail ?? req.body?.membershipEmail
  );
  const normalizedBillingEmail = normalizeEmail(req.body?.billingEmail);
  const subscriptionPayload: Record<string, unknown> = {};
  subscriptionPayload.subscriptionStatus =
    normalizedSubscriptionStatus ?? "TRIAL";
  if (normalizedSubscriptionStatus === "ACTIVE") {
    subscriptionPayload.serviceContactEmail =
      normalizedServiceContactEmail || companyRequest.contactEmail;
    subscriptionPayload.billingEmail =
      normalizedBillingEmail || companyRequest.contactEmail;
    subscriptionPayload.activeEndsAt = req.body?.activeEndsAt ?? null;
  } else {
    if (normalizedServiceContactEmail) {
      subscriptionPayload.serviceContactEmail = normalizedServiceContactEmail;
    }
    if (normalizedBillingEmail) {
      subscriptionPayload.billingEmail = normalizedBillingEmail;
    }
  }

  const now = new Date();
  const businessNumberIdentity = getOnboardingBusinessNumberIdentity(
    companyRequest.businessNumber
  );
  const existingOrganization = await findOrganizationByBusinessNumberIdentity(
    businessNumberIdentity
  );
  if (existingOrganization) {
    return res.status(409).json({
      ok: false,
      error: "organization already exists for this businessNumber",
    });
  }

  if(companyRequest.organizationType&&!resolveOnboardingOrganizationType(companyRequest.organizationType))return res.status(400).json({ok:false,error:"invalid organization type"});
  const organizationType =
    resolveOnboardingOrganizationType(companyRequest.organizationType) ??
    ORGANIZATION_TYPE_KEYS.MANUFACTURER;
  // 2026-08-20 fail-closed check: onboarding approval creates a real tenant
  // (Organization + Employee login). resolveOnboardingOrganizationType can
  // only resolve MANUFACTURER/SERVICE, but this stays an explicit
  // assertion so a future change there can never silently create an
  // Employee login under a vendor-type Organization (PROCESS_OUTSOURCING/
  // MATERIAL_SUPPLIER, merged from BusinessPartner - see AGENTS.md).
  if (organizationType !== "MANUFACTURER" && organizationType !== "SERVICE") {
    return res.status(400).json({ ok: false, error: "invalid organization type" });
  }
  const organizationCountry = resolveOnboardingCountry(companyRequest.country);
  const organization = await prisma.organization.create({
    data: {
      name: companyRequest.organizationNameEn,
      businessNumber: companyRequest.businessNumber,
      representative: normalizeTextField(companyRequest.contactName,'representative') || null,
      address: normalizeTextField(companyRequest.companyAddress,'address') || null,
      country: organizationCountry ?? null,
      email: companyRequest.contactEmail,
      phone: companyRequest.contactPhone,
      type: organizationType,
    },
  });

  await applySubscriptionPayload(organization, subscriptionPayload);
  const organizationWithSubscription = await attachOrganizationSubscription(organization);

  const approvedEmployee = await prisma.$transaction(async (tx) => {
    const approvedEmployee = await tx.employee.upsert({
      where: {
        orgId_email: {
          orgId: organization.id,
          email: companyRequest.requesterEmail,
        },
      },
      update: {
        orgRole: "ADMIN",
        status: "ACTIVE",
        requestedAt: now,
        requestedName: companyRequest.contactName || null,
        approvedAt: now,
        approvedBy: systemAdmin.requesterEmail,
        name: companyRequest.contactName || null,
        phone: companyRequest.contactPhone || null,
        joinedAt: now,
        leftAt: null,
      },
      create: {
        orgId: organization.id,
        email: companyRequest.requesterEmail,
        orgRole: "ADMIN",
        status: "ACTIVE",
        requestedAt: now,
        requestedName: companyRequest.contactName || null,
        approvedAt: now,
        approvedBy: systemAdmin.requesterEmail,
        name: companyRequest.contactName || null,
        phone: companyRequest.contactPhone || null,
        joinedAt: now,
        leftAt: null,
      },
    });
    return approvedEmployee;
  });

  const updatedRequest = await prisma.onboardingRequest.update({
    where: { id: companyRequest.id },
    data: {
      status: "APPROVED",
      approvedAt: now,
      approvedBy: systemAdmin.requesterEmail,
      rejectedAt: null,
      rejectedBy: null,
      rejectionReason: null,
      organizationId: organization.id,
    },
    include: {
      organization: {
        select: {
          id: true,
          name: true,
          type: true,
        },
      },
    },
  });

  return res.json({
    ok: true,
    request: toOnboardingRequestSummary(updatedRequest),
    organization: toOrganizationResponse(organizationWithSubscription),
    membership: {
      id: approvedEmployee.id,
      orgId: approvedEmployee.orgId,
      email: approvedEmployee.email,
      role: approvedEmployee.orgRole,
      status: approvedEmployee.status,
      requestedAt: approvedEmployee.requestedAt,
      requestedName: approvedEmployee.requestedName,
      approvedAt: approvedEmployee.approvedAt,
      approvedBy: approvedEmployee.approvedBy,
    },
  });
});

app.patch("/system/company-requests/:id/reject", async (req, res) => {
  const systemAdmin = await requireSystemAdmin(req, res);
  if (!systemAdmin) return;

  const id = Number(req.params.id);
  if (!Number.isFinite(id)) {
    return res.status(400).json({ ok: false, error: "invalid id" });
  }

  const companyRequest = await prisma.onboardingRequest.findUnique({
    where: { id },
  });
  if (!companyRequest) {
    return res.status(404).json({ ok: false, error: "request not found" });
  }
  if (companyRequest.status !== "PENDING") {
    return res.status(409).json({ ok: false, error: "request is not pending" });
  }

  const rejectionReason = resolveOptionalString(req.body?.reason, null);
  const now = new Date();
  const updatedRequest = await prisma.onboardingRequest.update({
    where: { id: companyRequest.id },
    data: {
      status: "REJECTED",
      rejectedAt: now,
      rejectedBy: systemAdmin.requesterEmail,
      rejectionReason,
      approvedAt: null,
      approvedBy: null,
      organizationId: null,
    },
  });

  return res.json({
    ok: true,
    request: toOnboardingRequestSummary(updatedRequest),
  });
});

app.use(
  createOrganizationRouter({
    applySubscriptionPayload,
    toOrganizationResponse,
  })
);

app.use(
  createOrgMembershipRouter({
    hasOrgFeatureAccess: hasRoleAccessPolicyFeature,
    isManufacturerOrg: supportsWorkplaces,
    resolveDefaultEmployeeRoleId,
    resolveEmployeeStoredPayType,
    resolveRole,
    resolveStatus,
  })
);

app.use(
  createEmployeeRouter({
    hasOrgFeatureAccess: hasRoleAccessPolicyFeature,
    isManufacturerOrg: supportsWorkplaces,
    resolveDefaultEmployeeRoleId,
    resolveEmployeeStoredPayType,
  })
);

app.use(
  createFactoryRouter({
    isManufacturerOrg,
  })
);


app.get("/factory-workers", async (req, res) => {
  const organization = await getOrganizationByQuery(req);
  if (!organization) return res.status(404).json({ ok: false, error: "organization not found" });
  const factoryId = toPositiveIntOrNull(req.query.factoryId);
  if (req.query.factoryId !== undefined && !factoryId) return res.status(400).json({ ok: false, error: "invalid factoryId" });
  const dateKey = req.query.workDate === undefined ? toDateKeyInTimeZone(new Date(), BUSINESS_TIME_ZONE) : normalizeDateKey(req.query.workDate);
  const range = buildWorkDateRange(dateKey);
  if (!range) return res.status(400).json({ ok: false, error: "invalid workDate" });
  const factories = await prisma.factory.findMany({ where: { orgId: organization.id, ...(factoryId ? { id: factoryId } : {}) }, select: { id: true }, orderBy: { id: "asc" } });
  if (factoryId && factories.length === 0) return res.status(404).json({ ok: false, error: "factory not found" });
  const employees = await prisma.employee.findMany({ where: {
    orgId: organization.id, factoryId: { in: factories.map(factory => factory.id) }, orgRole: "WORKER",
    role: { code: "WORKER_SEWING" }, status: { in: ["ACTIVE", "SUSPENDED", "TERMINATED"] },
    AND: [{ OR: [{ joinedAt: null }, { joinedAt: { lte: range.endAt } }] }, { OR: [{ leftAt: null }, { leftAt: { gte: range.startAt } }] }],
  }, select: { id: true, factoryId: true, name: true, email: true }, orderBy: { id: "asc" } });
  if (req.query.summary === "1" || req.query.summary === "true") {
    const counts = new Map<number, number>();
    employees.forEach(employee => { if (employee.factoryId) counts.set(employee.factoryId, (counts.get(employee.factoryId) || 0) + 1); });
    return res.json(factories.map(factory => ({ factoryId: factory.id, workerCount: counts.get(factory.id) || 0 })));
  }
  return res.json(employees);
});
app.get("/assignment-plans", async (req, res) => {
  const organization = await getOrganizationByQuery(req);
  if (!organization) {
    return res.status(404).json({ ok: false, error: "organization not found" });
  }

  const factoryId = toPositiveIntOrNull(req.query.factoryId);
  if (!factoryId) return res.status(400).json({ ok: false, error: "factoryId is required" });
  const factory = await prisma.factory.findFirst({ where: { id: factoryId, orgId: organization.id }, select: { id: true } });
  if (!factory) return res.status(404).json({ ok: false, error: "factory not found" });
  const assignmentPlanFactoryScopeFilter = factoryId;
  let plans = await findAssignmentPlansWithSelectFallback({
    where: {
      orgId: organization.id,
      factoryId: assignmentPlanFactoryScopeFilter,
    },
    orderBy: [{ factoryId: "asc" }, { startIndex: "asc" }, { id: "asc" }],
    selectAttempts: [ASSIGNMENT_PLAN_SELECT_WITH_CLOSE, ASSIGNMENT_PLAN_SELECT_CORE, ASSIGNMENT_PLAN_SELECT_WITH_CLOSE_LEGACY, ASSIGNMENT_PLAN_SELECT_LEGACY],
    context: "GET /assignment-plans",
  });
  plans = await annotateAssignmentPlanRowsWithPayrollLocks(organization.id, plans);

  const stateByExternalId = new Map<string, any>();

  res.json(
    plans.map((plan) => {
      const cardId =
        resolveOptionalString(plan.cardId, null) ??
        resolveOptionalString(plan.originOrderId, null) ??
        null;
      const stateAssignment =
        stateByExternalId.get(resolveOptionalString(plan.externalId, null) || "") || null;
      const snapshotSchedule = resolveNormalizedAssignmentCtSnapshot(plan)?.schedule || null;
      const startDateKey =
        normalizeDateKey(stateAssignment?.startDateKey) ||
        normalizeDateKey(snapshotSchedule?.startDateKey) ||
        normalizeDateKey(resolveAssignmentStartDateKey(stateAssignment));
      const endDateKey =
        normalizeDateKey(stateAssignment?.endDateKey) ||
        normalizeDateKey(snapshotSchedule?.endDateKey) ||
        (startDateKey
          ? shiftDateKeyByDaysForAssignmentSchedule(
              startDateKey,
              Math.max(0, toSignedInt(plan.endIndex, plan.startIndex) - toSignedInt(plan.startIndex, 0))
            )
          : null);
      const finalQuantity = toOptionalNonNegativeInt(plan?.finalQuantity, null);
      const closedQty = resolveAssignmentPlanClosedQty(plan);
      const completedAt = resolveAssignmentPlanClosedAt(plan);
      const isCompleted = plan?.isCompleted === true;
      const qcPassedTotal = resolveAssignmentPlanQcPassedTotal(plan);
      const latestQcDate = resolveAssignmentPlanLatestQcDate(plan);
      const closeMode =
        resolveOptionalString(plan?.closeMode, null) ??
        resolveAssignmentPlanCloseMode({
          closedQty,
          targetQty: resolveAssignmentQuantity(plan),
        });
      const closeBasis = resolveAssignmentPlanCloseBasis(plan);
      // Phase C (AssignmentCard/AssignmentPlan FK+join redesign): response
      // values come from AssignmentPlan's real FK joins, not cardId/payload
      // lookups.
      return {
        dbId: plan.id,
        id: plan.externalId,
        factoryId: String(plan.factoryId),

        cardId,
        workOrderId: toPositiveIntOrNull(plan?.workOrderId),
        styleId: toPositiveIntOrNull(plan?.style?.id),
        styleCode: resolveOptionalString(plan?.style?.code, null) ?? "",
        orderNo: resolveOptionalString(plan?.workOrder?.orderNumber, null) ?? "",
        label: resolveOptionalString(plan?.style?.name, null) ?? "",
        customer: resolveOptionalString(plan?.buyerOrg?.name, null) ?? "",
        customerNameKo: resolveOptionalString(plan?.buyerOrg?.nameKo, null) ?? "",
        customerNameVi: resolveOptionalString(plan?.buyerOrg?.nameVi, null) ?? "",
        // colorId/colorName/color dropped in Phase D - see the comment in
        // toAssignmentPlanResponse.
        colorId: null,
        colorName: "",
        color: "",
        quantity: resolveAssignmentQuantity(plan),
        ctTotalSeconds: resolveAssignmentCtTotalSeconds(plan),
        assignmentCtSnapshot: resolveNormalizedAssignmentCtSnapshot(plan),
        ctUpdatedBy:
          resolveNormalizedAssignmentCtSnapshot(plan)?.updatedBy ?? "",
        ctUpdatedAt:
          resolveNormalizedAssignmentCtSnapshot(plan)?.updatedAt ?? null,
        startIndex: plan.startIndex,
        endIndex: plan.endIndex,
        startDateKey,
        endDateKey,
        isCompleted,
        finalQuantity,
        qcPassedTotal,
        latestQcDate,
        closedQty,
        completedAt,
        closedAt: completedAt,
        closedBy: resolveOptionalString(plan?.closedBy, null),
        closeMode,
        closeBasis,
      };
    })
  );
});
const AUTO_WORKLOG_COMPLETED_BY = "system:auto-worklog";

const resolveAssignmentPlanStyleQueryValues = (plan: any): string[] => {
  const styleId = toPositiveIntOrNull(plan?.styleId) ?? toPositiveIntOrNull(plan?.style?.id);
  return Array.from(
    new Set(
      [
        styleId !== null ? String(styleId) : null,
        plan?.style?.code,
        plan?.style?.name,
      ]
        .map((value) => resolveOptionalString(value, null))
        .filter((value): value is string => Boolean(value))
    )
  );
};

const buildAssignmentStSnapshot = ({
  styleProcessRows,
  assignmentQuantity,
  bucketQuantity,
  quantityBucketEntryId,
  quantityBucketSetVersionId,
  actor,
  genderQuantities = null,
}: {
  styleProcessRows: any[];
  assignmentQuantity: number;
  bucketQuantity: number;
  quantityBucketEntryId: number;
  quantityBucketSetVersionId: number;
  actor: string;
  genderQuantities?: StyleProcessGenderQuantities | null;
}) => {
  if (!Number.isInteger(quantityBucketSetVersionId) || quantityBucketSetVersionId <= 0) {
    throw createHttpError(409, "style time bucket version is required");
  }
  if (!Number.isInteger(quantityBucketEntryId) || quantityBucketEntryId <= 0) {
    throw createHttpError(409, "style time bucket entry is required");
  }
  const processes = ensureArray(styleProcessRows).map((row) => {
    const styleProcessId = toPositiveIntOrNull(row?.id);
    const standard = resolveStyleProcessBucketStandardByEntryId(
      row,
      quantityBucketEntryId,
      quantityBucketSetVersionId
    );
    const canonicalBucketQuantity = toPositiveIntOrNull(
      standard?.quantityBucketEntry?.bucketQuantity
    );
    if (canonicalBucketQuantity !== bucketQuantity) {
      throw createHttpError(
        409,
        `ST snapshot bucket identity mismatch: entry=${quantityBucketEntryId} expected=${bucketQuantity} actual=${canonicalBucketQuantity ?? "-"}`
      );
    }
    const stSeconds = toOptionalProcessSeconds(standard?.bucketStSeconds);
    if (styleProcessId === null || stSeconds === null || stSeconds <= 0) {
      throw createHttpError(
        409,
        `ST snapshot cannot be created: styleProcessId=${row?.id ?? "-"} bucket=${bucketQuantity}`
      );
    }
    return {
      styleProcessId,
      processCode: resolveOptionalString(row?.processCode, null),
      processName: resolveOptionalString(row?.processName, null),
      bucketQuantity,
      stSeconds,
      stSource: standard?.setBy ?? null,
      genderScope: normalizeProcessGenderScope(row?.genderScope),
      applicableQuantity: genderQuantities
        ? resolveStyleProcessRowApplicableQuantity(row, genderQuantities)
        : assignmentQuantity,
    };
  });
  if (processes.length === 0) {
    throw createHttpError(409, "ST snapshot cannot be created without style processes");
  }
  return {
    version: 1,
    quantityBucketSetVersionId,
    quantityBucketEntryId,
    bucketQuantity,
    assignmentQuantity: toPositiveInt(assignmentQuantity, 1),
    snapshotAt: new Date().toISOString(),
    snapshotBy: actor,
    processes,
  };
};

const parseFactoryIdsForFactoryMonthCapacity = (input: any): number[] =>
  Array.from(
    new Set(
      (resolveOptionalString(input, "") || "")
        .split(",")
        .map((item) => toPositiveIntOrNull(item.trim()))
        .filter((value): value is number => value !== null)
    )
  );


const resolveAutoWorklogCompletionDate = (row: any) => {
  const preferredDateKey =
    normalizeDateKey(row?.actualProducedCompletedAt) ||
    normalizeDateKey(row?.lastWorkDate) ||
    normalizeDateKey(row?.candidateEndDate) ||
    normalizeDateKey(row?.renderEndDate) ||
    normalizeDateKey(row?.forecastCompletedAt) ||
    null;
  return (
    toDateValueFromDateKeyForAssignmentSchedule(preferredDateKey) ||
    toOptionalDateValue(row?.productionCompletedAt, null) ||
    null
  );
};

const persistAssignmentPlanProgressSnapshot = async ({
  orgId,
  assignmentPlanIds = [],
  externalIds = [],
}: {
  orgId: number;
  assignmentPlanIds?: any;
  externalIds?: any;
}): Promise<{ updatedPlanCount: number }> => {
  const normalizedPlanIds = normalizePlanIdList(assignmentPlanIds);
  const normalizedExternalIds = Array.from(
    new Set(
      ensureArray(externalIds)
        .map((value) => resolveOptionalString(value, null))
        .filter((value): value is string => Boolean(value))
    )
  );

  if (normalizedPlanIds.length === 0 && normalizedExternalIds.length === 0) {
    return { updatedPlanCount: 0 };
  }

  const targetPlans = await prisma.assignmentPlan.findMany({
    where: {
      orgId,
      isCompleted: false,
      OR: [
        ...(normalizedPlanIds.length > 0 ? [{ id: { in: normalizedPlanIds } }] : []),
        ...(normalizedExternalIds.length > 0
          ? [{ externalId: { in: normalizedExternalIds } }]
          : []),
      ],
    },
    select: {
      id: true,
      externalId: true,
      assignmentQuantity: true,
      isCompleted: true,
      finalQuantity: true,
      closedQty: true,
      closedAt: true,
      closedBy: true,
      closeMode: true,
      closeBasis: true,
      scheduleStatus: true,
      completedAt: true,
      productionCompletedAt: true,
      candidateEndDate: true,
      renderEndDate: true,
    },
  });
  if (targetPlans.length === 0) {
    return { updatedPlanCount: 0 };
  }

  const targetExternalIds = Array.from(
    new Set(
      targetPlans
        .map((plan) => resolveOptionalString(plan?.externalId, null))
        .filter((value): value is string => Boolean(value))
    )
  );
  if (targetExternalIds.length === 0) {
    return { updatedPlanCount: 0 };
  }

  const progressRows = await buildAssignmentPlanProgressRows(orgId, targetExternalIds);
  const rowByExternalId = progressRows.reduce((map, row) => {
    const externalId = resolveOptionalString(row?.id, null);
    if (!externalId || map.has(externalId)) return map;
    map.set(externalId, row);
    return map;
  }, new Map<string, any>());
  const updates = targetPlans
    .map((plan) => {
      const row = rowByExternalId.get(plan.externalId);
      if (!row) return null;
      const resolvedProducedQuantity = plan.isCompleted && plan.closeBasis === "MANUAL" && plan.closedQty != null ? plan.closedQty : Math.max(
        0,
        Math.round(Number(row?.producedQuantity ?? 0) || 0)
      );
      const nextStatus =
        resolveOptionalString(row?.scheduleStatus, null) ?? ASSIGNMENT_STATUS_IN_PROGRESS;
      const currentCompletionDate = toOptionalDateValue(
        plan?.productionCompletedAt,
        resolveAssignmentPlanClosedAtValue(plan)
      );
      const shouldAutoComplete =
        nextStatus === ASSIGNMENT_STATUS_PRODUCTION_COMPLETED;
      const completionDate =
        currentCompletionDate || resolveAutoWorklogCompletionDate(row);
      const actualProducedCompletedAt = toDateValueFromDateKeyForAssignmentSchedule(
        row?.actualProducedCompletedAt
      );
      const forecastCompletedAt = toDateValueFromDateKeyForAssignmentSchedule(
        row?.forecastCompletedAt
      );
      const candidateEndDate = toDateValueFromDateKeyForAssignmentSchedule(row?.candidateEndDate);
      const renderEndDate = toDateValueFromDateKeyForAssignmentSchedule(row?.renderEndDate);
      const resolvedPlannedQuantity =
        toOptionalNonNegativeInt(plan?.assignmentQuantity, null) ??
        toOptionalNonNegativeInt(row?.plannedQuantity, null);
      const nextCloseMode = shouldAutoComplete
        ? resolveAssignmentPlanCloseMode({
            closedQty: resolvedProducedQuantity,
            targetQty: resolvedPlannedQuantity,
          }) ?? null
        : null;

      const data: Prisma.AssignmentPlanUncheckedUpdateInput = {
        actualProducedCompletedAt,
        candidateEndDate,
        renderEndDate,
        forecastCompletedAt,
        forecastBasis: resolveOptionalString(row?.forecastBasis, null),
        confidence: resolveOptionalString(row?.confidence, null),
        scheduleStatus: nextStatus,
        updatedAt: new Date(),
      };

      data.isCompleted = shouldAutoComplete;
      if (shouldAutoComplete && completionDate) {
        data.productionCompletedAt = completionDate;
        data.completedAt = completionDate;
        data.finalQuantity = resolvedProducedQuantity;
        data.closedQty = resolvedProducedQuantity;
        data.closedAt = completionDate;
        data.closedBy = resolveOptionalString(plan?.closedBy, null) || AUTO_WORKLOG_COMPLETED_BY;
        data.closeMode = nextCloseMode;
        if (plan?.closeBasis == null) {
          data.closeBasis = null;
        }
      }

      return {
        id: plan.id,
        data,
      };
    })
    .filter((row): row is { id: number; data: Prisma.AssignmentPlanUncheckedUpdateInput } =>
      Boolean(row)
    );

  if (updates.length === 0) {
    return { updatedPlanCount: 0 };
  }

  const updateResults = await prisma.$transaction(
    updates.map((update) =>
      prisma.assignmentPlan.updateMany({
        where: { id: update.id, isCompleted: false },
        data: update.data,
      })
    )
  );
  const updatedPlanCount = updateResults.reduce(
    (sum, result) => sum + Math.max(0, Math.round(Number(result?.count ?? 0))),
    0
  );

  return { updatedPlanCount };
};

const resolveAssignmentPlanProducedQuantity = async ({
  orgId,
  planId,
  baselineQuantity = null,
}: {
  orgId: number;
  planId: number;
  baselineQuantity?: number | null;
}): Promise<number> => {
  const normalizedPlanId = toPositiveIntOrNull(planId);
  if (normalizedPlanId === null) return 0;

  const plans = await findAssignmentPlansWithSelectFallback({
    where: { orgId, id: normalizedPlanId },
    orderBy: [{ id: "asc" }],
    selectAttempts: [
      ASSIGNMENT_PLAN_SELECT_WITH_SCHEDULE_REALIZATION,
      ASSIGNMENT_PLAN_SELECT_WITH_CLOSE,
      ASSIGNMENT_PLAN_SELECT_CORE,
      ASSIGNMENT_PLAN_SELECT_WITH_CLOSE_LEGACY,
      ASSIGNMENT_PLAN_SELECT_LEGACY,
    ],
    context: "resolveAssignmentPlanProducedQuantity",
  });
  const plan = ensureArray(plans)[0];
  if (!plan) return 0;

  const stateAssignmentsByExternalId = new Map<string, any>();

  const workRows = await loadAssignmentPlanProgressWorkRows({
    orgId,
    plans: [plan],
    stateAssignmentsByExternalId,
    context: "resolveAssignmentPlanProducedQuantity",
  });
  const processTotalsByKey = new Map<string, number>();
  let skippedWorkRecordWithoutStyleProcessId = 0;
  workRows.forEach((record) => {
    const matchedPlanId = toPositiveIntOrNull(record?.assignmentPlanId);
    if (matchedPlanId !== normalizedPlanId) return;
    const quantity = Math.max(0, Math.round(Number(record?.quantity ?? 0)));
    if (quantity <= 0) return;
    const processKey = resolveWorkRecordProcessBucketKeyForAssignmentSchedule(record);
    if (!processKey) {
      skippedWorkRecordWithoutStyleProcessId += 1;
      return;
    }
    processTotalsByKey.set(
      processKey,
      (processTotalsByKey.get(processKey) || 0) + quantity
    );
  });
  if (skippedWorkRecordWithoutStyleProcessId > 0) {
    console.warn(
      `[assignment-produced-quantity] orgId=${orgId} assignmentPlanId=${normalizedPlanId} skipped ${skippedWorkRecordWithoutStyleProcessId} work records without WorkRecord.styleProcessId`
    );
  }

  const processKeyGroups = resolveAssignmentPlanRequiredProcessGroups(plan);
  return resolveProducedQtyFromProcessKeyTotals({
    processTotalsByKey,
    processKeyGroups,
    applicableQuantityByKey: resolveAssignmentPlanRequiredProcessApplicableQuantities(plan),
    plannedQuantity: resolveAssignmentQuantity(plan),
  });
};

const buildAssignmentPlanCloseResponse = (plan: any) => {
  const quantity = resolveAssignmentQuantity(plan);
  const finalQuantity = toOptionalNonNegativeInt(plan?.finalQuantity, null);
  const qcPassedTotal = resolveAssignmentPlanQcPassedTotal(plan);
  const latestQcDate = resolveAssignmentPlanLatestQcDate(plan);
  const closedQty = resolveAssignmentPlanClosedQty(plan);
  const completedAt = resolveAssignmentPlanClosedAt(plan);
  const productionCompletedAtDate = toOptionalDateValue(
    plan?.productionCompletedAt,
    null
  );
  const productionCompletedAt =
    toIsoDateStringOrNull(productionCompletedAtDate?.toISOString?.() || null) ||
    completedAt;
  const isCompleted = plan?.isCompleted === true;
  const closeMode =
    resolveOptionalString(plan?.closeMode, null) ??
    resolveAssignmentPlanCloseMode({
      closedQty,
      targetQty: quantity,
    });
  const closeBasis = resolveAssignmentPlanCloseBasis(plan);
  const persistedScheduleStatus =
    resolveOptionalString(plan?.scheduleStatus, null) ??
    (isCompleted
      ? ASSIGNMENT_STATUS_PRODUCTION_COMPLETED
      : productionCompletedAt
        ? ASSIGNMENT_STATUS_PRODUCTION_COMPLETED
        : ASSIGNMENT_STATUS_IN_PROGRESS);

  return {
    id: plan?.externalId,
    dbId: plan?.id ?? null,
    factoryId: String(plan?.factoryId ?? ""),
    orderNo: resolveOptionalString(plan?.workOrder?.orderNumber, null) ?? "",
    label: resolveOptionalString(plan?.style?.name, null) ?? "",
    // colorName dropped in Phase D - see the comment in toAssignmentPlanResponse.
    colorName: "",
    quantity,
    isCompleted,
    finalQuantity,
    completionReason: resolveOptionalString(plan?.completionReason, null),
    completionAdjustmentHistory: ensureArray(plan?.completionAdjustmentHistory).filter((entry:any)=>entry?.source!=="ORDER_ADMIN"),
    atTrainingExcluded: plan?.atTrainingExcluded === true,
    atTrainingExclusionReason: resolveOptionalString(plan?.atTrainingExclusionReason, null),
    qcPassedTotal,
    latestQcDate,
    completedAt,
    productionCompletedAt,
    scheduleStatus: persistedScheduleStatus,
    closedQty,
    productionConfirmedQty: closedQty,
    closedAt: completedAt,
    closedBy: resolveOptionalString(plan?.closedBy, null),
    closeMode,
    closeBasis,
  };
};


app.get("/assignment-plan-progress", async (req, res) => {
  try {
    const organization = await getOrganizationByQuery(req);
    if (!organization) {
      return res.status(404).json({ ok: false, error: "organization not found" });
    }

    const idsQuery = resolveOptionalString(req.query.ids, "") || "";
    const externalIds = idsQuery
      .split(",")
      .map((item) => item.trim())
      .filter(Boolean);

    const rows = await buildAssignmentPlanProgressRows(organization.id, externalIds);
    res.json(rows);
  } catch (error) {
    console.error("[assignment-plan-progress] request failed", {
      orgId: req.query?.orgId ?? null,
      ids: resolveOptionalString(req.query?.ids, "") || "",
      message: getErrorMessage(error, "unknown assignment-plan-progress error"),
      code: getErrorCode(error),
    });
    throw error;
  }
});

app.get("/assignment-plans/:id/quantity-review", async (req, res) => {
  const organization = await getOrganizationByQuery(req);
  if (!organization) {
    return res.status(404).json({ ok: false, error: "organization not found" });
  }

  const assignmentId = resolveOptionalString(req.params.id, null);
  if (!assignmentId) {
    return res.status(400).json({ ok: false, error: "invalid assignment id" });
  }

  const rows = await buildAssignmentPlanProgressRows(
    organization.id,
    [assignmentId],
    { includeQuantityReviewDetails: true }
  );
  const row = rows[0] || null;
  if (!row) {
    return res.status(404).json({ ok: false, error: "assignment plan not found" });
  }

  res.json({
    id: row.id,
    scheduleStatus: row.scheduleStatus,
    ...(row.quantityReview || {}),
  });
});

app.get("/factory-month-capacity", async (req, res) => {
  try {
    const organization = await getOrganizationByQuery(req);
    if (!organization) {
      return res.status(404).json({ ok: false, error: "organization not found" });
    }

    const todayMonthKey = todayDateKey().slice(0, 7);
    const monthFrom =
      normalizeMonthKey(req.query.monthFrom) ||
      normalizeMonthKey(req.query.monthKey) ||
      todayMonthKey;
    const monthTo =
      normalizeMonthKey(req.query.monthTo) || monthFrom;
    if (!monthFrom || !monthTo || monthFrom > monthTo) {
      return res.status(400).json({
        ok: false,
        error: "invalid month range",
      });
    }

    const monthKeys = buildMonthKeyRangeForFactoryMonthCapacity(monthFrom, monthTo);
    if (monthKeys.length === 0) {
      return res.status(400).json({
        ok: false,
        error: "month range exceeds supported span",
      });
    }

    const period = await loadManagementPeriod(prisma,organization.id);
    assertManagedDate(monthFrom,period.startDate,true); assertManagedDate(monthTo,period.startDate,true);
    const factoryIds = parseFactoryIdsForFactoryMonthCapacity(req.query.factoryIds);
    if (factoryIds.length === 1) {
      const scoped = await loadManagementPeriod(prisma,organization.id,factoryIds[0]);
      assertManagedDate(monthFrom,scoped.startDate,true); assertManagedDate(monthTo,scoped.startDate,true);
    }
    const debugMode = resolveOptionalString(req.query.debug, null);
    const includeActualOutputDebug =
      debugMode === "actual-output" || debugMode === "1" || debugMode === "true";
    const payload = await buildFactoryMonthCapacityRows({
      organization,
      orgId: organization.id,
      monthFrom,
      monthTo,
      factoryIds,
      includeActualOutputDebug,
    });
    payload.rows = payload.rows.filter((row: any) => row.monthKey >= (period.factories.find(factory => factory.id === row.factoryId)?.startDate || period.startDate).slice(0,7));
    res.json(payload);
  } catch (error) {
    console.error("[factory-month-capacity] request failed", {
      orgId: req.query?.orgId ?? null,
      monthFrom: resolveOptionalString(req.query?.monthFrom ?? req.query?.monthKey, null),
      monthTo: resolveOptionalString(req.query?.monthTo, null),
      factoryIds: resolveOptionalString(req.query?.factoryIds, null),
      message: getErrorMessage(error, "unknown factory-month-capacity error"),
      code: getErrorCode(error),
    });
    throw error;
  }
});

app.patch("/assignment-plans/:externalId/ct-review", async (req, res) => {
  const accessContext = await requireOrgRole(req, res, {
    allowedRoles: ORG_MANAGEMENT_ROLES,
  });
  if (!accessContext) return;
  const externalId = resolveOptionalString(req.params.externalId, null);
  if (!externalId) {
    return res.status(400).json({ ok: false, error: "externalId is required" });
  }
  const plan = await prisma.assignmentPlan.findFirst({
    where: {
      orgId: accessContext.organization.id,
      externalId,
    },
    select: {
      id: true,
      ctReviewRequired: true,
      assignmentCtSnapshot: true,
      assignmentStSnapshot: true,
    },
  });
  if (!plan) {
    return res.status(404).json({ ok: false, error: "assignment plan not found" });
  }
  if (!plan.ctReviewRequired) {
    return res.status(409).json({ ok: false, error: "CT review is not required" });
  }
  if (
    ensureArray((plan.assignmentCtSnapshot as any)?.processes).length === 0 ||
    ensureArray((plan.assignmentStSnapshot as any)?.processes).length === 0
  ) {
    return res.status(409).json({
      ok: false,
      error: "CT/ST snapshots are required before review",
    });
  }
  const updated = await prisma.assignmentPlan.update({
    where: { id: plan.id },
    data: {
      ctReviewedAt: new Date(),
      ctReviewedByEmployeeId: accessContext.employee?.id ?? null,
    },
    select: {
      externalId: true,
      ctReviewRequired: true,
      ctReviewedAt: true,
      ctReviewedByEmployeeId: true,
    },
  });
  res.json(updated);
});

app.get("/assignment-plans/:externalId/qc-history", async (req, res) => {
  const organization = await getOrganizationByQuery(req);
  if (!organization) {
    return res.status(404).json({ ok: false, error: "organization not found" });
  }

  const externalId = resolveOptionalString(req.params.externalId, null);
  if (!externalId) {
    return res.status(400).json({ ok: false, error: "invalid externalId" });
  }
  const plan = await prisma.assignmentPlan.findFirst({
    where: { orgId: organization.id, externalId },
    select: {
      id: true,
      externalId: true,
    },
  });
  if (!plan) {
    return res.status(404).json({ ok: false, error: "assignment plan not found" });
  }

  const history = await prisma.qcPassEvent.findMany({
    where: {
      orgId: organization.id,
      assignmentPlanId: plan.id,
    },
    include: {
      attrColor: {
        select: { id: true, code: true, name: true, nameKo: true },
      },
    },
    orderBy: [{ inspectedOn: "desc" }, { id: "desc" }],
  });

  return res.json({
    ok: true,
    plan: {
      id: plan.externalId,
      qcPassedTotal: Math.max(
        0,
        history.reduce(
          (sum, event) => sum + Math.max(0, Math.round(Number(event?.passedQuantity ?? 0) || 0)),
          0
        )
      ),
      latestQcDate:
        normalizeDateKey(history[0]?.inspectedOn) ||
        null,
    },
    history: history.map((event) => buildQcPassEventResponse(event)),
  });
});

app.post("/qc-pass-events", async (req, res) => {
  const accessContext = await requireOrgRole(req, res, { allowedRoles: ORG_MANAGEMENT_ROLES });
  if (!accessContext) return;
  const { organization } = accessContext;

  const plan =
    (await findAssignmentPlanForQcEvent({
      orgId: organization.id,
      assignmentPlanRef:
        req.body?.assignmentPlanExternalId ?? req.body?.assignmentPlanId ?? null,
    })) ?? null;
  if (!plan) {
    return res.status(404).json({ ok: false, error: "assignment plan not found" });
  }

  const inspectedOn = normalizeDateKey(req.body?.inspectedOn);
  if (!inspectedOn) {
    return res.status(400).json({ ok: false, error: "inspectedOn is required" });
  }

  const rawEntries = Array.isArray(req.body?.entries) ? req.body.entries : [];
  const normalizedEntries = (rawEntries.length > 0
    ? rawEntries
    : [
        {
          passedQuantity: req.body?.passedQuantity,
          colorId: req.body?.colorId,
          sizeKey: req.body?.sizeKey,
          note: req.body?.note,
        },
      ]
  )
    .map((entry: any) => ({
      passedQuantity: toOptionalNonNegativeInt(entry?.passedQuantity, null),
      colorId: toPositiveIntOrNull(entry?.colorId),
      sizeKey: normalizeQcPassEventSizeKey(entry?.sizeKey),
      note: resolveOptionalString(entry?.note, null),
    }))
    .filter(
      (
        entry: {
          passedQuantity: number | null;
          colorId: number | null;
          sizeKey: string | null;
          note: string | null;
        }
      ): entry is {
        passedQuantity: number;
        colorId: number | null;
        sizeKey: string | null;
        note: string | null;
      } => entry.passedQuantity != null && entry.passedQuantity > 0
    );

  if (normalizedEntries.length === 0) {
    return res.status(400).json({ ok: false, error: "passedQuantity is required" });
  }

  const actor = getCurrentRequestActor();
  const result = await prisma.$transaction(async (tx) => {
    const createdEvents = [];
    for (const entry of normalizedEntries) {
      const createdEvent = await tx.qcPassEvent.create({
        data: {
          orgId: organization.id,
          assignmentPlanId: plan.id,
          inspectedOn,
          passedQuantity: entry.passedQuantity!,
          colorId: entry.colorId,
          sizeKey: entry.sizeKey,
          note: entry.note,
          sourceType: "MANUAL",
          createdBy: actor,
        },
        include: {
          attrColor: {
            select: { id: true, code: true, name: true, nameKo: true },
          },
        },
      });
      createdEvents.push(createdEvent);
    }

    const aggregate = await syncAssignmentPlanQcAggregate({
      orgId: organization.id,
      planId: plan.id,
      db: tx,
    });

    return { createdEvents, aggregate };
  });

  return res.json({
    ok: true,
    plan: {
      id: plan.externalId,
      qcPassedTotal: result.aggregate.qcPassedTotal,
      latestQcDate: result.aggregate.latestQcDate,
    },
    events: result.createdEvents.map((event) => buildQcPassEventResponse(event)),
  });
});

app.patch("/qc-pass-events/:id/cancel", async (req, res) => {
  const accessContext = await requireOrgRole(req, res, { allowedRoles: ORG_MANAGEMENT_ROLES });
  if (!accessContext) return;
  const { organization } = accessContext;

  const eventId = toPositiveIntOrNull(req.params.id);
  if (eventId == null) {
    return res.status(400).json({ ok: false, error: "invalid event id" });
  }

  const existingEvent = await prisma.qcPassEvent.findFirst({
    where: { id: eventId, orgId: organization.id },
    include: {
      attrColor: {
        select: { id: true, code: true, name: true, nameKo: true },
      },
    },
  });
  if (!existingEvent) {
    return res.status(404).json({ ok: false, error: "qc pass event not found" });
  }
  if (toOptionalDateValue(existingEvent.cancelledAt, null)) {
    return res.status(409).json({ ok: false, error: "qc pass event already cancelled" });
  }

  const actor = getCurrentRequestActor();
  const result = await prisma.$transaction(async (tx) => {
    const cancelledEvent = await tx.qcPassEvent.update({
      where: { id: existingEvent.id },
      data: {
        cancelledAt: new Date(),
        cancelledBy: actor,
      },
      include: {
        attrColor: {
          select: { id: true, code: true, name: true, nameKo: true },
        },
      },
    });
    const aggregate = await syncAssignmentPlanQcAggregate({
      orgId: organization.id,
      planId: existingEvent.assignmentPlanId,
      db: tx,
    });
    return { cancelledEvent, aggregate };
  });

  return res.json({
    ok: true,
    event: buildQcPassEventResponse(result.cancelledEvent),
    plan: {
      assignmentPlanId: existingEvent.assignmentPlanId,
      qcPassedTotal: result.aggregate.qcPassedTotal,
      latestQcDate: result.aggregate.latestQcDate,
    },
  });
});

app.patch("/assignment-plans/:externalId/final-quantity", async (req, res) => {
  const accessContext = await requireOrgRole(req, res, { allowedRoles: ORG_MANAGEMENT_ROLES });
  if (!accessContext) return;
  const { organization } = accessContext;

  const externalId = resolveOptionalString(req.params.externalId, null);
  if (!externalId) {
    return res.status(400).json({ ok: false, error: "invalid externalId" });
  }

  const plan = await prisma.assignmentPlan.findFirst({
    where: { orgId: organization.id, externalId },
    select: {
      id: true,
      externalId: true,
      factoryId: true,
      isCompleted: true,
      completedAt: true,
      closedAt: true,
      productionCompletedAt: true,
      assignmentQuantity: true,
      finalQuantity: true,
      updatedAt: true,
      // orderNo/label dropped in Phase E - unused on this initial lookup
      // (buildAssignmentPlanCloseResponse only reads them from the
      // ASSIGNMENT_PLAN_DISPLAY_JOIN_INCLUDE-backed updatedPlan below).
    },
  });
  if (!plan) {
    return res.status(404).json({ ok: false, error: "assignment plan not found" });
  }

  if (
    plan.isCompleted === true ||
    toOptionalDateValue(plan.productionCompletedAt, null) !== null ||
    resolveAssignmentPlanClosedAtValue(plan) !== null
  ) {
    return res.status(409).json({
      ok: false,
      error: "assignment plan already completed",
    });
  }

  const finalQuantity = toOptionalNonNegativeInt(req.body?.finalQuantity, null);
  if (finalQuantity === null) {
    return res.status(400).json({ ok: false, error: "finalQuantity is required" });
  }

  const updatedPlan = await prisma.$transaction(async (tx) => {
    const updateResult = await tx.assignmentPlan.updateMany({
      where: {
        id: plan.id,
        orgId: organization.id,
        isCompleted: false,
        productionCompletedAt: null,
        completedAt: null,
        closedAt: null,
        updatedAt: plan.updatedAt,
      },
      data: {
        finalQuantity,
        updatedAt: new Date(),
      },
    });
    if (updateResult.count !== 1) return null;
    return tx.assignmentPlan.findUnique({
      where: { id: plan.id },
      // orderNo/customer/label/previewUrl are no longer stored columns
      // (Phase E) - buildAssignmentPlanCloseResponse needs these joins to
      // resolve them at all.
      include: ASSIGNMENT_PLAN_DISPLAY_JOIN_INCLUDE,
    });
  });
  if (!updatedPlan) {
    return res.status(409).json({
      ok: false,
      error: "assignment plan already completed or modified; reload and retry",
    });
  }

  const plannedQuantity = resolveAssignmentQuantity(updatedPlan);
  const baselineQuantity =
    plannedQuantity != null && plannedQuantity > 0 ? plannedQuantity : null;
  const producedQuantity = await resolveAssignmentPlanProducedQuantity({
    orgId: organization.id,
    planId: updatedPlan.id,
    baselineQuantity,
  });

  return res.json({
    ok: true,
    plan: {
      ...buildAssignmentPlanCloseResponse(updatedPlan),
      producedQuantity,
    },
  });
});

app.post("/assignment-plans/:externalId/close", async (req, res) => {
  const access = await requireOrgRole(req, res, { allowedRoles: ORG_MANAGEMENT_ROLES });
  if (!access) return;
  res.set("Link", '</assignment-plans/{externalId}/manual-production-complete>; rel="successor-version"');
  return res.status(410).json({ ok: false, error: "PRODUCTION_COMPLETION_ENDPOINT_RETIRED",
    replacement: "/assignment-plans/:externalId/manual-production-complete", requiredFields: ["reason"] });
});

app.patch("/assignment-plans/:externalId/production-complete", async (req, res) => {
  const access = await requireOrgRole(req, res, { allowedRoles: ORG_MANAGEMENT_ROLES });
  if (!access) return;
  res.set("Link", '</assignment-plans/{externalId}/manual-production-complete>; rel="successor-version"');
  return res.status(410).json({ ok: false, error: "PRODUCTION_COMPLETION_ENDPOINT_RETIRED",
    replacement: "/assignment-plans/:externalId/manual-production-complete", requiredFields: ["reason"] });
});

app.patch([
  "/assignment-plans/:externalId/manual-production-complete",
  "/assignment-plans/:externalId/record-omission-complete",
], async (req, res) => {
  const accessContext = await requireOrgRole(req, res, { allowedRoles: ["ADMIN"], allowSystemAdmin: false });
  if (!accessContext) return;
  const { organization } = accessContext;
  const externalId = resolveOptionalString(req.params.externalId, null);
  if (!externalId) {
    return res.status(400).json({ ok: false, error: "invalid externalId" });
  }
  const adjustmentReason = resolveOptionalString(req.body?.reason, null);
  if (!adjustmentReason) {
    return res.status(400).json({ ok: false, error: "completion adjustment reason is required" });
  }
  if (adjustmentReason.length > 1000) {
    return res.status(400).json({ ok: false, error: "completion adjustment reason is too long" });
  }

  const plan = await prisma.assignmentPlan.findFirst({
    where: { orgId: organization.id, externalId },
    include: ASSIGNMENT_PLAN_DISPLAY_JOIN_INCLUDE,
  });
  if (!plan) return res.status(404).json({ ok: false, error: "assignment plan not found" });
  if (plan.isCompleted) {
    return res.status(409).json({ ok: false, error: "assignment plan already completed" });
  }
  await assertAssignmentProcessRefs(prisma, organization.id, [plan]);
  const plannedQuantity = resolveAssignmentQuantity(plan);
  if (!plannedQuantity || plannedQuantity <= 0) {
    return res.status(409).json({ ok: false, error: "assignment quantity is missing" });
  }

  const [employeeSourceRecords, outsourcedSourceRecords] = await Promise.all([
    prisma.workRecord.findMany({
      where: { orgId: organization.id, assignmentPlanId: plan.id },
      select: { workLog: { select: { displayDate: true } } },
    }),
    prisma.outsourcedWorkRecord.findMany({
      where: { orgId: organization.id, assignmentPlanId: plan.id },
      select: { workLog: { select: { displayDate: true } } },
    }),
  ]);
  const sourceRecords = [...employeeSourceRecords, ...outsourcedSourceRecords];
  const latestWorkDateKey = sourceRecords
    .map((row) => normalizeDateKey((row as any)?.workLog?.displayDate))
    .filter((value): value is string => Boolean(value))
    .sort()
    .at(-1) ?? null;
  if (!latestWorkDateKey) {
    return res.status(409).json({
      ok: false,
      error: "manual completion requires at least one linked work record",
    });
  }
  const completedAt =
    toDateValueFromDateKeyForAssignmentSchedule(latestWorkDateKey) ?? new Date();
  const requiredProcessIds = Array.from(new Set(
    resolveAssignmentPlanRequiredProcessGroups(plan)
      .flat()
      .map((key) => /^style-process:(\d+)$/.exec(key)?.[1] ?? null)
      .map((value) => toPositiveIntOrNull(value))
      .filter((value): value is number => value !== null)
  ));
  const recordedQuantityByProcessId = new Map<number, number>();
  if (requiredProcessIds.length > 0) {
    const groupByWhere = {
      orgId: organization.id,
      assignmentPlanId: plan.id,
      styleProcessId: { in: requiredProcessIds },
    };
    const [employeeQuantityRows, outsourcedQuantityRows] = await Promise.all([
      prisma.workRecord.groupBy({
        by: ["styleProcessId"],
        where: groupByWhere,
        _sum: { quantity: true },
      }),
      prisma.outsourcedWorkRecord.groupBy({
        by: ["styleProcessId"],
        where: groupByWhere,
        _sum: { quantity: true },
      }),
    ]);
    [...employeeQuantityRows, ...outsourcedQuantityRows].forEach((row) => {
      const styleProcessId = toPositiveIntOrNull(row.styleProcessId);
      if (styleProcessId === null) return;
      const addedQuantity = Math.max(0, Number(row._sum.quantity || 0));
      recordedQuantityByProcessId.set(
        styleProcessId,
        (recordedQuantityByProcessId.get(styleProcessId) || 0) + addedQuantity
      );
    });
  }
  const incompleteProcessIds = requiredProcessIds.filter(
    (styleProcessId) =>
      (recordedQuantityByProcessId.get(styleProcessId) || 0) === 0
  );
  const atStFallbackStyleProcessId =
    incompleteProcessIds.length === 1 ? incompleteProcessIds[0]! : null;
  const actor = getCurrentRequestActor();
  const adjustedAt = new Date();
  const completionAdjustmentHistory = [
    ...ensureArray(plan.completionAdjustmentHistory),
    {
      action: "MANUAL_COMPLETE",
      reason: adjustmentReason,
      actor,
      adjustedAt: adjustedAt.toISOString(),
    },
  ];
  const updatedPlan = await prisma.$transaction(async (tx) => {
    const changed = await tx.assignmentPlan.updateMany({
      where: {
        id: plan.id,
        orgId: organization.id,
        isCompleted: false,
        updatedAt: plan.updatedAt,
      },
      data: {
        isCompleted: true,
        finalQuantity: plannedQuantity,
        productionCompletedAt: completedAt,
        completedAt,
        closedQty: plannedQuantity,
        closedAt: completedAt,
        closedBy: actor,
        closeMode: "FULL",
        closeBasis: "MANUAL",
        completionReason: "MANUAL_PROGRESS_ADJUSTMENT",
        completionAdjustmentHistory: completionAdjustmentHistory as any,
        atTrainingExcluded: false,
        atTrainingExclusionReason: null,
        candidateEndDate: completedAt,
        renderEndDate: completedAt,
        forecastCompletedAt: null,
        forecastBasis: ASSIGNMENT_FORECAST_BASIS_UNAVAILABLE,
        scheduleStatus: ASSIGNMENT_STATUS_PRODUCTION_COMPLETED,
      },
    });
    if (changed.count !== 1) return null;
    if (atStFallbackStyleProcessId !== null) {
      await tx.styleProcess.updateMany({
        where: {
          id: atStFallbackStyleProcessId,
          orgId: organization.id,
          ...(plan.styleId != null ? { styleId: plan.styleId } : {}),
        },
        data: {
          atStFallbackApproved: true,
          atStFallbackSourceAssignmentPlanId: plan.id,
          atStFallbackApprovedAt: new Date(),
        },
      });
    }
    return tx.assignmentPlan.findUnique({
      where: { id: plan.id },
      include: ASSIGNMENT_PLAN_DISPLAY_JOIN_INCLUDE,
    });
  });
  if (!updatedPlan) {
    return res.status(409).json({
      ok: false,
      error: "assignment plan was modified; reload and retry",
    });
  }

  await persistAssignmentPlanProgressSnapshot({
    orgId: organization.id,
    assignmentPlanIds: [plan.id],
  });

  return res.json({
    ok: true,
    plan: buildAssignmentPlanCloseResponse(updatedPlan),
    latestLinkedWorkDate: latestWorkDateKey,
    atStFallbackStyleProcessId,
  });
});

// Reverses production-complete / manual-production-complete / record-omission-complete.
// Existing WorkRecord/OutsourcedWorkRecord rows and AT training data are never touched -
// this only flips the plan's own completion flag/metadata back off so the card leaves
// the "생산 완료" list and becomes editable again (AGENTS.md §31: "완료 후 추가 생산이
// 필요하면 먼저 assignment를 미완료로 되돌린 뒤 작업기록을 추가한다").
app.patch("/assignment-plans/:externalId/reopen", async (req, res) => {
  const accessContext = await requireOrgRole(req, res, { allowedRoles: ["ADMIN"], allowSystemAdmin: false });
  if (!accessContext) return;
  const { organization } = accessContext;
  const externalId = resolveOptionalString(req.params.externalId, null);
  if (!externalId) {
    return res.status(400).json({ ok: false, error: "invalid externalId" });
  }

  const plan = await prisma.assignmentPlan.findFirst({
    where: { orgId: organization.id, externalId },
    include: ASSIGNMENT_PLAN_DISPLAY_JOIN_INCLUDE,
  });
  if (!plan) return res.status(404).json({ ok: false, error: "assignment plan not found" });
  if (plan.atTrainingExclusionReason === "ORDER_ADMIN") return res.status(409).json({ error: "REOPEN_FROM_ORDER" });
  if (!plan.isCompleted) {
    return res.status(409).json({ ok: false, error: "assignment plan is not completed" });
  }

  const payrollLockMonth = resolveAssignmentPlanPayrollLockMonth(plan);
  if (payrollLockMonth) {
    const lockedMonths = await loadLockedPayrollMonthSet(organization.id, [payrollLockMonth]);
    if (lockedMonths.has(payrollLockMonth)) {
      return res.status(409).json({
        ok: false,
        error: "assignment plan is payroll-locked and cannot be reopened",
      });
    }
  }

  const reopened = await prisma.assignmentPlan.updateMany({
    where: {
      id: plan.id,
      orgId: organization.id,
      isCompleted: true,
      updatedAt: plan.updatedAt,
    },
    data: {
      isCompleted: false,
      productionCompletedAt: null,
      completedAt: null,
      finalQuantity: null,
      closedQty: null,
      closedAt: null,
      closedBy: null,
      closeMode: null,
      closeBasis: null,
      completionReason: null,
      forecastCompletedAt: null,
      forecastBasis: ASSIGNMENT_FORECAST_BASIS_UNAVAILABLE,
      scheduleStatus: ASSIGNMENT_STATUS_IN_PROGRESS,
    },
  });
  if (reopened.count !== 1) {
    return res.status(409).json({
      ok: false,
      error: "assignment plan was modified; reload and retry",
    });
  }

  // Recompute schedule status/geometry from the plan's actual recorded work,
  // same as any other non-completed plan - but a reopen must never bounce
  // straight back to completed even if the data still says 100% done, or the
  // whole action would be a no-op from the user's point of view.
  await persistAssignmentPlanProgressSnapshot({
    orgId: organization.id,
    externalIds: [externalId],
  });
  await prisma.assignmentPlan.updateMany({
    where: { id: plan.id, orgId: organization.id, isCompleted: true },
    data: {
      isCompleted: false,
      productionCompletedAt: null,
      completedAt: null,
      finalQuantity: null,
      closedQty: null,
      closedAt: null,
      closedBy: null,
      closeMode: null,
      closeBasis: null,
      completionReason: null,
      scheduleStatus: ASSIGNMENT_STATUS_REVIEW_REQUIRED,
    },
  });

  const updatedPlan = await prisma.assignmentPlan.findUnique({
    where: { id: plan.id },
    include: ASSIGNMENT_PLAN_DISPLAY_JOIN_INCLUDE,
  });
  if (!updatedPlan) {
    return res.status(409).json({
      ok: false,
      error: "assignment plan was modified; reload and retry",
    });
  }


  return res.json({
    ok: true,
    plan: buildAssignmentPlanCloseResponse(updatedPlan),
  });
});

app.get('/holidays',async(req,res)=>{
 const access=await requireOrgRole(req,res,{allowedRoles:ORG_MANAGEMENT_ROLES,allowSystemAdmin:false});if(!access)return;
 const rows=await prisma.organizationHoliday.findMany({where:{orgId:access.organization.id},select:{holidayDate:true,isPaid:true},orderBy:{holidayDate:'asc'}});
 return res.json(req.query.details==='1'?rows:rows.map(row=>row.holidayDate));
});
app.put('/holidays',async(req,res)=>{
 const access=await requireOrgRole(req,res,{allowedRoles:ORG_MANAGEMENT_ROLES,allowSystemAdmin:false});if(!access)return;
 const orgId=access.organization.id,actorId=getCurrentRequestActorEmployeeId();
 if(!actorId)return res.status(403).json({error:'active org membership is required'});
 if(!Array.isArray(req.body?.holidays))return res.status(400).json({error:'INVALID_HOLIDAYS'});
 const dates=normalizeHolidayDateKeyList(req.body.holidays);
 if(dates.length!==req.body.holidays.length||req.body.holidays.some((value:any)=>typeof value!=='string'||!dates.includes(value)||Number.isNaN(new Date(value+'T00:00:00Z').getTime())||new Date(value+'T00:00:00Z').toISOString().slice(0,10)!==value))return res.status(400).json({error:'INVALID_HOLIDAYS'});
 const details=req.body.holidayDetails;
 if(details!==undefined&&(!Array.isArray(details)||details.length!==dates.length||details.some((row:any)=>!dates.includes(row?.holidayDate)||typeof row?.isPaid!=='boolean')||new Set(details.map((row:any)=>row.holidayDate)).size!==dates.length))return res.status(400).json({error:'INVALID_HOLIDAY_PAY_STATUS'});
 const payStatus=new Map<string,boolean>((details||[]).map((row:any)=>[row.holidayDate,row.isPaid]));
 const rows=await prisma.$transaction(async tx=>{
  await tx.$queryRawUnsafe('SELECT id FROM "Organization" WHERE id=$1 FOR UPDATE',orgId);
  await tx.organizationHoliday.deleteMany({where:{orgId,holidayDate:{notIn:dates}}});
  for(const holidayDate of dates)await tx.organizationHoliday.upsert({where:{orgId_holidayDate:{orgId,holidayDate}},create:{orgId,holidayDate,isPaid:payStatus.get(holidayDate)??true,createdByEmployeeId:actorId,updatedByEmployeeId:actorId,createdBy:getRequesterEmail(req)||'system@baro.local'},update:{...(payStatus.has(holidayDate)?{isPaid:payStatus.get(holidayDate)!}:{}),updatedByEmployeeId:actorId}});
  await assertCompanyLeaveBalances(tx,orgId);
  return tx.organizationHoliday.findMany({where:{orgId},select:{holidayDate:true,isPaid:true},orderBy:{holidayDate:'asc'}});
 });
 return res.json(req.query.details==='1'?rows:rows.map(row=>row.holidayDate));
});

app.get('/management-period', async (req,res) => {
  const organization = await getOrganizationByQuery(req);
  if (!organization) return res.status(404).json({ error: 'organization not found' });
  res.json(await loadManagementPeriod(prisma,organization.id));
});

app.get("/attendance-entries", async (req, res) => {
  const accessContext = await requireOrgRole(req, res, {
    allowedRoles: ORG_MANAGEMENT_ROLES,
  });
  if (!accessContext) return;
  const { organization } = accessContext;

  const factoryId = Number(req.query.factoryId);
  if (!Number.isSafeInteger(factoryId) || factoryId <= 0) {
    return res.status(400).json({ ok: false, error: "factoryId is required" });
  }
  const workDate = normalizeDateKey(req.query.workDate);
  const month = normalizeMonthKey(req.query.month);
  const dateFrom = normalizeDateKey(req.query.dateFrom);
  const dateTo = normalizeDateKey(req.query.dateTo);
  const hasRange = req.query.dateFrom !== undefined || req.query.dateTo !== undefined;
  const validDay = (value: string) => Boolean(value && Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0,10) === value);
  if (hasRange && (!validDay(dateFrom) || !validDay(dateTo) || dateFrom > dateTo)) return res.status(400).json({ok:false,error:'INVALID_DATE_RANGE'});
  const monthsOnly =
    String(req.query.monthsOnly ?? "")
      .trim()
      .toLowerCase() === "true";
  if (!workDate && !month && !monthsOnly && !hasRange) {
    return res.status(400).json({
      ok: false,
      error: "workDate or month is required",
    });
  }

  const factory = await prisma.factory.findFirst({
    where: { id: factoryId, orgId: organization.id },
    select: { id: true },
  });
  if (!factory) {
    return res.status(404).json({ ok: false, error: "factory not found" });
  }

  const period = await loadManagementPeriod(prisma,organization.id,factoryId);
  assertManagedDate(workDate,period.startDate);
  assertManagedDate(month,period.startDate,true);
  if (workDate && req.query.review === 'true') return res.json(await attendanceReview(prisma, organization.id, factoryId, workDate, period.startDate, toDateKeyInTimeZone(new Date(), BUSINESS_TIME_ZONE)));
  if (monthsOnly) {
    const rows = await prisma.attendanceEntry.findMany({
      where: {
        managementExcluded: false,
        orgId: organization.id,
        factoryId,
        workDate: { gte: period.startDate },
      },
      select: { workDate: true },
      distinct: ["workDate"],
      orderBy: { workDate: "desc" },
    });
    const months = Array.from(
      new Set(
        rows
          .map((row) => normalizeMonthKey(String(row.workDate || "").slice(0, 7)))
          .filter((value): value is string => Boolean(value))
      )
    ).sort((left, right) => right.localeCompare(left));
    return res.json(months);
  }

  const rows = await prisma.attendanceEntry.findMany({
    where: {
      managementExcluded: false,
      orgId: organization.id,
      factoryId,
      ...(workDate ? { workDate } : hasRange ? {workDate:{gte:dateFrom > period.startDate ? dateFrom : period.startDate,lte:dateTo}} : { workDate: { startsWith: month, gte: period.startDate } }),
    },
    orderBy: [{ workDate: "asc" }, { workerId: "asc" }, { id: "asc" }],
  });

  res.json(rows.map(toAttendanceEntryResponse));
});

app.post('/attendance-entries/import', async (req,res)=>{
 const access=await requireOrgRole(req,res,{allowedRoles:ORG_MANAGEMENT_ROLES,allowSystemAdmin:false});if(!access)return;
 res.json(await importAttendanceFile(prisma,access.organization.id,access.employee?.id??0,req.body,normalizeAttendanceEntryPayloadList,value=>toDateKeyInTimeZone(value,BUSINESS_TIME_ZONE)));
});

app.put("/attendance-entries", async (req, res) => {
  const accessContext = await requireOrgRole(req, res, {
    allowedRoles: ORG_MANAGEMENT_ROLES,
  });
  if (!accessContext) return;
  const { organization } = accessContext;

  const factoryId = Number(req.body?.factoryId);
  if (!Number.isSafeInteger(factoryId) || factoryId <= 0) {
    return res.status(400).json({ ok: false, error: "factoryId is required" });
  }
  const workDate = normalizeDateKey(req.body?.workDate);
  if (!workDate) {
    return res.status(400).json({ ok: false, error: "workDate is required (YYYY-MM-DD)" });
  }

  const period = await loadManagementPeriod(prisma,organization.id,factoryId);
  assertManagedDate(workDate,period.startDate);
  const factory = await prisma.factory.findFirst({
    where: { id: factoryId, orgId: organization.id },
    select: { id: true },
  });
  if (!factory) {
    return res.status(404).json({ ok: false, error: "factory not found" });
  }

  const inputEntries = req.body?.entries;
  const clearWorkerIds: number[] = req.body?.clearWorkerIds ?? [];
  const deleteDay = req.body?.deleteDay === true;
  if (!Array.isArray(inputEntries) || !Array.isArray(clearWorkerIds)
    || clearWorkerIds.some(id => !Number.isSafeInteger(id) || id <= 0)
    || deleteDay !== (inputEntries.length === 0 && clearWorkerIds.length === 0)) {
    return res.status(400).json({ ok: false, error: 'INVALID_ATTENDANCE_CHANGE' });
  }
  const normalized = normalizeAttendanceEntryPayloadList(inputEntries);
  if (normalized.invalidWorkerEntryIndex >= 0) {
    return res.status(400).json({
      ok: false,
      error: `entries[${normalized.invalidWorkerEntryIndex}].workerId is required`,
    });
  }
  if (normalized.invalidClockInEntryIndex >= 0) {
    return res.status(400).json({
      ok: false,
      error: `entries[${normalized.invalidClockInEntryIndex}].clockIn must be HH:mm`,
    });
  }
  if (normalized.invalidClockOutEntryIndex >= 0) {
    return res.status(400).json({
      ok: false,
      error: `entries[${normalized.invalidClockOutEntryIndex}].clockOut must be HH:mm`,
    });
  }
  if (normalized.duplicateWorkerId !== null) {
    return res.status(409).json({
      ok: false,
      error: `duplicate worker entry (${normalized.duplicateWorkerId})`,
    });
  }

  const workerIds = Array.from(new Set([...normalized.rows.map(row => row.workerId), ...clearWorkerIds]));
  if (workerIds.length !== inputEntries.length + clearWorkerIds.length) {
    return res.status(400).json({ ok: false, error: 'INVALID_ATTENDANCE_CHANGE' });
  }
  const writableRows = normalized.rows;
  if (workerIds.length > 0) {
    const workers = await prisma.employee.findMany({
      where: {
        orgId: organization.id,
        factoryId,
        id: { in: workerIds },
      },
      select: {
        id: true,
        joinedAt: true,
        leftAt: true,
        status: true,
        alwaysFullAttendance: true,
        payrollExcluded: true,
        payrollManagementVersions: payrollManagementInclude,
      },
    });
    const workersById = new Map<
      number,
      {
        managementExcluded: boolean;
        membershipStatus: string;
        joinedDateKey: string;
        leftDateKey: string;
      }
    >();
    workers.forEach((worker) => {
      const workerId = toPositiveIntOrNull(worker.id);
      if (workerId === null) return;
      workersById.set(workerId, {
        managementExcluded: (() => { const policy = resolvePayrollManagement(worker, workDate.slice(0,7)); return policy.alwaysFullAttendance || policy.payrollExcluded; })(),
        membershipStatus: String(worker.status ?? "")
          .trim()
          .toUpperCase(),
        joinedDateKey: toDateKeyInTimeZone(worker.joinedAt, BUSINESS_TIME_ZONE),
        leftDateKey: toDateKeyInTimeZone(worker.leftAt, BUSINESS_TIME_ZONE),
      });
    });

    const validIds = new Set(workersById.keys());
    const invalidWorkerId = workerIds.find((workerId) => !validIds.has(workerId));
    if (invalidWorkerId !== undefined) {
      return res.status(400).json({
        ok: false,
        error: `entries has invalid workerId (${invalidWorkerId})`,
      });
    }

    const excludedWorkerIds = [...workersById].filter(([, worker]) => worker.managementExcluded).map(([id]) => id);
    if (excludedWorkerIds.length) {
      return res.status(409).json({ ok: false, error: 'Attendance management is disabled for these employees. Refresh the employee list.', code: 'ATTENDANCE_MANAGEMENT_EXCLUDED', employeeIds: excludedWorkerIds });
    }
    const blockedWorkerIds = new Set<number>();
    workersById.forEach((worker, workerId) => {
      if (
        !["ACTIVE", "TERMINATED", "SUSPENDED"].includes(worker.membershipStatus) ||
        (worker.membershipStatus === "TERMINATED" && !worker.leftDateKey) ||
        (worker.joinedDateKey && workDate < worker.joinedDateKey) ||
        (worker.leftDateKey && workDate > worker.leftDateKey)
      ) {
        blockedWorkerIds.add(workerId);
      }
    });
    if (blockedWorkerIds.size > 0) {
      return res.status(400).json({
        ok: false,
        error: `Attendance date is outside the employee's employment period (${Array.from(blockedWorkerIds).join(", ")})`,
      });
    }
  }

  const savedRows = await prisma.$transaction(async (tx) => {
    if (deleteDay || clearWorkerIds.length) {
      await tx.attendanceEntry.deleteMany({
        where: {
          ...(deleteDay ? {} : { workerId: { in: clearWorkerIds } }),
          managementExcluded: false,
          orgId: organization.id,
          factoryId,
          workDate,
        },
      });
      if (deleteDay) return [];
    }

    if (writableRows.length > 0) {
      await Promise.all(
        writableRows.map((row) =>
          tx.attendanceEntry.upsert({
            where: {
              orgId_factoryId_workerId_workDate: {
                orgId: organization.id,
                factoryId,
                workerId: row.workerId,
                workDate,
              },
            },
            create: {
              orgId: organization.id,
              factoryId,
              workerId: row.workerId,
              workDate,
              clockIn: row.clockIn,
              clockOut: row.clockOut,
              workedSeconds: row.workedSeconds,
              note: row.note,
            },
            update: {
              clockIn: row.clockIn,
              clockOut: row.clockOut,
              workedSeconds: row.workedSeconds,
              note: row.note,
            },
          })
        )
      );
    }

    return tx.attendanceEntry.findMany({
      where: {
        managementExcluded: false,
        orgId: organization.id,
        factoryId,
        workDate,
      },
      orderBy: [{ workerId: "asc" }, { id: "asc" }],
    });
  });

  res.json(savedRows.map(toAttendanceEntryResponse));
});

app.get("/work-logs", async (req, res) => {
  const organization = await getOrganizationByQuery(req);
  if (!organization) {
    return res.status(404).json({ ok: false, error: "organization not found" });
  }
  const includeRecords = !(
    req.query.includeRecords === "0" || req.query.includeRecords === "false"
  );
  const recordKind = normalizeWorkLogRecordKind(req.query.recordKind, "EMPLOYEE");

  const factoryId = Number(req.query.factoryId);
  const hasFactoryFilter = Number.isFinite(factoryId);
  const workDateInput = req.query.workDate;
  const hasWorkDateFilter =
    workDateInput !== undefined &&
    workDateInput !== null &&
    String(workDateInput).trim() !== "";
  const workDate = normalizeDateKey(workDateInput);
  if (hasWorkDateFilter && !workDate) {
    return res.status(400).json({ ok: false, error: "invalid workDate" });
  }
  const period = await loadManagementPeriod(prisma,organization.id,hasFactoryFilter ? factoryId : null);
  assertManagedDate(workDate,period.startDate);
  const range = managedDateRange(period,req.query);
  const dateFrom = range.gte;
  const dateTo = range.lte;
  if (hasFactoryFilter) {
    const factory = await prisma.factory.findFirst({
      where: { id: factoryId, orgId: organization.id },
    });
    if (!factory) {
      return res.status(404).json({ ok: false, error: "factory not found" });
    }
  }

  if (req.query.monthsOnly === 'true' || req.query.monthsOnly === '1') {
    const rows = await prisma.workLog.findMany({
      where: {orgId:organization.id,recordKind,...(hasFactoryFilter ? {factoryId} : {}),AND:[managedWorkLogWhere(period)]},
      select:{displayDate:true},distinct:['displayDate'],orderBy:{displayDate:'desc'},
    });
    return res.json([...new Set(rows.map(row=>String(row.displayDate).slice(0,7)))].filter(value=>/^\d{4}-(0[1-9]|1[0-2])$/.test(value)));
  }

  const displayDateRange = {
    ...(dateFrom ? { gte: dateFrom } : {}),
    ...(dateTo ? { lte: dateTo } : {}),
  };
  const workDateFilter = workDate
    ? { displayDate: workDate }
    : dateFrom || dateTo
      ? {
          OR: [
            {
              coverageStartDate: { not: null, ...(dateTo ? { lte: dateTo } : {}) },
              coverageEndDate: { not: null, ...(dateFrom ? { gte: dateFrom } : {}) },
            },
            {
              AND: [
                { OR: [{ coverageStartDate: null }, { coverageEndDate: null }] },
                { displayDate: displayDateRange },
              ],
            },
          ],
        }
      : {};

  let workLogs: any[] = [];
  try {
    workLogs = await prisma.workLog.findMany({
      where: {
        orgId: organization.id,
        recordKind,
        ...(hasFactoryFilter ? { factoryId } : {}),
        AND: [managedWorkLogWhere(period),workDateFilter],
      },
      select: buildWorkLogSelectWithOptionalCoverage({
        includeCoverage: true,
        includeRecords,
      }),
      orderBy: [{ displayDate: "desc" }, { id: "desc" }],
    });
  } catch (error) {
    if (!isWorkLogCoverageMissingColumnError(error)) throw error;
    workLogs = await prisma.workLog.findMany({
      where: {
        orgId: organization.id,
        recordKind,
        ...(hasFactoryFilter ? { factoryId } : {}),
        AND: [managedWorkLogWhere(period),workDateFilter],
      },
      select: buildWorkLogSelectWithOptionalCoverage({
        includeCoverage: false,
        includeRecords,
      }),
      orderBy: [{ displayDate: "desc" }, { id: "desc" }],
    });
    console.warn(
      `[work-logs] orgId=${organization.id} missing work-log coverage columns; fallback list query activated`
    );
  }

  res.json(
    await buildWorkLogResponseList({
      orgId: organization.id,
      workLogs,
    })
  );
});

app.get("/work-log-context", async (req, res) => {
  const organization = await getOrganizationByQuery(req);
  if (!organization) {
    return res.status(404).json({ ok: false, error: "organization not found" });
  }

  const factoryId = toPositiveIntOrNull(req.query.factoryId);
  const workDate = normalizeDateKey(req.query.workDate);
  const coverageStartDate = normalizeDateKey(req.query.coverageStartDate);
  const debug =
    String(req.query.debug || "").trim() === "1" ||
    String(req.query.debug || "").trim().toLowerCase() === "true";
  const recordKind = normalizeWorkLogRecordKind(req.query.recordKind, "EMPLOYEE");
  if (!factoryId) {
    return res.status(400).json({ ok: false, error: "factoryId is required" });
  }
  if (!workDate) {
    return res.status(400).json({ ok: false, error: "invalid workDate" });
  }

  const period = await loadManagementPeriod(prisma,organization.id,factoryId);
  assertManagedDate(workDate,period.startDate); assertManagedDate(coverageStartDate,period.startDate);
  const context = await buildWorkLogContextResponse({
    orgId: organization.id,
    recordKind,
    factoryId,

    workDate,
    coverageStartDate: coverageStartDate || null,
    debug,
  });

  res.json(context);
});

app.get("/work-logs/:id", async (req, res) => {
  const organization = await getOrganizationByQuery(req);
  if (!organization) {
    return res.status(404).json({ ok: false, error: "organization not found" });
  }

  const id = Number(req.params.id);
  if (!Number.isFinite(id)) {
    return res.status(400).json({ ok: false, error: "invalid id" });
  }

  const includeContext =
    req.query.includeContext === "1" || req.query.includeContext === "true";

  const period = await loadManagementPeriod(prisma,organization.id);
  let baseWorkLog: any = null;
  try {
    baseWorkLog = await prisma.workLog.findFirst({
      where: { id, orgId: organization.id, AND: [managedWorkLogWhere(period)] },
      select: {
        ...buildWorkLogSelectWithOptionalCoverage({
          includeCoverage: true,
          includeRecords: false,
        }),
        workRecords: WORK_LOG_DETAIL_RECORD_SELECT,
        outsourcedWorkRecords: WORK_LOG_OUTSOURCED_RECORD_INCLUDE,
      },
    });
  } catch (error) {
    if (!isWorkLogCoverageMissingColumnError(error)) throw error;
    baseWorkLog = await prisma.workLog.findFirst({
      where: { id, orgId: organization.id, AND: [managedWorkLogWhere(period)] },
      select: {
        ...buildWorkLogSelectWithOptionalCoverage({
          includeCoverage: false,
          includeRecords: false,
        }),
        workRecords: WORK_LOG_DETAIL_RECORD_SELECT,
        outsourcedWorkRecords: WORK_LOG_OUTSOURCED_RECORD_INCLUDE,
      },
    });
    console.warn(
      `[work-logs/:id] orgId=${organization.id} workLogId=${id} missing work-log coverage columns; fallback detail query activated`
    );
  }
  if (!baseWorkLog) {
    return res.status(404).json({ ok: false, error: "work log not found" });
  }

  const context = includeContext
    ? await buildWorkLogContextResponse({
        orgId: organization.id,
        recordKind: normalizeWorkLogRecordKind(baseWorkLog.recordKind, "EMPLOYEE"),
        factoryId: toPositiveIntOrNull(baseWorkLog.factoryId),

        factoryName: resolveOptionalString(baseWorkLog.factory?.name, null),
        workDate: baseWorkLog.displayDate,
        coverageStartDate: resolveWorkLogCoverageStartDate(
          baseWorkLog,
          resolveWorkLogCoverageEndDate(baseWorkLog, baseWorkLog.displayDate)
        ),
      })
    : null;

  const [response] = await buildWorkLogResponseList({
    orgId: organization.id,
    workLogs: [{ ...baseWorkLog }],
  });
  if (!includeContext) {
    return res.json(response);
  }

  res.json({
    ...response,
    context,
  });
});

app.post("/work-logs/import", async (req, res) => {
  const accessContext = await requireOrgRole(req, res, { allowedRoles: ORG_MANAGEMENT_ROLES });
  if (!accessContext) return;
  if (!isEmployeeWorkLogImport(req.body)) return res.status(400).json({ ok: false, error: 'File upload is for in-house work only. Enter outsourced work manually.' });
  const { organization } = accessContext;
  const managementPeriod = await loadManagementPeriod(prisma,organization.id);
  const managementStartForFactory = (id: number) => managementPeriod.factories.find(factory => factory.id === id)?.startDate || managementPeriod.startDate;

  const importedRows = normalizeImportedWorkLogRows(req.body?.rows);
  if (importedRows.length === 0) {
    return res.status(400).json({
      ok: false,
      error: "Work-log import failed: no rows were provided.",
      issues: [],
    });
  }

  const issues: WorkLogImportIssue[] = [];
  const mergeGroups: any[] = [];
  const respondWithIssues = () =>
    res.status(400).json({
      ok: false,
      error: summarizeWorkLogImportIssues(issues),
      issues,
    });

  importedRows.forEach((row) => {
    if (row.coverageStartDate && row.coverageEndDate && row.coverageStartDate !== row.coverageEndDate) {
      issues.push(buildWorkLogImportIssue({ row, code: "DAILY_WORK_LOG_REQUIRED", message: WORK_LOG_DAILY_ONLY_ERROR }));
    }
    if (!row.coverageEndDate) {
      issues.push(
        buildWorkLogImportIssue({
          row,
          code: "MISSING_END_DATE",
          message: "DATE(END) is required.",
        })
      );
    }
    if (!row.coverageStartDate) {
      issues.push(
        buildWorkLogImportIssue({
          row,
          code: "MISSING_START_DATE",
          message: "DATE(START) is invalid.",
        })
      );
    }
    if (
      row.coverageStartDate &&
      row.coverageEndDate &&
      row.coverageStartDate > row.coverageEndDate
    ) {
      issues.push(
        buildWorkLogImportIssue({
          row,
          code: "INVALID_DATE_RANGE",
          message: "DATE(START) cannot be later than DATE(END).",
        })
      );
    }
    if (
      validateWorkLogSingleMonthRange({
        coverageStartDate: row.coverageStartDate,
        coverageEndDate: row.coverageEndDate,
      })
    ) {
      issues.push(
        buildWorkLogImportIssue({
          row,
          code: "CROSS_MONTH_DATE_RANGE",
          message: WORK_LOG_CROSS_MONTH_ERROR,
        })
      );
    }
    if (!row.employeeNo) {
      issues.push(
        buildWorkLogImportIssue({
          row,
          code: "MISSING_EMPLOYEE_NO",
          message: "Employee code is required.",
        })
      );
    }
    if (!row.orderNo) {
      issues.push(
        buildWorkLogImportIssue({
          row,
          code: "MISSING_ORDER_NO",
          message: "ORDER# is required.",
        })
      );
    } else if (/\s+&\s+/.test(row.orderNo)) {
      issues.push(
        buildWorkLogImportIssue({
          row,
          code: "MULTIPLE_ORDER_NUMBERS",
          message: `multiple order numbers were entered: ${row.orderNo} / style ${
            row.styleId || "(blank)"
          }`,
        })
      );
    }
    if (!row.styleId) {
      issues.push(
        buildWorkLogImportIssue({
          row,
          code: "MISSING_STYLE_ID",
          message: "STYLE is required.",
        })
      );
    }
    if (!row.processCode) {
      issues.push(
        buildWorkLogImportIssue({
          row,
          code: "MISSING_PROCESS_CODE",
          message: "JOB(process) is required.",
        })
      );
    }
    if (row.quantity <= 0) {
      issues.push(
        buildWorkLogImportIssue({
          row,
          code: "INVALID_QUANTITY",
          message: "JOB(quantity) must be greater than 0.",
        })
      );
    }
  });

  if (issues.length > 0) {
    return respondWithIssues();
  }

  const employeeNos = Array.from(
    new Set(
      importedRows
        .map((row) => resolveOptionalString(row.employeeNo, null))
        .filter((value): value is string => Boolean(value))
    )
  );
  const employees =
    employeeNos.length > 0
      ? await prisma.employee.findMany({
          where: {
            orgId: organization.id,
            employeeNo: { in: employeeNos },
            status: { in: ["ACTIVE", "TERMINATED"] },
          },
          select: {
            id: true,
            employeeNo: true,
            name: true,
            factoryId: true,
            factory: { select: { id: true, name: true } },
            joinedAt: true,
            leftAt: true,
          },
        })
      : [];
  const employeeByNo = new Map<string, any>();
  employees.forEach((employee) => {
    const employeeNo = normalizeEmployeeNo(employee?.employeeNo);
    if (!employeeNo || employeeByNo.has(employeeNo)) return;
    employeeByNo.set(employeeNo, employee);
  });

  importedRows.forEach((row) => {
    const employee = row.employeeNo ? employeeByNo.get(row.employeeNo) ?? null : null;
    if (!employee) {
      issues.push(
        buildWorkLogImportIssue({
          row,
          code: "EMPLOYEE_NOT_FOUND",
          message: `Employee code ${row.employeeNo || "(blank)"} was not found.`,
        })
      );
      return;
    }
    const importNameKey = normalizeComparableText(row.employeeName);
    const employeeNameKey = normalizeComparableText(employee?.name);
    if (importNameKey && employeeNameKey && importNameKey !== employeeNameKey) {
      issues.push(
        buildWorkLogImportIssue({
          row,
          code: "EMPLOYEE_NAME_MISMATCH",
          message: `Employee code ${row.employeeNo} belongs to ${resolveOptionalString(
            employee?.name,
            "another employee"
          )}, not ${row.employeeName}.`,
        })
      );
    }
  });

  if (issues.length > 0) {
    return respondWithIssues();
  }

  const employeeIds = employees
    .map((employee) => toPositiveIntOrNull(employee?.id))
    .filter((value): value is number => value !== null);
  const factoryScopes = await prisma.factory.findMany({ where: { orgId: organization.id }, select: { id: true, name: true } });
  const factoryScopeById = ensureArray(factoryScopes).reduce((map, factoryScope) => {
    const factoryId = toPositiveIntOrNull(factoryScope?.id);
    if (!factoryId || map.has(factoryId)) return map;
    map.set(factoryId, factoryScope);
    return map;
  }, new Map<number, any>());
  const preparedRows: Array<{
    row: (typeof importedRows)[number];
    employee: any;
    factoryScope: { id: number; name: string };
  }> = [];

  importedRows.forEach((row) => {
    const employee = row.employeeNo ? employeeByNo.get(row.employeeNo) ?? null : null;
    if (!employee || !row.coverageEndDate) return;
    const resolvedFactoryScope = resolveWorkLogImportFactoryScopeForEmployee({
      employee,
      coverageStartDate: row.coverageStartDate || row.coverageEndDate,
      coverageEndDate: row.coverageEndDate,
    });
    if (resolvedFactoryScope.error || !resolvedFactoryScope.factoryScope?.id) {
      issues.push(
        buildWorkLogImportIssue({
          row,
          code: "FACTORY_RESOLUTION_FAILED",
          message:
            resolvedFactoryScope.error ||
            "factory could not be resolved for the employee on the work date",
        })
      );
      return;
    }
    preparedRows.push({
      row,
      employee,
      factoryScope: resolvedFactoryScope.factoryScope,
    });
  });

  if (issues.length > 0) {
    return respondWithIssues();
  }

  const planFactoryIds = Array.from(
    new Set(preparedRows.map((item) => item.factoryScope.id))
  );
  const assignmentPlanFactoryIds = ensureArray(factoryScopes)
    .filter((factoryScope) => planFactoryIds.includes(factoryScope.id))
    .map((factoryScope) => toPositiveIntOrNull(factoryScope?.id))
    .filter((value): value is number => value !== null);
  const planOrderNos = Array.from(
    new Set(
      preparedRows
        .map((item) => resolveOptionalString(item.row.orderNo, null))
        .filter((value): value is string => Boolean(value))
    )
  );
  const [rawAssignmentPlans, assignmentCards] = await Promise.all([
    assignmentPlanFactoryIds.length > 0 && planOrderNos.length > 0
      ? findAssignmentPlansWithSelectFallback({
          where: {
            orgId: organization.id,
            factoryId: { in: assignmentPlanFactoryIds },
            // orderNo column dropped in Phase E - match through the
            // workOrder relation instead (workOrderId is populated for every
            // active plan by syncAssignmentPlanWorkOrderRefs).
            workOrder: { orderNumber: { in: planOrderNos } },
          },
          orderBy: [{ factoryId: "asc" }, { id: "asc" }],
          selectAttempts: [
            ASSIGNMENT_PLAN_SELECT_WITH_CLOSE,
            ASSIGNMENT_PLAN_SELECT_CORE,
            ASSIGNMENT_PLAN_SELECT_WITH_CLOSE_LEGACY,
            ASSIGNMENT_PLAN_SELECT_LEGACY,
          ],
          context: "work-logs:import",
        })
      : Promise.resolve([]),
    planOrderNos.length > 0
      ? prisma.assignmentCard.findMany({
          where: {
            orgId: organization.id,
            workOrder: { orderNumber: { in: planOrderNos } },
          },
          select: {
            id: true,
            styleId: true,
            workOrder: { select: { orderNumber: true } },
            style: { select: { id: true, code: true, name: true } },
          },
        })
      : Promise.resolve([]),
  ]);
  let assignmentPlans = rawAssignmentPlans;
  assignmentPlans = await attachLiveStyleProcessMirrorsToAssignmentPlans({
    orgId: organization.id,
    plans: assignmentPlans,
  });
  const assignmentCardsByOrderKey = ensureArray(assignmentCards).reduce(
    (map, card) => {
      const orderKey = normalizeComparableText(card?.workOrder?.orderNumber);
      if (!orderKey) return map;
      const bucket = map.get(orderKey) || [];
      bucket.push(card);
      map.set(orderKey, bucket);
      return map;
    },
    new Map<string, any[]>()
  );
  const assignmentCardsByOrderStyleKey = ensureArray(assignmentCards).reduce(
    (map, card) => {
      const orderKey = normalizeComparableText(card?.workOrder?.orderNumber);
      if (!orderKey) return map;
      resolveAssignmentPlanStyleQueryValues(card).forEach((value) => {
        const styleKey = normalizeComparableText(value);
        if (!styleKey) return;
        const key = buildWorkLogImportOrderStyleKey(orderKey, styleKey);
        const bucket = map.get(key) || [];
        bucket.push(card);
        map.set(key, bucket);
      });
      return map;
    },
    new Map<string, any[]>()
  );

  const matchedRows: Array<{
    row: (typeof importedRows)[number];
    employee: any;
    factoryScope: { id: number; name: string };
    plan: any;
    process: any;
  }> = [];

  preparedRows.forEach((item) => {
    const assignmentMatch = resolveWorkLogImportAssignmentCandidate({
      row: item.row,
      factoryId: item.factoryScope.id,
      plans: assignmentPlans,
      assignmentCardsByOrderKey,
      assignmentCardsByOrderStyleKey,
    });
    if (assignmentMatch.error || !assignmentMatch.plan || !assignmentMatch.process) {
      issues.push(
        buildWorkLogImportIssue({
          row: item.row,
          code: "ASSIGNMENT_MATCH_FAILED",
          message:
            assignmentMatch.error ||
            "assignment plan could not be matched from order/style/process.",
        })
      );
      return;
    }
    matchedRows.push({
      ...item,
      plan: assignmentMatch.plan,
      process: assignmentMatch.process,
    });
  });

  if (issues.length > 0) {
    return respondWithIssues();
  }

  const factoryIds = Array.from(new Set(matchedRows.map((item) => item.factoryScope.id)));
  const factories =
    factoryIds.length > 0
      ? await prisma.factory.findMany({
          where: { orgId: organization.id, id: { in: factoryIds } },
          select: {
            id: true,
            name: true,
            wagePerSecond: true,
            managementStartDate: true,
          },
        })
      : [];
  const factoryById = ensureArray(factories).reduce((map, factory) => {
    const factoryId = toPositiveIntOrNull(factory?.id);
    if (!factoryId || map.has(factoryId)) return map;
    map.set(factoryId, factory);
    return map;
  }, new Map<number, any>());

  const groups = new Map<
    string,
    {
      factoryScope: any;
      factory: any;
      rows: Array<(typeof importedRows)[number]>;
      records: any[];
      normalized?: any;
    }
  >();

  matchedRows.forEach((item) => {
    const factoryScope = factoryScopeById.get(item.factoryScope.id) ?? item.factoryScope;
    const factory = factoryById.get(item.factoryScope.id) ?? null;
    if (!factory) {
      issues.push(
        buildWorkLogImportIssue({
          row: item.row,
          code: "FACTORY_NOT_FOUND",
          message: "The employee's factory was not found.",
        })
      );
      return;
    }
    const groupKey = [
      item.factoryScope.id,
      item.row.coverageStartDate,
      item.row.coverageEndDate,
    ].join("::");
    const currentGroup = groups.get(groupKey) || {
      factoryScope,
      factory,
      rows: [],
      records: [],
    };
    currentGroup.rows.push(item.row);
    currentGroup.records.push({
      workerId: item.employee.id,
      factoryId: item.factoryScope.id,
      styleCode: resolveOptionalString(item.row.styleId, null),
      styleProcessId: toPositiveIntOrNull(item.process?.styleProcessId),
      processCode: resolveOptionalString(
        item.process?.processCode ?? item.row.processCode,
        null
      ),
      processName: resolveOptionalString(item.process?.processName, null),
      ctSeconds: Math.max(
        0,
        Math.round(Number(item.process?.ctSeconds ?? 0) || 0)
      ),
      quantity: Math.max(0, Math.round(Number(item.row.quantity ?? 0) || 0)),
      assignmentPlanId: toPositiveIntOrNull(item.plan?.id),
    });
    groups.set(groupKey, currentGroup);
  });

  if (issues.length > 0) {
    return respondWithIssues();
  }

  const validatedGroups: Array<{
    factoryScope: any;
    sourceRows: Array<(typeof importedRows)[number]>;
    normalized: any;
  }> = [];

  for (const group of groups.values()) {
    const payload = {
      workDate: group.rows[0]?.coverageEndDate ?? null,
      coverageStartDate: group.rows[0]?.coverageStartDate ?? null,
      coverageEndDate: group.rows[0]?.coverageEndDate ?? null,
      factoryId: group.factory?.id ?? null,
      factoryName: resolveOptionalString(group.factory?.name, null),


      factoryWagePerSecond: toOptionalFiniteNumber(group.factory?.wagePerSecond, null),
      ctBasis: "CT",
      workerCount: new Set(
        group.records
          .map((record) => toPositiveIntOrNull(record?.workerId))
          .filter((value): value is number => value !== null)
      ).size,
      itemCount: group.records.length,
      totalCtSeconds: group.records.reduce(
        (sum, record) =>
          sum +
          Math.max(0, Math.round(Number(record?.ctSeconds ?? 0) || 0)) *
            Math.max(0, Math.round(Number(record?.quantity ?? 0) || 0)),
        0
      ),
      note: null,
      records: group.records,
    };
    const normalized = normalizeWorkLogPayload(payload);
    const groupAnchorRow = group.rows[0] ?? {
      rowNumber: 0,
      sheetName: null,
    };
    const operationStartError = validateWorkLogOperationStartDateRange({
      coverageStartDate: normalized.coverageStartDate,
      coverageEndDate: normalized.coverageEndDate,
      operationStartDateKey: managementStartForFactory(group.factory.id),
    });
    if (operationStartError) {
      issues.push(
        buildWorkLogImportIssue({
          row: groupAnchorRow,
          code: "DATE_BEFORE_OPERATION_START",
          message: operationStartError,
        })
      );
      continue;
    }

    if (normalized.invalidWorkerRecordIndex >= 0) {
      const sourceRow =
        group.rows[normalized.invalidWorkerRecordIndex] ?? groupAnchorRow;
      issues.push(
        buildWorkLogImportIssue({
          row: sourceRow,
          code: "INVALID_WORKER",
          message: "Worker could not be resolved for this row.",
        })
      );
      continue;
    }

    const workerIds = collectWorkRecordWorkerIds(normalized.records);
    const workerFilterDateKey =
      normalizeDateKey(normalized.coverageStartDate) || normalized.displayDate;
    const employmentValidation = await validateWorkLogWorkerEmploymentWindow({
      orgId: organization.id,
      factoryId: normalized.factoryId,
      coverageStartDate: normalized.coverageStartDate,
      coverageEndDate: normalized.coverageEndDate,
      workerIds,
    });
    if (employmentValidation.error) {
      issues.push(
        buildWorkLogImportIssue({
          row: groupAnchorRow,
          code: "EMPLOYMENT_VALIDATION_FAILED",
          message: employmentValidation.error,
        })
      );
      continue;
    }
    if (employmentValidation.invalidWorkerIds.length > 0) {
      const invalidWorkerIdSet = new Set(employmentValidation.invalidWorkerIds);
      group.records.forEach((record, index) => {
        const workerId = toPositiveIntOrNull(record?.workerId);
        if (!workerId || !invalidWorkerIdSet.has(workerId)) return;
        issues.push(
          buildWorkLogImportIssue({
            row: group.rows[index] ?? groupAnchorRow,
            code: "EMPLOYMENT_MISMATCH",
            message: "Worker employment dates do not cover the imported period.",
          })
        );
      });
      continue;
    }

    normalized.records = normalized.records.map((record: any) => {
      const workerId = toPositiveIntOrNull(record?.workerId);
      const effectiveCoverage = workerId
        ? employmentValidation.coverageByWorkerId.get(workerId)
        : null;
      return {
        ...record,
        effectiveCoverageStartDate:
          effectiveCoverage?.effectiveStartDate ?? normalized.coverageStartDate,
        effectiveCoverageEndDate:
          effectiveCoverage?.effectiveEndDate ?? normalized.coverageEndDate,
      };
    });
    const factoryScopeValidation = await validateWorkLogFactoryScopeWorkers({
      orgId: organization.id,
      factoryId: normalized.factoryId,

      workDate: workerFilterDateKey,
      coverageEndDate: normalized.coverageEndDate,
      workerIds,
    });
    if (factoryScopeValidation.error) {
      issues.push(
        buildWorkLogImportIssue({
          row: groupAnchorRow,
          code: "FACTORY_VALIDATION_FAILED",
          message: factoryScopeValidation.error,
        })
      );
      continue;
    }
    if (factoryScopeValidation.missingWorkerIds.length > 0) {
      const missingWorkerIdSet = new Set(factoryScopeValidation.missingWorkerIds);
      group.records.forEach((record, index) => {
        const workerId = toPositiveIntOrNull(record?.workerId);
        if (!workerId || !missingWorkerIdSet.has(workerId)) return;
        issues.push(
          buildWorkLogImportIssue({
            row: group.rows[index] ?? groupAnchorRow,
            code: "FACTORY_WORKER_MISMATCH",
            message: "Worker does not belong to the selected factory for the imported period.",
          })
        );
      });
      continue;
    }

    // attachCanonicalFieldsToWorkRecords must run before syncWorkRecordRefs: it is what
    // resolves styleId/styleProcessId (e.g. from the matched AssignmentPlan CT snapshot
    // process for a freshly-imported row) in the first place. syncWorkRecordRefs only
    // trusts an already-resolved styleProcessId to re-derive processCode/processName from
    // StyleProcess and does not fall back to the caller-supplied processCode, so running it
    // first (the previous order) always wiped processCode back to null for import rows.
    normalized.records = await attachCanonicalFieldsToWorkRecords({
      orgId: organization.id,
      factoryId: factoryScopeValidation.factoryScope?.id ?? normalized.factoryId,
      records: normalized.records,
    });

    const missingAssignmentPlanLinkIndices =
      collectMissingWorkRecordAssignmentPlanLinkIndices(normalized.records);
    if (missingAssignmentPlanLinkIndices.length > 0) {
      missingAssignmentPlanLinkIndices.forEach((index) => {
        issues.push(
          buildWorkLogImportIssue({
            row: group.rows[index] ?? groupAnchorRow,
            code: "MISSING_ASSIGNMENT_PLAN",
            message: "Assignment plan link is required for every imported row.",
          })
        );
      });
      continue;
    }

    const combinedImport = combineImportedWorkRecords(normalized.records);
    const originalRows = group.rows;
    combinedImport.sourceIndices.forEach((indices: number[], index: number) => {
      if (indices.length < 2) return;
      const source = originalRows[indices[0]!];
      const matched = matchedRows.find((item) => item.row === source);
      const record = combinedImport.records[index];
      mergeGroups.push({
        source: "FILE", workDate: normalized.displayDate,
        workerName: matched?.employee?.name ?? "", employeeNo: matched?.employee?.employeeNo ?? "",
        orderNo: matched?.plan?.workOrder?.orderNumber ?? source?.orderNo ?? "",
        styleName: matched?.plan?.style?.name ?? "",
        processCode: matched?.process?.processCode ?? record.processCode ?? "",
        processName: matched?.process?.processName ?? record.processName ?? "",
        quantity: record.quantity,
        matchingRows: indices.map((i: number) => ({ sheetName: originalRows[i]?.sheetName, rowNumber: originalRows[i]?.rowNumber, quantity: normalized.records[i]?.quantity })),
      });
    });
    const allSourceRowsByRecord = combinedImport.sourceIndices.map((indices: number[]) => indices.map((i: number) => originalRows[i]));
    group.rows = combinedImport.sourceIndices.map((indices: number[]) => originalRows[indices[0]!]!);
    normalized.records = combinedImport.records;
    normalized.itemCount = normalized.records.length;
    const duplicateValidation = await validateWorkLogWorkerStyleProcessDuplicates({
      orgId: organization.id,
      workDate: normalized.displayDate,
      records: normalized.records,
    });
    if (duplicateValidation.error) {
      const duplicateError = duplicateValidation.error;
      const duplicateIssueRecords = [
        ...ensureArray(duplicateValidation.incomingDuplicateRows),
        ...ensureArray(duplicateValidation.conflictRows),
      ];
      if (duplicateIssueRecords.length > 0) {
        const emittedDuplicateIssueRowKeys = new Set<string>();
        duplicateIssueRecords.forEach((record: any) => {
          const recordIndex = normalized.records.indexOf(record);
          const sourceRow: any = group.rows[recordIndex] ?? groupAnchorRow;
          const rowKey = `${sourceRow?.sheetName ?? ""}:${sourceRow?.rowNumber ?? ""}`;
          if (emittedDuplicateIssueRowKeys.has(rowKey)) return;
          emittedDuplicateIssueRowKeys.add(rowKey);
          const signature = buildWorkRecordWorkerStyleProcessSignature(record);
          const matchingIndices = normalized.records.flatMap((candidate: any, index: number) =>
            buildWorkRecordWorkerStyleProcessSignature(candidate) === signature ? [index] : []
          );
          const matched = matchedRows.find((item) => item.row === sourceRow);
          const savedMatches = ensureArray((duplicateValidation as any).existingConflictRows).filter(
            (candidate) => buildWorkRecordWorkerStyleProcessSignature(candidate) === signature
          );
          const duplicate = {
            source: savedMatches.length ? "SAVED" : "FILE",
            workDate: normalized.displayDate,
            workerName: matched?.employee?.name ?? sourceRow?.employeeName ?? "",
            employeeNo: matched?.employee?.employeeNo ?? sourceRow?.employeeNo ?? "",
            orderNo: matched?.plan?.workOrder?.orderNumber ?? sourceRow?.orderNo ?? "",
            styleName: matched?.plan?.style?.name ?? "",
            processCode: matched?.process?.processCode ?? record.processCode ?? "",
            processName: matched?.process?.processName ?? record.processName ?? "",
            quantity: record.quantity,
            matchingRows: matchingIndices.flatMap((index: number) => ensureArray(allSourceRowsByRecord[index]).map((row: any) => ({ sheetName: row.sheetName, rowNumber: row.rowNumber, quantity: row.quantity }))),
            savedRecords: savedMatches.map((candidate) => ({
              workLogId: candidate.workLog?.id,
              workDate: candidate.workLog?.displayDate,
              factoryName: candidate.workLog?.factory?.name,
              quantity: candidate.quantity,
            })),
          };
          issues.push({
            ...buildWorkLogImportIssue({
              row: sourceRow,
              code: "DUPLICATE_WORK_RECORD",
              message: duplicateError,
            }),
            duplicate,
          });
        });
      } else {
        issues.push(
          buildWorkLogImportIssue({
            row: groupAnchorRow,
            code: "DUPLICATE_WORK_RECORD",
            message: duplicateError,
          })
        );
      }
      continue;
    }

    const allowCompletedAssignmentPlanIds =
      normalized.coverageEndDate < todayDateKey()
        ? collectWorkRecordAssignmentPlanIds(normalized.records)
        : [];
    const ctSnapshotValidation = await validateWorkLogAssignmentPlanCtSnapshot({
      orgId: organization.id,
      factoryId: factoryScopeValidation.factoryScope?.id ?? normalized.factoryId,
      records: normalized.records,
      allowCompletedAssignmentPlanIds,
    });
    if (ctSnapshotValidation.error) {
      issues.push(
        buildWorkLogImportIssue({
          row: groupAnchorRow,
          code: "CT_SNAPSHOT_VALIDATION_FAILED",
          message: ctSnapshotValidation.error,
        })
      );
      continue;
    }

    const payrollLockValidation = await validateAssignmentPlanPayrollLock({
      orgId: organization.id,
      assignmentPlanIds: collectWorkRecordAssignmentPlanIds(normalized.records),
    });
    if (payrollLockValidation.error) {
      issues.push(
        buildWorkLogImportIssue({
          row: groupAnchorRow,
          code: "PAYROLL_LOCKED",
          message: payrollLockValidation.error,
        })
      );
      continue;
    }
    normalized.note = buildWorkLogNoteWithEmploymentAdjustments({
      note: normalized.note,
      adjustments: employmentValidation.adjustments,
    });
    normalized.records = await syncWorkRecordRefs({
      orgId: organization.id,
      records: normalized.records,
    });
    const missingCanonicalRefIssues = collectMissingWorkRecordCanonicalRefIssues(
      normalized.records
    );
    if (missingCanonicalRefIssues.length > 0) {
      missingCanonicalRefIssues.forEach((issue) => {
        issues.push(
          buildWorkLogImportIssue({
            row: group.rows[issue.index] ?? groupAnchorRow,
            code: "MISSING_CANONICAL_WORK_RECORD_REF",
            message: `records[${issue.index}].${issue.field} is required`,
          })
        );
      });
      continue;
    }

    const dailyWorkerIds = await loadDailyRosterWorkerIds(prisma, organization.id, normalized.factoryId!, normalized.displayDate);
    const workedWorkerIds = new Set<number>(normalized.records.map((record: any) => record.workerId));
    if (dailyWorkerIds.some(id => !workedWorkerIds.has(id))) {
      issues.push(buildWorkLogImportIssue({ row: groupAnchorRow, code: 'DAILY_WORK_LOG_ROSTER_INCOMPLETE', message: 'Include every worker for this factory and day. Confirm workers without production in the daily work log screen.' }));
      continue;
    }
    validatedGroups.push({
      factoryScope: factoryScopeValidation.factoryScope ?? group.factoryScope,
      sourceRows: group.rows,
      normalized,
    });
  }

  if (issues.length > 0) {
    return respondWithIssues();
  }

  const seenImportSignatureByDisplayDate = new Map<
    string,
    { row: { rowNumber?: number | null; sheetName?: string | null } }
  >();
  validatedGroups.forEach((group) => {
    group.normalized.records.forEach((record: any, index: number) => {
      const signature = buildWorkRecordWorkerStyleProcessSignature(record);
      if (!signature) return;
      const displayDate = normalizeDateKey(group.normalized.displayDate) || "";
      const compositeKey = `${displayDate}::${signature}`;
      const sourceRow =
        group.sourceRows[index] ?? group.sourceRows[0] ?? { rowNumber: 0, sheetName: null };
      const previous = seenImportSignatureByDisplayDate.get(compositeKey);
      if (!previous) {
        seenImportSignatureByDisplayDate.set(compositeKey, { row: sourceRow });
        return;
      }
      issues.push(
        buildWorkLogImportIssue({
          row: sourceRow,
          code: "DUPLICATE_IMPORT_RECORD",
          message: `duplicate worker/assignment/process on ${displayDate} also appears in ${formatWorkLogImportIssueLocation(
            previous.row
          )}.`,
        })
      );
    });
  });

  if (issues.length > 0) {
    return respondWithIssues();
  }

  // Repeated rows inside this file are additive production, not duplicate
  // submissions. They have already been combined by canonical FK and coverage.
  // Saved-record conflicts still reject a re-upload; excess quantity is a remark.
  const updatedBy = await resolveWorkLogUpdatedBy(organization.id, req);
  const createImportTransaction = async (includeCoverage: boolean) =>
    prisma.$transaction(
      async (tx) => {
        // Review the whole file against current history while holding the order
        // locks. A changed target/history invalidates an earlier checkbox.
        const reviewItems: any[] = [];
        const comparisonItems: any[] = [];
        await appendWorkLogQuantityRemark({ db: tx, orgId: organization.id,
          records: validatedGroups.flatMap(group => group.normalized.records.map((record: any) => ({ ...record, coverageEndDate: group.normalized.coverageEndDate || group.normalized.displayDate }))), note: null, reviewItems, comparisonItems });
        const approvedKeys = new Set(ensureArray(req.body?.approvedQuantityKeys).filter(key => typeof key === "string"));
        if (reviewItems.some(item => !approvedKeys.has(item.key))) {
          throw Object.assign(new Error("Quantity review required"), { quantityReviewItems: reviewItems,
            quantityComparisonItems: comparisonItems.filter(row => reviewItems.some(item => item.orderId === row.orderId && item.styleId === row.styleId)) });
        }
        const approvedAt = new Date().toISOString();
        if (reviewItems.length && !updatedBy) throw createHttpError(403, "An authenticated reviewer is required.");
        const quantityApprovalText = `이상 없음 승인: ${updatedBy} / ${approvedAt}.`;
        const createdWorkLogIds: number[] = [];
        for (const group of validatedGroups) {
          const {
            records,
            invalidWorkerRecordIndex: _invalidWorkerRecordIndex,
            factoryName: _factoryName,
            ...workLogData
          } = group.normalized;
          const reviewedNotes = reviewItems.filter(item => records.some((record: any) =>
            item.assignmentPlanIds.includes(record.assignmentPlanId) && record.styleProcessId === item.styleProcessId
          )).map(item => item.description + ' ' + quantityApprovalText);
          workLogData.note = reviewedNotes.length
            ? [workLogData.note, '[초과 생산 승인]\n' + reviewedNotes.join('\n') + '\n[/초과 생산 승인]'].filter(Boolean).join('\n')
            : await appendWorkLogQuantityRemark({ db: tx, orgId: organization.id, records, note: workLogData.note });
          const createData = {
            orgId: organization.id,
            ...buildWorkLogWriteDataWithOptionalCoverage(workLogData, {
              includeCoverage,
            }),
            updatedBy,
            records: Prisma.DbNull,
          } as unknown as Prisma.WorkLogUncheckedCreateInput;
          await assertEmployeeWorkLogCoverageAvailable(tx, organization.id, group.normalized);
          const next = await tx.workLog.create({
            data: createData,
            select: { id: true },
          });
          if (records.length > 0) {
            await tx.workRecord.createMany({
              data: records.map((record: any) =>
                buildCanonicalWorkRecordWriteData({
                  orgId: organization.id,
                  workLogId: next.id,
                  record,
                  defaultCoverageStartDate: group.normalized.coverageStartDate,
                  defaultCoverageEndDate: group.normalized.coverageEndDate,
                })
              ),
            });
          }
          await saveDailyWorkerReviews(tx, organization.id, next.id, group.normalized,
            [...new Set(records.map((record: any) => record.workerId))].map(workerId => ({ workerId, noWork: false })), true);
          createdWorkLogIds.push(next.id);
        }
        return createdWorkLogIds;
      },
      { timeout: 30000 }
    );

  let createdWorkLogIds: number[] = [];
  try {
    createdWorkLogIds = await createImportTransaction(true);
  } catch (error) {
    if (Array.isArray((error as any)?.quantityReviewItems)) {
      return res.json({ ok: true, requiresQuantityReview: true, quantityReviewItems: (error as any).quantityReviewItems, quantityComparisonItems: (error as any).quantityComparisonItems });
    }
    if (!isWorkLogCoverageMissingColumnError(error)) throw error;
    console.warn(
      `[work-logs:import] orgId=${organization.id} missing work-log coverage columns; retrying import without coverage fields`
    );
    createdWorkLogIds = await createImportTransaction(false);
  }

  const importedRecords = validatedGroups.flatMap((group) => ensureArray(group.normalized.records));

  await trySyncAssignmentPlanSideEffectsAfterWorkLogMutation({
    orgId: organization.id,
    assignmentPlanIds: collectWorkRecordAssignmentPlanIds(importedRecords),
    mode: "create",
  });

  res.status(201).json({
    ok: true,
    createdCount: createdWorkLogIds.length,
    recordCount: importedRecords.length,
    workLogIds: createdWorkLogIds,
    mergedRowGroups: mergeGroups,
    warnings: null,
  });
});

// Outsourcing (recordKind=OUTSOURCING) create path for POST /work-logs.
// Parallel to the employee create path below, but skips everything that only
// makes sense for employees (employment validation and CT snapshot/payroll-lock
// checks - outsourcing has no CT and
// never participates in payroll).
const handleCreateOutsourcedWorkLog = async ({
  req,
  res,
  organization,
  normalized,
  trace,
}: {
  req: Request;
  res: Response;
  organization: any;
  normalized: any;
  trace: any;
}) => {
  const crossMonthRangeError = validateWorkLogSingleMonthRange({
    coverageStartDate: normalized.coverageStartDate,
    coverageEndDate: normalized.coverageEndDate,
  });
  if (crossMonthRangeError) {
    return res.status(400).json({ ok: false, error: crossMonthRangeError });
  }
  if (normalized.invalidWorkerRecordIndex >= 0) {
    return res.status(400).json({
      ok: false,
      error: translateWorkLogErrorMessage(
        `records[${normalized.invalidWorkerRecordIndex}].outsourcingPartnerId is required`
      ),
    });
  }
  if (!toPositiveIntOrNull(normalized.factoryId)) return res.status(400).json({ ok: false, error: translateWorkLogErrorMessage("factoryId is required") });
  let validatedFactory: any = null;
  if (normalized.factoryId !== null) {
    validatedFactory = await prisma.factory.findFirst({
      where: { id: normalized.factoryId, orgId: organization.id },
    });
    if (!validatedFactory) {
      return res
        .status(404)
        .json({ ok: false, error: translateWorkLogErrorMessage("factory not found") });
    }
  }
  const operationStartError = validateWorkLogOperationStartDateRange({
    coverageStartDate: normalized.coverageStartDate,
    coverageEndDate: normalized.coverageEndDate,
    operationStartDateKey: (await loadManagementPeriod(prisma,organization.id,validatedFactory.id)).startDate,
  });
  if (operationStartError) {
    return res.status(400).json({ ok: false, error: operationStartError });
  }
  updateWorkLogMutationTrace(trace, "factory-validated", { factoryId: normalized.factoryId });

  normalized.records = await attachCanonicalFieldsToWorkRecords({
    orgId: organization.id,
    factoryId: normalized.factoryId,
    records: normalized.records,
  });
  const missingAssignmentPlanLinkIndices = collectMissingWorkRecordAssignmentPlanLinkIndices(
    normalized.records
  );
  if (missingAssignmentPlanLinkIndices.length > 0) {
    return res.status(400).json({
      ok: false,
      error: translateWorkLogErrorMessage(
        `records[${missingAssignmentPlanLinkIndices[0]}].assignmentPlanId is required`
      ),
    });
  }
  const duplicateValidation = await validateWorkLogWorkerStyleProcessDuplicates({
    orgId: organization.id,
    workDate: normalized.displayDate,
    records: normalized.records,
    recordKind: "OUTSOURCING",
  });
  if (duplicateValidation.error) {
    return res
      .status(duplicateValidation.status)
      .json({ ok: false, error: translateWorkLogErrorMessage(duplicateValidation.error) });
  }
  updateWorkLogMutationTrace(trace, "duplicates-validated");

  normalized.records = await syncOutsourcedRecordRefs({
    orgId: organization.id,
    records: normalized.records,
  });
  const missingCanonicalRefIssues = collectMissingWorkRecordCanonicalRefIssues(
    normalized.records
  );
  if (missingCanonicalRefIssues.length > 0) {
    const issue = missingCanonicalRefIssues[0]!;
    return res.status(400).json({
      ok: false,
      error: translateWorkLogErrorMessage(`records[${issue.index}].${issue.field} is required`),
    });
  }
  updateWorkLogMutationTrace(trace, "refs-synced", {
    payload: summarizeWorkLogPayloadForDebug(normalized),
  });
  const assignmentScope = {
    orgId: organization.id, factoryId: normalized.factoryId, records: normalized.records,
    workDate: normalized.displayDate,
    resolveSnapshot: (plan: any, workDate: string) => toWorkLogContextAssignmentResponse({ ...plan, _workLogContextDateKey: workDate }).assignmentCtSnapshot,
  };
  await assertOutsourcedAssignmentScope({ ...assignmentScope, db: prisma, existingRecords: [] });
  const updatedBy = await resolveWorkLogUpdatedBy(organization.id, req);

  const {
    records,
    invalidWorkerRecordIndex: _invalidWorkerRecordIndex,
    factoryName: _factoryName,
    ...workLogData
  } = normalized;
  const createWorkLogTransaction = async (includeCoverage: boolean) =>
    prisma.$transaction(async (tx) => {
      await assertOutsourcedAssignmentScope({ ...assignmentScope, db: tx, lock: true });
      workLogData.note = await reviewWorkLogQuantityBeforeSave({ db: tx, orgId: organization.id, records, note: workLogData.note }, req);
      const next = await tx.workLog.create({
        data: {
          orgId: organization.id,
          ...buildWorkLogWriteDataWithOptionalCoverage(workLogData, { includeCoverage }),
          updatedBy,
          records: Prisma.DbNull,
        } as unknown as Prisma.WorkLogUncheckedCreateInput,
        select: { id: true },
      });
      if (records.length > 0) {
        await tx.outsourcedWorkRecord.createMany({
          data: records.map((record: any) =>
            buildCanonicalOutsourcedRecordWriteData({
              orgId: organization.id,
              workLogId: next.id,
              record,
            })
          ),
        });
      }
      return next;
    }, { timeout: 30000 });
  let created: any;
  try {
    created = await createWorkLogTransaction(true);
  } catch (error) {
    if (!isWorkLogCoverageMissingColumnError(error)) throw error;
    created = await createWorkLogTransaction(false);
  }
  trace.workLogId = created.id;
  updateWorkLogMutationTrace(trace, "transaction-committed", { workLogId: created.id });

  const createdWithRecords = await fetchWorkLogByIdWithRecordsSafe({
    orgId: organization.id,
    workLogId: created.id,
    recordSelect: OUTSOURCED_WORK_RECORD_WITH_REFS_INCLUDE,
    recordRelationName: "outsourcedWorkRecords",
    warnLabel: "work-logs:create-outsourced:readback",
  });

  const createdPlanIds = collectWorkRecordAssignmentPlanIds(normalized.records);
  await trySyncAssignmentPlanSideEffectsAfterWorkLogMutation({
    orgId: organization.id,
    assignmentPlanIds: createdPlanIds,
    mode: "create",
  });
  res.status(201).json({
    ...(await toWorkLogResponse(createdWithRecords ?? created, { orgId: organization.id })),
    warnings: null,
  });
};

// Outsourcing (recordKind=OUTSOURCING) update path for PUT /work-logs/:id.
// Parallel to handleCreateOutsourcedWorkLog above.
const handleUpdateOutsourcedWorkLog = async ({
  req,
  res,
  organization,
  id,
  normalized,
  trace,
}: {
  req: Request;
  res: Response;
  organization: any;
  id: number;
  normalized: any;
  trace: any;
}) => {
  const existing = await prisma.workLog.findFirst({
    where: { id, orgId: organization.id },
    select: {
      id: true,
      displayDate: true,
      outsourcedWorkRecords: { select: { assignmentPlanId: true, styleId: true, styleProcessId: true, outsourcingPartnerId: true } },
    },
  });
  if (!existing) {
    return res
      .status(404)
      .json({ ok: false, error: translateWorkLogErrorMessage("work log not found") });
  }
  const crossMonthRangeError = validateWorkLogSingleMonthRange({
    coverageStartDate: normalized.coverageStartDate,
    coverageEndDate: normalized.coverageEndDate,
  });
  if (crossMonthRangeError) {
    return res.status(400).json({ ok: false, error: crossMonthRangeError });
  }
  if (normalized.invalidWorkerRecordIndex >= 0) {
    return res.status(400).json({
      ok: false,
      error: translateWorkLogErrorMessage(
        `records[${normalized.invalidWorkerRecordIndex}].outsourcingPartnerId is required`
      ),
    });
  }
  if (!toPositiveIntOrNull(normalized.factoryId)) return res.status(400).json({ ok: false, error: translateWorkLogErrorMessage("factoryId is required") });
  let validatedFactory: any = null;
  if (normalized.factoryId !== null) {
    validatedFactory = await prisma.factory.findFirst({
      where: { id: normalized.factoryId, orgId: organization.id },
    });
    if (!validatedFactory) {
      return res
        .status(404)
        .json({ ok: false, error: translateWorkLogErrorMessage("factory not found") });
    }
  }
  const operationStartError = validateWorkLogOperationStartDateRange({
    coverageStartDate: normalized.coverageStartDate,
    coverageEndDate: normalized.coverageEndDate,
    operationStartDateKey: (await loadManagementPeriod(prisma,organization.id,validatedFactory.id)).startDate,
  });
  if (operationStartError) {
    return res.status(400).json({ ok: false, error: operationStartError });
  }
  updateWorkLogMutationTrace(trace, "factory-validated", { factoryId: normalized.factoryId });

  normalized.records = await attachCanonicalFieldsToWorkRecords({
    orgId: organization.id,
    factoryId: normalized.factoryId,
    records: normalized.records,
  });
  const missingAssignmentPlanLinkIndices = collectMissingWorkRecordAssignmentPlanLinkIndices(
    normalized.records
  );
  if (missingAssignmentPlanLinkIndices.length > 0) {
    return res.status(400).json({
      ok: false,
      error: translateWorkLogErrorMessage(
        `records[${missingAssignmentPlanLinkIndices[0]}].assignmentPlanId is required`
      ),
    });
  }
  const duplicateValidation = await validateWorkLogWorkerStyleProcessDuplicates({
    orgId: organization.id,
    workDate: normalized.displayDate,
    records: normalized.records,
    excludedWorkLogId: existing.id,
    recordKind: "OUTSOURCING",
  });
  if (duplicateValidation.error) {
    return res
      .status(duplicateValidation.status)
      .json({ ok: false, error: translateWorkLogErrorMessage(duplicateValidation.error) });
  }
  updateWorkLogMutationTrace(trace, "duplicates-validated");
  const previousPlanIds = normalizePlanIdList(
    ensureArray(existing?.outsourcedWorkRecords).map((row) => row?.assignmentPlanId)
  );

  normalized.records = await syncOutsourcedRecordRefs({
    orgId: organization.id,
    records: normalized.records,
  });
  const missingCanonicalRefIssues = collectMissingWorkRecordCanonicalRefIssues(
    normalized.records
  );
  if (missingCanonicalRefIssues.length > 0) {
    const issue = missingCanonicalRefIssues[0]!;
    return res.status(400).json({
      ok: false,
      error: translateWorkLogErrorMessage(`records[${issue.index}].${issue.field} is required`),
    });
  }
  updateWorkLogMutationTrace(trace, "refs-synced", {
    payload: summarizeWorkLogPayloadForDebug(normalized),
  });
  const assignmentScope = {
    orgId: organization.id, factoryId: normalized.factoryId, records: normalized.records,
    workDate: normalized.displayDate,
    resolveSnapshot: (plan: any, workDate: string) => toWorkLogContextAssignmentResponse({ ...plan, _workLogContextDateKey: workDate }).assignmentCtSnapshot,
  };
  await assertOutsourcedAssignmentScope({ ...assignmentScope, db: prisma, existingRecords: existing.outsourcedWorkRecords });
  const updatedBy = await resolveWorkLogUpdatedBy(organization.id, req);

  const {
    records,
    invalidWorkerRecordIndex: _invalidWorkerRecordIndex,
    factoryName: _factoryName,
    ...workLogData
  } = normalized;
  const updateWorkLogTransaction = async (includeCoverage: boolean) =>
    prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "WorkLog" WHERE id=${existing.id} AND "orgId"=${organization.id} FOR UPDATE`;
      const currentRecords = await tx.outsourcedWorkRecord.findMany({ where: { orgId: organization.id, workLogId: existing.id } });
      await assertOutsourcedAssignmentScope({ ...assignmentScope, db: tx, existingRecords: currentRecords, lock: true });
      workLogData.note = await reviewWorkLogQuantityBeforeSave({ db: tx, orgId: organization.id, records, note: workLogData.note, excludedWorkLogId: existing.id }, req);
      await saveOutsourcedRecordEdits({ db: tx, orgId: organization.id, workLogId: existing.id, nextLog: workLogData,
        rows: records.map((record: any) => ({ ...buildCanonicalOutsourcedRecordWriteData({ orgId: organization.id, workLogId: existing.id, record }), sourceRecordId: record.sourceRecordId })) });
      const next = await tx.workLog.update({
        where: { id: existing.id },
        data: {
          ...buildWorkLogWriteDataWithOptionalCoverage(workLogData, { includeCoverage }),
          updatedBy,
          records: Prisma.DbNull,
        },
        select: { id: true },
      });
      return next;
    }, { timeout: 30000 });
  let updated: any;
  try {
    updated = await updateWorkLogTransaction(true);
  } catch (error) {
    if (!isWorkLogCoverageMissingColumnError(error)) throw error;
    updated = await updateWorkLogTransaction(false);
  }
  trace.workLogId = updated.id;
  updateWorkLogMutationTrace(trace, "transaction-committed", { workLogId: updated.id });

  const updatedWithRecords = await fetchWorkLogByIdWithRecordsSafe({
    orgId: organization.id,
    workLogId: updated.id,
    recordSelect: OUTSOURCED_WORK_RECORD_WITH_REFS_INCLUDE,
    recordRelationName: "outsourcedWorkRecords",
    warnLabel: "work-logs:update-outsourced:readback",
  });

  const nextPlanIds = collectWorkRecordAssignmentPlanIds(normalized.records);
  const touchedPlanIds = normalizePlanIdList([...previousPlanIds, ...nextPlanIds]);
  await trySyncAssignmentPlanSideEffectsAfterWorkLogMutation({
    orgId: organization.id,
    assignmentPlanIds: touchedPlanIds,
    mode: "update",
  });
  res.json({
    ...(await toWorkLogResponse(updatedWithRecords ?? updated, { orgId: organization.id })),
    warnings: null,
  });
};

app.post("/work-logs", async (req, res) => {
  const accessContext = await requireOrgRole(req, res, { allowedRoles: ORG_MANAGEMENT_ROLES });
  if (!accessContext) return;
  const { organization } = accessContext;

  const trace = createWorkLogMutationTrace({
    req,
    mode: "create",
    payload: req.body ?? {},
  });
  const normalized = normalizeWorkLogPayload(req.body ?? {});
  updateWorkLogMutationTrace(trace, "normalized", summarizeWorkLogPayloadForDebug(normalized));
  if (normalized.recordKind === "OUTSOURCING") {
    return handleCreateOutsourcedWorkLog({ req, res, organization, normalized, trace });
  }
  const dailyCoverageError = validateEmployeeWorkLogDailyCoverage({ ...normalized, allowPeriod: req.body?.entryMode === 'period_summary', coverageStartDate: normalizeDateKey(req.body?.coverageStartDate) || normalized.coverageStartDate });
  if (dailyCoverageError) return res.status(400).json({ ok: false, error: dailyCoverageError });
  const crossMonthRangeError = validateWorkLogSingleMonthRange({
    coverageStartDate: normalized.coverageStartDate,
    coverageEndDate: normalized.coverageEndDate,
  });
  if (crossMonthRangeError) {
    return res.status(400).json({
      ok: false,
      error: crossMonthRangeError,
    });
  }
  if (normalized.invalidWorkerRecordIndex >= 0) {
    return res.status(400).json({
      ok: false,
      error: translateWorkLogErrorMessage(
        `records[${normalized.invalidWorkerRecordIndex}].workerId is required`
      ),
    });
  }
  let validatedFactory: any = null;
  if (normalized.factoryId !== null) {
    validatedFactory = await prisma.factory.findFirst({
      where: { id: normalized.factoryId, orgId: organization.id },
    });
    if (!validatedFactory) {
      return res
        .status(404)
        .json({ ok: false, error: translateWorkLogErrorMessage("factory not found") });
    }
  }
  const operationStartError = validateWorkLogOperationStartDateRange({
    coverageStartDate: normalized.coverageStartDate,
    coverageEndDate: normalized.coverageEndDate,
    operationStartDateKey: (await loadManagementPeriod(prisma,organization.id,validatedFactory.id)).startDate,
  });
  if (operationStartError) {
    return res.status(400).json({
      ok: false,
      error: operationStartError,
    });
  }
  updateWorkLogMutationTrace(trace, "factory-validated", {
    factoryId: normalized.factoryId,
  });
  const workerIds = collectWorkRecordWorkerIds(normalized.records);
  const workerFilterDateKey = normalizeDateKey(normalized.coverageStartDate) || normalized.displayDate;
  const employmentValidation = await validateWorkLogWorkerEmploymentWindow({
    orgId: organization.id,
    factoryId: normalized.factoryId,
    coverageStartDate: normalized.coverageStartDate,
    coverageEndDate: normalized.coverageEndDate,
    workerIds,
  });
  if (employmentValidation.error) {
    return res
      .status(employmentValidation.status)
      .json({ ok: false, error: translateWorkLogErrorMessage(employmentValidation.error) });
  }
  if (employmentValidation.invalidWorkerIds.length > 0) {
    return res.status(400).json({
      ok: false,
      error: translateWorkLogErrorMessage(
        `worker employment mismatch for workDate (${employmentValidation.invalidWorkerIds.join(",")})`
      ),
    });
  }
  updateWorkLogMutationTrace(trace, "employment-validated", {
    workerIds,
    workerFilterDateKey,
    adjustmentCount: employmentValidation.adjustments.length,
  });
  normalized.records = normalized.records.map((record: any) => {
    const workerId = toPositiveIntOrNull(record?.workerId);
    const effectiveCoverage = workerId
      ? employmentValidation.coverageByWorkerId.get(workerId)
      : null;
    return {
      ...record,
      effectiveCoverageStartDate:
        effectiveCoverage?.effectiveStartDate ?? normalized.coverageStartDate,
      effectiveCoverageEndDate:
        effectiveCoverage?.effectiveEndDate ?? normalized.coverageEndDate,
    };
  });
  const factoryScopeValidation = await validateWorkLogFactoryScopeWorkers({
    orgId: organization.id,
    factoryId: normalized.factoryId,

    workDate: workerFilterDateKey,
    coverageEndDate: normalized.coverageEndDate,
    workerIds,
  });
  if (factoryScopeValidation.error) {
    return res
      .status(factoryScopeValidation.status)
      .json({ ok: false, error: translateWorkLogErrorMessage(factoryScopeValidation.error) });
  }
  if (factoryScopeValidation.missingWorkerIds.length > 0) {
    return res.status(400).json({
      ok: false,
      error: translateWorkLogErrorMessage(
        `factory worker mismatch for workDate (${factoryScopeValidation.missingWorkerIds.join(",")})`
      ),
    });
  }
  updateWorkLogMutationTrace(trace, "factory-validated", {
    factoryId: factoryScopeValidation.factoryScope?.id ?? normalized.factoryId ?? null,
    factoryName: factoryScopeValidation.factoryScope?.name ?? null,
  });
  // attachCanonicalFieldsToWorkRecords must run before syncWorkRecordRefs: it is what
  // resolves styleId/styleProcessId in the first place, and syncWorkRecordRefs only
  // trusts an already-resolved styleProcessId (no fallback to caller-supplied processCode).
  normalized.records = await attachCanonicalFieldsToWorkRecords({
    orgId: organization.id,
    factoryId: factoryScopeValidation.factoryScope?.id ?? normalized.factoryId,
    records: normalized.records,
  });
  const missingAssignmentPlanLinkIndices = collectMissingWorkRecordAssignmentPlanLinkIndices(
    normalized.records
  );
  if (missingAssignmentPlanLinkIndices.length > 0) {
    return res.status(400).json({
      ok: false,
      error: translateWorkLogErrorMessage(
        `records[${missingAssignmentPlanLinkIndices[0]}].assignmentPlanId is required`
      ),
    });
  }
  const duplicateValidation = await validateWorkLogWorkerStyleProcessDuplicates({
    orgId: organization.id,
    workDate: normalized.displayDate,
    records: normalized.records,
  });
  if (duplicateValidation.error) {
    return res
      .status(duplicateValidation.status)
      .json({ ok: false, error: translateWorkLogErrorMessage(duplicateValidation.error) });
  }
  updateWorkLogMutationTrace(trace, "duplicates-validated");
  const ctSnapshotValidation = await validateWorkLogAssignmentPlanCtSnapshot({
    orgId: organization.id,
    factoryId: factoryScopeValidation.factoryScope?.id ?? normalized.factoryId,
    records: normalized.records,
    allowCompletedAssignmentPlanIds: [],
  });
  if (ctSnapshotValidation.error) {
    return res
      .status(ctSnapshotValidation.status)
      .json({ ok: false, error: translateWorkLogErrorMessage(ctSnapshotValidation.error) });
  }
  updateWorkLogMutationTrace(trace, "ct-snapshot-validated");
  const payrollLockValidation = await validateAssignmentPlanPayrollLock({
    orgId: organization.id,
    assignmentPlanIds: collectWorkRecordAssignmentPlanIds(normalized.records),
  });
  if (payrollLockValidation.error) {
    return res.status(payrollLockValidation.status).json({
      ok: false,
      error: translateWorkLogErrorMessage(payrollLockValidation.error),
    });
  }
  updateWorkLogMutationTrace(trace, "payroll-lock-validated");
  normalized.note = buildWorkLogNoteWithEmploymentAdjustments({
    note: normalized.note,
    adjustments: employmentValidation.adjustments,
  });
  normalized.records = await syncWorkRecordRefs({
    orgId: organization.id,
    records: normalized.records,
  });
  updateWorkLogMutationTrace(trace, "refs-synced", {
    payload: summarizeWorkLogPayloadForDebug(normalized),
  });
  const missingCanonicalRefIssues = collectMissingWorkRecordCanonicalRefIssues(
    normalized.records
  );
  if (missingCanonicalRefIssues.length > 0) {
    const issue = missingCanonicalRefIssues[0]!;
    return res.status(400).json({
      ok: false,
      error: translateWorkLogErrorMessage(
        `records[${issue.index}].${issue.field} is required`
      ),
    });
  }
  updateWorkLogMutationTrace(trace, "canonical-fields-attached", {
    payload: summarizeWorkLogPayloadForDebug(normalized),
  });
  logWorkLogRecordTrace(
    `[work-logs:create] req=${trace.requestId} step=canonical-fields-attached`,
    normalized.records
  );
  const updatedBy = await resolveWorkLogUpdatedBy(organization.id, req);
  updateWorkLogMutationTrace(trace, "updated-by-resolved", {
    updatedBy,
  });

  const {
    records,
    invalidWorkerRecordIndex: _invalidWorkerRecordIndex,
    factoryName: _factoryName,
    ...workLogData
  } = normalized;
  const createWorkLogTransaction = async (includeCoverage: boolean) =>
    prisma.$transaction(async (tx) => {
      workLogData.note = await reviewWorkLogQuantityBeforeSave({ db: tx, orgId: organization.id, records, note: workLogData.note }, req);
      await assertEmployeeWorkLogCoverageAvailable(tx, organization.id, normalized);
      const next = await tx.workLog.create({
        data: {
          orgId: organization.id,
          ...buildWorkLogWriteDataWithOptionalCoverage(workLogData, { includeCoverage }),
          updatedBy,
          records: Prisma.DbNull,
        },
        select: { id: true },
      });

      if (records.length > 0) {
        await tx.workRecord.createMany({
          data: records.map((record: any) =>
            buildCanonicalWorkRecordWriteData({
              orgId: organization.id,
              workLogId: next.id,
              record,
              defaultCoverageStartDate: normalized.coverageStartDate,
              defaultCoverageEndDate: normalized.coverageEndDate,
            })
          ),
        });
      }

      await saveDailyWorkerReviews(tx, organization.id, next.id, normalized, undefined, true);
      return next;
    }, { timeout: 30000 });
  let created: any;
  try {
    created = await createWorkLogTransaction(true);
  } catch (error) {
    if (!isWorkLogCoverageMissingColumnError(error)) throw error;
    console.warn(
      `[work-logs:create] orgId=${organization.id} missing work-log coverage columns; retrying create without coverage fields`
    );
    created = await createWorkLogTransaction(false);
  }
  trace.workLogId = created.id;
  updateWorkLogMutationTrace(trace, "transaction-committed", {
    workLogId: created.id,
  });
  const createdWithRecords = await fetchWorkLogByIdWithRecordsSafe({
    orgId: organization.id,
    workLogId: created.id,
    recordSelect: WORK_RECORD_WITH_REFS_INCLUDE,
    warnLabel: "work-logs:create:readback",
  });
  updateWorkLogMutationTrace(trace, "readback-loaded", {
    workLogId: created.id,
    hasReadback: Boolean(createdWithRecords),
  });

  updateWorkLogMutationTrace(trace, "order-sync-finished");
  const createdPlanIds = collectWorkRecordAssignmentPlanIds(normalized.records);
  await trySyncAssignmentPlanSideEffectsAfterWorkLogMutation({
    orgId: organization.id,
    assignmentPlanIds: createdPlanIds,
    mode: "create",
  });
  updateWorkLogMutationTrace(trace, "assignment-side-effects-finished", {
    assignmentPlanIds: createdPlanIds,
  });
  updateWorkLogMutationTrace(trace, "response-ready", {
    workLogId: created.id,
  });
  res.status(201).json({
    ...(await toWorkLogResponse(createdWithRecords ?? created, {
      orgId: organization.id,
    })),
    warnings: null,
  });
});

app.put("/work-logs/:id", async (req, res) => {
  const accessContext = await requireOrgRole(req, res, { allowedRoles: ORG_MANAGEMENT_ROLES });
  if (!accessContext) return;
  const { organization } = accessContext;

  const id = Number(req.params.id);
  if (!Number.isFinite(id)) {
    return res
      .status(400)
      .json({ ok: false, error: translateWorkLogErrorMessage("invalid id") });
  }

  const trace = createWorkLogMutationTrace({
    req,
    mode: "update",
    payload: req.body ?? {},
    workLogId: id,
  });
  const existing = await prisma.workLog.findFirst({
    where: { id, orgId: organization.id },
    select: {
      id: true,
      displayDate: true,
      factoryId: true,
      coverageStartDate: true,
      coverageEndDate: true,
      recordKind: true,
      workRecords: {
        select: {
          assignmentPlanId: true,
        },
      },
    },
  });
  if (!existing) {
    return res
      .status(404)
      .json({ ok: false, error: translateWorkLogErrorMessage("work log not found") });
  }
  const normalized = normalizeWorkLogPayload(req.body ?? {}, existing);
  if (normalized.recordKind !== existing.recordKind) return res.status(400).json({ ok: false, error: 'The work log record kind cannot be changed.' });
  updateWorkLogMutationTrace(trace, "normalized", summarizeWorkLogPayloadForDebug(normalized));
  if (normalized.recordKind === "OUTSOURCING") {
    return handleUpdateOutsourcedWorkLog({ req, res, organization, id, normalized, trace });
  }
  const dailyCoverageError = validateEmployeeWorkLogDailyCoverage({ ...normalized, allowPeriod: req.body?.entryMode === 'period_summary', coverageStartDate: normalizeDateKey(req.body?.coverageStartDate) || normalized.coverageStartDate, existing });
  if (dailyCoverageError) return res.status(400).json({ ok: false, error: dailyCoverageError });
  const crossMonthRangeError = validateWorkLogSingleMonthRange({
    coverageStartDate: normalized.coverageStartDate,
    coverageEndDate: normalized.coverageEndDate,
  });
  if (crossMonthRangeError) {
    return res.status(400).json({
      ok: false,
      error: crossMonthRangeError,
    });
  }
  if (normalized.invalidWorkerRecordIndex >= 0) {
    return res.status(400).json({
      ok: false,
      error: translateWorkLogErrorMessage(
        `records[${normalized.invalidWorkerRecordIndex}].workerId is required`
      ),
    });
  }
  let validatedFactory: any = null;
  if (normalized.factoryId !== null) {
    validatedFactory = await prisma.factory.findFirst({
      where: { id: normalized.factoryId, orgId: organization.id },
    });
    if (!validatedFactory) {
      return res
        .status(404)
        .json({ ok: false, error: translateWorkLogErrorMessage("factory not found") });
    }
  }
  const operationStartError = validateWorkLogOperationStartDateRange({
    coverageStartDate: normalized.coverageStartDate,
    coverageEndDate: normalized.coverageEndDate,
    operationStartDateKey: (await loadManagementPeriod(prisma,organization.id,validatedFactory.id)).startDate,
  });
  if (operationStartError) {
    return res.status(400).json({
      ok: false,
      error: operationStartError,
    });
  }
  updateWorkLogMutationTrace(trace, "factory-validated", {
    factoryId: normalized.factoryId,
  });
  const workerIds = collectWorkRecordWorkerIds(normalized.records);
  const workerFilterDateKey = normalizeDateKey(normalized.coverageStartDate) || normalized.displayDate;
  const employmentValidation = await validateWorkLogWorkerEmploymentWindow({
    orgId: organization.id,
    factoryId: normalized.factoryId,
    coverageStartDate: normalized.coverageStartDate,
    coverageEndDate: normalized.coverageEndDate,
    workerIds,
  });
  if (employmentValidation.error) {
    return res
      .status(employmentValidation.status)
      .json({ ok: false, error: translateWorkLogErrorMessage(employmentValidation.error) });
  }
  if (employmentValidation.invalidWorkerIds.length > 0) {
    return res.status(400).json({
      ok: false,
      error: translateWorkLogErrorMessage(
        `worker employment mismatch for workDate (${employmentValidation.invalidWorkerIds.join(",")})`
      ),
    });
  }
  updateWorkLogMutationTrace(trace, "employment-validated", {
    workerIds,
    workerFilterDateKey,
    adjustmentCount: employmentValidation.adjustments.length,
  });
  normalized.records = normalized.records.map((record: any) => {
    const workerId = toPositiveIntOrNull(record?.workerId);
    const effectiveCoverage = workerId
      ? employmentValidation.coverageByWorkerId.get(workerId)
      : null;
    return {
      ...record,
      effectiveCoverageStartDate:
        effectiveCoverage?.effectiveStartDate ?? normalized.coverageStartDate,
      effectiveCoverageEndDate:
        effectiveCoverage?.effectiveEndDate ?? normalized.coverageEndDate,
    };
  });
  const factoryScopeValidation = await validateWorkLogFactoryScopeWorkers({
    orgId: organization.id,
    factoryId: normalized.factoryId,

    workDate: workerFilterDateKey,
    coverageEndDate: normalized.coverageEndDate,
    workerIds,
  });
  if (factoryScopeValidation.error) {
    return res
      .status(factoryScopeValidation.status)
      .json({ ok: false, error: translateWorkLogErrorMessage(factoryScopeValidation.error) });
  }
  if (factoryScopeValidation.missingWorkerIds.length > 0) {
    return res.status(400).json({
      ok: false,
      error: translateWorkLogErrorMessage(
        `factory worker mismatch for workDate (${factoryScopeValidation.missingWorkerIds.join(",")})`
      ),
    });
  }
  updateWorkLogMutationTrace(trace, "factory-validated", {
    factoryId: factoryScopeValidation.factoryScope?.id ?? normalized.factoryId ?? null,
    factoryName: factoryScopeValidation.factoryScope?.name ?? null,
  });
  // attachCanonicalFieldsToWorkRecords must run before syncWorkRecordRefs: it is what
  // resolves styleId/styleProcessId in the first place, and syncWorkRecordRefs only
  // trusts an already-resolved styleProcessId (no fallback to caller-supplied processCode).
  normalized.records = await attachCanonicalFieldsToWorkRecords({
    orgId: organization.id,
    factoryId: factoryScopeValidation.factoryScope?.id ?? normalized.factoryId,
    records: normalized.records,
  });
  const missingAssignmentPlanLinkIndices = collectMissingWorkRecordAssignmentPlanLinkIndices(
    normalized.records
  );
  if (missingAssignmentPlanLinkIndices.length > 0) {
    return res.status(400).json({
      ok: false,
      error: translateWorkLogErrorMessage(
        `records[${missingAssignmentPlanLinkIndices[0]}].assignmentPlanId is required`
      ),
    });
  }
  const duplicateValidation = await validateWorkLogWorkerStyleProcessDuplicates({
    orgId: organization.id,
    workDate: normalized.displayDate,
    records: normalized.records,
    excludedWorkLogId: existing.id,
  });
  if (duplicateValidation.error) {
    return res
      .status(duplicateValidation.status)
      .json({ ok: false, error: translateWorkLogErrorMessage(duplicateValidation.error) });
  }
  updateWorkLogMutationTrace(trace, "duplicates-validated");
  const previousPlanIds = normalizePlanIdList(
    ensureArray(existing?.workRecords).map((row) => row?.assignmentPlanId)
  );
  const ctSnapshotValidation = await validateWorkLogAssignmentPlanCtSnapshot({
    orgId: organization.id,
    factoryId: factoryScopeValidation.factoryScope?.id ?? normalized.factoryId,
    records: normalized.records,
    allowCompletedAssignmentPlanIds: previousPlanIds,
  });
  if (ctSnapshotValidation.error) {
    return res
      .status(ctSnapshotValidation.status)
      .json({ ok: false, error: translateWorkLogErrorMessage(ctSnapshotValidation.error) });
  }
  updateWorkLogMutationTrace(trace, "ct-snapshot-validated");
  const nextPlanIds = collectWorkRecordAssignmentPlanIds(normalized.records);
  const payrollLockValidation = await validateAssignmentPlanPayrollLock({
    orgId: organization.id,
    assignmentPlanIds: [...previousPlanIds, ...nextPlanIds],
  });
  if (payrollLockValidation.error) {
    return res.status(payrollLockValidation.status).json({
      ok: false,
      error: translateWorkLogErrorMessage(payrollLockValidation.error),
    });
  }
  updateWorkLogMutationTrace(trace, "payroll-lock-validated", {
    assignmentPlanIds: normalizePlanIdList([...previousPlanIds, ...nextPlanIds]),
  });
  normalized.note = buildWorkLogNoteWithEmploymentAdjustments({
    note: normalized.note,
    adjustments: employmentValidation.adjustments,
  });
  normalized.records = await syncWorkRecordRefs({
    orgId: organization.id,
    records: normalized.records,
  });
  updateWorkLogMutationTrace(trace, "refs-synced", {
    payload: summarizeWorkLogPayloadForDebug(normalized),
  });
  const missingCanonicalRefIssues = collectMissingWorkRecordCanonicalRefIssues(
    normalized.records
  );
  if (missingCanonicalRefIssues.length > 0) {
    const issue = missingCanonicalRefIssues[0]!;
    return res.status(400).json({
      ok: false,
      error: translateWorkLogErrorMessage(
        `records[${issue.index}].${issue.field} is required`
      ),
    });
  }
  updateWorkLogMutationTrace(trace, "canonical-fields-attached", {
    payload: summarizeWorkLogPayloadForDebug(normalized),
  });
  logWorkLogRecordTrace(
    `[work-logs:update] req=${trace.requestId} step=canonical-fields-attached`,
    normalized.records
  );
  const updatedBy = await resolveWorkLogUpdatedBy(organization.id, req);
  updateWorkLogMutationTrace(trace, "updated-by-resolved", {
    updatedBy,
  });

  const {
    records,
    invalidWorkerRecordIndex: _invalidWorkerRecordIndex,
    factoryName: _factoryName,
    ...workLogData
  } = normalized;
  const updateWorkLogTransaction = async (includeCoverage: boolean) =>
    prisma.$transaction(async (tx) => {
      workLogData.note = await reviewWorkLogQuantityBeforeSave({ db: tx, orgId: organization.id, records, note: workLogData.note, excludedWorkLogId: existing.id }, req);
      await assertEmployeeWorkLogCoverageAvailable(tx, organization.id, normalized, existing);
      const next = await tx.workLog.update({
        where: { id: existing.id },
        data: {
          ...buildWorkLogWriteDataWithOptionalCoverage(workLogData, { includeCoverage }),
          updatedBy,
          records: Prisma.DbNull,
        },
        select: { id: true },
      });

      await saveWorkRecordEdits(tx, organization.id, existing.id, records.map((record: any) => ({
        sourceRecordId: record.sourceRecordId,
        ...buildCanonicalWorkRecordWriteData({
          orgId: organization.id,
          workLogId: existing.id,
          record,
          defaultCoverageStartDate: normalized.coverageStartDate,
          defaultCoverageEndDate: normalized.coverageEndDate,
        })})
      ));

      await saveDailyWorkerReviews(tx, organization.id, next.id, normalized, undefined, false);
      return next;
    }, { timeout: 30000 });
  let updated: any;
  try {
    updated = await updateWorkLogTransaction(true);
  } catch (error) {
    if (!isWorkLogCoverageMissingColumnError(error)) throw error;
    console.warn(
      `[work-logs:update] orgId=${organization.id} workLogId=${existing.id} missing work-log coverage columns; retrying update without coverage fields`
    );
    updated = await updateWorkLogTransaction(false);
  }
  trace.workLogId = updated.id;
  updateWorkLogMutationTrace(trace, "transaction-committed", {
    workLogId: updated.id,
  });
  const updatedWithRecords = await fetchWorkLogByIdWithRecordsSafe({
    orgId: organization.id,
    workLogId: updated.id,
    recordSelect: WORK_RECORD_WITH_REFS_INCLUDE,
    warnLabel: "work-logs:update:readback",
  });
  updateWorkLogMutationTrace(trace, "readback-loaded", {
    workLogId: updated.id,
    hasReadback: Boolean(updatedWithRecords),
  });

  updateWorkLogMutationTrace(trace, "order-sync-finished");
  const touchedPlanIds = normalizePlanIdList([...previousPlanIds, ...nextPlanIds]);
  await trySyncAssignmentPlanSideEffectsAfterWorkLogMutation({
    orgId: organization.id,
    assignmentPlanIds: touchedPlanIds,
    mode: "update",
  });
  updateWorkLogMutationTrace(trace, "assignment-side-effects-finished", {
    assignmentPlanIds: touchedPlanIds,
  });
  updateWorkLogMutationTrace(trace, "response-ready", {
    workLogId: updated.id,
  });
  res.json({
    ...(await toWorkLogResponse(updatedWithRecords ?? updated, {
      orgId: organization.id,
    })),
    warnings: null,
  });
});

app.delete("/work-logs/:id", async (req, res) => {
  const accessContext = await requireOrgRole(req, res, { allowedRoles: ORG_MANAGEMENT_ROLES });
  if (!accessContext) return;
  const { organization } = accessContext;

  const id = Number(req.params.id);
  if (!Number.isFinite(id)) {
    return res.status(400).json({ ok: false, error: "invalid id" });
  }

  const trace = createWorkLogMutationTrace({
    req,
    mode: "delete",
    payload: { workLogId: id },
    workLogId: id,
  });
  await deleteUnusedWorkLog(prisma,organization.id,getCurrentRequestActorEmployeeId()??-1,id,req.body?.updatedAt);
  updateWorkLogMutationTrace(trace,'deleted',{workLogId:id,deletedCount:1});

  res.status(204).send();
});

app.get("/assignment-board-view", async (req, res) => {
  const organization = await getOrganizationByQuery(req);
  if (!organization) {
    return res.status(404).json({ ok: false, error: "organization not found" });
  }
  const editRevision = req.query.includeRevision === "0" ? null : await assignmentBoardRevision(prisma, organization.id);
  const includeCards = !(
    req.query.includeCards === "0" || req.query.includeCards === "false"
  );
  const [state, boardResponse] = await Promise.all([
    prisma.assignmentBoardState.findUnique({
      where: { orgId: organization.id },
    }),
    buildReadOnlyAssignmentBoardStateResponse(organization.id, null, {
      includeCards,
    }),
  ]);
  const response = {
    ...boardResponse,
    editRevision,
    createdAt: state?.createdAt ?? null,
    updatedAt: state?.updatedAt ?? null,
  };
  res.json(response);
});

app.get("/assignment-board-versions", async (req, res) => {
  const organization = await getOrganizationByQuery(req);
  if (!organization) {
    return res.status(404).json({ ok: false, error: "organization not found" });
  }
  const [state, assignmentPlans] = await Promise.all([
    prisma.assignmentBoardState.findUnique({
      where: { orgId: organization.id },
      select: {
        createdAt: true,
        updatedAt: true,
      },
    }),
    loadAssignmentPlansForBoardState(organization.id),
  ]);

  res.json({
    assignments: normalizeStateAssignments(
      (await annotateAssignmentPlanRowsWithPayrollLocks(organization.id, assignmentPlans)).map(
        (plan) => toAssignmentPlanResponse(plan)
      )
    ),
    createdAt: state?.createdAt ?? null,
    updatedAt: state?.updatedAt ?? null,
    serverNow: new Date().toISOString(),
  });
});

app.get("/assignment-cards", async (req, res) => {
  const organization = await getOrganizationByQuery(req);
  if (!organization) {
    return res.status(404).json({ ok: false, error: "organization not found" });
  }

  const includeProcesses = isManufacturerOrg(organization) && !(
    req.query.includeProcesses === "0" || req.query.includeProcesses === "false"
  );
  if (req.query.stylesOnly === "1") {
    const styles = await loadAssignmentStyleDetails(prisma, organization.id, req.query.styleIds, includeProcesses);
    const processMirrorMap = includeProcesses ? await ensureStyleProcessStorageForStyles(styles, { processOrgId: organization.id, readOnly: true }) : new Map<number, any[]>();
    return res.json({ styles: styles.map((style: any) => toStyleResponse(style, { includeProcesses, processMirrorMap })) });
  }
  const [state, cards] = await Promise.all([
    prisma.assignmentBoardState.findUnique({
      where: { orgId: organization.id },
      select: { updatedAt: true },
    }),
    loadAssignmentCardsForOrg({ orgId: organization.id }),
  ]);
  const cardStyleIds = collectPositiveIntSet(...cards.map((card) => card?.styleId));
  const cardWorkOrderIds = collectPositiveIntSet(
    ...cards.map((card) => card?.workOrderId)
  );
  const styleSelect = {
    id: true,
    orgId: true,
    customerOrgId: true,
    code: true,
    name: true,
    updatedAt: true,
    customerOrganization: {
      select: { id: true, name: true, nameKo: true, nameVi: true },
    },
    ...(includeProcesses ? { processes: true } : {}),
  };
  const [orderReadinessRows, styles] = await Promise.all([
    cardWorkOrderIds.length > 0
      ? prisma.workOrder.findMany({
          where: {
            id: { in: cardWorkOrderIds },
            OR: getOrderAccessWhere(organization.id),
          },
          select: {
            id: true,
            workOrderItems: { select: { styleId: true, totalQuantity: true } },
          },
        })
      : Promise.resolve([]),
    cardStyleIds.length > 0
      ? prisma.style.findMany({
          where: {
            id: { in: cardStyleIds },
          },
          orderBy: { id: "asc" },
          select: styleSelect,
        })
      : Promise.resolve([]),
  ]);
  const readinessByWorkOrderId = orderReadinessRows.reduce((map, row) => {
    const workOrderId = toPositiveIntOrNull(row?.id);
    if (workOrderId === null) return map;
    map.set(workOrderId, isOrderReadyForAssignment(row));
    return map;
  }, new Map<number, boolean>());
  const cardsWithOrderReadiness = cards.map((card) => {
    const workOrderId = toPositiveIntOrNull(card?.workOrderId);
    const isOrderAssignmentReady =
      workOrderId != null && Boolean(readinessByWorkOrderId.get(workOrderId));
    return {
      ...card,
      isOrderAssignmentReady,
    };
  });
  const processMirrorMap = includeProcesses
    ? await ensureStyleProcessStorageForStyles(styles, {
        processOrgId: organization.id,
      })
    : new Map<number, any[]>();

  res.json({
    cards: cardsWithOrderReadiness,
    styles: styles.map((style) =>
      toStyleResponse(style, {
        includeProcesses,
        processMirrorMap,
      })
    ),
    updatedAt: state?.updatedAt ?? null,
    serverNow: new Date().toISOString(),
  });
});

app.get("/assignment-board-revision", async (req, res) => {
  const organization = await getOrganizationByQuery(req);
  if (!organization) return res.status(404).json({ ok: false, error: "organization not found" });
  res.json({ editRevision: await assignmentBoardRevision(prisma, organization.id) });
});

app.get("/assignment-board-state", async (req, res) => {
  const organization = await getOrganizationByQuery(req);
  if (!organization) {
    return res.status(404).json({ ok: false, error: "organization not found" });
  }
  const [state, cards] = await Promise.all([
    prisma.assignmentBoardState.findUnique({
      where: { orgId: organization.id },
      select: { id: true, createdAt: true, updatedAt: true },
    }),
    loadAssignmentCardsForOrg({ orgId: organization.id }),
  ]);
  let assignmentPlans = await loadAssignmentPlansForBoardState(organization.id);
  assignmentPlans = await annotateAssignmentPlanRowsWithPayrollLocks(
    organization.id,
    assignmentPlans
  );

  res.json(toAssignmentBoardStateResponse(state, assignmentPlans, cards));
});

// 배정 취소 전용 경량 엔드포인트
// 전체 보드 상태를 전송하지 않고 해당 assignment만 제거
app.delete("/assignment-board-state/assignment/:assignmentId", async (req, res) => {
  const accessContext = await requireOrgRole(req, res, { allowedRoles: ORG_MANAGEMENT_ROLES });
  if (!accessContext) return;
  const { organization } = accessContext;

  const assignmentId = resolveOptionalString(req.params.assignmentId, null);
  if (!assignmentId) {
    return res.status(400).json({ ok: false, error: "assignmentId is required" });
  }
  const cardId = resolveOptionalString(req.body?.cardId, null);
  const cardPatch = (req.body?.cardPatch && typeof req.body.cardPatch === "object")
    ? req.body.cardPatch
    : null;

  let currentCards = await loadAssignmentCardsForOrg({
    orgId: organization.id,
  });
  const targetPlan = await prisma.assignmentPlan.findFirst({
    where: { orgId: organization.id, externalId: assignmentId },
    select: { id: true, externalId: true, isCompleted: true },
  });
  if (!targetPlan) {
    return res.status(404).json({ ok: false, error: "assignment not found" });
  }

  if (targetPlan.isCompleted === true) {
    return res.status(409).json({
      ok: false,
      error: "completed assignment cannot be cancelled",
    });
  }
  await assertAssignmentPlansCanBeDetached({
    planIds: [targetPlan.id],
  });

  let patchedCard: any = null;
  if (cardId && cardPatch) {
    currentCards = currentCards.map((card: any) => {
      if (String(card?.id) !== cardId) return card;
      patchedCard = { ...card, ...cardPatch };
      return patchedCard;
    });
  }

  await prisma.$transaction(async (tx) => {
    if (cardId && cardPatch) {
      await syncAssignmentCardsForOrg({
        orgId: organization.id,
        cards: currentCards,
        db: tx,
      });
    }
    await tx.assignmentBoardState.upsert({
      where: { orgId: organization.id },
      update: {
        cards: Prisma.JsonNull,
        assignments: Prisma.JsonNull,
      },
      create: {
        orgId: organization.id,
        cards: Prisma.JsonNull,
        assignments: Prisma.JsonNull,
      },
    });
    // Re-verified against isCompleted at delete time (not just the earlier
    // findFirst check above) - see requireIncomplete doc comment. Throwing
    // here rolls back the card/board-state writes in this same transaction.
    await detachWorkRecordsAndDeleteAssignmentPlans({
      planIds: [targetPlan.id],
      db: tx,
      requireIncomplete: true,
    });
  });

  // 해당 assignment의 plan 레코드 제거


  res.json({
    ok: true,
    removedAssignmentId: assignmentId,
    card: patchedCard,
  });
});

app.delete("/assignment-board-state", async (req, res) => {
  const accessContext = await requireOrgRole(req, res, {
    allowedRoles: ORG_MANAGEMENT_ROLES,
  });
  if (!accessContext) return;
  const { organization } = accessContext;
  const planRows = await prisma.assignmentPlan.findMany({
    where: { orgId: organization.id },
    select: { id: true },
  });
  await assertAssignmentPlansCanBeDetached({
    planIds: planRows.map((plan) => plan.id),
  });

  await prisma.$transaction(async (tx) => {
    await tx.assignmentBoardState.upsert({
      where: { orgId: organization.id },
      update: {
        assignments: Prisma.JsonNull,
        cards: Prisma.JsonNull,
      },
      create: {
        orgId: organization.id,
        assignments: Prisma.JsonNull,
        cards: Prisma.JsonNull,
      },
    });
    await tx.assignmentCard.deleteMany({ where: { orgId: organization.id } });
    const planRows = await tx.assignmentPlan.findMany({
      where: { orgId: organization.id },
      select: { id: true },
    });
    await detachWorkRecordsAndDeleteAssignmentPlans({
      planIds: planRows.map((plan) => plan.id),
      db: tx,
    });
  });


  res.json({ ok: true });
});

app.put("/assignment-board-state", async (req, res) => {
  const accessContext = await requireOrgRole(req, res, { allowedRoles: ORG_MANAGEMENT_ROLES });
  if (!accessContext) return;
  const { organization } = accessContext;

  assertEditRevision(req.body?.expectedRevision, await assignmentBoardRevision(prisma, organization.id));
  const cards = ensureArray(req.body?.cards);
  const incomingAssignments = ensureArray(req.body?.assignments);
  const stDraftsByExternalId = normalizeAssignmentStDraftsPayload(req.body?.stDrafts);
  assertFiniteAssignmentScheduleIndices(normalizeStateAssignments(incomingAssignments));
  const currentPlanRowsForDetachGuard = await loadAssignmentPlansForBoardState(
    organization.id
  );
  const currentAssignmentsByExternalIdForDetachGuard = buildAssignmentByExternalId(
    normalizeStateAssignments(
      currentPlanRowsForDetachGuard.map((plan) => toAssignmentPlanResponse(plan))
    )
  );
  const nextAssignmentsByExternalIdForDetachGuard = buildAssignmentByExternalId(
    normalizeStateAssignments(incomingAssignments)
  );
  const removedExternalIdsForDetachGuard = Array.from(
    currentAssignmentsByExternalIdForDetachGuard.keys()
  )
    .map((externalId) => String(externalId))
    .filter((externalId) => !nextAssignmentsByExternalIdForDetachGuard.has(externalId));
  if (removedExternalIdsForDetachGuard.length > 0) {
    const removedPlanRowsForDetachGuard = await prisma.assignmentPlan.findMany({
      where: {
        orgId: organization.id,
        externalId: { in: removedExternalIdsForDetachGuard },
      },
      select: { id: true },
    });
    await assertAssignmentPlansCanBeDetached({
      planIds: removedPlanRowsForDetachGuard.map((plan) => plan.id),
    });
  }
  const updated = await editTransaction(prisma, async (tx) => {
    assertEditRevision(req.body?.expectedRevision, await assignmentBoardRevision(tx, organization.id));
    const existingState = await tx.assignmentBoardState.findUnique({
      where: { orgId: organization.id },
      select: { id: true, createdAt: true, updatedAt: true },
    });
    const currentPlanRows = await loadAssignmentPlanRowsForBoardTx(organization.id, tx);
    const currentAssignmentsNormalized = normalizeStateAssignments(
      currentPlanRows.map((plan: any) => toAssignmentPlanResponse(plan))
    );
    const currentAssignmentsByExternalId =
      buildAssignmentByExternalId(currentAssignmentsNormalized);
    let nextAssignmentsNormalized = normalizeStateAssignments(
      incomingAssignments
    );
    const savedCards = await syncAssignmentCardsForOrg({
      orgId: organization.id,
      cards,
      db: tx,
    });
    nextAssignmentsNormalized = hydrateAssignmentFkRefsFromCards(
      nextAssignmentsNormalized,
      savedCards
    );
    let nextAssignmentsByExternalId =
      buildAssignmentByExternalId(nextAssignmentsNormalized);
    const changedIncomingExternalIds = new Set<string>();
    const removedExternalIds = new Set<string>();

    nextAssignmentsByExternalId.forEach((nextItem: any, externalId: string) => {
      const currentItem = currentAssignmentsByExternalId.get(externalId);
      if (!currentItem || !isSameAssignmentStateContent(currentItem, nextItem)) {
        changedIncomingExternalIds.add(externalId);
      }
    });
    currentAssignmentsByExternalId.forEach(
      (_currentItem: any, externalId: string) => {
        if (!nextAssignmentsByExternalId.has(externalId)) {
          removedExternalIds.add(externalId);
        }
      }
    );

    const completedGuardExternalIds = Array.from(
      new Set(
        [
          ...Array.from(nextAssignmentsByExternalId.keys()),
          ...Array.from(removedExternalIds.values()),
        ]
          .map((value) => resolveOptionalString(value, null))
          .filter((value): value is string => Boolean(value))
      )
    );
    const completedPlanRows =
      completedGuardExternalIds.length > 0
        ? await tx.assignmentPlan.findMany({
            where: {
              orgId: organization.id,
              externalId: { in: completedGuardExternalIds },
              isCompleted: true,
            },
            select: COMPLETED_ASSIGNMENT_PLAN_WRITE_SELECT,
          })
        : [];
    const completedPlanByExternalId = new Map(
      completedPlanRows
        .map((plan: any) => [resolveOptionalString(plan?.externalId, null), plan])
        .filter((entry): entry is [string, any] => Boolean(entry[0]))
    );
    const completedExternalIdsToCanonicalize = new Set<string>();
    for (const plan of completedPlanRows) {
      const externalId = resolveOptionalString(plan?.externalId, null);
      if (!externalId) continue;
      const nextItem = nextAssignmentsByExternalId.get(externalId);
      if (!nextItem) {
        throw createHttpError(
          409,
          `completed assignment cannot be removed: ${externalId}`
        );
      }
      if (stDraftsByExternalId.has(externalId)) {
        throw createHttpError(
          409,
          `completed assignment cannot be modified: ${externalId} (stDrafts)`
        );
      }
      const changedFields = listCompletedAssignmentWriteDiffFields(plan, nextItem);
      if (changedFields.length > 0) {
        completedExternalIdsToCanonicalize.add(externalId);
        console.warn(
          `[assignment-board-state] ignored completed assignment payload drift: ${externalId} (${changedFields
            .slice(0, 6)
            .join(", ")})`
        );
      }
    }
    for (const [externalId, currentItem] of currentAssignmentsByExternalId.entries()) {
      if (!Boolean(currentItem?.isCompleted)) continue;
      if (completedPlanByExternalId.has(externalId)) continue;
      const nextItem = nextAssignmentsByExternalId.get(externalId);
      if (!nextItem) {
        throw createHttpError(
          409,
          `completed assignment cannot be removed: ${externalId}`
        );
      }
      if (stDraftsByExternalId.has(externalId)) {
        throw createHttpError(
          409,
          `completed assignment cannot be modified: ${externalId} (stDrafts)`
        );
      }
      const changedFields = listCompletedAssignmentWriteDiffFields(currentItem, nextItem);
      if (changedFields.length > 0) {
        completedExternalIdsToCanonicalize.add(externalId);
        console.warn(
          `[assignment-board-state] ignored completed assignment state drift: ${externalId} (${changedFields
            .slice(0, 6)
            .join(", ")})`
        );
      }
    }
    if (completedExternalIdsToCanonicalize.size > 0) {
      nextAssignmentsNormalized = nextAssignmentsNormalized.map((item: any) => {
        const externalId = resolveAssignmentExternalId(item);
        if (!externalId || !completedExternalIdsToCanonicalize.has(externalId)) {
          return item;
        }
        return currentAssignmentsByExternalId.get(externalId) ?? item;
      });
      nextAssignmentsByExternalId = buildAssignmentByExternalId(
        nextAssignmentsNormalized
      );
      completedExternalIdsToCanonicalize.forEach((externalId) => {
        changedIncomingExternalIds.delete(externalId);
      });
    }
    // Defense in depth: by this point every completed assignment has already
    // passed the two guards above (no removal, no stDrafts, no write-relevant
    // field diff) or the request would have already 409'd with an explicit
    // reason. A completed AssignmentPlan must never reach updatePlanRows -
    // isSameAssignmentStateContent() compares the full board-state shape
    // (including fields the write-diff guards above intentionally ignore,
    // e.g. read-only/derived ones), so it can still flag a completed
    // assignment as "changed" even when nothing write-relevant moved. Rather
    // than rely on every future field staying in sync between the two
    // comparators, exclude known-completed externalIds from the update
    // pipeline outright.
    const completedExternalIdSet = new Set<string>(
      Array.from(completedPlanByExternalId.keys())
    );
    currentAssignmentsByExternalId.forEach((item: any, externalId: string) => {
      if (Boolean(item?.isCompleted)) completedExternalIdSet.add(externalId);
    });
    stDraftsByExternalId.forEach((_drafts, externalId) => {
      if (nextAssignmentsByExternalId.has(externalId)) {
        changedIncomingExternalIds.add(externalId);
      }
    });

    const changedIncomingAssignments = nextAssignmentsNormalized.filter((item) => {
      const externalId = resolveAssignmentExternalId(item);
      return Boolean(externalId && changedIncomingExternalIds.has(externalId));
    });
    if (changedIncomingAssignments.some(item => toPositiveIntOrNull(item?.workOrderId) === null)) {
      throw createHttpError(409, "ORDER_NOT_READY_FOR_ASSIGNMENT: missing workOrderId");
    }
    const changedWorkOrderIds = Array.from(
      new Set(
        changedIncomingAssignments
          .map((item) => toPositiveIntOrNull(item?.workOrderId))
          .filter((value): value is number => value !== null)
      )
    );
    if (changedWorkOrderIds.length > 0) {
      const orderRows = await tx.workOrder.findMany({
        where: {
          id: { in: changedWorkOrderIds },
          OR: getOrderAccessWhere(organization.id),
        },
        select: {
          id: true,
          orderNumber: true,
          workOrderItems: { select: { styleId: true, totalQuantity: true } },
        },
      });
      const readinessByWorkOrderId = orderRows.reduce((map, row) => {
        const workOrderId = toPositiveIntOrNull(row?.id);
        if (workOrderId === null) return map;
        map.set(workOrderId, isOrderReadyForAssignment(row));
        return map;
      }, new Map<number, boolean>());
      const orderNumberByWorkOrderId = orderRows.reduce((map, row) => {
        const workOrderId = toPositiveIntOrNull(row?.id);
        const orderNumber = resolveOptionalString(row?.orderNumber, null);
        if (workOrderId !== null && orderNumber) map.set(workOrderId, orderNumber);
        return map;
      }, new Map<number, string>());
      const unreadyWorkOrderIds = changedWorkOrderIds.filter(
        (workOrderId) => !Boolean(readinessByWorkOrderId.get(workOrderId))
      );
      if (unreadyWorkOrderIds.length > 0) {
        throw createHttpError(
          409,
          `ORDER_NOT_READY_FOR_ASSIGNMENT: ` +
            unreadyWorkOrderIds
              .slice(0, 5)
              .map((workOrderId) => orderNumberByWorkOrderId.get(workOrderId) ?? String(workOrderId))
              .join(", ")
        );
      }
    }
    const nextAssignmentExternalIds = Array.from(nextAssignmentsByExternalId.keys()).map(
      (externalId) => String(externalId)
    );
    const guardedAssignmentExternalIds = Array.from(
      new Set([
        ...nextAssignmentExternalIds,
        ...Array.from(removedExternalIds.values()).map((externalId) => String(externalId)),
      ])
    );
    const existingPlanRowsForStTotals =
      guardedAssignmentExternalIds.length > 0
        ? await tx.assignmentPlan.findMany({
            where: {
              orgId: organization.id,
              externalId: { in: guardedAssignmentExternalIds },
            },
            select: ASSIGNMENT_PLAN_SELECT_FOR_BOARD_SAVE as any,
          })
        : [];
    const existingPlanByExternalIdForStTotals = new Map(
      existingPlanRowsForStTotals
        .map((plan: any) => [resolveOptionalString(plan?.externalId, null), plan])
        .filter((entry): entry is [string, any] => Boolean(entry[0]))
    );
    const payrollLockMonthByExternalId = new Map<string, string>();
    existingPlanRowsForStTotals.forEach((plan: any) => {
      const externalId = resolveOptionalString(plan?.externalId, null);
      const monthKey = resolveAssignmentPlanPayrollLockMonth(plan);
      if (externalId && monthKey) payrollLockMonthByExternalId.set(externalId, monthKey);
    });
    const lockedPayrollMonthSet = await loadLockedPayrollMonthSet(
      organization.id,
      Array.from(payrollLockMonthByExternalId.values()),
      tx
    );
    const payrollLockedPlanByExternalId = new Map<string, any>();
    payrollLockMonthByExternalId.forEach((monthKey, externalId) => {
      if (!lockedPayrollMonthSet.has(monthKey)) return;
      const plan = existingPlanByExternalIdForStTotals.get(externalId);
      if (plan) payrollLockedPlanByExternalId.set(externalId, plan);
    });
    for (const externalId of removedExternalIds.values()) {
      if (!payrollLockedPlanByExternalId.has(externalId)) continue;
      throw createHttpError(
        409,
        `payroll locked assignment cannot be removed: ${externalId}`
      );
    }
    for (const assignment of nextAssignmentsNormalized) {
      const externalId = resolveAssignmentExternalId(assignment);
      if (!externalId) continue;
      const existingPlan = payrollLockedPlanByExternalId.get(externalId);
      if (!existingPlan) continue;
      if (stDraftsByExternalId.has(externalId)) {
        throw createHttpError(
          409,
          `payroll locked assignment cannot change ST: ${externalId}`
        );
      }
      const changedFields = listCompletedAssignmentWriteDiffFields(existingPlan, assignment);
      if (changedFields.length > 0) {
        throw createHttpError(
          409,
          `payroll locked assignment cannot be modified: ${externalId} (${changedFields
            .slice(0, 6)
            .join(", ")})`
        );
      }
    }
    nextAssignmentsByExternalId = buildAssignmentByExternalId(nextAssignmentsNormalized);
    const linkedWorkRecordPlanIds = await loadLinkedWorkRecordPlanIds({
      planIds: existingPlanRowsForStTotals.map((plan: any) => plan?.id),
      db: tx,
    });
    const linkedWorkRecordPlanIdSet = new Set(linkedWorkRecordPlanIds);
    const linkedWorkRecordExternalIdSet = new Set(
      existingPlanRowsForStTotals
        .filter((plan: any) => linkedWorkRecordPlanIdSet.has(Number(plan?.id)))
        .map((plan: any) => resolveOptionalString(plan?.externalId, null))
        .filter((value): value is string => Boolean(value))
    );
    stDraftsByExternalId.forEach((_drafts, externalId) => {
      if (!linkedWorkRecordExternalIdSet.has(externalId)) return;
      throw createHttpError(
        409,
        `assignment with linked work records cannot change ST: ${externalId}`
      );
    });
    nextAssignmentsNormalized = nextAssignmentsNormalized.map((assignment) => {
      const externalId = resolveAssignmentExternalId(assignment);
      if (!externalId || !linkedWorkRecordExternalIdSet.has(externalId)) {
        return assignment;
      }
      const existingPlan = existingPlanByExternalIdForStTotals.get(externalId);
      if (!existingPlan) return assignment;
      const preservedCtSnapshot = resolveNormalizedAssignmentCtSnapshot(existingPlan);
      const preservedCtTotalSeconds = resolveAssignmentCtTotalSeconds(existingPlan);
      const preservedStTotalSeconds =
        resolvePersistedAssignmentPlanStTotalSeconds(existingPlan);
      return {
        ...assignment,
        ...(preservedCtSnapshot ? { assignmentCtSnapshot: preservedCtSnapshot } : {}),
        ...(preservedCtTotalSeconds != null
          ? {
              ctTotalSeconds: preservedCtTotalSeconds,
              assignmentCtTotalSeconds: preservedCtTotalSeconds,
            }
          : {}),
        ...(preservedStTotalSeconds != null
          ? {
              stTotalSeconds: preservedStTotalSeconds,
              assignmentStTotalSeconds: preservedStTotalSeconds,
            }
          : {}),
      };
    });
    const stTotalPreparation = await prepareAssignmentBoardStTotalsForSave({
      organization,
      cards,
      assignments: nextAssignmentsNormalized,
      existingPlanByExternalId: existingPlanByExternalIdForStTotals,
      stDraftsByExternalId,
      db: tx,
    });
    nextAssignmentsNormalized = stTotalPreparation.assignments;
    stTotalPreparation.changedExternalIds.forEach((externalId) => {
      changedIncomingExternalIds.add(externalId);
    });
    const ctSnapshotSkippedExternalIds = new Set<string>([
      ...Array.from(linkedWorkRecordExternalIdSet.values()),
      ...Array.from(payrollLockedPlanByExternalId.keys()),
    ]);
    const ctSnapshotPreparation =
      await refreshIncomingAssignmentCtSnapshotsFromStyles({
      organization,
      cards: savedCards,
      assignments: nextAssignmentsNormalized,
      skippedExternalIds: ctSnapshotSkippedExternalIds,
      existingPlanByExternalId: existingPlanByExternalIdForStTotals,
      db: tx,
    });
    nextAssignmentsNormalized = ctSnapshotPreparation.assignments;
    assertAssignmentCtSnapshotsReadyForBoardSave({
      orgId: organization.id,
      assignments: nextAssignmentsNormalized,
      skippedExternalIds: ctSnapshotSkippedExternalIds,
      cardById: ctSnapshotPreparation.cardById,
      styleByStyleId: ctSnapshotPreparation.styleByStyleId,
      existingPlanByExternalId: existingPlanByExternalIdForStTotals,
    });
    nextAssignmentsByExternalId = buildAssignmentByExternalId(nextAssignmentsNormalized);
    assertFiniteAssignmentScheduleIndices(nextAssignmentsNormalized);

    const planSyncTargetAssignments = normalizeStateAssignments(
      nextAssignmentsNormalized.filter((item) => {
        const externalId = resolveAssignmentExternalId(item);
        if (!externalId) return false;
        if (completedExternalIdSet.has(externalId)) return false;
        const currentItem = currentAssignmentsByExternalId.get(externalId);
        return (
          !currentItem ||
          !isSameAssignmentStateContent(currentItem, item) ||
          stDraftsByExternalId.has(externalId)
        );
      })
    );
    const processReferenceCheckTargets = planSyncTargetAssignments
      .filter((item) => {
        const externalId = resolveAssignmentExternalId(item) ?? "";
        if (!existingPlanByExternalIdForStTotals.has(externalId)) return false;
        const currentItem = currentAssignmentsByExternalId.get(externalId);
        return (
          !currentItem ||
          hasProcessReferenceRelevantAssignmentChange(currentItem, item) ||
          stDraftsByExternalId.has(externalId)
        );
      })
      .map((item) => ({
        ...item,
        styleId: item.styleId ?? ctSnapshotPreparation.cardById.get(String(item.cardId))?.styleId,
      }));
    await assertAssignmentProcessRefs(tx, organization.id, processReferenceCheckTargets);
    const removedExternalIdList = Array.from(removedExternalIds.values());
    const assignmentScopes =
      planSyncTargetAssignments.length > 0
        ? (await tx.factory.findMany({
            where: { orgId: organization.id },
            select: { id: true },
          })).map((factory) => ({ factoryId: factory.id }))
        : [];
    const resolvedScopeMaps = planSyncTargetAssignments.length > 0
      ? {
          byFactoryId: new Map(assignmentScopes.map((scope) => [scope.factoryId, scope])),
        }
      : null;
    const normalizedPlanChanges =
      planSyncTargetAssignments.length > 0
        ? await syncAssignmentPlanWorkOrderRefs(
            organization.id,
            normalizeAssignmentPlanPayload(planSyncTargetAssignments, resolvedScopeMaps),
            tx
          )
        : [];
    const planSyncExternalIds = Array.from(
      new Set([
        ...normalizedPlanChanges.map((item: any) => item.externalId),
        ...removedExternalIdList,
      ])
    );
    const existingPlanRows =
      planSyncExternalIds.length > 0
        ? await tx.assignmentPlan.findMany({
            where: {
              orgId: organization.id,
              externalId: { in: planSyncExternalIds },
            },
            select: { id: true, externalId: true },
          })
        : [];
    const existingPlanByExternalId = new Map(
      existingPlanRows.map((plan) => [plan.externalId, plan])
    );
    const createPlanRows: any[] = [];
    const updatePlanRows: Array<{ id: number; item: any }> = [];
    normalizedPlanChanges.forEach((item: any) => {
      const existingPlan = existingPlanByExternalId.get(item.externalId);
      if (existingPlan) {
        updatePlanRows.push({ id: existingPlan.id, item });
        return;
      }
      createPlanRows.push(item);
    });
    // Real FK lookup (AGENTS.md 43): batch-resolve every distinct cardId
    // string in this save to its AssignmentCard.id once, instead of each
    // caller re-deriving the relationship from string matching.
    const cardIdStringsInThisSave = Array.from(
      new Set(
        normalizedPlanChanges
          .map((item: any) => resolveOptionalString(item?.cardId, null))
          .filter((value: string | null): value is string => Boolean(value))
      )
    );
    // Phase B (AssignmentCard/AssignmentPlan FK+join redesign): the same
    // batch lookup now also carries the card's own styleId/buyerOrgId, so a
    // newly created/updated AssignmentPlan always agrees with the card it
    // was scheduled from instead of re-deriving those independently.
    const cardIdToAssignmentCardId = new Map<
      string,
      { id: number; styleId: number | null; workOrderId: number | null; buyerOrgId: number | null; orgRelationshipId: number | null }
    >();
    if (cardIdStringsInThisSave.length > 0) {
      const matchedAssignmentCards = await tx.assignmentCard.findMany({
        where: { orgId: organization.id, cardId: { in: cardIdStringsInThisSave } },
        select: { id: true, cardId: true, styleId: true, workOrderId: true, buyerOrgId: true },
      });
      const relationshipByBuyerOrgId = new Map(
        (
          await tx.orgRelationship.findMany({
            where: {
              manufacturerOrgId: organization.id,
              brandOrgId: {
                in: Array.from(
                  new Set(
                    matchedAssignmentCards
                      .map((card) => toPositiveIntOrNull(card.buyerOrgId))
                      .filter((id): id is number => id !== null)
                  )
                ),
              },
            },
            select: { id: true, brandOrgId: true },
          })
        ).map((relationship) => [relationship.brandOrgId, relationship.id])
      );
      matchedAssignmentCards.forEach((card) => {
        cardIdToAssignmentCardId.set(card.cardId, {
          id: card.id,
          styleId: card.styleId,
          workOrderId: card.workOrderId,
          buyerOrgId: card.buyerOrgId,
          orgRelationshipId:
            card.buyerOrgId === null
              ? null
              : relationshipByBuyerOrgId.get(card.buyerOrgId) ?? null,
        });
      });
      const missingCardIds = cardIdStringsInThisSave.filter(
        (cardId) => !cardIdToAssignmentCardId.has(cardId)
      );
      if (missingCardIds.length > 0) {
        throw createHttpError(
          409,
          `assignment card FK missing for plan save: ${missingCardIds.join(", ")}`
        );
      }
      const cardsMissingRequiredFk = matchedAssignmentCards.filter(
        (card) =>
          toPositiveIntOrNull(card.styleId) === null ||
          toPositiveIntOrNull(card.workOrderId) === null ||
          toPositiveIntOrNull(
            card.buyerOrgId === null
              ? null
              : relationshipByBuyerOrgId.get(card.buyerOrgId)
          ) === null
      );
      if (cardsMissingRequiredFk.length > 0) {
        throw createHttpError(
          409,
          `assignment card is missing styleId/workOrderId FK: ${cardsMissingRequiredFk
            .map((card) => card.cardId)
            .join(", ")}`
        );
      }
      normalizedPlanChanges.forEach((item: any) => {
        const cardId = resolveOptionalString(item?.cardId, null);
        if (!cardId) return;
        const card = cardIdToAssignmentCardId.get(cardId);
        const itemWorkOrderId = toPositiveIntOrNull(item?.workOrderId);
        if (!card || itemWorkOrderId === null || card.workOrderId !== itemWorkOrderId) {
          throw createHttpError(
            409,
            `assignment ${resolveAssignmentExternalId(item) ?? cardId} workOrderId FK does not match its assignment card`
          );
        }
        const itemBuyerOrgId = toPositiveIntOrNull(item?.buyerOrgId);
        if (
          itemBuyerOrgId !== null &&
          card.buyerOrgId !== null &&
          card.buyerOrgId !== itemBuyerOrgId
        ) {
          throw createHttpError(
            409,
            `assignment ${resolveAssignmentExternalId(item) ?? cardId} buyerOrgId FK does not match its assignment card`
          );
        }
      });
    }
    if (createPlanRows.length > 0) {
      const styleVersionByStyleId = new Map<number, any>();
      for (const item of createPlanRows) {
        const cardId = resolveOptionalString(item?.cardId, null);
        const styleId = toPositiveIntOrNull(
          cardId ? cardIdToAssignmentCardId.get(cardId)?.styleId : item?.styleId
        );
        if (styleId === null || styleVersionByStyleId.has(styleId)) continue;
        const version = await ensureInitialStyleProcessVersion({
          orgId: organization.id,
          styleId,
          db: tx,
        });
        styleVersionByStyleId.set(styleId, version);
      }
      // Only styles with an actual MALE_ONLY/FEMALE_ONLY process need a
      // gender-quantity breakdown - the overwhelming majority (UNISEX-only)
      // skip this entirely and behave exactly as before.
      const styleIdsNeedingGenderQuantities = new Set<number>();
      styleVersionByStyleId.forEach((version, styleId) => {
        const versionProcesses = normalizeStyleProcesses(version.processSnapshot);
        if (
          versionProcesses.some(
            (process: any) => normalizeProcessGenderScope(process?.genderScope) !== "UNISEX"
          )
        ) {
          styleIdsNeedingGenderQuantities.add(styleId);
        }
      });
      const workOrderIdsForGenderQuantities = Array.from(
        new Set(
          createPlanRows
            .map((item: any) => {
              const cardId = resolveOptionalString(item?.cardId, null);
              return toPositiveIntOrNull(
                cardId ? cardIdToAssignmentCardId.get(cardId)?.workOrderId : item?.workOrderId
              );
            })
            .filter((id): id is number => id !== null)
        )
      );
      const styleGenderQuantityMap =
        styleIdsNeedingGenderQuantities.size > 0
          ? await loadStyleGenderQuantityMapForWorkOrderIds(
              workOrderIdsForGenderQuantities,
              tx
            )
          : new Map<string, StyleProcessGenderQuantities>();
      const versionedCreatePlanRows = createPlanRows.map((item: any) => {
        const cardId = resolveOptionalString(item?.cardId, null);
        const linkedCard = cardId ? cardIdToAssignmentCardId.get(cardId) : null;
        const styleId = toPositiveIntOrNull(linkedCard?.styleId ?? item?.styleId);
        const version = styleId === null ? null : styleVersionByStyleId.get(styleId) ?? null;
        if (!version) {
          throw createHttpError(409, `confirmed process version is missing for assignment ${item.externalId}`);
        }
        const assignmentQuantity = Math.max(0, Math.round(Number(item?.assignmentQuantity ?? item?.quantity) || 0));
        const versionProcesses = normalizeStyleProcesses(version.processSnapshot);
        const needsGenderQuantities =
          styleId !== null && styleIdsNeedingGenderQuantities.has(styleId);
        const workOrderId = toPositiveIntOrNull(
          linkedCard?.workOrderId ?? item?.workOrderId
        );
        const genderQuantities = needsGenderQuantities
          ? styleGenderQuantityMap.get(`${workOrderId}:${styleId}`) ?? null
          : null;
        if (needsGenderQuantities && !genderQuantities) {
          throw createHttpError(
            409,
            `assignment ${item.externalId}: style ${styleId} has a male-only/female-only process but no order line quantity could be resolved for it`
          );
        }
        if (findStyleProcessGenderScopeAmbiguity(versionProcesses, genderQuantities)) {
          throw createHttpError(
            409,
            `assignment ${item.externalId}: style ${styleId} has a male-only/female-only process but its order lines include ${genderQuantities?.unspecified} unit(s) without an explicit gender - specify M/W gender for every order line of this style`
          );
        }
        const refreshed = buildEditableAssignmentCtSnapshotFromLiveStyle({
          assignment: item,
          card: { quantity: assignmentQuantity },
          style: { id: styleId, processes: versionProcesses },
          existingSnapshot: null,
          updatedAt: new Date().toISOString(),
          updatedBy: resolveOptionalString(getRequesterEmail(req), "SYSTEM") ?? "SYSTEM",
          genderQuantities,
        });
        if (!refreshed.readiness.ready || !refreshed.assignment.assignmentCtSnapshot) {
          throw createHttpError(409, `assignment ${item.externalId}: ${refreshed.readiness.reason || "version CT snapshot not ready"}`);
        }
        const assignmentCtSnapshot = normalizeAssignmentCtSnapshot({
          ...refreshed.assignment.assignmentCtSnapshot,
          styleProcessVersionId: version.id,
          revision: version.versionNumber,
          effectiveFrom: version.confirmedDate,
        });
        const stProcesses = versionProcesses.map((process: any) => ({
          styleProcessId: toPositiveIntOrNull(process?.styleProcessId ?? process?.id),
          processCode: process?.code ?? process?.processCode,
          processName: process?.name ?? process?.processName,
          productionStage: process?.productionStage ?? "SEWING",
          genderScope: normalizeProcessGenderScope(process?.genderScope),
          applicableQuantity: genderQuantities
            ? resolveStyleProcessRowApplicableQuantity(process, genderQuantities)
            : assignmentQuantity,
          stSeconds: resolveStyleProcessVersionStPerPieceSeconds(
            process,
            Math.max(1, assignmentQuantity)
          ),
        }));
        if (stProcesses.some((process) => !process.styleProcessId || !process.stSeconds)) {
          throw createHttpError(409, `assignment ${item.externalId}: version ST is missing for a process`);
        }
        const assignmentStTotalSeconds = stProcesses.reduce(
          (sum, process) =>
            sum + Number(process.stSeconds) * Number(process.applicableQuantity),
          0
        );
        return {
          ...item,
          styleId,
          styleProcessVersionId: version.id,
          assignmentCtSnapshot,
          assignmentCtTotalSeconds: assignmentCtSnapshot?.assignmentCtTotalSeconds ?? null,
          ctTotalSeconds: assignmentCtSnapshot?.assignmentCtTotalSeconds ?? null,
          assignmentStSnapshot: {
            styleProcessVersionId: version.id,
            revision: version.versionNumber,
            confirmedDate: version.confirmedDate,
            processes: stProcesses,
          },
          assignmentStTotalSeconds,
          stTotalSeconds: assignmentStTotalSeconds,
        };
      });
      await assertAssignmentProcessRefs(tx, organization.id, versionedCreatePlanRows);
      await tx.assignmentPlan.createMany({
        data: versionedCreatePlanRows.map((item: any) => {
          const cardId = resolveOptionalString(item?.cardId, null);
          const styleId = toPositiveIntOrNull(
            cardId ? cardIdToAssignmentCardId.get(cardId)?.styleId : item?.styleId
          );
          return {
            orgId: organization.id,
            externalId: item.externalId,
            ...toAssignmentPlanWriteData(item, cardIdToAssignmentCardId),
            styleProcessVersionId: item.styleProcessVersionId,
          };
        }) as Prisma.AssignmentPlanCreateManyInput[],
      });
    }
    await assertOutsourcedAssignmentChanges({ db: tx, orgId: organization.id,
      changes: updatePlanRows.map(row => ({ id: row.id, data: toAssignmentPlanWriteData(row.item, cardIdToAssignmentCardId) })) });
    for (const row of updatePlanRows) {
      const updateResult = await tx.assignmentPlan.updateMany({
        where: { id: row.id, isCompleted: false },
        data: toAssignmentPlanWriteData(
          row.item,
          cardIdToAssignmentCardId
        ) as Prisma.AssignmentPlanUncheckedUpdateInput,
      });
      if (updateResult.count !== 1) {
        throw createHttpError(
          409,
          `completed assignment cannot be modified: ${row.item?.externalId ?? row.id}`
        );
      }
    }
    const removedExternalIdSet = new Set(removedExternalIdList);
    const removedPlanRows = existingPlanRows.filter((plan) =>
      removedExternalIdSet.has(plan.externalId)
    );
    if (removedPlanRows.length > 0) {
      await detachWorkRecordsAndDeleteAssignmentPlans({
        planIds: removedPlanRows.map((plan) => plan.id),
        db: tx,
      });
    }

    const state = await tx.assignmentBoardState.upsert({
      where: { orgId: organization.id },
      update: {
        cards: Prisma.JsonNull,
        assignments: Prisma.JsonNull,
      },
      create: {
        orgId: organization.id,
        cards: Prisma.JsonNull,
        assignments: Prisma.JsonNull,
      },
    });
    const assignmentPlans = await loadAssignmentPlanRowsForBoardTx(organization.id, tx);

    return {
      state,
      savedCards,
      assignmentPlans,
      stDraftWarnings: stTotalPreparation.warnings,
      editRevision: await assignmentBoardRevision(tx, organization.id),
    };
  }, 90000);
  const updatedState = updated?.state ?? null;
  const updatedCards = ensureArray(updated?.savedCards);
  const updatedAssignmentPlans = await annotateAssignmentPlanRowsWithPayrollLocks(
    organization.id,
    ensureArray(updated?.assignmentPlans)
  );
  const stDraftWarnings = ensureArray(updated?.stDraftWarnings);
  // Board save ST reverse propagation is driven only by explicit write-only stDrafts.
  // assignmentCtSnapshot is CT-only and must not be used as an ST source.

  res.json({
    ...toAssignmentBoardStateResponse(updatedState, updatedAssignmentPlans, updatedCards),
    warnings: stDraftWarnings,
    editRevision: updated.editRevision,
  });
});

// Vendor Organizations (2026-08-20 merge of BusinessPartner into
// Organization, see AGENTS.md). Every /business-partners* handler below
// queries Organization rows scoped by ownerOrgId+type instead of a separate
// BusinessPartner table, but keeps returning the original BusinessPartner
// DTO shape so the frontend needs no changes: contactName/contactPhone map
// to Organization.representative/phone.
const BUSINESS_PARTNER_SERVICE_INCLUDE = {
  partnerExpenseType: true,

};

const toBusinessPartnerResponse = (organizationRow: any) => ({
  ...entityProfile(organizationRow),
  id: organizationRow.id,
  name: organizationRow.name,
  type: organizationRow.type,
  partnerExpenseTypeId: organizationRow.partnerExpenseTypeId,
  partnerExpenseType: organizationRow.partnerExpenseType,
  contactName: organizationRow.representative ?? null,
  contactPhone: organizationRow.phone ?? null,
  isActive: organizationRow.isActive,
  createdAt: organizationRow.createdAt,
  createdBy: organizationRow.createdBy,
  updatedAt: organizationRow.updatedAt,
  serviceTypes: [],
});

const resolvePartnerServiceTypeIds = async (
  tx: any,
  ownerOrgId: number,
  rawIds: unknown,
  partnerType: string,
  retainedIds: number[] = []
) => {

  if (rawIds == null) return [];
  if (!Array.isArray(rawIds) || rawIds.some(id => typeof id !== 'number' || !Number.isSafeInteger(id) || id <= 0)) throw new Error("INVALID_OUTSOURCING_SERVICE_TYPE");
  const ids = Array.from(new Set(rawIds)) as number[];
  if (ids.length === 0) return [];
  const rows = await tx.outsourcingServiceType.findMany({
    where: { ownerOrgId, id: { in: ids }, systemDefaultId:{not:null}, OR:[{id:{in:retainedIds}},{systemDefault: {isActive:true,code:{not:'GENERAL'},OR:[{partnerRole:null},{partnerRole:{code:partnerType}}]}}] },
    select: { id: true },
  });
  if (rows.length !== ids.length) throw new Error("INVALID_OUTSOURCING_SERVICE_TYPE");
  return ids;
};

registerTransactionSettingRoutes(app, prisma, { requireOrgRole, requireSystemAdmin, actorId: getCurrentRequestActorEmployeeId,canAccessCodeItems:(scope:any)=>hasRoleAccessPolicyFeature(scope) });
registerPartnerClassificationRoutes(app,prisma,{requireOrgRole,getBusinessPartnerUsage,getCustomerUsage,loadCustomerPricingCounts:(organization:any,relationshipIds:number[])=>isManufacturerOrg(organization)?loadMissingSalesPriceStyleCountByRelationship({manufacturerOrgId:organization.id,relationshipIds}):new Map()});

app.get("/partner-transaction-costs", async (req, res) => {
  const access = await requireOrgRole(req, res, { allowedRoles: ORG_MANAGEMENT_ROLES });
  if (!access) return;
  const period = await loadManagementPeriod(prisma,access.organization.id);
  const transactionDate = managedDateRange(period,req.query);
  return res.json(await prisma.partnerTransactionCost.findMany({ where: { orgId: access.organization.id, transactionDate,OR:[{expenseRequestId:null},{expenseRequest:{deletedAt:null}}] }, include: costInclude, orderBy: [{ transactionDate: 'desc' }, { createdAt: 'desc' }, { id: 'desc' }] }));
});
registerEntityBankRoutes(app,prisma,{requireOrgRole,getActor:getCurrentRequestActorEmployeeId,loadPolicy:loadRoleAccessPolicySetting});
registerPartnerEditorRoutes(app,prisma,{requireOrgRole,actorId:getCurrentRequestActorEmployeeId});
registerCompanyConnectionRoutes(app,prisma,{requireOrgRole,getActor:getCurrentRequestActorEmployeeId});
registerExpensePayeeRoutes(app,prisma,{requireOrgRole,actorId:getCurrentRequestActorEmployeeId});
registerApprovalActionRoutes(app,prisma,{requireSystemAdmin,requireOrgRole,actorId:getCurrentRequestActorEmployeeId});
registerRevenueAnalysisRoutes(app,prisma,{requireOrgRole,actorId:getCurrentRequestActorEmployeeId,loadPolicy:loadRoleAccessPolicySetting,loadSalesValues:(orders:any[],db:any)=>loadCurrentOrderValueByOrderDbId(orders,db),loadCurrentProcesses:async(db:any,orgId:number,styleId:number)=>(await loadStyleProcessMirrorMapForStyleIds([styleId],{processOrgId:orgId,db,includePredictions:true})).get(styleId)||[],resolveTimes:(snapshot:any,items:any[])=>{
 const processes=normalizeStyleProcesses(snapshot),quantity=items.reduce((sum,item)=>sum+item.totalQuantity,0);
 const quantities={total:quantity,male:items.filter(item=>item.gender==='M').reduce((sum,item)=>sum+item.totalQuantity,0),female:items.filter(item=>item.gender==='W').reduce((sum,item)=>sum+item.totalQuantity,0),unspecified:items.filter(item=>!item.gender).reduce((sum,item)=>sum+item.totalQuantity,0)};
 if(!quantity||!processes.length||findStyleProcessGenderScopeAmbiguity(processes,quantities))return {ST:null,PT:null};
 const total=(basis:string)=>{let sum=0;for(const process of processes){const applicable=resolveStyleProcessRowApplicableQuantity(process,quantities);if(!applicable)continue;const raw=ensureArray(snapshot).find((row:any)=>row.styleProcessId&&row.styleProcessId===process.styleProcessId)||process;const at=sharedAtPerPieceSeconds(raw.atSharedPrediction,quantity);const seconds=basis==='AT'?at:basis==='ST'?resolveStyleProcessVersionStPerPieceSeconds(process,quantity):toOptionalProcessSeconds(process.pt);if(seconds===null||seconds<=0)return null;sum+=seconds*applicable;}return sum>0?sum/quantity:null;};
 return {ST:total('ST'),PT:total('PT'),AT:total('AT')};
}});
registerTransportExchangeRoutes(app,prisma,{requireOrgRole,actorId:getCurrentRequestActorEmployeeId,loadPolicy:loadRoleAccessPolicySetting});
registerShippingRequestRoutes(app,prisma,{requireOrgRole,actorId:getCurrentRequestActorEmployeeId,loadPolicy:loadRoleAccessPolicySetting});
registerStyleProductRoutes(app,prisma,{requireOrgRole,actorId:getCurrentRequestActorEmployeeId,loadPolicy:loadRoleAccessPolicySetting});
registerQuotationRoutes(app,prisma,{requireOrgRole,actorId:getCurrentRequestActorEmployeeId});
registerFreightRoutes(app,prisma,{requireOrgRole,actorId:getCurrentRequestActorEmployeeId,loadPolicy:loadRoleAccessPolicySetting});
registerLogisticsStatusRoutes(app,prisma,{requireOrgRole,actorId:getCurrentRequestActorEmployeeId,loadPolicy:loadRoleAccessPolicySetting});
registerChangeApprovalRoutes(app,prisma,{requireOrgRole,canAccess:hasRoleAccessPolicyFeature,actorId:getCurrentRequestActorEmployeeId,loadPolicy:loadRoleAccessPolicySetting,appendQuantityRemark:appendWorkLogQuantityRemark,syncProduction:async(orgId:number,assignmentPlanIds:number[])=>trySyncAssignmentPlanSideEffectsAfterWorkLogMutation({orgId,assignmentPlanIds,mode:'update'})});
registerWorkTimeRoutes(app,prisma,{requireOrgRole,actorId:getCurrentRequestActorEmployeeId});
registerEmployeeLeaveRoutes(app,prisma,{requireOrgRole,actorId:getCurrentRequestActorEmployeeId,loadPolicy:loadRoleAccessPolicySetting});
registerTenureRecognitionRoutes(app,prisma,{requireOrgRole,actorId:getCurrentRequestActorEmployeeId,loadPolicy:loadRoleAccessPolicySetting});
registerIndustryMenuRoutes(app,prisma,{requireSystemAdmin});
registerNavigationOrderRoutes(app,prisma,{requireSystemAdmin,requireOrgRole});
registerTextAcronymRoutes(app,prisma,{requireSystemAdmin});
registerSystemEntityRoutes(app,prisma,{requireSystemAdmin});
registerSystemShippingPortRoutes(app,prisma,{requireSystemAdmin});
registerCategoryPackagingRoutes(app,prisma,{requireOrgRole,actorId:getCurrentRequestActorEmployeeId});
registerCompanyIndustryRoutes(app,prisma,{requireOrgRole,actorId:getCurrentRequestActorEmployeeId});
registerApprovalReviewRoutes(app,prisma,{requireOrgRole,canAccess:hasRoleAccessPolicyFeature,actorId:getCurrentRequestActorEmployeeId});
registerExpenseDeletionRoutes(app,prisma,{requireOrgRole,actorId:getCurrentRequestActorEmployeeId});
registerExpenseEditorRoutes(app,prisma,{
  requireOrgRole, actorId:getCurrentRequestActorEmployeeId, appendQuantityRemark:appendWorkLogQuantityRemark,
  syncProduction:async(orgId: number,assignmentPlanIds: number[])=>trySyncAssignmentPlanSideEffectsAfterWorkLogMutation({orgId,assignmentPlanIds,mode:'update'}),
});
app.get('/expense-requests', async (req, res) => {
  const access = await requireOrgRole(req, res, { allowedRoles: ORG_MANAGEMENT_ROLES });
  if (!access) return;
  const orgId = access.organization.id;
  const period = await loadManagementPeriod(prisma, orgId);
  const requestDate = managedDateRange(period, req.query);
  const rows = await prisma.expenseRequest.findMany({ where: { orgId, requestDate,deletedAt:null }, include: EXPENSE_REQUEST_INCLUDE,
    orderBy: [{ requestDate: 'desc' }, { createdAt: 'desc' }, { id: 'desc' }] });
  const approvedRows=await attachExpenseApprovalStates(prisma,orgId,rows);
  const deletableRows=await attachExpenseOrigins(prisma,orgId,await attachExpenseDeletionAvailability(prisma,orgId,approvedRows,access.employee));
  return res.json(await Promise.all(deletableRows.map(async row => ({ ...row,...(row.paymentSchedule?.length?{paymentSchedule:await expensePaymentScheduleStatus(prisma,orgId,row.id)}:{}),partner:row.partner||employeePayee(row.payeeEmployee), ...expenseRequestTotals(row.items) }))));
});
app.post('/expense-requests/bulk',async(req,res)=>{
 const access=await requireOrgRole(req,res,{allowedRoles:ORG_MANAGEMENT_ROLES});if(!access)return;
 const actorId=getCurrentRequestActorEmployeeId();if(!actorId)return res.status(403).json({error:'ACTIVE_EMPLOYEE_REQUIRED'});
 const result=await retryEditTransaction(prisma,tx=>registerBulkExpenseRequests(tx,access.organization.id,actorId,req.body,appendWorkLogQuantityRemark),60000);
 const assignmentPlanIds=[...new Set(result.documents.flatMap((document:any)=>document.items.flatMap((item:any)=>item.outsourcedWorkRecord?[item.outsourcedWorkRecord.assignmentPlanId]:[])))] as number[];
 if(assignmentPlanIds.length)await trySyncAssignmentPlanSideEffectsAfterWorkLogMutation({orgId:access.organization.id,assignmentPlanIds,mode:'create'});
 return res.status(201).json(result);
});
app.post('/expense-requests', async (req, res) => {
  const access = await requireOrgRole(req, res, { allowedRoles: ORG_MANAGEMENT_ROLES });
  if (!access) return;
  const actorId = getCurrentRequestActorEmployeeId();
  if (!actorId) return res.status(403).json({ error: 'ACTIVE_EMPLOYEE_REQUIRED' });
  const orgId = access.organization.id;
  const document = await retryEditTransaction(prisma, tx => registerExpenseRequest(tx, orgId, actorId, {...req.body,automaticRequestDate:true}, appendWorkLogQuantityRemark), 60000);
  const assignmentPlanIds = [...new Set(document.items.flatMap((item: any) => item.outsourcedWorkRecord ? [item.outsourcedWorkRecord.assignmentPlanId] : []))] as number[];
  if (assignmentPlanIds.length) await trySyncAssignmentPlanSideEffectsAfterWorkLogMutation({ orgId, assignmentPlanIds, mode: 'create' });
  return res.status(201).json(document);
});
app.get("/outsourcing-requests", async (req, res) => {
  const access = await requireOrgRole(req, res, { allowedRoles: ORG_MANAGEMENT_ROLES });
  if (!access) return;
  const orgId = access.organization.id;
  const period = await loadManagementPeriod(prisma,orgId);
  const transactionDate = managedDateRange(period,req.query);
  const [costs, records] = await Promise.all([
    prisma.partnerTransactionCost.findMany({ where: { orgId, transactionDate,OR:[{expenseRequestId:null},{expenseRequest:{deletedAt:null}}] }, include: REQUEST_INCLUDE }),
    prisma.outsourcedWorkRecord.findMany({ where: { orgId, transactionCost: null, workLog: { AND: [managedWorkLogWhere(period),{ displayDate: transactionDate }] } }, include: {
      outsourcingPartner: { select: { id: true, name: true } },
      workLog: { select: { displayDate: true } },
      assignmentPlan: { select: { workOrderId: true, workOrder: { select: { id: true, orderNumber: true } } } },
      style: { select: { id: true, name: true, code: true } },
      styleProcess: { select: { id: true, processName: true, processCode: true } },
      createdByEmployee: { select: { id: true, name: true } },
    } }),
  ]);
  const paidCosts=await attachExpensePaymentCompletion(prisma,orgId,costs);
  return res.json([...paidCosts.map(row => ({ ...row,partner:row.partner||employeePayee(row.payeeEmployee), sourceKind: 'COST_REQUEST' })), ...historicalOutsourcingRows(records)].sort((a, b) => b.transactionDate.localeCompare(a.transactionDate)));
});
app.post("/partner-transaction-costs", async (req, res) => {
  const access = await requireOrgRole(req, res, { allowedRoles: ORG_MANAGEMENT_ROLES, allowSystemAdmin: false });
  if (!access) return;
  // New costs use the document writer, READY evidence FKs and approval workflow.
  // Keep historical costs readable; an old client must never create a raw cost.
  return res.status(410).json({ error: 'LEGACY_COST_REGISTRATION_RETIRED' });
});
app.get('/transaction-request-options', async (req, res) => {
  const access = await requireOrgRole(req, res, { allowedRoles: ORG_MANAGEMENT_ROLES });
  if (!access) return;
  const orgId = access.organization.id, workOrderId = toPositiveIntOrNull(req.query.workOrderId);
  if (!workOrderId || !await prisma.workOrder.findFirst({ where: { id: workOrderId, orgId } })) return res.status(404).json({ error: 'order not found' });
  const [items, plans] = await Promise.all([
    prisma.workOrderItem.findMany({ where: { workOrderId }, select: { style: { select: { id: true, name: true, code: true, styleProcesses: { where: { isActive: true, orgId }, select: { id: true, processName: true, processCode: true } } } } } }),
    prisma.assignmentPlan.findMany({ where: { orgId, workOrderId, isCompleted: false, ctReviewRequired: false }, select: { id: true, styleId: true, factory: { select: { name: true } }, assignmentCtSnapshot: true, assignmentStSnapshot: true, styleProcessVersionId: true } }),
  ]);
  return res.json({ styles: [...new Map(items.filter(item => item.style).map(item => [item.style!.id, item.style])).values()], plans: plans.filter(plan => hasValidAssignmentProcessRefs(plan, false)).map(plan => ({ id: plan.id, styleId: plan.styleId, factoryName: plan.factory.name, processIds: snapshotProcessIds(plan.assignmentCtSnapshot) })) });
});
app.post('/outsourcing-requests', async (req, res) => {
  const access = await requireOrgRole(req, res, { allowedRoles: ORG_MANAGEMENT_ROLES });
  if (!access) return;
  const actorId = getCurrentRequestActorEmployeeId();
  if (!actorId) return res.status(403).json({ error: 'ACTIVE_EMPLOYEE_REQUIRED' });
  const orgId = access.organization.id;
  // Older single-line clients use the same versioned, audited document writer.
  const row = await prisma.$transaction(async tx => {
    const document = await registerExpenseRequest(tx, orgId, actorId, {
      scheduledPaymentDate:req.body?.scheduledPaymentDate, remark: req.body?.remark, approverEmployeeIds: req.body?.approverEmployeeIds, requestDate: req.body?.transactionDate,
      partnerOrgId: req.body?.partnerOrgId, clientKey: req.body?.clientKey, items: [req.body],
    }, appendWorkLogQuantityRemark);
    return document.items[0];
  }, { isolationLevel: 'Serializable', timeout: 30000 });
  if (row.outsourcedWorkRecord) {
    const planId = row.outsourcedWorkRecord.assignmentPlanId;

    await trySyncAssignmentPlanSideEffectsAfterWorkLogMutation({ orgId, assignmentPlanIds: [planId], mode: 'create' });
  }
  return res.status(201).json(row);
});

app.get("/business-partners", async (req, res) => {
  const organization = await getOrganizationByQuery(req);
  if (!organization) return res.status(404).json({ ok: false, error: "organization not found" });
  const type = resolveOptionalString(req.query.type, null);
  if (type && !['PROCESS_OUTSOURCING', 'MATERIAL_SUPPLIER', 'LOGISTICS_PROVIDER'].includes(type)) {
    return res.status(400).json({ ok: false, error: "invalid partner type" });
  }
  const rows = await prisma.organization.findMany({
    where: {
      ownerOrgId: organization.id,
      type: type ? (type as any) : { in: ['PROCESS_OUTSOURCING', 'MATERIAL_SUPPLIER', 'LOGISTICS_PROVIDER'] },
      ...(String(req.query.forProduction) === '1' ? garmentOutsourcingPartnerWhere(organization.id) : {}),
    },
    orderBy: [{ isActive: "desc" }, { name: "asc" }],
    include: BUSINESS_PARTNER_SERVICE_INCLUDE,
  });
  const usedIds = await getBusinessPartnerUsage(prisma, rows.map(row => row.id));
  res.json(await attachPartnerClassifications(prisma,organization.id,rows.map(row => ({ ...toBusinessPartnerResponse(row), hasUsageHistory: usedIds.has(row.id) }))));
});

app.post("/business-partners", async (req, res) => {
  const accessContext = await requireOrgRole(req, res, { allowedRoles: ORG_MANAGEMENT_ROLES });
  if (!accessContext) return;
  const { organization } = accessContext;
  const name = normalizeLocalizedName(req.body, "name").name;
  const type = resolveOptionalString(req.body?.type, "PROCESS_OUTSOURCING");
  if(req.body?.partnerExpenseTypeId!=null)throw createHttpError(410,'ACCOUNTING_TYPES_RETIRED');


  if (!name) return res.status(400).json({ ok: false, error: "partner name is required" });
  if (!['PROCESS_OUTSOURCING', 'MATERIAL_SUPPLIER', 'LOGISTICS_PROVIDER'].includes(type || '')) {
    return res.status(400).json({ ok: false, error: "invalid partner type" });
  }
  const actor = resolveOptionalString(getRequesterEmail(req), "system@baro.local") || "system@baro.local";
  let row: any;
  try {
    row = await prisma.$transaction(async (tx) => {
      const serviceTypeIds = await resolvePartnerServiceTypeIds(tx, organization.id, req.body?.serviceTypeIds, type || "");

      const retained=await tx.organization.findUnique({where:{ownerOrgId_type_name:{ownerOrgId:organization.id,type:type as any,name}}});
      const linkedCompany=await linkedPartnerCompany(tx,organization.id,retained?.id,req.body?.companyConnection,req.body);
      const identity=resolvePartnerIdentity(req.body,name,retained,linkedCompany),{code}=identity;
      if(code&&await tx.organization.findFirst({where:{code:{equals:code,mode:'insensitive'},...(retained?{id:{not:retained.id}}:{})}}))throw createHttpError(409,'PARTNER_CODE_CONFLICT');

      const partner = await tx.organization.upsert({
        where: { ownerOrgId_type_name: { ownerOrgId: organization.id, type: type as any, name } },
        create: { ...partnerProfilePatch(req.body,entityDocumentContactBaseline(retained,linkedCompany)), ...identity, ownerOrgId: organization.id, name, type: type as any, createdBy: actor, ...subscriberProfilePatch(linkedCompany) },
        update: { ...partnerProfilePatch(req.body,entityDocumentContactBaseline(retained,linkedCompany)), ...identity, ...subscriberProfilePatch(linkedCompany) },
      });
      await connectPartnerCompany(tx,organization.id,partner.id,getCurrentRequestActorEmployeeId(),req.body?.companyConnection);
      await saveClassification(tx,organization.id,partner.id,getCurrentRequestActorEmployeeId(),req.body?.classification);
      if(req.body?.bankAccounts!==undefined)await saveNewPartnerBankAccounts(tx,organization.id,getCurrentRequestActorEmployeeId()!,partner.id,req.body.bankAccounts);
      if(req.body?.contacts)await savePartnerContacts(tx,organization.id,partner.id,getCurrentRequestActorEmployeeId()!,req.body.contacts);
      if(Array.isArray(req.body?.serviceTypeIds))await tx.organizationOutsourcingServiceType.deleteMany({ where: { partnerOrgId: partner.id } });
      if (serviceTypeIds.length) await tx.organizationOutsourcingServiceType.createMany({ data: serviceTypeIds.map((serviceTypeId) => ({ partnerOrgId: partner.id, serviceTypeId, ownerOrgId: organization.id })) });
      return tx.organization.findUniqueOrThrow({ where: { id: partner.id }, include: BUSINESS_PARTNER_SERVICE_INCLUDE });
    });
  } catch (error) {
    if ((error as any)?.code==='P2002' && String((error as any)?.meta?.target||'').toLowerCase().includes('code')) return res.status(409).json({error:'PARTNER_CODE_CONFLICT'});
    if (error instanceof Error && error.message === "INVALID_OUTSOURCING_SERVICE_TYPE") return res.status(400).json({ ok: false, error: "invalid outsourcing service type" });
    throw error;
  }
  res.status(201).json((await attachPartnerClassifications(prisma,organization.id,[toBusinessPartnerResponse(row)]))[0]);
});

app.put("/business-partners/:id", async (req, res) => {
  const accessContext = await requireOrgRole(req, res, { allowedRoles: ORG_MANAGEMENT_ROLES });
  if (!accessContext) return;
  const { organization } = accessContext;
  const id = toPositiveIntOrNull(req.params.id);
  if (!id) return res.status(400).json({ ok: false, error: "invalid partner id" });
  const existing = await prisma.organization.findFirst({ where: { id, ownerOrgId: organization.id, type: { in: ['PROCESS_OUTSOURCING', 'MATERIAL_SUPPLIER', 'LOGISTICS_PROVIDER'] } } });
  if (!existing) return res.status(404).json({ ok: false, error: "business partner not found" });

  const name = normalizeLocalizedName(req.body, "name").name;
  if (!name) return res.status(400).json({ ok: false, error: "partner name is required" });
  const requestedType = resolveOptionalString(req.body?.type, null);
  if (requestedType && !['PROCESS_OUTSOURCING', 'MATERIAL_SUPPLIER', 'LOGISTICS_PROVIDER'].includes(requestedType)) {
    return res.status(400).json({ ok: false, error: "invalid partner type" });
  }
  const type = requestedType || existing.type;
  if(req.body?.partnerExpenseTypeId!==undefined&&req.body.partnerExpenseTypeId!==existing.partnerExpenseTypeId)throw createHttpError(410,'ACCOUNTING_TYPES_RETIRED');


  const isActive = typeof req.body?.isActive === "boolean" ? req.body.isActive : existing.isActive;
  const hasServiceTypeSelection = Array.isArray(req.body?.serviceTypeIds);

  const conflict = await prisma.organization.findFirst({
    where: { ownerOrgId: organization.id, type: type as any, name, id: { not: id } },
  });
  if (conflict) {
    return res.status(409).json({ ok: false, error: "a partner with this name and type already exists" });
  }

  let row: any;
  try {
    row = await prisma.$transaction(async (tx) => {
      const locked = await tx.$queryRawUnsafe<{ id: number; type: string }[]>('SELECT id, type FROM "Organization" WHERE id = $1 AND "ownerOrgId" = $2 FOR UPDATE', id, organization.id);
      if (!locked[0] || locked[0].type !== existing.type) throw new Error('PARTNER_CHANGED');
      if (type !== existing.type && (await getBusinessPartnerUsage(tx, [id])).has(id)) throw new Error('PARTNER_HAS_TRANSACTION_HISTORY');
      const linkedCompany=await linkedPartnerCompany(tx,organization.id,id,req.body?.companyConnection,req.body);
      const identity=resolvePartnerIdentity(req.body,name,existing,linkedCompany),{code}=identity;
      if(code&&await tx.organization.findFirst({where:{code:{equals:code,mode:'insensitive'},id:{not:id}}}))throw createHttpError(409,'PARTNER_CODE_CONFLICT');
      const retained = await tx.organizationOutsourcingServiceType.findMany({where:{partnerOrgId:id,ownerOrgId:organization.id},select:{serviceTypeId:true}});
      const serviceTypeIds = await resolvePartnerServiceTypeIds(tx, organization.id, req.body?.serviceTypeIds, type,retained.map(row=>row.serviceTypeId));
      await tx.organization.update({ where: { id }, data: { ...partnerProfilePatch(req.body,entityDocumentContactBaseline(existing,linkedCompany)), ...identity, name, type: type as any, isActive, ...subscriberProfilePatch(linkedCompany) } });
      await connectPartnerCompany(tx,organization.id,id,getCurrentRequestActorEmployeeId(),req.body?.companyConnection);
      await saveClassification(tx,organization.id,id,getCurrentRequestActorEmployeeId(),req.body?.classification);
      if (hasServiceTypeSelection) {
        await tx.organizationOutsourcingServiceType.deleteMany({ where: { partnerOrgId: id } });
        if (serviceTypeIds.length) await tx.organizationOutsourcingServiceType.createMany({ data: serviceTypeIds.map((serviceTypeId) => ({ partnerOrgId: id, serviceTypeId, ownerOrgId: organization.id })) });
      }
      return tx.organization.findUniqueOrThrow({ where: { id }, include: BUSINESS_PARTNER_SERVICE_INCLUDE });
    });
  } catch (error) {
    if ((error as any)?.code==='P2002' && String((error as any)?.meta?.target||'').toLowerCase().includes('code')) return res.status(409).json({error:'PARTNER_CODE_CONFLICT'});
    if (error instanceof Error && ['PARTNER_CHANGED', 'PARTNER_HAS_TRANSACTION_HISTORY'].includes(error.message)) return res.status(409).json({ error: error.message });
    if (error instanceof Error && error.message === "INVALID_OUTSOURCING_SERVICE_TYPE") return res.status(400).json({ ok: false, error: "invalid outsourcing service type" });
    throw error;
  }
  res.json((await attachPartnerClassifications(prisma,organization.id,[toBusinessPartnerResponse(row)]))[0]);
});

app.delete('/business-partners/:id', async (req, res) => {
  const access = await requireOrgRole(req, res, { allowedRoles: ORG_MANAGEMENT_ROLES });
  if (!access) return;
  const id = toPositiveIntOrNull(req.params.id);
  if (!id) return res.status(400).json({ error: 'INVALID_PARTNER_ID' });
  try {
    await prisma.$transaction(tx => deleteUnusedBusinessPartner(tx, access.organization.id, id));
    return res.json({ ok: true });
  } catch (error: any) {
    if (error.message === 'BUSINESS_PARTNER_NOT_FOUND') return res.status(404).json({ error: error.message });
    if (error.message === 'PARTNER_HAS_TRANSACTION_HISTORY' || error.code === 'P2003') return res.status(409).json({ error: 'PARTNER_HAS_TRANSACTION_HISTORY' });
    throw error;
  }
});

app.get("/business-partners/:id/history", async (req, res) => {
  const organization = await getOrganizationByQuery(req);
  if (!organization) return res.status(404).json({ ok: false, error: "organization not found" });
  const id = toPositiveIntOrNull(req.params.id);
  if (!id) return res.status(400).json({ ok: false, error: "invalid partner id" });
  const partner = await prisma.organization.findFirst({ where: { id, ownerOrgId: organization.id } });
  if (!partner) return res.status(404).json({ ok: false, error: "business partner not found" });
  const period = await loadManagementPeriod(prisma,organization.id);
  const records = await prisma.outsourcedWorkRecord.findMany({
    where: { orgId: organization.id, outsourcingPartnerId: id, workLog: managedWorkLogWhere(period) },
    orderBy: [{ workLog: { displayDate: "desc" } }, { id: "desc" }],
    include: {
      workLog: { select: { displayDate: true } },
      style: { select: { code: true, name: true } },
      styleProcess: { select: { processCode: true, processName: true } },
    },
  });
  res.json({
    partner: (await attachPartnerClassifications(prisma,organization.id,[toBusinessPartnerResponse(partner)]))[0],
    costs: await prisma.partnerTransactionCost.findMany({ where: { orgId: organization.id, partnerOrgId: id,OR:[{expenseRequestId:null},{expenseRequest:{deletedAt:null}}], transactionDate: { gte: period.startDate } }, include: { ...costInclude, transactionCode: { include: { base: { include: { industryLinks: { include: { industry: true } } } } } } }, orderBy: [{ transactionDate: 'desc' }, { createdAt: 'desc' }, { id: 'desc' }] }),
    records: records.map((record) => ({
      id: record.id,
      workDate: record.workLog?.displayDate || null,
      coverageStartDate: null,
      coverageEndDate: null,
      styleCode: record.style?.code || "",
      styleName: record.style?.name || "",
      processCode: record.styleProcess?.processCode || "",
      processName: record.styleProcess?.processName || "",
      unitPrice: toOptionalFiniteNumber(record.outsourceUnitPrice, 0),
      quantity: record.quantity,
      amount: Number(record.outsourceUnitPrice || 0) * record.quantity,
      vendorNameSnapshot: record.outsourceVendorName,
    })),
  });
});

app.get("/customers", async (req, res) => {
  const organization = await getOrganizationByQuery(req);
  if (!organization) {
    return res.status(404).json({ ok: false, error: "organization not found" });
  }

  if (!resolveCustomerPerspective(organization)) {
    return res.status(400).json({
      ok: false,
      error: "invalid organization type",
    });
  }

  const where = resolveCustomerPerspective(organization) === "MANUFACTURER"
    ? { manufacturerOrgId: organization.id }
    : { brandOrgId: organization.id };
  if (req.query.quotation === "1" && req.query.countOnly === "1") {
    if (!isManufacturerOrg(organization)) return res.json({ total: 0 });
    const ids = await prisma.orgRelationship.findMany({ where, select: { id: true } });
    const counts = await loadMissingSalesPriceStyleCountByRelationship({
      manufacturerOrgId: organization.id,
      relationshipIds: ids.map(item => item.id),
    });
    return res.json({ total: ids.filter(item => (counts.get(item.id) ?? 0) > 0).length });
  }
  const relationships = await prisma.orgRelationship.findMany({
    where,
    include: { brand: true, manufacturer: true, systemIndustry: true },
    orderBy: { id: "asc" },
  });

  const perspective = resolveCustomerPerspective(organization)!;
  const missingPriceCountByRelationship = isManufacturerOrg(organization)
    ? await loadMissingSalesPriceStyleCountByRelationship({
        manufacturerOrgId: organization.id,
        relationshipIds: relationships.map((item) => item.id),
      })
    : new Map<number, number>();
  const customerUsage = await getCustomerUsage(prisma, relationships.map(item => item.id));
  res.json(await attachPartnerClassifications(prisma,organization.id,relationships.map((item) => ({
    ...toCustomerResponse(item, perspective),
    hasUsageHistory: customerUsage.has(item.id),
    missingSalesPriceStyleCount: missingPriceCountByRelationship.get(item.id) ?? 0,
  }))));
});

app.get("/customers/:id/quantity-buckets", async (req, res) => {
  const relationshipId = toPositiveIntOrNull(req.params.id);
  if (relationshipId === null) {
    return res.status(400).json({ ok: false, error: "invalid customer id" });
  }
  const accessContext = await requireOrgRole(req, res, {
    allowedRoles: ORG_MANAGEMENT_ROLES,
  });
  if (!accessContext) return;
  const { organization } = accessContext;
  const relationship = await prisma.orgRelationship.findFirst({
    where: {
      id: relationshipId,
      OR: [
        { manufacturerOrgId: organization.id },
        { brandOrgId: organization.id },
      ],
    },
    include: {
      salesBucketSetVersion: {
        include: {
          quantityBucketSet: { select: { id: true, name: true } },
          entries: { orderBy: { bucketQuantity: "asc" } },
        },
      },
    },
  });
  if (!relationship) {
    return res.status(404).json({ ok: false, error: "customer not found" });
  }
  const styles = await prisma.style.findMany({
    where: { customerOrgId: relationship.brandOrgId, orgId: relationship.manufacturerOrgId },
    orderBy: [{ name: "asc" }, { id: "asc" }],
    select: {
      id: true,
      name: true,
      code: true,
      salesBucketOverrides: {
        where: { orgRelationshipId: relationship.id },
        include: {
          quantityBucketSetVersion: {
            include: {
              quantityBucketSet: { select: { id: true, name: true } },
              entries: { orderBy: { bucketQuantity: "asc" } },
            },
          },
        },
      },
    },
  });
  const orderedStyleQuantities = await prisma.workOrderItem.groupBy({
    by: ["workOrderId", "styleId"],
    where: {
      styleId: { in: styles.map(style => style.id) },
      totalQuantity: { gt: 0 },
      workOrder: { sellerOrgId: relationship.manufacturerOrgId, buyerOrgId: relationship.brandOrgId },
    },
    _sum: { totalQuantity: true },
  });
  const quantitiesByStyle = new Map<number, Set<number>>();
  for (const row of orderedStyleQuantities) {
    if (row.styleId == null || !row._sum.totalQuantity) continue;
    const quantities = quantitiesByStyle.get(row.styleId) || new Set<number>();
    quantities.add(row._sum.totalQuantity);
    quantitiesByStyle.set(row.styleId, quantities);
  }
  const toVersionResponse = (version: any) =>
    version
      ? {
          id: version.id,
          setId: version.quantityBucketSetId,
          setName: version.quantityBucketSet?.name ?? "",
          versionNumber: version.versionNumber,
          quantities: ensureArray(version.entries).map((entry) => entry.bucketQuantity),
        }
      : null;
  res.json({
    customerId: relationship.id,
    defaultVersion: toVersionResponse(relationship.salesBucketSetVersion),
    styles: styles.map((style) => {
      const override = style.salesBucketOverrides[0] ?? null;
      return {
        id: style.id,
        name: style.name,
        code: style.code,
        source: override ? "STYLE_OVERRIDE" : "CUSTOMER_DEFAULT",
        orderQuantities: [...(quantitiesByStyle.get(style.id) || [])],
        version: toVersionResponse(
          override?.quantityBucketSetVersion ?? relationship.salesBucketSetVersion
        ),
      };
    }),
  });
});

app.put("/customers/:id/quantity-buckets", async (req, res) => {
  const relationshipId = toPositiveIntOrNull(req.params.id);
  if (relationshipId === null) {
    return res.status(400).json({ ok: false, error: "invalid customer id" });
  }
  const accessContext = await requireOrgRole(req, res, {
    allowedRoles: ORG_MANAGEMENT_ROLES,
  });
  if (!accessContext) return;
  const { organization } = accessContext;
  const relationship = await prisma.orgRelationship.findFirst({
    where: {
      id: relationshipId,
      manufacturerOrgId: organization.id,
    },
    include: {
      salesBucketSetVersion: {
        select: { quantityBucketSetId: true },
      },
    },
  });
  if (!relationship) {
    return res.status(404).json({ ok: false, error: "customer not found" });
  }
  const quantities = normalizeQuantityBucketValues(req.body?.quantities);
  const styleId = toPositiveIntOrNull(req.body?.styleId);
  const expectedVersionId = toPositiveIntOrNull(req.body?.expectedVersionId);
  const useCustomerDefault = req.body?.useCustomerDefault === true;
  if (expectedVersionId === null) {
    return res.status(400).json({ ok: false, error: "expectedVersionId is required" });
  }
  const actor = getCurrentRequestActor();
  const actorEmployeeId = getCurrentRequestActorEmployeeId();

  const result = await prisma.$transaction(
    async (tx) => {
      const currentRelationship = await tx.orgRelationship.findFirst({
        where: { id: relationship.id, manufacturerOrgId: organization.id },
        include: {
          salesBucketSetVersion: {
            include: {
              quantityBucketSet: { select: { id: true } },
              entries: { orderBy: { bucketQuantity: "asc" } },
            },
          },
          timeBucketSetVersion: {
            include: {
              quantityBucketSet: { select: { id: true } },
              entries: { orderBy: { bucketQuantity: "asc" } },
            },
          },
        },
      });
      if (!currentRelationship) throw createHttpError(404, "customer not found");
      if (!currentRelationship.timeBucketSetVersion) {
        throw createHttpError(409, "relationship time bucket version is missing");
      }
      if (styleId !== null) {
        const style = await tx.style.findFirst({
          where: { id: styleId, customerOrgId: relationship.brandOrgId, orgId: relationship.manufacturerOrgId },
          select: {
            id: true,
            timeBucketSource: true,
            timeBucketSetVersionId: true,
            timeBucketSetVersion: {
              select: { id: true, quantityBucketSetId: true },
            },
            timeBucketOverrides: {
              where: { orgRelationshipId: relationship.id },
              select: {
                quantityBucketSetVersion: {
                  include: {
                    quantityBucketSet: { select: { id: true } },
                    entries: { orderBy: { bucketQuantity: "asc" } },
                  },
                },
              },
            },
            salesBucketOverrides: {
              where: { orgRelationshipId: relationship.id },
              select: {
                quantityBucketSetVersion: {
                  include: {
                    entries: { orderBy: { bucketQuantity: "asc" } },
                  },
                },
              },
            },
          },
        });
        if (!style) throw createHttpError(404, "style not found for customer");
        const previousTimeOverrideVersion =
          style.timeBucketOverrides[0]?.quantityBucketSetVersion ?? null;
        const previousTimeVersion =
          previousTimeOverrideVersion ?? currentRelationship.timeBucketSetVersion;
        if (useCustomerDefault) {
          const previousOverrideVersion =
            style.salesBucketOverrides[0]?.quantityBucketSetVersion ?? null;
          const currentlyActiveVersion =
            previousOverrideVersion ?? currentRelationship.salesBucketSetVersion;
          if (!currentlyActiveVersion || currentlyActiveVersion.id !== expectedVersionId) {
            throw createHttpError(409, "quantity buckets changed since this screen was loaded; refresh and try again");
          }
          const defaultVersionId = currentRelationship.salesBucketSetVersionId;
          if (!defaultVersionId) {
            throw createHttpError(409, "customer default bucket version is missing");
          }
          const defaultEntries = await tx.quantityBucketEntry.findMany({
            where: { quantityBucketSetVersionId: defaultVersionId },
            orderBy: { bucketQuantity: "asc" },
            select: { id: true, bucketQuantity: true },
          });
          const defaultQuantities = normalizeQuantityBucketValues(
            defaultEntries.map((entry) => entry.bucketQuantity)
          );
          if (!previousOverrideVersion && !previousTimeOverrideVersion) {
            return {
              versionId: defaultVersionId,
              styleId: style.id,
              quantities: defaultQuantities,
              addedQuantities: [],
              removedQuantities: [],
              affectedStyleCount: 0,
              copiedPriceCount: 0,
              unreviewedStandardCount: 0,
            };
          }
          const previousQuantities = previousOverrideVersion
            ? normalizeQuantityBucketValues(
                previousOverrideVersion.entries.map((entry) => entry.bucketQuantity)
              )
            : defaultQuantities;
          const addedQuantities = defaultQuantities.filter(
            (quantity) => !previousQuantities.includes(quantity)
          );
          const removedQuantities = previousQuantities.filter(
            (quantity) => !defaultQuantities.includes(quantity)
          );
          const previousTimeQuantities = normalizeQuantityBucketValues(
            previousTimeVersion.entries.map((entry: any) => entry.bucketQuantity)
          );
          const addedTimeQuantities = defaultQuantities.filter(
            (quantity) => !previousTimeQuantities.includes(quantity)
          );
          // A style override is not the customer's canonical default price list.
          // Returning to the default must therefore only switch the version link.
          const copiedPriceCount = 0;
          const unreviewedStandardCount =
            await syncRelationshipStyleStandards({
                  db: tx,
                  transitions: [{
                    styleId: style.id,
                    processOrgId: organization.id,
                    previousVersionId: previousTimeVersion.id,
                    nextVersionId: currentRelationship.timeBucketSetVersion.id,
                  }],
                  addedBucketQuantities: addedTimeQuantities,
                });
          await tx.orgRelationshipStyleTimeBucket.deleteMany({
            where: { orgRelationshipId: relationship.id, styleId: style.id },
          });
          await tx.orgRelationshipStyleSalesBucket.deleteMany({
            where: {
              orgRelationshipId: relationship.id,
              styleId: style.id,
            },
          });
          return {
            versionId: defaultVersionId,
            styleId: style.id,
            quantities: defaultQuantities,
            addedQuantities,
            removedQuantities,
            affectedStyleCount: 1,
            copiedPriceCount,
            unreviewedStandardCount,
          };
        }
        const previousVersion =
          style.salesBucketOverrides[0]?.quantityBucketSetVersion ??
          currentRelationship.salesBucketSetVersion;
        if (!previousVersion) throw createHttpError(409, "sales bucket version is missing");
        if (previousVersion.id !== expectedVersionId) {
          throw createHttpError(409, "quantity buckets changed since this screen was loaded; refresh and try again");
        }
        const previousQuantities = normalizeQuantityBucketValues(
          ensureArray(previousVersion?.entries).map((entry) => entry.bucketQuantity)
        );
        const addedQuantities = quantities.filter((quantity) => !previousQuantities.includes(quantity));
        const removedQuantities = previousQuantities.filter((quantity) => !quantities.includes(quantity));
        const retainedQuantities = quantities.filter((quantity) => previousQuantities.includes(quantity));
        const previousTimeQuantities = normalizeQuantityBucketValues(
          previousTimeVersion.entries.map((entry: any) => entry.bucketQuantity)
        );
        const addedTimeQuantities = quantities.filter(
          (quantity) => !previousTimeQuantities.includes(quantity)
        );
        const removedTimeQuantities = previousTimeQuantities.filter(
          (quantity) => !quantities.includes(quantity)
        );
        if (
          addedQuantities.length === 0 &&
          removedQuantities.length === 0 &&
          addedTimeQuantities.length === 0 &&
          removedTimeQuantities.length === 0
        ) {
          return {
            versionId: previousVersion.id,
            styleId: style.id,
            addedQuantities,
            removedQuantities,
            affectedStyleCount: 0,
            copiedPriceCount: 0,
            unreviewedStandardCount: 0,
          };
        }
        const version = await createRelationshipBucketSetVersion({
          db: tx,
          orgId: organization.id,
          setName: `CUSTOMER_SALES_BUCKETS_${relationship.id}_STYLE_${style.id}`,
          existingSetId:
            style.salesBucketOverrides[0]?.quantityBucketSetVersion
              ?.quantityBucketSetId ?? null,
          bucketQuantities: quantities,
          actor,
        });
        const copiedPriceCount = await copyRetainedSalesPricesToVersion({
          db: tx,
          relationshipId: relationship.id,
          styleIds: [style.id],
          previousVersionId: previousVersion?.id ?? null,
          nextVersion: version,
          retainedQuantities,
          actor,
        });
        const timeVersion = await createRelationshipBucketSetVersion({
          db: tx,
          orgId: organization.id,
          setName: `RELATIONSHIP_TIME_BUCKETS_${relationship.id}_STYLE_${style.id}`,
          existingSetId: previousTimeOverrideVersion?.quantityBucketSetId ?? null,
          bucketQuantities: quantities,
          actor,
        });
        const unreviewedStandardCount =
          await syncRelationshipStyleStandards({
                db: tx,
                transitions: [{
                  styleId: style.id,
                  processOrgId: organization.id,
                  previousVersionId: previousTimeVersion.id,
                  nextVersionId: timeVersion.id,
                }],
                addedBucketQuantities: addedTimeQuantities,
              });
        await tx.orgRelationshipStyleTimeBucket.upsert({
          where: {
            orgRelationshipId_styleId: {
              orgRelationshipId: relationship.id,
              styleId: style.id,
            },
          },
          create: {
            orgRelationshipId: relationship.id,
            manufacturerOrgId: currentRelationship.manufacturerOrgId,
            brandOrgId: currentRelationship.brandOrgId,
            styleId: style.id,
            quantityBucketSetVersionId: timeVersion.id,
            createdBy: actor,
            createdByEmployeeId: actorEmployeeId,
            updatedByEmployeeId: actorEmployeeId,
          },
          update: {
            quantityBucketSetVersionId: timeVersion.id,
            updatedByEmployeeId: actorEmployeeId,
          },
        });
        await tx.orgRelationshipStyleSalesBucket.upsert({
          where: {
            orgRelationshipId_styleId: {
              orgRelationshipId: relationship.id,
              styleId: style.id,
            },
          },
          create: {
            orgRelationshipId: relationship.id,
            manufacturerOrgId: currentRelationship.manufacturerOrgId,
            brandOrgId: currentRelationship.brandOrgId,
            styleId: style.id,
            quantityBucketSetVersionId: version.id,
          },
          update: { quantityBucketSetVersionId: version.id },
        });
        return {
          versionId: version.id,
          styleId: style.id,
          addedQuantities,
          removedQuantities,
          affectedStyleCount: 1,
          copiedPriceCount,
          unreviewedStandardCount,
        };
      }

      const previousVersion = currentRelationship.salesBucketSetVersion;
      if (!previousVersion) throw createHttpError(409, "customer default bucket version is missing");
      if (previousVersion.id !== expectedVersionId) {
        throw createHttpError(409, "quantity buckets changed since this screen was loaded; refresh and try again");
      }
      const previousQuantities = normalizeQuantityBucketValues(
        previousVersion.entries.map((entry) => entry.bucketQuantity)
      );
      const addedQuantities = quantities.filter((quantity) => !previousQuantities.includes(quantity));
      const removedQuantities = previousQuantities.filter((quantity) => !quantities.includes(quantity));
      const retainedQuantities = quantities.filter((quantity) => previousQuantities.includes(quantity));
      const previousTimeQuantities = normalizeQuantityBucketValues(
        currentRelationship.timeBucketSetVersion.entries.map(
          (entry) => entry.bucketQuantity
        )
      );
      const addedTimeQuantities = quantities.filter(
        (quantity) => !previousTimeQuantities.includes(quantity)
      );
      const removedTimeQuantities = previousTimeQuantities.filter(
        (quantity) => !quantities.includes(quantity)
      );
      const salesBucketsChanged =
        addedQuantities.length > 0 || removedQuantities.length > 0;
      const timeBucketsChanged =
        addedTimeQuantities.length > 0 || removedTimeQuantities.length > 0;
      if (!salesBucketsChanged && !timeBucketsChanged) {
        return {
          versionId: previousVersion.id,
          addedQuantities,
          removedQuantities,
          affectedStyleCount: 0,
          copiedPriceCount: 0,
          unreviewedStandardCount: 0,
        };
      }
      const relationshipStyles = await tx.style.findMany({
        where: {
          customerOrgId: relationship.brandOrgId, orgId: relationship.manufacturerOrgId,
        },
        select: {
          id: true,
          salesBucketOverrides: {
            where: { orgRelationshipId: relationship.id },
            select: { id: true },
          },
          timeBucketOverrides: {
            where: { orgRelationshipId: relationship.id },
            select: { id: true },
          },
        },
      });
      const {
        salesDefaultStyles,
        timeDefaultStyles: affectedStyles,
      } = partitionRelationshipBucketStyles(relationshipStyles);
      const version = salesBucketsChanged
        ? await createRelationshipBucketSetVersion({
            db: tx,
            orgId: organization.id,
            setName: `CUSTOMER_PRICE_BUCKETS_${relationship.id}`,
            existingSetId:
              relationship.salesBucketSetVersion?.quantityBucketSetId ?? null,
            bucketQuantities: quantities,
            actor,
          })
        : previousVersion;
      const salesDefaultStyleIds = salesDefaultStyles.map((style) => style.id);
      const affectedStyleIds = affectedStyles.map((style) => style.id);
      const copiedPriceCount = salesBucketsChanged
        ? await copyRetainedSalesPricesToVersion({
            db: tx,
            relationshipId: relationship.id,
            styleIds: salesDefaultStyleIds,
            previousVersionId: previousVersion.id,
            nextVersion: version,
            retainedQuantities,
            actor,
          })
        : 0;
      const timeVersion = timeBucketsChanged
        ? await createRelationshipBucketSetVersion({
            db: tx,
            orgId: organization.id,
            setName: `RELATIONSHIP_TIME_BUCKETS_${relationship.id}`,
            existingSetId: currentRelationship.timeBucketSetVersion.quantityBucketSetId,
            bucketQuantities: quantities,
            actor,
          })
        : currentRelationship.timeBucketSetVersion;
      const unreviewedStandardCount = timeBucketsChanged
        ? await syncRelationshipStyleStandards({
              db: tx,
              transitions: affectedStyles.map((style) => ({
                styleId: style.id,
                processOrgId: organization.id,
                previousVersionId: currentRelationship.timeBucketSetVersion!.id,
                nextVersionId: timeVersion.id,
              })),
              addedBucketQuantities: addedTimeQuantities,
            })
        : 0;
      await tx.orgRelationship.update({
        where: { id: relationship.id },
        data: {
          salesBucketSetVersionId: version.id,
          timeBucketSetVersionId: timeVersion.id,
        },
      });
      return {
        versionId: version.id,
        addedQuantities,
        removedQuantities,
        affectedStyleCount: affectedStyleIds.length,
        copiedPriceCount,
        unreviewedStandardCount,
      };
    },
    { isolationLevel: Prisma.TransactionIsolationLevel.Serializable }
  );
  res.json({ ok: true, quantities, ...result });
});

const SALES_PRICING_BASES = new Set([
  "MANUFACTURING_SERVICE_PRICE",
  "FINISHED_GOODS_PRICE",
]);

const normalizeSalesPricingBasis = (value: unknown) => {
  const normalized = String(value ?? "").trim().toUpperCase();
  return SALES_PRICING_BASES.has(normalized) ? normalized as SalesPricingBasis : null;
};

const normalizeSalesCurrencyCode = (value: unknown) => {
  return normalizeCurrencyCode(value);
};

const normalizePositiveSalesPrice = (value: unknown): string | null => {
  const normalized = String(value ?? "").replace(/,/g, "").trim();
  if (!normalized) return null;
  if (!/^\d{1,14}(?:\.\d{1,4})?$/.test(normalized)) {
    throw createHttpError(
      400,
      "unitPrice must be a positive decimal with at most 14 integer digits and 4 decimals"
    );
  }
  const decimal = new Prisma.Decimal(normalized);
  if (!decimal.isPositive()) {
    throw createHttpError(400, "unitPrice must be greater than zero");
  }
  return decimal.toFixed(4);
};

const resolveSalesBucketVersionForStyle = (
  relationship: any,
  style: any
) =>
  style?.salesBucketOverrides?.[0]?.quantityBucketSetVersion ??
  relationship?.salesBucketSetVersion ??
  null;

const toSalesPriceResponse = (price: any) => ({
  id: price.id,
  quantityBucketEntryId: price.quantityBucketEntryId,
  bucketQuantity: price.quantityBucketEntry?.bucketQuantity ?? null,
  unitPrice: new Prisma.Decimal(price.unitPrice).toFixed(4),
});

const resolveRelationshipSalesCurrencySettings = async (relationship: any, db: any = prisma) => {
  const defaultCurrency = relationship?.salesCurrency?.code
    ? relationship.salesCurrency
    : await db.currency.findUnique({ where: { code: "USD" }, select: { id: true, code: true } });
  if (!defaultCurrency) throw createHttpError(409, "currency USD is not configured");
  const overrides = await db.orgRelationshipStyleSalesCurrency.findMany({
    where: { orgRelationshipId: relationship.id },
    include: { currency: { select: { id: true, code: true } } },
  });
  return {
    defaultCurrency,
    currencyCodeByStyleId: new Map(
      overrides.map((override: any) => [override.styleId, override.currency.code])
    ),
    overrides,
  };
};

app.get("/customers/:id/sales-currencies", async (req, res) => {
  const relationshipId = toPositiveIntOrNull(req.params.id);
  if (relationshipId === null) return res.status(400).json({ ok: false, error: "invalid customer id" });
  const accessContext = await requireOrgRole(req, res, { allowedRoles: ORG_MANAGEMENT_ROLES });
  if (!accessContext) return;
  const relationship = await prisma.orgRelationship.findFirst({
    where: { id: relationshipId, manufacturerOrgId: accessContext.organization.id },
    include: { salesCurrency: { select: { id: true, code: true } } },
  });
  if (!relationship) return res.status(404).json({ ok: false, error: "customer not found" });
  const settings = await resolveRelationshipSalesCurrencySettings(relationship);
  res.json({
    defaultCurrencyCode: settings.defaultCurrency.code,
    styleOverrides: settings.overrides.map((override: any) => ({
      styleId: override.styleId,
      currencyCode: override.currency.code,
    })),
  });
});

app.put("/customers/:id/sales-currencies", async (req, res) => {
  const relationshipId = toPositiveIntOrNull(req.params.id);
  if (relationshipId === null) return res.status(400).json({ ok: false, error: "invalid customer id" });
  const accessContext = await requireOrgRole(req, res, { allowedRoles: ORG_MANAGEMENT_ROLES });
  if (!accessContext) return;
  const result = await prisma.$transaction(async (tx) => {
    const relationship = await tx.orgRelationship.findFirst({
      where: { id: relationshipId, manufacturerOrgId: accessContext.organization.id },
    });
    if (!relationship) throw createHttpError(404, "customer not found");
    const styleId = toPositiveIntOrNull(req.body?.styleId);
    const currencyCode = req.body?.currencyCode == null
      ? null
      : normalizeSalesCurrencyCode(req.body.currencyCode);
    if (req.body?.currencyCode != null && !currencyCode) throw createHttpError(400, "invalid currency");
    if (styleId === null) {
      if (!currencyCode) throw createHttpError(400, "default currency is required");
      const currencyId = await resolveCurrencyIdOrThrow(currencyCode, tx);
      await tx.orgRelationship.update({
        where: { id: relationship.id },
        data: { salesCurrencyId: currencyId, updatedByEmployeeId: getCurrentRequestActorEmployeeId() },
      });
      return { defaultCurrencyCode: currencyCode, styleId: null, currencyCode };
    }
    const style = await tx.style.findFirst({ where: { id: styleId, customerOrgId: relationship.brandOrgId, orgId: relationship.manufacturerOrgId } });
    if (!style) throw createHttpError(409, "style is outside the customer relationship");
    if (!currencyCode) {
      await tx.orgRelationshipStyleSalesCurrency.deleteMany({
        where: { orgRelationshipId: relationship.id, styleId },
      });
      return { styleId, currencyCode: null };
    }
    const currencyId = await resolveCurrencyIdOrThrow(currencyCode, tx);
    await tx.orgRelationshipStyleSalesCurrency.upsert({
      where: { orgRelationshipId_styleId: { orgRelationshipId: relationship.id, styleId } },
      create: {
        orgRelationshipId: relationship.id,
        manufacturerOrgId: relationship.manufacturerOrgId,
        brandOrgId: relationship.brandOrgId,
        styleId,
        currencyId,
        createdBy: getCurrentRequestActor(),
      },
      update: { currencyId },
    });
    return { styleId, currencyCode };
  });
  res.json({ ok: true, ...result });
});

app.get("/customers/:id/sales-prices", async (req, res) => {
  const relationshipId = toPositiveIntOrNull(req.params.id);
  if (relationshipId === null) {
    return res.status(400).json({ ok: false, error: "invalid customer id" });
  }
  const pricingBasis = normalizeSalesPricingBasis(req.query.pricingBasis);
  const currencyCode = normalizeSalesCurrencyCode(req.query.currencyCode);
  if (!pricingBasis || !currencyCode) {
    return res.status(400).json({ ok: false, error: "invalid pricing basis or currency" });
  }
  const accessContext = await requireOrgRole(req, res, {
    allowedRoles: ORG_MANAGEMENT_ROLES,
  });
  if (!accessContext) return;
  const batch = req.query.quotationCurrencies === '1';
  const codes = batch ? [...SUPPORTED_CURRENCY_CODES] : [currencyCode];
  const { organization } = accessContext;
  const [currencies, relationship] = await Promise.all([
    prisma.currency.findMany({ where: { code: { in: codes } }, select: { id: true, code: true } }),
    prisma.orgRelationship.findFirst({
      where: { id: relationshipId, manufacturerOrgId: organization.id },
      include: {
        salesBucketSetVersion: {
          include: { entries: { orderBy: { bucketQuantity: "asc" } } },
        },
      },
    }),
  ]);
  const currencyIds = new Map(currencies.map(row => [row.code, row.id]));
  for (const code of codes) {
    if (!currencyIds.has(code)) throw createHttpError(409, `currency ${code} is not configured`);
  }
  if (!relationship) {
    return res.status(404).json({ ok: false, error: "customer not found" });
  }
  const styles = await prisma.style.findMany({
    where: { customerOrgId: relationship.brandOrgId, orgId: relationship.manufacturerOrgId },
    orderBy: [{ name: "asc" }, { id: "asc" }],
    include: {
      salesBucketOverrides: {
        where: { orgRelationshipId: relationship.id },
        include: {
          quantityBucketSetVersion: {
            include: { entries: { orderBy: { bucketQuantity: "asc" } } },
          },
        },
      },
      salesPriceLists: {
        where: {
          orgRelationshipId: relationship.id,
          pricingBasis,
          currencyId: { in: currencies.map(row => row.id) },
        },
        include: {
          prices: {
            include: { quantityBucketEntry: true },
            orderBy: { quantityBucketEntry: { bucketQuantity: "asc" } },
          },
        },
      },
    },
  });
  const pricesFor = (code: string) => ({
    relationshipId: relationship.id,
    pricingBasis,
    currencyCode: code,
    styles: styles.map((style) => {
      const version = resolveSalesBucketVersionForStyle(relationship, style);
      const priceList = style.salesPriceLists.find(
        (candidate) => candidate.currencyId === currencyIds.get(code) && candidate.quantityBucketSetVersionId === version?.id
      ) ?? null;
      return {
        styleId: style.id,
        quantityBucketSetVersionId: version?.id ?? null,
        quantities: ensureArray(version?.entries).map((entry) => entry.bucketQuantity),
        priceListId: priceList?.id ?? null,
        prices: ensureArray(priceList?.prices).map(toSalesPriceResponse),
      };
    }),
  });
  res.json(batch ? { byCurrency: codes.map(pricesFor) } : pricesFor(currencyCode));
});

app.put("/customers/:id/sales-prices", async (req, res) => {
  const relationshipId = toPositiveIntOrNull(req.params.id);
  if (relationshipId === null) {
    return res.status(400).json({ ok: false, error: "invalid customer id" });
  }
  const pricingBasis = normalizeSalesPricingBasis(req.body?.pricingBasis);
  const currencyCode = normalizeSalesCurrencyCode(req.body?.currencyCode);
  if (!pricingBasis || !currencyCode) {
    return res.status(400).json({ ok: false, error: "invalid pricing basis or currency" });
  }
  const requestedPrices = ensureArray(req.body?.prices);
  const accessContext = await requireOrgRole(req, res, {
    allowedRoles: ORG_MANAGEMENT_ROLES,
  });
  if (!accessContext) return;
  const { organization } = accessContext;
  if (requestedPrices.length > 5000) {
    return res.status(400).json({ ok: false, error: "too many sales price changes" });
  }
  const result = await prisma.$transaction(async (tx) => {
    const currencyId = await resolveCurrencyIdOrThrow(currencyCode, tx);
    const relationship = await tx.orgRelationship.findFirst({
      where: { id: relationshipId, manufacturerOrgId: organization.id },
      include: {
        salesCurrency: { select: { id: true, code: true } },
        salesBucketSetVersion: {
          include: { entries: { orderBy: { bucketQuantity: "asc" } } },
        },
      },
    });
    if (!relationship) throw createHttpError(404, "customer not found");
    const currencySettings = await resolveRelationshipSalesCurrencySettings(relationship, tx);
    const styleIds = Array.from(new Set(
      requestedPrices.map((entry) => toPositiveIntOrNull(entry?.styleId))
        .filter((value): value is number => value !== null)
    ));
    const styles = await tx.style.findMany({
      where: { id: { in: styleIds }, customerOrgId: relationship.brandOrgId, orgId: relationship.manufacturerOrgId },
      include: {
        salesBucketOverrides: {
          where: { orgRelationshipId: relationship.id },
          include: {
            quantityBucketSetVersion: {
              include: { entries: { orderBy: { bucketQuantity: "asc" } } },
            },
          },
        },
      },
    });
    if (styles.length !== styleIds.length) {
      throw createHttpError(409, "sales price contains a style outside the customer relationship");
    }
    const styleById = new Map(styles.map((style) => [style.id, style]));
    const normalizedChanges: Array<{
      styleId: number;
      versionId: number;
      bucketEntryId: number;
      unitPrice: string | null;
    }> = [];
    const seenCells = new Set<string>();
    for (const entry of requestedPrices) {
      const styleId = toPositiveIntOrNull(entry?.styleId);
      const bucketQuantity = toPositiveIntOrNull(entry?.bucketQuantity);
      const style = styleId === null ? null : styleById.get(styleId);
      if (!style || bucketQuantity === null) {
        throw createHttpError(400, "styleId and bucketQuantity are required");
      }
      const effectiveCurrencyCode =
        currencySettings.currencyCodeByStyleId.get(style.id) ??
        currencySettings.defaultCurrency.code;
      if (effectiveCurrencyCode !== currencyCode) {
        throw createHttpError(
          409,
          `style ${style.id} uses ${effectiveCurrencyCode}; reload the pricing table before saving`
        );
      }
      const version = resolveSalesBucketVersionForStyle(relationship, style);
      if (!version) throw createHttpError(409, "sales bucket version is missing");
      const bucketEntry = version.entries.find(
        (candidate: any) => candidate.bucketQuantity === bucketQuantity
      );
      if (!bucketEntry) {
        throw createHttpError(409, "sales price bucket does not belong to the active version");
      }
      const cellKey = `${style.id}:${bucketEntry.id}`;
      if (seenCells.has(cellKey)) {
        throw createHttpError(400, "duplicate sales price cell");
      }
      seenCells.add(cellKey);
      normalizedChanges.push({
        styleId: style.id,
        versionId: version.id,
        bucketEntryId: bucketEntry.id,
        unitPrice: normalizePositiveSalesPrice(entry?.unitPrice),
      });
    }

    const positiveChanges = normalizedChanges.filter((change) => change.unitPrice !== null);
    const requiredListScopes = Array.from(
      new Map(
        positiveChanges.map((change) => [
          `${change.styleId}:${change.versionId}`,
          { styleId: change.styleId, versionId: change.versionId },
        ])
      ).values()
    );
    if (requiredListScopes.length > 0) {
      await tx.customerSalesPriceList.createMany({
        data: requiredListScopes.map((scope) => ({
          orgRelationshipId: relationship.id,
          manufacturerOrgId: relationship.manufacturerOrgId,
          brandOrgId: relationship.brandOrgId,
          styleId: scope.styleId,
          pricingBasis,
          currencyId,
          quantityBucketSetVersionId: scope.versionId,
        })),
        skipDuplicates: true,
      });
    }
    const priceLists = await tx.customerSalesPriceList.findMany({
      where: {
        orgRelationshipId: relationship.id,
        pricingBasis,
        currencyId,
        OR: Array.from(
          new Map(
            normalizedChanges.map((change) => [
              `${change.styleId}:${change.versionId}`,
              {
                styleId: change.styleId,
                quantityBucketSetVersionId: change.versionId,
              },
            ])
          ).values()
        ),
      },
      select: { id: true, styleId: true, quantityBucketSetVersionId: true },
    });
    const listByScope = new Map(
      priceLists.map((list) => [
        `${list.styleId}:${list.quantityBucketSetVersionId}`,
        list,
      ])
    );
    const resolvedChanges = normalizedChanges.map((change) => ({
      ...change,
      listId: listByScope.get(`${change.styleId}:${change.versionId}`)?.id ?? null,
    }));
    const deletions = resolvedChanges.filter(
      (change) => change.unitPrice === null && change.listId !== null
    );
    if (deletions.length > 0) {
      await tx.customerSalesPrice.deleteMany({
        where: {
          OR: deletions.map((change) => ({
            salesPriceListId: change.listId as number,
            quantityBucketEntryId: change.bucketEntryId,
          })),
        },
      });
    }
    const upserts = resolvedChanges.filter(
      (change): change is typeof change & { listId: number; unitPrice: string } =>
        change.unitPrice !== null && change.listId !== null
    );
    if (upserts.length > 0) {
      const actor = getCurrentRequestActor();
      const actorEmployeeId = getCurrentRequestActorEmployeeId();
      const values = Prisma.join(
        upserts.map((change) => Prisma.sql`(
          ${change.listId},
          ${change.bucketEntryId},
          ${change.versionId},
          ${change.unitPrice}::decimal(18,4),
          ${actor},
          ${actorEmployeeId},
          ${actorEmployeeId},
          CURRENT_TIMESTAMP,
          CURRENT_TIMESTAMP
        )`)
      );
      await tx.$executeRaw(Prisma.sql`
        INSERT INTO "CustomerSalesPrice" (
          "salesPriceListId",
          "quantityBucketEntryId",
          "quantityBucketSetVersionId",
          "unitPrice",
          "createdBy",
          "createdByEmployeeId",
          "updatedByEmployeeId",
          "createdAt",
          "updatedAt"
        )
        VALUES ${values}
        ON CONFLICT ("salesPriceListId", "quantityBucketEntryId")
        DO UPDATE SET
          "unitPrice" = EXCLUDED."unitPrice",
          "updatedByEmployeeId" = EXCLUDED."updatedByEmployeeId",
          "updatedAt" = CURRENT_TIMESTAMP
      `);
    }
    return { savedCount: requestedPrices.length };
  }, {
    isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
    timeout: 30000,
  });
  res.json({ ok: true, ...result });
});

app.get("/order-parties", async (req, res) => {
  const organization = await getOrganizationByQuery(req);
  if (!organization) {
    return res.status(404).json({ ok: false, error: "organization not found" });
  }

  if (!isManufacturerOrg(organization) && !isBrandOrg(organization)) {
    return res.status(400).json({
      ok: false,
      error: "invalid organization type",
    });
  }

  const where = isManufacturerOrg(organization)
    ? { manufacturerOrgId: organization.id }
    : { brandOrgId: organization.id };

  const relationships = await prisma.orgRelationship.findMany({
    where,
    include: {
      manufacturer: true,
      brand: true,
    },
    orderBy: { id: "asc" },
  });

  const relationshipPairs = relationships.map((relationship) => ({
    manufacturerOrgId: relationship.manufacturerOrgId,
    brandOrgId: relationship.brandOrgId,
  }));

  const buyerOrgOptions = isManufacturerOrg(organization)
    ? toUniqueOrganizationOptions(
        relationships.map((relationship) => ({
          ...relationship.brand,
          defaultSizeSetCode: normalizeCustomerDefaultSizeSetCode(
            relationship.defaultSizeSetCode
          ),
        }))
      )
    : [toOrganizationOption(organization)];

  const sellerOrgOptions = isManufacturerOrg(organization)
    ? [toOrganizationOption(organization)]
    : toUniqueOrganizationOptions(
        relationships.map((relationship) => relationship.manufacturer)
      );

  res.json({
    currentOrg: toOrganizationOption(organization),
    roleHint: isManufacturerOrg(organization) ? "MANUFACTURER" : "BRAND",
    buyerOrgOptions,
    sellerOrgOptions,
    relationshipPairs,
  });
});

app.get("/prior-completion-reasons", async (req, res) => {
  const access = await requireOrgRole(req, res, { allowedRoles: ORG_MANAGEMENT_ROLES });
  if (!access) return;
  return res.json(await prisma.priorCompletionReason.findMany({ where: { isActive: true }, orderBy: { id: 'asc' } }));
});
app.post("/prior-production-completions", async (req, res) => {
  const access = await requireOrgRole(req, res, { allowedRoles: ORG_MANAGEMENT_ROLES });
  if (!access) return;
  const actorId = getCurrentRequestActorEmployeeId();
  if (!actorId) return res.status(403).json({ error: 'ACTIVE_EMPLOYEE_REQUIRED' });
  const entries = req.body?.entries;
  if (!Array.isArray(entries) || entries.length < 1 || entries.length > 100) return res.status(400).json({ error: 'INVALID_PRIOR_COMPLETION' });
  const saved = await prisma.$transaction(async tx => {
    const result = [];
    for (const entry of [...entries].sort((a, b) => a.workOrderId - b.workOrderId || a.styleId - b.styleId)) result.push(await registerPriorCompletion(tx, access.organization.id, actorId, entry,
      (db, orgId, ids) => buildAssignmentPlanProgressRows(orgId, ids, { db })));
    return result;
  }, { isolationLevel: 'Serializable' });
  return res.json(saved);
});
app.post("/prior-production-completions/:id/cancel", async (req, res) => {
  const access = await requireOrgRole(req, res, { allowedRoles: ORG_MANAGEMENT_ROLES });
  if (!access) return;
  const actorId = getCurrentRequestActorEmployeeId();
  if (!actorId) return res.status(403).json({ error: 'ACTIVE_EMPLOYEE_REQUIRED' });
  return res.json(await cancelPriorCompletion(prisma, access.organization.id, actorId, req.params.id, req.body?.note));
});

registerOrderInstructions(app,prisma,async(req:any,res:any)=>{
 const scope=await requireOrgRole(req,res,{allowedRoles:ORG_MANAGEMENT_ROLES});
 if(!scope)return;
 const actor=getCurrentRequestActorEmployeeId();
 if(!actor)throw createHttpError(403,'ACTIVE_EMPLOYEE_REQUIRED');
 return {orgId:scope.organization.id,actor};
});

app.get("/orders", async (req, res) => {
  const organization = await getOrganizationByQuery(req);
  if (!organization) {
    return res.status(404).json({ ok: false, error: "organization not found" });
  }

  const orderKey=typeof req.query.orderId==='string'?req.query.orderId.trim():'';
  if(req.query.orderId!==undefined&&(!orderKey||orderKey.length>120))return res.status(400).json({error:'INVALID_ORDER_ID'});
  const accessWhere=getOrderAccessWhere(organization.id);
  if(!orderKey && req.query.projection==='numberKeys'){
    return res.json(await loadOrderNumberKeys(prisma,accessWhere));
  }
  const dashboardOnly=!orderKey && req.query.projection==='dashboard';
  const listOnly=!orderKey && req.query.projection==='list';
  const range=listOnly?productionCompletionRange(req.query.from,req.query.to):{};
  const unfinishedOnly=listOnly && req.query.productionIncomplete==='true';
  const completionRows=new Map<string,any>();
  if(!range)return res.status(400).json({error:'INVALID_ORDER_PERIOD'});
  const include=listOnly?{...WORK_ORDER_RESPONSE_INCLUDE,priorCompletions:true}:WORK_ORDER_RESPONSE_INCLUDE;
  const orders=await loadAccessibleOrders(prisma,accessWhere,include,orderKey);
  if(!orders.length)return res.json([]);
  // Match DELETE's history guard across both direct and card links, regardless
  // of the viewing party. Zero-quantity records and other factories still count.
  const deletionPlansPromise = orders.length ? prisma.assignmentPlan.findMany({
    where: { OR: [
      { workOrderId: { in: orders.map((order) => order.id) } },
      { assignmentCard: { is: { workOrderId: { in: orders.map((order) => order.id) } } } },
    ] },
    select: {
      workOrderId: true, styleId: true, assignmentQuantity: true, isCompleted: true,
      assignmentCard: { select: { workOrderId: true } },
      _count: { select: { workRecords: true, outsourcedWorkRecords: true } },
    },
  }) : Promise.resolve([]);
  const orderPlansPromise = orders.length ? prisma.assignmentPlan.findMany({
    where: { orgId: organization.id, OR: [
      { workOrderId: { in: orders.map(order => order.id) } },
      { workOrderId: null, assignmentCard: { is: { workOrderId: { in: orders.map(order => order.id) } } } },
    ] },
    select: { externalId: true, workOrderId: true, styleId: true, assignmentCard: { select: { workOrderId: true } }, style: { select: { name: true } } },
  }) : Promise.resolve([]);
  const [{invoiceCoverage,receiptSettlement},invoiceCounts,assignmentLockMap,currentOrderValueByOrderDbId,deletionPlans,orderProgress,shippingExclusions]=await Promise.all([
    loadOrderBilling(prisma,organization.id,orders),
    dashboardOnly ? new Map() : loadOrderInvoiceCounts(prisma,organization.id,orders),
    dashboardOnly || listOnly ? new Map() : loadOrderAssignmentModificationLockMap(orders),
    dashboardOnly ? new Map() : loadCurrentOrderValueByOrderDbId(orders),
    deletionPlansPromise,orderPlansPromise.then(async orderPlans=>{
      const orderProgressRows=orderPlans.length?await buildAssignmentPlanProgressRows(organization.id,orderPlans.map(plan=>plan.externalId)):[];
      if(listOnly && !unfinishedOnly)for(const row of orderProgressRows)completionRows.set(row.id,row);
      return createInvoiceOrderProgressReader(orderPlans, orderProgressRows);
    }),dashboardOnly ? new Set() : loadOrderShippingExclusions(prisma,organization.id,orders),
  ]);
  const assignedOrderIds = new Set<number>();
  const productionOrderIds = new Set<number>();
  orders.forEach(order => { if ((order.priorCompletions || []).length > 0) productionOrderIds.add(order.id); });
  for (const plan of deletionPlans) {
    for (const id of [plan.workOrderId, plan.assignmentCard?.workOrderId]) {
      if (id == null) continue;
      assignedOrderIds.add(id);
      if (plan._count.workRecords || plan._count.outsourcedWorkRecords) productionOrderIds.add(id);
    }
  }
  const workflowPlans=groupOrderPlans(deletionPlans);
  const hideClosed=!orderKey && req.query.excludeClosed==='true';
  res.json(
    orders.map((order) =>
      {
        const orderKey = resolveOptionalString(order?.orderId ?? order?.id, null) ?? "";
        const production = orderProgress(order);
        const {workflowStatus,productionFinished} = orderWorkflowState({
          ...order,
          isFullyInvoiced: billingCoversProduction(invoiceCoverage.get(order.id), production),
          isBillingComplete:invoiceCoverage.get(order.id)?.complete===true,isReceiptSettled:receiptSettlement.get(order.id)===true,
        }, workflowPlans.get(order.id)||[], production, organization.id);
        if(hideClosed && workflowStatus==="COMPLETED")return null;
        if(listOnly && productionFinished){
          if(unfinishedOnly)return null;
          const finishedAt=lastProductionCompletion(production.assignments,completionRows);
          if(finishedAt && ((range.gte && finishedAt<range.gte) || (range.lt && finishedAt>=range.lt)))return null;
        }
        if(dashboardOnly)return {
          orderNumber:order.orderNumber, workflowStatus, hasAssignments:assignedOrderIds.has(order.id),
          productionAssignments:production.assignments.filter(row=>row.missingRecordProcesses?.length),
        };
        const response = toOrderResponse(order, {
          isAssignmentModificationLocked: Boolean(assignmentLockMap.get(orderKey)),
          currentOrderValue: currentOrderValueByOrderDbId.get(order.id),
        });
        const items=listOnly?response.items.map(({styleId,styleCode,styleName})=>({styleId,styleCode,styleName})):response.items;
        return { ...response,items,issuedInvoiceCount:invoiceCounts.get(order.id)||0,...(listOnly?{productionFinished}:{productionAssignments:production.assignments}), invoiceManagementExcluded:order.sellerOrgId===organization.id&&order.invoiceTargetPolicy?.orgId===organization.id&&order.invoiceTargetPolicy.excluded===true, shippingManagementExcluded:shippingExclusions.has(order.id), workflowStatus, productionProgressPercent: production.progressPercent,
          hasProductionRecords: productionOrderIds.has(order.id),
          hasAssignments: assignedOrderIds.has(order.id),
          producedQuantity: production.producedQuantity,
        };
      }
    ).filter(order => order!==null)
  );
});

app.get("/customer-production-reports", async (req, res) => {
  const started = Date.now();
  const organization = await getOrganizationByQuery(req);
  if (!organization) {
    return res.status(404).json({ ok: false, error: "organization not found" });
  }

  const requestedCustomerId = toPositiveIntOrNull(req.query.customerId);
  const board = req.query.view === "board";
  const orderQuery = {
    where: {
      OR: getOrderAccessWhere(organization.id),
      ...(requestedCustomerId ? { buyerOrgId: requestedCustomerId } : {}),
    },
    orderBy: [{ dueDate: "asc" }, { orderNumber: "asc" }, { id: "asc" }],
  } satisfies Prisma.WorkOrderFindManyArgs;
  const orders = board
    ? await prisma.workOrder.findMany({
        ...orderQuery,
        select: {
          id: true, orderId: true, orderNumber: true, dueDate: true, buyerOrgId: true, customerId: true,
          buyerOrg: { select: { name: true, nameKo: true, nameVi: true } },
          customerOrg: { select: { name: true } },
          workOrderItems: {
            orderBy: { sortOrder: "asc" },
            select: { id: true, styleId: true, totalQuantity: true, style: { select: { code: true, name: true } } },
          },
          priorCompletions: { select: { id: true, styleId: true, quantity: true, completedPeriod: true, canceledAt: true } },
        },
      })
    : await prisma.workOrder.findMany({ ...orderQuery, include: WORK_ORDER_RESPONSE_INCLUDE });
  const ordersLoaded = Date.now();
  if (orders.length === 0) {
    return res.json({ generatedAt: new Date().toISOString(), customers: [], rows: [] });
  }

  const invoiceCoverage = board ? new Map() : await loadInvoiceBillingCoverage(prisma, orders);
  const receiptSettlement = board ? new Map() : await loadOrderReceiptSettlement(prisma,orders,invoiceCoverage,organization.id);
  const orderIds = orders.map((order) => order.id);
  const plans = await prisma.assignmentPlan.findMany({
    where: { orgId: organization.id, OR: [
      { workOrderId: { in: orderIds } },
      { workOrderId: null, assignmentCard: { is: { workOrderId: { in: orderIds } } } },
    ] },
    select: {
      id: true,
      externalId: true,
      workOrderId: true,
      styleId: true,
      assignmentCard: { select: { workOrderId: true } },
    },
    orderBy: [{ workOrderId: "asc" }, { styleId: "asc" }, { id: "asc" }],
  });
  const plansLoaded = Date.now();
  const progressRows = plans.length ? await buildAssignmentPlanProgressRows(
    organization.id,
    plans.map((plan) => plan.externalId),
    { useProcessQuantities: true }
  ) : [];
  const progressLoaded = Date.now();
  const progressByExternalId = new Map(
    progressRows.map((row) => [String(row?.id || ""), row])
  );
  const plansByOrderStyle = new Map<string, any[]>();
  plans.forEach((plan) => {
    const key = `${plan.workOrderId ?? plan.assignmentCard?.workOrderId}:${plan.styleId ?? "none"}`;
    const bucket = plansByOrderStyle.get(key) || [];
    bucket.push({
      ...plan,
      progress: progressByExternalId.get(plan.externalId) || null,
    });
    plansByOrderStyle.set(key, bucket);
  });

  const reportWorkflowPlans = await prisma.assignmentPlan.findMany({
    where: { OR: [{ workOrderId: { in: orderIds } }, { assignmentCard: { is: { workOrderId: { in: orderIds } } } }] },
    select: { workOrderId: true, styleId: true, assignmentQuantity: true, isCompleted: true,
      assignmentCard: { select: { workOrderId: true } }, _count: { select: { workRecords: true, outsourcedWorkRecords: true } } },
  });
  const reportPlansByOrder=groupOrderPlans(reportWorkflowPlans);
  const readReportProgress=createInvoiceOrderProgressReader(plans,progressRows);
  const rows: any[] = [];
  orders.forEach((order) => {
    const production = readReportProgress(order);
    const workflowPlans=reportPlansByOrder.get(order.id)||[];
    const orderStatus = board ? undefined : orderWorkflowStatus({ ...order,isBillingComplete:invoiceCoverage.get(order.id)?.complete===true,isReceiptSettled:receiptSettlement.get(order.id)===true, isFullyInvoiced: billingCoversProduction(invoiceCoverage.get(order.id), production) }, workflowPlans, production,organization.id);
    const itemsByStyle = new Map<string, any>();
    ensureArray(order.workOrderItems).forEach((item) => {
      const key = String(item?.styleId ?? `item:${item?.id}`);
      const current = itemsByStyle.get(key) || {
        styleId: toPositiveIntOrNull(item?.styleId),
        styleCode: resolveOptionalString(item?.style?.code, null),
        styleName: resolveOptionalString(item?.style?.name, null),
        orderedQuantity: 0,
      };
      current.orderedQuantity += Math.max(0, Math.round(Number(item?.totalQuantity) || 0));
      itemsByStyle.set(key, current);
    });

    itemsByStyle.forEach((item) => {
      const styleProduction = production.styles.find(row => row.styleId === item.styleId)!;
      const relatedPlans = plansByOrderStyle.get(`${order.id}:${item.styleId ?? "none"}`) || [];
      const progress = relatedPlans.map((plan) => plan.progress).filter(Boolean);
      const assignedQuantity = progress.reduce(
        (sum, row) => sum + Math.max(0, Math.round(Number(row?.plannedQuantity) || 0)),
        0
      );
      const dailyProducedByDate = new Map<string, number>();
      progress.forEach((row) => ensureArray(row?.dailyProducedQuantities).forEach((daily) => {
        const date = normalizeDateKey(daily?.date);
        const quantity = Math.max(0, Math.round(Number(daily?.quantity) || 0));
        if (date && quantity > 0) dailyProducedByDate.set(date, (dailyProducedByDate.get(date) || 0) + quantity);
      }));
      const dailyProducedQuantities = Array.from(dailyProducedByDate.entries())
        .sort(([left], [right]) => left.localeCompare(right))
        .map(([date, quantity]) => ({ date, quantity }));
      const hasWorkRecords = workflowPlans.some(plan =>
        plan.styleId === item.styleId && (plan._count?.workRecords > 0 || plan._count?.outsourcedWorkRecords > 0)
      );
      const isCompleted = styleProduction.isCompleted;
      const reviewRequired = progress.some(
        (row) => row?.scheduleStatus === ASSIGNMENT_STATUS_REVIEW_REQUIRED
      );
      const reportedProgressPercent = styleProduction.progressPercent;
      const forecast = board ? {} : (() => {
        const producedQuantity = progress.reduce(
          (sum, row) => sum + (invoiceProducedQuantity(row) ?? 0),
          0
        );
        const weightedProgress = progress.reduce(
          (acc, row) => {
            const weight = Math.max(0, Number(row?.plannedQuantity) || 0);
            const ratio = row?.isCompleted === true ? 1 : row?.isProgressUnknown ? 0 : row?.scheduleStatus === ASSIGNMENT_STATUS_REVIEW_REQUIRED
              ? Number(row?.displayProgressPercent) / 100
              : Number(row?.operationalProgressRatio);
            if (weight <= 0 || !Number.isFinite(ratio)) return acc;
            acc.weight += weight;
            acc.value += Math.max(0, Math.min(1, ratio)) * weight;
            return acc;
          },
          { weight: 0, value: 0 }
        );
        const scheduledCompletionCandidates = progress
          .map((row) => normalizeDateKey(row?.renderEndDate))
          .filter((value): value is string => Boolean(value));
        const completedCandidates = progress
          .map((row) => normalizeDateKey(row?.completedAt))
          .filter((value): value is string => Boolean(value));
        const canForecast = assignedQuantity >= item.orderedQuantity && progress.length > 0;
        const firstWorkDate = progress
          .map((row) => normalizeDateKey(row?.firstWorkDate))
          .filter((value): value is string => Boolean(value))
          .sort()[0] || null;
        const lastWorkDate = progress
          .map((row) => normalizeDateKey(row?.lastWorkDate))
          .filter((value): value is string => Boolean(value))
          .sort()
          .at(-1) || null;
        const observedProgressRatio = weightedProgress.weight > 0
          ? Math.max(0, Math.min(1, weightedProgress.value / weightedProgress.weight))
          : assignedQuantity > 0
            ? Math.max(0, Math.min(1, producedQuantity / assignedQuantity))
            : 0;
        const observedElapsedDays = firstWorkDate && lastWorkDate
          ? countDateRangeDaysInclusiveForAssignmentSchedule(firstWorkDate, lastWorkDate)
          : 0;
        const canForecastFromWorkRate =
          canForecast &&
          firstWorkDate != null &&
          lastWorkDate != null &&
          observedElapsedDays > 0 &&
          observedProgressRatio > 0;
        // Report-only forecast: project the observed elapsed period to 100%, then
        // count that total duration from the first actual work date inclusively.
        const workRateEstimatedCompletionDate = canForecastFromWorkRate
          ? shiftDateKeyByDaysForAssignmentSchedule(
              firstWorkDate,
              Math.max(
                0,
                Math.ceil(observedElapsedDays / observedProgressRatio) - 1
              )
            ) || firstWorkDate
          : null;
        const estimatedCompletionDate = isCompleted
          ? completedCandidates.sort().at(-1) || null
          : workRateEstimatedCompletionDate ||
            (canForecast && scheduledCompletionCandidates.length === progress.length
              ? scheduledCompletionCandidates.sort().at(-1) || null
              : null);
        return { firstWorkDate, lastWorkDate, estimatedCompletionDate };
      })();
      const status = isCompleted
        ? "COMPLETED"
        : assignedQuantity <= 0
          ? "UNASSIGNED"
          : assignedQuantity < item.orderedQuantity
            ? "UNASSIGNED"
            : reviewRequired
              ? "REVIEW_REQUIRED"
              : hasWorkRecords
                ? "IN_PROGRESS"
                : "SCHEDULED";

      const priorCompletions = order.priorCompletions.filter((entry) => entry.styleId === item.styleId);
      const historical = styleProduction;

      rows.push({
        customerId: order.buyerOrgId ?? order.customerId ?? null,
        customerName: resolveOptionalString(
          order?.buyerOrg?.name ?? order?.customerOrg?.name,
          ""
        ) || "",
        customerNameKo: resolveOptionalString(order?.buyerOrg?.nameKo, null),
        customerNameVi: resolveOptionalString(order?.buyerOrg?.nameVi, null),
        orderId: order.orderId,
        workOrderId: order.id,
        orderNumber: order.orderNumber,
        orderStatus,
        orderProgressPercent: production.progressPercent,
        orderProductionCompleted: production.isCompleted,
        orderProducedQuantity: production.producedQuantity,
        dueDate: normalizeDateKey(order.dueDate),
        styleId: item.styleId,
        styleCode: item.styleCode,
        styleName: item.styleName,
        orderedQuantity: item.orderedQuantity,
        assignedQuantity,
        unassignedQuantity: Math.max(0, item.orderedQuantity - assignedQuantity),
        producedQuantity: styleProduction.producedQuantity,
        isProgressUnknown: styleProduction.isProgressUnknown,
        priorQuantity: historical.priorQuantity,
        priorCompletions,
        dailyProducedQuantities,
        progressPercent: reportedProgressPercent,
        status: historical.priorQuantity > 0 ? historical.isCompleted ? 'COMPLETED' : 'IN_PROGRESS' : status,
        ...forecast,
        assignmentCount: relatedPlans.length,
        assignmentPlanExternalIds: relatedPlans
          .map((plan) => resolveOptionalString(plan?.externalId, null))
          .filter((value): value is string => Boolean(value)),
        reviewRequired,
      });
    });
  });

  const customers = Array.from(
    new Map(rows.map((row) => [String(row.customerId), {
      id: row.customerId,
      name: row.customerName,
      nameKo: row.customerNameKo,
      nameVi: row.customerNameVi,
    }])).values()
  ).sort((left, right) => String(left.name).localeCompare(String(right.name)));

  const finished = Date.now();
  if (board && finished - started >= 1000) {
    console.info("[customer-production-reports] slow board", {
      ordersMs: ordersLoaded - started, plansMs: plansLoaded - ordersLoaded,
      progressMs: progressLoaded - plansLoaded, workflowAndRowsMs: finished - progressLoaded,
      orderCount: orders.length, planCount: plans.length,
    });
  }
  return res.json({ generatedAt: new Date().toISOString(), customers, rows });
});

app.post("/orders", async (req, res) => {
  const accessContext = await requireOrgRole(req, res, { allowedRoles: ORG_MANAGEMENT_ROLES });
  if (!accessContext) return;
  const { organization } = accessContext;
  if (!organization) {
    return res.status(404).json({ ok: false, error: "organization not found" });
  }

  const normalized = normalizeOrderPayload(req.body ?? {});
  if (!normalized.orderNumber) {
    return res.status(400).json({ ok: false, error: "orderNumber is required" });
  }
  const buyerOrgId = toPositiveIntOrNull(normalized.buyerOrgId);
  const sellerOrgId = toPositiveIntOrNull(normalized.sellerOrgId);
  const { buyer, seller } = await resolveOrderPartiesOrThrow({
    buyerOrgId,
    sellerOrgId,
    requesterOrgId: organization.id,
  });
  normalized.buyerOrgId = buyer.id;
  normalized.customerId = buyer.id;
  normalized.sellerOrgId = seller.id;
  normalized.items = await syncOrderItemColorSnapshots(normalized.items);
  normalized.items = await syncOrderItemStyleRefs(normalized.items, [
    buyer.id,
    seller.id,
  ]);
  normalized.totalQuantity = normalized.items.reduce(
    (sum: number, item: any) => sum + (Number(item?.totalQuantity) || 0),
    0
  );
  const { order, created } = await createOrReuseSharedOrder({
    normalized,instructions:{orgId:organization.id,ids:req.body?.instructionIds},
  });
  if(created)res.locals.workspaceOrder={id:order.orderId,orgIds:[order.orgId,order.buyerOrgId,order.sellerOrgId]};
  const orderLockState = await getOrderModificationLockState(order);
  const workflowStatuses = await loadOrderWorkflowStatuses(prisma, [order], buildAssignmentPlanProgressRows, organization.id);
  res.status(created ? 201 : 200).json(
    { ...toOrderResponse(order, {
      isAssignmentModificationLocked: orderLockState.isAssignmentLocked,
    }), workflowStatus: workflowStatuses.get(order.id) }
  );
});

app.get('/orders/:orderId/quantity-changes', async (req, res) => {
  const access = await requireOrgRole(req, res, { allowedRoles: ORG_MANAGEMENT_ROLES });
  if (!access) return;
  const order = await prisma.workOrder.findFirst({ where: { orderId: req.params.orderId,
    OR: getOrderAccessWhere(access.organization.id) } });
  if (!order) return res.status(404).json({ error: 'order not found' });
  const rows = await prisma.orderQuantityChange.findMany({ where: { workOrderId: order.id },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }] });
  res.setHeader('Cache-Control', 'no-store'); return res.json({ rows });
});

app.put("/orders/:orderId", async (req, res) => {
  const accessContext = await requireOrgRole(req, res, { allowedRoles: ORG_MANAGEMENT_ROLES });
  if (!accessContext) return;
  const { organization } = accessContext;
  if (!organization) {
    return res.status(404).json({ ok: false, error: "organization not found" });
  }

  const orderId = String(req.params.orderId || "").trim();
  if (!orderId) {
    return res.status(400).json({ ok: false, error: "orderId is required" });
  }

  const existing = await prisma.workOrder.findFirst({
    where: {
      orderId,
      OR: getOrderAccessWhere(organization.id),
    },
    include: WORK_ORDER_RESPONSE_INCLUDE,
  });
  if (!existing) {
    return res.status(404).json({ ok: false, error: "order not found" });
  }
  if(req.body?.expectedUpdatedAt!==undefined&&
    new Date(req.body.expectedUpdatedAt).getTime()!==existing.updatedAt.getTime()){
    return res.status(409).json({ok:false,error:STALE_EDIT});
  }
  if (await isOrderModificationLocked(existing)) {
    return res.status(409).json({
      ok: false,
      error: ORDER_MODIFICATION_LOCK_ERROR,
    });
  }

  const normalized = normalizeOrderPayload(req.body ?? {}, existing);
  if (!normalized.orderNumber) {
    return res.status(400).json({ ok: false, error: "orderNumber is required" });
  }
  const buyerOrgId = toPositiveIntOrNull(normalized.buyerOrgId);
  const sellerOrgId = toPositiveIntOrNull(normalized.sellerOrgId);
  const { buyer, seller } = await resolveOrderPartiesOrThrow({
    buyerOrgId,
    sellerOrgId,
    requesterOrgId: organization.id,
  });
  normalized.buyerOrgId = buyer.id;
  normalized.customerId = buyer.id;
  normalized.sellerOrgId = seller.id;
  normalized.items = await syncOrderItemColorSnapshots(normalized.items);
  normalized.items = await syncOrderItemStyleRefs(normalized.items, [
    buyer.id,
    seller.id,
  ]);
  normalized.totalQuantity = normalized.items.reduce(
    (sum: number, item: any) => sum + (Number(item?.totalQuantity) || 0),
    0
  );

  const orderNumberConflict = await findSharedOrderConflict({
    buyerOrgId: buyer.id,
    sellerOrgId: seller.id,
    orderNumber: normalized.orderNumber,
    excludeOrderRecordId: existing.id,
  });
  if (orderNumberConflict) {
    return res.status(409).json({
      ok: false,
      error: "order already exists for this buyer/seller pair",
    });
  }
  // Route param is source of truth.
  normalized.orderId = existing.orderId;

  const itemsToUpsert = normalizeOrderItems(normalized.items);

  // Save order/items and both parties' cards atomically; existing assignment
  // plans and their production/time snapshots are never recalculated here.
  const { items: _updateItems, ...workOrderUpdateData } = normalized;
  const updated = await editTransaction(prisma, async (tx) => {
    const current = await tx.workOrder.findFirst({
      where: { id: existing.id, OR: getOrderAccessWhere(organization.id) },
    });
    if (!current || current.updatedAt.getTime() !== existing.updatedAt.getTime()) {
      throw createHttpError(409, STALE_EDIT);
    }
    if (await isOrderModificationLocked(current, tx)) {
      throw createHttpError(409, ORDER_MODIFICATION_LOCK_ERROR);
    }
    await guardOrderSaveAssignments(tx, current, normalized, itemsToUpsert.map((item: any) => ({
      styleId: toPositiveIntOrNull(item.styleId), totalQuantity: toNonNegativeInt(item.totalQuantity, 0),
      gender: normalizeWorkOrderItemGender(item.gender, "M"),
    })), annotateAssignmentPlanRowsWithPayrollLocks);
    const quantityReview = await recordOrderQuantityReduction(tx, current, itemsToUpsert, req.body?.reductionReason,
      getRequesterEmail(req) || 'unknown', plans => plans.map(plan => {
        const totals = new Map<string, number>();
        for (const row of [...plan.workRecords, ...plan.outsourcedWorkRecords]) {
          const key = resolveWorkRecordProcessBucketKeyForAssignmentSchedule(row);
          if (key) totals.set(key, (totals.get(key) || 0) + row.quantity);
        }
        const groups = resolveAssignmentPlanRequiredProcessGroups(plan);
        const required = new Set(groups.flat());
        const unknownProcesses = [...totals.keys()].some(key => !required.has(key));
        const producedQuantity = groups.length && !unknownProcesses ? resolveProducedQtyFromProcessKeyTotals({
          processTotalsByKey: totals, processKeyGroups: groups,
          applicableQuantityByKey: resolveAssignmentPlanRequiredProcessApplicableQuantities(plan),
          plannedQuantity: resolveAssignmentQuantity(plan),
        }) : null;
        return { assignmentId: plan.id, orgId: plan.orgId, styleId: plan.styleId,
          assignedQuantity: plan.assignmentQuantity, producedQuantity };
      }));
    const updatedOrder = await tx.workOrder.update({
      where: { id: existing.id },
      data: {
        ...workOrderUpdateData,
        orgId: seller.id,
        // WorkOrderItem (updated in place below) is the source of truth; do not
        // duplicate the items array into the WorkOrder.items JSON column.
        items: Prisma.JsonNull,
      },
    });
    await attachInstructions(tx,updatedOrder,organization.id,getCurrentRequestActorEmployeeId(),req.body?.instructionIds);
    const storedItems = await tx.workOrderItem.findMany({
      where: { workOrderId: existing.id }, select: { id: true, itemId: true },
    });
    const itemWrites = planOrderItemWrites(storedItems,
      itemsToUpsert.map((item: any, idx: number) => ({
          workOrderId: updatedOrder.id,
          itemId: String(item.id || ""),
          styleId: toPositiveIntOrNull(item.styleId),
          colorId: toPositiveIntOrNull(item.colorId),
          gender: normalizeWorkOrderItemGender(item.gender, "M"),
          sizeQuantities: item.sizeQuantities ?? null,
          totalQuantity: toNonNegativeInt(item.totalQuantity, 0),
          sortOrder: idx,
        })));
    if (itemWrites.deleteIds.length) {
      await tx.workOrderItem.deleteMany({
        where: { workOrderId: existing.id, id: { in: itemWrites.deleteIds } },
      });
    }
    for (const write of itemWrites.writes) {
      if (write.id !== null) {
        await tx.workOrderItem.update({ where: { id: write.id }, data: write.data });
      } else {
        await tx.workOrderItem.create({ data: write.data });
      }
    }
    await rebuildOrderPartyCardsTx(tx, [current.orgId, current.buyerOrgId, current.sellerOrgId,
      buyer.id, seller.id], [updatedOrder.id]);
    const saved = await tx.workOrder.findUnique({ where: { id: updatedOrder.id }, include: WORK_ORDER_RESPONSE_INCLUDE });
    return { ...saved!, quantityReview };
  });

  const updatedLockState = await getOrderModificationLockState(updated);
  res.locals.workspaceOrder={id:updated.orderId,orgIds:[existing.orgId,existing.buyerOrgId,existing.sellerOrgId,updated.orgId,updated.buyerOrgId,updated.sellerOrgId]};
  const workflowStatuses = await loadOrderWorkflowStatuses(prisma, [updated], buildAssignmentPlanProgressRows, organization.id);
  res.json(
    { ...toOrderResponse(updated, {
      isAssignmentModificationLocked: updatedLockState.isAssignmentLocked,
    }), workflowStatus: workflowStatuses.get(updated.id), quantityReview: updated.quantityReview }
  );
});

const requireInvoiceAccess = async (req: any, res: any) => {
  const access = await requireOrgRole(req, res, {allowedRoles:ORG_MANAGEMENT_ROLES,allowSystemAdmin:false});
  if (!access) return null;
  const { organization } = access;
  if (!["MANUFACTURER","SERVICE"].includes(organization.type)) {
    res.status(403).json({ error: "company invoice access is required" });
    return null;
  }
  if (!(await hasRoleAccessPolicyFeature({
    orgType: organization.type, orgRole: access.orgMembership!.role, feature: "INVOICE",
  }))) {
    res.status(403).json({ error: "invoice access is required" });
    return null;
  }
  return access;
};

registerInvoiceDraftRoutes(app, { db: prisma, requireAccess: requireInvoiceAccess, actor: getRequesterEmail });

app.get("/invoices/customers", async (req, res) => {
  const access = await requireInvoiceAccess(req, res);
  if (!access) return;
  const rows = await prisma.organization.findMany({
    where: req.query.documentKind==='GENERAL'?generalInvoiceBuyerScope(access.organization.id):{ buyerWorkOrders: { some: { sellerOrgId: access.organization.id } } },
    select: { id: true, code: true, name: true, nameKo: true, nameVi: true, businessNumber:true, representative:true, phone:true, email:true, address:true },
    orderBy: [{ name: "asc" }, { id: "asc" }],
  });
  res.setHeader("Cache-Control", "no-store");
  const customers=await attachPartnerClassifications(prisma,access.organization.id,rows.map(row=>({...row,entityId:row.id})));
  return res.json({ rows:customers.map(row=>({id:row.id,code:row.linkedCompany?.code||row.code||null,searchText:[row.code,row.linkedCompany?.code].filter(Boolean).join(' '),name:row.name,nameKo:row.nameKo,nameVi:row.nameVi,businessNumber:row.businessNumber,contactName:row.representative,contactPhone:row.phone,email:row.email,address:row.address,serviceTypes:(row.serviceTypes||[]).map((item:any)=>({id:item.id,code:item.code,nameKo:item.nameKo,nameEn:item.nameEn,nameVi:item.nameVi}))})) });
});

app.get("/invoices/orders", async (req, res) => {
  const access = await requireInvoiceAccess(req, res);
  if (!access) return;
  const buyerOrgId = Number(req.query.buyerOrgId);
  if (!Number.isSafeInteger(buyerOrgId) || buyerOrgId <= 0) {
    return res.status(400).json({ error: "buyerOrgId is required" });
  }
  const search = String(req.query.search || "").trim().slice(0, 200);
  const billingHistory = String(req.query.billingHistory || "ALL").toUpperCase();
  if (!new Set(["ALL", "NONE", "EXISTS"]).has(billingHistory)) return res.status(400).json({ error: "invalid billingHistory" });
  const page = Math.max(0, Math.min(100000, Math.trunc(Number(req.query.page) || 0)));
  const orders = await prisma.workOrder.findMany({
    where: { sellerOrgId: access.organization.id, buyerOrgId,
      NOT: {invoiceTargetPolicy:{is:{excluded:true}}},
      AND: [{ invoiceOrders: { none: { billingComplete: true, invoice: { sellerOrgId: access.organization.id, buyerOrgId, status: "ISSUED" } } } }],
      ...(search ? { orderNumber: { contains: search, mode: "insensitive" as const } } : {}),
      ...(billingHistory === "NONE" ? { invoiceOrders: { none: { invoice: { sellerOrgId: access.organization.id, status: "ISSUED" } } } }
        : billingHistory === "EXISTS" ? { invoiceOrders: { some: { invoice: { sellerOrgId: access.organization.id, status: "ISSUED" } } } } : {}) },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }], skip: page * 50, take: 51,
    select: { id: true, orderId: true, orderNumber: true, totalQuantity: true, dueDate: true,
      workOrderItems: true, priorCompletions: { where: { canceledAt: null } },
      buyerOrg: { select: { id: true, name: true } } },
  });
  res.setHeader("Cache-Control", "no-store");
  const visible = orders.slice(0, 50);
  const plans = visible.length ? await prisma.assignmentPlan.findMany({
      where: { orgId: access.organization.id, OR: [
        { workOrderId: { in: visible.map(order => order.id) } },
        { workOrderId: null, assignmentCard: { is: { workOrderId: { in: visible.map(order => order.id) } } } },
      ] },
      select: { externalId: true, workOrderId: true, styleId: true, assignmentCard: { select: { workOrderId: true } }, style: { select: { name: true } } },
  }) : [];
  const progress = plans.length ? await buildAssignmentPlanProgressRows(access.organization.id, plans.map(plan => plan.externalId)) : [];
  const issuedRows = visible.length ? await prisma.invoiceOrder.findMany({ where: { workOrderId: { in: visible.map(order => order.id) },
    invoice: { sellerOrgId: access.organization.id, buyerOrgId, status: "ISSUED" } }, select: { workOrderId: true, receivableAdded: true, billingPercentage: true,basisAmount:true,billedAmount:true,
      invoice: { select: { currencyCode: true,snapshot:true } } } }) : [];
  const billingByOrder = new Map<number, Record<string, bigint>>();
  const billingPercentByOrder = new Map<number, number>();
  for (const row of issuedRows) {
    if (!row.workOrderId) continue;
    billingPercentByOrder.set(row.workOrderId, Math.max(billingPercentByOrder.get(row.workOrderId) || 0, (row.invoice.snapshot as any)?.fields?.billingMode==='INSTALLMENT'&&Number(row.basisAmount)>0?Math.round(Number(row.billedAmount)/(Number(row.basisAmount)*(1+Number((row.invoice.snapshot as any)?.fields?.vatRate||0)/100))*10000)/100:Number(row.billingPercentage) || 0));
    const byCurrency = billingByOrder.get(row.workOrderId) || {};
    const [whole, fraction = ""] = String(row.receivableAdded).split(".");
    byCurrency[row.invoice.currencyCode] = (byCurrency[row.invoice.currencyCode] || 0n) + BigInt(whole || "0") * 10000n + BigInt(fraction.padEnd(4, "0").slice(0, 4));
    billingByOrder.set(row.workOrderId, byCurrency);
  }
  const moneyText = (value: bigint) => { const text = value.toString().padStart(5, "0"); return `${text.slice(0, -4)}.${text.slice(-4)}`; };
  const readInvoiceProgress=createInvoiceOrderProgressReader(plans,progress);
  return res.json({ rows: visible.map(order => ({ ...readInvoiceProgress(order),
    billingPercent: billingPercentByOrder.get(order.id) || 0,
    billingHistory: Object.entries(billingByOrder.get(order.id) || {}).map(([currencyCode, value]) => ({ currencyCode, receivableAdded: moneyText(value) })) })),
    hasMore: orders.length > 50 });
});

app.get(["/invoices/order-source/:orderId", "/orders/:orderId/invoice-source"], async (req, res) => {
  const access = await requireInvoiceAccess(req, res);
  if (!access) return;
  const { organization } = access;
  // Only the seller prepares its invoice; knowing an order id is not authorization.
  const buyerOrgId = req.query.buyerOrgId == null ? null : Number(req.query.buyerOrgId);
  if (buyerOrgId !== null && (!Number.isSafeInteger(buyerOrgId) || buyerOrgId <= 0)) {
    return res.status(400).json({ error: "invalid buyerOrgId" });
  }
  const order = await prisma.workOrder.findFirst({
    where: { orderId: String(req.params.orderId), sellerOrgId: organization.id,
      ...(buyerOrgId !== null ? { buyerOrgId } : {}) },
    include: { workOrderItems: WORK_ORDER_ITEM_WITH_COLOR_INCLUDE, priorCompletions: { where: { canceledAt: null } }, buyerOrg: true,
      sellerOrg: { include: { bankAccounts: { where: { orgId: organization.id, entityId: organization.id, accountKind: "BANK" },
        select: { id:true,isDefault:true,isActive:true,bankName: true, accountNumber: true, accountHolder: true, bankAddress:true,swiftCode:true,updatedAt:true,currency: { select: { code: true } } },
        orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }, { id: "asc" }] } } } },
  });
  if (!order) return res.status(404).json({ error: "seller order not found" });
  const [plans, relationship] = await Promise.all([
    prisma.assignmentPlan.findMany({ where: { orgId: organization.id, workOrderId: order.id },
      select: { id: true, externalId: true, styleId: true } }),
    order.buyerOrgId ? prisma.orgRelationship.findFirst({
      where: { manufacturerOrgId: organization.id, brandOrgId: order.buyerOrgId },
      include: { salesBucketSetVersion: { include: { entries: true } },
        salesBucketOverrides: { include: { quantityBucketSetVersion: { include: { entries: true } } } },
        salesPriceLists: { where: { styleId: { in: order.workOrderItems.flatMap((item) => item.styleId ? [item.styleId] : []) } },
          include: { currency: true, prices: true } } },
    }) : Promise.resolve(null),
  ]);
  // An empty id array means all assignments to the progress helper: never call it here.
  const progress = plans.length ? await buildAssignmentPlanProgressRows(organization.id, plans.map((plan) => plan.externalId)) : [];
  res.setHeader("Cache-Control", "no-store");
  const currencies = await prisma.currency.findMany({ select: { code: true }, orderBy: { code: "asc" } });
  const previousInvoiceOrders = await prisma.invoiceOrder.findMany({ where: { sourceOrderId: order.orderId,
    invoice: { sellerOrgId: organization.id } },
    include: { invoice: { include: { credits: true, payments: { where: { voidedAt: null }, include: {
      allocations: { where: { voidedAt: null }, select: { invoiceOrderId: true, amount: true } },
    } }, orders: { select: { id: true } } } } },
    orderBy: { installmentNumber: "asc" } });
  const revisionId = typeof req.query.revisionOfInvoiceId === "string" ? req.query.revisionOfInvoiceId : undefined;
  const revisionSource = revisionId ? await prisma.invoice.findFirst({ where: {
    id: revisionId, sellerOrgId: organization.id, buyerOrgId: order.buyerOrgId!,
    status: "ISSUED", orders: { some: { sourceOrderId: order.orderId } },
  } }) : null;
  if (revisionId && !revisionSource) return res.status(409).json({ error: "INVOICE_REVISION_SOURCE_INVALID" });
  const settlementsByCurrency = Object.fromEntries([...new Set(previousInvoiceOrders.map(row => row.invoice.currencyCode))].map(currencyCode => {
    const scoped = previousInvoiceOrders.filter(row => row.invoice.currencyCode === currencyCode);
    return [currencyCode, { ...invoiceSettlement(scoped, revisionSource ? invoiceFamily(revisionSource) : undefined),
      installments: scoped.map(row => ({ invoiceId: row.invoiceId, installmentNumber: row.installmentNumber,
        billedAmount: String(row.netAmount ?? row.billedAmount), status: row.invoice.status })) }];
  }));
  const documentBuyer=order.buyerOrg?(await attachLinkedCompanies(prisma,organization.id,[{...order.buyerOrg,entityId:order.buyerOrgId}]))[0]:null;
  const invoiceSource=invoiceSourceWithShipments({...order,buyerOrg:documentBuyer},plans,progress,relationship,await orderShipmentBasis(prisma,organization.id,order));
  if(!['INSTALLMENT','FINAL_SHIPMENT'].includes(String(req.query.billingMode)))invoiceSource.lines=invoiceSource.lines.filter((line:any)=>buildInvoiceSource(order,[],[],null).lines.some((original:any)=>original.key===line.key));
  return res.json({ ...invoiceSource, settlementsByCurrency, currencies: currencies.map((row) => row.code) });
});

app.post("/orders/:orderId/modification-lock", async (req, res) => {
  const accessContext = await requireOrgRole(req, res, { allowedRoles: ORG_MANAGEMENT_ROLES });
  if (!accessContext) return;
  return res.status(410).json({ ok: false, error: "ORDER_MANUAL_LOCK_RETIRED" });
});

app.delete("/orders/:orderId", async (req, res) => {
  const accessContext = await requireOrgRole(req, res, { allowedRoles: ORG_MANAGEMENT_ROLES });
  if (!accessContext) return;
  const { organization } = accessContext;
  if (!organization) {
    return res.status(404).json({ ok: false, error: "organization not found" });
  }

  const orderId = String(req.params.orderId || "").trim();
  if (!orderId) {
    return res.status(400).json({ ok: false, error: "orderId is required" });
  }

  const existing = await prisma.workOrder.findFirst({
    where: {
      orderId,
      OR: getOrderAccessWhere(organization.id),
    },
  });
  if (!existing) {
    return res.status(404).json({ ok: false, error: "order not found" });
  }
  await editTransaction(prisma, async tx => {
    const current = await tx.workOrder.findFirst({
      where: { id: existing.id, OR: getOrderAccessWhere(organization.id) },
    });
    if (!current || current.updatedAt.getTime() !== existing.updatedAt.getTime()) {
      throw createHttpError(409, STALE_EDIT);
    }
    if (await isOrderModificationLocked(current, tx)) {
      throw createHttpError(409, ORDER_MODIFICATION_LOCK_ERROR);
    }
    // Preserve every existing assignment, including completed/zero-quantity rows
    // and broken direct FKs still connected through a card. Never detach history.
    const plan = await tx.assignmentPlan.findFirst({
      where: { OR: [
        { workOrderId: current.id },
        { assignmentCard: { is: { workOrderId: current.id } } },
      ] }, select: { id: true },
    });
    if (plan) throw createHttpError(409, "ORDER_ASSIGNMENT_REVIEW: order has assignments");
    if (await tx.priorProductionCompletion.count({ where: { workOrderId: current.id } })) throw createHttpError(409, 'ORDER_PRIOR_COMPLETION_HISTORY');
    if (await tx.partnerTransactionCost.count({ where: { workOrderId: current.id } })) throw createHttpError(409, '연결된 거래 비용이 있는 주문은 삭제할 수 없습니다.');
    // WorkOrder deletion would SET NULL on these cards, leaving an orphan pool.
    // The assignment guard above and this cleanup share the Serializable Tx.
    await tx.assignmentCard.deleteMany({ where: { workOrderId: current.id } });
    await tx.workOrder.delete({ where: { id: current.id } });
    await rebuildOrderPartyCardsTx(tx, [current.buyerOrgId, current.sellerOrgId], [current.id]);
  });
  res.locals.workspaceOrder={id:existing.orderId,orgIds:[existing.orgId,existing.buyerOrgId,existing.sellerOrgId]};
  res.status(204).send();
});

app.post("/customers", async (req, res) => {
  const accessContext = await requireOrgRole(req, res, {
    allowedRoles: ORG_MANAGEMENT_ROLES,
  });
  if (!accessContext) return;
  const { organization } = accessContext;
  if (!organization) {
    return res.status(404).json({ ok: false, error: "organization not found" });
  }
  const savedCustomer=await prisma.$transaction(async tx=>{
  const perspective = resolveCustomerPerspective(organization);
  if (!perspective) {
    return res.status(400).json({
      ok: false,
      error: "invalid organization type",
    });
  }

  await validateClassification(tx,req.body?.classification,organization.id);
  await requireClassificationActor(tx,organization.id,getCurrentRequestActorEmployeeId());
  const { brandOrgId, customerOrgId, memo } = req.body ?? {};
  const linkedCompany=await linkedPartnerCompany(tx,organization.id,toPositiveIntOrNull(req.body?.customerOrgId??req.body?.brandOrgId)??undefined,req.body?.companyConnection,req.body);
  const sharedOrganizationData = buildSharedCustomerOrganizationData(req.body ?? {},null,linkedCompany);
  const normalizedCode = sharedOrganizationData.code;
  if (normalizedCode && !/^[A-Z0-9._-]{1,40}$/.test(normalizedCode)) {
    return res.status(400).json({
      ok: false,
      error: "code must be up to 40 letters, numbers, dots, underscores or hyphens",
    });
  }

  const isManufacturerPerspective = perspective === "MANUFACTURER";
  const targetType = isManufacturerPerspective
    ? ORGANIZATION_TYPE_KEYS.BRAND
    : ORGANIZATION_TYPE_KEYS.MANUFACTURER;

  let targetOrganization: any = null;
  const targetOrgIdNum = toPositiveIntOrNull(customerOrgId ?? brandOrgId);
  if (targetOrgIdNum) {
    targetOrganization = await tx.organization.findUnique({
      where: { id: targetOrgIdNum },
    });
    if (!targetOrganization) {
      return res.status(404).json({ ok: false, error: "customer organization not found" });
    }
    if(targetOrganization.type!==targetType||targetOrganization.id===organization.id){
      return res.status(400).json({ok:false,error:'invalid customer organization type'});
    }
    if (targetOrganization.type !== targetType) {
      return res.status(400).json({
        ok: false,
        error: "invalid customer organization type",
      });
    }

    const existingCodeOwner = normalizedCode ? await tx.organization.findFirst({
      where: {
        code: {equals:normalizedCode,mode:'insensitive'},
        NOT: { id: targetOrganization.id },
      },
    }) : null;
    if (existingCodeOwner) {
      return res.status(409).json({ ok: false, error: "code already exists" });
    }

    await assertPartnerProfileEditable(tx,organization.id,targetOrganization);
    const nextTargetData = buildSharedCustomerOrganizationData(req.body ?? {}, targetOrganization,await linkedPartnerCompany(tx,organization.id,targetOrganization.id,req.body?.companyConnection,req.body));
    if (!nextTargetData.name) {
      return res.status(400).json({ ok: false, error: "name is required" });
    }
    targetOrganization = await tx.organization.update({
      where: { id: targetOrganization.id },
      data: {
        name: nextTargetData.name,
        nameKo: nextTargetData.nameKo,
        nameVi: nextTargetData.nameVi,
        code: nextTargetData.code,
        partyKind: nextTargetData.partyKind,
        businessNumber: nextTargetData.businessNumber,
        address: nextTargetData.address,
        country: nextTargetData.country,
        countryCode: nextTargetData.countryCode,
        phone: nextTargetData.phone,
        representative: nextTargetData.representative,
        email: nextTargetData.email,
      },
    });
  } else {
    const existingCodeOwner = normalizedCode ? await tx.organization.findFirst({
      where: { code: {equals:normalizedCode,mode:'insensitive'} },
    }) : null;
    if (existingCodeOwner) {
      return res.status(409).json({ ok: false, error: "code already exists" });
    }

    const nextTargetData = buildSharedCustomerOrganizationData(
      req.body ?? {},
      existingCodeOwner ?? null,linkedCompany
    );
    if (!nextTargetData.name) {
      return res.status(400).json({ ok: false, error: "name is required" });
    }

      targetOrganization = await tx.organization.create({
        data: {
          name: nextTargetData.name,
          nameKo: nextTargetData.nameKo,
          nameVi: nextTargetData.nameVi,
          code: normalizedCode,
          partyKind: nextTargetData.partyKind,
          businessNumber: nextTargetData.businessNumber,
          address: nextTargetData.address,
          country: nextTargetData.country,
          countryCode: nextTargetData.countryCode,
          phone: nextTargetData.phone,
          representative: nextTargetData.representative,
          email: nextTargetData.email,
          type: targetType,
        },
      });
  }

  if (!targetOrganization || targetOrganization.type !== targetType) {
    return res.status(400).json({ ok: false, error: "invalid customer organization type" });
  }

  if (targetOrganization.id === organization.id) {
    return res.status(400).json({
      ok: false,
      error: "cannot link organization to itself",
    });
  }

  const manufacturerOrgId = isManufacturerPerspective
    ? organization.id
    : targetOrganization.id;
  const brandOrgIdForRelationship = isManufacturerPerspective
    ? targetOrganization.id
    : organization.id;

  let relationship=await tx.orgRelationship.upsert({
    where: {
      manufacturerOrgId_brandOrgId: {
        manufacturerOrgId,
        brandOrgId: brandOrgIdForRelationship,
      },
    },
    update: {
      customerCode: normalizedCode,
      defaultSizeSetCode: normalizeCustomerDefaultSizeSetCode(req.body?.defaultSizeSetCode),
      managerName: resolveOptionalString(sharedOrganizationData.representative, null),
      managerPhone: resolveOptionalString(sharedOrganizationData.phone, null),
      managerEmail: resolveOptionalString(sharedOrganizationData.email, null),
      memo: resolveOptionalString(memo, null),
    },
    create: {
      manufacturerOrgId,
      brandOrgId: brandOrgIdForRelationship,
      customerCode: normalizedCode,
      defaultSizeSetCode: normalizeCustomerDefaultSizeSetCode(req.body?.defaultSizeSetCode),
      managerName: resolveOptionalString(sharedOrganizationData.representative, null),
      managerPhone: resolveOptionalString(sharedOrganizationData.phone, null),
      managerEmail: resolveOptionalString(sharedOrganizationData.email, null),
      memo: resolveOptionalString(memo, null),
    },
    include: { brand: true, manufacturer: true, systemIndustry: true },
  });
  await connectPartnerCompany(tx,organization.id,targetOrganization.id,getCurrentRequestActorEmployeeId(),req.body?.companyConnection);
  await saveClassification(tx,organization.id,targetOrganization.id,getCurrentRequestActorEmployeeId(),req.body.classification);
  if (organization.type !== "SERVICE" && (!relationship.salesBucketSetVersionId || !relationship.timeBucketSetVersionId)) {
      const actor = getCurrentRequestActor();
      const salesVersion = relationship.salesBucketSetVersionId
        ? null
        : await createRelationshipBucketSetVersion({
            db: tx,
            orgId: manufacturerOrgId,
            setName: `CUSTOMER_PRICE_BUCKETS_${relationship.id}`,
            bucketQuantities: [...ST_STANDARD_BUCKETS],
            actor,
          });
      const timeVersion = relationship.timeBucketSetVersionId
        ? null
        : await createRelationshipBucketSetVersion({
            db: tx,
            orgId: manufacturerOrgId,
            setName: `RELATIONSHIP_TIME_BUCKETS_${relationship.id}`,
            bucketQuantities: [...ST_STANDARD_BUCKETS],
            actor,
          });
      relationship=await tx.orgRelationship.update({
        where: { id: relationship.id },
        data: {
          ...(salesVersion ? { salesBucketSetVersionId: salesVersion.id } : {}),
          ...(timeVersion ? { timeBucketSetVersionId: timeVersion.id } : {}),
        },
        include: { brand: true, manufacturer: true, systemIndustry: true },
      });
  }

  if(req.body?.contacts)await savePartnerContacts(tx,organization.id,targetOrganization.id,getCurrentRequestActorEmployeeId()!,req.body.contacts);
  return (await attachPartnerClassifications(tx,organization.id,[toCustomerResponse(relationship,perspective)]))[0];
  });
  if(savedCustomer!==res&&!res.headersSent)res.status(201).json(savedCustomer);
});

app.put("/customers/:id", async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isFinite(id)) {
    return res.status(400).json({ ok: false, error: "invalid id" });
  }

  const accessContext = await requireOrgRole(req, res, {
    allowedRoles: ORG_MANAGEMENT_ROLES,
  });
  if (!accessContext) return;
  const { organization } = accessContext;
  if (!organization) {
    return res.status(404).json({ ok: false, error: "organization not found" });
  }
  const perspective = resolveCustomerPerspective(organization);
  if (!perspective) {
    return res.status(400).json({
      ok: false,
      error: "invalid organization type",
    });
  }

  const isManufacturerPerspective = perspective === "MANUFACTURER";
  const existing = await prisma.orgRelationship.findFirst({
    where: isManufacturerPerspective
      ? { id, manufacturerOrgId: organization.id }
      : { id, brandOrgId: organization.id },
    include: { brand: true, manufacturer: true, systemIndustry: true },
  });

  if (!existing) {
    return res.status(404).json({ ok: false, error: "customer not found" });
  }

  const { code, memo } = req.body ?? {};
  const name = ['name','nameKo','nameVi'].some(key => req.body?.[key] !== undefined) ? normalizeLocalizedName(req.body, "name").name : undefined;
  const targetOrganization = isManufacturerPerspective
    ? existing.brand
    : existing.manufacturer;
  const targetOrganizationId = isManufacturerPerspective
    ? existing.brandOrgId
    : existing.manufacturerOrgId;
  const nextTargetData = buildSharedCustomerOrganizationData(req.body ?? {}, targetOrganization,await linkedPartnerCompany(prisma,organization.id,targetOrganizationId,req.body?.companyConnection,req.body));
  const normalizedCode =
    code !== undefined || req.body?.partyKind!==undefined || !targetOrganization.code ? nextTargetData.code : undefined;

  if (name !== undefined) {
    if (typeof name !== "string" || !name.trim()) {
      return res.status(400).json({ ok: false, error: "name is required" });
    }
  }

  if (normalizedCode !== undefined) {
    if (normalizedCode && !/^[A-Z0-9._-]{1,40}$/.test(normalizedCode)) {
      return res.status(400).json({
        ok: false,
        error: "code must be up to 40 letters, numbers, dots, underscores or hyphens",
      });
    }

    const existingCodeOwner = normalizedCode ? await prisma.organization.findFirst({
      where: {
        code: {equals:normalizedCode,mode:'insensitive'},
        NOT: { id: targetOrganizationId },
      },
    }) : null;
    if (existingCodeOwner) {
      return res.status(409).json({ ok: false, error: "code already exists" });
    }
  }

  const refreshed=await prisma.$transaction(async tx=>{
  await assertPartnerProfileEditable(tx,organization.id,targetOrganization);
  await tx.organization.update({
    where: { id: targetOrganizationId },
    data: {
      name: nextTargetData.name ?? targetOrganization?.name ?? "",
      nameKo: nextTargetData.nameKo,
      nameVi: nextTargetData.nameVi,
      partyKind: nextTargetData.partyKind,
      ...(normalizedCode !== undefined ? { code: normalizedCode } : {}),
      businessNumber: nextTargetData.businessNumber,
      address: nextTargetData.address,
      country: nextTargetData.country,
      countryCode: nextTargetData.countryCode,
      phone: nextTargetData.phone,
      representative: nextTargetData.representative,
      email: nextTargetData.email,
    },
  });

  const relationshipUpdateData: any = {
    managerName: resolveOptionalString(nextTargetData.representative, existing.managerName),
    managerPhone: resolveOptionalString(nextTargetData.phone, existing.managerPhone),
    managerEmail: resolveOptionalString(nextTargetData.email, existing.managerEmail),
    memo: resolveOptionalString(memo, existing.memo),
    ...(req.body?.defaultSizeSetCode !== undefined
      ? {
          defaultSizeSetCode: normalizeCustomerDefaultSizeSetCode(
            req.body.defaultSizeSetCode
          ),
        }
      : {}),
    ...(normalizedCode !== undefined ? { customerCode: normalizedCode } : {}),
  };
  await tx.orgRelationship.update({
    where: { id: existing.id },
    data: relationshipUpdateData,
  });

  await connectPartnerCompany(tx,organization.id,targetOrganizationId,getCurrentRequestActorEmployeeId(),req.body?.companyConnection);
  await saveClassification(tx,organization.id,targetOrganizationId,getCurrentRequestActorEmployeeId(),req.body?.classification);
  return tx.orgRelationship.findUnique({
    where: { id: existing.id },
    include: { brand: true, manufacturer: true, systemIndustry: true },
  });

  });
  res.json((await attachPartnerClassifications(prisma,organization.id,[toCustomerResponse(refreshed,perspective)]))[0]);
});

app.delete("/customers/:id", async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isFinite(id)) {
    return res.status(400).json({ ok: false, error: "invalid id" });
  }

  const accessContext = await requireOrgRole(req, res, {
    allowedRoles: ORG_MANAGEMENT_ROLES,
  });
  if (!accessContext) return;
  const { organization } = accessContext;
  if (!organization) {
    return res.status(404).json({ ok: false, error: "organization not found" });
  }
  const perspective = resolveCustomerPerspective(organization);
  if (!perspective) {
    return res.status(400).json({
      ok: false,
      error: "invalid organization type",
    });
  }

  try {
    await prisma.$transaction(tx => deleteUnusedCustomer(tx, organization.id, id, perspective === "MANUFACTURER"), { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
    res.status(204).send();
  } catch (error: any) {
    if (error.message === 'CUSTOMER_NOT_FOUND') return res.status(404).json({ error: 'customer not found' });
    if (error.message === 'PARTNER_HAS_TRANSACTION_HISTORY' || error.code === 'P2003') return res.status(409).json({ error: 'PARTNER_HAS_TRANSACTION_HISTORY' });
    if (error.code === 'P2034') return res.status(409).json({ error: 'Please retry deleting the customer.' });
    throw error;
  }
});

app.get("/styles", async (req, res) => {
  const organization = await getOrganizationByQuery(req);
  if (!organization) {
    return res.status(404).json({ ok: false, error: "organization not found" });
  }
  const includeProcesses = isManufacturerOrg(organization);
  const compact = req.query.compact === "1" || req.query.compact === "true";
  const listOnly = req.query.list === "1";
  const ownerOrgId = parseStyleOwnerOrgIdQuery(req.query.ownerOrgId);
  let styles: any[] = compact || listOnly
    ? await prisma.style.findMany({
        where: styleAccessWhere(organization, ownerOrgId),
        orderBy: { id: "asc" },
        // Skip heavy BOM payload for list pages that only need summary/process data.
        select: {
          id: true,
          customerOrgId: true, orgId: true,
          productStyleId: true,
          productOwnerOrgId: true,
          appliedProductRevision: true,
          code: true,
          name: true,
          organization: { select: { id: true, name: true } },
          customerOrganization: {
            select: { id: true, name: true, nameKo: true, nameVi: true },
          },
          registrationDate: true,
          designer: true,
          collection: true,
          categoryId: true,
          season: true,
          imageUrls: !listOnly,
          processes: true,
          timeBucketSource: true,
          timeBucketSetVersionId: true,
          timeBucketSetVersion: {
            include: {
              entries: { orderBy: { bucketQuantity: "asc" } },
            },
          },
          createdAt: true,
          updatedAt: true,
          _count: { select: STYLE_DELETION_COUNTS },
        },
      })
    : await prisma.style.findMany({
        where: styleAccessWhere(organization, ownerOrgId),
        orderBy: { id: "asc" },
        include: {
          organization: { select: { id: true, name: true } },
          customerOrganization: {
            select: { id: true, name: true, nameKo: true, nameVi: true },
          },
          timeBucketSetVersion: {
            include: {
              entries: { orderBy: { bucketQuantity: "asc" } },
            },
          },
          _count: { select: STYLE_DELETION_COUNTS },
        },
      });
  let listBucketContext: Map<number, any> | undefined;
  if (includeProcesses && styles.length > 0) {
    const contextByStyleId = await loadRelationshipTimeBucketContextByStyleId({
      manufacturerOrgId: organization.id,
      styles,
    });
    listBucketContext = contextByStyleId;
    styles = applyRelationshipTimeBucketContexts({ styles, contextByStyleId });
  }
  const processMirrorMap = includeProcesses
    ? await ensureStyleProcessStorageForStyles(styles, {
        processOrgId: organization.id,
        readOnly: true,
        skipNames: listOnly,
        ...(listBucketContext ? { bucketContext: listBucketContext } : {}),
      })
    : new Map<number, any[]>();
  res.json(
    styles.map((style) => {
      const response = toStyleResponse(style, { includeProcesses, processMirrorMap });
      return listOnly ? toStyleListResponse(response) : response;
    })
  );
});

app.get("/styles/:styleId/order-history", async (req, res) => {
  const organization = await getOrganizationByQuery(req);
  if (!organization) return res.status(404).json({ error: "organization not found" });
  const style = await resolveStyleByIdForAccess({
    organization, styleId: String(req.params.styleId).trim(),
    ownerOrgId: parseStyleOwnerOrgIdQuery(req.query.ownerOrgId),
  });
  if (!style) return res.status(404).json({ error: "style not found" });
  const orders = await prisma.workOrder.findMany({
    where: { OR: getOrderAccessWhere(organization.id), workOrderItems: { some: { styleId: style.id } } },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    select: {
      id: true, orderNumber: true, createdAt: true, dueDate: true,
      workOrderItems: { where: { styleId: style.id }, select: { totalQuantity: true } },
    },
  });
  return res.json(orders.map(order => ({
    id: order.id, orderNumber: order.orderNumber, createdAt: order.createdAt, dueDate: order.dueDate,
    quantity: order.workOrderItems.reduce((sum, item) => sum + item.totalQuantity, 0),
  })));
});

app.get("/styles/:styleId", async (req, res) => {
  const organization = await getOrganizationByQuery(req);
  if (!organization) {
    return res.status(404).json({ ok: false, error: "organization not found" });
  }
  const includeProcesses = isManufacturerOrg(organization);

  const styleId = (req.params.styleId ?? "").trim();
  if (!styleId) {
    return res.status(400).json({ ok: false, error: "styleId is required" });
  }
  const ownerOrgId = parseStyleOwnerOrgIdQuery(req.query.ownerOrgId);

  let style = await resolveStyleByIdForAccess({
    organization,
    styleId,
    ownerOrgId,
  });
  if (!style) {
    return res.status(404).json({ ok: false, error: "style not found" });
  }
  if (includeProcesses) {
    const contextByStyleId = await loadRelationshipTimeBucketContextByStyleId({
      manufacturerOrgId: organization.id,
      styles: [style],
    });
    style = applyRelationshipTimeBucketContexts({
      styles: [style],
      contextByStyleId,
    })[0];
  }

  const processMirrorMap = includeProcesses
    ? await ensureStyleProcessStorageForStyles([style], {
        processOrgId: organization.id,
        readOnly: true,
      })
    : new Map<number, any[]>();

  res.json({...toStyleResponse(style, { includeProcesses, processMirrorMap }),...await readStylePackaging(prisma,style!.orgId,style!.id)});
});

app.post("/styles", async (req, res) => {
  const accessContext = await requireOrgRole(req, res, {
    allowedRoles: ORG_MANAGEMENT_ROLES,
  });
  if (!accessContext) return;
  const { organization } = accessContext;
  if (!organization) {
    return res.status(404).json({ ok: false, error: "organization not found" });
  }
  const includeProcesses = isManufacturerOrg(organization);

  const payload = normalizeStylePayload(req.body ?? {}, null, { includeProcesses });
  if (!payload.name) {
    return res.status(400).json({ ok: false, error: "name is required" });
  }
  const duplicateProcess = findStyleProcessDuplicateIdentity(payload.processes);
  if (duplicateProcess) {
    return res.status(400).json({
      ok: false,
      error: createStyleProcessDuplicateError(duplicateProcess),
    });
  }
  const owner = await resolveStyleOwnerForCreateOrThrow({
    organization,
    payload: req.body ?? {},
  });
  payload.customer = owner.ownerOrgName || payload.customer;
  if (!payload.customer) {
    return res.status(400).json({ ok: false, error: "customer is required" });
  }

  const conflictMessage = await findStyleConflict({
    manufacturerOrgId: organization.id,
    orgId: owner.customerOrgId,
    name: payload.name,
    styleCode: payload.code,
  });
  if (conflictMessage) {
    return res.status(409).json({ ok: false, error: conflictMessage });
  }

  const existing = await prisma.style.findFirst({
    where: { orgId: organization.id, customerOrgId: owner.customerOrgId, code: payload.code },
  });
  if (existing) {
    return res
      .status(409)
      .json({ ok: false, error: "styleId already exists" });
  }

  validatePackedCbm(req.body?.packedCbmPerPiece);
  const created = await prisma.$transaction(async (tx) => {
    const relationshipTimeVersion = includeProcesses
      ? await tx.orgRelationship.findUnique({
          where: {
            manufacturerOrgId_brandOrgId: {
              manufacturerOrgId: organization.id,
              brandOrgId: owner.customerOrgId,
            },
          },
          select: { timeBucketSetVersionId: true },
        })
      : null;
    const timeBucketSetVersionId = includeProcesses
      ? toPositiveIntOrNull(relationshipTimeVersion?.timeBucketSetVersionId)
      : null;
    if (includeProcesses && timeBucketSetVersionId === null) {
      throw createHttpError(409, "relationship time bucket version is missing");
    }
    const syncedProcesses = includeProcesses
      ? await syncProcessMasterFromStyleProcesses({
          processes: payload.processes,
          db: tx,
        })
      : payload.processes;
    const syncedDuplicateProcess = includeProcesses
      ? findStyleProcessDuplicateIdentity(syncedProcesses)
      : null;
    if (syncedDuplicateProcess) {
      throw createHttpError(
        400,
        createStyleProcessDuplicateError(syncedDuplicateProcess)
      );
    }

    const createdStyle = await tx.style.create({
      data: {
        customerOrgId: owner.customerOrgId,
        orgId: owner.ownerOrgId,
        code: payload.code,
        name: payload.name,
        registrationDate: payload.registrationDate,
        designer: payload.designer,
        ...await resolveStyleCategory(tx, owner.ownerOrgId, payload),
        season: payload.season,
        imageUrls: payload.imageUrls,
        // Style.processes JSON is no longer written; StyleProcess/StyleProcessStandard
        // (synced below via syncStyleProcessStorageForStyle) are the source of truth.
        processes: Prisma.JsonNull,
        bom: payload.bom,
        bomNotes: payload.bomNotes,
        revenueMemo: payload.revenueMemo,
        timeBucketSetVersionId,
        timeBucketSource: "CUSTOMER_DEFAULT",
      },
    });
    await saveStylePackaging(tx,owner.ownerOrgId,createdStyle.id,req.body?.packedCbmPerPiece,req.body?.packedCbmPerPieceFormula);
    if (includeProcesses) {
      await syncStyleProcessStorageForStyle({
        styleId: createdStyle.id,
        orgId: organization.id,
        processes: syncedProcesses,
        db: tx,
      });
    }
    if (includeProcesses) await confirmSavedStyleProcessVersion(tx, organization.id, createdStyle.id, getRequesterEmail(req) || 'SYSTEM');
    return tx.style.findUniqueOrThrow({
      where: { id: createdStyle.id },
      include: {
        organization: { select: { id: true, name: true } },
        customerOrganization: {
          select: { id: true, name: true, nameKo: true, nameVi: true },
        },
        timeBucketSetVersion: {
          include: {
            entries: { orderBy: { bucketQuantity: "asc" } },
          },
        },
      },
    });
  });
  const processMirrorMap = includeProcesses
    ? await ensureStyleProcessStorageForStyles([created], {
        processOrgId: organization.id,
      })
    : new Map<number, any[]>();
  const responseCreated = includeProcesses
    ? applyRelationshipTimeBucketContexts({
        styles: [created],
        contextByStyleId: await loadRelationshipTimeBucketContextByStyleId({
          manufacturerOrgId: organization.id,
          styles: [created],
        }),
      })[0]
    : created;

  await rebuildAssignmentCardsForOrgIds(
    await resolveStyleSyncTargetOrgIds(owner.customerOrgId),
    { refreshExistingAssignmentSnapshots: false }
  );
  res
    .status(201)
    .json({...toStyleResponse(responseCreated, { includeProcesses, processMirrorMap }),...await readStylePackaging(prisma,created.orgId,created.id)});
});

app.put("/styles/:styleId", async (req, res) => {
  const accessContext = await requireOrgRole(req, res, {
    allowedRoles: ORG_MANAGEMENT_ROLES,
  });
  if (!accessContext) return;
  const { organization } = accessContext;
  if (!organization) {
    return res.status(404).json({ ok: false, error: "organization not found" });
  }
  const includeProcesses = isManufacturerOrg(organization);

  const styleId = (req.params.styleId ?? "").trim();
  if (!styleId) {
    return res.status(400).json({ ok: false, error: "styleId is required" });
  }
  const ownerOrgId = parseStyleOwnerOrgIdQuery(req.query.ownerOrgId);

  const existing = await resolveStyleByIdForAccess({
    organization,
    styleId,
    ownerOrgId,
  });
  if (!existing) {
    return res.status(404).json({ ok: false, error: "style not found" });
  }

  if (!canManageStyle(organization, existing)) {
    return res.status(403).json({ ok: false, error: "only owner manufacturer can edit style" });
  }

  validatePackedCbm(req.body?.packedCbmPerPiece);
  // Style.processes JSON is no longer persisted (see Phase 2 above), so `existing.processes`
  // is not a usable "no change" fallback anymore. A request that omits `processes`
  // entirely means "leave the style's processes untouched", not "clear them".
  const processesProvided = includeProcesses && req.body?.processes !== undefined;

  const normalized = normalizeStylePayload(
    {
      code: req.body?.code ?? req.body?.styleCode ?? existing.code,
      name: req.body?.name ?? existing.name,
      customer: existing.customerOrganization?.name,
      registrationDate: req.body?.registrationDate ?? existing.registrationDate,
      designer: req.body?.designer ?? existing.designer,
      categoryId: req.body?.categoryId === undefined ? existing.categoryId : req.body.categoryId,
      collection: req.body?.categoryId === null ? null : req.body?.collection ?? existing.collection,
      season: req.body?.season ?? existing.season,
      imageUrls: req.body?.imageUrls ?? existing.imageUrls,
      processes: processesProvided ? req.body.processes : [],
      bom: req.body?.bom ?? existing.bom,
      bomNotes: req.body?.bomNotes ?? existing.bomNotes,
    },
    existing.code,
    { includeProcesses: true }
  );

  if (!normalized.name) {
    return res.status(400).json({ ok: false, error: "name is required" });
  }
  const duplicateProcess = processesProvided
    ? findStyleProcessDuplicateIdentity(normalized.processes)
    : null;
  if (duplicateProcess) {
    return res.status(400).json({
      ok: false,
      error: createStyleProcessDuplicateError(duplicateProcess),
    });
  }

  const conflictMessage = await findStyleConflict({
    manufacturerOrgId: organization.id,
    orgId: existing.customerOrgId,
    name: normalized.name,
    styleCode: normalized.code,
    excludeStyleId: existing.id,
  });
  if (conflictMessage) {
    return res.status(409).json({ ok: false, error: conflictMessage });
  }

  const updated = await prisma.$transaction(async (tx) => {
    if (processesProvided) {
      await tx.$queryRawUnsafe('SELECT id FROM "Style" WHERE id=$1 AND "orgId"=$2 FOR NO KEY UPDATE', existing.id, organization.id);
      if (!await tx.styleProcessVersion.findFirst({ where: { orgId: organization.id, styleId: existing.id }, select: { id: true } })) {
        await confirmSavedStyleProcessVersion(tx, organization.id, existing.id, getRequesterEmail(req) || 'SYSTEM');
      }
    }

    const syncedProcesses = processesProvided
      ? await syncProcessMasterFromStyleProcesses({
          processes: normalized.processes,
          db: tx,
        })
      : normalized.processes;
    const syncedDuplicateProcess = processesProvided
      ? findStyleProcessDuplicateIdentity(syncedProcesses)
      : null;
    if (syncedDuplicateProcess) {
      throw createHttpError(
        400,
        createStyleProcessDuplicateError(syncedDuplicateProcess)
      );
    }

    if (!processesProvided) {
      // The request isn't touching processes, but this style may still be a legacy
      // row whose only copy of its process data is the Style.processes JSON we're
      // about to clear below. Self-heal StyleProcess/StyleProcessStandard from that
      // JSON first (inside this same transaction, so a failure rolls back and the
      // JSON is never cleared without a successful relational backfill).
      await ensureStyleProcessStorageForStyles([existing], {
        processOrgId: organization.id,
        db: tx,
      });
    }

    const updatedStyle = await tx.style.update({
      where: { id: existing.id },
      data: {
        code: normalized.code,
        name: normalized.name,
        registrationDate: normalized.registrationDate,
        designer: normalized.designer,
        ...await resolveStyleCategory(tx, organization.id, normalized),
        season: normalized.season,
        imageUrls: normalized.imageUrls,
        // Style.processes JSON is no longer written; StyleProcess/StyleProcessStandard
        // (synced above/below) are the source of truth. Explicitly clear any legacy
        // value instead of leaving a stale copy behind -- safe now that the branch
        // above guarantees relational rows exist before this write can commit.
        processes: Prisma.JsonNull,
        bom: normalized.bom,
        bomNotes: normalized.bomNotes,
      },
    });
    await saveStylePackaging(tx,existing.orgId,existing.id,req.body?.packedCbmPerPiece,req.body?.packedCbmPerPieceFormula);
    if (processesProvided) {
      await syncStyleProcessStorageForStyle({
        styleId: existing.id,
        orgId: organization.id,
        processes: syncedProcesses,
        db: tx,
      });
    }
    if (processesProvided) await confirmSavedStyleProcessVersion(tx, organization.id, updatedStyle.id, getRequesterEmail(req) || 'SYSTEM');
    return tx.style.findUniqueOrThrow({
      where: { id: updatedStyle.id },
      include: {
        organization: { select: { id: true, name: true } },
        customerOrganization: {
          select: { id: true, name: true, nameKo: true, nameVi: true },
        },
        timeBucketSetVersion: {
          include: {
            entries: { orderBy: { bucketQuantity: "asc" } },
          },
        },
      },
    });
  });
  const processMirrorMap = includeProcesses
    ? await ensureStyleProcessStorageForStyles([updated], {
        processOrgId: organization.id,
      })
    : new Map<number, any[]>();

  await rebuildAssignmentCardsForOrgIds(
    await resolveStyleSyncTargetOrgIds(existing.customerOrgId),
    { refreshExistingAssignmentSnapshots: false }
  );
  const responseUpdated = includeProcesses
    ? applyRelationshipTimeBucketContexts({
        styles: [updated],
        contextByStyleId: await loadRelationshipTimeBucketContextByStyleId({
          manufacturerOrgId: organization.id,
          styles: [updated],
        }),
      })[0]
    : updated;
  res.json({...toStyleResponse(responseUpdated, { includeProcesses, processMirrorMap }),...await readStylePackaging(prisma,updated.orgId,updated.id)});
});

const confirmSavedStyleProcessVersion = (db: any, orgId: number, styleId: number, actor: string) => confirmCurrentProcessVersion(db, {
  orgId, styleId, actor, date: todayDateKey(), normalizeSnapshot: normalizeStyleProcesses,
  loadSnapshot: async client => {
    const mirror = await loadStyleProcessMirrorMapForStyleIds([styleId], { processOrgId: orgId, db: client, includePredictions: false });
    return normalizeStyleProcesses(mirror.get(styleId) ?? []);
  },
});

const ensureInitialStyleProcessVersion = async ({
  orgId,
  styleId,
  db = prisma,
}: {
  orgId: number;
  styleId: number;
  db?: any;
}) => {
  const existingVersions = await db.styleProcessVersion.findMany({
    where: { orgId, styleId },
    orderBy: { versionNumber: "asc" },
  });
  const initialVersion = existingVersions[0] ?? null;
  const latestVersion = existingVersions[existingVersions.length - 1] ?? null;
  if (initialVersion && latestVersion) {
    // Initialization resolves new work only. Historical/locked assignments are
    // never rewritten here; the explicit boundary-repair API owns those changes.
    return latestVersion;
  }
  const mirror = await loadStyleProcessMirrorMapForStyleIds([styleId], { processOrgId: orgId, db });
  const snapshot = normalizeStyleProcesses(mirror.get(styleId) ?? []);
  if (!snapshot.length) throw createHttpError(409, 'style has no processes to confirm');
  const created = await db.styleProcessVersion.upsert({
    where: { styleId_versionNumber: { styleId, versionNumber: 1 } }, update: {},
    create: { orgId, styleId, versionNumber: 1, confirmedDate: todayDateKey(), processSnapshot: snapshot as Prisma.InputJsonValue, confirmedBy: "SYSTEM_MIGRATION" },
  });
  return await db.styleProcessVersion.findFirst({ where: { orgId, styleId }, orderBy: { versionNumber: "desc" } }) || created;
};

const assignmentCtSnapshotMatchesProcessVersion = (plan: any, version: any) => {
  if (!plan || !version || !hasValidAssignmentProcessRefs(plan)) return false;
  if (
    toPositiveIntOrNull(plan?.styleProcessVersionId) !==
      toPositiveIntOrNull(version?.id) ||
    toPositiveIntOrNull((plan?.assignmentCtSnapshot as any)?.styleProcessVersionId) !==
      toPositiveIntOrNull(version?.id) ||
    toPositiveIntOrNull((plan?.assignmentStSnapshot as any)?.styleProcessVersionId) !==
      toPositiveIntOrNull(version?.id)
  ) {
    return false;
  }
  const toProcessKeys = (processes: any[]) =>
    ensureArray(processes)
      .map((process: any) => {
        const styleProcessId = toPositiveIntOrNull(
          process?.styleProcessId ?? process?.processId ?? process?.id
        );
        if (styleProcessId !== null) return `id:${styleProcessId}`;
        const processCode = normalizeProcessCodeKey(
          process?.processCode ?? process?.code
        );
        return processCode ? `code:${processCode}` : null;
      })
      .filter((key): key is string => Boolean(key))
      .sort();
  const versionProcessKeys = toProcessKeys(version?.processSnapshot);
  return (
    isDeepEqualByStableJson(
      toProcessKeys((plan?.assignmentCtSnapshot as any)?.processes),
      versionProcessKeys
    ) &&
    isDeepEqualByStableJson(
      toProcessKeys((plan?.assignmentStSnapshot as any)?.processes),
      versionProcessKeys
    )
  );
};

app.get("/styles/:styleId/process-versions", async (req, res) => {
  const accessContext = await requireOrgRole(req, res, { allowedRoles: ORG_MANAGEMENT_ROLES });
  if (!accessContext) return;
  const style = await resolveStyleByIdForAccess({
    organization: accessContext.organization,
    styleId: String(req.params.styleId || "").trim(),
    ownerOrgId: parseStyleOwnerOrgIdQuery(req.query.ownerOrgId),
  });
  if (!style) return res.status(404).json({ ok: false, error: "style not found" });
  const [versions, assignments, processMirror] = await Promise.all([
    prisma.styleProcessVersion.findMany({ where: { orgId: accessContext.organization.id, styleId: style.id }, orderBy: { versionNumber: "asc" } }),
    prisma.assignmentPlan.findMany({
      where: { orgId: accessContext.organization.id, styleId: style.id },
      select: { id: true, externalId: true, assignmentQuantity: true, factoryId: true, workOrderId: true, isCompleted: true, styleProcessVersionId: true, assignmentCtSnapshot: true, assignmentStSnapshot: true, createdAt: true,
        workOrder: { select: { orderNumber: true } }, workRecords: { select: { id: true } } },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    }),
    loadStyleProcessMirrorMapForStyleIds([style.id], {
      processOrgId: accessContext.organization.id,
    }),
  ]);
  const protectedAssignments = await annotateProcessVersionProtection(prisma, accessContext.organization.id, assignments,
    (db, plans) => buildAssignmentPlanProgressRows(accessContext.organization.id, plans.map(plan => plan.externalId), { db }));
  const invalidReferencePlanIds = await invalidAssignmentProcessRefIds(prisma, accessContext.organization.id, assignments.map(plan => ({ ...plan, styleId: style.id })));
  const liveProcesses = normalizeStyleProcesses(processMirror.get(style.id) ?? []);
  const latestVersion = versions[versions.length - 1];
  const versionById = new Map(versions.map((version) => [version.id, version]));
  const hasUnconfirmedChanges = latestVersion
    ? processVersionSignature(normalizeStyleProcesses(latestVersion.processSnapshot)) !==
      processVersionSignature(liveProcesses)
    : liveProcesses.length > 0;
  res.json({
    versions: versions.map((version) => ({ ...version, name: `Ver.${version.versionNumber} · ${version.confirmedDate}`, processCount: ensureArray(version.processSnapshot).length })),
    assignments: protectedAssignments.map((plan) => ({ assignmentPlanId: plan.id, externalId: plan.externalId, isVersionLocked: plan.isVersionLocked, versionLockReason: plan.versionLockReason,
      orderNo: plan.workOrder?.orderNumber ?? "", assignmentQuantity: plan.assignmentQuantity ?? 0,
      assignedAt: plan.createdAt, workRecordCount: plan.workRecords.length, versionId: plan.styleProcessVersionId,
      needsSnapshotRefresh: invalidReferencePlanIds.has(plan.id) || !assignmentCtSnapshotMatchesProcessVersion(
        plan,
        versionById.get(plan.styleProcessVersionId ?? -1)
      ) })),
    hasUnconfirmedChanges,
  });
});

app.post("/styles/:styleId/process-versions/confirm", async (req, res) => {
  const accessContext = await requireOrgRole(req, res, { allowedRoles: ORG_MANAGEMENT_ROLES });
  if (!accessContext) return;
  const { organization, employee } = accessContext;
  const style = await resolveStyleByIdForAccess({
    organization,
    styleId: String(req.params.styleId || "").trim(),
    ownerOrgId: parseStyleOwnerOrgIdQuery(req.query.ownerOrgId),
  });
  if (!style) return res.status(404).json({ ok: false, error: "style not found" });
  const version = await retryEditTransaction(prisma, tx => confirmSavedStyleProcessVersion(tx, organization.id, style.id,
    resolveOptionalString(employee?.email ?? getRequesterEmail(req), "SYSTEM") || "SYSTEM"));
  if (!version) return res.status(409).json({ ok: false, error: "style has no processes to confirm" });
  res.json({ ...version, name: `Ver.${version.versionNumber} · ${version.confirmedDate}` });
});

app.put("/styles/:styleId/process-version-boundaries", async (req, res) => {
  const accessContext = await requireOrgRole(req, res, { allowedRoles: ORG_MANAGEMENT_ROLES });
  if (!accessContext) return;
  const { organization, employee } = accessContext;
  const style = await resolveStyleByIdForAccess({ organization, styleId: String(req.params.styleId || "").trim(), ownerOrgId: parseStyleOwnerOrgIdQuery(req.query.ownerOrgId) });
  if (!style) return res.status(404).json({ ok: false, error: "style not found" });
  await prisma.$transaction(async (tx) => {
  await tx.$queryRawUnsafe('SELECT id FROM "WorkOrder" WHERE id IN (SELECT "workOrderId" FROM "AssignmentPlan" WHERE "orgId"=$1 AND "styleId"=$2) ORDER BY id FOR UPDATE', organization.id, style.id);
  await tx.$queryRawUnsafe('SELECT id FROM "Style" WHERE id=$1 AND "orgId"=$2 FOR NO KEY UPDATE', style.id, organization.id);
  await tx.$queryRawUnsafe('SELECT id FROM "AssignmentPlan" WHERE "orgId"=$1 AND "styleId"=$2 ORDER BY id FOR UPDATE', organization.id, style.id);
  await tx.$queryRawUnsafe('SELECT id FROM "WorkRecord" WHERE "orgId"=$1 AND "assignmentPlanId" IN (SELECT id FROM "AssignmentPlan" WHERE "orgId"=$1 AND "styleId"=$2) ORDER BY id FOR UPDATE', organization.id, style.id);
  await tx.$queryRawUnsafe('SELECT id FROM "OutsourcedWorkRecord" WHERE "orgId"=$1 AND "assignmentPlanId" IN (SELECT id FROM "AssignmentPlan" WHERE "orgId"=$1 AND "styleId"=$2) ORDER BY id FOR UPDATE', organization.id, style.id);
  await ensureInitialStyleProcessVersion({ orgId: organization.id, styleId: style.id, db: tx });
  const [versions, rawPlans] = await Promise.all([
    tx.styleProcessVersion.findMany({ where: { orgId: organization.id, styleId: style.id }, orderBy: { versionNumber: "asc" } }),
    tx.assignmentPlan.findMany({ where: { orgId: organization.id, styleId: style.id }, select: { id: true, externalId: true, workOrderId: true, assignmentQuantity: true, factoryId: true, styleProcessVersionId: true, assignmentCtSnapshot: true, assignmentStSnapshot: true, isCompleted: true, productionCompletedAt: true, completedAt: true, closedAt: true, workRecords: { select: { id: true } } }, orderBy: [{ createdAt: "asc" }, { id: "asc" }] }),
  ]);
  // No pre-check against the CURRENT (pre-rebuild) state here: this endpoint
  // is the intended repair path for exactly the assignments its own
  // needsSnapshotRefresh warning flags (a plan whose applicable version, per
  // the just-saved boundaries, differs from what its stored snapshot
  // reflects - e.g. an old assignment made before a style's processes were
  // split into MALE_ONLY/FEMALE_ONLY variants). Rejecting the whole save
  // whenever any existing plan is already flagged would make this endpoint
  // unable to ever fix the thing it exists to fix. Each plan's rebuilt
  // result is validated below instead (hasValidAssignmentProcessRefs on the
  // freshly-built snapshot), which is the state that actually matters.
  const plans = await annotateProcessVersionProtection(tx, organization.id,
    await annotateAssignmentPlanRowsWithPayrollLocks(organization.id, rawPlans, tx),
    (db, rows) => buildAssignmentPlanProgressRows(organization.id, rows.map(row => row.externalId), { db }));
  const starts = new Map<number | null, number | null>(ensureArray(req.body?.boundaries).map((row) => [toPositiveIntOrNull(row?.versionId), toPositiveIntOrNull(row?.startAssignmentPlanId)]));
  const firstVersion = versions[0];
  if (!firstVersion) throw createHttpError(409, "style has no confirmed process version");
  const firstPlan = plans[0];
  const planIndex = new Map(plans.map((plan, index) => [plan.id, index]));
  const boundaries = versions.map((version) => ({ version, index: planIndex.get(starts.get(version.id) ?? -1) })).filter((row) => row.index !== undefined) as any[];
  // Historically Ver.1 was hard-required to own the oldest assignment. That
  // blocked the legitimate case of retroactively applying a LATER version
  // (e.g. one that adds MALE_ONLY/FEMALE_ONLY process scoping) all the way
  // back to the oldest assignment - the client can no longer include Ver.1 in
  // the payload at all once it has been fully superseded, so the requirement
  // is generalized to "whichever version boundary is earliest must be the
  // oldest assignment" rather than requiring that version to specifically be
  // Ver.1.
  if (firstPlan !== undefined) {
    if (boundaries.length === 0) {
      throw createHttpError(409, "at least one process version boundary must be set");
    }
    const earliestIndex = Math.min(...boundaries.map((row) => row.index));
    if (earliestIndex !== 0) {
      throw createHttpError(400, "the earliest-applied version must start at the oldest assignment");
    }
  }
  const hasInvalidBoundaryOrder = boundaries.some((row, index) => {
    const previous = boundaries[index - 1];
    return previous !== undefined && row.index <= previous.index;
  });
  if (hasInvalidBoundaryOrder) {
    throw createHttpError(400, "version boundaries must follow version order");
  }
  const resolveBoundaryForPlanIndex = (index: number) =>
    [...boundaries].reverse().find((row) => row.index <= index) ?? null;
  // Same "only fetch gender quantities for styles/versions that actually have a
  // MALE_ONLY/FEMALE_ONLY process" fast path as the other ST/CT recalculation
  // sites (AGENTS.md 2026-08-19) - resolved per plan since each plan can belong
  // to a different order with its own male/female split for this style.
  const workOrderIdsForGenderQuantities = Array.from(
    new Set(
      plans
        .map((plan, index) => {
          const boundary = resolveBoundaryForPlanIndex(index);
          if (!boundary) return null;
          const versionProcesses = normalizeStyleProcesses(boundary.version.processSnapshot);
          const needsGenderQuantities = versionProcesses.some(
            (process: any) => normalizeProcessGenderScope(process?.genderScope) !== "UNISEX"
          );
          return needsGenderQuantities ? toPositiveIntOrNull(plan.workOrderId) : null;
        })
        .filter((id): id is number => id !== null)
    )
  );
  const styleGenderQuantityMap =
    workOrderIdsForGenderQuantities.length > 0
      ? await loadStyleGenderQuantityMapForWorkOrderIds(workOrderIdsForGenderQuantities, tx)
      : new Map<string, StyleProcessGenderQuantities>();
  const updatedAt = new Date().toISOString();
  const updatedBy = resolveOptionalString(employee?.email ?? getRequesterEmail(req), "SYSTEM") ?? "SYSTEM";
  const updates = plans.flatMap((plan, index) => {
    const boundary = resolveBoundaryForPlanIndex(index);
    if (!boundary) throw createHttpError(400, `assignment ${plan.id} has no process version`);
    const version = boundary.version;
    const snapshotVersionId = toPositiveIntOrNull(
      (plan.assignmentCtSnapshot as any)?.styleProcessVersionId
    );
    if (
      plan.styleProcessVersionId === version.id &&
      snapshotVersionId === version.id &&
      assignmentCtSnapshotMatchesProcessVersion(plan, version)
    ) return [];
    // Completed assignments and assignments whose completion month is
    // already payroll-locked are read-only, the same as everywhere else in
    // the app (AGENTS.md "완료된 assignment는 읽기 전용이다" /
    // "payroll-locked assignment는 ... 변경할 수 없다"). A boundary change
    // that would move one of these to a different version is left flagged
    // (needsSnapshotRefresh keeps showing it) rather than silently rewritten
    // or silently blocking every OTHER assignment in this same save.
    if (plan.isVersionLocked) return [];
    const versionProcesses = normalizeStyleProcesses(version.processSnapshot);
    const needsGenderQuantities = versionProcesses.some(
      (process: any) => normalizeProcessGenderScope(process?.genderScope) !== "UNISEX"
    );
    const workOrderId = toPositiveIntOrNull(plan.workOrderId);
    const genderQuantities = needsGenderQuantities
      ? styleGenderQuantityMap.get(`${workOrderId}:${style.id}`) ?? null
      : null;
    if (needsGenderQuantities && !genderQuantities) {
      throw createHttpError(
        409,
        `assignment ${plan.id}: style ${style.id} has a male-only/female-only process but no order line quantity could be resolved for it`
      );
    }
    if (findStyleProcessGenderScopeAmbiguity(versionProcesses, genderQuantities)) {
      throw createHttpError(
        409,
        `assignment ${plan.id}: style ${style.id} has a male-only/female-only process but its order lines include ${genderQuantities?.unspecified} unit(s) without an explicit gender - specify M/W gender for every order line of this style`
      );
    }
    // No hasValidAssignmentProcessRefs(plan) gate here: that would reject
    // exactly the plans this rebuild exists to fix (needsSnapshotRefresh is
    // driven by the SAME kind of internal mismatch). buildEditableAssignmentCtSnapshotFromLiveStyle
    // is already safe against a broken/mismatched existingSnapshot - it
    // iterates the live/version process list (versionProcesses) and only
    // optionally carries forward a manual CT value from the old snapshot when
    // a process happens to match by id/code; anything in the old snapshot
    // that doesn't match is simply never read, not merged in.
    const withVersionProcesses = { id: style.id, code: style.code, name: style.name, processes: versionProcesses };
    const refreshed = buildEditableAssignmentCtSnapshotFromLiveStyle({ assignment: plan, card: { quantity: plan.assignmentQuantity }, style: withVersionProcesses, existingSnapshot: plan.assignmentCtSnapshot, updatedAt, updatedBy, genderQuantities });
    if (!refreshed.readiness.ready || !refreshed.assignment.assignmentCtSnapshot) throw createHttpError(409, `assignment ${plan.id}: ${refreshed.readiness.reason || "snapshot not ready"}`);
    const ct = normalizeAssignmentCtSnapshot({ ...refreshed.assignment.assignmentCtSnapshot, styleProcessVersionId: version.id, revision: version.versionNumber, effectiveFrom: version.confirmedDate });
    const stProcesses = versionProcesses.map((process: any) => {
      const applicableQuantity = genderQuantities
        ? resolveStyleProcessRowApplicableQuantity(process, genderQuantities)
        : Math.max(0, Number(plan.assignmentQuantity) || 0);
      return {
        styleProcessId: toPositiveIntOrNull(process?.styleProcessId ?? process?.id),
        processCode: process?.code ?? process?.processCode,
        processName: process?.name ?? process?.processName,
        productionStage: process?.productionStage ?? "SEWING",
        genderScope: normalizeProcessGenderScope(process?.genderScope),
        applicableQuantity,
        stSeconds: resolveStyleProcessVersionStPerPieceSeconds(process, Math.max(1, Number(plan.assignmentQuantity) || 1)),
      };
    });
    if (stProcesses.some((process) => !process.styleProcessId || !process.stSeconds)) throw createHttpError(409, `assignment ${plan.id}: ST is missing for a process`);
    const assignmentStTotalSeconds = stProcesses.reduce(
      (sum, process) => sum + Number(process.stSeconds) * Number(process.applicableQuantity),
      0
    );
    return [tx.assignmentPlan.update({ where: { id: plan.id }, data: { styleProcessVersionId: version.id, assignmentCtSnapshot: ct as Prisma.InputJsonValue, assignmentCtTotalSeconds: ct?.assignmentCtTotalSeconds ?? null, assignmentStSnapshot: { styleProcessVersionId: version.id, revision: version.versionNumber, confirmedDate: version.confirmedDate, processes: stProcesses } as Prisma.InputJsonValue, assignmentStTotalSeconds, updatedByEmployeeId: employee?.id ?? null } })];
  });
  await Promise.all(updates);
  }, { timeout: 60000 });
  res.json({ ok: true });
});

const deleteUnusedStyle = async (db: any, styleId: number) => {
  return db.$transaction(async (tx: any) => {
    // Serialize deletion with FK writes before inspecting live references.
    await tx.$queryRawUnsafe('SELECT id FROM "Style" WHERE id=$1 FOR UPDATE', styleId);
    const liveStyle = await tx.style.findUnique({ where: { id: styleId }, select: { _count: { select: STYLE_DELETION_COUNTS } } });
    const deletion = styleDeletionState(liveStyle?._count);
    if (!deletion.canDelete) throw createHttpError(409, `STYLE_DELETE_BLOCKED_${deletion.deleteBlockedReason}`);
    // These are editable prices, not issued invoice snapshots.
    await tx.customerSalesPriceList.deleteMany({ where: { styleId } });
    await tx.style.delete({ where: { id: styleId } });
  }, { timeout: 15000 });
};

app.delete("/styles/:styleId", async (req, res) => {
  const accessContext = await requireOrgRole(req, res, {
    allowedRoles: ORG_MANAGEMENT_ROLES,
  });
  if (!accessContext) return;
  const { organization } = accessContext;
  if (!organization) {
    return res.status(404).json({ ok: false, error: "organization not found" });
  }

  const styleId = (req.params.styleId ?? "").trim();
  if (!styleId) {
    return res.status(400).json({ ok: false, error: "styleId is required" });
  }
  const ownerOrgId = parseStyleOwnerOrgIdQuery(req.query.ownerOrgId);

  const existing = await resolveStyleByIdForAccess({
    organization,
    styleId,
    ownerOrgId,
  });
  if (!existing) {
    return res.status(404).json({ ok: false, error: "style not found" });
  }
  if (!canManageStyle(organization, existing)) {
    return res
      .status(403)
      .json({ ok: false, error: "only owner organization can delete style" });
  }

  try {
    await deleteUnusedStyle(prisma, existing.id);
    res.status(204).send();
  } catch (error) {
    if(deletionBlockedCode(error))throw createHttpError(409,"RECORD_DELETE_IN_USE");
    if ((error as any)?.status === 409 || getErrorCode(error) === "P2003") {
      return res.status(409).json({ ok: false, error: (error as any)?.status === 409 ? (error as Error).message : "style has dependent records" });
    }
    // P2025 = Record to delete does not exist.
    if (getErrorCode(error) === "P2025") {
      return res.status(404).json({ ok: false, error: "style not found" });
    }
    res.status(500).json({ ok: false, error: "failed to delete style" });
  }
});

app.post("/styles/import", async (req, res) => {
  const accessContext = await requireOrgRole(req, res, {
    allowedRoles: ORG_MANAGEMENT_ROLES,
  });
  if (!accessContext) return;
  const { organization } = accessContext;
  if (!organization) {
    return res.status(404).json({ ok: false, error: "organization not found" });
  }
  const includeProcesses = isManufacturerOrg(organization);

  const rows = Array.isArray(req.body?.styles) ? req.body.styles : [];
  if (rows.length === 0) {
    return res.status(400).json({ ok: false, error: "styles is required" });
  }

  const normalizedRows = rows
    .map((item: any, rowIndex: number) => ({
      rowIndex,
      raw: item,
      normalized: normalizeStylePayload(item, null, { includeProcesses }),
    }))
    .filter((item: any) => {
      if (!item.normalized?.name) return false;
      if (item.normalized?.customer) return true;
      const customerOrgId = toPositiveIntOrNull(
        item.raw?.customerOrgId ?? item.raw?.buyerOrgId ?? item.raw?.customerId
      );
      return customerOrgId !== null;
    });

  if (normalizedRows.length === 0) {
    return res
      .status(400)
      .json({ ok: false, error: "no valid styles to import" });
  }
  for (const item of normalizedRows) {
    const duplicateProcess = findStyleProcessDuplicateIdentity(
      item.normalized.processes
    );
    if (duplicateProcess) {
      return res.status(400).json({
        ok: false,
        error: createStyleProcessDuplicateError(
          duplicateProcess,
          `styles[${item.rowIndex}].processes`
        ),
      });
    }
  }

  const rowsWithOwner = await Promise.all(
    normalizedRows.map(async (item: any) => {
      const owner = await resolveStyleOwnerForCreateOrThrow({
        organization,
        payload: item.raw ?? item.normalized,
        allowImportName: true,
      });
      return {
        ...item.normalized,
        customer: owner.ownerOrgName || item.normalized.customer,
        ownerOrgId: owner.customerOrgId,
      };
    })
  );

  const seenNameKeys = new Set();
  const seenCodeKeys = new Set();
  for (const item of rowsWithOwner) {
    const nameKey = `${item.ownerOrgId}:${toStyleIdentityKey(null, item.name)}`;
    if (seenNameKeys.has(nameKey)) {
      return res.status(409).json({
        ok: false,
        error: "style name already exists for this customer",
      });
    }
    seenNameKeys.add(nameKey);

    const codeKey = `${item.ownerOrgId}:${toStyleIdentityKey(null, item.code)}`;
    if (seenCodeKeys.has(codeKey)) {
      return res.status(409).json({
        ok: false,
        error: "style code already exists for this customer",
      });
    }
    seenCodeKeys.add(codeKey);
  }

  const uniqueOwnerOrgIds = Array.from(
    new Set(rowsWithOwner.map((item: any) => item.ownerOrgId))
  );
  const uniqueStyleCodes = Array.from(
    new Set(rowsWithOwner.map((item: any) => item.code))
  );
  const existingStyleRows = await prisma.style.findMany({
    where: {
      orgId: organization.id,
      customerOrgId: { in: uniqueOwnerOrgIds },
      code: { in: uniqueStyleCodes },
    },
    select: { id: true, code: true, customerOrgId: true, orgId: true },
  });
  if (existingStyleRows.some(row => row.orgId !== organization.id)) {
    return res.status(409).json({ ok: false, error: "style belongs to another manufacturer" });
  }
  const existingStyleIdByOwnerCode = new Map(
    existingStyleRows.map((row) => [`${row.customerOrgId}:${row.code}`, row.id])
  );

  for (const item of rowsWithOwner) {
    const conflictMessage = await findStyleConflict({
    manufacturerOrgId: organization.id,
      orgId: item.ownerOrgId,
      name: item.name,
      styleCode: item.code,
      excludeStyleId:
        existingStyleIdByOwnerCode.get(`${item.ownerOrgId}:${item.code}`) ??
        null,
    });
    if (conflictMessage) {
      return res.status(409).json({ ok: false, error: conflictMessage });
    }
  }

  await prisma.$transaction(async (tx) => {
    for (const item of rowsWithOwner) {
      const { ownerOrgId, customer: _customer, ...stylePayload } = item;
      const previousStyleId = existingStyleIdByOwnerCode.get(`${ownerOrgId}:${stylePayload.code}`);
      if (includeProcesses && previousStyleId) {
        await tx.$queryRawUnsafe('SELECT id FROM "Style" WHERE id=$1 AND "orgId"=$2 FOR NO KEY UPDATE', previousStyleId, organization.id);
        if (!await tx.styleProcessVersion.findFirst({ where: { orgId: organization.id, styleId: previousStyleId }, select: { id: true } })) await confirmSavedStyleProcessVersion(tx, organization.id, previousStyleId, getRequesterEmail(req) || 'SYSTEM');
      }
      const syncedProcesses = includeProcesses
        ? await syncProcessMasterFromStyleProcesses({
            processes: stylePayload.processes,
            allowImportCodes: true,
            db: tx,
          })
        : stylePayload.processes;
      const syncedDuplicateProcess = includeProcesses
        ? findStyleProcessDuplicateIdentity(syncedProcesses)
        : null;
      if (syncedDuplicateProcess) {
        throw createHttpError(
          400,
          createStyleProcessDuplicateError(
            syncedDuplicateProcess,
            `styles[${stylePayload.code}].processes`
          )
        );
      }

      // Only a genuinely new style needs a time bucket set resolved here --
      // an existing style being re-imported keeps whatever bucket it already
      // has (same "update never touches timeBucketSetVersionId" rule as
      // PUT /styles/:styleId).
      const isNewStyle = !existingStyleIdByOwnerCode.has(`${ownerOrgId}:${stylePayload.code}`);
      const relationshipTimeVersion =
        isNewStyle && includeProcesses
          ? await tx.orgRelationship.findUnique({
              where: {
                manufacturerOrgId_brandOrgId: {
                  manufacturerOrgId: organization.id,
                  brandOrgId: ownerOrgId,
                },
              },
              select: { timeBucketSetVersionId: true },
            })
          : null;
      const timeBucketSetVersionId = isNewStyle
        ? includeProcesses
          ? toPositiveIntOrNull(relationshipTimeVersion?.timeBucketSetVersionId)
          : null
        : null;
      if (isNewStyle && includeProcesses && timeBucketSetVersionId === null) {
        throw createHttpError(409, "relationship time bucket version is missing");
      }

      const upserted = await tx.style.upsert({
        where: {
          customerOrgId_code: {
            customerOrgId: ownerOrgId,
            code: stylePayload.code,
          },
        },
        update: {
          code: stylePayload.code,
          name: stylePayload.name,
          registrationDate: stylePayload.registrationDate,
          designer: stylePayload.designer,
          ...await resolveStyleCategory(tx, organization.id, stylePayload, true),
          season: stylePayload.season,
          imageUrls: stylePayload.imageUrls,
          // Style.processes JSON is no longer written; StyleProcess/StyleProcessStandard
          // (synced below via syncStyleProcessStorageForStyle) are the source of truth.
          processes: Prisma.JsonNull,
          bom: stylePayload.bom,
          bomNotes: stylePayload.bomNotes,
        },
        create: {
          customerOrgId: ownerOrgId,
          orgId: organization.id,
          ...stylePayload,
          ...await resolveStyleCategory(tx, organization.id, stylePayload, true),
          processes: Prisma.JsonNull,
          timeBucketSetVersionId,
          timeBucketSource: "CUSTOMER_DEFAULT",
        },
      });
      if (includeProcesses) {
        await syncStyleProcessStorageForStyle({
          styleId: upserted.id,
          orgId: organization.id,
          processes: syncedProcesses,
          db: tx,
        });
        await confirmSavedStyleProcessVersion(tx, organization.id, upserted.id, getRequesterEmail(req) || 'SYSTEM');
      }
    }
  });

  let imported = await prisma.style.findMany({
    where: { customerOrgId: { in: uniqueOwnerOrgIds }, orgId: organization.id },
    include: {
      organization: { select: { id: true, name: true } },
      customerOrganization: {
        select: { id: true, name: true, nameKo: true, nameVi: true },
      },
      timeBucketSetVersion: {
        include: {
          entries: { orderBy: { bucketQuantity: "asc" } },
        },
      },
    },
    orderBy: { id: "asc" },
  });
  if (includeProcesses && imported.length > 0) {
    imported = applyRelationshipTimeBucketContexts({
      styles: imported,
      contextByStyleId: await loadRelationshipTimeBucketContextByStyleId({
        manufacturerOrgId: organization.id,
        styles: imported,
      }),
    });
  }
  const processMirrorMap = includeProcesses
    ? await ensureStyleProcessStorageForStyles(imported, {
        processOrgId: organization.id,
      })
    : new Map<number, any[]>();

  const syncTargetOrgIds = (
    await Promise.all(uniqueOwnerOrgIds.map((orgId) => resolveStyleSyncTargetOrgIds(orgId)))
  ).flat();
  await rebuildAssignmentCardsForOrgIds(syncTargetOrgIds, {
    refreshExistingAssignmentSnapshots: false,
  });
  res.status(201).json(
    imported.map((style) =>
      toStyleResponse(style, { includeProcesses, processMirrorMap })
    )
  );
});

app.get("/attributes", async (req, res) => {
  const organization = await getOrganizationByQuery(req);
  if (!organization) {
    return res.status(404).json({ ok: false, error: "organization not found" });
  }
  const canManageProcesses = isManufacturerOrg(organization);
  const includeColors =
    !["0", "false"].includes(String(req.query.includeColors ?? "").trim().toLowerCase());
  const includeCategories =
    !["0", "false"].includes(String(req.query.includeCategories ?? "").trim().toLowerCase());
  const includeRoles =
    !["0", "false"].includes(String(req.query.includeRoles ?? "").trim().toLowerCase());
  const includeProcesses =
    canManageProcesses &&
    !["0", "false"].includes(String(req.query.includeProcesses ?? "").trim().toLowerCase());
  const dataOrgId = organization.dataOwnerOrgId ?? organization.id;
  await seedAttributesIfEmpty(dataOrgId, {
    includeColors,
    includeCategories,
    // Keep process master deletion persistent; do not auto-reseed processes on read.
    includeProcesses: false,
  });

  const [colors, categories, roles, processes] = await Promise.all([
    includeColors
      ? prisma.attrColor.findMany({
          orderBy: { id: "asc" },
        })
      : Promise.resolve([]),
    includeCategories
      ? listGlobalCategorySection(dataOrgId)
      : Promise.resolve([]),
    includeRoles
      ? ensureDefaultEmployeeRoles(dataOrgId).then((items) =>
          items.filter((item) => isWorkerEmployeeRoleCode(item.code)).map(toAttrRoleResponse)
        )
      : Promise.resolve([]),
    includeProcesses
      ? prisma.attrProcess.findMany({
          where: { orgId: dataOrgId },
          orderBy: { id: "asc" },
        })
      : Promise.resolve([]),
  ]);

  res.json({
    colors,
    categories,
    roles,
    processes,
    canManageProcesses,
  });
});

app.get("/process-master-options", async (req, res) => {
  const requesterEmail = getRequesterEmail(req);
  if (!requesterEmail) {
    return res.status(401).json({ ok: false, error: "request user email is required" });
  }

  const systemUser = await prisma.systemUser.findUnique({
    where: { email: requesterEmail },
    select: { systemRole: true },
  });
  const isSystemAdmin = systemUser?.systemRole === "SYSTEM_ADMIN";
  if (!isSystemAdmin) {
    const accessContext = await requireOrgRole(req, res, {
      allowedRoles: ORG_MANAGEMENT_ROLES,
      allowSystemAdmin: false,
    });
    if (!accessContext) return;
  }

  await ensureProcessMasterOptionTypeSchemaReady();
  await ensureProcessMasterOptionRelationSchemaReady();
  const rows = await listProcessMasterOptions();
  const relations = await listProcessMasterOptionRelations();
  const usageConflicts = await findProcessMasterDeletionUsageConflicts(rows);
  return res.json(
    buildProcessMasterOptionsResponse(rows, relations, usageConflicts)
  );
});

app.put("/process-master-options", async (req, res, next) => {
  const systemAdmin = await requireSystemAdmin(req, res);
  if (!systemAdmin) return;

  try {
    await ensureProcessMasterOptionTypeSchemaReady();
    await ensureProcessMasterOptionRelationSchemaReady();
    const payload = req.body ?? {};
    const { rows, relations } = await prisma.$transaction(async tx => {
      await tx.$executeRawUnsafe('LOCK TABLE "ProcessMasterOption" IN SHARE ROW EXCLUSIVE MODE');
      const saved = await syncProcessMasterOptions(payload, tx);
      await syncStyleProcessCompositionNamesWithMasterOptions({ processMasterRows: saved, db: tx });
      const relations = await syncProcessMasterRelations({ payload, processMasterRows: saved, db: tx });
      return { rows: saved, relations };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable, timeout: 30000 });
    const usageConflicts = await findProcessMasterDeletionUsageConflicts(rows);

    return res.json(
      buildProcessMasterOptionsResponse(rows, relations, usageConflicts)
    );
  } catch (error) {
    if (isProcessMasterOptionInUseError(error)) {
      const usageCount = Number(error.usageCount || 0);
      const conflicts = Array.isArray(error.conflicts)
        ? error.conflicts.map((item) => ({
            id: toPositiveIntOrNull(item?.id),
            type: normalizeProcessMasterType(item?.type),
            code: normalizeProcessMasterCode(item?.code),
            label: normalizeProcessMasterLabel(item?.label),
            nameKo: normalizeProcessMasterLabel(item?.nameKo),
            nameEn: normalizeProcessMasterLabel(item?.nameEn),
            nameVi: normalizeProcessMasterLabel(item?.nameVi),
            styleProcessCount: Number(item?.styleProcessCount || 0),
            referenceCount: Number(item?.referenceCount || 0),
            sampleStyleProcessIds: ensureArray(item?.sampleStyleProcessIds)
              .map((id) => toPositiveIntOrNull(id))
              .filter((id): id is number => id !== null),
          }))
        : [];

      return res.status(409).json({
        ok: false,
        reason: "PROCESS_MASTER_OPTION_IN_USE",
        usageCount,
        conflicts,
        error: getErrorMessage(
          error,
          "사용 중인 공정 항목은 삭제할 수 없습니다."
        ),
      });
    }
    return next(error);
  }
});

app.post("/attributes/colors", async (req, res) => {
  const systemAdmin = await requireSystemAdmin(req, res);
  if (!systemAdmin) return;

  const { name, nameKo, nameEn, nameVi } = resolveManagedColorNameData(req.body ?? {});
  const code = resolveOptionalString(req.body?.code, null);
  if (!name) {
    return res.status(400).json({ ok: false, error: "name is required" });
  }

  const existingCodes = await prisma.attrColor.findMany({
    select: { code: true },
  });
  const usedCodes = existingCodes.reduce((set: Set<string>, item) => {
    const trackedCode = normalizeManagedAttributeCode(item.code);
    if (trackedCode) {
      set.add(trackedCode);
    }
    return set;
  }, new Set<string>());

  const nextCode = resolveColorAttributeCode({ code, name, usedCodes });
  const created = await prisma.attrColor.create({
    data: {
      code: nextCode,
      name,
      nameKo,
      nameEn,
      nameVi,
    },
  });

  res.status(201).json(created);
});

app.put("/attributes", async (req, res) => {
  const payload = req.body ?? {};
  const includesColors = payload.colors !== undefined;
  const includesCategories = payload.categories !== undefined;
  const includesRoles = payload.roles !== undefined;
  const includesProcesses = payload.processes !== undefined;
  const isProcessOnlyPayload =
    includesProcesses && !includesColors && !includesCategories && !includesRoles;

  let accessContext: Awaited<ReturnType<typeof requireOrgRole>> | null = null;
  if (isProcessOnlyPayload) {
    accessContext = await requireOrgRole(req, res, {
      allowedRoles: ORG_MANAGEMENT_ROLES,
      allowSystemAdmin: true,
    });
    if (!accessContext) return;
  } else {
    const systemAdmin = await requireSystemAdmin(req, res);
    if (!systemAdmin) return;
  }

  const organization =
    accessContext?.organization ??
    (await getOrganizationByQuery(req));
  if (!organization) {
    return res.status(404).json({ ok: false, error: "organization not found" });
  }
  const includeProcesses = isManufacturerOrg(organization);

  if(payload.processes&&!includeProcesses)return res.status(403).json({ok:false,error:'brand organizations cannot manage processes'});
  const response:any={};
  await editTransaction(prisma,async tx=>{
    if(payload.colors)response.colors=await syncGlobalColorSection(payload.colors,tx);
    if(payload.categories)response.categories=await syncGlobalCategorySection(payload.categories,{fallbackOrgId:organization.dataOwnerOrgId??organization.id,db:tx});
    if(payload.roles)response.roles=await syncRoleSection(organization.id,payload.roles,tx);
    if(payload.processes){
      response.processes=await syncSection(tx.attrProcess,organization.id,payload.processes,{resolveNameData:resolveManagedProcessNameData,tx});
      await syncStyleProcessNamesFromMaster({orgId:organization.id,processes:response.processes,db:tx});
    }
  });
  if(payload.colors){
    const organizations=await prisma.organization.findMany({where:{type:{in:['MANUFACTURER','BRAND']}},select:{id:true}});
    await rebuildAssignmentCardsForOrgIds(organizations.map(row=>row.id));
  }

  res.json(response);
});

const readAtSyncStatus = coalesceInFlightRead<Awaited<ReturnType<typeof buildAtSyncStatusForOrg>>>();

app.get("/at-sync/status", async (req, res) => {
  const access = await requireOrgRole(req, res, {
    allowedRoles: ORG_MANAGEMENT_ROLES,
  });
  if (!access) return;

  const mode = String(req.query?.mode ?? "")
    .trim()
    .toLowerCase();
  const explicitTrainingMonthKey = normalizeMonthKey(req.query?.trainingMonthKey);
  const hasTrainingMonthField = req.query?.trainingMonthKey !== undefined;

  if (hasTrainingMonthField && !explicitTrainingMonthKey) {
    return res.status(400).json({
      ok: false,
      error: "trainingMonthKey must be YYYY-MM",
    });
  }

  if (
    mode &&
    mode !== "auto" &&
    mode !== "current" &&
    mode !== "previous"
  ) {
    return res.status(400).json({
      ok: false,
      error: "mode must be one of: auto, current, previous",
    });
  }

  const todayKey = toDateKeyInTimeZone(new Date(), BUSINESS_TIME_ZONE);
  const currentMonthKey = normalizeMonthKey(todayKey.slice(0, 7));
  const previousMonthKey = currentMonthKey ? shiftMonthKey(currentMonthKey, -1) : "";
  const overrideTrainingMonthKey =
    explicitTrainingMonthKey ||
    (mode === "current" ? currentMonthKey : "") ||
    (mode === "previous" ? previousMonthKey : "") ||
    "";
  const loadStatus = () => buildAtSyncStatusForOrg(access.organization.id, {
    trainingMonthKey: overrideTrainingMonthKey,
  });
  // Mutation-triggered refreshes must not join a pre-mutation read.
  const status = req.query.fresh === '1'
    ? await loadStatus()
    : await readAtSyncStatus(`${access.organization.id}:${overrideTrainingMonthKey}`, loadStatus);

  return res.json({
    ok: true,
    orgId: access.organization.id,
    mode: mode || (overrideTrainingMonthKey ? "override" : "auto"),
    runtimeMarker: AT_SYNC_RUNTIME_MARKER,
    displayModelVersion: AT_V2_MODEL_VERSION,
    ...status,
  });
});

app.get('/at-sync/jobs/:jobId', async (req,res) => {
  const access=await requireOrgRole(req,res,{allowedRoles:ORG_MANAGEMENT_ROLES});
  if(!access)return;
  return res.json(await getAtSyncJob(prisma,access.organization.id,req.params.jobId));
});
app.post("/at-sync/run-now", async (req, res) => {
  const access = await requireOrgRole(req, res, {
    allowedRoles: ORG_MANAGEMENT_ROLES,
  });
  if (!access) return;

  const mode = String(req.body?.mode ?? "")
    .trim()
    .toLowerCase();
  const debug = req.body?.debug === true;
  const explicitTrainingMonthKey = normalizeMonthKey(req.body?.trainingMonthKey);
  const hasTrainingMonthField = req.body?.trainingMonthKey !== undefined;

  if (hasTrainingMonthField && !explicitTrainingMonthKey) {
    return res.status(400).json({
      ok: false,
      error: "trainingMonthKey must be YYYY-MM",
    });
  }

  if (
    mode &&
    mode !== "auto" &&
    mode !== "current" &&
    mode !== "previous"
  ) {
    return res.status(400).json({
      ok: false,
      error: "mode must be one of: auto, current, previous",
    });
  }

  const todayKey = toDateKeyInTimeZone(new Date(), BUSINESS_TIME_ZONE);
  const currentMonthKey = normalizeMonthKey(todayKey.slice(0, 7));
  const previousMonthKey = currentMonthKey ? shiftMonthKey(currentMonthKey, -1) : "";

  const overrideTrainingMonthKey =
    explicitTrainingMonthKey ||
    (mode === "current" ? currentMonthKey : "") ||
    (mode === "previous" ? previousMonthKey : "") ||
    "";

  const resolvedTrainingMonthKey = resolveAtSyncTrainingMonthKey({
    trainingMonthKey: overrideTrainingMonthKey,
  });
  if(req.body?.background===true){
    const job=await startAtSyncJob(prisma,access.organization.id,async()=>({
      ...await syncStyleProcessActualTimesFromWorkRecords(access.organization.id,{trainingMonthKey:overrideTrainingMonthKey,debug}),trainingMonthKey:resolvedTrainingMonthKey
    }));
    return res.status(202).json(job);
  }
  await assertNoAtSyncJob(prisma,access.organization.id);
  const startedAt = Date.now();
  const result = await syncStyleProcessActualTimesFromWorkRecords(access.organization.id, {
    trainingMonthKey: overrideTrainingMonthKey,
    debug,
  });

  return res.json({
    ok: true,
    orgId: access.organization.id,
    mode: mode || (overrideTrainingMonthKey ? "override" : "auto"),
    runtimeMarker: AT_SYNC_RUNTIME_MARKER,
    displayModelVersion: AT_V2_MODEL_VERSION,
    trainingMonthKey: resolvedTrainingMonthKey,
    updatedStyles: Number(result?.updatedStyles || 0),
    updatedProcesses: Number(result?.updatedProcesses || 0),
    reason: resolveOptionalString(result?.reason, null) || "done",
    durationMs: Date.now() - startedAt,
    ...(debug && result?.diagnostics ? { diagnostics: result.diagnostics } : {}),
  });
});

// ─── Payroll ───────────────────────────────────────────────────────────────

app.post("/at-sync/reset", async (req, res) => {
  const access = await requireOrgRole(req, res, {
    allowedRoles: ORG_MANAGEMENT_ROLES,
  });
  if (!access) return;
  await assertNoAtSyncJob(prisma,access.organization.id);

  const startedAt = Date.now();
  const result = await resetAtTrainingStateForOrg(access.organization.id);
  const todayKey = toDateKeyInTimeZone(new Date(), BUSINESS_TIME_ZONE);
  const currentMonthKey = normalizeMonthKey(todayKey.slice(0, 7));
  const previousMonthKey = currentMonthKey ? shiftMonthKey(currentMonthKey, -1) : "";
  let status = null;
  let statusRefreshFailed = false;
  try {
    status = await buildAtSyncStatusForOrg(access.organization.id, {
      trainingMonthKey: previousMonthKey,
    });
  } catch (error) {
    statusRefreshFailed = true;
    console.error("[at-sync] reset committed but status refresh failed", {
      orgId: access.organization.id,
      message: getErrorMessage(error, "unknown AT status refresh error"),
    });
  }

  return res.json({
    ok: true,
    orgId: access.organization.id,
    runtimeMarker: AT_SYNC_RUNTIME_MARKER,
    durationMs: Date.now() - startedAt,
    ...result,
    status,
    statusRefreshFailed,
  });
});

app.use(payrollRouter);
app.use(quantitySettlementRouter);
app.use(apiErrorHandler);

const port = Number(process.env.PORT) || 4000;
const host = String(process.env.HOST || "0.0.0.0").trim() || "0.0.0.0";


let workRecordCanonicalSchemaReady = false;
let organizationLocalizationColumnsReady = false;
let workOrderLocalizationColumnsReady = false;
let styleLocalizationColumnsReady = false;

const ensureOrganizationLocalizationColumnsReady = async () => {
  if (organizationLocalizationColumnsReady) return;
  await prisma.$executeRawUnsafe(`
    ALTER TABLE "Organization"
      ADD COLUMN IF NOT EXISTS "nameKo" TEXT
  `);
  await prisma.$executeRawUnsafe(`
    ALTER TABLE "Organization"
      ADD COLUMN IF NOT EXISTS "nameVi" TEXT
  `);
  organizationLocalizationColumnsReady = true;
};

const ensureWorkOrderLocalizationColumnsReady = async () => {
  if (workOrderLocalizationColumnsReady) return;
  await prisma.$executeRawUnsafe(`
    ALTER TABLE "WorkOrder"
      DROP COLUMN IF EXISTS "buyerOrgName",
      DROP COLUMN IF EXISTS "buyerOrgNameKo",
      DROP COLUMN IF EXISTS "buyerOrgNameVi",
      DROP COLUMN IF EXISTS "sellerOrgName",
      DROP COLUMN IF EXISTS "customerName"
  `);
  workOrderLocalizationColumnsReady = true;
};

const ensureStyleLocalizationColumnsReady = async () => {
  if (styleLocalizationColumnsReady) return;
  await prisma.$executeRawUnsafe(`
    ALTER TABLE "Style" DROP CONSTRAINT IF EXISTS "Style_orgId_customer_name_key"
  `);
  await prisma.$executeRawUnsafe(`
    DROP INDEX IF EXISTS "Style_orgId_customer_name_key"
  `);
  await prisma.$executeRawUnsafe(`
    CREATE UNIQUE INDEX IF NOT EXISTS "Style_orgId_name_key"
      ON "Style"("customerOrgId", "name")
  `);
  await prisma.$executeRawUnsafe(`
    ALTER TABLE "Style"
      DROP COLUMN IF EXISTS "customer",
      DROP COLUMN IF EXISTS "customerNameKo",
      DROP COLUMN IF EXISTS "customerNameVi"
  `);
  styleLocalizationColumnsReady = true;
};

type AutoAtSyncSummary = {
  manufacturerCount: number;
  totalUpdatedStyles: number;
  totalUpdatedProcesses: number;
};

type AutoAtSyncExecutionResult = {
  executed: boolean;
  reason: "done" | "already_completed" | "locked_by_other_instance";
  summary: AutoAtSyncSummary;
};

const ensureWorkRecordCanonicalSchemaReady = async () => {
  if (workRecordCanonicalSchemaReady) return;
  await prisma.$executeRawUnsafe(`
    ALTER TABLE "WorkRecord"
      ADD COLUMN IF NOT EXISTS "effectiveCoverageStartDate" TEXT,
      ADD COLUMN IF NOT EXISTS "effectiveCoverageEndDate" TEXT
  `);
  await prisma.$executeRawUnsafe(`
    CREATE INDEX IF NOT EXISTS "WorkRecord_orgId_idx"
      ON "WorkRecord"("orgId")
  `);
  workRecordCanonicalSchemaReady = true;
};


const resolveDatabaseEndpoint = (): string => {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) return "(DATABASE_URL not set)";
  try {
    const parsed = new URL(databaseUrl);
    return `${parsed.hostname}:${parsed.port || "5432"}`;
  } catch {
    return "(invalid DATABASE_URL)";
  }
};

const ensureDatabaseReady = async () => {
  const endpoint = resolveDatabaseEndpoint();
  let lastError: unknown = null;

  for (let attempt = 1; attempt <= STARTUP_DB_MAX_RETRIES; attempt += 1) {
    try {
      await prisma.$connect();
      await prisma.$queryRaw`SELECT 1`;
      return;
    } catch (error) {
      lastError = error;
      const isLastAttempt = attempt >= STARTUP_DB_MAX_RETRIES;
      const message = getErrorMessage(error, "unknown startup DB error");
      if (isLastAttempt) break;
      console.warn(
        `[startup] DB connect attempt ${attempt}/${STARTUP_DB_MAX_RETRIES} failed (${endpoint}): ${message}. Retrying in ${STARTUP_DB_RETRY_DELAY_MS}ms.`
      );
      await wait(STARTUP_DB_RETRY_DELAY_MS);
    }
  }

  throw lastError;
};

const ensureWorkOrderStatusSchemaReady = async () => {
  const enumRows = await prisma.$queryRaw<Array<{ enumlabel: string }>>`
    SELECT enumlabel
    FROM pg_enum e
    JOIN pg_type t ON e.enumtypid = t.oid
    WHERE t.typname = 'WorkOrderStatus'
    ORDER BY enumsortorder
  `;
  const availableStatusCodes = new Set(
    enumRows
      .map((row) => resolveOptionalString(row?.enumlabel, null))
      .filter((value): value is string => Boolean(value))
  );
  supportsWorkOrderEditingStatus = availableStatusCodes.has("EDITING");
  const missingStatusCodes = Array.from(WORK_ORDER_STATUS_CODES).filter(
    (statusCode) =>
      statusCode !== "EDITING" && !availableStatusCodes.has(statusCode)
  );
  if (missingStatusCodes.length > 0) {
    throw new Error(
      `[startup] WorkOrderStatus enum is missing DB values: ${missingStatusCodes.join(
        ", "
      )}. Apply the latest schema sync before starting the API.`
    );
  }
  if (!supportsWorkOrderEditingStatus) {
    console.warn(
      "[startup] WorkOrderStatus enum is missing EDITING. Compatibility mode is enabled (unlocked orders use ORDER_RECEIVED in DB)."
    );
  }

  const defaultRows = await prisma.$queryRaw<Array<{ column_default: string | null }>>`
    SELECT column_default
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'WorkOrder'
      AND column_name = 'status'
  `;
  const statusColumnDefault =
    resolveOptionalString(defaultRows[0]?.column_default, null) ?? "";
  if (!statusColumnDefault.includes("'EDITING'")) {
    if (supportsWorkOrderEditingStatus) {
      // ALTER TYPE ADD VALUE runs in migration_fix.sql but SET DEFAULT cannot
      // follow in the same transaction (PostgreSQL limitation). Apply it here
      // in a separate Prisma call so it runs after the migration commits.
      await prisma.$executeRaw`ALTER TABLE "WorkOrder" ALTER COLUMN "status" SET DEFAULT 'EDITING'::"WorkOrderStatus"`;
      console.log("[startup] WorkOrder.status default set to EDITING.");
    } else {
      console.warn(
        `[startup] WorkOrder.status default is not EDITING (current: ${
          statusColumnDefault || "missing"
        }).`
      );
    }
  }
};

// 2026-08-20: BusinessPartner was merged into Organization (see AGENTS.md).
// migration_fix.sql only adds the OrganizationType enum values and the
// ownerOrgId/isActive columns/FK (DDL only) - it cannot also move data,
// because PostgreSQL forbids using an enum value added by ALTER TYPE ...
// ADD VALUE within the same transaction that added it (this repo already
// hit this once for WorkOrderStatus.EDITING, see
// ensureWorkOrderStatusSchemaReady above). So the actual row migration runs
// here, in its own transaction, after migration_fix.sql has already
// committed. Idempotent: once BusinessPartner is dropped this is a no-op.
const ensureBusinessPartnerMergedIntoOrganization = async () => {
  const tableExistsRows = await prisma.$queryRaw<Array<{ exists: boolean }>>`
    SELECT EXISTS (
      SELECT 1 FROM information_schema.tables
      WHERE table_schema = 'public' AND table_name = 'BusinessPartner'
    ) AS exists
  `;
  if (!tableExistsRows[0]?.exists) return;

  await prisma.$transaction(async (tx) => {
    // Drop the OLD FK (still pointing at BusinessPartner) BEFORE remapping
    // outsourcingPartnerId to new Organization ids below - Organization and
    // BusinessPartner ids come from different sequences, so leaving the old
    // constraint in place makes every remapped UPDATE violate it (23503).
    await tx.$executeRaw`ALTER TABLE "OutsourcedWorkRecord" DROP CONSTRAINT IF EXISTS "OutsourcedWorkRecord_outsourcingPartnerId_fkey"`;

    await tx.$executeRaw`
      INSERT INTO "Organization"
        ("name", "type", "representative", "phone", "isActive", "ownerOrgId",
         "createdAt", "createdBy", "updatedAt", "defaultSizeSetCode")
      SELECT bp."name", bp."type"::text::"OrganizationType", bp."contactName", bp."contactPhone",
             bp."isActive", bp."orgId", bp."createdAt", bp."createdBy", bp."updatedAt",
             'LEGACY_APPAREL'
      FROM "BusinessPartner" bp
      WHERE NOT EXISTS (
        SELECT 1 FROM "Organization" o
        WHERE o."ownerOrgId" = bp."orgId"
          AND o."type" = bp."type"::text::"OrganizationType"
          AND o."name" = bp."name"
      )
    `;

    await tx.$executeRaw`
      UPDATE "OutsourcedWorkRecord" owr
      SET "outsourcingPartnerId" = o."id"
      FROM "BusinessPartner" bp
      JOIN "Organization" o
        ON o."ownerOrgId" = bp."orgId"
        AND o."type" = bp."type"::text::"OrganizationType"
        AND o."name" = bp."name"
      WHERE owr."outsourcingPartnerId" = bp."id"
    `;

    // Old FK already dropped above, before the UPDATE.
    await tx.$executeRawUnsafe(`
      DO $$
      BEGIN
        IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'OutsourcedWorkRecord_outsourcingPartnerId_org_fkey') THEN
          ALTER TABLE "OutsourcedWorkRecord" ADD CONSTRAINT "OutsourcedWorkRecord_outsourcingPartnerId_org_fkey"
            FOREIGN KEY ("outsourcingPartnerId") REFERENCES "Organization"("id") ON DELETE RESTRICT;
        END IF;
      END $$;
    `);

    await tx.$executeRaw`DROP TABLE IF EXISTS "BusinessPartner"`;
    await tx.$executeRaw`DROP TYPE IF EXISTS "BusinessPartnerType"`;
  });

  console.log(
    "[startup] BusinessPartner rows merged into Organization (ownerOrgId-scoped); BusinessPartner table dropped."
  );
};

const ensureProcessMasterOptionTypeSchemaReady = async () => {
  const requiredEnumValues = [
    "LOCATION",
    "TARGET_SPEC",
    "ACTION_SPEC",
  ];

  for (const enumValue of requiredEnumValues) {
    await prisma.$executeRawUnsafe(`
      DO $$
      BEGIN
        IF NOT EXISTS (
          SELECT 1
          FROM pg_enum e
          JOIN pg_type t ON e.enumtypid = t.oid
          WHERE t.typname = 'ProcessMasterOptionType'
            AND e.enumlabel = '${enumValue}'
        ) THEN
          ALTER TYPE "ProcessMasterOptionType" ADD VALUE '${enumValue}';
        END IF;
      END
      $$;
    `);
  }
};

const ensureProcessMasterOptionRelationSchemaReady = async () => {
  await prisma.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS "ProcessMasterOptionRelation" (
      "id" SERIAL PRIMARY KEY,
      "type" TEXT NOT NULL,
      "parentOptionId" INTEGER NOT NULL,
      "childOptionId" INTEGER NOT NULL,
      "createdAt" TIMESTAMP(3) NOT NULL DEFAULT NOW(),
      "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT NOW(),
      CONSTRAINT "ProcessMasterOptionRelation_parentOptionId_fkey"
        FOREIGN KEY ("parentOptionId")
        REFERENCES "ProcessMasterOption"("id")
        ON DELETE CASCADE
        ON UPDATE CASCADE,
      CONSTRAINT "ProcessMasterOptionRelation_childOptionId_fkey"
        FOREIGN KEY ("childOptionId")
        REFERENCES "ProcessMasterOption"("id")
        ON DELETE CASCADE
        ON UPDATE CASCADE
    );
  `);

  await prisma.$executeRawUnsafe(`
    CREATE UNIQUE INDEX IF NOT EXISTS "ProcessMasterOptionRelation_type_parent_child_key"
      ON "ProcessMasterOptionRelation" ("type", "parentOptionId", "childOptionId");
  `);
  await prisma.$executeRawUnsafe(`
    CREATE INDEX IF NOT EXISTS "ProcessMasterOptionRelation_parentOptionId_idx"
      ON "ProcessMasterOptionRelation" ("parentOptionId");
  `);
  await prisma.$executeRawUnsafe(`
    CREATE INDEX IF NOT EXISTS "ProcessMasterOptionRelation_childOptionId_idx"
      ON "ProcessMasterOptionRelation" ("childOptionId");
  `);

  const allowedTypesSql = PROCESS_MASTER_RELATION_TYPE_KEYS.map(
    (type) => `'${type}'`
  ).join(", ");
  await prisma.$executeRawUnsafe(`
    DELETE FROM "ProcessMasterOptionRelation"
    WHERE "type" NOT IN (${allowedTypesSql});
  `);
};

type StartupLifecycleState = "booting" | "ready" | "error" | "draining";

const AJ1867_UNASSIGNED_CARD_REFRESH_KEY =
  "maintenance.unassigned-card-refresh.AJ1867.2026-08-05-v1";

const refreshAj1867UnassignedCardOnce = async () => {
  await ensureSystemSettingStorageReady();
  const completed = await prisma.systemSetting.findUnique({
    where: { key: AJ1867_UNASSIGNED_CARD_REFRESH_KEY },
    select: { key: true },
  });
  if (completed) return;

  const styles = await prisma.style.findMany({
    where: { OR: [{ code: "AJ1867" }, { name: "AJ1867" }] },
    select: { id: true, customerOrgId: true },
  });
  const brandOrgIds = Array.from(new Set(styles.map((style) => style.customerOrgId)));
  const manufacturerOrgIds = brandOrgIds.length
    ? (
        await prisma.orgRelationship.findMany({
          where: { brandOrgId: { in: brandOrgIds } },
          select: { manufacturerOrgId: true },
        })
      ).map((relationship) => relationship.manufacturerOrgId)
    : [];

  await rebuildAssignmentCardsForOrgIds(manufacturerOrgIds, {
    refreshExistingAssignmentSnapshots: false,
  });
  await prisma.systemSetting.create({
    data: {
      key: AJ1867_UNASSIGNED_CARD_REFRESH_KEY,
      value: {
        styleIds: styles.map((style) => style.id),
        manufacturerOrgIds,
        refreshedAt: new Date().toISOString(),
      },
      updatedBy: "SYSTEM:AJ1867_UNASSIGNED_CARD_REFRESH",
    },
  });
  console.log("[startup] AJ1867 unassigned card PT/ST refresh completed.");
};

let startupLifecycleState: StartupLifecycleState = "booting";

// Explicit operator/deploy entrypoint. Normal API startup never calls this.
export const runDatabaseMaintenance = async (mode: "verify" | "prepare" | "legacy" | "historical-cards") => {
  try {
    await ensureDatabaseReady();
    if (mode === "verify") {
      await ensureRuntimeSchemaReady();
      return;
    }
    if (mode === "legacy") {
      await ensureBusinessPartnerMergedIntoOrganization();
      return;
    }
    if (mode === "historical-cards") {
      await refreshAj1867UnassignedCardOnce();
      return;
    }
    await ensureOrganizationLocalizationColumnsReady();
    await ensureWorkOrderLocalizationColumnsReady();
    await ensureStyleLocalizationColumnsReady();
    await ensureWorkRecordCanonicalSchemaReady();
    await ensureWorkOrderStatusSchemaReady();
    await ensureProcessMasterOptionTypeSchemaReady();
    await ensureProcessMasterOptionRelationSchemaReady();
    await ensureHardcodedSystemAdmin();
    await ensureRuntimeSchemaReady();
  } finally {
    await prisma.$disconnect();
  }
};

const startServer = async () => {
  await ensureDatabaseReady();
  await ensureRuntimeSchemaReady();
  await refreshScheduledDepartures();
  const stopDepartures = scheduleDepartureRollover(refreshScheduledDepartures);
  await refreshPayrollRelocks();
  const stopRelocks = scheduleDepartureRollover(refreshPayrollRelocks);
  const stopProgress = startAssignmentProgressRetry(prisma, (orgId, assignmentPlanIds) => persistAssignmentPlanProgressSnapshot({orgId,assignmentPlanIds}));
  const stopEvidence = startExpenseEvidencePublication(prisma);
  const stopFeedback = startFeedbackAutomation(prisma,{canAccess:hasRoleAccessPolicyFeature,industryFeatures:companyIndustryMenuFeatures});
  const rates = loadReferenceExchangeRates(prisma).then(value=>console.info('[exchange-rates] Ready',value.source,value.date,value.stale?'cached':'current')).catch(()=>console.warn('[exchange-rates] Initial lookup unavailable; requests will retry.'));
  startupLifecycleState = "ready";
  const server = app.listen(port, host, () => {
    console.log(`API running on http://${host}:${port}`);
  });
  installShutdown(server, async () => {
    startupLifecycleState = "draining";
    const results = await Promise.allSettled([
      workspaceEvents.close(), stopProgress(), stopEvidence(), stopFeedback(),
      stopDepartures(), stopRelocks(), rates,
    ]);
    if (results.some(result => result.status === "rejected")) throw Error("Background drain failed");
  }, () => prisma.$disconnect());
};

if (process.env.BARO_SKIP_API_START !== "1") {
  startServer().catch((error) => {
    console.error("failed to start API server", error);
    process.exit(1);
  });
}
