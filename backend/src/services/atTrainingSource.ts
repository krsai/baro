import {
  BUSINESS_TIME_ZONE,
  collectPositiveIntSet,
  normalizeDateKey,
  normalizeMonthKey,
  resolveWorkRecordEffectiveCoverageEndDate,
  resolveWorkRecordEffectiveCoverageStartDate,
  toDateKeyInTimeZone,
} from '../production/assignmentProgressCore';
import { Prisma } from '@prisma/client';
import { ProductionStageValue, ensureStyleProcessStorageForStyles, loadStyleProcessRowsByStyleId, normalizeProductionStage } from '../style/processStorage';
import { createAtTrainingOverlapState, parseAtTrainingWorkerDateKey, registerAtTrainingWorkerDayClaim, toAtTrainingWorkerDateKey } from './atTrainingOverlap';
import { ensureArray, resolveOptionalString, toNumberOrNull, toPositiveIntOrNull } from '../utils/common';
import { getErrorCode } from '../utils/http';
import { isAtAttendanceFallbackWorkday, resolveAtAttendanceDay, resolveAtAttendanceQueryDateRange } from './attendanceFallback';
import { loadCompletedAtFactoryMonths } from './atTrainingEligibility';
import { parseDateKeyParts, resolveAtTrainingMonthKey } from '../utils/atTrainingMonthKey';
import { payrollManagementInclude, resolvePayrollManagement } from '../employees/payrollManagement';
import { EMPLOYEE_PAY_TYPE, resolveEmployeeEffectivePayType } from '../employees/employeeCompensation';
import { prisma } from '../db';
import { resolveWorkRecordProcessCode, resolveWorkRecordProcessName, resolveWorkRecordStyleRefId } from '../work-records/workRecord.shared';

const FACTORY_WORK_HOURS_PER_DAY = 8;

const ATTENDANCE_DEFAULT_WORK_SECONDS = FACTORY_WORK_HOURS_PER_DAY * 60 * 60;

const AT_TRAINING_CUTOFF_DAY = 5;

// 출퇴근 입력값을 AT 계산에 반영한다.
// 출퇴근 기록이 있는 봉제 작업자(재직자)의 실제 근로시간만 AT 집계에 사용한다.
const USE_ATTENDANCE_INPUT_FOR_AT = true;

// resolveAssignmentPlanColorName was retired in Phase D
// (AssignmentCard/AssignmentPlan FK+join redesign) along with
// AssignmentPlan.colorId/colorName - color/gender were never tracked at the
// assignment level.

export const resolveStyleSyncTargetOrgIds = async (orgId: number) => {
  const org = await prisma.organization.findUnique({
    where: { id: orgId },
    select: { id: true, type: true },
  });
  if (!org) return [orgId];

  const targetOrgIds = new Set<number>([org.id]);

  if (org.type === "MANUFACTURER") {
    const relationships = await prisma.orgRelationship.findMany({
      where: { manufacturerOrgId: org.id },
      select: { brandOrgId: true },
    });
    relationships.forEach((relationship) => {
      const brandOrgId = Number(relationship?.brandOrgId);
      if (Number.isSafeInteger(brandOrgId) && brandOrgId > 0) {
        targetOrgIds.add(brandOrgId);
      }
    });
  } else if (org.type === "BRAND") {
    const relationships = await prisma.orgRelationship.findMany({
      where: { brandOrgId: org.id },
      select: { manufacturerOrgId: true },
    });
    relationships.forEach((relationship) => {
      const manufacturerOrgId = Number(relationship?.manufacturerOrgId);
      if (Number.isSafeInteger(manufacturerOrgId) && manufacturerOrgId > 0) {
        targetOrgIds.add(manufacturerOrgId);
      }
    });
  }

  return Array.from(targetOrgIds.values());
};


export type AtSyncRunOptions = {
  trainingMonthKey?: string | null;
  debug?: boolean;
};


export const resolveAtSyncTrainingMonthKey = (options: AtSyncRunOptions = {}) => {
  const override = normalizeMonthKey(options.trainingMonthKey);
  if (override) return override;
  return resolveAtTrainingMonthKey({
    now: new Date(),
    timeZone: BUSINESS_TIME_ZONE,
    cutoffDay: AT_TRAINING_CUTOFF_DAY,
  });
};


export type AtTrainingBucketStoreClient = Prisma.TransactionClient | typeof prisma;

type AtTrainingBucketProcessDraft = {
  styleId: number;
  styleProcessId: number;
  assignmentPlanId: number | null;
  sourceGroupKey: string;
  quantity: number;
  eventCount: number;
};

export type AtTrainingBucketDraft = {
  sourceWorkLogId: number;
  workerId: number;
  productionStage: ProductionStageValue;
  monthKey: string;
  workDate: string;
  factoryId: number | null;
  laborInputSeconds: number;
  attendanceCoverage: number | null;
  processRows: AtTrainingBucketProcessDraft[];
  diagnosticRecordCount?: number;
  diagnosticActualSeconds?: number;
  diagnosticFallbackSeconds?: number;
  diagnosticActualWorkerDayCount?: number;
  diagnosticFallbackWorkerDayCount?: number;
};

type AtTrainingSourceDiagnosticSample = {
  workLogId: number | null;
  workerId: number | null;
  styleId: number | null;
  styleCode: string | null;
  processCode: string | null;
  processName: string | null;
  quantity: number;
  coverageStartDate: string | null;
  coverageEndDate: string | null;
  workDate?: string | null;
  reason: string;
};

type AtTrainingSourceDiagnostics = {
  trainingMonthKey: string | null;
  sourceWorkLogCount: number;
  sourceWorkRecordCount: number;
  filteredWorkLogCount: number;
  filteredWorkRecordCount: number;
  includedWorkLogCount: number;
  includedWorkRecordCount: number;
  excludedWorkLogCount: number;
  excludedWorkRecordCount: number;
  draftCount: number;
  eligibleWorkerCount: number;
  attendanceRowCount: number;
  actualAttendanceWorkerDayCount: number;
  fallbackAttendanceWorkerDayCount: number;
  actualLaborInputSeconds: number;
  fallbackLaborInputSeconds: number;
  fullFallbackWorkerWorkLogCount: number;
  partialFallbackWorkerWorkLogCount: number;
  incompleteAttendanceWorkerDayCount: number;
  ambiguousOverlappingWorkerDayCount: number;
  ambiguousOverlapExcludedWorkerBucketCount: number;
  ambiguousOverlapExcludedRecordCount: number;
  fallbackAppliedWorkLogCount: number;
  noEligibleWorkingDayExcludedRecordCount: number;
  skippedBeforeAttendanceCoverageWorkLogCount: number;
  skippedInvalidWorkLogCount: number;
  partialMissingAttendanceWorkLogCount: number;
  skippedNoUsableRowsWorkLogCount: number;
  skippedNoLaborInputWorkLogCount: number;
  excludedStyleNotResolvedRecordCount: number;
  excludedProcessNotResolvedRecordCount: number;
  excludedCoverageInvalidRecordCount: number;
  excludedMissingWorkerRecordCount: number;
  excludedIneligibleWorkerRecordCount: number;
  excludedMixedProductionStageRecordCount: number;
  excludedMissingAttendanceRecordCount: number;
  earlyExitStage: string | null;
  rawStyleIdCount: number;
  rawStyleIdSamples: number[];
  styleCandidateCount: number;
  styleCandidateSamples: Array<{
    id: number | null;
    orgId: number | null;
    code: string | null;
    name: string | null;
  }>;
  sampleExcludedRecords: AtTrainingSourceDiagnosticSample[];
  incompleteAttendanceSamples: Array<{
    workerId: number;
    factoryId: number;
    workDate: string;
  }>;
  ambiguousOverlappingWorkerDaySamples: Array<{
    workerId: number;
    workDate: string;
    workLogIds: number[];
  }>;
};

