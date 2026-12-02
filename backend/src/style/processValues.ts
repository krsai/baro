import { createHttpError } from '../utils/http';
import {
  ensureArray,
  resolveOptionalString,
  toNumberOrNull,
  toPositiveInt,
  toPositiveIntOrNull,
} from '../utils/common';
import { normalizeQuantityBucketValues } from '../services/relationshipTimeBuckets';
import { roundToScale, toOptionalProcessSeconds, toOptionalSeconds } from '../production/assignmentProgressCore';


export const DEFAULT_TIME_REF_QUANTITY = 1000;


export const resolveStBucketQuantityFromValues = (
  orderQuantity: any,
  bucketQuantities: number[]
): number => {
  const quantities = normalizeQuantityBucketValues(bucketQuantities);
  const resolvedOrderQuantity = toPositiveInt(orderQuantity, 1);
  let resolvedBucket = quantities[0]!;
  quantities.forEach((bucket) => {
    if (resolvedOrderQuantity >= bucket) resolvedBucket = bucket;
  });
  return resolvedBucket;
};


export type StyleAtParams = {
  a: number;
  b: number;
  version: number;
  updatedAt: string | null;
  trainedPeriod: string | null;
  attendanceCoverage: number | null;
  attendanceFallbackShare: number | null;
  observationCount: number | null;
  fitStatus: string | null;
  isProvisional: boolean;
  fallbackReason: string | null;
  weightedPointCount: number | null;
  distinctQuantityCount: number | null;
  distinctEventCount: number | null;
  distinctSourceGroupCount: number | null;
  minQuantity: number | null;
  maxQuantity: number | null;
  minEventCount: number | null;
  maxEventCount: number | null;
  quantitySamples: number[];
  eventCountSamples: number[];
};


export type StyleStBucket = {
  bucketQuantity: number;
  bucketStSeconds: number;
  setBy: string | null;
  setAt: string | null;
  updatedAt: string | null;
};


const toNonNegativeIntOrNull = (value: any) => {
  const parsed = toNumberOrNull(value);
  if (parsed === null || parsed < 0) return null;
  return Math.trunc(parsed);
};


const toPositiveNumberSamples = (value: any) =>
  ensureArray(value)
    .map((item) => toNumberOrNull(item))
    .filter((item): item is number => item !== null && item > 0)
    .map((item) => roundToScale(item, 4))
    .slice(0, 10);


