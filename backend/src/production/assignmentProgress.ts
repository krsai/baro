import {
  ASSIGNMENT_PLAN_SELECT_CORE,
  ASSIGNMENT_PLAN_SELECT_LEGACY,
  ASSIGNMENT_PLAN_SELECT_WITH_CLOSE,
  ASSIGNMENT_PLAN_SELECT_WITH_CLOSE_LEGACY,
  ASSIGNMENT_PLAN_SELECT_WITH_SCHEDULE_REALIZATION,
  BUSINESS_TIME_ZONE,
  calculateRemainingStTotalSecondsFromProcessProgress,
  countDateRangeDaysInclusiveForAssignmentSchedule,
  findAssignmentPlansWithSelectFallback,
  loadAssignmentPlanProgressWorkRows,
  normalizeAssignmentCtSnapshot,
  normalizeDateKey,
  normalizeProcessGenderScope,
  resolveAssignmentCtSnapshotInput,
  resolveAssignmentPlanRequiredProcessApplicableQuantities,
  resolveAssignmentPlanRequiredProcessGroups,
  resolveAssignmentProcessGroupTotals,
  resolveAssignmentQuantity,
  resolveCreditedProcessQuantity,
  resolveNextWorkingDateKeyForAssignmentSchedule,
  resolveNormalizedAssignmentCtSnapshot,
  resolvePersistedAssignmentPlanStTotalSeconds,
  resolveProducedQtyFromProcessKeyTotals,
  resolveTotalExpectedQuantityForRequiredProcesses,
  resolveWorkRecordEffectiveCoverageEndDate,
  resolveWorkRecordEffectiveCoverageStartDate,
  resolveWorkRecordProcessBucketKeyForAssignmentSchedule,
  shiftDateKeyByDaysForAssignmentSchedule,
  toDateKeyInTimeZone,
  toIsoDateStringOrNull,
  toOptionalDateValue,
  toOptionalNonNegativeInt,
  toSignedInt,
} from './assignmentProgressCore';
import { Prisma } from '@prisma/client';
import { displayProductionProgress } from '../services/productionProgress';
import { calculateAssignmentAtProgress, loadAssignmentAtPredictions } from './assignmentAtProgress';
import { ensureArray, resolveOptionalString, toPositiveIntOrNull } from '../utils/common';
import { invalidAssignmentProcessRefIds, invalidProductionProcessRefIds } from '../utils/assignmentSnapshotIntegrity';
import { missingProcessRecords } from '../services/missingProcessRecords';
import { prisma } from '../db';

export const resolveAssignmentPlanClosedQty = (plan: any) =>
  toOptionalNonNegativeInt(plan?.closedQty, toOptionalNonNegativeInt(plan?.finalQuantity, null));


export const resolveAssignmentPlanClosedAtValue = (plan: any) =>
  toOptionalDateValue(plan?.closedAt, toOptionalDateValue(plan?.completedAt, null));


const resolveAssignmentPlanCompletionDateValue = (plan: any) =>
  toOptionalDateValue(
    plan?.productionCompletedAt,
    resolveAssignmentPlanClosedAtValue(plan)
  );


export const resolveAssignmentPlanPayrollLockMonth = (plan: any) => {
  const completionDate = resolveAssignmentPlanCompletionDateValue(plan);
  const completionDateKey = completionDate
    ? toDateKeyInTimeZone(completionDate, BUSINESS_TIME_ZONE)
    : null;
  return completionDateKey ? completionDateKey.slice(0, 7) : null;
};


export const resolveAssignmentPlanCloseMode = ({
  closedQty,
  targetQty,
}: {
  closedQty: number | null;
  targetQty: number | null;
}): "FULL" | "SHORT" | "OVER" | null => {
  if (closedQty == null) return null;
  if (targetQty == null || targetQty <= 0) return "FULL";
  if (closedQty === targetQty) return "FULL";
  if (closedQty < targetQty) return "SHORT";
  return "OVER";
};


export const resolveAssignmentPlanCloseBasis = (plan: any): "QC_BASED" | "MANUAL" | null => {
  const basis = resolveOptionalString(plan?.closeBasis, null);
  if (basis === "QC_BASED" || basis === "MANUAL") return basis;
  return null;
};

export const resolveAssignmentPlanLatestQcDate = (plan: any) =>
  normalizeDateKey(plan?.latestQcDate) || null;


export const resolveAssignmentPlanQcPassedTotal = (plan: any) =>
  Math.max(0, Math.round(Number(plan?.qcPassedTotal ?? 0) || 0));

export const loadLockedPayrollMonthSet = async (
  orgId: number,
  monthKeys: string[],
  db: any = prisma
): Promise<Set<string>> => {
  // PayrollSnapshot is currently a production-allowance-only snapshot. It must
  // not lock assignments or work records until final payroll is implemented.
  void orgId;
  void monthKeys;
  void db;
  return new Set<string>();
};


export const ASSIGNMENT_FORECAST_BASIS_UNAVAILABLE = "UNAVAILABLE";

const ASSIGNMENT_FORECAST_BASIS_WORKLOG_RATIO = "WORKLOG_RATIO";

const ASSIGNMENT_CONFIDENCE_UNAVAILABLE = "UNAVAILABLE";

const ASSIGNMENT_CONFIDENCE_LOW = "LOW";

const ASSIGNMENT_CONFIDENCE_MEDIUM = "MEDIUM";

const ASSIGNMENT_CONFIDENCE_HIGH = "HIGH";

export const ASSIGNMENT_STATUS_IN_PROGRESS = "IN_PROGRESS";

export const ASSIGNMENT_STATUS_REVIEW_REQUIRED = "REVIEW_REQUIRED";

export const ASSIGNMENT_STATUS_PRODUCTION_COMPLETED = "PRODUCTION_COMPLETED";


type AssignmentPlanWorkStats = {
  processTotalsByKey: Map<string, number>;
  dailyProcessTotalsByDate: Map<string, Map<string, number>>;
  firstWorkDate: string | null;
  lastWorkDate: string | null;
  hasRangeCoverage: boolean;
  records: any[];
};


