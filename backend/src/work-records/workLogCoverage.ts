import {createHttpError} from '../utils/http';

export const WORK_LOG_CROSS_MONTH_ERROR =
  "Work log coverage cannot cross calendar months. Split it into one work log per month.";

export const WORK_LOG_DAILY_ONLY_ERROR = "New employee work logs must cover one day only. Existing coverage dates must be preserved.";

export const validateEmployeeWorkLogDailyCoverage = ({ coverageStartDate, coverageEndDate, existing, allowPeriod = false }: {
  coverageStartDate: string; coverageEndDate: string;
  existing?: { coverageStartDate?: string | null; coverageEndDate?: string | null; displayDate: string } | null;
  allowPeriod?: boolean;
}) => {
  const oldStart = existing?.coverageStartDate || existing?.displayDate;
  const oldEnd = existing?.coverageEndDate || existing?.displayDate;
  if (existing && oldStart !== oldEnd) {
    return coverageStartDate === oldStart && coverageEndDate === oldEnd ? null : WORK_LOG_DAILY_ONLY_ERROR;
  }
  if (allowPeriod && coverageStartDate <= coverageEndDate) return null;
  return coverageStartDate === coverageEndDate ? null : WORK_LOG_DAILY_ONLY_ERROR;
};

export async function assertEmployeeWorkLogCoverageAvailable(db:any, orgId:number, normalized:any, existing:any=null) {
  const start=normalized.coverageStartDate,end=normalized.coverageEndDate;
  if(existing&&existing.factoryId===normalized.factoryId&&(existing.coverageStartDate||existing.displayDate)===start&&(existing.coverageEndDate||existing.displayDate)===end)return;
  await db.$queryRaw`SELECT id FROM "Factory" WHERE id=${normalized.factoryId} AND "orgId"=${orgId} FOR UPDATE`;
  const rows=await db.$queryRaw`SELECT id FROM "WorkLog" WHERE "orgId"=${orgId} AND "factoryId"=${normalized.factoryId}
    AND "recordKind"='EMPLOYEE' AND id<>${existing?.id||0}
    AND COALESCE("coverageStartDate","workDate")<=${end} AND COALESCE("coverageEndDate","workDate")>=${start}
    AND (${start}<>${end} OR COALESCE("coverageStartDate","workDate")<>COALESCE("coverageEndDate","workDate")) LIMIT 1`;
  if(rows.length)throw createHttpError(409,'A work log already covers part of this factory period. Open the existing record or choose a non-overlapping period.');
}

const normalizeDateKey = (value: unknown) => {
  const text = typeof value === "string" ? value.trim() : "";
  return /^\d{4}-\d{2}-\d{2}$/.test(text) ? text : "";
};

export const validateWorkLogSingleMonthRange = ({
  coverageStartDate,
  coverageEndDate,
}: {
  coverageStartDate: unknown;
  coverageEndDate: unknown;
}) => {
  const startDate = normalizeDateKey(coverageStartDate);
  const endDate = normalizeDateKey(coverageEndDate);
  if (!startDate || !endDate) return null;
  return startDate.slice(0, 7) === endDate.slice(0, 7)
    ? null
    : WORK_LOG_CROSS_MONTH_ERROR;
};