export const toStyleAtParams = (value: any): StyleAtParams | null => {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const a = toOptionalSeconds((value as any).a);
  const b = toOptionalSeconds((value as any).b);
  if (a === null || b === null) return null;

  const versionRaw = Number((value as any).version);
  const version =
    Number.isFinite(versionRaw) && versionRaw > 0 ? Math.trunc(versionRaw) : 1;

  const updatedAtRaw = resolveOptionalString((value as any).updatedAt, null);
  const updatedAtDate = updatedAtRaw ? new Date(updatedAtRaw) : null;
  const updatedAt =
    updatedAtDate && !Number.isNaN(updatedAtDate.getTime())
      ? updatedAtDate.toISOString()
      : null;

  const trainedPeriodRaw = resolveOptionalString(
    (value as any).trainedPeriod,
    null
  );
  const trainedPeriod =
    trainedPeriodRaw && /^\d{4}-\d{2}$/.test(trainedPeriodRaw)
      ? trainedPeriodRaw
      : null;
  const attendanceCoverageRaw = toNumberOrNull((value as any).attendanceCoverage);
  const attendanceCoverage =
    attendanceCoverageRaw === null
      ? null
      : roundToScale(Math.min(1, Math.max(0, attendanceCoverageRaw)), 4);
  const attendanceFallbackShareRaw = toNumberOrNull(
    (value as any).attendanceFallbackShare
  );
  const attendanceFallbackShare =
    attendanceFallbackShareRaw === null
      ? attendanceCoverage === null
        ? null
        : roundToScale(Math.min(1, Math.max(0, 1 - attendanceCoverage)), 4)
      : roundToScale(Math.min(1, Math.max(0, attendanceFallbackShareRaw)), 4);
  const observationCountRaw = toNumberOrNull((value as any).observationCount);
  const observationCount =
    observationCountRaw === null
      ? null
      : Math.max(0, Math.trunc(observationCountRaw));
  const fitStatus = resolveOptionalString((value as any).fitStatus, null);
  const fallbackReason = resolveOptionalString((value as any).fallbackReason, null);
  const isProvisional =
    Boolean((value as any).isProvisional) || fitStatus === "USED_PROVISIONAL";
  const minQuantity = toNumberOrNull((value as any).minQuantity);
  const maxQuantity = toNumberOrNull((value as any).maxQuantity);
  const minEventCount = toNumberOrNull((value as any).minEventCount);
  const maxEventCount = toNumberOrNull((value as any).maxEventCount);

  return {
    a,
    b,
    version,
    updatedAt,
    trainedPeriod,
    attendanceCoverage,
    attendanceFallbackShare,
    observationCount,
    fitStatus,
    isProvisional,
    fallbackReason,
    weightedPointCount: toNonNegativeIntOrNull((value as any).weightedPointCount),
    distinctQuantityCount: toNonNegativeIntOrNull((value as any).distinctQuantityCount),
    distinctEventCount: toNonNegativeIntOrNull((value as any).distinctEventCount),
    distinctSourceGroupCount: toNonNegativeIntOrNull((value as any).distinctSourceGroupCount),
    minQuantity: minQuantity === null ? null : roundToScale(minQuantity, 4),
    maxQuantity: maxQuantity === null ? null : roundToScale(maxQuantity, 4),
    minEventCount: minEventCount === null ? null : roundToScale(minEventCount, 4),
    maxEventCount: maxEventCount === null ? null : roundToScale(maxEventCount, 4),
    quantitySamples: toPositiveNumberSamples((value as any).quantitySamples),
    eventCountSamples: toPositiveNumberSamples((value as any).eventCountSamples),
  };
};


const toStyleStBucket = (value: any): StyleStBucket | null => {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const bucketQuantity = toPositiveIntOrNull(
    (value as any).bucketQuantity ?? (value as any).quantity
  );
  const bucketStSeconds = toOptionalProcessSeconds(
    (value as any).bucketStSeconds ?? (value as any).seconds
  );
  if (bucketQuantity === null || bucketStSeconds === null) return null;
  const setAtRaw = resolveOptionalString((value as any).setAt, null);
  const setAtDate = setAtRaw ? new Date(setAtRaw) : null;
  const updatedAtRaw = resolveOptionalString((value as any).updatedAt, null);
  const updatedAtDate = updatedAtRaw ? new Date(updatedAtRaw) : null;
  return {
    bucketQuantity,
    bucketStSeconds,
    setBy: resolveOptionalString((value as any).setBy, null),
    setAt:
      setAtDate && !Number.isNaN(setAtDate.getTime())
        ? setAtDate.toISOString()
        : null,
    updatedAt:
      updatedAtDate && !Number.isNaN(updatedAtDate.getTime())
        ? updatedAtDate.toISOString()
        : null,
  };
};


export const normalizeStyleProcessStBuckets = (values: any): StyleStBucket[] => {
  const byQuantity = new Map<number, StyleStBucket>();
  ensureArray(values).forEach((value) => {
    const normalized = toStyleStBucket(value);
    if (!normalized) return;
    byQuantity.set(normalized.bucketQuantity, normalized);
  });

  return Array.from(byQuantity.values()).sort(
    (left, right) => left.bucketQuantity - right.bucketQuantity
  );
};


export const findStyleProcessExactStBucket = (
  values: StyleStBucket[] = [],
  orderQuantity = 1
): StyleStBucket | null => {
  const resolvedOrderQuantity = resolveStBucketQuantityFromValues(
    orderQuantity,
    values.map((value) => value.bucketQuantity)
  );
  return (
    values.find((value) => toPositiveInt(value.bucketQuantity, 0) === resolvedOrderQuantity) ??
    null
  );
};