const SCHEDULER_PROGRESS_IMBALANCE_WARNING_THRESHOLD = 0.2;


const resolveWorklogRatioConfidence = ({
  producedQty,
  planQty,
  elapsedDays,
  isProxy = false,
}: {
  producedQty: number;
  planQty: number | null;
  elapsedDays: number | null;
  isProxy?: boolean;
}): "HIGH" | "MEDIUM" | "LOW" | "UNAVAILABLE" => {
  const normalizedProducedQty = Math.max(0, Math.round(Number(producedQty) || 0));
  if (normalizedProducedQty <= 0) return ASSIGNMENT_CONFIDENCE_UNAVAILABLE;

  const normalizedPlanQty =
    planQty != null && Number.isFinite(planQty) && planQty > 0
      ? Math.round(planQty)
      : null;
  const normalizedElapsedDays =
    elapsedDays != null && Number.isFinite(elapsedDays) && elapsedDays > 0
      ? Math.round(elapsedDays)
      : 1;

  let confidence: "HIGH" | "MEDIUM" | "LOW" | "UNAVAILABLE" =
    ASSIGNMENT_CONFIDENCE_LOW;
  const producedRatio =
    normalizedPlanQty && normalizedPlanQty > 0
      ? normalizedProducedQty / normalizedPlanQty
      : null;

  if (producedRatio != null && producedRatio < 0.1) {
    confidence = ASSIGNMENT_CONFIDENCE_LOW;
  } else if (normalizedElapsedDays >= 7) {
    confidence =
      producedRatio != null && producedRatio >= 0.3
        ? ASSIGNMENT_CONFIDENCE_HIGH
        : ASSIGNMENT_CONFIDENCE_MEDIUM;
  } else if (normalizedElapsedDays >= 3) {
    confidence = ASSIGNMENT_CONFIDENCE_MEDIUM;
  } else {
    confidence = ASSIGNMENT_CONFIDENCE_LOW;
  }

  if (isProxy) {
    return ASSIGNMENT_CONFIDENCE_LOW;
  }
  return confidence;
};


