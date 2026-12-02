import { Prisma } from '@prisma/client';
import { ensureArray, resolveOptionalString, toPositiveIntOrNull } from '../utils/common';
import { parseDateKeyParts } from '../utils/atTrainingMonthKey';
import { prisma } from '../db';
import { snapshotProcessIds } from '../utils/assignmentSnapshotIntegrity';

export const roundToScale = (value: number, digits = 2): number => {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
};


export const toOptionalSeconds = (value: any) => {
  if (value === "" || value === null || value === undefined) return null;
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return null;
  return parsed < 0 ? 0 : roundToScale(parsed, 4);
};


export const toOptionalProcessSeconds = (value: any) => {
  const parsed = toOptionalSeconds(value);
  if (parsed === null) return null;
  if (parsed <= 0) return 0;
  return Math.max(0, Math.round(parsed));
};


export const normalizeProcessCodeKey = (value: any) =>
  String(value ?? "")
    .trim()
    .toUpperCase();



export const collectPositiveIntSet = (...values: any[]) =>
  Array.from(
    new Set(
      values
        .map((value) => toPositiveIntOrNull(value))
        .filter((value): value is number => value !== null)
    )
  );


const PROCESS_GENDER_SCOPES = ["UNISEX", "MALE_ONLY", "FEMALE_ONLY"] as const;

type ProcessGenderScopeValue = (typeof PROCESS_GENDER_SCOPES)[number];

export const normalizeProcessGenderScope = (value: any): ProcessGenderScopeValue => {
  const normalized = String(value ?? "").trim().toUpperCase();
  return PROCESS_GENDER_SCOPES.includes(normalized as ProcessGenderScopeValue)
    ? (normalized as ProcessGenderScopeValue)
    : "UNISEX";
};


export const normalizeDateKey = (value: any) => {
  if (typeof value !== "string") return "";
  const trimmed = value.trim();
  return /^\d{4}-\d{2}-\d{2}$/.test(trimmed) ? trimmed : "";
};

export const normalizeMonthKey = (value: any) => {
  if (typeof value !== "string") return "";
  const trimmed = value.trim();
  return /^\d{4}-\d{2}$/.test(trimmed) ? trimmed : "";
};

export const BUSINESS_TIME_ZONE = resolveOptionalString(process.env.BUSINESS_TIME_ZONE, "Asia/Seoul") || "Asia/Seoul";

export const toDateKeyInTimeZone = (input: any, timeZone = BUSINESS_TIME_ZONE) => {
  if (input === null || input === undefined) return "";
  if (typeof input === "string" && input.trim() === "") return "";
  const date = input instanceof Date ? input : new Date(input);
  if (Number.isNaN(date.getTime())) return "";
  try {
    const parts = new Intl.DateTimeFormat("en-US", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).formatToParts(date);
    const year = parts.find((part) => part.type === "year")?.value;
    const month = parts.find((part) => part.type === "month")?.value;
    const day = parts.find((part) => part.type === "day")?.value;
    if (!year || !month || !day) return "";
    return `${year}-${month}-${day}`;
  } catch (_error) {
    return date.toISOString().slice(0, 10);
  }
};

export const toSignedInt = (value: any, fallback = 0) => {
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.round(parsed);
};

export const toUtcDateFromDateKeyForAssignmentSchedule = (
  dateKeyInput: any
): Date | null => {
  const dateKey = normalizeDateKey(dateKeyInput);
  const parts = parseDateKeyParts(dateKey);
  if (!parts) return null;
  const utcDate = new Date(Date.UTC(parts.year, parts.month - 1, parts.day));
  if (Number.isNaN(utcDate.getTime())) return null;
  return utcDate;
};

const toDateKeyFromUtcDateForAssignmentSchedule = (date: Date): string =>
  date.toISOString().slice(0, 10);

export const shiftDateKeyByDaysForAssignmentSchedule = (
  dateKeyInput: any,
  days: number
): string | null => {
  const baseDate = toUtcDateFromDateKeyForAssignmentSchedule(dateKeyInput);
  if (!baseDate) return null;
  baseDate.setUTCDate(baseDate.getUTCDate() + Math.trunc(days));
  return toDateKeyFromUtcDateForAssignmentSchedule(baseDate);
};