export const normalizeStyleProcessCodeSegment = (value: any) =>
  String(value ?? "")
    .trim()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .replace(/_{2,}/g, "_");


const hashStyleProcessText = (value: string) => {
  let hash = 0;
  for (let index = 0; index < value.length; index += 1) {
    hash = (hash * 31 + value.charCodeAt(index)) | 0;
  }
  return Math.abs(hash).toString(36).toUpperCase();
};


export const buildCustomStyleSpecCode = (value: any) => {
  const text = resolveOptionalString(value, null);
  if (!text) return "";
  const compact = text.replace(/\s+/g, "").toLowerCase();
  const numberMatch = compact.match(/\d+(?:\.\d+)?/);
  const numericToken = numberMatch ? numberMatch[0].replace(/\./g, "_") : "";
  if (numericToken) {
    if (/(mm)/i.test(compact)) return `${numericToken}MM`;
    if (/(cm)/i.test(compact)) return `${numericToken}CM`;
    if (/(line|needle|ly|줄|선)/i.test(compact)) return `${numericToken}N`;
    if (/(thread|chi|실|soi)/i.test(compact)) return `${numericToken}T`;
  }
  const normalized = normalizeStyleProcessCodeSegment(text);
  if (normalized) return normalized;
  return `SPEC_${hashStyleProcessText(text).slice(0, 6)}`;
};


type StyleProcessCompositionEntryKind =
  | "part"
  | "target"
  | "action"
  | "spec"
  | "location"
  | "targetSpec"
  | "actionSpec";


const normalizeStyleProcessCompositionEntryKind = (
  kind: StyleProcessCompositionEntryKind
): "part" | "target" | "action" | "spec" => {
  if (kind === "location") return "part";
  if (kind === "targetSpec" || kind === "actionSpec") return "spec";
  return kind;
};


export const normalizeStyleProcessCompositionEntry = (
  value: any,
  kind: StyleProcessCompositionEntryKind
) => {
  const normalizedKind = normalizeStyleProcessCompositionEntryKind(kind);
  if (value === null || value === undefined) return null;
  if (value?.masterOptionId != null && toPositiveIntOrNull(value.masterOptionId) === null) {
    throw createHttpError(400, "invalid process component masterOptionId");
  }
  const fallbackText =
    typeof value === "object" && !Array.isArray(value)
      ? resolveOptionalString(
          value?.label ??
            value?.nameKo ??
            value?.nameEn ??
            value?.nameVi ??
            value?.name ??
            value?.value,
          null
        )
      : resolveOptionalString(value, null);
  const codeSource =
    typeof value === "object" && !Array.isArray(value)
      ? resolveOptionalString(value?.code, null)
      : null;
  const code =
    normalizeStyleProcessCodeSegment(codeSource) ||
    (normalizedKind === "spec" ? buildCustomStyleSpecCode(fallbackText) : "");
  const label = fallbackText ?? code;
  if (!label && !code) return null;

  const nameKo =
    (typeof value === "object" && !Array.isArray(value)
      ? resolveOptionalString(value?.nameKo, null)
      : null) ??
    label ??
    "";
  const nameEn =
    (typeof value === "object" && !Array.isArray(value)
      ? resolveOptionalString(value?.nameEn, null)
      : null) ??
    label ??
    "";
  const nameVi =
    (typeof value === "object" && !Array.isArray(value)
      ? resolveOptionalString(value?.nameVi, null)
      : null) ??
    label ??
    "";

  return {
    masterOptionId: toPositiveIntOrNull(value?.masterOptionId ?? value?.id),
    code: code || null,
    label: label || code,
    nameKo,
    nameEn,
    nameVi,
    isCustom:
      Boolean(
        typeof value === "object" &&
          !Array.isArray(value) &&
          (value as any)?.isCustom
      ) || !codeSource,
  };
};


