import {
  DEFAULT_TIME_REF_QUANTITY,
  StyleStBucket,
  buildCustomStyleSpecCode,
  buildStyleProcessLocalizedNamesFromComposition,
  normalizeProcessNameKey,
  normalizeStyleProcess,
  normalizeStyleProcessCodeSegment,
  normalizeStyleProcessComposition,
  normalizeStyleProcessStBuckets,
  normalizeStyleProcesses,
  resolveStyleProcessDisplayCode,
  toStyleAtParams,
} from './processValues';
import { Prisma } from '@prisma/client';
import { buildSharedAtPrediction, buildValidatedSharedAtPrediction } from '../services/atSharedPrior';
import { confirmedStyleProcessIds } from '../services/styleProcessVersionLifecycle';
import { contentMemo } from '../services/contentMemo';
import { createHttpError } from '../utils/http';
import {
  ensureArray,
  resolveOptionalString,
  toNumberOrNull,
  toPositiveInt,
  toPositiveIntOrNull,
} from '../utils/common';
import { normalizeProcessCodeKey, normalizeProcessGenderScope, toOptionalProcessSeconds } from '../production/assignmentProgressCore';
import { prisma } from '../db';


const buildStyleProcessCodeFromComposition = (
  composition: any,
  fallback: any = null
) => {
  const normalizedComposition = normalizeStyleProcessComposition(composition);
  if (!normalizedComposition) {
    return normalizeStyleProcessCodeSegment(fallback);
  }
  const tokens = [
    ...normalizedComposition.locations.map((entry: any) =>
      resolveOptionalString(entry?.code, null)
    ),
    ...ensureArray((normalizedComposition as any)?.targetPairs).flatMap((pair: any) => [
      resolveOptionalString(pair?.target?.code, null),
      resolveOptionalString(pair?.targetSpec?.code, null) ||
        buildCustomStyleSpecCode(pair?.targetSpec?.label),
    ]),
    ...ensureArray((normalizedComposition as any)?.actionPairs).flatMap((pair: any) => [
      resolveOptionalString(pair?.action?.code, null),
      resolveOptionalString(pair?.actionSpec?.code, null) ||
        buildCustomStyleSpecCode(pair?.actionSpec?.label),
    ]),
  ]
    .map((token) => normalizeStyleProcessCodeSegment(token))
    .filter(Boolean);

  if (tokens.length > 0) return tokens.join("_");
  return normalizeStyleProcessCodeSegment(fallback);
};


const resolveStyleProcessVisibleCode = (
  rowProcessCode: any,
  displayProcess: any = null
) => {
  if (
    displayProcess &&
    typeof displayProcess === "object" &&
    !Array.isArray(displayProcess)
  ) {
    const displayCode = resolveStyleProcessDisplayCode((displayProcess as any).code);
    if (displayCode) return displayCode;
    if ("code" in (displayProcess as any)) return null;
  }
  return resolveOptionalString(rowProcessCode, null);
};


// Earlier observations remain immutable audit evidence. v4 keeps the v3
// one-pass ST allocation but isolates every labor pool by production stage.
export const AT_V2_MODEL_VERSION = "v5-worker-period";


export type StyleStorageClient = Prisma.TransactionClient | typeof prisma;


const STYLE_PROCESS_STANDARD_INCLUDE: Prisma.StyleProcessInclude = {
  standards: {
    orderBy: [
      { quantityBucketEntry: { bucketQuantity: "asc" } },
      { id: "asc" },
    ],
    include: { quantityBucketEntry: true },
  },
  atObservations: {
    where: { modelVersion: AT_V2_MODEL_VERSION, assignmentPlan: { atTrainingExcluded: false } },
    orderBy: [{ quantity: "asc" }, { assignmentPlanId: "asc" }],
  },
  _count: { select: { workRecords: true, outsourcedWorkRecords: true } },
};


const PRODUCTION_STAGES = ["SEWING", "IRONING", "INSPECTION", "PACKING"] as const;

export type ProductionStageValue = (typeof PRODUCTION_STAGES)[number];

export const normalizeProductionStage = (value: any): ProductionStageValue => {
  const normalized = String(value ?? "").trim().toUpperCase();
  return PRODUCTION_STAGES.includes(normalized as ProductionStageValue)
    ? (normalized as ProductionStageValue)
    : "SEWING";
};


const resolveStyleProcessStorageCode = (process: any, index: number) => {
  const explicitCode = normalizeProcessCodeKey(process?.code);
  if (explicitCode) return explicitCode;
  const storedCode = normalizeProcessCodeKey(process?.storageCode);
  if (storedCode) return storedCode;
  const compositionCode = buildStyleProcessCodeFromComposition(
    process?.processComposition,
    null
  );
  const codeKey = normalizeProcessCodeKey(compositionCode);
  if (codeKey) return codeKey;
  const nameKey = normalizeProcessNameKey(process?.name);
  if (nameKey) return nameKey.toUpperCase();
  return `PROC_${index + 1}`;
};