export const diffDateKeysByDaysForAssignmentSchedule = (
  fromDateKeyInput: any,
  toDateKeyInput: any
): number | null => {
  const fromDate = toUtcDateFromDateKeyForAssignmentSchedule(fromDateKeyInput);
  const toDate = toUtcDateFromDateKeyForAssignmentSchedule(toDateKeyInput);
  if (!fromDate || !toDate) return null;
  return Math.round((toDate.getTime() - fromDate.getTime()) / (24 * 60 * 60 * 1000));
};

export const countDateRangeDaysInclusiveForAssignmentSchedule = (
  startDateKeyInput: any,
  endDateKeyInput: any
): number => {
  const diffDays = diffDateKeysByDaysForAssignmentSchedule(
    startDateKeyInput,
    endDateKeyInput
  );
  if (diffDays == null || diffDays < 0) return 0;
  return diffDays + 1;
};

const resolveAssignmentProducedQuantityFromProcessTotals = ({
  processTotals,
  baselineQuantity: _baselineQuantity,
}: {
  processTotals: number[];
  baselineQuantity: number | null;
}): number => {
  const normalizedTotals = ensureArray(processTotals).map((value) =>
    Math.max(0, Math.round(Number(value) || 0))
  );
  if (normalizedTotals.length === 0) return 0;
  if (normalizedTotals.length === 1) return normalizedTotals[0]!;
  // 완제품 수량은 공정별 누적의 최소값으로 본다.
  return Math.min(...normalizedTotals);
};

export const resolveWorkRecordProcessBucketKeyForAssignmentSchedule = (
  value: any
): string | null => {
  const styleProcessId = toPositiveIntOrNull(value?.styleProcessId);
  if (styleProcessId != null) return `style-process:${styleProcessId}`;
  return null;
};


export function resolveWorkRecordEffectiveCoverageStartDate(
  record: any,
  workLog: any = record?.workLog
): string | null {
  return (
    normalizeDateKey(record?.effectiveCoverageStartDate) ||
    normalizeDateKey(workLog?.coverageStartDate) ||
    null
  );
}


export function resolveWorkRecordEffectiveCoverageEndDate(
  record: any,
  workLog: any = record?.workLog
): string | null {
  return (
    normalizeDateKey(record?.effectiveCoverageEndDate) ||
    normalizeDateKey(workLog?.coverageEndDate) ||
    null
  );
}

export const toOptionalNonNegativeInt = (value: any, fallback: any = null) => {
  if (value === undefined) return fallback;
  if (value === null || value === "") return null;
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.max(0, Math.round(parsed));
};

export const toOptionalFloat = (value: any, fallback: any = null) => {
  if (value === undefined) return fallback;
  if (value === null || value === "") return null;
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return fallback;
  return parsed;
};

export const toOptionalDateValue = (value: any, fallback: any = null) => {
  if (value === undefined) return fallback;
  if (value === null || value === "") return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return fallback;
  return date;
};

export const toIsoDateStringOrNull = (value: any): string | null => {
  const raw = resolveOptionalString(value, null);
  if (!raw) return null;
  const date = new Date(raw);
  if (Number.isNaN(date.getTime())) return null;
  return date.toISOString();
};


const normalizeAssignmentCtSnapshotSchedule = (value: any) => {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return {
    startIndex: toOptionalNonNegativeInt(value?.startIndex, null),
    endIndex: toOptionalNonNegativeInt(value?.endIndex, null),
    startDayOffsetPercent: toOptionalFloat(value?.startDayOffsetPercent, null),
    startDayPercent: toOptionalFloat(value?.startDayPercent, null),
    endDayPercent: toOptionalFloat(value?.endDayPercent, null),
    startDateKey: resolveOptionalString(value?.startDateKey, null),
    endDateKey: resolveOptionalString(value?.endDateKey, null),
  };
};