type AtTrainingBucketBuildResult = {
  drafts: AtTrainingBucketDraft[];
  diagnostics: AtTrainingSourceDiagnostics;
};


export const createAtTrainingSourceDiagnostics = (
  trainingMonthKey: string | null
): AtTrainingSourceDiagnostics => ({
  trainingMonthKey,
  sourceWorkLogCount: 0,
  sourceWorkRecordCount: 0,
  filteredWorkLogCount: 0,
  filteredWorkRecordCount: 0,
  includedWorkLogCount: 0,
  includedWorkRecordCount: 0,
  excludedWorkLogCount: 0,
  excludedWorkRecordCount: 0,
  draftCount: 0,
  eligibleWorkerCount: 0,
  attendanceRowCount: 0,
  actualAttendanceWorkerDayCount: 0,
  fallbackAttendanceWorkerDayCount: 0,
  actualLaborInputSeconds: 0,
  fallbackLaborInputSeconds: 0,
  fullFallbackWorkerWorkLogCount: 0,
  partialFallbackWorkerWorkLogCount: 0,
  incompleteAttendanceWorkerDayCount: 0,
  ambiguousOverlappingWorkerDayCount: 0,
  ambiguousOverlapExcludedWorkerBucketCount: 0,
  ambiguousOverlapExcludedRecordCount: 0,
  fallbackAppliedWorkLogCount: 0,
  noEligibleWorkingDayExcludedRecordCount: 0,
  skippedBeforeAttendanceCoverageWorkLogCount: 0,
  skippedInvalidWorkLogCount: 0,
  partialMissingAttendanceWorkLogCount: 0,
  skippedNoUsableRowsWorkLogCount: 0,
  skippedNoLaborInputWorkLogCount: 0,
  excludedStyleNotResolvedRecordCount: 0,
  excludedProcessNotResolvedRecordCount: 0,
  excludedCoverageInvalidRecordCount: 0,
  excludedMissingWorkerRecordCount: 0,
  excludedIneligibleWorkerRecordCount: 0,
  excludedMixedProductionStageRecordCount: 0,
  excludedMissingAttendanceRecordCount: 0,
  earlyExitStage: null,
  rawStyleIdCount: 0,
  rawStyleIdSamples: [],
  styleCandidateCount: 0,
  styleCandidateSamples: [],
  sampleExcludedRecords: [],
  incompleteAttendanceSamples: [],
  ambiguousOverlappingWorkerDaySamples: [],
});


const pushAtTrainingSourceDiagnosticSample = (
  diagnostics: AtTrainingSourceDiagnostics,
  sample: AtTrainingSourceDiagnosticSample
) => {
  if (diagnostics.sampleExcludedRecords.length >= 30) return;
  diagnostics.sampleExcludedRecords.push(sample);
};


export const toAtTrainingSourceGroupKey = ({
  assignmentPlanId = null,
  styleProcessId = null,
}: {
  assignmentPlanId?: unknown;
  styleProcessId?: unknown;
}) => {
  const normalizedAssignmentPlanId = toPositiveIntOrNull(assignmentPlanId);
  if (normalizedAssignmentPlanId !== null) {
    return `assignmentPlan:${normalizedAssignmentPlanId}`;
  }
  const normalizedStyleProcessId = toPositiveIntOrNull(styleProcessId);
  if (normalizedStyleProcessId !== null) {
    return `missingAssignmentPlan:process:${normalizedStyleProcessId}`;
  }
  return "missingAssignmentPlan";
};


const loadAtTrainingSourceWorkLogs = async ({
  orgId,
  trainingMonthKey = null,
  workLogIds = [],
  workDate = null,
  factoryId = null,
  db = prisma,
}: {
  orgId: number;
  trainingMonthKey?: string | null;
  workLogIds?: number[];
  workDate?: string | null;
  factoryId?: number | null;
  db?: AtTrainingBucketStoreClient;
}) => {
  const normalizedWorkLogIds = Array.from(
    new Set(
      ensureArray(workLogIds)
        .map((workLogId) => toPositiveIntOrNull(workLogId))
        .filter((workLogId): workLogId is number => workLogId !== null)
    )
  );
  const where: Prisma.WorkLogWhereInput = { orgId };
  const sourceScopes = await loadCompletedAtFactoryMonths(db, orgId, normalizeMonthKey(trainingMonthKey) || resolveAtSyncTrainingMonthKey());
  if (!sourceScopes.length) return [];
  where.AND = [{ recordKind: 'EMPLOYEE', OR: sourceScopes.map(scope => ({ factoryId: scope.factoryId,
    displayDate: { startsWith: scope.monthKey, gte: scope.startDate } })) }];
  if (normalizedWorkLogIds.length > 0) {
    where.id = { in: normalizedWorkLogIds };
  } else {
    const normalizedTrainingMonthKey = normalizeMonthKey(trainingMonthKey);
    const normalizedWorkDate = normalizeDateKey(workDate);
    const normalizedFactoryId = toPositiveIntOrNull(factoryId);
    if (normalizedTrainingMonthKey) {
      where.displayDate = { startsWith: normalizedTrainingMonthKey };
    } else if (normalizedWorkDate) {
      where.displayDate = normalizedWorkDate;
    }
    if (normalizedFactoryId !== null) {
      where.factoryId = normalizedFactoryId;
    }
  }

  try {
    return await db.workLog.findMany({
      where,
      select: {
        id: true,
        displayDate: true,
        coverageStartDate: true,
        coverageEndDate: true,
        entryMode: true,
        factoryId: true,
        workerCount: true,
        workRecords: {
          where: {
            quantity: { gt: 0 },
          },
          select: {
            workerId: true,
            assignmentPlanId: true,
            styleId: true,
            styleProcessId: true,
            style: {
              select: {
                id: true,
                code: true,
                name: true,
              },
            },
            assignmentPlan: {
              select: {
                atTrainingExcluded: true,
                // orderNo/customer dropped in Phase E - workOrder.orderNumber
                // is the only source now (customer itself was already unused
                // here).
                workOrder: { select: { orderNumber: true } },
              },
            },
            styleProcess: {
              select: {
                processCode: true,
                processName: true,
                productionStage: true,
              },
            },
            quantity: true,
            effectiveCoverageStartDate: true,
            effectiveCoverageEndDate: true,
          },
        },
      },
      orderBy: [{ displayDate: "asc" }, { id: "asc" }],
    });
  } catch (error) {
    if (!isWorkLogCoverageMissingColumnError(error)) throw error;
    return db.workLog.findMany({
      where,
      select: {
        id: true,
        displayDate: true,
        factoryId: true,
        workerCount: true,
        workRecords: {
          where: {
            quantity: { gt: 0 },
          },
          select: {
            workerId: true,
            assignmentPlanId: true,
            styleId: true,
            styleProcessId: true,
            style: {
              select: {
                id: true,
                code: true,
                name: true,
              },
            },
            assignmentPlan: {
              select: {
                atTrainingExcluded: true,
                // orderNo/customer dropped in Phase E - workOrder.orderNumber
                // is the only source now (customer itself was already unused
                // here).
                workOrder: { select: { orderNumber: true } },
              },
            },
            styleProcess: {
              select: {
                processCode: true,
                processName: true,
                productionStage: true,
              },
            },
            quantity: true,
            effectiveCoverageStartDate: true,
            effectiveCoverageEndDate: true,
          },
        },
      },
      orderBy: [{ displayDate: "asc" }, { id: "asc" }],
    });
  }
};