const buildCompleteStyleProcessStBuckets = ({
  ptSeconds,
  stBuckets,
}: {
  ptSeconds: number | null;
  stBuckets: StyleStBucket[];
}): StyleStBucket[] => {
  const byQuantity = new Map<number, StyleStBucket>();
  ensureArray(stBuckets).forEach((bucket) => {
    const bucketQuantity = toPositiveIntOrNull((bucket as any)?.bucketQuantity);
    const bucketStSeconds = toOptionalProcessSeconds((bucket as any)?.bucketStSeconds);
    if (bucketQuantity === null || bucketStSeconds === null || bucketStSeconds <= 0) return;
    byQuantity.set(bucketQuantity, {
      bucketQuantity,
      bucketStSeconds,
      setBy: resolveOptionalString((bucket as any)?.setBy, null),
      setAt: resolveOptionalString((bucket as any)?.setAt, null),
      updatedAt: resolveOptionalString((bucket as any)?.updatedAt, null),
    });
  });

  return Array.from(byQuantity.values()).sort(
    (left, right) => left.bucketQuantity - right.bucketQuantity
  );
};


const STYLE_PROCESS_ST_WRITE_MODE_MANUAL_EDIT = "MANUAL_EDIT";


const normalizeStyleProcessStBucketWriteMode = (value: any): string | null => {
  const normalized = resolveOptionalString(value, "")?.trim().toUpperCase();
  if (normalized === STYLE_PROCESS_ST_WRITE_MODE_MANUAL_EDIT) {
    return STYLE_PROCESS_ST_WRITE_MODE_MANUAL_EDIT;
  }
  return null;
};


const normalizeStyleProcessStBucketUpdateQuantities = (value: any): number[] =>
  Array.from(
    new Set(
      ensureArray(value)
        .map((item) => toPositiveIntOrNull(item))
        .filter((item): item is number => item !== null)
    )
  ).sort((left, right) => left - right);


const buildStyleProcessStorageDrafts = (processes: any): any[] =>
  normalizeStyleProcesses(processes).map((process, index) => {
    const normalizedComposition = normalizeStyleProcessComposition(
      (process as any)?.processComposition
    );
    const ptSeconds = toOptionalProcessSeconds((process as any)?.pt);
    const localizedNames = buildStyleProcessLocalizedNamesFromComposition(
      normalizedComposition,
      {
        name: (process as any)?.name,
        nameKo: (process as any)?.nameKo,
        nameEn: (process as any)?.nameEn,
        nameVi: (process as any)?.nameVi,
      }
    );
    const manualName = resolveOptionalString((process as any)?.manualName, null);
    const providedStBuckets = normalizeStyleProcessStBuckets(
      (process as any)?.stBuckets ?? (process as any)?.stValues
    );
    const stBucketWriteMode = normalizeStyleProcessStBucketWriteMode(
      (process as any)?.stBucketWriteMode
    );
    return {
      styleProcessId: toPositiveIntOrNull(
        (process as any)?.styleProcessId ?? (process as any)?.id
      ),
      processCode: resolveStyleProcessStorageCode(process, index),
      processName:
        manualName ??
        resolveOptionalString((process as any)?.name, null) ??
        resolveOptionalString((process as any)?.nameEn, null) ??
        resolveOptionalString(localizedNames.nameEn, null) ??
        resolveOptionalString((process as any)?.code, null) ??
        resolveStyleProcessStorageCode(process, index),
      productionStage: normalizeProductionStage((process as any)?.productionStage),
      genderScope: normalizeProcessGenderScope((process as any)?.genderScope),
      processComposition: normalizedComposition,
      processDescription: resolveOptionalString((process as any)?.description, null),
      timesPerPiece: toPositiveInt(
        (process as any)?.timesPerPiece ?? (process as any)?.quantity ?? (process as any)?.processQuantity,
        1
      ),
      sortOrder: index,
      ptSeconds,
      atParams: toStyleAtParams((process as any)?.atParams),
      stBucketWriteMode,
      stBucketUpdateQuantities: normalizeStyleProcessStBucketUpdateQuantities(
        (process as any)?.stBucketUpdateQuantities
      ),
      stBuckets:
        stBucketWriteMode === STYLE_PROCESS_ST_WRITE_MODE_MANUAL_EDIT
          ? providedStBuckets
          : buildCompleteStyleProcessStBuckets({
              ptSeconds,
              stBuckets: providedStBuckets,
            }),
    };
  });


export const loadStyleProcessNameLookup = async ({
  orgId,
  processCodes,
  db = prisma,
}: {
  orgId?: number | null;
  processCodes: any[];
  db?: StyleStorageClient;
}) => {
  const resolvedOrgId = toPositiveIntOrNull(orgId);
  const codes = Array.from(
    new Set(
      ensureArray(processCodes)
        .map((value) => resolveOptionalString(value, null))
        .filter((value): value is string => Boolean(value))
    )
  );
  if (resolvedOrgId === null || codes.length === 0) {
    return new Map<
      string,
      {
        name: string | null;
        nameKo: string | null;
        nameEn: string | null;
        nameVi: string | null;
      }
    >();
  }

  const rows = await db.attrProcess.findMany({
    where: {
      orgId: resolvedOrgId,
      code: { in: codes },
    },
    select: {
      code: true,
      name: true,
      nameKo: true,
      nameEn: true,
      nameVi: true,
    },
  });

  return rows.reduce((map, row) => {
    const codeKey = normalizeProcessCodeKey(row.code);
    if (!codeKey) return map;
    const fallbackName = resolveOptionalString(row.name, null);
    map.set(codeKey, {
      name: fallbackName,
      nameKo: resolveOptionalString(row.nameKo, null),
      nameEn: resolveOptionalString(row.nameEn, null) ?? fallbackName,
      nameVi: resolveOptionalString(row.nameVi, null),
    });
    return map;
  }, new Map<
    string,
    {
      name: string | null;
      nameKo: string | null;
      nameEn: string | null;
      nameVi: string | null;
    }
  >());
};