export const normalizeAssignmentCtSnapshotProcess = (value: any, index = 0) => {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const processKey =
    resolveOptionalString(
      value?.processKey ?? value?.code ?? value?.id,
      null
    );
  const styleProcessId =
    toPositiveIntOrNull(value?.styleProcessId ?? value?.processId);
  const timesPerPiece = Math.max(
    1,
    toOptionalNonNegativeInt(value?.timesPerPiece ?? value?.quantity, 1) ?? 1
  );
  const rawPieceCtSeconds = toOptionalFloat(value?.pieceCtSeconds ?? value?.ctPerPieceSeconds, null);
  const snapshotCtSeconds =
    toOptionalProcessSeconds(value?.snapshotCtSeconds ?? value?.ctSeconds) ??
    rawPieceCtSeconds;
  if (snapshotCtSeconds == null || snapshotCtSeconds <= 0) return null;
  const pieceCtSeconds = toOptionalFloat(rawPieceCtSeconds ?? snapshotCtSeconds, snapshotCtSeconds);
  const processCode = resolveOptionalString(
    value?.processCode ?? value?.code,
    null
  );
  return {
    styleProcessId,
    ...(processKey ? { processKey } : {}),
    processCode,
    name:
      resolveOptionalString(
        value?.name ?? value?.processName ?? value?.label,
        null
      ) ?? `공정 ${index + 1}`,
    nameKo: resolveOptionalString(
      value?.nameKo ?? value?.processNameKo ?? value?.labelKo,
      null
    ),
    nameEn: resolveOptionalString(
      value?.nameEn ?? value?.processNameEn ?? value?.labelEn,
      null
    ),
    nameVi: resolveOptionalString(
      value?.nameVi ?? value?.processNameVi ?? value?.labelVi,
      null
    ),
    timesPerPiece,
    basis: resolveOptionalString(value?.basis, null),
    snapshotCtSeconds,
    pieceCtSeconds,
    applicableQuantity: toOptionalNonNegativeInt(value?.applicableQuantity, null),
  };
};


export const normalizeAssignmentCtSnapshot = (value: any) => {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const processes = ensureArray(value?.processes)
    .map((item, index) => normalizeAssignmentCtSnapshotProcess(item, index))
    .filter((item): item is any => Boolean(item));
  const quantity = toOptionalNonNegativeInt(value?.quantity, null);
  const pieceCtTotalSeconds =
    toOptionalFloat(value?.pieceCtTotalSeconds ?? value?.totalCtPerPieceSeconds, null) ??
    (processes.length > 0
      ? processes.reduce(
          (sum, item) => sum + (Number(item?.pieceCtSeconds) || 0),
          0
        )
      : null);
  const assignmentCtTotalSeconds =
    toOptionalNonNegativeInt(value?.assignmentCtTotalSeconds ?? value?.totalCtSeconds, null) ??
    (quantity != null && pieceCtTotalSeconds != null
      ? Math.max(0, Math.round(pieceCtTotalSeconds * quantity))
      : null);

  return {
    styleProcessVersionId: toPositiveIntOrNull(value?.styleProcessVersionId),
    updatedAt: toIsoDateStringOrNull(value?.updatedAt),
    updatedBy: resolveOptionalString(value?.updatedBy, null),
    quantity,
    schedule: normalizeAssignmentCtSnapshotSchedule(value?.schedule),
    pieceCtTotalSeconds,
    assignmentCtTotalSeconds,
    processes,
    revision: toOptionalNonNegativeInt(value?.revision, null),
    effectiveFrom: normalizeDateKey(value?.effectiveFrom),
    effectiveTo: normalizeDateKey(value?.effectiveTo),
    changeReason: resolveOptionalString(value?.changeReason, null),
  };
};

export const resolveAssignmentCtSnapshotInput = (item: any) =>
  item?.assignmentCtSnapshot ?? item?.ctSnapshot ?? null;

export const resolveNormalizedAssignmentCtSnapshot = (item: any) =>
  normalizeAssignmentCtSnapshot(resolveAssignmentCtSnapshotInput(item));

export const resolveAssignmentQuantity = (item: any): number | null =>
  toOptionalNonNegativeInt(item?.assignmentQuantity ?? item?.quantity, null);

export const resolvePersistedAssignmentPlanStTotalSeconds = (
  item: any
): number | null => {
  const persisted = toOptionalNonNegativeInt(
    item?.assignmentStTotalSeconds,
    null
  );
  if (persisted != null && persisted > 0) return persisted;
  const compatibility = toOptionalNonNegativeInt(item?.stTotalSeconds, null);
  if (compatibility != null && compatibility > 0) return compatibility;
  return persisted ?? compatibility ?? null;
};