export const buildAtTrainingBucketDraftsFromRawSource = async ({
  orgId,
  trainingMonthKey = null,
  workLogIds = [],
  workDate = null,
  factoryId = null,
  db = prisma,
}: {
  orgId: number;
  trainingMonthKey?: string | null;
  workLogIds?: number[];
  workDate?: string | null;
  factoryId?: number | null;
  db?: AtTrainingBucketStoreClient;
}): Promise<AtTrainingBucketBuildResult> => {
  const normalizedTrainingMonthKey = normalizeMonthKey(trainingMonthKey);
  const diagnostics = createAtTrainingSourceDiagnostics(
    normalizedTrainingMonthKey || null
  );
  const workLogs = await loadAtTrainingSourceWorkLogs({
    orgId,
    trainingMonthKey,
    workLogIds,
    workDate,
    factoryId,
    db,
  });
  diagnostics.sourceWorkLogCount = workLogs.length;
  diagnostics.sourceWorkRecordCount = workLogs.reduce(
    (sum, workLog) => sum + ensureArray((workLog as any)?.workRecords).length,
    0
  );
  if (workLogs.length === 0) {
    diagnostics.earlyExitStage = "NO_WORK_LOGS";
    return { drafts: [], diagnostics };
  }
  const normalizedRequestedWorkDate = normalizeDateKey(workDate);
  const assignmentPlanIds = collectWorkRecordAssignmentPlanIds(
    workLogs.flatMap((workLog) => ensureArray((workLog as any)?.workRecords))
  );
  const styleMetaByPlanId = await resolveAssignmentPlanStyleMetaById({
    orgId,
    assignmentPlanIds,
    db,
  });
  const normalizedWorkLogs = workLogs.map((workLog) => ({
    ...workLog,
    workRecords: ensureArray((workLog as any)?.workRecords).map((record) => {
      const assignmentPlanId = toPositiveIntOrNull((record as any)?.assignmentPlanId);
      const planStyleMeta =
        assignmentPlanId !== null ? styleMetaByPlanId.get(assignmentPlanId) ?? null : null;
      const recordStyleRefId = resolveWorkRecordStyleRefId(record);
      return {
        ...record,
        orderNo: resolveOptionalString(
          (record as any)?.assignmentPlan?.workOrder?.orderNumber,
          null
        ),
        styleId: planStyleMeta?.styleId ?? recordStyleRefId,
        styleCode: resolveOptionalString(
          planStyleMeta?.styleCode ?? (record as any)?.style?.code,
          null
        ),
        styleName: resolveOptionalString(
          planStyleMeta?.styleName ?? (record as any)?.style?.name,
          null
        ),
        processCode: resolveWorkRecordProcessCode(record),
      };
    }),
  }));

  const styleIds = Array.from(
    new Set(
      normalizedWorkLogs
        .flatMap((item) => item.workRecords)
        .map((record) => toPositiveIntOrNull((record as any).styleId))
        .filter((styleId): styleId is number => styleId !== null)
    )
  );
  diagnostics.rawStyleIdCount = styleIds.length;
  diagnostics.rawStyleIdSamples = styleIds.slice(0, 20);
  if (styleIds.length === 0) {
    diagnostics.earlyExitStage = "NO_STYLE_KEYS";
    return { drafts: [], diagnostics };
  }

  const syncTargetOrgIds = await resolveStyleSyncTargetOrgIds(orgId);
  const styleCandidates = await db.style.findMany({
    where: {
      orgId,
      customerOrgId: { in: syncTargetOrgIds },
      OR: [
        ...(styleIds.length > 0 ? [{ id: { in: styleIds } }] : []),
      ],
    },
    select: {
      id: true,
      customerOrgId: true, orgId: true,
      code: true,
      name: true,
      processes: true,
      customerOrganization: {
        select: { id: true, name: true, nameKo: true, nameVi: true },
      },
    },
  });
  diagnostics.styleCandidateCount = styleCandidates.length;
  diagnostics.styleCandidateSamples = styleCandidates.slice(0, 20).map((style) => ({
    id: toPositiveIntOrNull(style?.id),
    orgId: toPositiveIntOrNull(style?.orgId),
    code: resolveOptionalString(style?.code, null),
    name: resolveOptionalString(style?.name, null),
  }));
  if (styleCandidates.length === 0) {
    diagnostics.earlyExitStage = "NO_STYLE_CANDIDATES";
    return { drafts: [], diagnostics };
  }

  await ensureStyleProcessStorageForStyles(styleCandidates, {
    processOrgId: orgId,
    db,
  });
  const styleProcessRowsByStyleId = await loadStyleProcessRowsByStyleId(
    styleCandidates.map((style) => Number(style.id)),
    { processOrgId: orgId, db }
  );

  const stylesById = new Map(
    styleCandidates.map((style) => [Number(style.id), style])
  );
  const styleProcessRowsById = new Map<number, any>();
  Array.from(styleProcessRowsByStyleId.values())
    .flat()
    .forEach((processRow) => {
      const styleProcessId = toPositiveIntOrNull(processRow?.id);
      if (styleProcessId === null) return;
      styleProcessRowsById.set(styleProcessId, processRow);
    });

  const resolveCandidateStyle = (record: { styleId?: any }) => {
    const directStyleId = toPositiveIntOrNull((record as any).styleId);
    return directStyleId !== null ? stylesById.get(directStyleId) ?? null : null;
  };

  const workerIds = Array.from(
    new Set(
      normalizedWorkLogs
        .flatMap((workLog) => workLog.workRecords)
        .map((record) => toPositiveIntOrNull(record.workerId))
        .filter((workerId): workerId is number => workerId !== null)
    )
  );
  const eligibleWorkerDateWindowById = new Map<
    number,
    {
      joinedDateKey: string;
      leftDateKey: string;
      leaveStartDateKey: string;
      leaveEndDateKey: string;
    }
  >();
  const workerEligibilityFailureReasonById = new Map<number, string>();
  const workerManagementById = new Map<number, any>();
  if (workerIds.length > 0) {
    const workerRows = await db.employee.findMany({
      where: {
        orgId,
        id: { in: workerIds },
      },
      select: {
        id: true,
        joinedAt: true,
        leftAt: true,
        leaveStartAt: true,
        leaveEndAt: true,
        orgRole: true,
        status: true,
        alwaysFullAttendance: true,
        payrollExcluded: true,
        payType: true,
        payrollManagementVersions: payrollManagementInclude,
        role: {
          select: {
            code: true,
            defaultPayType: true,
          },
        },
      },
    });
    workerRows.forEach((worker) => {
      const workerId = toPositiveIntOrNull(worker.id);
      if (workerId === null) return;
      workerManagementById.set(workerId, worker);
      if (resolveEmployeeEffectivePayType(worker) !== EMPLOYEE_PAY_TYPE.OUTPUT) {
        workerEligibilityFailureReasonById.set(workerId, "WORKER_PAY_TYPE_NOT_ELIGIBLE");
        return;
      }
      if (worker.orgRole !== "WORKER") {
        workerEligibilityFailureReasonById.set(workerId, "WORKER_ORG_ROLE_NOT_ELIGIBLE");
        return;
      }
      if (!["ACTIVE", "TERMINATED"].includes(String(worker.status))) {
        workerEligibilityFailureReasonById.set(workerId, "WORKER_STATUS_NOT_ELIGIBLE");
        return;
      }
      eligibleWorkerDateWindowById.set(workerId, {
        joinedDateKey: toDateKeyInTimeZone(worker.joinedAt, BUSINESS_TIME_ZONE),
        leftDateKey: toDateKeyInTimeZone(worker.leftAt, BUSINESS_TIME_ZONE),
        leaveStartDateKey: toDateKeyInTimeZone(
          worker.leaveStartAt,
          BUSINESS_TIME_ZONE
        ),
        leaveEndDateKey: toDateKeyInTimeZone(
          worker.leaveEndAt,
          BUSINESS_TIME_ZONE
        ),
      });
    });
  }
  diagnostics.eligibleWorkerCount = eligibleWorkerDateWindowById.size;
  const isEligibleWorkerOnDate = (
    workerId: number | null,
    normalizedWorkDate: string
  ): workerId is number => {
    if (workerId === null || !normalizedWorkDate) return false;
    const eligibility = eligibleWorkerDateWindowById.get(workerId);
    if (!eligibility) return false;
    const policy = resolvePayrollManagement(workerManagementById.get(workerId), normalizedWorkDate.slice(0,7));
    if (policy.alwaysFullAttendance || policy.payrollExcluded) {
      workerEligibilityFailureReasonById.set(workerId, "ATTENDANCE_MANAGEMENT_EXCLUDED");
      return false;
    }
    if (eligibility.joinedDateKey && normalizedWorkDate < eligibility.joinedDateKey) {
      return false;
    }
    if (eligibility.leftDateKey && normalizedWorkDate > eligibility.leftDateKey) {
      return false;
    }
    return true;
  };

  const isWorkerOnLeaveDate = (
    workerId: number | null,
    normalizedWorkDate: string
  ): boolean => {
    if (workerId === null || !normalizedWorkDate) return false;
    const eligibility = eligibleWorkerDateWindowById.get(workerId);
    if (!eligibility?.leaveStartDateKey) return false;
    if (normalizedWorkDate < eligibility.leaveStartDateKey) return false;
    return (
      !eligibility.leaveEndDateKey ||
      normalizedWorkDate <= eligibility.leaveEndDateKey
    );
  };

  const attendanceSecondsByWorkerDate = new Map<string, number>();
  const explicitAttendanceWorkerDateKeys = new Set<string>();
  if (USE_ATTENDANCE_INPUT_FOR_AT && normalizedWorkLogs.length > 0) {
    const explicitWorkDates = Array.from(
      new Set(
        normalizedWorkLogs
          .map((workLog) => normalizeDateKey(workLog.displayDate))
          .filter((value) => value !== "")
      )
    );
    const eligibleWorkerIds = Array.from(eligibleWorkerDateWindowById.keys());
    const coverageDateRange = resolveAtAttendanceQueryDateRange(
      normalizedWorkLogs.flatMap((workLog) => [
        normalizeDateKey((workLog as any).coverageStartDate),
        normalizeDateKey((workLog as any).coverageEndDate),
        normalizeDateKey((workLog as any).displayDate),
        ...ensureArray((workLog as any).workRecords).flatMap((record) => [
          normalizeDateKey((record as any).effectiveCoverageStartDate),
          normalizeDateKey((record as any).effectiveCoverageEndDate),
        ]),
      ])
    );
    const attendanceWorkDateWhere = coverageDateRange
      ? coverageDateRange
      : normalizedRequestedWorkDate !== ""
        ? { in: [normalizedRequestedWorkDate] }
        : explicitWorkDates.length > 0
          ? { in: explicitWorkDates }
          : null;

    if (attendanceWorkDateWhere && eligibleWorkerIds.length > 0) {
      try {
        const attendanceRows = await db.attendanceEntry.findMany({
          where: {
            managementExcluded: false,
            orgId,
            workDate: attendanceWorkDateWhere as any,
            workerId: { in: eligibleWorkerIds },
          },
          select: {
            workDate: true,
            factoryId: true,
            workerId: true,
            workedSeconds: true,
          },
        });
        diagnostics.attendanceRowCount = attendanceRows.length;
        attendanceRows.forEach((row) => {
          const normalizedWorkDate = normalizeDateKey(row.workDate);
          const resolvedFactoryId = toPositiveIntOrNull((row as any).factoryId);
          const resolvedWorkerId = toPositiveIntOrNull(row.workerId);
          const workedSeconds = toNumberOrNull(row.workedSeconds);
          if (
            !normalizedWorkDate ||
            resolvedFactoryId === null ||
            resolvedWorkerId === null ||
            !isEligibleWorkerOnDate(resolvedWorkerId, normalizedWorkDate)
          ) {
            return;
          }
          const attendanceWorkerDateKey = toAtTrainingWorkerDateKey(
            normalizedWorkDate,
            resolvedWorkerId,
            resolvedFactoryId
          );
          explicitAttendanceWorkerDateKeys.add(attendanceWorkerDateKey);
          if (workedSeconds === null) {
            diagnostics.incompleteAttendanceWorkerDayCount += 1;
            if (diagnostics.incompleteAttendanceSamples.length < 30) {
              diagnostics.incompleteAttendanceSamples.push({
                workerId: resolvedWorkerId,
                factoryId: resolvedFactoryId,
                workDate: normalizedWorkDate,
              });
            }
            return;
          }
          if (workedSeconds <= 0) {
            if (!attendanceSecondsByWorkerDate.has(attendanceWorkerDateKey)) {
              attendanceSecondsByWorkerDate.set(attendanceWorkerDateKey, 0);
            }
            return;
          }
          attendanceSecondsByWorkerDate.set(
            attendanceWorkerDateKey,
            (attendanceSecondsByWorkerDate.get(attendanceWorkerDateKey) ?? 0) +
              Math.max(0, Math.round(workedSeconds))
          );
        });
      } catch (error: unknown) {
        if (getErrorCode(error) !== "P2021") {
          throw error;
        }
        const contextMonthKey =
          normalizedTrainingMonthKey ||
          normalizeMonthKey(
            normalizedRequestedWorkDate
              ? String(normalizedRequestedWorkDate).slice(0, 7)
              : ""
          ) ||
          "mixed";
        console.warn(
          `[AT sync] orgId=${orgId} month=${contextMonthKey} attendance_table_missing=true mode=attendance_only`
        );
      }
    }
  }

  const organizationHolidayDateKeys = new Set<string>();
  try {
    const holidayRows = await db.organizationHoliday.findMany({
      where: { orgId },
      select: { holidayDate: true },
    });
    holidayRows.forEach((row) => {
      const holidayDateKey = normalizeDateKey(row.holidayDate);
      if (holidayDateKey) organizationHolidayDateKeys.add(holidayDateKey);
    });
  } catch (error: unknown) {
    if (getErrorCode(error) !== "P2021") throw error;
    console.warn(
      `[AT sync] orgId=${orgId} organization_holiday_table_missing=true`
    );
  }

  const toUtcDateFromDateKey = (dateKey: string): Date | null => {
    const parts = parseDateKeyParts(dateKey);
    if (!parts) return null;
    const utcDate = new Date(Date.UTC(parts.year, parts.month - 1, parts.day));
    if (Number.isNaN(utcDate.getTime())) return null;
    return utcDate;
  };
  const toDateKeyFromUtcDate = (date: Date): string =>
    date.toISOString().slice(0, 10);
  const shiftDateKeyByDays = (dateKey: string, days: number): string | null => {
    const baseDate = toUtcDateFromDateKey(dateKey);
    if (!baseDate) return null;
    baseDate.setUTCDate(baseDate.getUTCDate() + Math.trunc(days));
    return toDateKeyFromUtcDate(baseDate);
  };
  const countDateRangeDaysInclusive = (startDateKey: string, endDateKey: string): number => {
    const startDate = toUtcDateFromDateKey(startDateKey);
    const endDate = toUtcDateFromDateKey(endDateKey);
    if (!startDate || !endDate || startDate.getTime() > endDate.getTime()) return 0;
    const diffMs = endDate.getTime() - startDate.getTime();
    return Math.max(1, Math.floor(diffMs / (24 * 60 * 60 * 1000)) + 1);
  };

  const resolveWorkerSecondsForDate = (
    normalizedWorkDate: string,
    workerId: number | null,
    attendanceFactoryId: number | null
  ) => {
    if (workerId === null) {
      return { seconds: 0, source: "NONE" as const };
    }
    const workerDateKey = toAtTrainingWorkerDateKey(normalizedWorkDate, workerId, attendanceFactoryId);
    return resolveAtAttendanceDay({
      actualEntryExists: explicitAttendanceWorkerDateKeys.has(workerDateKey),
      actualWorkedSeconds: attendanceSecondsByWorkerDate.get(workerDateKey) ?? null,
      isEligibleWorker: isEligibleWorkerOnDate(workerId, normalizedWorkDate),
      isOnLeave: isWorkerOnLeaveDate(workerId, normalizedWorkDate),
      isWorkingDay: isAtAttendanceFallbackWorkday({
        workDate: normalizedWorkDate,
        isOrganizationHoliday:
          organizationHolidayDateKeys.has(normalizedWorkDate),
      }),
      fallbackWorkSeconds: ATTENDANCE_DEFAULT_WORK_SECONDS,
    });
  };
  const resolveWorkerSecondsForPeriod = ({
    attendanceFactoryId,
    periodStartDateKey,
    periodEndDateKey,
    workerId,
  }: {
    attendanceFactoryId: number | null;
    periodStartDateKey: string;
    periodEndDateKey: string;
    workerId: number | null;
  }): {
    seconds: number;
    actualSeconds: number;
    fallbackSeconds: number;
    actualWorkerDayCount: number;
    fallbackWorkerDayCount: number;
  } => {
    const dayCount = countDateRangeDaysInclusive(periodStartDateKey, periodEndDateKey);
    const result = {
      seconds: 0,
      actualSeconds: 0,
      fallbackSeconds: 0,
      actualWorkerDayCount: 0,
      fallbackWorkerDayCount: 0,
    };
    if (dayCount <= 0 || workerId === null) return result;

    let cursorDateKey = periodStartDateKey;
    for (let offset = 0; offset < dayCount; offset += 1) {
      const resolvedDay = resolveWorkerSecondsForDate(
        cursorDateKey,
        workerId,
        attendanceFactoryId
      );
      result.seconds += resolvedDay.seconds;
      if (resolvedDay.source === "ACTUAL") {
        result.actualSeconds += resolvedDay.seconds;
        if (resolvedDay.seconds > 0) result.actualWorkerDayCount += 1;
      } else if (resolvedDay.source === "FALLBACK") {
        result.fallbackSeconds += resolvedDay.seconds;
        if (resolvedDay.seconds > 0) result.fallbackWorkerDayCount += 1;
      }
      if (offset === dayCount - 1) break;
      const nextDateKey = shiftDateKeyByDays(cursorDateKey, 1);
      if (!nextDateKey) break;
      cursorDateKey = nextDateKey;
    }
    return result;
  };
  const filteredWorkLogs = normalizedWorkLogs;
  diagnostics.filteredWorkLogCount = filteredWorkLogs.length;
  diagnostics.filteredWorkRecordCount = filteredWorkLogs.reduce(
    (sum, workLog) => sum + ensureArray((workLog as any)?.workRecords).length,
    0
  );
  diagnostics.skippedBeforeAttendanceCoverageWorkLogCount = 0;
  if (filteredWorkLogs.length === 0) {
    diagnostics.excludedWorkLogCount = diagnostics.sourceWorkLogCount;
    diagnostics.excludedWorkRecordCount = diagnostics.sourceWorkRecordCount;
    return { drafts: [], diagnostics };
  }

  const previousPeriodEndDateByFactory = new Map<string, string>();
  const overlapState = createAtTrainingOverlapState();

  const drafts = filteredWorkLogs.reduce((draftRows, workLog) => {
    const normalizedWorkDate = normalizeDateKey(workLog.displayDate);
    const normalizedCoverageEndDate =
      resolveWorkLogCoverageEndDate(workLog, normalizedWorkDate) || normalizedWorkDate;
    const monthKey = normalizeMonthKey(normalizedCoverageEndDate.slice(0, 7));
    const resolvedFactoryId = toPositiveIntOrNull((workLog as any).factoryId);
    const workLogId = toPositiveIntOrNull(workLog.id);
    if (!normalizedWorkDate || !normalizedCoverageEndDate || !monthKey || workLogId === null) {
      diagnostics.skippedInvalidWorkLogCount += 1;
      return draftRows;
    }

    const periodTrackerKey =
      resolvedFactoryId === null ? "__factory_null__" : String(resolvedFactoryId);
    const previousPeriodEndDateKey =
      previousPeriodEndDateByFactory.get(periodTrackerKey) || "";
    const monthStartDateKey = `${monthKey}-01`;
    const nextDateAfterPrevious = previousPeriodEndDateKey
      ? shiftDateKeyByDays(previousPeriodEndDateKey, 1)
      : null;
    const candidatePeriodStartDateKey = nextDateAfterPrevious || monthStartDateKey;
    const explicitCoverageStartDate =
      resolveWorkLogCoverageStartDate(workLog, normalizedCoverageEndDate) || null;
    const inferredPeriodStartDateKey =
      candidatePeriodStartDateKey <= normalizedCoverageEndDate
        ? candidatePeriodStartDateKey
        : normalizedCoverageEndDate;
    const periodStartDateKey =
      explicitCoverageStartDate && explicitCoverageStartDate <= normalizedCoverageEndDate
        ? explicitCoverageStartDate
        : inferredPeriodStartDateKey;

    const preliminaryRows = workLog.workRecords
      .map((record) => {
        // Outsourced output advances production, but has no internal labor-time
        // observation and must never enter AT training allocation.
        if ((record as any)?.isOutsourced === true) return null;
        const quantity = Number(record.quantity) || 0;
        if (quantity <= 0) return null;
        const workerId = toPositiveIntOrNull(record.workerId);
        const assignmentPlanId = toPositiveIntOrNull((record as any).assignmentPlanId);
        const resolvedStyle = resolveCandidateStyle(record);
        const styleProcessId = toPositiveIntOrNull(record.styleProcessId);
        const matchedStyleProcess =
          styleProcessId !== null ? styleProcessRowsById.get(styleProcessId) ?? null : null;
        const processMatchesStyle =
          matchedStyleProcess &&
          toPositiveIntOrNull(matchedStyleProcess?.styleId) ===
            toPositiveIntOrNull(resolvedStyle?.id);
        const processCode = resolveOptionalString(
          matchedStyleProcess?.processCode ?? record.processCode,
          null
        );
        const processName = resolveOptionalString(
          matchedStyleProcess?.processName ?? resolveWorkRecordProcessName(record),
          null
        );
        const productionStage = normalizeProductionStage(
          matchedStyleProcess?.productionStage
        );
        const effectiveCoverageStartDate =
          resolveWorkRecordEffectiveCoverageStartDate(record, workLog) || periodStartDateKey;
        const effectiveCoverageEndDate =
          resolveWorkRecordEffectiveCoverageEndDate(record, workLog) ||
          normalizedCoverageEndDate;
        const sampleBase = {
          workLogId,
          workerId,
          styleId: toPositiveIntOrNull((record as any).styleId),
          styleCode: resolveOptionalString((record as any).styleCode, null),
          processCode,
          processName,
          productionStage,
          quantity: Math.max(0, Math.round(quantity)),
          coverageStartDate: effectiveCoverageStartDate || null,
          coverageEndDate: effectiveCoverageEndDate || null,
        };
        if (!resolvedStyle) {
          diagnostics.excludedStyleNotResolvedRecordCount += 1;
          pushAtTrainingSourceDiagnosticSample(diagnostics, {
            ...sampleBase,
            reason: "STYLE_NOT_RESOLVED",
          });
          return null;
        }
        if (styleProcessId === null || !processMatchesStyle) {
          diagnostics.excludedProcessNotResolvedRecordCount += 1;
          pushAtTrainingSourceDiagnosticSample(diagnostics, {
            ...sampleBase,
            reason: "PROCESS_NOT_RESOLVED",
          });
          return null;
        }
        if (
          !effectiveCoverageStartDate ||
          !effectiveCoverageEndDate ||
          effectiveCoverageStartDate > effectiveCoverageEndDate
        ) {
          diagnostics.excludedCoverageInvalidRecordCount += 1;
          pushAtTrainingSourceDiagnosticSample(diagnostics, {
            ...sampleBase,
            reason: "COVERAGE_INVALID",
          });
          return null;
        }
        if (workerId === null) {
          diagnostics.excludedMissingWorkerRecordCount += 1;
          pushAtTrainingSourceDiagnosticSample(diagnostics, {
            ...sampleBase,
            reason: "MISSING_WORKER",
          });
          return null;
        }
        if (
          !isEligibleWorkerOnDate(workerId, effectiveCoverageStartDate) ||
          !isEligibleWorkerOnDate(workerId, effectiveCoverageEndDate)
        ) {
          diagnostics.excludedIneligibleWorkerRecordCount += 1;
          pushAtTrainingSourceDiagnosticSample(diagnostics, {
            ...sampleBase,
            reason:
              workerEligibilityFailureReasonById.get(workerId) ||
              "WORKER_OUTSIDE_EMPLOYMENT",
          });
          return null;
        }
        return {
          styleId: Number(resolvedStyle.id),
          styleProcessId,
          assignmentPlanId,
          quantity,
          workerId,
          styleCode: sampleBase.styleCode,
          processCode,
          processName,
          productionStage,
          effectiveCoverageStartDate,
          effectiveCoverageEndDate,
        };
      })
      .filter(Boolean) as Array<{
      styleId: number;
      styleProcessId: number;
      assignmentPlanId: number | null;
      quantity: number;
      workerId: number;
      styleCode: string | null;
      processCode: string | null;
      processName: string | null;
      productionStage: ProductionStageValue;
      effectiveCoverageStartDate: string;
      effectiveCoverageEndDate: string;
    }>;
    if (preliminaryRows.length === 0) {
      diagnostics.skippedNoUsableRowsWorkLogCount += 1;
      return draftRows;
    }

    const workerIdsForDay = new Set<number>();
    const coverageByWorkerId = new Map<number, { startDateKey: string; endDateKey: string }>();
    preliminaryRows.forEach((row) => {
      workerIdsForDay.add(row.workerId);
      const currentCoverage = coverageByWorkerId.get(row.workerId);
      if (!currentCoverage) {
        coverageByWorkerId.set(row.workerId, {
          startDateKey: row.effectiveCoverageStartDate,
          endDateKey: row.effectiveCoverageEndDate,
        });
      } else {
        currentCoverage.startDateKey =
          row.effectiveCoverageStartDate < currentCoverage.startDateKey
            ? row.effectiveCoverageStartDate
            : currentCoverage.startDateKey;
        currentCoverage.endDateKey =
          row.effectiveCoverageEndDate > currentCoverage.endDateKey
            ? row.effectiveCoverageEndDate
            : currentCoverage.endDateKey;
      }
    });

    const workerLaborById = new Map<
      number,
      ReturnType<typeof resolveWorkerSecondsForPeriod>
    >();
    workerIdsForDay.forEach((workerId) => {
      const effectiveCoverage = coverageByWorkerId.get(workerId);
      if (
        !effectiveCoverage ||
        effectiveCoverage.startDateKey > effectiveCoverage.endDateKey
      ) {
        workerLaborById.set(workerId, {
          seconds: 0,
          actualSeconds: 0,
          fallbackSeconds: 0,
          actualWorkerDayCount: 0,
          fallbackWorkerDayCount: 0,
        });
        return;
      }
      workerLaborById.set(
        workerId,
        resolveWorkerSecondsForPeriod({
          attendanceFactoryId: resolvedFactoryId,
          periodStartDateKey: effectiveCoverage.startDateKey,
          periodEndDateKey: effectiveCoverage.endDateKey,
          workerId,
        })
      );
    });

    const includedRows = preliminaryRows.filter((row) => {
      const workerLabor = workerLaborById.get(row.workerId);
      const workerSeconds = workerLabor?.seconds ?? 0;
      if (workerSeconds > 0) return true;
      diagnostics.noEligibleWorkingDayExcludedRecordCount += 1;
      pushAtTrainingSourceDiagnosticSample(diagnostics, {
        workLogId,
        workerId: row.workerId,
        styleId: row.styleId,
        styleCode: row.styleCode,
        processCode: row.processCode,
        processName: row.processName,
        quantity: Math.max(0, Math.round(row.quantity)),
        coverageStartDate: row.effectiveCoverageStartDate,
        coverageEndDate: row.effectiveCoverageEndDate,
        reason: "NO_ELIGIBLE_WORKING_DAYS",
      });
      return false;
    });
    if (includedRows.length === 0) {
      diagnostics.skippedNoUsableRowsWorkLogCount += 1;
      return draftRows;
    }

    const includedWorkerIds = new Set<number>();
    includedRows.forEach((row) => includedWorkerIds.add(row.workerId));
    let createdWorkerDraftCount = 0;
    includedWorkerIds.forEach((workerId) => {
      const workerRows = includedRows.filter((row) => row.workerId === workerId);
      const workerLabor = workerLaborById.get(workerId);
      if (!workerLabor || workerLabor.seconds <= 0 || workerRows.length === 0) return;
      const workerStages = Array.from(
        new Set(workerRows.map((row) => row.productionStage))
      );
      if (workerStages.length !== 1) {
        diagnostics.excludedMixedProductionStageRecordCount += workerRows.length;
        workerRows.forEach((row) =>
          pushAtTrainingSourceDiagnosticSample(diagnostics, {
            workLogId,
            workerId,
            styleId: row.styleId,
            styleCode: row.styleCode,
            processCode: row.processCode,
            processName: row.processName,
            quantity: Math.max(0, Math.round(row.quantity)),
            coverageStartDate: row.effectiveCoverageStartDate,
            coverageEndDate: row.effectiveCoverageEndDate,
            reason: "MIXED_PRODUCTION_STAGE_WITHOUT_MEASURED_STAGE_TIME",
          })
        );
        return;
      }
      const productionStage = normalizeProductionStage(workerStages[0]);
      const bucketKey = `${workLogId}:${workerId}:${productionStage}`;
      const effectiveCoverage = coverageByWorkerId.get(workerId);
      if (effectiveCoverage) {
        const dayCount = countDateRangeDaysInclusive(
          effectiveCoverage.startDateKey,
          effectiveCoverage.endDateKey
        );
        let cursorDateKey = effectiveCoverage.startDateKey;
        for (let offset = 0; offset < dayCount; offset += 1) {
          const workedDay = resolveWorkerSecondsForDate(cursorDateKey, workerId, resolvedFactoryId);
          if (workedDay.seconds > 0) {
            const workerDateKey = toAtTrainingWorkerDateKey(cursorDateKey, workerId, resolvedFactoryId);
            registerAtTrainingWorkerDayClaim({ state: overlapState, workerDateKey, bucketKey });
          }
          if (offset === dayCount - 1) break;
          const nextDateKey = shiftDateKeyByDays(cursorDateKey, 1);
          if (!nextDateKey) break;
          cursorDateKey = nextDateKey;
        }
      }

      const perProcessGroups = new Map<string, AtTrainingBucketProcessDraft>();
      const eventDateKeysByProcessGroupKey = new Map<string, Set<string>>();
      workerRows.forEach((row) => {
        const sourceGroupKey = toAtTrainingSourceGroupKey({
          assignmentPlanId: row.assignmentPlanId,
          styleProcessId: row.styleProcessId,
        });
        const processGroupKey = `${row.styleProcessId}::${sourceGroupKey}`;
        const eventDateKeys =
          eventDateKeysByProcessGroupKey.get(processGroupKey) ?? new Set<string>();
        const dayCount = countDateRangeDaysInclusive(
          row.effectiveCoverageStartDate,
          row.effectiveCoverageEndDate
        );
        let cursorDateKey = row.effectiveCoverageStartDate;
        for (let offset = 0; offset < dayCount; offset += 1) {
          const workedDay = resolveWorkerSecondsForDate(cursorDateKey, workerId, resolvedFactoryId);
          if (workedDay.seconds > 0) eventDateKeys.add(`${workerId}:${cursorDateKey}`);
          if (offset === dayCount - 1) break;
          const nextDateKey = shiftDateKeyByDays(cursorDateKey, 1);
          if (!nextDateKey) break;
          cursorDateKey = nextDateKey;
        }
        eventDateKeysByProcessGroupKey.set(processGroupKey, eventDateKeys);
        const current = perProcessGroups.get(processGroupKey) || {
          styleId: row.styleId,
          styleProcessId: row.styleProcessId,
          assignmentPlanId: row.assignmentPlanId,
          sourceGroupKey,
          quantity: 0,
          eventCount: 0,
        };
        current.quantity += row.quantity;
        current.eventCount = Math.max(eventDateKeys.size, 1);
        perProcessGroups.set(processGroupKey, current);
      });
      const processRows = Array.from(perProcessGroups.values()).filter(
        (item) => item.quantity > 0 && item.eventCount > 0
      );
      if (processRows.length === 0) return;

      const attendanceCoverage = Math.min(
        1,
        Math.max(0, workerLabor.actualSeconds / workerLabor.seconds)
      );
      draftRows.push({
        sourceWorkLogId: workLogId,
        workerId,
        productionStage,
        monthKey,
        workDate: normalizedCoverageEndDate,
        factoryId: resolvedFactoryId,
        laborInputSeconds: Math.max(1, Math.round(workerLabor.seconds)),
        attendanceCoverage,
        processRows,
        diagnosticRecordCount: workerRows.length,
        diagnosticActualSeconds: workerLabor.actualSeconds,
        diagnosticFallbackSeconds: workerLabor.fallbackSeconds,
        diagnosticActualWorkerDayCount: workerLabor.actualWorkerDayCount,
        diagnosticFallbackWorkerDayCount: workerLabor.fallbackWorkerDayCount,
      });
      createdWorkerDraftCount += 1;
    });
    if (createdWorkerDraftCount === 0) {
      diagnostics.skippedNoLaborInputWorkLogCount += 1;
      return draftRows;
    }
    previousPeriodEndDateByFactory.set(periodTrackerKey, normalizedCoverageEndDate);
    return draftRows;
  }, [] as AtTrainingBucketDraft[]);
  const draftByBucketKey = new Map(
    drafts.map((draft) => [
      `${draft.sourceWorkLogId}:${draft.workerId}:${draft.productionStage}`,
      draft,
    ])
  );
  const parentByBucketKey = new Map<string, string>();
  draftByBucketKey.forEach((_draft, key) => parentByBucketKey.set(key, key));
  const findRoot = (key: string): string => {
    const parent = parentByBucketKey.get(key) || key;
    if (parent === key) return key;
    const root = findRoot(parent);
    parentByBucketKey.set(key, root);
    return root;
  };
  const unionBuckets = (left: string, right: string) => {
    const leftRoot = findRoot(left);
    const rightRoot = findRoot(right);
    if (leftRoot !== rightRoot) parentByBucketKey.set(rightRoot, leftRoot);
  };
  const crossStageBucketKeys = new Set<string>();
  overlapState.ownerBucketKeysByWorkerDate.forEach((ownerKeys) => {
    const owners = Array.from(ownerKeys).filter((key) => draftByBucketKey.has(key));
    if (owners.length <= 1) return;
    const stages = new Set(owners.map((key) => draftByBucketKey.get(key)?.productionStage));
    if (stages.size > 1) {
      owners.forEach((key) => crossStageBucketKeys.add(key));
      return;
    }
    owners.slice(1).forEach((key) => unionBuckets(owners[0]!, key));
  });
  const memberKeysByRoot = new Map<string, string[]>();
  draftByBucketKey.forEach((_draft, key) => {
    if (crossStageBucketKeys.has(key)) return;
    const root = findRoot(key);
    const members = memberKeysByRoot.get(root) || [];
    members.push(key);
    memberKeysByRoot.set(root, members);
  });
  // A worker's shared attendance time cannot be reassigned to their other
  // processes when part of the output was manually closed with missing records.
  const excludedPlanIds = new Set(workLogs.flatMap(log => log.workRecords
    .filter((row:any) => row.assignmentPlan?.atTrainingExcluded)
    .map((row:any) => row.assignmentPlanId)));
  const safeDrafts = Array.from(memberKeysByRoot.values()).map((memberKeys) => {
    const memberDrafts = memberKeys.map((key) => draftByBucketKey.get(key)!).filter(Boolean);
    if (memberDrafts.length === 1) return memberDrafts[0]!;
    const first = memberDrafts[0]!;
    const memberKeySet = new Set(memberKeys);
    const claimedDateKeys = Array.from(overlapState.ownerBucketKeysByWorkerDate.entries())
      .filter(([, owners]) => Array.from(owners).some((key) => memberKeySet.has(key)))
      .map(([workerDateKey]) => parseAtTrainingWorkerDateKey(workerDateKey)?.workDate || '')
      .filter(Boolean)
      .sort();
    const labor = claimedDateKeys.reduce(
      (sum, dateKey) => {
        const day = resolveWorkerSecondsForDate(dateKey, first.workerId, first.factoryId);
        sum.seconds += day.seconds;
        if (day.source === "ACTUAL") sum.actualSeconds += day.seconds;
        else if (day.source === "FALLBACK") sum.fallbackSeconds += day.seconds;
        return sum;
      },
      { seconds: 0, actualSeconds: 0, fallbackSeconds: 0 }
    );
    const processByKey = new Map<string, AtTrainingBucketProcessDraft>();
    memberDrafts.flatMap((draft) => draft.processRows).forEach((row) => {
      const key = `${row.styleProcessId}:${row.sourceGroupKey}`;
      const current = processByKey.get(key) || { ...row, quantity: 0, eventCount: 0 };
      current.quantity += row.quantity;
      current.eventCount = Math.max(current.eventCount, claimedDateKeys.length, 1);
      processByKey.set(key, current);
    });
    return {
      ...first,
      sourceWorkLogId: Math.min(...memberDrafts.map((draft) => draft.sourceWorkLogId)),
      workDate: claimedDateKeys.at(-1) || first.workDate,
      laborInputSeconds: Math.max(1, Math.round(labor.seconds)),
      attendanceCoverage: labor.seconds > 0 ? labor.actualSeconds / labor.seconds : 0,
      processRows: Array.from(processByKey.values()),
      diagnosticRecordCount: memberDrafts.reduce((sum, draft) => sum + (draft.diagnosticRecordCount ?? 0), 0),
      diagnosticActualSeconds: labor.actualSeconds,
      diagnosticFallbackSeconds: labor.fallbackSeconds,
      diagnosticActualWorkerDayCount: claimedDateKeys.filter((dateKey) => resolveWorkerSecondsForDate(dateKey, first.workerId, first.factoryId).source === "ACTUAL").length,
      diagnosticFallbackWorkerDayCount: claimedDateKeys.filter((dateKey) => resolveWorkerSecondsForDate(dateKey, first.workerId, first.factoryId).source === "FALLBACK").length,
    };
  }).filter(draft => !draft.processRows.some(row => row.assignmentPlanId != null && excludedPlanIds.has(row.assignmentPlanId)));
  diagnostics.ambiguousOverlappingWorkerDayCount = overlapState.ambiguousWorkerDateKeys.size;
  diagnostics.ambiguousOverlapExcludedWorkerBucketCount = crossStageBucketKeys.size;
  diagnostics.ambiguousOverlapExcludedRecordCount = drafts
    .filter((draft) => crossStageBucketKeys.has(`${draft.sourceWorkLogId}:${draft.workerId}:${draft.productionStage}`))
    .reduce((sum, draft) => sum + (draft.diagnosticRecordCount ?? 0), 0);
  diagnostics.ambiguousOverlappingWorkerDaySamples = Array.from(overlapState.ambiguousWorkerDateKeys)
    .slice(0, 30)
    .map((workerDateKey) => {
      const parsedWorkerDate = parseAtTrainingWorkerDateKey(workerDateKey);
      if (!parsedWorkerDate) return null;
      const workLogIds = Array.from(overlapState.ownerBucketKeysByWorkerDate.get(workerDateKey) ?? [])
        .map((bucketKey) => Number(bucketKey.split(":", 1)[0]))
        .filter((value) => Number.isInteger(value) && value > 0)
        .sort((left, right) => left - right);
      return { ...parsedWorkerDate, workLogIds };
    })
    .filter((sample): sample is { workerId: number; workDate: string; workLogIds: number[] } =>
      sample !== null
    );

  diagnostics.actualLaborInputSeconds = safeDrafts.reduce(
    (sum, draft) => sum + (draft.diagnosticActualSeconds ?? 0), 0
  );
  diagnostics.fallbackLaborInputSeconds = safeDrafts.reduce(
    (sum, draft) => sum + (draft.diagnosticFallbackSeconds ?? 0), 0
  );
  diagnostics.actualAttendanceWorkerDayCount = safeDrafts.reduce(
    (sum, draft) => sum + (draft.diagnosticActualWorkerDayCount ?? 0), 0
  );
  diagnostics.fallbackAttendanceWorkerDayCount = safeDrafts.reduce(
    (sum, draft) => sum + (draft.diagnosticFallbackWorkerDayCount ?? 0), 0
  );
  diagnostics.fullFallbackWorkerWorkLogCount = safeDrafts.filter(
    (draft) =>
      (draft.diagnosticFallbackWorkerDayCount ?? 0) > 0 &&
      (draft.diagnosticActualWorkerDayCount ?? 0) === 0
  ).length;
  diagnostics.partialFallbackWorkerWorkLogCount = safeDrafts.filter(
    (draft) =>
      (draft.diagnosticFallbackWorkerDayCount ?? 0) > 0 &&
      (draft.diagnosticActualWorkerDayCount ?? 0) > 0
  ).length;
  diagnostics.includedWorkRecordCount = safeDrafts.reduce(
    (sum, draft) => sum + (draft.diagnosticRecordCount ?? 0), 0
  );
  diagnostics.includedWorkLogCount = new Set(
    safeDrafts.map((draft) => draft.sourceWorkLogId)
  ).size;
  diagnostics.fallbackAppliedWorkLogCount = new Set(
    safeDrafts
      .filter((draft) => (draft.diagnosticFallbackWorkerDayCount ?? 0) > 0)
      .map((draft) => draft.sourceWorkLogId)
  ).size;
  diagnostics.draftCount = safeDrafts.length;
  diagnostics.excludedWorkLogCount = Math.max(
    0,
    diagnostics.sourceWorkLogCount - diagnostics.includedWorkLogCount
  );
  diagnostics.excludedWorkRecordCount = Math.max(
    0,
    diagnostics.sourceWorkRecordCount - diagnostics.includedWorkRecordCount
  );
  return { drafts: safeDrafts, diagnostics };
};