export const buildStyleProcessMirrorFromRows = (
  rows: any[] = [],
  processNameLookup = new Map<
    string,
    {
      name: string | null;
      nameKo: string | null;
      nameEn: string | null;
      nameVi: string | null;
    }
  >(),
  displayProcesses: any = []
) =>
  (() => {
    const displayProcessList = ensureArray(displayProcesses);
    return ensureArray(rows)
      .slice()
      .sort(
        (left, right) =>
          Number(left?.sortOrder ?? 0) - Number(right?.sortOrder ?? 0) ||
          Number(left?.id ?? 0) - Number(right?.id ?? 0)
      )
      .map((row, index) => {
        const displayProcess = displayProcessList[index] ?? null;
        const normalizedComposition = normalizeStyleProcessComposition(
          row.processComposition
        );
        const masterNames =
          processNameLookup.get(normalizeProcessCodeKey(row.processCode)) ?? null;
        const localizedNames = buildStyleProcessLocalizedNamesFromComposition(
          normalizedComposition,
          {
            name: masterNames?.nameEn ?? masterNames?.name ?? row.processName,
            nameKo: masterNames?.nameKo ?? null,
            nameEn: masterNames?.nameEn ?? masterNames?.name ?? row.processName,
            nameVi: masterNames?.nameVi ?? null,
          }
        );
        const manualName = resolveOptionalString(row.processName, null);
        const workRecordCount =
          Number(row?._count?.workRecords ?? 0) + Number(row?._count?.outsourcedWorkRecords ?? 0);
        return normalizeStyleProcess({
          id: row.id ?? null,
          styleProcessId: row.id ?? null,
          code: resolveStyleProcessVisibleCode(row.processCode, displayProcess),
          storageCode: row.processCode,
          manualName,
          productionStage: normalizeProductionStage(row.productionStage),
          genderScope: normalizeProcessGenderScope(row.genderScope),
          name:
            manualName ||
            localizedNames.nameEn ||
            masterNames?.nameEn ||
            masterNames?.name ||
            row.processName,
          nameKo: manualName || localizedNames.nameKo || masterNames?.nameKo,
          nameEn:
            manualName ||
            localizedNames.nameEn ||
            masterNames?.nameEn ||
            masterNames?.name ||
            row.processName,
          nameVi: manualName || localizedNames.nameVi || masterNames?.nameVi,
          processComposition: normalizedComposition,
          description: row.processDescription ?? null,
          timesPerPiece: row.timesPerPiece ?? 1,
          pt: toOptionalProcessSeconds(row.ptSeconds),
          atParams: toStyleAtParams(row.atParams),
          atStFallbackApproved: row.atStFallbackApproved === true,
          atStFallbackSourceAssignmentPlanId: toPositiveIntOrNull(
            row.atStFallbackSourceAssignmentPlanId
          ),
          atStFallbackApprovedAt:
            row.atStFallbackApprovedAt instanceof Date
              ? row.atStFallbackApprovedAt.toISOString()
              : resolveOptionalString(row.atStFallbackApprovedAt, null),
          atModelVersion: AT_V2_MODEL_VERSION,
          atV2Observations: ensureArray(row._count?.outsourcedWorkRecords > 0 && row._count?.workRecords === 0 ? [] : row.atObservations).map((observation) => ({
            assignmentPlanId: toPositiveIntOrNull(observation.assignmentPlanId),
            quantity: toPositiveIntOrNull(observation.quantity),
            allocatedLaborInputSeconds: toNumberOrNull(
              observation.allocatedLaborInputSeconds
            ),
            sourceLaborInputSeconds: toNumberOrNull(
              observation.sourceLaborInputSeconds
            ),
            unexplainedLaborInputSeconds: toNumberOrNull(
              observation.unexplainedLaborInputSeconds
            ),
            perPieceObservedSeconds: toNumberOrNull(
              observation.perPieceObservedSeconds
            ),
            workerCount: toNonNegativeInt(observation.workerCount, 0),
            eventCountMax: toNumberOrNull(observation.eventCountMax),
            eventCountWeighted: toNumberOrNull(observation.eventCountWeighted),
            attendanceCoverage: toNumberOrNull(observation.attendanceCoverage),
            singleProcessLaborShare: toNumberOrNull(
              observation.singleProcessLaborShare
            ),
            observationPeriodStartDate: resolveOptionalString(
              observation.observationPeriodStartDate,
              null
            ),
            observationPeriodEndDate: resolveOptionalString(
              observation.observationPeriodEndDate,
              null
            ),
            trainedPeriod: resolveOptionalString(observation.trainedPeriod, null),
          })),
          stBuckets: ensureArray(row.standards).map((standard) => ({
            bucketQuantity: toPositiveIntOrNull(
              (standard as any)?.quantityBucketEntry?.bucketQuantity
            ),
            bucketStSeconds: toOptionalProcessSeconds((standard as any)?.bucketStSeconds),
            setBy: resolveOptionalString((standard as any)?.setBy, null),
            setAt:
              (standard as any)?.setAt instanceof Date
                ? (standard as any).setAt.toISOString()
                : resolveOptionalString((standard as any)?.setAt, null),
            updatedAt:
              (standard as any)?.updatedAt instanceof Date
                ? (standard as any).updatedAt.toISOString()
                : resolveOptionalString((standard as any)?.updatedAt, null),
          })),
          timeRefQuantity:
            ensureArray(row.standards)[0]?.quantityBucketEntry?.bucketQuantity ??
            DEFAULT_TIME_REF_QUANTITY,
          workRecordCount,
          hasWorkRecords: workRecordCount > 0,
          instanceId: `${row.processCode || "PROC"}-${row.id || index}-${index}`,
        });
      });
  })();