export const ASSIGNMENT_PLAN_SELECT_CORE = {
  id: true,
  externalId: true,
  styleId: true,
  styleProcessVersionId: true,
  factoryId: true,

  cardId: true,
  workOrderId: true,
  // orderNo/customer/label/previewUrl dropped in Phase E, and
  // colorId/colorName/color/stripeColor/imageUrl/thumbnailUrl dropped in
  // Phase D - see the comment in toAssignmentPlanResponse.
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
  createdAt: true,
  updatedAt: true,
  // Phase C (AssignmentCard/AssignmentPlan FK+join redesign): the only source
  // of orderNo/customer/label/previewUrl now that Phase E dropped the text
  // columns. workOrderId/styleId/buyerOrgId are enforced present by the
  // startup hasField gate, so these relations are safe on every select
  // attempt including the "legacy" one below.
  workOrder: { select: { id: true, orderNumber: true } },
  style: { select: { id: true, name: true, code: true, imageUrls: true } },
  buyerOrg: { select: { id: true, name: true, nameKo: true, nameVi: true } },
  styleProcessVersion: {
    select: { id: true, versionNumber: true, confirmedDate: true },
  },
} as const;

export const ASSIGNMENT_PLAN_SELECT_WITH_CLOSE = {
  ...ASSIGNMENT_PLAN_SELECT_CORE,
  isCompleted: true,
  finalQuantity: true,
  completedAt: true,
  closedQty: true,
  closedAt: true,
  closedBy: true,
  closeMode: true,
  closeBasis: true,
  completionReason: true,
  completionAdjustmentHistory: true,
  atTrainingExcluded: true,
  atTrainingExclusionReason: true,
} as const;

export const ASSIGNMENT_PLAN_SELECT_WITH_SCHEDULE_REALIZATION = {
  ...ASSIGNMENT_PLAN_SELECT_WITH_CLOSE,
  productionCompletedAt: true,
  actualProducedCompletedAt: true,
  candidateEndDate: true,
  renderEndDate: true,
  forecastCompletedAt: true,
  forecastBasis: true,
  confidence: true,
  scheduleStatus: true,
} as const;

// Legacy fallback: excludes stTotalSeconds/ctTotalSeconds for DB schema drift tolerance
export const ASSIGNMENT_PLAN_SELECT_LEGACY = {
  id: true,
  externalId: true,
  styleId: true,
  factoryId: true,

  cardId: true,
  assignmentQuantity: true,
  originOrderId: true,
  basis: true,
  assignmentCtSnapshot: true,
  startIndex: true,
  endIndex: true,
  startDayOffsetPercent: true,
  startDayPercent: true,
  endDayPercent: true,
  createdAt: true,
  updatedAt: true,
  // See the comment on ASSIGNMENT_PLAN_SELECT_CORE above - orderNo/customer/
  // label/previewUrl only ever come from these relations now, so this
  // "legacy" (schema-drift-tolerant) select needs them just as much.
  workOrder: { select: { id: true, orderNumber: true } },
  style: { select: { id: true, name: true, code: true, imageUrls: true } },
  buyerOrg: { select: { id: true, name: true, nameKo: true, nameVi: true } },
} as const;

export const ASSIGNMENT_PLAN_SELECT_WITH_CLOSE_LEGACY = {
  ...ASSIGNMENT_PLAN_SELECT_LEGACY,
  isCompleted: true,
  finalQuantity: true,
  completedAt: true,
  closedQty: true,
  closedAt: true,
  closedBy: true,
  closeMode: true,
  closeBasis: true,
} as const;

export const isAssignmentPlanMissingColumnError = (error: any): boolean => {
  const code = resolveOptionalString(error?.code, null);
  if (code === "P2022") return true;
  const message = resolveOptionalString(error?.message, String(error || "")) || "";
  return /column/i.test(message) && /does not exist/i.test(message);
};

export const findAssignmentPlansWithSelectFallback = async ({
  where,
  orderBy,
  selectAttempts,
  context,
  db = prisma,
}: {
  where: Prisma.AssignmentPlanWhereInput;
  orderBy: Prisma.AssignmentPlanOrderByWithRelationInput[];
  selectAttempts: ReadonlyArray<Record<string, any>>;
  context: string;
  db?: any;
}): Promise<any[]> => {
  let lastError: any = null;
  for (let index = 0; index < selectAttempts.length; index += 1) {
    const select = selectAttempts[index]!;
    try {
      return await db.assignmentPlan.findMany({
        where,
        orderBy,
        select: select as any,
      });
    } catch (error) {
      lastError = error;
      if (!isAssignmentPlanMissingColumnError(error) || index >= selectAttempts.length - 1) {
        throw error;
      }
      const missingColumn =
        resolveOptionalString((error as any)?.meta?.column, null) || "unknown";
      console.warn(
        `[assignment-plan] ${context}: missing column '${missingColumn}', retrying with legacy select`
      );
    }
  }
  throw lastError;
};


