import {
  ASSIGNMENT_PLAN_SELECT_CORE,
  ASSIGNMENT_PLAN_SELECT_LEGACY,
  ASSIGNMENT_PLAN_SELECT_WITH_CLOSE,
  ASSIGNMENT_PLAN_SELECT_WITH_CLOSE_LEGACY,
  ASSIGNMENT_PLAN_SELECT_WITH_SCHEDULE_REALIZATION,
  BUSINESS_TIME_ZONE,
  calculateRemainingStTotalSecondsFromProcessProgress,
  collectPositiveIntSet,
  countDateRangeDaysInclusiveForAssignmentSchedule,
  findAssignmentPlansWithSelectFallback,
  loadAssignmentPlanProgressWorkRows,
  normalizeDateKey,
  normalizeMonthKey,
  normalizeProcessCodeKey,
  resolveAssignmentPlanRequiredProcessApplicableQuantities,
  resolveAssignmentPlanRequiredProcessGroups,
  resolveAssignmentQuantity,
  resolveCreditedProcessQuantity,
  resolveNextWorkingDateKeyForAssignmentSchedule,
  resolveNormalizedAssignmentCtSnapshot,
  resolvePersistedAssignmentPlanStTotalSeconds,
  resolveProducedQtyFromProcessKeyTotals,
  resolveStyleProcessIdFromAssignmentProcessKey,
  resolveTotalExpectedQuantityForRequiredProcesses,
  resolveWorkRecordEffectiveCoverageEndDate,
  resolveWorkRecordEffectiveCoverageStartDate,
  resolveWorkRecordProcessBucketKeyForAssignmentSchedule,
  shiftDateKeyByDaysForAssignmentSchedule,
  toDateKeyInTimeZone,
  toOptionalNonNegativeInt,
  toUtcDateFromDateKeyForAssignmentSchedule,
} from './assignmentProgressCore';
import { ensureArray, resolveOptionalString, toPositiveIntOrNull } from '../utils/common';
import { invalidAssignmentProcessRefIds } from '../utils/assignmentSnapshotIntegrity';
import { loadInvoiceExcludedOrderIds } from '../services/invoiceWorkflow';
import { prisma } from '../db';
import { resolveWorkRecordProcessCode, resolveWorkRecordStyleCode, resolveWorkRecordStyleName } from '../work-records/workRecord.shared';
import { shiftMonthKey } from '../utils/atTrainingMonthKey';

export const todayDateKey = () => toDateKeyInTimeZone(new Date()) || new Date().toISOString().slice(0, 10);


export const toDateValueFromDateKeyForAssignmentSchedule = (
  dateKeyInput: any
): Date | null => {
  const utcDate = toUtcDateFromDateKeyForAssignmentSchedule(dateKeyInput);
  if (!utcDate) return null;
  return new Date(utcDate.getTime());
};


const collectStyleProcessIdsFromProcessKeyGroups = (processKeyGroups: string[][] = []) =>
  collectPositiveIntSet(
    ...ensureArray(processKeyGroups).flatMap((group) =>
      ensureArray(group).map((key) => resolveStyleProcessIdFromAssignmentProcessKey(key))
    )
  );


const DEFAULT_FACTORY_DAILY_WORK_SECONDS = 8 * 60 * 60;

const MAX_FACTORY_MONTH_CAPACITY_MONTH_SPAN = 18;



const resolveStrictWorkLogCoverageStartDate = (source: any): string | null =>
  normalizeDateKey(source?.coverageStartDate) || null;


const resolveStrictWorkLogCoverageEndDate = (source: any): string | null =>
  normalizeDateKey(source?.coverageEndDate) || null;


const getMonthStartDateKeyForFactoryMonthCapacity = (
  monthKeyInput: string
): string | null => {
  const monthKey = normalizeMonthKey(monthKeyInput);
  return monthKey ? `${monthKey}-01` : null;
};


const getMonthEndDateKeyForFactoryMonthCapacity = (
  monthKeyInput: string
): string | null => {
  const monthKey = normalizeMonthKey(monthKeyInput);
  if (!monthKey) return null;
  const nextMonthKey = shiftMonthKey(monthKey, 1);
  if (!nextMonthKey) return null;
  return (
    shiftDateKeyByDaysForAssignmentSchedule(`${nextMonthKey}-01`, -1) || null
  );
};


export const buildMonthKeyRangeForFactoryMonthCapacity = (
  monthFromInput: string,
  monthToInput: string
): string[] => {
  const monthFrom = normalizeMonthKey(monthFromInput);
  const monthTo = normalizeMonthKey(monthToInput);
  if (!monthFrom || !monthTo || monthFrom > monthTo) return [];
  const monthKeys: string[] = [];
  let cursor = monthFrom;
  for (let i = 0; i < MAX_FACTORY_MONTH_CAPACITY_MONTH_SPAN; i += 1) {
    monthKeys.push(cursor);
    if (cursor === monthTo) break;
    const shifted = shiftMonthKey(cursor, 1);
    if (!shifted || shifted === cursor) break;
    cursor = shifted;
  }
  return monthKeys;
};


const listDateKeysInclusiveForFactoryMonthCapacity = (
  startDateKeyInput: string,
  endDateKeyInput: string
): string[] => {
  const startDateKey = normalizeDateKey(startDateKeyInput);
  const endDateKey = normalizeDateKey(endDateKeyInput);
  if (!startDateKey || !endDateKey || startDateKey > endDateKey) return [];
  const dateKeys: string[] = [];
  let cursor = startDateKey;
  for (let i = 0; i < 366 * 4; i += 1) {
    dateKeys.push(cursor);
    if (cursor === endDateKey) break;
    const shifted = shiftDateKeyByDaysForAssignmentSchedule(cursor, 1);
    if (!shifted || shifted === cursor) break;
    cursor = shifted;
  }
  return dateKeys;
};


const isWorkingDateKeyForFactoryMonthCapacity = ({
  dateKey,
  holidaySet,
}: {
  dateKey: string;
  holidaySet: Set<string>;
}) => {
  const date = toUtcDateFromDateKeyForAssignmentSchedule(dateKey);
  if (!date) return false;
  return date.getUTCDay() !== 0 && !holidaySet.has(dateKey);
};


const resolveSameOrNextWorkingDateKeyForFactoryMonthCapacity = ({
  fromDateKey,
  holidaySet,
}: {
  fromDateKey: string;
  holidaySet: Set<string>;
}): string => {
  let cursor = normalizeDateKey(fromDateKey) || fromDateKey;
  for (let i = 0; i < 366 * 3; i += 1) {
    if (isWorkingDateKeyForFactoryMonthCapacity({ dateKey: cursor, holidaySet })) {
      return cursor;
    }
    const shifted = shiftDateKeyByDaysForAssignmentSchedule(cursor, 1);
    if (!shifted) return cursor;
    cursor = shifted;
  }
  return cursor;
};


const countWorkingDateKeysInRangeForFactoryMonthCapacity = ({
  startDateKey,
  endDateKey,
  holidaySet,
}: {
  startDateKey: string;
  endDateKey: string;
  holidaySet: Set<string>;
}) =>
  listDateKeysInclusiveForFactoryMonthCapacity(startDateKey, endDateKey).reduce(
    (sum, dateKey) =>
      isWorkingDateKeyForFactoryMonthCapacity({ dateKey, holidaySet })
        ? sum + 1
        : sum,
    0
  );


const countCalendarDateKeysInRangeForFactoryMonthCapacity = ({
  startDateKey,
  endDateKey,
}: {
  startDateKey: string;
  endDateKey: string;
}) => countDateRangeDaysInclusiveForAssignmentSchedule(startDateKey, endDateKey);


const buildFactoryMonthCapacityWeightRows = ({
  coverageStartDate,
  coverageEndDate,
  monthKeys,
  holidaySet,
}: {
  coverageStartDate: string;
  coverageEndDate: string;
  monthKeys: string[];
  holidaySet: Set<string>;
}) => {
  const rows = monthKeys
    .map((monthKey) => {
      const monthStartDateKey =
        getMonthStartDateKeyForFactoryMonthCapacity(monthKey);
      const monthEndDateKey =
        getMonthEndDateKeyForFactoryMonthCapacity(monthKey);
      if (!monthStartDateKey || !monthEndDateKey) return null;
      const overlapStartDateKey =
        coverageStartDate > monthStartDateKey
          ? coverageStartDate
          : monthStartDateKey;
      const overlapEndDateKey =
        coverageEndDate < monthEndDateKey ? coverageEndDate : monthEndDateKey;
      if (overlapStartDateKey > overlapEndDateKey) return null;
      const workingDays = countWorkingDateKeysInRangeForFactoryMonthCapacity({
        startDateKey: overlapStartDateKey,
        endDateKey: overlapEndDateKey,
        holidaySet,
      });
      const calendarDays = countCalendarDateKeysInRangeForFactoryMonthCapacity({
        startDateKey: overlapStartDateKey,
        endDateKey: overlapEndDateKey,
      });
      return {
        monthKey,
        workingDays,
        calendarDays,
      };
    })
    .filter((item): item is { monthKey: string; workingDays: number; calendarDays: number } =>
      Boolean(item)
    );

  const totalWorkingDays = rows.reduce(
    (sum, row) => sum + Math.max(0, row.workingDays),
    0
  );
  const totalCalendarDays = rows.reduce(
    (sum, row) => sum + Math.max(0, row.calendarDays),
    0
  );
  const useCalendarFallback =
    totalWorkingDays <= 0 && totalCalendarDays > 0;

  return rows
    .map((row) => ({
      monthKey: row.monthKey,
      weight: useCalendarFallback
        ? Math.max(0, row.calendarDays)
        : Math.max(0, row.workingDays),
    }))
    .filter((row) => row.weight > 0);
};