export const loadStyleProcessRowsByStyleId = async (
  styleIds: number[],
  options: {
    processOrgId?: number | null;
    db?: StyleStorageClient;
    styles?: any[];
    bucketContext?: Map<number, any>;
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
  const activeStyles = options.styles ?? await db.style.findMany({
    where: { id: { in: normalizedStyleIds } },
    select: { id: true, customerOrgId: true },
  });
  const activeVersionByProcessScope = new Map<string, number>();
  const processScopes =
    processOrgId !== null
      ? activeStyles.map((style) => ({ orgId: processOrgId, styleId: style.id }))
      : await db.styleProcess.findMany({
          where: { styleId: { in: normalizedStyleIds } },
          select: { orgId: true, styleId: true },
          distinct: ["orgId", "styleId"],
        });
  const processOrgIds = Array.from(
    new Set(processScopes.map((row: any) => Number(row.orgId)))
  );
  for (const manufacturerOrgId of processOrgIds) {
    const scopedStyleIds = new Set(
      processScopes
        .filter((row: any) => Number(row.orgId) === manufacturerOrgId)
        .map((row: any) => Number(row.styleId))
    );
    const scopedStyles = activeStyles.filter((style) => scopedStyleIds.has(style.id));
    const contextByStyleId = options.bucketContext ?? await loadRelationshipTimeBucketContextByStyleId({
      db,
      manufacturerOrgId,
      styles: scopedStyles,
    });
    scopedStyles.forEach((style) => {
      const versionId = toPositiveIntOrNull(
        contextByStyleId.get(style.id)?.version?.id
      );
      if (versionId !== null) {
        activeVersionByProcessScope.set(`${manufacturerOrgId}:${style.id}`, versionId);
      }
    });
  }
  const activeVersionIds = Array.from(
    new Set(activeVersionByProcessScope.values())
  );
  const rows = await db.styleProcess.findMany({
    where: {
      styleId: { in: normalizedStyleIds },
      ...(processOrgId !== null ? { orgId: processOrgId } : {}),
      // Live process mirror for current/future assignment use - deactivated
      // processes should not appear here (existing assignments already made
      // before deactivation keep their own frozen assignmentCtSnapshot,
      // which this does not touch).
      isActive: true,
    },
    include: {
      ...STYLE_PROCESS_STANDARD_INCLUDE,
      standards: {
        orderBy: [
          { quantityBucketEntry: { bucketQuantity: "asc" as const } },
          { id: "asc" as const },
        ],
        include: { quantityBucketEntry: true },
        where: {
          quantityBucketSetVersionId: { in: activeVersionIds },
        },
      },
    },
    orderBy: [{ styleId: "asc" }, { sortOrder: "asc" }, { id: "asc" }],
  });
  return rows.reduce((map, row) => {
    const activeVersionId =
      activeVersionByProcessScope.get(`${row.orgId}:${row.styleId}`) ?? null;
    const activeRow = {
      ...row,
      standards: ensureArray(row.standards).filter(
        (standard: any) =>
          activeVersionId !== null &&
          standard.quantityBucketSetVersionId === activeVersionId
      ),
    };
    const current = map.get(row.styleId) || [];
    current.push(activeRow);
    map.set(row.styleId, current);
    return map;
  }, new Map<number, any[]>());
};


const refreshStyleProcessMirrorForStyleIds = async (
  styleIds: number[],
  options: {
    processOrgId?: number | null;
    db?: StyleStorageClient;
  } = {}
) => loadStyleProcessRowsByStyleId(styleIds, options);


const memoStyleAtPredictions = contentMemo<Map<number, any>>();

export const loadStyleAtPredictions = async (rowsByStyleId: Map<number, any[]>, db: StyleStorageClient, { includeValidation = true } = {}) => {
  const targetRows = Array.from(rowsByStyleId.values()).flat();
  if (targetRows.length === 0) return new Map<number, any>();
  const priorOrgIds = [...new Set(targetRows.map(row => row.orgId))];
  const donorRows = await db.styleProcess.findMany({
    where: { orgId: { in: priorOrgIds }, isActive: true, OR: [{ workRecords: { some: {} } }, { outsourcedWorkRecords: { none: {} } }] },
    include: { style: { select: { categoryId: true, collection: true } }, atObservations: { where: { modelVersion: AT_V2_MODEL_VERSION, assignmentPlan: { atTrainingExcluded: false } } } },
    orderBy: { id: 'asc' },
  });
  const categoryByStyle = new Map(donorRows.map(row => [row.styleId, row.style]));
  // Held-out trials add reliability statistics only. Progress reads the same fitted curve.
  const predict = includeValidation ? buildValidatedSharedAtPrediction : buildSharedAtPrediction;
  return memoStyleAtPredictions([AT_V2_MODEL_VERSION, includeValidation, targetRows, donorRows], () => {
    // Same eligibility as the predictor. Reuse one validation context per cohort.
    const cohort = (row: any) => JSON.stringify([row.orgId, row.productionStage, row.genderScope]);
    const donors = new Map<string, any[]>();
    for (const row of donorRows) {
      const key = cohort(row);
      const group = donors.get(key) ?? [];
      group.push(row);
      donors.set(key, group);
    }
    return new Map(targetRows.map(row => {
      // Runtime-only marker. Never fit vendor output or borrow another style's curve for it.
      const outsourcedOnly = row._count?.outsourcedWorkRecords > 0 && row._count?.workRecords === 0;
      return [row.id, outsourcedOnly ? { version: 'outsourced-st-v1' }
        : predict({ ...row, style: categoryByStyle.get(row.styleId) }, donors.get(cohort(row)) ?? [])];
    }));
  });

};


export const syncStyleProcessStorageForStyle = async ({
  styleId,
  orgId,
  processes,
  db = prisma,
}: {
  styleId: number;
  orgId: number;
  processes: any;
  db?: StyleStorageClient;
}) => {
  const processOrgId = toPositiveIntOrNull(orgId);
  if (processOrgId === null) {
    throw createHttpError(400, "invalid style process orgId");
  }
  const styleBucketVersion = await db.style.findUnique({
    where: { id: styleId },
    select: {
      id: true,
      customerOrgId: true, orgId: true,
      timeBucketSetVersionId: true,
      timeBucketSetVersion: {
        select: {
          entries: { select: { id: true, bucketQuantity: true } },
        },
      },
    },
  });
  if (!styleBucketVersion) {
    throw createHttpError(404, `style ${styleId} not found`);
  }
  const [relationshipStyleBucketVersion] = applyRelationshipTimeBucketContexts({
    styles: [styleBucketVersion],
    contextByStyleId: await loadRelationshipTimeBucketContextByStyleId({
      db,
      manufacturerOrgId: processOrgId,
      styles: [styleBucketVersion],
    }),
  });
  const timeBucketSetVersionId = toPositiveIntOrNull(
    relationshipStyleBucketVersion?.timeBucketSetVersionId
  );
  if (timeBucketSetVersionId === null) {
    throw createHttpError(409, `style ${styleId} is missing a time bucket version`);
  }
  const bucketEntryByQuantity = new Map(
    ensureArray(relationshipStyleBucketVersion?.timeBucketSetVersion?.entries).map((entry: any) => [
      entry.bucketQuantity,
      entry,
    ])
  );
  const requireBucketEntry = (bucketQuantity: number) => {
    const entry = bucketEntryByQuantity.get(bucketQuantity);
    if (!entry) {
      throw createHttpError(
        409,
        `style ${styleId} has no quantity bucket entry for ${bucketQuantity}`
      );
    }
    return entry;
  };
  const drafts = buildStyleProcessStorageDrafts(processes);
  const existingRows = await db.styleProcess.findMany({
    where: { styleId, orgId: processOrgId, sourceOrgId: 0 },
    select: {
      id: true,
      processCode: true,
      processName: true,
      productionStage: true,
      isActive: true,
      standards: {
        select: {
          bucketStSeconds: true,
          setBy: true,
          setAt: true,
          updatedAt: true,
          quantityBucketEntry: { select: { id: true, bucketQuantity: true } },
        },
      },
      _count: { select: { workRecords: true, outsourcedWorkRecords: true } },
    },
  });
  const existingById = new Map(existingRows.map((row) => [Number(row.id), row]));
  const existingByCode = new Map(
    existingRows.map((row) => [normalizeProcessCodeKey(row.processCode), row])
  );
  const invalidDraftIds = drafts
    .map((draft) => toPositiveIntOrNull(draft?.styleProcessId))
    .filter((id): id is number => id !== null && !existingById.has(id));
  if (invalidDraftIds.length > 0) {
    throw createHttpError(
      409,
      `스타일 공정 참조가 현재 스타일과 일치하지 않습니다. 페이지를 새로고침한 뒤 다시 시도해주세요. 대상: ${invalidDraftIds
        .slice(0, 5)
        .join(", ")}`
    );
  }
  const draftTargets = drafts.map((draft) => {
    const draftId = toPositiveIntOrNull(draft?.styleProcessId);
    const existingByDraftId =
      draftId !== null ? existingById.get(draftId) ?? null : null;
    const existingByDraftCode =
      existingByCode.get(normalizeProcessCodeKey(draft.processCode)) ?? null;
    return {
      draft,
      existingRow: existingByDraftId ?? existingByDraftCode,
    };
  });
  const nextExistingIds = new Set(
    draftTargets
      .map(({ existingRow }) => toPositiveIntOrNull(existingRow?.id))
      .filter((id): id is number => id !== null)
  );
  const seenDraftExistingIds = new Set<number>();
  for (const { existingRow } of draftTargets) {
    const existingRowId = toPositiveIntOrNull(existingRow?.id);
    if (existingRowId === null) continue;
    if (seenDraftExistingIds.has(existingRowId)) {
      throw createHttpError(
        400,
        "같은 스타일 공정이 저장 payload에 두 번 포함되어 있습니다. 페이지를 새로고침한 뒤 다시 시도해주세요."
      );
    }
    seenDraftExistingIds.add(existingRowId);
  }

  const versionReferencedProcessIds = existingRows.length ? confirmedStyleProcessIds(await db.styleProcessVersion.findMany({
    where: { orgId: processOrgId, styleId }, select: { processSnapshot: true },
  })) : new Set<number>();
  if (existingRows.length > 0) {
    // Only currently-active rows missing from the draft represent removal
    // intent - an already-inactive row is naturally absent from every normal
    // save (the editable list only shows active rows) and must not be
    // touched just because of that.
    const rowsToRemove = existingRows.filter(
      (row) => row.isActive && !nextExistingIds.has(row.id)
    );
    const rowsToDeactivate = rowsToRemove.filter(
      (row) =>
        versionReferencedProcessIds.has(row.id) || Number(row?._count?.workRecords ?? 0) + Number(row?._count?.outsourcedWorkRecords ?? 0) > 0
    );
    const rowsToHardDelete = rowsToRemove.filter(
      (row) =>
        !versionReferencedProcessIds.has(row.id) && Number(row?._count?.workRecords ?? 0) + Number(row?._count?.outsourcedWorkRecords ?? 0) === 0
    );
    // Confirmed versions can precede every assignment and work record. Their
    // process IDs must survive removal from the editable draft too.
    // A process with linked WorkRecord/OutsourcedWorkRecord rows can never be
    // hard-deleted (WorkRecord.styleProcessId is onDelete: Restrict, and
    // deleting it would orphan the historical AT/payroll data those records
    // feed) - deactivate it instead so it drops out of the active process
    // list/ST/PT/AT totals and future AT training candidates, while its
    // history stays intact and queryable. See AGENTS.md StyleProcess
    // deactivation policy (2026-08-19).
    if (rowsToDeactivate.length > 0) {
      await db.styleProcess.updateMany({
        where: { id: { in: rowsToDeactivate.map((row) => row.id) } },
        data: { isActive: false },
      });
    }
    if (rowsToHardDelete.length > 0) {
      await db.styleProcess.deleteMany({
        where: { id: { in: rowsToHardDelete.map((row) => row.id) } },
      });
    }
  }

  for (const { draft, existingRow } of draftTargets) {
    const existingId = existingRow?.id;
    if (
      existingRow &&
      (versionReferencedProcessIds.has(existingRow.id) || (Number(existingRow?._count?.workRecords ?? 0) +
        Number(existingRow?._count?.outsourcedWorkRecords ?? 0)) > 0) &&
      normalizeProductionStage(existingRow.productionStage) !== draft.productionStage
    ) {
      throw createHttpError(
        409,
        versionReferencedProcessIds.has(existingRow.id)
          ? "확정 버전에 포함된 공정의 작업 종류는 변경할 수 없습니다. 새 작업 종류의 공정을 추가해 주세요."
          : "작업기록이 연결된 공정의 작업 종류는 변경할 수 없습니다. 새 작업 종류의 공정을 추가해 주세요."
      );
    }
    const row = existingId
      ? await db.styleProcess.update({
          where: { id: existingId },
          data: {
            processCode: draft.processCode,
            processName: draft.processName,
            productionStage: draft.productionStage,
            genderScope: draft.genderScope,
            processComposition: draft.processComposition ?? Prisma.JsonNull,
            processDescription: draft.processDescription,
            timesPerPiece: draft.timesPerPiece,
            sortOrder: draft.sortOrder,
            ptSeconds: draft.ptSeconds,
            atParams: draft.atParams,
            // Being present in the submitted draft is reactivation intent -
            // this also covers bringing a previously-deactivated process
            // back by matching its processCode.
            isActive: true,
          },
        })
      : await db.styleProcess.upsert({
          where: {
            styleId_orgId_processCode: {
              sourceOrgId: 0,
              styleId,
              orgId: processOrgId,
              processCode: draft.processCode,
            },
          },
          update: {
            processName: draft.processName,
            productionStage: draft.productionStage,
            genderScope: draft.genderScope,
            processComposition: draft.processComposition ?? Prisma.JsonNull,
            processDescription: draft.processDescription,
            timesPerPiece: draft.timesPerPiece,
            sortOrder: draft.sortOrder,
            ptSeconds: draft.ptSeconds,
            atParams: draft.atParams,
            isActive: true,
          },
          create: {
            orgId: processOrgId,
            styleId,
            processCode: draft.processCode,
            processName: draft.processName,
            productionStage: draft.productionStage,
            genderScope: draft.genderScope,
            processComposition: draft.processComposition ?? Prisma.JsonNull,
            processDescription: draft.processDescription,
            timesPerPiece: draft.timesPerPiece,
            sortOrder: draft.sortOrder,
            ptSeconds: draft.ptSeconds,
            atParams: draft.atParams,
          },
        });
    if (!existingRow) {
      await db.styleProcessStandard.deleteMany({
        where: { styleProcessId: row.id },
      });
      if (draft.stBuckets.length > 0) {
        await db.styleProcessStandard.createMany({
          data: draft.stBuckets.map((stValue: StyleStBucket) => ({
            orgId: processOrgId,
            styleProcessId: row.id,
            quantityBucketEntryId: requireBucketEntry(stValue.bucketQuantity).id,
            quantityBucketSetVersionId: timeBucketSetVersionId,
            bucketStSeconds: stValue.bucketStSeconds,
            setBy: stValue.setBy,
            setAt: stValue.setAt ? new Date(stValue.setAt) : undefined,
          })),
          skipDuplicates: true,
        });
      }
      continue;
    }

    if (draft.stBucketWriteMode !== STYLE_PROCESS_ST_WRITE_MODE_MANUAL_EDIT) {
      continue;
    }

    const updateQuantities = ensureArray(draft.stBucketUpdateQuantities)
      .map((quantity) => toPositiveIntOrNull(quantity))
      .filter((quantity): quantity is number => quantity !== null);
    if (updateQuantities.length === 0) {
      continue;
    }
    const stBucketByQuantity = ensureArray(draft.stBuckets).reduce(
      (map, stValue) => {
        const bucketQuantity = toPositiveIntOrNull((stValue as any)?.bucketQuantity);
        const bucketStSeconds = toOptionalProcessSeconds(
          (stValue as any)?.bucketStSeconds
        );
        if (bucketQuantity === null || bucketStSeconds === null || bucketStSeconds <= 0) {
          return map;
        }
        map.set(bucketQuantity, {
          bucketQuantity,
          bucketStSeconds,
          setBy: resolveOptionalString((stValue as any)?.setBy, null) ?? "MANUAL",
          setAt: resolveOptionalString((stValue as any)?.setAt, null),
        });
        return map;
      },
      new Map<number, StyleStBucket>()
    );
    const now = new Date();
    await Promise.all(
      updateQuantities.map(async (bucketQuantity) => {
        const stValue = stBucketByQuantity.get(bucketQuantity) ?? null;
        const bucketEntry = requireBucketEntry(bucketQuantity);
        if (!stValue) {
          await db.styleProcessStandard.deleteMany({
            where: {
              styleProcessId: row.id,
              quantityBucketEntryId: bucketEntry.id,
            },
          });
          return;
        }
        await db.styleProcessStandard.upsert({
          where: {
            styleProcessId_quantityBucketEntryId: {
              styleProcessId: row.id,
              quantityBucketEntryId: bucketEntry.id,
            },
          },
          create: {
            orgId: processOrgId,
            styleProcessId: row.id,
            quantityBucketEntryId: bucketEntry.id,
            quantityBucketSetVersionId: timeBucketSetVersionId,
            bucketStSeconds: stValue.bucketStSeconds,
            setBy: stValue.setBy,
            setAt: stValue.setAt ? new Date(stValue.setAt) : now,
          },
          update: {
            bucketStSeconds: stValue.bucketStSeconds,
            setBy: stValue.setBy,
            setAt: stValue.setAt ? new Date(stValue.setAt) : now,
          },
        });
      })
    );
  }

  const rowsByStyleId = await refreshStyleProcessMirrorForStyleIds([styleId], {
    processOrgId,
    db,
  });
  const rows = rowsByStyleId.get(styleId) || [];
  const processNameLookup = await loadStyleProcessNameLookup({
    orgId: processOrgId,
    processCodes: rows.map((row) => row?.processCode),
    db,
  });
  return buildStyleProcessMirrorFromRows(rows, processNameLookup, processes);
};


const isStyleProcessStorageOutOfSync = ({
  style,
  rows,
}: {
  style: any;
  rows: any[];
}) => {
  const drafts = buildStyleProcessStorageDrafts(style?.processes);
  if (drafts.length === 0) return false;
  if (rows.length !== drafts.length) return true;

  const rowsByCode = ensureArray(rows).reduce((map, row) => {
    const codeKey = normalizeProcessCodeKey(row?.processCode);
    if (!codeKey) return map;
    map.set(codeKey, row);
    return map;
  }, new Map<string, any>());

  for (const draft of drafts) {
    const codeKey = normalizeProcessCodeKey(draft?.processCode);
    if (!codeKey) return true;
    const row = rowsByCode.get(codeKey);
    if (!row) return true;

    const draftPtSeconds = toOptionalProcessSeconds(draft?.ptSeconds);
    const rowPtSeconds = toOptionalProcessSeconds(row?.ptSeconds);
    if (draftPtSeconds !== rowPtSeconds) return true;

    const draftTimesPerPiece = toPositiveInt(draft?.timesPerPiece, 1);
    const rowTimesPerPiece = toPositiveInt(row?.timesPerPiece, 1);
    if (draftTimesPerPiece !== rowTimesPerPiece) return true;
  }

  return false;
};


export const ensureStyleProcessStorageForStyles = async (
  styles: any[],
  options: {
    processOrgId?: number | null;
    db?: StyleStorageClient;
    readOnly?: boolean;
    bucketContext?: Map<number, any>;
    skipNames?: boolean;
  } = {}
) => {
  const db = options.db ?? prisma;
  const processOrgId = toPositiveIntOrNull(options.processOrgId);
  const styleRows = ensureArray(styles).filter(
    (style) => style && typeof style === "object" && Number.isFinite(Number(style?.id))
  );
  if (styleRows.length === 0) return new Map<number, any[]>();

  let rowsByStyleId = await loadStyleProcessRowsByStyleId(
    styleRows.map((style) => Number(style.id)),
    { processOrgId, db, ...(options.bucketContext ? { styles: styleRows, bucketContext: options.bucketContext } : {}) }
  );
  const missingStyles = options.readOnly ? [] : styleRows.filter((style) => {
    if ((rowsByStyleId.get(Number(style.id)) || []).length > 0) return false;
    return normalizeStyleProcesses(style?.processes).length > 0;
  });

  for (const style of missingStyles) {
    const seedOrgId = processOrgId ?? Number(style.orgId);
    if (!Number.isFinite(seedOrgId) || seedOrgId <= 0) continue;
    await syncStyleProcessStorageForStyle({
      styleId: Number(style.id),
      orgId: seedOrgId,
      processes: style.processes,
      db,
    });
  }

  if (missingStyles.length > 0) {
    rowsByStyleId = await loadStyleProcessRowsByStyleId(
      styleRows.map((style) => Number(style.id)),
      { processOrgId, db }
    );
  }

  const outOfSyncStyles = options.readOnly ? [] : styleRows.filter((style) =>
    isStyleProcessStorageOutOfSync({
      style,
      rows: rowsByStyleId.get(Number(style.id)) || [],
    })
  );

  for (const style of outOfSyncStyles) {
    const seedOrgId = processOrgId ?? Number(style.orgId);
    if (!Number.isFinite(seedOrgId) || seedOrgId <= 0) continue;
    await syncStyleProcessStorageForStyle({
      styleId: Number(style.id),
      orgId: seedOrgId,
      processes: style.processes,
      db,
    });
  }

  if (outOfSyncStyles.length > 0) {
    rowsByStyleId = await loadStyleProcessRowsByStyleId(
      styleRows.map((style) => Number(style.id)),
      { processOrgId, db }
    );
  }

  const processNameLookup = options.skipNames ? new Map() : await loadStyleProcessNameLookup({
    orgId: processOrgId,
    processCodes: Array.from(rowsByStyleId.values()).flatMap((rows) =>
      ensureArray(rows).map((row) => row?.processCode)
    ),
    db,
  });

  const predictions = await loadStyleAtPredictions(rowsByStyleId, db);
  return styleRows.reduce((map, style) => {
    const styleId = Number(style.id);
    const rows = rowsByStyleId.get(styleId) || [];
    map.set(
      styleId,
      rows.length > 0
        ? buildStyleProcessMirrorFromRows(rows, processNameLookup, style.processes)
        : processOrgId !== null && Number(style.orgId) !== processOrgId
          ? []
          : normalizeStyleProcesses(style.processes)
    );
    map.set(styleId, (map.get(styleId) || []).map((process: any) => ({ ...process, atSharedPrediction: predictions.get(process.styleProcessId) ?? null })));
    return map;
  }, new Map<number, any[]>());
};


export const loadRelationshipTimeBucketContextByStyleId = async ({
  db = prisma,
  manufacturerOrgId,
  styles,
}: {
  db?: any;
  manufacturerOrgId: number;
  styles: any[];
}) => {
  const normalizedManufacturerOrgId = toPositiveIntOrNull(manufacturerOrgId);
  const styleRows = ensureArray(styles).filter(
    (style) =>
      toPositiveIntOrNull(style?.id) !== null &&
      toPositiveIntOrNull(style?.customerOrgId) !== null
  );
  if (normalizedManufacturerOrgId === null || styleRows.length === 0) {
    return new Map<number, any>();
  }
  const brandOrgIds = Array.from(
    new Set(styleRows.map((style) => toPositiveIntOrNull(style.customerOrgId)!))
  );
  const styleIds = styleRows.map((style) => toPositiveIntOrNull(style.id)!);
  const relationships = await db.orgRelationship.findMany({
    where: {
      manufacturerOrgId: normalizedManufacturerOrgId,
      brandOrgId: { in: brandOrgIds },
    },
    select: {
      id: true,
      manufacturerOrgId: true,
      brandOrgId: true,
      timeBucketSetVersion: {
        include: {
          quantityBucketSet: { select: { id: true } },
          entries: { orderBy: { bucketQuantity: "asc" } },
        },
      },
      timeBucketOverrides: {
        where: { styleId: { in: styleIds } },
        select: {
          styleId: true,
          quantityBucketSetVersion: {
            include: {
              quantityBucketSet: { select: { id: true } },
              entries: { orderBy: { bucketQuantity: "asc" } },
            },
          },
        },
      },
    },
  });
  const relationshipByBrandOrgId = new Map<number, any>(
    relationships.map((relationship: any) => [relationship.brandOrgId, relationship])
  );
  const contextByStyleId = new Map<number, any>();
  styleRows.forEach((style) => {
    const styleId = toPositiveInt(style.id, 0);
    const relationship = relationshipByBrandOrgId.get(toPositiveInt(style.customerOrgId, 0));
    if (!relationship) return;
    const override = ensureArray(relationship.timeBucketOverrides).find(
      (item) => item.styleId === styleId
    );
    const version = override?.quantityBucketSetVersion ?? relationship.timeBucketSetVersion;
    if (!version) return;
    contextByStyleId.set(styleId, {
      orgRelationshipId: relationship.id,
      source: override ? "STYLE_OVERRIDE" : "CUSTOMER_DEFAULT",
      version,
    });
  });
  return contextByStyleId;
};


export const applyRelationshipTimeBucketContexts = ({
  styles,
  contextByStyleId,
}: {
  styles: any[];
  contextByStyleId: Map<number, any>;
}) =>
  ensureArray(styles).map((style) => {
    const context = contextByStyleId.get(toPositiveInt(style?.id, 0));
    if (!context) {
      throw createHttpError(
        409,
        `relationship time bucket version is missing for style ${style?.id ?? "-"}`
      );
    }
    return {
      ...style,
      orgRelationshipId: context.orgRelationshipId,
      timeBucketSource: context.source,
      timeBucketSetVersionId: context.version.id,
      timeBucketSetVersion: context.version,
    };
  });

export const toNonNegativeInt = (value: any, fallback = 0) => {
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.max(0, Math.round(parsed));
};