export const resolveAssignmentPlanRequiredProcessGroups = (plan: any): string[][] => {
  const snapshot = resolveNormalizedAssignmentCtSnapshot(plan);
  const processRows = ensureArray(snapshot?.processes);
  if (!snapshotProcessIds(plan?.assignmentCtSnapshot)) return [];

  const groups = processRows
    .map((process) => {
      const candidates: string[] = [];
      const styleProcessId = toPositiveIntOrNull(process?.styleProcessId);
      if (styleProcessId) candidates.push(`style-process:${styleProcessId}`);
      return Array.from(new Set(candidates));
    })
    .filter((group) => group.length > 0);

  return groups;
};


export const loadAssignmentPlanProgressWorkRows = async ({
  orgId,
  plans,
  stateAssignmentsByExternalId,
  context,
  includeDiagnostics = false,
  db = prisma,
}: {
  orgId: number;
  plans: any[];
  stateAssignmentsByExternalId: Map<string, any>;
  context: string;
  includeDiagnostics?: boolean;
  db?: Prisma.TransactionClient;
}) => {
  const normalizedPlans = ensureArray(plans).filter(Boolean);
  const planIds = normalizedPlans
    .map((plan) => toPositiveIntOrNull(plan?.id))
    .filter((planId): planId is number => planId !== null);
  if (planIds.length === 0) return [];

  const [employeeRows, outsourcedRows]: [any[], any[]] = await Promise.all([
    db.workRecord.findMany({
      where: {
        orgId,
        assignmentPlanId: { in: planIds },
      },
      select: {
        id: true,
        workLogId: true,
        assignmentPlanId: true,
        workerId: true,
        styleId: true,
        styleProcessId: true,
        worker: { select: { name: true } },
        styleProcess: {
          select: { id: true, styleId: true, processCode: true, processName: true },
        },
        ...(includeDiagnostics
          ? {
              style: {
                select: { id: true, code: true, name: true },
              },
              ctSeconds: true,
            }
          : {}),
        quantity: true,
        effectiveCoverageStartDate: true,
        effectiveCoverageEndDate: true,
        workLog: {
          select: {
            coverageStartDate: true,
            coverageEndDate: true,
            entryMode: true,
            displayDate: true,
          },
        },
      } as any,
    }).then((rows) => rows.map((row) => ({ ...row, isOutsourced: false, outsourceVendorName: null }))),

  // Outsourced production advances progress/completion the same as employee
  // production (Σ both tables per assignmentPlanId+styleProcessId), but has
  // no workerId/ctSeconds/effectiveCoverage at all - see OutsourcedWorkRecord.
    db.outsourcedWorkRecord.findMany({
      where: {
        orgId,
        assignmentPlanId: { in: planIds },
      },
      select: {
        id: true,
        workLogId: true,
        assignmentPlanId: true,
        outsourceVendorName: true,
        outsourcingPartnerId: true,
        outsourcingPartner: { select: { name: true } },
        styleId: true,
        styleProcessId: true,
        styleProcess: {
          select: { id: true, styleId: true, processCode: true, processName: true },
        },
        ...(includeDiagnostics
          ? {
              style: {
                select: { id: true, code: true, name: true },
              },
            }
          : {}),
        quantity: true,
        workLog: {
          select: {
            coverageStartDate: true,
            coverageEndDate: true,
            entryMode: true,
            displayDate: true,
          },
        },
      } as any,
    }).then((rows) => rows.map((row) => ({
      ...row,
      workerId: null,
      worker: null,
      isOutsourced: true,
      ctSeconds: 0,
      effectiveCoverageStartDate: null,
      effectiveCoverageEndDate: null,
    }))),
  ]);

  const planStyleIdByPlanId = new Map<number, number>();
  normalizedPlans.forEach((plan) => {
    const planId = toPositiveIntOrNull(plan?.id);
    const styleId = toPositiveIntOrNull(plan?.styleId ?? plan?.style?.id);
    if (planId !== null && styleId !== null) planStyleIdByPlanId.set(planId, styleId);
  });
  const allRows = [...employeeRows, ...outsourcedRows];
  const mismatchedRows: any[] = [];
  const validRows = allRows.filter((row) => {
    const planId = toPositiveIntOrNull(row?.assignmentPlanId);
    const planStyleId = planId !== null ? planStyleIdByPlanId.get(planId) ?? null : null;
    const recordStyleId = toPositiveIntOrNull(row?.styleId);
    const processStyleId = toPositiveIntOrNull(row?.styleProcess?.styleId);
    const isMismatch =
      planStyleId !== null &&
      (recordStyleId !== planStyleId || processStyleId !== planStyleId);
    if (isMismatch) mismatchedRows.push(row);
    return !isMismatch;
  });
  if (mismatchedRows.length > 0) {
    console.warn(
      `[${context}] orgId=${orgId} excluded ${mismatchedRows.length} work records whose style does not match their assignment plan`,
      JSON.stringify(
        mismatchedRows.slice(0, 10).map((row) => ({
          recordKind: row?.isOutsourced === true ? "OUTSOURCING" : "EMPLOYEE",
          workRecordId: row?.id ?? null,
          workLogId: row?.workLogId ?? null,
          assignmentPlanId: row?.assignmentPlanId ?? null,
          assignmentPlanStyleId:
            planStyleIdByPlanId.get(toPositiveIntOrNull(row?.assignmentPlanId) ?? -1) ?? null,
          workRecordStyleId: row?.styleId ?? null,
          styleProcessId: row?.styleProcessId ?? null,
          styleProcessStyleId: row?.styleProcess?.styleId ?? null,
        }))
      )
    );
  }
  void stateAssignmentsByExternalId;
  return validRows;
};