const distributeIntegerTotalByWeightsForFactoryMonthCapacity = ({
  total,
  weightedRows,
}: {
  total: number;
  weightedRows: Array<{ monthKey: string; weight: number }>;
}) => {
  const normalizedTotal = Math.max(0, Math.round(Number(total) || 0));
  const normalizedRows = weightedRows.filter(
    (row) =>
      normalizeMonthKey(row?.monthKey) &&
      Number.isFinite(Number(row?.weight)) &&
      Number(row.weight) > 0
  );
  if (normalizedTotal <= 0 || normalizedRows.length === 0) return [];
  const weightSum = normalizedRows.reduce(
    (sum, row) => sum + Number(row.weight),
    0
  );
  if (!Number.isFinite(weightSum) || weightSum <= 0) return [];

  const rawRows = normalizedRows.map((row, index) => {
    const rawValue = (normalizedTotal * Number(row.weight)) / weightSum;
    const flooredValue = Math.floor(rawValue);
    return {
      monthKey: row.monthKey,
      floorValue: flooredValue,
      fraction: rawValue - flooredValue,
      order: index,
    };
  });
  let remainder =
    normalizedTotal -
    rawRows.reduce((sum, row) => sum + row.floorValue, 0);
  rawRows
    .slice()
    .sort((left, right) => {
      if (right.fraction !== left.fraction) {
        return right.fraction - left.fraction;
      }
      return left.order - right.order;
    })
    .forEach((row) => {
      if (remainder <= 0) return;
      row.floorValue += 1;
      remainder -= 1;
    });

  return rawRows
    .map((row) => ({
      monthKey: row.monthKey,
      allocatedTotal: row.floorValue,
    }))
    .filter((row) => row.allocatedTotal > 0);
};