export const resolveAssignmentPlanStyleMetaById = async ({
  orgId,
  assignmentPlanIds,
  db = prisma,
}: {
  orgId: number;
  assignmentPlanIds: number[];
  db?: any;
}) => {
  const normalizedPlanIds = collectPositiveIntSet(...assignmentPlanIds);
  if (normalizedPlanIds.length === 0) return new Map<number, any>();

  const plans = await db.assignmentPlan.findMany({
    where: { orgId, id: { in: normalizedPlanIds } },
    select: {
      id: true,
      styleId: true,
      style: {
        select: {
          id: true,
          code: true,
          name: true,
        },
      },
    },
  });

  // AssignmentPlan.styleId/style relation is the only source here. If it is
  // missing, callers must surface the missing canonical FK instead of guessing
  // from AssignmentCard payload or cardId strings.
  const styleMetaByPlanId = new Map<number, any>();
  ensureArray(plans).forEach((plan) => {
    const planId = toPositiveIntOrNull(plan?.id);
    if (planId === null) return;
    const directStyleId = toPositiveIntOrNull(plan?.style?.id ?? plan?.styleId);
    if (directStyleId === null) return;
    styleMetaByPlanId.set(planId, {
      styleId: directStyleId,
      styleCode: resolveOptionalString(plan?.style?.code, null),
      styleName: resolveOptionalString(plan?.style?.name, null),
    });
  });

  return styleMetaByPlanId;
};