// A gender-restricted (MALE_ONLY/FEMALE_ONLY) process's own completion target is
// its applicableQuantity, not the assignment's full blended quantity - e.g. a
// 500-piece assignment (300 male / 200 female) with a MALE_ONLY process is
// "done" for that process at 300, not 500. resolveAssignmentPlanRequiredProcessGroups
// only returns process-key groups (no quantity); this pairs each key with the
// quantity IT needs to reach, sourced from the same assignmentCtSnapshot
// applicableQuantity written by buildEditableAssignmentCtSnapshotFromLiveStyle.
export const resolveAssignmentPlanRequiredProcessApplicableQuantities = (
  plan: any
): Map<string, number> => {
  const map = new Map<string, number>();
  const snapshot = resolveNormalizedAssignmentCtSnapshot(plan);
  const plannedQuantity = toOptionalNonNegativeInt(resolveAssignmentQuantity(plan), null);
  ensureArray(snapshot?.processes).forEach((process: any) => {
    const styleProcessId = toPositiveIntOrNull(process?.styleProcessId);
    if (styleProcessId === null) return;
    const applicableQuantity =
      toOptionalNonNegativeInt(process?.applicableQuantity, null) ?? plannedQuantity;
    if (applicableQuantity === null) return;
    map.set(`style-process:${styleProcessId}`, applicableQuantity);
  });
  return map;
};


// "totalExpected" is the denominator for operationalProgressRatio (Σ recorded /
// totalExpected) - it must be the sum of each REQUIRED process's own target
// (applicableQuantity: the male/female sub-quantity for a gender-restricted
// process, full plannedQuantity for UNISEX), not plannedQuantity * processCount
// uniformly. Using the uniform formula overstates the denominator whenever any
// process is gender-restricted (it credits every process with the full blended
// quantity), which permanently caps progress below 100% even once every
// process has reached its own correct target. Falls back to the old uniform
// formula when there is no usable per-process breakdown (e.g. no gender-
// restricted processes at all, or the snapshot has no styleProcessId per
// process) - mathematically identical to before in that case.
export const resolveTotalExpectedQuantityForRequiredProcesses = ({
  requiredProcessGroups,
  applicableQuantityByKey,
  plannedQuantity,
  processCount,
}: {
  requiredProcessGroups: string[][];
  applicableQuantityByKey: Map<string, number>;
  plannedQuantity: number | null;
  processCount: number | null;
}): number | null => {
  const normalizedGroups = ensureArray(requiredProcessGroups).filter(
    (group): group is string[] => Array.isArray(group) && group.length > 0
  );
  if (normalizedGroups.length > 0 && applicableQuantityByKey.size > 0) {
    const total = normalizedGroups.reduce((sum, group) => {
      const applicable = group
        .map((key) => applicableQuantityByKey.get(key))
        .find((value): value is number => value != null && value > 0);
      return sum + (applicable ?? plannedQuantity ?? 0);
    }, 0);
    if (total > 0) return total;
  }
  return plannedQuantity != null && processCount != null && processCount > 0
    ? plannedQuantity * processCount
    : null;
};