const normalizeStyleProcessCompositionEntries = (
  value: any,
  kind: StyleProcessCompositionEntryKind
) => {
  const entries = ensureArray(value)
    .map((item) => normalizeStyleProcessCompositionEntry(item, kind))
    .filter(Boolean);
  const used = new Set<string>();
  return entries.filter((entry) => {
    const labelText = resolveOptionalString(entry?.label, "") ?? "";
    const dedupeKey = `${resolveOptionalString(entry?.code, null) ?? ""}::${labelText.toLowerCase()}`;
    if (!dedupeKey || used.has(dedupeKey)) return false;
    used.add(dedupeKey);
    return true;
  });
};


export const normalizeStyleProcessComposition = (value: any) => {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const locationInputs = [
    ...ensureArray((value as any)?.locations),
    ...ensureArray((value as any)?.parts),
    ...(value as any)?.location ? [(value as any).location] : [],
    ...(value as any)?.part ? [(value as any).part] : [],
  ];
  const locations = normalizeStyleProcessCompositionEntries(locationInputs, "part");
  const rawTargetPairs = ensureArray((value as any)?.targetPairs)
    .map((pair: any) => {
      if (!pair || typeof pair !== "object" || Array.isArray(pair)) return null;
      const targetEntry = normalizeStyleProcessCompositionEntry(
        (pair as any)?.target ?? (pair as any)?.targetItem,
        "target"
      );
      const targetSpecEntry = normalizeStyleProcessCompositionEntry(
        (pair as any)?.targetSpec ?? (pair as any)?.spec ?? (pair as any)?.targetSpecItem,
        "targetSpec"
      );
      if (!targetEntry && !targetSpecEntry) return null;
      return {
        target: targetEntry,
        targetSpec: targetSpecEntry,
      };
    })
    .filter(Boolean) as Array<{
    target: ReturnType<typeof normalizeStyleProcessCompositionEntry> | null;
    targetSpec: ReturnType<typeof normalizeStyleProcessCompositionEntry> | null;
  }>;

  const rawTargets = normalizeStyleProcessCompositionEntries(
    (value as any)?.targets,
    "target"
  );

  const legacySpecs = normalizeStyleProcessCompositionEntries((value as any)?.specs, "spec");
  const targetSpecInputs = [
    ...ensureArray((value as any)?.targetSpecs),
    ...(value as any)?.targetSpec ? [(value as any).targetSpec] : [],
    ...((ensureArray((value as any)?.targetSpecs).length === 0 &&
    (value as any)?.targetSpec === undefined
      ? legacySpecs
      : []) as any[]),
  ];
  const rawTargetSpecs = normalizeStyleProcessCompositionEntries(targetSpecInputs, "spec");

  const targetPairs =
    rawTargetPairs.length > 0
      ? rawTargetPairs.filter((pair) => Boolean(pair?.target))
      : (() => {
          const pairCount = Math.max(rawTargets.length, rawTargetSpecs.length);
          if (pairCount === 0) return [] as Array<{
            target: ReturnType<typeof normalizeStyleProcessCompositionEntry> | null;
            targetSpec: ReturnType<typeof normalizeStyleProcessCompositionEntry> | null;
          }>;
          const pairs: Array<{
            target: ReturnType<typeof normalizeStyleProcessCompositionEntry> | null;
            targetSpec: ReturnType<typeof normalizeStyleProcessCompositionEntry> | null;
          }> = [];
          for (let index = 0; index < pairCount; index += 1) {
            const targetEntry = rawTargets[index] ?? null;
            const targetSpecEntry = rawTargetSpecs[index] ?? null;
            if (!targetEntry && !targetSpecEntry) continue;
            if (!targetEntry) continue;
            pairs.push({
              target: targetEntry,
              targetSpec: targetSpecEntry,
            });
          }
          return pairs;
        })();

  const rawActionPairs = ensureArray((value as any)?.actionPairs)
    .map((pair: any) => {
      if (!pair || typeof pair !== "object" || Array.isArray(pair)) return null;
      const actionEntry = normalizeStyleProcessCompositionEntry(
        (pair as any)?.action ?? (pair as any)?.actionItem,
        "action"
      );
      const actionSpecEntry = normalizeStyleProcessCompositionEntry(
        (pair as any)?.actionSpec ?? (pair as any)?.spec ?? (pair as any)?.actionSpecItem,
        "actionSpec"
      );
      if (!actionEntry && !actionSpecEntry) return null;
      return {
        action: actionEntry,
        actionSpec: actionSpecEntry,
      };
    })
    .filter(Boolean) as Array<{
    action: ReturnType<typeof normalizeStyleProcessCompositionEntry> | null;
    actionSpec: ReturnType<typeof normalizeStyleProcessCompositionEntry> | null;
  }>;
  const rawActions = normalizeStyleProcessCompositionEntries(
    (value as any)?.actions,
    "action"
  );
  const actionSpecInputs = [
    ...ensureArray((value as any)?.actionSpecs),
    ...(value as any)?.actionSpec ? [(value as any).actionSpec] : [],
  ];
  const rawActionSpecs = normalizeStyleProcessCompositionEntries(actionSpecInputs, "spec");
  const actionPairs =
    rawActionPairs.length > 0
      ? rawActionPairs.filter((pair) => Boolean(pair?.action))
      : (() => {
          const pairCount = Math.max(rawActions.length, rawActionSpecs.length);
          if (pairCount === 0) return [] as Array<{
            action: ReturnType<typeof normalizeStyleProcessCompositionEntry> | null;
            actionSpec: ReturnType<typeof normalizeStyleProcessCompositionEntry> | null;
          }>;
          const pairs: Array<{
            action: ReturnType<typeof normalizeStyleProcessCompositionEntry> | null;
            actionSpec: ReturnType<typeof normalizeStyleProcessCompositionEntry> | null;
          }> = [];
          for (let index = 0; index < pairCount; index += 1) {
            const actionEntry = rawActions[index] ?? null;
            const actionSpecEntry = rawActionSpecs[index] ?? null;
            if (!actionEntry && !actionSpecEntry) continue;
            if (!actionEntry) continue;
            pairs.push({
              action: actionEntry,
              actionSpec: actionSpecEntry,
            });
          }
          return pairs;
        })();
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


const resolveStyleProcessCompositionText = (
  entry: any,
  language: "ko" | "en" | "vi"
) => {
  if (!entry || typeof entry !== "object") return "";
  if (language === "ko") {
    return resolveOptionalString(entry?.nameKo, null) || resolveOptionalString(entry?.nameEn, null) || resolveOptionalString(entry?.label ?? entry?.code, "") || "";
  }
  if (language === "vi") {
    return resolveOptionalString(entry?.nameVi, null) || resolveOptionalString(entry?.nameEn, null) || resolveOptionalString(entry?.label ?? entry?.code, "") || "";
  }
  return resolveOptionalString(entry?.nameEn, null) || resolveOptionalString(entry?.label ?? entry?.code, "") || "";
};


const buildStyleProcessNameFromComposition = (
  composition: any,
  language: "ko" | "en" | "vi",
  fallback: any = null
) => {
  const normalizedComposition = normalizeStyleProcessComposition(composition);
  if (!normalizedComposition) {
    return resolveOptionalString(fallback, null);
  }

  const locationText = normalizedComposition.locations
    .map((entry: any) => resolveStyleProcessCompositionText(entry, language))
    .filter(Boolean)
    .join("·");
  const targetPairs = ensureArray((normalizedComposition as any)?.targetPairs);
  const targetWithSpec = targetPairs
    .map((pair: any) => {
      const targetText = resolveStyleProcessCompositionText(pair?.target, language);
      const targetSpecText = resolveStyleProcessCompositionText(
        pair?.targetSpec,
        language
      );
      if (targetText) {
        return `${targetText}${targetSpecText ? `(${targetSpecText})` : ""}`;
      }
      if (targetSpecText) return `(${targetSpecText})`;
      return "";
    })
    .filter(Boolean)
    .join(" + ");
  const actionPairs = ensureArray((normalizedComposition as any)?.actionPairs);
  const actionWithSpec = actionPairs
    .map((pair: any) => {
      const actionText = resolveStyleProcessCompositionText(pair?.action, language);
      const actionSpecText = resolveStyleProcessCompositionText(pair?.actionSpec, language);
      if (actionText) {
        return `${actionText}${actionSpecText ? `(${actionSpecText})` : ""}`;
      }
      if (actionSpecText) return `(${actionSpecText})`;
      return "";
    })
    .filter(Boolean)
    .join(" + ");
  const leftText =
    locationText && targetWithSpec
      ? `${locationText}: ${targetWithSpec}`
      : locationText || targetWithSpec;
  const baseText =
    leftText && actionWithSpec
      ? `${leftText} - ${actionWithSpec}`
      : leftText || actionWithSpec;
  if (!baseText) {
    return resolveOptionalString(fallback, null);
  }
  return baseText;
};


export const buildStyleProcessLocalizedNamesFromComposition = (
  composition: any,
  fallback: {
    name?: any;
    nameKo?: any;
    nameEn?: any;
    nameVi?: any;
  } = {}
) => ({
  nameKo:
    buildStyleProcessNameFromComposition(composition, "ko", fallback.nameKo ?? fallback.name) ?? "",
  nameEn:
    buildStyleProcessNameFromComposition(composition, "en", fallback.nameEn ?? fallback.name) ?? "",
  nameVi:
    buildStyleProcessNameFromComposition(composition, "vi", fallback.nameVi ?? fallback.name) ?? "",
});


export const resolveStyleProcessDisplayCode = (value: any) => {
  const normalized = normalizeStyleProcessCodeSegment(value);
  return normalized || null;
};


export const normalizeStyleProcess = (process: any) => {
  if (!process || typeof process !== "object" || Array.isArray(process)) {
    return process;
  }
  const {
    st: _legacySt,
    atSharedPrediction: _readOnlyAtPrediction,
    processQuantity: _legacyProcessQuantity,
    quantity: _legacyQuantity,
    timesPerPiece: _rawTimesPerPiece,
    stValues: _legacyStValues,
    stBuckets: _rawStBuckets,
    ...rest
  } = process;
  const next = { ...rest };
  const explicitManualName = resolveOptionalString(
    (next as any).manualName ?? (next as any).processText,
    null
  );
  if (explicitManualName) {
    (next as any).manualName = explicitManualName;
  } else if ("manualName" in next) {
    delete (next as any).manualName;
  }
  if ("processText" in next) {
    delete (next as any).processText;
  }
  const normalizedDisplayCode = resolveStyleProcessDisplayCode((next as any).code);
  if (normalizedDisplayCode) {
    (next as any).code = normalizedDisplayCode;
  } else if ("code" in next) {
    (next as any).code = null;
  }
  const normalizedStorageCode = resolveStyleProcessDisplayCode(
    (next as any).storageCode
  );
  if (normalizedStorageCode) {
    (next as any).storageCode = normalizedStorageCode;
  } else if ("storageCode" in next) {
    (next as any).storageCode = null;
  }
  const normalizedComposition = normalizeStyleProcessComposition(
    (next as any).processComposition
  );
  const hasStructuredComposition =
    normalizedComposition !== null &&
    (ensureArray((normalizedComposition as any)?.locations).length > 0 ||
      ensureArray((normalizedComposition as any)?.targetPairs).length > 0 ||
      ensureArray((normalizedComposition as any)?.actionPairs).length > 0);
  if (normalizedComposition) {
    (next as any).processComposition = normalizedComposition;
    if (explicitManualName) {
      (next as any).name = explicitManualName;
      (next as any).nameKo = explicitManualName;
      (next as any).nameEn = explicitManualName;
      (next as any).nameVi = explicitManualName;
    } else {
      const localizedNames = buildStyleProcessLocalizedNamesFromComposition(
        normalizedComposition,
        {
          name: (next as any).name,
          nameKo: (next as any).nameKo,
          nameEn: (next as any).nameEn,
          nameVi: (next as any).nameVi,
        }
      );
      (next as any).name = localizedNames.nameEn || (next as any).name;
      (next as any).nameKo = localizedNames.nameKo;
      (next as any).nameEn = localizedNames.nameEn;
      (next as any).nameVi = localizedNames.nameVi;
    }

    // Legacy rows with 4+ actions exceed current UI constraints (max 3).
    const hasTooManyActions =
      ensureArray((normalizedComposition as any)?.actionPairs).length > 3;
    if (hasTooManyActions) {
      const existingDescription = resolveOptionalString((next as any).description, "") ?? "";
      const normalizedDescription = existingDescription.trim();
      const reviewMessage =
        "Legacy process has more than 3 actions. Please review and split if needed.";
      if (!normalizedDescription) {
        (next as any).description = `[REVIEW] ${reviewMessage}`;
      } else if (!normalizedDescription.startsWith("[REVIEW]")) {
        (next as any).description = `[REVIEW] ${normalizedDescription}`;
      }
      (next as any).needsReview = true;
      (next as any).reviewComment =
        (resolveOptionalString((next as any).reviewComment, null) ??
          resolveOptionalString((next as any).description, null) ??
          reviewMessage)
          .replace(/^\[REVIEW\]\s*/i, "")
          .trim();
    }
  } else if ("processComposition" in next) {
    delete (next as any).processComposition;
  }
  if (explicitManualName) {
    (next as any).name = explicitManualName;
    (next as any).nameKo = explicitManualName;
    (next as any).nameEn = explicitManualName;
    (next as any).nameVi = explicitManualName;
  }
  const normalizedStBuckets = normalizeStyleProcessStBuckets(
    _rawStBuckets ?? _legacyStValues
  );
  const resolvedTimeRefQuantity = toPositiveInt(
    (next as any).timeRefQuantity ??
      (next as any).referenceQuantity ??
      normalizedStBuckets[0]?.bucketQuantity,
    DEFAULT_TIME_REF_QUANTITY
  );
  const exactStBucket = findStyleProcessExactStBucket(
    normalizedStBuckets,
    resolvedTimeRefQuantity
  );
  if ("pt" in next) next.pt = toOptionalProcessSeconds(next.pt);
  next.ct = exactStBucket?.bucketStSeconds ?? toOptionalProcessSeconds(next.ct);
  const normalizedAtParams = toStyleAtParams((next as any).atParams);
  if (normalizedAtParams) {
    (next as any).atParams = normalizedAtParams;
  } else if ("atParams" in next) {
    delete (next as any).atParams;
  }
  if ("at" in next) {
    delete (next as any).at;
  }
  if (normalizedStBuckets.length > 0) {
    (next as any).stBuckets = normalizedStBuckets;
  } else if ("stBuckets" in next) {
    delete (next as any).stBuckets;
  }
  if ("stValues" in next) {
    delete (next as any).stValues;
  }
  next.timeRefQuantity = resolvedTimeRefQuantity;
  next.stManual =
    exactStBucket !== null ||
    (typeof next.stManual === "boolean" ? next.stManual && normalizedStBuckets.length > 0 : false);
  if ("referenceQuantity" in next) {
    delete (next as any).referenceQuantity;
  }
  next.timesPerPiece = hasStructuredComposition
    ? toPositiveInt(_rawTimesPerPiece ?? _legacyQuantity ?? _legacyProcessQuantity, 1)
    : 1;
  if ("quantity" in next) {
    delete (next as any).quantity;
  }
  if ("processQuantity" in next) {
    delete (next as any).processQuantity;
  }
  return next;
};


export const normalizeStyleProcesses = (value: any) =>
  ensureArray(value).map((process) => normalizeStyleProcess(process));

export const normalizeProcessNameKey = (value: any) =>
  String(value ?? "")
    .trim()
    .toLowerCase();