export const isWorkLogCoverageMissingColumnError = (error: any) => {
  const code = resolveOptionalString((error as any)?.code, "") || "";
  if (code !== "P2022") return false;
  const missingColumn =
    resolveOptionalString((error as any)?.meta?.column, null) ||
    resolveOptionalString((error as any)?.message, "");
  if (!missingColumn) return false;
  return /((WorkLog\.)?(coverageStartDate|coverageEndDate|entryMode))|((WorkRecord\.)?(effectiveCoverageStartDate|effectiveCoverageEndDate))/i.test(
    missingColumn
  );
};

export const collectWorkRecordAssignmentPlanIds = (records: any): number[] =>
  Array.from(
    new Set(
      ensureArray(records)
        .map((record) => toPositiveIntOrNull(record?.assignmentPlanId))
        .filter((planId): planId is number => planId !== null)
    )
  );

export const resolveWorkLogCoverageStartDate = (source: any, fallbackDate: string | null = null) =>
  normalizeDateKey(source?.coverageStartDate) ||
  normalizeDateKey(fallbackDate) ||
  null;


export const resolveWorkLogCoverageEndDate = (source: any, fallbackDate: string | null = null) =>
  normalizeDateKey(source?.coverageEndDate) ||
  normalizeDateKey(fallbackDate) ||
  null;