// Credit each required process only up to its own target. Excess production
// remains in raw totals and quantity review, but cannot finish another process.
export const resolveCreditedProcessQuantity = ({ processTotalsByKey, requiredProcessGroups,
  applicableQuantityByKey, plannedQuantity, fallbackTotal }: {
  processTotalsByKey: Map<string, number>; requiredProcessGroups: string[][];
  applicableQuantityByKey: Map<string, number>; plannedQuantity: number | null;
  fallbackTotal: number;
}): number => requiredProcessGroups.length === 0 ? fallbackTotal : requiredProcessGroups.reduce((sum, group) => {
  const target = group.map(key => applicableQuantityByKey.get(key)).find(value => value != null) ?? plannedQuantity ?? 0;
  const done = group.reduce((max, key) => Math.max(max, Number(processTotalsByKey.get(key)) || 0), 0);
  return sum + Math.min(Math.max(0, target), Math.max(0, done));
}, 0);


export const resolveAssignmentProcessGroupTotals = ({
  processTotalsByKey,
  processKeyGroups = [],
  applicableQuantityByKey = null,
  plannedQuantity = null,
}: {
  processTotalsByKey: Map<string, number>;
  processKeyGroups?: string[][];
  applicableQuantityByKey?: Map<string, number> | null;
  plannedQuantity?: number | null;
}): number[] => {
  const normalizedGroups = ensureArray(processKeyGroups).filter(
    (group): group is string[] => Array.isArray(group) && group.length > 0
  );

  if (normalizedGroups.length === 0) return [];

  return normalizedGroups.map((group) => {
    const completedQuantity = group.reduce(
      (max, key) => Math.max(max, Math.max(0, Math.round(Number(processTotalsByKey.get(key) || 0)))),
      0
    );
    if (!applicableQuantityByKey || !plannedQuantity || plannedQuantity <= 0) {
      return completedQuantity;
    }
    const applicableQuantity = group
      .map((key) => applicableQuantityByKey.get(key))
      .find((value): value is number => value != null && value > 0);
    if (!applicableQuantity || applicableQuantity >= plannedQuantity) {
      return completedQuantity;
    }
    // Normalize this process's own completed quantity into the full blended
    // assignment quantity's terms (e.g. 300/300 on a MALE_ONLY process with a
    // 500-piece blended total normalizes to 500, matching a fully-done UNISEX
    // process) so it reads as "fully caught up" instead of capping every
    // downstream min()/equality check at its smaller applicable ceiling
    // forever. Deliberately NOT capped at plannedQuantity - overproduction
    // must stay proportionally visible so mismatched-overage detection
    // (e.g. 101 vs 100 across processes, see AGENTS.md REVIEW_REQUIRED
    // semantics) still works once normalized.
    return Math.round((completedQuantity / applicableQuantity) * plannedQuantity);
  });
};


export const resolveProducedQtyFromProcessKeyTotals = ({
  processTotalsByKey,
  processKeyGroups = [],
  applicableQuantityByKey = null,
  plannedQuantity = null,
}: {
  processTotalsByKey: Map<string, number>;
  processKeyGroups?: string[][];
  applicableQuantityByKey?: Map<string, number> | null;
  plannedQuantity?: number | null;
}): number => {
  const processTotals = resolveAssignmentProcessGroupTotals({
    processTotalsByKey,
    processKeyGroups,
    applicableQuantityByKey,
    plannedQuantity,
  });

  return resolveAssignmentProducedQuantityFromProcessTotals({
    processTotals,
    baselineQuantity: null,
  });
};