export const buildFactoryMonthCapacityRows = async ({
  organization,
  orgId,
  monthFrom,
  monthTo,
  factoryIds = [],
  includeActualOutputDebug = false,
}: {
  organization: any;
  orgId: number;
  monthFrom: string;
  monthTo: string;
  factoryIds?: number[];
  includeActualOutputDebug?: boolean;
}) => {
  const requestedMonthKeys = buildMonthKeyRangeForFactoryMonthCapacity(monthFrom, monthTo);
  if (requestedMonthKeys.length === 0) {
    return { monthKeys: [], rows: [] };
  }

  const requestedStartDateKey =
    getMonthStartDateKeyForFactoryMonthCapacity(requestedMonthKeys[0]!);
  const requestedEndDateKey =
    getMonthEndDateKeyForFactoryMonthCapacity(
      requestedMonthKeys[requestedMonthKeys.length - 1]!
    );
  if (!requestedStartDateKey || !requestedEndDateKey) {
    return { monthKeys: [], rows: [] };
  }

  const requestedFactoryScopeRows = await prisma.factory.findMany({
    where: {
      orgId,
      ...(factoryIds.length ? { id: { in: factoryIds } } : {}),
    },
    select: { id: true },
    orderBy: [{ id: "asc" }],
  });
  const requestedFactoryIds = requestedFactoryScopeRows
    .map((row) => toPositiveIntOrNull(row?.id))
    .filter((value): value is number => value !== null);

  if (requestedFactoryIds.length === 0) {
    return { monthKeys: requestedMonthKeys, rows: [] };
  }

  const holidayModel = (prisma as any).organizationHoliday;
  const holidayRows =
    holidayModel && typeof holidayModel.findMany === "function"
      ? await holidayModel
          .findMany({
            where: { orgId },
            select: { holidayDate: true },
          })
          .catch(() => [])
      : [];
  const holidaySet = new Set<string>(
    ensureArray(holidayRows)
      .map((row) => normalizeDateKey(row?.holidayDate))
      .filter((value): value is string => Boolean(value))
  );

  const requestedFactoryIdSet = new Set(requestedFactoryIds);
  const plans = await findAssignmentPlansWithSelectFallback({
    where: {
      orgId,
      factoryId: { in: requestedFactoryIds },
    },
    orderBy: [{ factoryId: "asc" }, { id: "asc" }],
    selectAttempts: [
      ASSIGNMENT_PLAN_SELECT_WITH_SCHEDULE_REALIZATION,
      ASSIGNMENT_PLAN_SELECT_WITH_CLOSE,
      ASSIGNMENT_PLAN_SELECT_CORE,
      ASSIGNMENT_PLAN_SELECT_WITH_CLOSE_LEGACY,
      ASSIGNMENT_PLAN_SELECT_LEGACY,
    ],
    context: "buildFactoryMonthCapacityRows",
  });
  const invoiceExcludedOrderIds = await loadInvoiceExcludedOrderIds(prisma,orgId,plans.map(plan=>plan.workOrderId??plan.assignmentCard?.workOrderId));
  const invalidProcessPlanIds = await invalidAssignmentProcessRefIds(prisma, orgId, plans);
  const stateAssignmentsByExternalId = new Map<string, any>();
  const workRows = await loadAssignmentPlanProgressWorkRows({
    orgId,
    plans,
    stateAssignmentsByExternalId,
    context: "buildFactoryMonthCapacityRows",
    includeDiagnostics: includeActualOutputDebug,
  });
  // Actual output must use the canonical references already stored on WorkRecord.
  // Read-time backfill hides legacy/null data problems and makes production math untraceable.
  const canonicalWorkRows = workRows;
  const workRowsByPlanId = canonicalWorkRows.reduce((map, row) => {
    const planId = toPositiveIntOrNull(row?.assignmentPlanId);
    if (!planId) return map;
    const bucket = map.get(planId) || [];
    bucket.push(row);
    map.set(planId, bucket);
    return map;
  }, new Map<number, any[]>());
  const planById = plans.reduce((map, plan) => {
    const planId = toPositiveIntOrNull(plan?.id);
    if (planId !== null) map.set(planId, plan);
    return map;
  }, new Map<number, any>());
  const actualOutputStyleIds = Array.from(
    new Set(
      canonicalWorkRows
        .map((row) => toPositiveIntOrNull(row?.styleId))
        .filter((value): value is number => value !== null)
    )
  );
  const assignmentRequiredStyleProcessIds = collectPositiveIntSet(
    ...plans.flatMap((plan) =>
      collectStyleProcessIdsFromProcessKeyGroups(
        resolveAssignmentPlanRequiredProcessGroups(plan)
      )
    )
  );
  const actualOutputStyleProcessIds = Array.from(
    new Set([
      ...canonicalWorkRows
        .map((row) => toPositiveIntOrNull(row?.styleProcessId))
        .filter((value): value is number => value !== null),
      ...assignmentRequiredStyleProcessIds,
    ])
  );
  const actualOutputStyleProcessRows =
    actualOutputStyleProcessIds.length > 0
      ? await prisma.styleProcess.findMany({
          where: {
            id: { in: actualOutputStyleProcessIds },
          },
          select: {
            id: true,
            styleId: true,
            ...(includeActualOutputDebug
              ? {
                  processCode: true,
                  processName: true,
                  standards: {
                    select: {
                      quantityBucketEntry: {
                        select: { id: true, bucketQuantity: true },
                      },
                    },
                  },
                }
              : {}),
          },
        })
      : [];
  const actualOutputStyleProcessById = new Map(
    actualOutputStyleProcessRows.map((row) => [Number(row.id), row])
  );
  const actualOutputRequestDiagnostics = includeActualOutputDebug
    ? {
        calculationRule:
          "actualOutputStSeconds = sum(monthAllocatedQuantity * StyleProcessStandard.bucketStSeconds)",
        styleMatchRule:
          "WorkRecord.styleId (Style.id FK) must be stored. styleCode/name lookup is not allowed.",
        processMatchRule:
          "WorkRecord.styleProcessId -> StyleProcess.id only. processCode/process name fallback is not allowed.",
        orgId,
        requestedFactoryIds,
        requestedMonthKeys,
        planCount: plans.length,
        workRowCount: canonicalWorkRows.length,
        workRowsWithAssignmentPlanId: canonicalWorkRows.filter((row) =>
          Boolean(toPositiveIntOrNull(row?.assignmentPlanId))
        ).length,
        workRowsWithoutAssignmentPlanId: canonicalWorkRows.filter(
          (row) => !toPositiveIntOrNull(row?.assignmentPlanId)
        ).length,
        workRowsWithStyleId: canonicalWorkRows.filter(
          (row) => toPositiveIntOrNull(row?.styleId) !== null
        ).length,
        workRowsWithoutStyleId: canonicalWorkRows.filter(
          (row) => toPositiveIntOrNull(row?.styleId) === null
        ).length,
        workRowsWithStyleProcessId: canonicalWorkRows.filter(
          (row) => toPositiveIntOrNull(row?.styleProcessId) !== null
        ).length,
        workRowsWithoutStyleProcessId: canonicalWorkRows.filter(
          (row) => toPositiveIntOrNull(row?.styleProcessId) === null
        ).length,
        workRowsWithProcessCode: canonicalWorkRows.filter((row) =>
          Boolean(normalizeProcessCodeKey(resolveWorkRecordProcessCode(row)))
        ).length,
        workRowsWithoutProcessCode: canonicalWorkRows.filter(
          (row) => !normalizeProcessCodeKey(resolveWorkRecordProcessCode(row))
        ).length,
        workRowsWithCoverageRange: canonicalWorkRows.filter((row) => {
          const startDate = resolveWorkRecordEffectiveCoverageStartDate(row);
          const endDate = resolveWorkRecordEffectiveCoverageEndDate(row);
          return Boolean(startDate && endDate && startDate <= endDate);
        }).length,
        workRowsWithoutCoverageRange: canonicalWorkRows.filter((row) => {
          const startDate = resolveWorkRecordEffectiveCoverageStartDate(row);
          const endDate = resolveWorkRecordEffectiveCoverageEndDate(row);
          return !(startDate && endDate && startDate <= endDate);
        }).length,
        styleIdCount: actualOutputStyleIds.length,
        styleIds: actualOutputStyleIds.slice(0, 100),
        styleProcessIdCount: actualOutputStyleProcessIds.length,
        styleProcessIds: actualOutputStyleProcessIds.slice(0, 100),
        styleProcessRowCount: actualOutputStyleProcessRows.length,
        styleProcessRows: actualOutputStyleProcessRows.slice(0, 100).map((row) => ({
          id: toPositiveIntOrNull(row?.id),
          styleId: toPositiveIntOrNull(row?.styleId),
          processCode: resolveOptionalString(row?.processCode, null),
          processName: resolveOptionalString(row?.processName, null),
          stBuckets: ensureArray(row?.standards)
            .map((item) => toPositiveIntOrNull((item as any)?.bucketQuantity))
            .filter((value): value is number => value !== null)
            .sort((left, right) => left - right),
        })),
        workRecordKeySamples: canonicalWorkRows.slice(0, 100).map((row) => ({
          workRecordId: toPositiveIntOrNull(row?.id),
          workLogId: toPositiveIntOrNull(row?.workLogId),
          assignmentPlanId: toPositiveIntOrNull(row?.assignmentPlanId),
          workerName: resolveOptionalString(row?.worker?.name, null),
          styleId: toPositiveIntOrNull(row?.styleId),
          styleIdSource:
            toPositiveIntOrNull(row?.styleId) !== null ? "WorkRecord.styleId" : null,
          styleProcessId: toPositiveIntOrNull(row?.styleProcessId),
          styleProcessIdSource:
            toPositiveIntOrNull(row?.styleProcessId) !== null
              ? "WorkRecord.styleProcessId"
              : null,
          styleCode: resolveWorkRecordStyleCode(row),
          processCode: resolveWorkRecordProcessCode(row),
          processCodeSource: resolveWorkRecordProcessCode(row)
            ? "WorkRecord.styleProcess/process relation"
            : null,
          quantity: Math.max(0, Math.round(Number(row?.quantity ?? 0))),
          coverageStartDate: resolveWorkRecordEffectiveCoverageStartDate(row),
          coverageEndDate: resolveWorkRecordEffectiveCoverageEndDate(row),
        })),
      }
    : null;
  const resolveWorkRecordStSecondsForFactoryMonthCapacity = ({
    record,
    assignmentStSnapshot,
  }: {
    record: any;
    assignmentStSnapshot: any;
  }) => {
    const recordStyleId = toPositiveIntOrNull(record?.styleId);
    const styleId = recordStyleId ?? null;
    const styleIdSource =
      recordStyleId !== null ? "WorkRecord.styleId" : null;
    const styleProcessId = toPositiveIntOrNull(record?.styleProcessId);
    const styleProcessIdSource =
      styleProcessId !== null ? "WorkRecord.styleProcessId" : null;
    const recordProcessCode = resolveWorkRecordProcessCode(record);
    const processCode = recordProcessCode;
    const processCodeSource = recordProcessCode
      ? "WorkRecord.styleProcess/process relation"
      : null;
    if (styleId === null) {
      return {
        stSeconds: null,
        reason: "STYLE_ID_MISSING",
        styleId: null,
        styleIdSource,
        styleProcessId,
        styleProcessIdSource,
        recordStyleId,
        processCode,
        processCodeSource,
      };
    }
    if (styleProcessId === null) {
      return {
        stSeconds: null,
        reason: "STYLE_PROCESS_ID_MISSING",
        styleId,
        styleIdSource,
        styleProcessId: null,
        styleProcessIdSource,
        recordStyleId,
        processCode,
        processCodeSource,
      };
    }
    const matchedRow = actualOutputStyleProcessById.get(styleProcessId) ?? null;
    if (!matchedRow) {
      return {
        stSeconds: null,
        reason: "STYLE_PROCESS_NOT_FOUND",
        styleId,
        styleIdSource,
        styleProcessId,
        styleProcessIdSource,
        recordStyleId,
        processCode,
        processCodeSource,
      };
    }
    const matchedStyleId = toPositiveIntOrNull(matchedRow?.styleId);
    if (matchedStyleId !== null && matchedStyleId !== styleId) {
      return {
        stSeconds: null,
        reason: "STYLE_PROCESS_STYLE_MISMATCH",
        styleId,
        styleIdSource,
        styleProcessId,
        styleProcessIdSource,
        recordStyleId,
        matchedStyleId,
        processCode,
        processCodeSource,
      };
    }
    const matchedProcessId = toPositiveIntOrNull(matchedRow?.id);
    const matchedProcessCode = resolveOptionalString(matchedRow?.processCode, null);
    const matchedProcessName = resolveOptionalString(matchedRow?.processName, null);
    const snapshotProcess = ensureArray(assignmentStSnapshot?.processes).find(
      (item) => toPositiveIntOrNull(item?.styleProcessId) === styleProcessId
    );
    const snapshotStSeconds = Number(snapshotProcess?.stSeconds);
    const stSeconds =
      Number.isFinite(snapshotStSeconds) && snapshotStSeconds >= 0
        ? snapshotStSeconds
        : null;
    if (stSeconds === null) {
      return {
        stSeconds: null,
        reason: "ASSIGNMENT_ST_SNAPSHOT_PROCESS_NOT_FOUND",
        styleId,
        styleIdSource,
        styleProcessId,
        styleProcessIdSource,
        recordStyleId,
        processCode,
        processCodeSource,
        matchedProcessId,
        matchedProcessCode,
        matchedProcessName,
      };
    }
    return {
      stSeconds,
      reason: "OK",
      styleId,
      styleIdSource,
      styleProcessId,
      styleProcessIdSource,
      recordStyleId,
      processCode,
      processCodeSource,
      matchedProcessId,
      matchedProcessCode,
      matchedProcessName,
    };
  };
  const factoryScopeLatestActualCoverageEndDateKeyByFactoryId = new Map<number, string>();
  const factoryScopeRemainingBacklogStSecondsByFactoryId = new Map<number, number>();
  const factoryScopeStUnknownAssignmentCountByFactoryId = new Map<number, number>();
  const factoryScopeProgressUnknownAssignmentCountByFactoryId = new Map<number, number>();
  const factoryScopeProgressUnknownAssignmentsByFactoryId = new Map<number, any[]>();
  const planProgressMetaById = new Map<
    number,
    {
      plannedQuantity: number;
      plannedStTotalSeconds: number;
      requiredProcessGroups: ReturnType<typeof resolveAssignmentPlanRequiredProcessGroups>;
      processCount: number | null;
      totalExpected: number | null;
      isStSnapshotMissing: boolean;
    }
  >();

  plans.forEach((plan) => {
    const planId = toPositiveIntOrNull(plan?.id);
    const factoryId = toPositiveIntOrNull(plan?.factoryId);
    if (!planId || !factoryId || !requestedFactoryIdSet.has(factoryId)) return;
    const plannedQuantity = resolveAssignmentQuantity(plan);
    const plannedStTotalSeconds = resolvePersistedAssignmentPlanStTotalSeconds(plan);
    ensureArray(workRowsByPlanId.get(planId)).forEach((record) => {
      const coverageStartDate =
        resolveWorkRecordEffectiveCoverageStartDate(record);
      const coverageEndDate =
        resolveWorkRecordEffectiveCoverageEndDate(record);
      if (!coverageStartDate || !coverageEndDate || coverageStartDate > coverageEndDate) {
        return;
      }
      const latestCoverageEndDateKey =
        factoryScopeLatestActualCoverageEndDateKeyByFactoryId.get(factoryId) || null;
      if (!latestCoverageEndDateKey || coverageEndDate > latestCoverageEndDateKey) {
        factoryScopeLatestActualCoverageEndDateKeyByFactoryId.set(factoryId, coverageEndDate);
      }
    });
    const invoiceExcluded=invoiceExcludedOrderIds.has(plan.workOrderId??plan.assignmentCard?.workOrderId);
    if (
      plannedQuantity == null ||
      plannedQuantity <= 0 ||
      plannedStTotalSeconds == null ||
      plannedStTotalSeconds <= 0
    ) {
      if (plan?.isCompleted !== true&&!invoiceExcluded) {
        factoryScopeStUnknownAssignmentCountByFactoryId.set(
          factoryId,
          (factoryScopeStUnknownAssignmentCountByFactoryId.get(factoryId) || 0) + 1
        );
      }
      return;
    }

    const hasInvalidProcessReferences = invalidProcessPlanIds.has(plan.id);
    const requiredProcessGroups = resolveAssignmentPlanRequiredProcessGroups(plan);
    const applicableQuantityByKey = resolveAssignmentPlanRequiredProcessApplicableQuantities(plan);
    const snapshot = resolveNormalizedAssignmentCtSnapshot(plan);
    const processCountFromSnapshot =
      Array.isArray(snapshot?.processes) && snapshot.processes.length > 0
        ? snapshot.processes.length
        : null;
    const processKeySet = new Set<string>();
    const cumulativeProcessTotalsByKey = new Map<string, number>();
    let cumulativeTotalDone = 0;
    let skippedWorkRecordWithoutStyleProcessId = 0;

    ensureArray(workRowsByPlanId.get(planId)).forEach((record) => {
      const quantity = Math.max(0, Math.round(Number(record?.quantity ?? 0)));
      if (quantity <= 0) return;
      const processKey = resolveWorkRecordProcessBucketKeyForAssignmentSchedule(record);
      if (!processKey) {
        skippedWorkRecordWithoutStyleProcessId += 1;
        return;
      }
      cumulativeTotalDone += quantity;
      processKeySet.add(processKey);
      cumulativeProcessTotalsByKey.set(
        processKey,
        (cumulativeProcessTotalsByKey.get(processKey) || 0) + quantity
      );
    });
    if (skippedWorkRecordWithoutStyleProcessId > 0) {
      console.warn(
        `[factory-month-capacity] orgId=${orgId} assignmentPlanId=${planId} skipped ${skippedWorkRecordWithoutStyleProcessId} work records without WorkRecord.styleProcessId`
      );
    }

    const processCountFromRecords =
      processKeySet.size > 0 ? processKeySet.size : null;
    const processCount =
      processCountFromSnapshot ?? processCountFromRecords;
    const totalExpected = resolveTotalExpectedQuantityForRequiredProcesses({
      requiredProcessGroups,
      applicableQuantityByKey,
      plannedQuantity,
      processCount,
    });
    // requiredProcessGroups comes from assignmentCtSnapshot.processes[].styleProcessId.
    // Some persisted snapshots have processCode/name but a null styleProcessId per
    // process (a known data gap - see AGENTS.md), which makes requiredProcessGroups
    // resolve to []. resolveProducedQtyFromProcessKeyTotals then always returns 0 for
    // an empty group list, which used to flow straight into producedRatio=0 and, via
    // Math.min(producedRatio, operationalProgressRatio), forced progressRatio to 0
    // regardless of how much work was actually recorded - i.e. a plan at 88% real
    // progress was treated as 0% and its full planned ST re-entered the forecast
    // backlog every time. Treat "no usable process groups" as producedRatio being
    // unavailable (null) instead of 0, so the min() falls through to
    // operationalProgressRatio (which does not depend on styleProcessId) rather than
    // pinning progress to zero.
    const producedQuantity = requiredProcessGroups.length > 0
      ? resolveProducedQtyFromProcessKeyTotals({
          processTotalsByKey: cumulativeProcessTotalsByKey,
          processKeyGroups: requiredProcessGroups,
          applicableQuantityByKey,
          plannedQuantity,
        })
      : null;
    const producedRatio =
      producedQuantity != null && plannedQuantity > 0
        ? Math.max(0, Math.min(1, producedQuantity / plannedQuantity))
        : null;
    const operationalProgressRatio =
      totalExpected != null && totalExpected > 0
        ? Math.max(0, Math.min(1, resolveCreditedProcessQuantity({
            processTotalsByKey: cumulativeProcessTotalsByKey, requiredProcessGroups,
            applicableQuantityByKey, plannedQuantity, fallbackTotal: cumulativeTotalDone,
          }) / totalExpected))
        : null;
    const progressRatio =
      producedRatio != null && operationalProgressRatio != null
        ? Math.min(producedRatio, operationalProgressRatio)
        : producedRatio ?? operationalProgressRatio ?? null;
    const exactRemainingStTotalSeconds = calculateRemainingStTotalSecondsFromProcessProgress({
      processTotalsByKey: cumulativeProcessTotalsByKey,
      processKeyGroups: requiredProcessGroups,
      plannedQuantity,
      assignmentStSnapshot: plan?.assignmentStSnapshot,
    });
    const isStSnapshotMissing =
      ensureArray(plan?.assignmentStSnapshot?.processes).length === 0;
    // Neither ratio could be computed even though work has actually been recorded
    // (cumulativeTotalDone > 0) - do not silently fall back to the full planned ST
    // (that is indistinguishable from "0% done" and re-inflates the forecast). Exclude
    // it from the backlog sum and surface it as a diagnostic instead.
    const isProgressUnknown =
      !invoiceExcluded && plan?.isCompleted !== true &&
      (hasInvalidProcessReferences || isStSnapshotMissing ||
        (progressRatio == null &&
          exactRemainingStTotalSeconds == null &&
          cumulativeTotalDone > 0));
    const remainingStTotalSeconds =
      invoiceExcluded || plan?.isCompleted === true
        ? 0
        : isProgressUnknown
          ? null
          : exactRemainingStTotalSeconds != null
            ? exactRemainingStTotalSeconds
            : progressRatio == null
            ? plannedStTotalSeconds
            : Math.max(
                0,
                plannedStTotalSeconds -
                  Math.max(0, Math.round(plannedStTotalSeconds * progressRatio))
              );
    if (remainingStTotalSeconds != null && remainingStTotalSeconds > 0) {
      factoryScopeRemainingBacklogStSecondsByFactoryId.set(
        factoryId,
        (factoryScopeRemainingBacklogStSecondsByFactoryId.get(factoryId) || 0) +
          remainingStTotalSeconds
      );
    }
    if (isProgressUnknown) {
      const affected = factoryScopeProgressUnknownAssignmentsByFactoryId.get(factoryId) || [];
      affected.push({id: plan.externalId || String(planId), assignmentPlanId: planId,
        orderNo: plan.workOrder?.orderNumber || '', label: plan.style?.code || plan.style?.name || '',
        customer: plan.buyerOrg?.name || '', customerNameKo: plan.buyerOrg?.nameKo || '', customerNameVi: plan.buyerOrg?.nameVi || '',
        quantity: plannedQuantity, isProgressUnknown: true});
      factoryScopeProgressUnknownAssignmentsByFactoryId.set(factoryId, affected);
      factoryScopeProgressUnknownAssignmentCountByFactoryId.set(
        factoryId,
        (factoryScopeProgressUnknownAssignmentCountByFactoryId.get(factoryId) || 0) + 1
      );
    }
    planProgressMetaById.set(planId, {
      plannedQuantity,
      plannedStTotalSeconds,
      isStSnapshotMissing,
      requiredProcessGroups,
      processCount,
      totalExpected,
    });
  });

  const currentDateKey = todayDateKey();
  const defaultForecastAnchorDateKey =
    resolveSameOrNextWorkingDateKeyForFactoryMonthCapacity({
      fromDateKey: currentDateKey,
      holidaySet,
    }) || currentDateKey;

  let internalMonthFrom = requestedMonthKeys[0] || monthFrom;
  const factoryScopeForecastMetaByFactoryId = new Map<
    number,
    {
      latestActualCoverageEndDateKey: string | null;
      forecastAnchorDateKey: string;
      remainingBacklogStSeconds: number;
      stUnknownAssignmentCount: number;
      progressUnknownAssignmentCount: number;
    }
  >();
  requestedFactoryIds.forEach((factoryId) => {
    const latestActualCoverageEndDateKey =
      factoryScopeLatestActualCoverageEndDateKeyByFactoryId.get(factoryId) || null;
    const forecastAnchorDateKey = latestActualCoverageEndDateKey
      ? resolveNextWorkingDateKeyForAssignmentSchedule({
          fromDateKey: latestActualCoverageEndDateKey,
          holidaySet,
        })
      : defaultForecastAnchorDateKey;
    const anchorMonthKey = normalizeMonthKey(forecastAnchorDateKey.slice(0, 7));
    if (anchorMonthKey && anchorMonthKey < internalMonthFrom) {
      internalMonthFrom = anchorMonthKey;
    }
    factoryScopeForecastMetaByFactoryId.set(factoryId, {
      latestActualCoverageEndDateKey,
      forecastAnchorDateKey,
      remainingBacklogStSeconds: Math.max(
        0,
        Math.round(Number(factoryScopeRemainingBacklogStSecondsByFactoryId.get(factoryId) || 0))
      ),
      stUnknownAssignmentCount: Math.max(
        0,
        Math.round(Number(factoryScopeStUnknownAssignmentCountByFactoryId.get(factoryId) || 0))
      ),
      progressUnknownAssignmentCount: Math.max(
        0,
        Math.round(Number(factoryScopeProgressUnknownAssignmentCountByFactoryId.get(factoryId) || 0))
      ),
    });
  });

  const internalMonthKeys = buildMonthKeyRangeForFactoryMonthCapacity(
    internalMonthFrom,
    monthTo
  );
  if (internalMonthKeys.length === 0) {
    return { monthKeys: requestedMonthKeys, rows: [] };
  }
  const internalStartDateKey =
    getMonthStartDateKeyForFactoryMonthCapacity(internalMonthKeys[0]!) ||
    requestedStartDateKey;
  const internalEndDateKey =
    getMonthEndDateKeyForFactoryMonthCapacity(
      internalMonthKeys[internalMonthKeys.length - 1]!
    ) || requestedEndDateKey;

  const factoryMonthBaseByKey = new Map<
    string,
    {
      factoryId: string;
      monthKey: string;
      workingDayCount: number;
      headcountDayUnits: number;
      factoryMonthlyCapacitySeconds: number;
      factoryMonthlyAttendanceSeconds: number;
      factoryMonthlyDefaultCapacitySeconds: number;
      attendanceWorkerDayCount: number;
      defaultCapacityWorkerDayCount: number;
      factoryMonthlyActualOutputStSeconds: number;
      actualOutputRecordedThroughDateKey: string | null;
      orphanWorkRecordCount: number;
      latestActualCoverageEndDateKey: string | null;
      forecastAnchorDateKey: string | null;
      forecastAvailableCapacitySeconds: number;
      forecastWorkingDayCount: number;
      forecastLoadStSeconds: number;
      forecastLoadPercent: number | null;
      carryInStSeconds: number;
      carryOutStSeconds: number;
      totalEstimatedLoadStSeconds: number;
      totalEstimatedLoadPercent: number | null;
        monthType: "historical" | "anchor" | "forecast";
        stUnknownAssignmentCount: number;
      }
  >();
  requestedFactoryIds.forEach((factoryId) => {
    const forecastMeta = factoryScopeForecastMetaByFactoryId.get(factoryId) || null;
    internalMonthKeys.forEach((monthKey) => {
      const monthStartDateKey =
        getMonthStartDateKeyForFactoryMonthCapacity(monthKey) ||
        internalStartDateKey;
      const monthEndDateKey =
        getMonthEndDateKeyForFactoryMonthCapacity(monthKey) || internalEndDateKey;
      const workingDayCount = countWorkingDateKeysInRangeForFactoryMonthCapacity({
        startDateKey: monthStartDateKey,
        endDateKey: monthEndDateKey,
        holidaySet,
      });
      factoryMonthBaseByKey.set(`${factoryId}:${monthKey}`, {
        factoryId: String(factoryId),
        monthKey,
        workingDayCount,
        headcountDayUnits: 0,
        factoryMonthlyCapacitySeconds: 0,
        factoryMonthlyAttendanceSeconds: 0,
        factoryMonthlyDefaultCapacitySeconds: 0,
        attendanceWorkerDayCount: 0,
        defaultCapacityWorkerDayCount: 0,
        factoryMonthlyActualOutputStSeconds: 0,
        actualOutputRecordedThroughDateKey: null,
        orphanWorkRecordCount: 0,
        latestActualCoverageEndDateKey:
          forecastMeta?.latestActualCoverageEndDateKey || null,
        forecastAnchorDateKey: forecastMeta?.forecastAnchorDateKey || null,
        forecastAvailableCapacitySeconds: 0,
        forecastWorkingDayCount: 0,
        forecastLoadStSeconds: 0,
        forecastLoadPercent: null,
        carryInStSeconds: 0,
        carryOutStSeconds: 0,
        totalEstimatedLoadStSeconds: 0,
        totalEstimatedLoadPercent: null,
        monthType: "historical",
        stUnknownAssignmentCount: forecastMeta?.stUnknownAssignmentCount || 0,
      });
    });
  });

  // Factory employment dates determine production staffing directly.
  const capacityEmployees = await prisma.employee.findMany({
    where: {
      orgId,
      factoryId: { in: requestedFactoryIds },
      orgRole: "WORKER",
      role: { code: "WORKER_SEWING" },
      status: { in: ["ACTIVE", "SUSPENDED", "TERMINATED"] },
      AND: [
        { OR: [{ joinedAt: null }, { joinedAt: { lte: toDateValueFromDateKeyForAssignmentSchedule(internalEndDateKey) || new Date() } }] },
        { OR: [{ leftAt: null }, { leftAt: { gte: toDateValueFromDateKeyForAssignmentSchedule(internalStartDateKey) || new Date() } }] },
      ],
    },
    select: {
      id: true,
      factoryId: true,
      joinedAt: true,
      leftAt: true,
    },
  });

  const employeeIdsByFactoryScopeDateKey = new Map<string, Set<number>>();
  capacityEmployees.forEach((row) => {
    const employeeId = toPositiveIntOrNull(row?.id);
    const factoryId = toPositiveIntOrNull(row?.factoryId);
    if (!factoryId || !employeeId || !requestedFactoryIdSet.has(factoryId)) return;
    const joinedDateKey = toDateKeyInTimeZone(
      row?.joinedAt,
      BUSINESS_TIME_ZONE
    );
    const leftDateKey =
      toDateKeyInTimeZone(row?.leftAt, BUSINESS_TIME_ZONE) ||
      internalEndDateKey;

    const activeStartDateKey = [
      internalStartDateKey,
      joinedDateKey || null,
    ]
      .filter((value): value is string => Boolean(value))
      .sort((left, right) => left.localeCompare(right))
      .pop();
    const activeEndDateKey = [
      internalEndDateKey,
      leftDateKey || null,
    ]
      .filter((value): value is string => Boolean(value))
      .sort((left, right) => left.localeCompare(right))[0];

    if (!activeStartDateKey || !activeEndDateKey || activeStartDateKey > activeEndDateKey) {
      return;
    }

    listDateKeysInclusiveForFactoryMonthCapacity(
      activeStartDateKey,
      activeEndDateKey
    ).forEach((dateKey) => {
      if (
        !isWorkingDateKeyForFactoryMonthCapacity({
          dateKey,
          holidaySet,
        })
      ) {
        return;
      }
      const monthKey = normalizeMonthKey(dateKey.slice(0, 7));
      if (!monthKey) return;
      const compositeKey = `${factoryId}:${dateKey}`;
      const current = employeeIdsByFactoryScopeDateKey.get(compositeKey) || new Set<number>();
      current.add(employeeId);
      employeeIdsByFactoryScopeDateKey.set(compositeKey, current);

    });
  });

  const activeEmployeeIdsForCapacity = Array.from(
    new Set(
      Array.from(employeeIdsByFactoryScopeDateKey.values()).flatMap((employeeIds) =>
        Array.from(employeeIds.values())
      )
    )
  );
  const attendanceRowsForCapacity =
    activeEmployeeIdsForCapacity.length > 0
      ? await prisma.attendanceEntry.findMany({
          where: {
            managementExcluded: false,
            orgId,
            workerId: { in: activeEmployeeIdsForCapacity },
            workDate: {
              gte: internalStartDateKey,
              lte: internalEndDateKey,
            },
          },
          select: {
            workerId: true,
            workDate: true,
            workedSeconds: true,
          },
        })
      : [];
  const attendanceSecondsByWorkerDateKey = new Map<string, number>();
  attendanceRowsForCapacity.forEach((row) => {
    const workerId = toPositiveIntOrNull(row?.workerId);
    const workDate = normalizeDateKey(row?.workDate);
    const workedSeconds = toOptionalNonNegativeInt(row?.workedSeconds, null);
    if (!workerId || !workDate || workedSeconds === null) return;
    const key = `${workerId}:${workDate}`;
    attendanceSecondsByWorkerDateKey.set(
      key,
      (attendanceSecondsByWorkerDateKey.get(key) || 0) + workedSeconds
    );
  });
  const resolveFactoryScopeWorkerAttendanceSecondsForDate = ({
    employeeId,
    dateKey,
  }: {
    employeeId: number;
    dateKey: string;
  }) => {
    const key = `${employeeId}:${dateKey}`;
    if (attendanceSecondsByWorkerDateKey.has(key)) {
      return Math.max(0, Math.round(Number(attendanceSecondsByWorkerDateKey.get(key)) || 0));
    }
    return null;
  };

  employeeIdsByFactoryScopeDateKey.forEach((employeeIds, compositeKey) => {
    const [factoryIdText, dateKey] = compositeKey.split(":");
    const factoryId = toPositiveIntOrNull(factoryIdText);
    const monthKey = normalizeMonthKey(dateKey?.slice(0, 7));
    if (!factoryId || !dateKey || !monthKey) return;
    const target = factoryMonthBaseByKey.get(`${factoryId}:${monthKey}`);
    if (!target) return;
    const dayHeadcount = employeeIds.size;
    target.headcountDayUnits += dayHeadcount;
    Array.from(employeeIds.values()).forEach((employeeId) => {
      // Monthly actual production rate uses baseline capacity:
      // active factory employees * working days * 8h, regardless of attendance logs.
      target.factoryMonthlyCapacitySeconds += DEFAULT_FACTORY_DAILY_WORK_SECONDS;
      target.factoryMonthlyDefaultCapacitySeconds += DEFAULT_FACTORY_DAILY_WORK_SECONDS;
      target.defaultCapacityWorkerDayCount += 1;
      const attendanceSeconds = resolveFactoryScopeWorkerAttendanceSecondsForDate({
        employeeId,
        dateKey,
      });
      if (attendanceSeconds !== null) {
        target.factoryMonthlyAttendanceSeconds += attendanceSeconds;
        target.attendanceWorkerDayCount += 1;
      }
    });
  });

  const actualOutputDebugByFactoryMonthKey = new Map<string, any>();
  const ensureActualOutputDebug = (factoryId: number, monthKey: string) => {
    const key = `${factoryId}:${monthKey}`;
    if (!actualOutputDebugByFactoryMonthKey.has(key)) {
      actualOutputDebugByFactoryMonthKey.set(key, {
        factoryId: String(factoryId),
        monthKey,
        directCandidateRecordCount: 0,
        directMatchedRecordCount: 0,
        directFailedRecordCount: 0,
        invalidCoverageRecordCount: 0,
        emptyMonthAllocationRecordCount: 0,
        directCandidateQuantity: 0,
        directCandidateStSeconds: 0,
        directUsedPlanCount: 0,
        directUsedStSeconds: 0,
        skippedPlanCount: 0,
        skipReasonCounts: {},
        sampleFailures: [],
        sampleMatches: [],
      });
    }
    return actualOutputDebugByFactoryMonthKey.get(key);
  };
  const incrementActualOutputDebugReason = (
    debug: any,
    reason: string | null | undefined
  ) => {
    const key = reason || "UNKNOWN";
    debug.skipReasonCounts[key] =
      Math.max(0, Math.round(Number(debug.skipReasonCounts[key] || 0))) + 1;
  };
  const pushActualOutputDebugFailure = (debug: any, sample: any) => {
    if (!Array.isArray(debug.sampleFailures) || debug.sampleFailures.length >= 30) {
      return;
    }
    debug.sampleFailures.push(sample);
  };
  const pushActualOutputDebugMatch = (debug: any, sample: any) => {
    if (!Array.isArray(debug.sampleMatches) || debug.sampleMatches.length >= 12) {
      return;
    }
    debug.sampleMatches.push(sample);
  };

  plans.forEach((plan) => {
    const planId = toPositiveIntOrNull(plan?.id);
    const factoryId = toPositiveIntOrNull(plan?.factoryId);
    const progressMeta = planId ? planProgressMetaById.get(planId) : null;
    if (!planId || !factoryId || !progressMeta || !requestedFactoryIdSet.has(factoryId)) return;
    const {
      plannedQuantity,
    } = progressMeta;
    // bucketQuantity is diagnostic-only metadata from the quantity-bucket ST
    // snapshot shape (buildAssignmentStSnapshot). Plans whose snapshot was
    // last rewritten by the process-version-boundaries path use a different
    // shape (`revision`/`confirmedDate`/`styleProcessVersionId`, no top-level
    // bucketQuantity) even though their `processes[].stSeconds` - the only
    // thing resolveWorkRecordStSecondsForFactoryMonthCapacity actually reads -
    // is still valid. Gating the whole plan on this field being present used
    // to silently drop 100% of such a plan's real WorkRecord ST from the
    // factory's actual-output sum. Keep it nullable for diagnostics only.
    const bucketQuantity = toPositiveIntOrNull(plan?.assignmentStSnapshot?.bucketQuantity);
    const monthlyDirectActualOutputStSecondsByMonthKey = new Map<string, number>();
    let hasDirectActualOutputStSeconds = false;
    const planActualOutputFailureReasons = new Map<string, number>();
    const addPlanActualOutputFailureReason = (reason: string | null | undefined) => {
      const key = reason || "UNKNOWN";
      planActualOutputFailureReasons.set(
        key,
        (planActualOutputFailureReasons.get(key) || 0) + 1
      );
    };
    const planTouchedMonthKeys = new Set<string>();

    ensureArray(workRowsByPlanId.get(planId)).forEach((record) => {
      const quantity = Math.max(0, Math.round(Number(record?.quantity ?? 0)));
      if (quantity <= 0) return;
      const coverageStartDate =
        resolveWorkRecordEffectiveCoverageStartDate(record);
      const coverageEndDate =
        resolveWorkRecordEffectiveCoverageEndDate(record);
      if (!coverageStartDate || !coverageEndDate || coverageStartDate > coverageEndDate) {
        if (includeActualOutputDebug) {
          const fallbackMonthKey = normalizeMonthKey(
            (
              coverageEndDate ||
              coverageStartDate ||
              resolveStrictWorkLogCoverageEndDate(record?.workLog) ||
              resolveStrictWorkLogCoverageStartDate(record?.workLog) ||
              normalizeDateKey(record?.workLog?.displayDate) ||
              requestedMonthKeys[0] ||
              ""
            ).slice(0, 7)
          );
          const debugMonthKeys =
            fallbackMonthKey && internalMonthKeys.includes(fallbackMonthKey)
              ? [fallbackMonthKey]
              : requestedMonthKeys.length > 0
                ? requestedMonthKeys
                : internalMonthKeys;
          debugMonthKeys.forEach((monthKey) => {
            const debug = ensureActualOutputDebug(factoryId, monthKey);
            debug.invalidCoverageRecordCount += 1;
            incrementActualOutputDebugReason(debug, "COVERAGE_DATE_MISSING_OR_INVALID");
            pushActualOutputDebugFailure(debug, {
              workRecordId: toPositiveIntOrNull(record?.id),
              workLogId: toPositiveIntOrNull(record?.workLogId),
              planId,
              assignmentExternalId: resolveOptionalString(plan?.externalId, null),
              assignmentCardExternalId: resolveOptionalString(plan?.cardId, null),
              assignmentOriginOrderId: resolveOptionalString(plan?.originOrderId, null),
              assignmentQuantity: plannedQuantity,
              workerId: toPositiveIntOrNull(record?.workerId),
              workerName: resolveOptionalString(record?.worker?.name, null),
              quantity,
              coverageStartDate,
              coverageEndDate,
              workLogCoverageStartDate: resolveStrictWorkLogCoverageStartDate(record?.workLog),
              workLogCoverageEndDate: resolveStrictWorkLogCoverageEndDate(record?.workLog),
              workLogDisplayDate: normalizeDateKey(record?.workLog?.displayDate),
              reason: "COVERAGE_DATE_MISSING_OR_INVALID",
            });
          });
        }
        return;
      }
      const monthWeightRows = buildFactoryMonthCapacityWeightRows({
        coverageStartDate,
        coverageEndDate,
        monthKeys: internalMonthKeys,
        holidaySet,
      });
      monthWeightRows.forEach(({ monthKey }) => {
        const target = factoryMonthBaseByKey.get(`${factoryId}:${monthKey}`);
        const monthEndDateKey =
          getMonthEndDateKeyForFactoryMonthCapacity(monthKey) || coverageEndDate;
        const recordedThroughDateKey =
          coverageEndDate < monthEndDateKey ? coverageEndDate : monthEndDateKey;
        if (
          target &&
          (!target.actualOutputRecordedThroughDateKey ||
            recordedThroughDateKey > target.actualOutputRecordedThroughDateKey)
        ) {
          target.actualOutputRecordedThroughDateKey = recordedThroughDateKey;
        }
      });
      const monthAllocations =
        distributeIntegerTotalByWeightsForFactoryMonthCapacity({
          total: quantity,
          weightedRows: monthWeightRows,
        });
      if (monthAllocations.length === 0) {
        if (includeActualOutputDebug) {
          monthWeightRows.forEach(({ monthKey }) => {
            const debug = ensureActualOutputDebug(factoryId, monthKey);
            debug.emptyMonthAllocationRecordCount += 1;
            incrementActualOutputDebugReason(debug, "MONTH_ALLOCATION_EMPTY");
            pushActualOutputDebugFailure(debug, {
              workRecordId: toPositiveIntOrNull(record?.id),
              workLogId: toPositiveIntOrNull(record?.workLogId),
              planId,
              assignmentExternalId: resolveOptionalString(plan?.externalId, null),
              assignmentCardExternalId: resolveOptionalString(plan?.cardId, null),
              assignmentOriginOrderId: resolveOptionalString(plan?.originOrderId, null),
              assignmentQuantity: plannedQuantity,
              workerId: toPositiveIntOrNull(record?.workerId),
              workerName: resolveOptionalString(record?.worker?.name, null),
              quantity,
              coverageStartDate,
              coverageEndDate,
              reason: "MONTH_ALLOCATION_EMPTY",
            });
          });
        }
        return;
      }
      monthAllocations.forEach(({ monthKey }) => {
        planTouchedMonthKeys.add(monthKey);
      });
      const processSt = resolveWorkRecordStSecondsForFactoryMonthCapacity({
        record,
        assignmentStSnapshot: plan?.assignmentStSnapshot,
      });
      if (processSt.stSeconds === null) {
        addPlanActualOutputFailureReason(processSt.reason);
        if (includeActualOutputDebug) {
          monthAllocations.forEach(({ monthKey, allocatedTotal }) => {
            const debug = ensureActualOutputDebug(factoryId, monthKey);
            debug.directCandidateRecordCount += 1;
            debug.directFailedRecordCount += 1;
            debug.directCandidateQuantity += Math.max(
              0,
              Math.round(Number(allocatedTotal) || 0)
            );
            incrementActualOutputDebugReason(debug, processSt.reason);
            pushActualOutputDebugFailure(debug, {
              workRecordId: toPositiveIntOrNull(record?.id),
              workLogId: toPositiveIntOrNull(record?.workLogId),
              planId,
              assignmentExternalId: resolveOptionalString(plan?.externalId, null),
              assignmentCardExternalId: resolveOptionalString(plan?.cardId, null),
              assignmentOriginOrderId: resolveOptionalString(plan?.originOrderId, null),
              assignmentOrderNo: resolveOptionalString(plan?.workOrder?.orderNumber, null),
              assignmentLabel: resolveOptionalString(plan?.style?.name, null),
              assignmentQuantity: plannedQuantity,
              workerId: toPositiveIntOrNull(record?.workerId),
              workerName: resolveOptionalString(record?.worker?.name, null),
              recordStyleId: processSt.recordStyleId,
              resolvedStyleId: processSt.styleId,
              styleIdSource: processSt.styleIdSource,
              styleProcessId: processSt.styleProcessId,
              styleProcessIdSource: processSt.styleProcessIdSource,
              styleName: resolveWorkRecordStyleName(record),
              processCode: processSt.processCode,
              processCodeSource: processSt.processCodeSource,
              quantity,
              allocatedQuantity: Math.max(0, Math.round(Number(allocatedTotal) || 0)),
              ctSeconds: Math.max(0, Math.round(Number(record?.ctSeconds) || 0)),
              coverageStartDate,
              coverageEndDate,
              workLogCoverageStartDate: resolveStrictWorkLogCoverageStartDate(record?.workLog),
              workLogCoverageEndDate: resolveStrictWorkLogCoverageEndDate(record?.workLog),
              workLogDisplayDate: normalizeDateKey(record?.workLog?.displayDate),
              bucketQuantity,
              reason: processSt.reason,
              matchedStyleId: (processSt as any).matchedStyleId ?? null,
              matchedProcessId: processSt.matchedProcessId ?? null,
              matchedProcessCode: processSt.matchedProcessCode ?? null,
              matchedProcessName: processSt.matchedProcessName ?? null,
              matchedBuckets: (processSt as any).matchedBuckets ?? [],
            });
          });
        }
      } else {
        hasDirectActualOutputStSeconds = true;
        monthAllocations.forEach(({ monthKey, allocatedTotal }) => {
          if (allocatedTotal <= 0) return;
          const directSeconds = Math.max(
            0,
            Math.round(processSt.stSeconds * allocatedTotal)
          );
          monthlyDirectActualOutputStSecondsByMonthKey.set(
            monthKey,
            (monthlyDirectActualOutputStSecondsByMonthKey.get(monthKey) || 0) +
              directSeconds
          );
          if (includeActualOutputDebug) {
            const debug = ensureActualOutputDebug(factoryId, monthKey);
            debug.directCandidateRecordCount += 1;
            debug.directMatchedRecordCount += 1;
            debug.directCandidateQuantity += Math.max(
              0,
              Math.round(Number(allocatedTotal) || 0)
            );
            debug.directCandidateStSeconds += directSeconds;
            pushActualOutputDebugMatch(debug, {
              workRecordId: toPositiveIntOrNull(record?.id),
              workLogId: toPositiveIntOrNull(record?.workLogId),
              planId,
              assignmentExternalId: resolveOptionalString(plan?.externalId, null),
              assignmentCardExternalId: resolveOptionalString(plan?.cardId, null),
              assignmentOriginOrderId: resolveOptionalString(plan?.originOrderId, null),
              assignmentQuantity: plannedQuantity,
              workerName: resolveOptionalString(record?.worker?.name, null),
              recordStyleId: processSt.recordStyleId,
              resolvedStyleId: processSt.styleId,
              styleIdSource: processSt.styleIdSource,
              styleProcessId: processSt.styleProcessId,
              styleProcessIdSource: processSt.styleProcessIdSource,
              processCode: processSt.processCode,
              processCodeSource: processSt.processCodeSource,
              matchedProcessId: processSt.matchedProcessId ?? null,
              matchedProcessCode: processSt.matchedProcessCode ?? null,
              matchedProcessName: processSt.matchedProcessName ?? null,
              matchedBuckets: (processSt as any).matchedBuckets ?? [],
              bucketQuantity,
              allocatedQuantity: Math.max(0, Math.round(Number(allocatedTotal) || 0)),
              stSeconds: processSt.stSeconds,
              directSeconds,
              coverageStartDate,
              coverageEndDate,
            });
          }
        });
      }
    });

    if (hasDirectActualOutputStSeconds) {
      monthlyDirectActualOutputStSecondsByMonthKey.forEach((seconds, monthKey) => {
        const target = factoryMonthBaseByKey.get(`${factoryId}:${monthKey}`);
        if (!target) return;
        if (includeActualOutputDebug) {
          const debug = ensureActualOutputDebug(factoryId, monthKey);
          debug.directUsedPlanCount += 1;
          debug.directUsedStSeconds += Math.max(0, Math.round(Number(seconds) || 0));
        }
        target.factoryMonthlyActualOutputStSeconds += Math.max(
          0,
          Math.round(Number(seconds) || 0)
        );
      });
      return;
    }

    if (includeActualOutputDebug && planTouchedMonthKeys.size > 0) {
      planTouchedMonthKeys.forEach((monthKey) => {
        const debug = ensureActualOutputDebug(factoryId, monthKey);
        debug.skippedPlanCount += 1;
        if (planActualOutputFailureReasons.size === 0) {
          incrementActualOutputDebugReason(debug, "DIRECT_ST_NOT_AVAILABLE");
        } else {
          planActualOutputFailureReasons.forEach((count, reason) => {
            for (let index = 0; index < count; index += 1) {
              incrementActualOutputDebugReason(debug, reason);
            }
          });
        }
      });
    }
  });

  const resolveFactoryScopeCapacitySecondsForDateRange = ({
    factoryId,
    startDateKey,
    endDateKey,
  }: {
    factoryId: number;
    startDateKey: string;
    endDateKey: string;
  }) =>
    listDateKeysInclusiveForFactoryMonthCapacity(startDateKey, endDateKey).reduce(
      (sum, dateKey) => {
        const employeeIds = employeeIdsByFactoryScopeDateKey.get(`${factoryId}:${dateKey}`);
        if (!employeeIds || employeeIds.size === 0) return sum;
        return sum + employeeIds.size * DEFAULT_FACTORY_DAILY_WORK_SECONDS;
      },
      0
    );

  requestedFactoryIds.forEach((factoryId) => {
    const forecastMeta = factoryScopeForecastMetaByFactoryId.get(factoryId);
    if (!forecastMeta) return;
    const anchorDateKey = normalizeDateKey(forecastMeta.forecastAnchorDateKey);
    const anchorMonthKey = normalizeMonthKey(anchorDateKey?.slice(0, 7));
    let remainingBacklog = Math.max(
      0,
      Math.round(Number(forecastMeta.remainingBacklogStSeconds) || 0)
    );
    let previousCarryOutStSeconds = 0;

    internalMonthKeys.forEach((monthKey) => {
      const target = factoryMonthBaseByKey.get(`${factoryId}:${monthKey}`);
      if (!target) return;
      if (!anchorMonthKey || monthKey < anchorMonthKey) {
        target.monthType = "historical";
        // Past-month planned load represents all known assigned demand, not just the
        // portion that happened to be produced in that month. This keeps plan and
        // actual separate while avoiding a blanket 100% when no assignments remain.
        target.totalEstimatedLoadStSeconds =
          target.factoryMonthlyActualOutputStSeconds + remainingBacklog;
        target.totalEstimatedLoadPercent =
          target.factoryMonthlyCapacitySeconds > 0
            ? Math.round(
                (target.totalEstimatedLoadStSeconds /
                  target.factoryMonthlyCapacitySeconds) *
                  1000
              ) / 10
            : null;
        return;
      }

      target.monthType = monthKey === anchorMonthKey ? "anchor" : "forecast";
      const monthStartDateKey =
        getMonthStartDateKeyForFactoryMonthCapacity(monthKey) || internalStartDateKey;
      const monthEndDateKey =
        getMonthEndDateKeyForFactoryMonthCapacity(monthKey) || internalEndDateKey;
      const forecastStartDateKey =
        monthKey === anchorMonthKey
          ? anchorDateKey
          : resolveSameOrNextWorkingDateKeyForFactoryMonthCapacity({
              fromDateKey: monthStartDateKey,
              holidaySet,
            });
      const forecastAvailableCapacitySeconds =
        forecastStartDateKey && forecastStartDateKey <= monthEndDateKey
          ? resolveFactoryScopeCapacitySecondsForDateRange({
              factoryId,
              startDateKey: forecastStartDateKey,
              endDateKey: monthEndDateKey,
            })
          : 0;
      const forecastWorkingDayCount =
        forecastStartDateKey && forecastStartDateKey <= monthEndDateKey
          ? countWorkingDateKeysInRangeForFactoryMonthCapacity({
              startDateKey: forecastStartDateKey,
              endDateKey: monthEndDateKey,
              holidaySet,
            })
          : 0;
      const carryInStSeconds = monthKey === anchorMonthKey ? 0 : previousCarryOutStSeconds;
      const backlogEntering = monthKey === anchorMonthKey ? remainingBacklog : carryInStSeconds;
      const forecastLoadStSeconds = Math.max(
        0,
        Math.min(backlogEntering, forecastAvailableCapacitySeconds)
      );
      const carryOutStSeconds = Math.max(
        0,
        backlogEntering - forecastAvailableCapacitySeconds
      );
      previousCarryOutStSeconds = carryOutStSeconds;
      target.forecastAvailableCapacitySeconds = forecastAvailableCapacitySeconds;
      target.forecastWorkingDayCount = forecastWorkingDayCount;
      target.forecastLoadStSeconds = forecastLoadStSeconds;
      target.forecastLoadPercent =
        forecastAvailableCapacitySeconds > 0
          ? Math.round(
              (forecastLoadStSeconds / forecastAvailableCapacitySeconds) * 1000
            ) / 10
          : null;
      target.carryInStSeconds = carryInStSeconds;
      target.carryOutStSeconds = carryOutStSeconds;
      target.totalEstimatedLoadStSeconds =
        target.factoryMonthlyActualOutputStSeconds + forecastLoadStSeconds;
      target.totalEstimatedLoadPercent =
        target.factoryMonthlyCapacitySeconds > 0
          ? Math.round(
              (target.totalEstimatedLoadStSeconds /
                target.factoryMonthlyCapacitySeconds) *
                1000
            ) / 10
          : null;
    });
  });

  const rows = Array.from(factoryMonthBaseByKey.values())
    .sort((left, right) => {
      const factoryScopeCompare = Number(left.factoryId) - Number(right.factoryId);
      if (factoryScopeCompare !== 0) return factoryScopeCompare;
      return left.monthKey.localeCompare(right.monthKey);
    })
    .map((row) => {
      const averageHeadcount =
        row.workingDayCount > 0
          ? Math.round((row.headcountDayUnits / row.workingDayCount) * 10) / 10
          : 0;
      const actualOutputPercent =
        row.factoryMonthlyCapacitySeconds > 0
          ? Math.round(
              (row.factoryMonthlyActualOutputStSeconds /
                row.factoryMonthlyCapacitySeconds) *
                1000
            ) / 10
          : null;
      const actualOutputDebug = includeActualOutputDebug
        ? {
            ...(actualOutputDebugByFactoryMonthKey.get(`${row.factoryId}:${row.monthKey}`) ||
              {
                factoryId: row.factoryId,
                monthKey: row.monthKey,
                directCandidateRecordCount: 0,
                directMatchedRecordCount: 0,
                directFailedRecordCount: 0,
                invalidCoverageRecordCount: 0,
                emptyMonthAllocationRecordCount: 0,
                directCandidateQuantity: 0,
                directCandidateStSeconds: 0,
                directUsedPlanCount: 0,
                directUsedStSeconds: 0,
                skippedPlanCount: 0,
                skipReasonCounts: {},
                sampleFailures: [],
                sampleMatches: [],
              }),
            actualOutputNumeratorStSeconds: row.factoryMonthlyActualOutputStSeconds,
            actualOutputDenominatorCapacitySeconds: row.factoryMonthlyCapacitySeconds,
            actualOutputFormula:
              "actualOutputPercent = factoryMonthlyActualOutputStSeconds / factoryMonthlyCapacitySeconds * 100",
            actualOutputDenominatorSource:
              "active factory employees x working days x 8h",
            actualOutputDenominatorZeroReason:
              row.factoryMonthlyCapacitySeconds > 0
                ? null
                : row.workingDayCount <= 0
                  ? "WORKING_DAY_COUNT_ZERO"
                  : row.defaultCapacityWorkerDayCount <= 0
                    ? "NO_ACTIVE_FACTORY_EMPLOYEES"
                    : "CAPACITY_SECONDS_ZERO",
            actualOutputNumeratorZeroReason:
              row.factoryMonthlyActualOutputStSeconds > 0
                ? null
                : row.orphanWorkRecordCount > 0
                  ? "MATCHED_PLAN_RECORD_ST_SECONDS_ZERO_OR_ORPHAN_RECORDS_PRESENT"
                  : "MATCHED_PLAN_RECORD_ST_SECONDS_ZERO",
            workingDayCount: row.workingDayCount,
            headcountDayUnits: row.headcountDayUnits,
            averageHeadcount,
            factoryMonthlyCapacitySeconds: row.factoryMonthlyCapacitySeconds,
            factoryMonthlyAttendanceSeconds: row.factoryMonthlyAttendanceSeconds,
            factoryMonthlyDefaultCapacitySeconds: row.factoryMonthlyDefaultCapacitySeconds,
            attendanceWorkerDayCount: row.attendanceWorkerDayCount,
            defaultCapacityWorkerDayCount: row.defaultCapacityWorkerDayCount,
            factoryMonthlyActualOutputStSeconds: row.factoryMonthlyActualOutputStSeconds,
            actualOutputPercent,
            actualOutputRecordedThroughDateKey: row.actualOutputRecordedThroughDateKey,
            orphanWorkRecordCount: row.orphanWorkRecordCount,
          }
        : null;
      return {
        factoryId: row.factoryId,
        monthKey: row.monthKey,
        workingDayCount: row.workingDayCount,
        averageHeadcount,
        factoryMonthlyCapacitySeconds: row.factoryMonthlyCapacitySeconds,
        factoryMonthlyAttendanceSeconds: row.factoryMonthlyAttendanceSeconds,
        factoryMonthlyDefaultCapacitySeconds: row.factoryMonthlyDefaultCapacitySeconds,
        attendanceWorkerDayCount: row.attendanceWorkerDayCount,
        defaultCapacityWorkerDayCount: row.defaultCapacityWorkerDayCount,
        factoryMonthlyActualOutputStSeconds: row.factoryMonthlyActualOutputStSeconds,
        actualOutputPercent,
        ...(includeActualOutputDebug ? { actualOutputDebug } : {}),
        actualOutputRecordedThroughDateKey:
          row.actualOutputRecordedThroughDateKey,
        orphanWorkRecordCount: row.orphanWorkRecordCount,
        latestActualCoverageEndDateKey: row.latestActualCoverageEndDateKey,
        forecastAnchorDateKey: row.forecastAnchorDateKey,
        forecastAvailableCapacitySeconds: row.forecastAvailableCapacitySeconds,
        forecastWorkingDayCount: row.forecastWorkingDayCount,
        forecastLoadStSeconds: row.forecastLoadStSeconds,
        forecastLoadPercent: row.forecastLoadPercent,
        carryInStSeconds: row.carryInStSeconds,
        carryOutStSeconds: row.carryOutStSeconds,
        totalEstimatedLoadStSeconds: row.totalEstimatedLoadStSeconds,
        totalEstimatedLoadPercent: row.totalEstimatedLoadPercent,
        monthType: row.monthType,
        factoryScopeRemainingBacklogStSeconds:
          factoryScopeForecastMetaByFactoryId.get(Number(row.factoryId))?.remainingBacklogStSeconds ?? 0,
        stUnknownAssignmentCount:
          factoryScopeForecastMetaByFactoryId.get(Number(row.factoryId))?.stUnknownAssignmentCount ?? 0,
        // Assignments with actual recorded work whose progress ratio could not be
        // computed (e.g. assignmentCtSnapshot processes missing styleProcessId - see
        // the comment above isProgressUnknown). Excluded from
        // factoryScopeRemainingBacklogStSeconds rather than guessed at, so the forecast can
        // under-count but never silently re-inflate to the full planned ST.
        progressUnknownAssignments:
          factoryScopeProgressUnknownAssignmentsByFactoryId.get(Number(row.factoryId)) || [],
        progressUnknownAssignmentCount:
          factoryScopeForecastMetaByFactoryId.get(Number(row.factoryId))?.progressUnknownAssignmentCount ?? 0,
      };
    });

  return {
    monthKeys: requestedMonthKeys,
    rows,
    ...(includeActualOutputDebug && actualOutputRequestDiagnostics
      ? { actualOutputDiagnostics: actualOutputRequestDiagnostics }
      : {}),
  };
};