export const buildAssignmentPlanProgressRows = async (
  orgId: number,
  externalIds: string[] = [],
  { includeQuantityReviewDetails = false, db = prisma as Prisma.TransactionClient, useProcessQuantities = false } = {}
) => {
  const normalizedExternalIds = Array.from(
    new Set(
      ensureArray(externalIds)
        .map((value) => resolveOptionalString(value, null))
        .filter((value): value is string => Boolean(value))
    )
  );

  const plans = await findAssignmentPlansWithSelectFallback({
    where: {
      orgId,
      ...(normalizedExternalIds.length > 0
        ? { externalId: { in: normalizedExternalIds } }
        : {}),
    },
    orderBy: [{ factoryId: "asc" }, { startIndex: "asc" }, { id: "asc" }],
    selectAttempts: [
      ASSIGNMENT_PLAN_SELECT_WITH_SCHEDULE_REALIZATION,
      ASSIGNMENT_PLAN_SELECT_WITH_CLOSE,
      ASSIGNMENT_PLAN_SELECT_CORE,
      ASSIGNMENT_PLAN_SELECT_WITH_CLOSE_LEGACY,
      ASSIGNMENT_PLAN_SELECT_LEGACY,
    ],
    context: "buildAssignmentPlanProgressRows",
    db,
  });
  if (plans.length === 0) return [];

  const stateAssignmentsByExternalId = new Map<string, any>();
  const factoryIds = Array.from(
    new Set(
      plans
        .map((plan) => Number(plan?.factoryId))
        .filter((factoryId) => Number.isSafeInteger(factoryId) && factoryId > 0)
    )
  );
  const payrollLockMonthByPlanId = new Map<number, string>();
  plans.forEach((plan) => {
    const monthKey = resolveAssignmentPlanPayrollLockMonth(plan);
    if (monthKey) payrollLockMonthByPlanId.set(Number(plan.id), monthKey);
  });
  const holidayModel = (db as any).organizationHoliday;
  // These reads depend only on scoped plans, not on each other's results.
  const [factoryScopeRows, holidayRows, workRows, payrollLockedMonthSet, invalidProcessPlanIds, atPredictions] = await Promise.all([
    factoryIds.length > 0
      ? db.factory.findMany({
          where: { id: { in: factoryIds } },
          select: { id: true, name: true },
        })
      : Promise.resolve([]),
    holidayModel && typeof holidayModel.findMany === "function"
      ? holidayModel.findMany({
          where: { orgId },
          select: { holidayDate: true },
        }).catch(() => [])
      : Promise.resolve([]),
    loadAssignmentPlanProgressWorkRows({
      orgId,
      plans,
      stateAssignmentsByExternalId,
      context: "buildAssignmentPlanProgressRows",
      db,
    }),
    loadLockedPayrollMonthSet(orgId, Array.from(payrollLockMonthByPlanId.values()), db),
    invalidAssignmentProcessRefIds(db, orgId, plans),
    useProcessQuantities ? null : loadAssignmentAtPredictions(db, orgId, plans),
  ]);
  const factoryNameById = new Map(
    factoryScopeRows.map((factoryScope) => [Number(factoryScope.id), resolveOptionalString(factoryScope.name, "") || ""])
  );
  const holidaySet = new Set<string>(
    ensureArray(holidayRows)
      .map((row) => normalizeDateKey(row?.holidayDate))
      .filter((value): value is string => Boolean(value))
  );
  const orphanWorkRecordCountByFactoryScope = new Map<number, number>();

  const statsByPlanId = new Map<number, AssignmentPlanWorkStats>();
  const sumByPlanId = new Map<number, number>();
  // Tracks the distinct set of WorkRecord months per plan so a zero-quantity
  // overflow assignment (AGENTS.md 40번) can be judged "fully settled" once
  // every one of its linked work-record months has a payroll snapshot -
  // separate from payrollLockMonthByPlanId above, which only tracks a single
  // nominal completion month and would stay empty for these plans.
  const workRecordMonthsByPlanId = new Map<number, Set<string>>();
  const getStats = (planId: number): AssignmentPlanWorkStats => {
    const existing = statsByPlanId.get(planId);
    if (existing) return existing;
    const next: AssignmentPlanWorkStats = {
      processTotalsByKey: new Map<string, number>(),
      dailyProcessTotalsByDate: new Map<string, Map<string, number>>(),
      firstWorkDate: null,
      lastWorkDate: null,
      hasRangeCoverage: false,
      records: [],
    };
    statsByPlanId.set(planId, next);
    return next;
  };

  workRows.forEach((record) => {
    const planId = toPositiveIntOrNull(record?.assignmentPlanId);
    if (!planId) return;
    const quantity = Math.max(0, Math.round(Number(record?.quantity ?? 0)));
    if (quantity <= 0) return;

    const stats = getStats(planId);
    stats.records.push({
      id: record?.id ?? null,
      workLogId: toPositiveIntOrNull(record?.workLogId),
      workDate: normalizeDateKey(record?.workLog?.displayDate) || null,
      coverageStartDate: resolveWorkRecordEffectiveCoverageStartDate(record),
      coverageEndDate: resolveWorkRecordEffectiveCoverageEndDate(record),
      workerName: record?.isOutsourced === true
        ? resolveOptionalString(record?.outsourcingPartner?.name, "외주")
        : resolveOptionalString(record?.worker?.name, null),
      isOutsourced: record?.isOutsourced === true,
      styleProcessId: toPositiveIntOrNull(record?.styleProcessId),
      processCode: resolveOptionalString(record?.styleProcess?.processCode, null),
      processName: resolveOptionalString(record?.styleProcess?.processName, null),
      quantity,
    });
    const processKey = resolveWorkRecordProcessBucketKeyForAssignmentSchedule(record);
    if (!processKey) {
      console.warn(
        `[assignment-plan-progress] orgId=${orgId} assignmentPlanId=${planId} skipped workRecordId=${record?.id ?? "-"} without WorkRecord.styleProcessId`
      );
      return;
    }
    sumByPlanId.set(planId, (sumByPlanId.get(planId) || 0) + quantity);
    stats.processTotalsByKey.set(
      processKey,
      (stats.processTotalsByKey.get(processKey) || 0) + quantity
    );

    const coverageStartDate =
      resolveWorkRecordEffectiveCoverageStartDate(record);
    const coverageEndDate =
      resolveWorkRecordEffectiveCoverageEndDate(record);
    if (coverageStartDate && (!stats.firstWorkDate || coverageStartDate < stats.firstWorkDate)) {
      stats.firstWorkDate = coverageStartDate;
    }
    if (coverageEndDate && (!stats.lastWorkDate || coverageEndDate > stats.lastWorkDate)) {
      stats.lastWorkDate = coverageEndDate;
    }
    const workRecordMonthKey = coverageEndDate ? coverageEndDate.slice(0, 7) : null;
    if (workRecordMonthKey) {
      const monthSet = workRecordMonthsByPlanId.get(planId) ?? new Set<string>();
      monthSet.add(workRecordMonthKey);
      workRecordMonthsByPlanId.set(planId, monthSet);
    }
    if (
      coverageStartDate &&
      coverageEndDate &&
      coverageStartDate !== coverageEndDate
    ) {
      stats.hasRangeCoverage = true;
    }
    const entryMode =
      resolveOptionalString(record?.workLog?.entryMode, "")?.toLowerCase?.() || "";
    if (entryMode === "period_summary") {
      stats.hasRangeCoverage = true;
    }

    const workDateKey = coverageEndDate;
    if (!workDateKey) return;
    const byDate =
      stats.dailyProcessTotalsByDate.get(workDateKey) || new Map<string, number>();
    byDate.set(processKey, (byDate.get(processKey) || 0) + quantity);
    stats.dailyProcessTotalsByDate.set(workDateKey, byDate);
  });

  const allWorkRecordMonths = Array.from(
    new Set(
      Array.from(workRecordMonthsByPlanId.values()).flatMap((monthSet) =>
        Array.from(monthSet)
      )
    )
  );
  const workRecordPayrollLockedMonthSet = await loadLockedPayrollMonthSet(
    orgId,
    allWorkRecordMonths, db
  );

  // Only recheck rows that failed the full time-snapshot check. Production
  // identities remain strict; ST cost/reference errors stay in capacity checks.
  const invalidProductionPlanIds = await invalidProductionProcessRefIds(db, orgId, plans.filter(plan => invalidProcessPlanIds.has(plan.id)));
  const rows = plans.map((plan) => {
    const planId = Number(plan.id);
    const stats = statsByPlanId.get(planId) || {
      processTotalsByKey: new Map<string, number>(),
      dailyProcessTotalsByDate: new Map<string, Map<string, number>>(),
      firstWorkDate: null,
      lastWorkDate: null,
      hasRangeCoverage: false,
      records: [],
    };
    const hasInvalidProcessReferences = invalidProcessPlanIds.has(plan.id);
    const hasInvalidProductionProcessReferences = invalidProductionPlanIds.has(plan.id);
    const requiredProcessGroups = resolveAssignmentPlanRequiredProcessGroups(plan);
    const applicableQuantityByKey = resolveAssignmentPlanRequiredProcessApplicableQuantities(plan);
    const plannedQuantity = resolveAssignmentQuantity(plan);
    const baselineQuantityRaw =
      plannedQuantity != null && plannedQuantity > 0 ? plannedQuantity : null;
    const ctSnapshotRaw = resolveAssignmentCtSnapshotInput(plan);
    const ctSnapshot = (() => {
      if (!ctSnapshotRaw) return null;
      if (typeof ctSnapshotRaw === "string") {
        try {
          const parsed = JSON.parse(ctSnapshotRaw);
          return normalizeAssignmentCtSnapshot(parsed);
        } catch {
          return null;
        }
      }
      return normalizeAssignmentCtSnapshot(ctSnapshotRaw);
    })();
    const processCountFromSnapshot =
      Array.isArray(ctSnapshot?.processes) && ctSnapshot.processes.length > 0
        ? ctSnapshot.processes.length
        : null;
    const processCountFromRecords =
      stats.processTotalsByKey.size > 0 ? stats.processTotalsByKey.size : null;
    const processCount = processCountFromSnapshot ?? processCountFromRecords;
    const processGroupTotals = resolveAssignmentProcessGroupTotals({
      processTotalsByKey: stats.processTotalsByKey,
      processKeyGroups: requiredProcessGroups,
      applicableQuantityByKey,
      plannedQuantity: baselineQuantityRaw,
    });
    const totalExpected = resolveTotalExpectedQuantityForRequiredProcesses({
      requiredProcessGroups,
      applicableQuantityByKey,
      plannedQuantity: baselineQuantityRaw,
      processCount,
    });
    const totalDone = sumByPlanId.get(planId) || 0;
    const isMarkedCompleted = plan?.isCompleted === true;
    const producedQuantity = resolveProducedQtyFromProcessKeyTotals({
      processTotalsByKey: stats.processTotalsByKey,
      processKeyGroups: requiredProcessGroups,
      applicableQuantityByKey,
      plannedQuantity: baselineQuantityRaw,
    });
    const remainingQty =
      baselineQuantityRaw == null
        ? null
        : Math.max(0, baselineQuantityRaw - producedQuantity);
    const overflowQuantity =
      baselineQuantityRaw == null ? 0 : Math.max(0, producedQuantity - baselineQuantityRaw);
    // requiredProcessGroups comes from assignmentCtSnapshot.processes[].styleProcessId.
    // Some persisted snapshots have processCode/name but a null styleProcessId per
    // process (a known data gap - see AGENTS.md), which makes requiredProcessGroups
    // resolve to [] and producedQuantity always compute as 0 regardless of how much
    // work was actually recorded. producedQuantity/remainingQty/overflowQuantity below
    // are left as-is (other UI depends on them), but the RATIO must not treat that 0
    // as "0% done" - otherwise Math.min(producedRatio, operationalProgressRatio) pins
    // progress to zero and the plan's full planned ST re-enters the forecast backlog
    // even at 88%+ real completion.
    const isProcessGroupUnavailable = requiredProcessGroups.length === 0 && totalDone > 0;
    const producedRatio =
      isMarkedCompleted
        ? 1
        : isProcessGroupUnavailable
          ? null
          : baselineQuantityRaw != null && baselineQuantityRaw > 0
            ? Math.min(1, Math.max(0, producedQuantity / baselineQuantityRaw))
            : null;
    const operationalProgressRatio =
      totalExpected != null && totalExpected > 0
        ? Math.max(0, resolveCreditedProcessQuantity({
            processTotalsByKey: stats.processTotalsByKey, requiredProcessGroups,
            applicableQuantityByKey, plannedQuantity: baselineQuantityRaw, fallbackTotal: totalDone,
          }) / totalExpected)
        : isMarkedCompleted
          ? 1
          : null;
    const ratioProgressForRemainingRatio = isMarkedCompleted
      ? 1
      : producedRatio != null && operationalProgressRatio != null
        ? Math.min(producedRatio, operationalProgressRatio)
        : producedRatio ?? operationalProgressRatio ?? null;
    // Neither ratio could be computed even though totalDone > 0 - do not silently
    // treat this as "0% done" (full planned ST) or exclude it either; surface it so
    // the frontend can show a "확인 필요" state instead of guessing.
    const ratioProgressUnknownCandidate =
      !isMarkedCompleted && ratioProgressForRemainingRatio == null && totalDone > 0;
    const progressImbalanceGapRatio =
      producedRatio != null && operationalProgressRatio != null
        ? Math.max(0, operationalProgressRatio - producedRatio)
        : 0;
    const hasProgressImbalanceWarning =
      progressImbalanceGapRatio >=
      SCHEDULER_PROGRESS_IMBALANCE_WARNING_THRESHOLD;
    const hasWorkProgressReachedCompletion =
      totalExpected != null && totalExpected > 0 && totalDone >= totalExpected;
    const hasExactProcessCompletion = Boolean(
      !hasInvalidProductionProcessReferences &&
      baselineQuantityRaw != null &&
        baselineQuantityRaw > 0 &&
        processCount != null &&
        processCount > 0 &&
        processGroupTotals.length === processCount &&
        producedQuantity >= baselineQuantityRaw &&
        processGroupTotals.every((value) => value === producedQuantity)
    );
    // Raw (un-normalized) recorded quantity per process for human review, paired
    // with that process's OWN applicableQuantity (the male/female sub-quantity
    // for a gender-restricted process, or the full plannedQuantity for UNISEX -
    // see AGENTS.md 2026-08-19) as the target to compare against. Deliberately
    // NOT processGroupTotals[index] (that's normalized into blended terms for
    // the internal producedQuantity/ratio math) - a reviewer needs to see the
    // real recorded number next to the real target, e.g. "225 target / 510
    // recorded" for a MALE_ONLY process with legacy pre-gender-split records.
    const reviewProcessTotals = ensureArray(ctSnapshot?.processes).map((process, index) => {
      const processId = toPositiveIntOrNull(process?.styleProcessId);
      const group = processId ? [`style-process:${processId}`] : [];
      const rawQuantity = group.reduce(
        (max, key) =>
          Math.max(max, Math.max(0, Math.round(Number(stats.processTotalsByKey.get(key) || 0)))),
        0
      );
      return {
        styleProcessId: toPositiveIntOrNull(process?.styleProcessId),
        processCode: resolveOptionalString(process?.processCode ?? process?.code, null),
        processName: resolveOptionalString(process?.processName ?? process?.name, null),
        genderScope: normalizeProcessGenderScope(process?.genderScope),
        applicableQuantity:
          toOptionalNonNegativeInt(process?.applicableQuantity, null) ?? baselineQuantityRaw ?? 0,
        quantity: rawQuantity,
      };
    });
    const operationalProgressPercent =
      operationalProgressRatio == null
        ? null
        : Math.max(0, Math.round(operationalProgressRatio * 100));
    const atProgress = atPredictions && calculateAssignmentAtProgress({
      processes: hasInvalidProductionProcessReferences ? [] : ensureArray(ctSnapshot?.processes),
      plannedQuantity: baselineQuantityRaw, processTotalsByKey: stats.processTotalsByKey,
      predictions: atPredictions, styleId: Number(plan.styleId),
      stProcesses: ensureArray(plan?.assignmentStSnapshot?.processes),
    });
    const progressPercent = useProcessQuantities ? operationalProgressPercent
      : atProgress?.atProgressRatio == null ? null : atProgress.atProgressRatio * 100;
    const plannedStTotalSeconds = resolvePersistedAssignmentPlanStTotalSeconds(plan);
    const isStUnknown =
      plannedStTotalSeconds == null || plannedStTotalSeconds <= 0;
    // calculateRemainingStTotalSecondsFromProcessProgress only reads
    // assignmentStSnapshot.processes[] (styleProcessId/stSeconds/
    // applicableQuantity) and already returns null on its own for an
    // empty/invalid snapshot. It never reads bucketQuantity, so gating this
    // call on that top-level field being present is wrong: plans whose
    // snapshot was last rewritten by the process-version-boundaries path use
    // a different top-level shape (no bucketQuantity) even though their
    // processes[] is perfectly valid, and used to be forced into the coarser
    // ratio-based fallback below for no real reason - see AGENTS.md.
    const exactRemainingStTotalSeconds = calculateRemainingStTotalSecondsFromProcessProgress({
      processTotalsByKey: stats.processTotalsByKey,
      processKeyGroups: requiredProcessGroups,
      plannedQuantity: baselineQuantityRaw ?? 0,
      assignmentStSnapshot: plan?.assignmentStSnapshot,
    });
    const isStSnapshotMissing =
      ensureArray(plan?.assignmentStSnapshot?.processes).length === 0;
    const progressForRemainingRatio =
      isMarkedCompleted
        ? 1
        : exactRemainingStTotalSeconds != null &&
            plannedStTotalSeconds != null &&
            plannedStTotalSeconds > 0
          ? Math.max(
              0,
              Math.min(1, 1 - exactRemainingStTotalSeconds / plannedStTotalSeconds)
            )
          : ratioProgressForRemainingRatio;
    const isProgressUnknown =
      hasInvalidProcessReferences || isStSnapshotMissing ||
      (ratioProgressUnknownCandidate && exactRemainingStTotalSeconds == null);
    const schedulerProgressPercent =
      progressForRemainingRatio == null
        ? null
        : Math.min(100, Math.round(progressForRemainingRatio * 100));
    const remainingStTotalSeconds =
      plannedStTotalSeconds == null
        ? null
        : isProgressUnknown
          ? null
          : exactRemainingStTotalSeconds != null
            ? exactRemainingStTotalSeconds
            : progressForRemainingRatio == null
            ? plannedStTotalSeconds
            : Math.max(
                0,
                Math.round(
                  plannedStTotalSeconds *
                    (progressForRemainingRatio >= 1
                      ? 0
                      : 1 - progressForRemainingRatio)
                )
              );
    const completedStTotalSeconds =
      plannedStTotalSeconds == null || remainingStTotalSeconds == null
        ? null
        : Math.max(0, plannedStTotalSeconds - remainingStTotalSeconds);

    const firstWorkDate = stats.firstWorkDate;
    const lastWorkDate = stats.lastWorkDate;
    const elapsedDays =
      firstWorkDate && lastWorkDate
        ? countDateRangeDaysInclusiveForAssignmentSchedule(firstWorkDate, lastWorkDate)
        : null;

    const canForecast =
      producedQuantity > 0 &&
      remainingQty != null &&
      firstWorkDate != null &&
      lastWorkDate != null &&
      elapsedDays != null &&
      elapsedDays > 0;
    const forecastDays =
      canForecast && remainingQty != null
        ? Math.max(
            0,
            Math.ceil((elapsedDays! * Math.max(0, remainingQty)) / Math.max(1, producedQuantity))
          )
        : null;
    const forecastCompletedDateKey =
      canForecast && forecastDays != null
        ? shiftDateKeyByDaysForAssignmentSchedule(lastWorkDate, forecastDays)
        : null;
    const forecastBasis = canForecast
      ? ASSIGNMENT_FORECAST_BASIS_WORKLOG_RATIO
      : ASSIGNMENT_FORECAST_BASIS_UNAVAILABLE;

    let actualProducedCompletedDateKey: string | null = null;
    let actualProducedCompletedIsProxy = false;
    const dailyProducedQuantities: Array<{ date: string; quantity: number }> = [];
    const cumulativeDailyProcessTotalsByKey = new Map<string, number>();
    let previousDailyProducedQuantity = 0;
    Array.from(stats.dailyProcessTotalsByDate.keys()).sort((a, b) => a.localeCompare(b)).forEach((dateKey) => {
      const dailyTotals = stats.dailyProcessTotalsByDate.get(dateKey);
      dailyTotals?.forEach((value, processKey) => {
        cumulativeDailyProcessTotalsByKey.set(
          processKey,
          (cumulativeDailyProcessTotalsByKey.get(processKey) || 0) + Math.max(0, Math.round(Number(value) || 0))
        );
      });
      const cumulativeProducedQuantity = resolveProducedQtyFromProcessKeyTotals({
        processTotalsByKey: cumulativeDailyProcessTotalsByKey,
        processKeyGroups: requiredProcessGroups,
        applicableQuantityByKey,
        plannedQuantity: baselineQuantityRaw,
      });
      const dailyProducedQuantity = Math.max(0, cumulativeProducedQuantity - previousDailyProducedQuantity);
      if (dailyProducedQuantity > 0) dailyProducedQuantities.push({ date: dateKey, quantity: dailyProducedQuantity });
      previousDailyProducedQuantity = Math.max(previousDailyProducedQuantity, cumulativeProducedQuantity);
    });
    if (
      baselineQuantityRaw != null &&
      baselineQuantityRaw > 0 &&
      producedQuantity >= baselineQuantityRaw
    ) {
      if (stats.hasRangeCoverage) {
        actualProducedCompletedDateKey = lastWorkDate;
        actualProducedCompletedIsProxy = Boolean(actualProducedCompletedDateKey);
      } else {
        const cumulativeProcessTotalsByKey = new Map<string, number>();
        const sortedDateKeys = Array.from(stats.dailyProcessTotalsByDate.keys()).sort((a, b) =>
          a.localeCompare(b)
        );
        for (const dateKey of sortedDateKeys) {
          const dailyTotals = stats.dailyProcessTotalsByDate.get(dateKey);
          if (!dailyTotals) continue;
          dailyTotals.forEach((value, processKey) => {
            cumulativeProcessTotalsByKey.set(
              processKey,
              (cumulativeProcessTotalsByKey.get(processKey) || 0) +
                Math.max(0, Math.round(Number(value) || 0))
            );
          });
          const producedAtDate = resolveProducedQtyFromProcessKeyTotals({
            processTotalsByKey: cumulativeProcessTotalsByKey,
            processKeyGroups: requiredProcessGroups,
            applicableQuantityByKey,
            plannedQuantity: baselineQuantityRaw,
          });
          if (producedAtDate >= baselineQuantityRaw) {
            actualProducedCompletedDateKey = dateKey;
            break;
          }
        }
        if (!actualProducedCompletedDateKey) {
          actualProducedCompletedDateKey = lastWorkDate;
          actualProducedCompletedIsProxy = Boolean(actualProducedCompletedDateKey);
        }
      }
    }

    const qcPassedTotal = resolveAssignmentPlanQcPassedTotal(plan);
    const latestQcDate = resolveAssignmentPlanLatestQcDate(plan);
    const finalQuantity = toOptionalNonNegativeInt(plan.finalQuantity, null);
    const closedQty = resolveAssignmentPlanClosedQty(plan);
    const closeMode =
      resolveOptionalString(plan?.closeMode, null) ??
      resolveAssignmentPlanCloseMode({
        closedQty,
        targetQty: plannedQuantity,
      });
    const closeBasis = resolveAssignmentPlanCloseBasis(plan);
    const completionTargetQuantity =
      closedQty ?? finalQuantity ?? baselineQuantityRaw;

    const persistedProductionCompletedAt =
      toOptionalDateValue(plan?.productionCompletedAt, null) ??
      resolveAssignmentPlanClosedAtValue(plan);
    const productionCompletedAtIso =
      toIsoDateStringOrNull(persistedProductionCompletedAt?.toISOString?.() || null) ||
      null;
    const productionCompletedDateKey = persistedProductionCompletedAt
      ? toDateKeyInTimeZone(persistedProductionCompletedAt, BUSINESS_TIME_ZONE)
      : null;
    const isCompletionInconsistent = Boolean(
      productionCompletedDateKey &&
        completionTargetQuantity != null &&
        completionTargetQuantity > 0 &&
        producedQuantity < completionTargetQuantity
    );
    const completionGapQuantity = isCompletionInconsistent
      ? Math.max(0, completionTargetQuantity! - producedQuantity)
      : 0;
    const payrollLockMonth = payrollLockMonthByPlanId.get(planId) || null;
    const isPayrollLocked = payrollLockMonth
      ? payrollLockedMonthSet.has(payrollLockMonth)
      : false;
    const factoryScopeOrphanWorkRecordCount =
      orphanWorkRecordCountByFactoryScope.get(Number(plan.factoryId)) || 0;

    const isProductionProgressUnknown = hasInvalidProductionProcessReferences ||
      requiredProcessGroups.length === 0 || ratioProgressUnknownCandidate;
    const scheduleStatus:
      | "IN_PROGRESS"
      | "REVIEW_REQUIRED"
      | "PRODUCTION_COMPLETED" =
      isMarkedCompleted || (!hasInvalidProductionProcessReferences && (Boolean(productionCompletedDateKey) || hasExactProcessCompletion))
      ? ASSIGNMENT_STATUS_PRODUCTION_COMPLETED
      : hasWorkProgressReachedCompletion
        ? ASSIGNMENT_STATUS_REVIEW_REQUIRED
        : ASSIGNMENT_STATUS_IN_PROGRESS;
    // Reserve 100% for completion; excess stays in quantity review rather than
    // crediting unfinished work in another process.
    // Scheduler and remaining-load ratios keep their independent caps.
    const displayProgressPercent = displayProductionProgress(progressPercent, scheduleStatus === ASSIGNMENT_STATUS_PRODUCTION_COMPLETED);

    const stateAssignment = stateAssignmentsByExternalId.get(plan.externalId) || null;
    const snapshotSchedule = resolveNormalizedAssignmentCtSnapshot(plan)?.schedule || null;
    const factualStartDateKey =
      normalizeDateKey(stateAssignment?.startDateKey) ||
      normalizeDateKey(snapshotSchedule?.startDateKey) ||
      null;
    const durationDays = Math.max(
      1,
      Math.max(
        0,
        toSignedInt(plan?.endIndex, toSignedInt(plan?.startIndex, 0)) -
          toSignedInt(plan?.startIndex, 0)
      ) + 1
    );
    const originalEndDateKey =
      normalizeDateKey(stateAssignment?.endDateKey) ||
      normalizeDateKey(snapshotSchedule?.endDateKey) ||
      null;

    const candidateEndDateKey =
      productionCompletedDateKey ||
      actualProducedCompletedDateKey ||
      forecastCompletedDateKey ||
      originalEndDateKey;
    const renderEndDateKey =
      scheduleStatus === ASSIGNMENT_STATUS_PRODUCTION_COMPLETED
        ? candidateEndDateKey
        : originalEndDateKey;

    const confidence = resolveWorklogRatioConfidence({
      producedQty: producedQuantity,
      planQty: baselineQuantityRaw,
      elapsedDays,
      isProxy: actualProducedCompletedIsProxy,
    });

    return {
      id: plan.externalId,
      dbId: planId,
      workOrderId: plan.workOrderId,
      styleId: plan.styleId,
      factoryId: String(plan.factoryId),
      factoryName: factoryNameById.get(Number(plan.factoryId)) || "",
      // Phase E (AssignmentCard/AssignmentPlan FK+join redesign): orderNo/
      // customer/label columns are gone - these joins are the only source now.
      orderNo: resolveOptionalString(plan?.workOrder?.orderNumber, null) ?? "",
      customer: resolveOptionalString(plan?.buyerOrg?.name, null) ?? "",
      customerNameKo: resolveOptionalString(plan?.buyerOrg?.nameKo, null) ?? "",
      customerNameVi: resolveOptionalString(plan?.buyerOrg?.nameVi, null) ?? "",
      label: resolveOptionalString(plan?.style?.name, null) ?? "",
      // colorId/colorName dropped in Phase D - see the comment in
      // toAssignmentPlanResponse.
      colorId: null,
      colorName: "",
      plannedQuantity,
      finalQuantity,
      completionTargetQuantity,
      qcPassedTotal,
      latestQcDate,
      baselineQuantity: baselineQuantityRaw,
      producedQuantity,
      producedQty: producedQuantity,
      dailyProducedQuantities,
      remainingQty,
      overflowQuantity,
      isOverflow: overflowQuantity > 0,
      // A style removed from its order while already worked (AGENTS.md 40번)
      // is kept at plannedQuantity 0 instead of being deleted, so every unit
      // already produced counts as overflow against a zero baseline.
      isZeroQuantityOverflow:
        (baselineQuantityRaw == null || baselineQuantityRaw <= 0) && producedQuantity > 0,
      // True once every distinct WorkRecord month linked to this plan has a
      // payroll snapshot - i.e. this overflow has been fully paid out and no
      // longer needs to sit in a review/warning list. Distinct from
      // isPayrollLocked below, which only tracks one nominal completion
      // month and would never be true for a plan that has no completion.
      isFullyPayrollSettled: (() => {
        const months = workRecordMonthsByPlanId.get(planId);
        if (!months || months.size === 0) return false;
        return Array.from(months).every((month) =>
          workRecordPayrollLockedMonthSet.has(month)
        );
      })(),
      isPayrollLocked,
      payrollLockMonth,
      isCompletionInconsistent,
      completionWarningCode: isCompletionInconsistent
        ? "COMPLETED_BELOW_BASELINE"
        : null,
      completionGapQuantity,
      reviewReason:
        scheduleStatus === ASSIGNMENT_STATUS_REVIEW_REQUIRED
          ? {
              // Invalid production identities still require review even if
              // counts happen to match. ST-only issues remain separate from
              // factual production and continue to block time calculations.
              code: hasInvalidProductionProcessReferences
                ? "PROCESS_REFERENCE_INVALID"
                : "PROCESS_QUANTITY_MISMATCH",
              plannedQuantity: baselineQuantityRaw,
              processCount,
              requiredTotalQuantity: totalExpected,
              recordedTotalQuantity: totalDone,
              producedQuantity,
              processTotals: reviewProcessTotals,
            }
          : null,
      missingRecordProcesses: missingProcessRecords(reviewProcessTotals, {
        completed: scheduleStatus === ASSIGNMENT_STATUS_PRODUCTION_COMPLETED,
        invalidReferences: hasInvalidProductionProcessReferences,
        completionConfirmed: Boolean(productionCompletedDateKey) ||
          (completionTargetQuantity != null && completionTargetQuantity > 0 && qcPassedTotal >= completionTargetQuantity),
      }),
      quantityReview: includeQuantityReviewDetails
        ? {
            plannedQuantity: baselineQuantityRaw,
            processCount,
            requiredTotalQuantity: totalExpected,
            recordedTotalQuantity: totalDone,
            producedQuantity,
            processTotals: reviewProcessTotals,
            workRecords: [...stats.records].sort((left, right) =>
              String(right?.workDate || "").localeCompare(String(left?.workDate || ""))
            ),
          }
        : undefined,
      plannedStTotalSeconds,
      remainingStTotalSeconds,
      isStSnapshotMissing,
      completedStTotalSeconds,
      operationalProgressRatio,
      ...(atProgress ? { progressBasis: 'AT', ...atProgress } : { progressBasis: 'QUANTITY' }),
      producedRatio,
      progressForRemainingRatio,
      progressImbalanceGapRatio,
      hasProgressImbalanceWarning,
      progressPercent,
      operationalProgressPercent,
      displayProgressPercent,
      schedulerProgressPercent,
      isStUnknown,
      isProgressUnknown,
      hasInvalidProcessReferences,
      hasInvalidProductionProcessReferences,
      isProductionProgressUnknown,
      hasRangeCoverage: stats.hasRangeCoverage,
      factoryScopeOrphanWorkRecordCount,
      hasOrphanWorkRecords: factoryScopeOrphanWorkRecordCount > 0,
      officialProgressPercent:
        scheduleStatus === ASSIGNMENT_STATUS_PRODUCTION_COMPLETED ? 100 : null,
      isCompleted: scheduleStatus === ASSIGNMENT_STATUS_PRODUCTION_COMPLETED,
      completedAt: productionCompletedAtIso,
      productionCompletedAt: productionCompletedAtIso,
      actualProducedCompletedAt: actualProducedCompletedDateKey,
      qcCompletedAt: null,
      closedQty,
      productionConfirmedQty: closedQty,
      closedAt: productionCompletedAtIso,
      closedBy: resolveOptionalString(plan?.closedBy, null),
      closeMode,
      closeBasis,
      completionReason: resolveOptionalString(plan?.completionReason, null),
      completionAdjustmentHistory: ensureArray(plan?.completionAdjustmentHistory).filter((entry:any)=>entry?.source!=="ORDER_ADMIN"),
      firstWorkDate,
      lastWorkDate,
      elapsedDays,
      forecastCompletedAt: forecastCompletedDateKey,
      forecastBasis,
      confidence,
      renderStartDate: factualStartDateKey,
      candidateEndDate: candidateEndDateKey,
      renderEndDate: renderEndDateKey,
      scheduleStatus,
      isQcDone: Boolean(latestQcDate),
      _factualStartDateKey: factualStartDateKey,
      _durationDays: durationDays,
      _sortStartIndex: toSignedInt(plan?.startIndex, 0),
      _sortEndIndex: Math.max(
        toSignedInt(plan?.startIndex, 0),
        toSignedInt(plan?.endIndex, toSignedInt(plan?.startIndex, 0))
      ),
      _originalEndDateKey: originalEndDateKey,
    };
  });

  const rowsByFactoryScope = rows.reduce((map, row) => {
    const factoryId = String(row.factoryId || "");
    if (!factoryId) return map;
    const bucket = map.get(factoryId) || [];
    bucket.push(row);
    map.set(factoryId, bucket);
    return map;
  }, new Map<string, any[]>());

  rowsByFactoryScope.forEach((factoryScopeRows) => {
    factoryScopeRows.sort((left, right) => {
      const leftCompleted =
        String(left?.scheduleStatus || "") === ASSIGNMENT_STATUS_PRODUCTION_COMPLETED ? 0 : 1;
      const rightCompleted =
        String(right?.scheduleStatus || "") === ASSIGNMENT_STATUS_PRODUCTION_COMPLETED ? 0 : 1;
      if (leftCompleted !== rightCompleted) {
        return leftCompleted - rightCompleted;
      }
      if (left._sortStartIndex !== right._sortStartIndex) {
        return left._sortStartIndex - right._sortStartIndex;
      }
      if (left._sortEndIndex !== right._sortEndIndex) {
        return left._sortEndIndex - right._sortEndIndex;
      }
      return String(left.id).localeCompare(String(right.id), undefined, { numeric: true });
    });

    let cursorEndDateKey: string | null = null;
    factoryScopeRows.forEach((row) => {
      const isCompleted =
        String(row?.scheduleStatus || "") === ASSIGNMENT_STATUS_PRODUCTION_COMPLETED;
      // Only compute render coords for completed cards.
      // Incomplete cards already have renderStartDate/renderEndDate set from planned positions
      // in the main loop above; overwriting them here causes plan drift on every fetch.
      if (!isCompleted) return;
      const plannedDurationDays = Math.max(1, toSignedInt(row?._durationDays, 1));
      const baselineQuantity = toOptionalNonNegativeInt(row?.baselineQuantity, null);
      const producedQuantity = Math.max(0, Math.round(Number(row?.producedQuantity ?? 0) || 0));
      const elapsedDays = Math.max(0, toSignedInt(row?.elapsedDays, 0));
      let durationDays = plannedDurationDays;
      if (!isCompleted) {
        // For in-progress cards, derive a deterministic forecast duration from
        // current work-log velocity. This re-computes from full history each time,
        // so add/delete edits do not leave cumulative schedule drift behind.
        if (
          baselineQuantity != null &&
          baselineQuantity > 0 &&
          producedQuantity > 0 &&
          elapsedDays > 0
        ) {
          const forecastTotalDays = Math.max(
            1,
            Math.ceil((elapsedDays * baselineQuantity) / Math.max(1, producedQuantity))
          );
          durationDays = Math.max(plannedDurationDays, forecastTotalDays);
        }
      }
      const candidate =
        normalizeDateKey(row?.candidateEndDate) ||
        normalizeDateKey(row?._originalEndDateKey) ||
        normalizeDateKey(row?.lastWorkDate) ||
        normalizeDateKey(row?.firstWorkDate) ||
        null;

      let renderStartDateKey: string | null = null;
      if (isCompleted) {
        renderStartDateKey = normalizeDateKey(row?._factualStartDateKey);
        if (!renderStartDateKey && candidate) {
          renderStartDateKey =
            shiftDateKeyByDaysForAssignmentSchedule(candidate, -(durationDays - 1)) || candidate;
        }
      } else if (cursorEndDateKey) {
        renderStartDateKey = resolveNextWorkingDateKeyForAssignmentSchedule({
          fromDateKey: cursorEndDateKey,
          holidaySet,
        });
      } else {
        renderStartDateKey =
          normalizeDateKey(row?._factualStartDateKey) || normalizeDateKey(row?.candidateEndDate);
      }

      if (!renderStartDateKey) return;

      let renderEndDateKey = isCompleted
        ? normalizeDateKey(row?.candidateEndDate) || renderStartDateKey
        : shiftDateKeyByDaysForAssignmentSchedule(renderStartDateKey, durationDays - 1) ||
          renderStartDateKey;
      if (!isCompleted && candidate && candidate > renderEndDateKey) {
        renderEndDateKey = candidate;
      }

      row.renderStartDate = renderStartDateKey;
      row.renderEndDate = renderEndDateKey;
      cursorEndDateKey = renderEndDateKey;
    });
  });

  const priorRows = await db.priorProductionCompletion.findMany({ where: { orgId, canceledAt: null, workOrderId: { in: plans.flatMap(plan => plan.workOrderId ? [plan.workOrderId] : []) } } });
  return rows.map((row) => {
    const {
      _factualStartDateKey: _factualStartDateKey,
      _durationDays: _durationDays,
      _sortStartIndex: _sortStartIndex,
      _sortEndIndex: _sortEndIndex,
      _originalEndDateKey: _originalEndDateKey,
      ...rest
    } = row;
    return { ...rest, priorStyleCompletionQuantity: priorRows.filter(entry => entry.workOrderId === row.workOrderId && entry.styleId === row.styleId).reduce((sum, entry) => sum + entry.quantity, 0) };
  });
};