export const resolveStyleProcessIdFromAssignmentProcessKey = (value: any): number | null => {
  const processKey = resolveOptionalString(value, null);
  if (!processKey) return null;
  const prefix = "style-process:";
  if (!processKey.startsWith(prefix)) return null;
  return toPositiveIntOrNull(processKey.slice(prefix.length));
};


export const calculateRemainingStTotalSecondsFromProcessProgress = ({
  processTotalsByKey,
  processKeyGroups = [],
  plannedQuantity,
  assignmentStSnapshot,
}: {
  processTotalsByKey: Map<string, number>;
  processKeyGroups?: string[][];
  plannedQuantity: number;
  assignmentStSnapshot: any;
}): number | null => {
  const normalizedPlannedQuantity = Math.max(
    0,
    Math.round(Number(plannedQuantity) || 0)
  );
  if (normalizedPlannedQuantity <= 0) return null;
  const normalizedGroups = ensureArray(processKeyGroups).filter(
    (group): group is string[] => Array.isArray(group) && group.length > 0
  );
  if (normalizedGroups.length === 0) return null;
  const snapshotProcesses = ensureArray(assignmentStSnapshot?.processes);
  const snapshotIds = snapshotProcessIds(assignmentStSnapshot);
  const groupIds = normalizedGroups.map(group => group.length === 1 ? resolveStyleProcessIdFromAssignmentProcessKey(group[0]) : null);
  if (!snapshotIds || groupIds.length !== snapshotIds.length || new Set(groupIds).size !== groupIds.length || groupIds.some(id => id === null || !snapshotIds.includes(id))) return null;
  const snapshotByStyleProcessId = new Map<number, any>();
  snapshotProcesses.forEach((process) => {
    const styleProcessId = toPositiveIntOrNull(process?.styleProcessId);
    const stSeconds = toOptionalProcessSeconds(process?.stSeconds);
    if (styleProcessId !== null && stSeconds !== null && stSeconds > 0) {
      snapshotByStyleProcessId.set(styleProcessId, process);
    }
  });

  let totalRemainingSeconds = 0;
  for (const group of normalizedGroups) {
    const completedQuantity = group.reduce(
      (max, key) =>
        Math.max(max, Math.max(0, Math.round(Number(processTotalsByKey.get(key) || 0)))),
      0
    );
    const styleProcessId =
      group
        .map((key) => resolveStyleProcessIdFromAssignmentProcessKey(key))
        .filter((value): value is number => value !== null)
        .find((value) => snapshotByStyleProcessId.has(value)) ?? null;
    if (styleProcessId === null) return null;
    const snapshotProcess = snapshotByStyleProcessId.get(styleProcessId);
    const applicableQuantity = toOptionalNonNegativeInt(
      snapshotProcess?.applicableQuantity,
      normalizedPlannedQuantity
    ) ?? normalizedPlannedQuantity;
    const baselineCompletedQuantity = toOptionalNonNegativeInt(
      snapshotProcess?.baselineCompletedQuantity,
      0
    ) ?? 0;
    const remainingQuantity = Math.max(
      0,
      baselineCompletedQuantity + applicableQuantity - completedQuantity
    );
    if (remainingQuantity <= 0) continue;
    const bucketStSeconds = toOptionalProcessSeconds(
      snapshotProcess?.stSeconds
    );
    if (bucketStSeconds === null) return null;
    totalRemainingSeconds += remainingQuantity * bucketStSeconds;
  }

  return Math.max(0, Math.round(totalRemainingSeconds));
};


export const resolveNextWorkingDateKeyForAssignmentSchedule = ({
  fromDateKey,
  holidaySet,
}: {
  fromDateKey: string;
  holidaySet: Set<string>;
}): string => {
  let cursor = normalizeDateKey(fromDateKey) || fromDateKey;
  for (let i = 0; i < 366 * 3; i += 1) {
    const shifted = shiftDateKeyByDaysForAssignmentSchedule(cursor, 1);
    if (!shifted) return cursor;
    const date = toUtcDateFromDateKeyForAssignmentSchedule(shifted);
    if (!date) {
      cursor = shifted;
      continue;
    }
    const isSunday = date.getUTCDay() === 0;
    if (!isSunday && !holidaySet.has(shifted)) return shifted;
    cursor = shifted;
  }
  return cursor;
};
