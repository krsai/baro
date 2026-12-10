import {assertUnusedRecord} from '../services/deletionPolicy';
import {approvedWorkTime} from '../services/workTimeRequests';
import {loadPayrollLeaves} from '../employees/employeeLeave';
import {salaryMonthCalendar} from '../employees/salaryMonthCalendar';
import {companySalaryCalendar} from '../employees/companySalaryCalendar';
import {calendarSalaryFormula} from '../employees/calendarSalaryFormula';
import {tenureRecognitionInclude,recognizedTenureParameters} from '../employees/tenureRecognition';
import { defaultVersionStartMonth } from "../utils/versionApplication";
import { payrollManagementInclude, resolvePayrollManagement } from "../employees/payrollManagement";
import { prisma as applicationPrisma } from "../db";
import {AsyncLocalStorage} from 'node:async_hooks';
import {retryEditTransaction} from '../utils/editRevision';
import {requirePayrollActor,ensurePayrollPayables,voidPayrollPayables} from '../services/payrollPayables';
import {requirePayrollUnlockOwner,payrollHasPayments,payrollPaymentBasis} from '../services/payrollPaymentLock';
import {getCurrentRequestActorEmployeeId} from '../requestActor';
const payrollTransaction = new AsyncLocalStorage<any>();
const prisma: typeof applicationPrisma = new Proxy(applicationPrisma, {get(target,key){const source=payrollTransaction.getStore()||target;const value=Reflect.get(source,key);return typeof value==='function'?value.bind(source):value;}});
import {
  EMPLOYEE_PAY_TYPE,
  normalizePayType,
  resolveEmployeeEffectivePayType,
  resolveOrgRoleLabel,
} from "../employees/employeeCompensation";
import {
  ensureArray,
  normalizeComparableText,
  resolveOptionalString,
  toPositiveIntOrNull,
} from "../utils/common";
import { createHttpError } from "../utils/http";
import {
  isPayrollMonthReady,
  resolveCurrentPayrollMonthKey,
} from "../utils/payrollMonth";
import {
  resolveWorkRecordProcessCode,
  resolveWorkRecordProcessName,
  resolveWorkRecordStyleCode,
  resolveWorkRecordStyleName,
  resolveWorkRecordStyleRefId,
  WORK_RECORD_WITH_REFS_INCLUDE,
} from "../work-records/workRecord.shared";
import { loadManagementPeriod, assertManagedDate, normalizeFactoryManagementStartDateKey } from "../factories/factoryManagementStart";
import { evaluateSalaryFormula, resolveConfiguredBaseSalary } from "../employees/salaryFormula";
import { hasPreviousYearSixMonthsService, isTenureSalaryItem } from "../employees/salaryTenure";
import { resolveSalaryAttendanceParameters } from "../employees/salaryAttendanceParameters";
import { employeePayTypePolicyMap, isPolicyWorkday, loadEmployeePayTypePolicies } from "../employees/employeePayTypePolicy";

const toPayrollAmountOrNull = (value: unknown): number | null => {
  if (value === null || value === undefined || value === "") return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
};

const toPayrollAmount = (value: unknown, fallback = 0): number =>
  toPayrollAmountOrNull(value) ?? fallback;

const buildPayrollEmployeeKey = (workerId: unknown, fallbackName: unknown): string => {
  const normalizedWorkerId = toPositiveIntOrNull(workerId);
  if (normalizedWorkerId !== null) return `w-${normalizedWorkerId}`;
  const fallbackKey = normalizeComparableText(fallbackName);
  return `n-${fallbackKey || "unknown"}`;
};

// A quarterly/semiannual/annual item that isn't paid this month still shows up
// on the payslip (amount 0) with the next month it *will* be paid, so an
// employee doesn't have to guess why e.g. 근속수당 vanished from July's payslip.
const resolveNextPaymentMonthKey = (paymentMonths: number[], currentYear: number, currentMonthNumber: number): string | null => {
  if (!paymentMonths.length) return null;
  const sorted = [...paymentMonths].sort((a, b) => a - b);
  const nextInSameYear = sorted.find((candidate) => candidate > currentMonthNumber);
  const year = nextInSameYear !== undefined ? currentYear : currentYear + 1;
  const monthValue = nextInSameYear !== undefined ? nextInSameYear : sorted[0];
  return `${year}-${String(monthValue).padStart(2, "0")}`;
};

const assertPayrollMonth = (month: string) => {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(String(month || ""))) {
    throw createHttpError(400, "month is required (format: YYYY-MM)");
  }
};

const getPayrollMonthRange = (month: string) => {
  const [yearText, monthText] = String(month || "").split("-");
  const year = Number(yearText);
  const monthNumber = Number(monthText);
  const start = new Date(Date.UTC(year, monthNumber - 1, 1));
  const endExclusive = new Date(Date.UTC(year, monthNumber, 1));
  return { start, endExclusive };
};

const resolveFactoryProductionAllowanceRate = (factory: any, calendar?: {scheduledHours:number}): number => {
  const applicable = ensureArray(factory?.productionAllowanceRates)[0];
  const target=applicable?.targetMonthlyWage??(!factory?._count?.productionAllowanceRates?factory?.targetMonthlyWage:null);
  if(target!=null&&calendar){return calendar.scheduledHours>0?Math.round(Number(target)/calendar.scheduledHours/3600*100)/100:NaN;}
  if (applicable) return Number(applicable.wagePerSecond);
  // A versioned factory with no applicable version must not borrow a future
  // or explicitly unassigned rate from the editable master. Readiness reports
  // the missing calculation basis; genuinely unversioned legacy factories retain fallback.
  if (Number(factory?._count?.productionAllowanceRates) > 0) return Number.NaN;
  return Number(factory?.wagePerSecond);
};

const resolvePayrollEmployeeName = (employee: any, fallback: unknown = null): string =>
  resolveOptionalString(
    employee?.name ?? fallback ?? employee?.email ?? null,
    null
  ) || "이름없음";

const resolvePayrollRoleName = (employee: any): string =>
  resolveOptionalString(employee?.role?.name, null) ??
  resolveOrgRoleLabel(employee?.orgRole) ??
  "";

const isPayrollEmployeeRelevantForMonth = (
  employee: any,
  range: { start: Date; endExclusive: Date }
) => {
  if (employee?.payrollExcluded) return false;
  const membershipStatus = String(employee?.status || "")
    .trim()
    .toUpperCase();
  if (membershipStatus === "PENDING" || membershipStatus === "REJECTED") {
    return false;
  }

  const effectiveStart =
    employee?.joinedAt ?? employee?.approvedAt ?? employee?.createdAt ?? null;
  const effectiveEnd = employee?.leftAt ?? null;

  if (effectiveStart) {
    const startedAt = new Date(effectiveStart);
    if (!Number.isNaN(startedAt.getTime()) && startedAt >= range.endExclusive) {
      return false;
    }
  }

  if (effectiveEnd) {
    const endedAt = new Date(effectiveEnd);
    if (!Number.isNaN(endedAt.getTime()) && endedAt < range.start) {
      return false;
    }
  }

  return true;
};

const normalizePayrollProcessSnapshot = (process: any) => {
  const totalCtSeconds = toPayrollAmount(process?.totalCtSeconds, 0);
  const totalEarnings = toPayrollAmount(process?.totalEarnings, 0);
  const providedWagePerSecond = toPayrollAmountOrNull(process?.wagePerSecond);
  const styleProcessId = toPositiveIntOrNull(process?.styleProcessId);

  return {
    factoryId: toPositiveIntOrNull(process?.factoryId),
    factoryName: resolveOptionalString(process?.factoryName, null),
    styleId: toPositiveIntOrNull(process?.styleId),
    styleName: resolveOptionalString(process?.styleName, null),
    styleCode: resolveOptionalString(process?.styleCode, null),
    styleProcessId,
    processCode: resolveOptionalString(process?.processCode, "") || "",
    processName:
      resolveOptionalString(process?.processName, null) ??
      (styleProcessId === null ? "미계산 공정" : "-"),
    unresolved: Boolean(process?.unresolved),
    totalQuantity: toPayrollAmount(process?.totalQuantity, 0),
    totalCtSeconds,
    wagePerSecond:
      providedWagePerSecond !== null
        ? providedWagePerSecond
        : totalCtSeconds > 0
          ? totalEarnings / totalCtSeconds
          : 0,
    totalEarnings,
  };
};

export const normalizePayrollSnapshotEmployee = (employee: any) => {
  const payType =
    normalizePayType(employee?.payType, EMPLOYEE_PAY_TYPE.GENERAL) ??
    EMPLOYEE_PAY_TYPE.GENERAL;
  const workerName =
    resolveOptionalString(employee?.workerName, null) ??
    resolveOptionalString(employee?.name, null) ??
    "이름없음";
  const workerId = toPositiveIntOrNull(employee?.workerId);
  const roleName =
    resolveOptionalString(employee?.roleName, null) ??
    resolveOrgRoleLabel(employee?.orgRole) ??
    "";
  const processes = ensureArray(employee?.processes).map(normalizePayrollProcessSnapshot);
  const productionEarnings =
    payType === EMPLOYEE_PAY_TYPE.OUTPUT
      ? toPayrollAmountOrNull(employee?.productionEarnings) ??
        toPayrollAmountOrNull(employee?.productionAllowance) ??
        0
      : 0;
  const productionStSeconds =
    payType === EMPLOYEE_PAY_TYPE.OUTPUT
      ? Math.max(0, toPayrollAmountOrNull(employee?.productionStSeconds) ?? 0)
      : 0;

  return {
    employeeKey:
      resolveOptionalString(employee?.employeeKey, null) ??
      buildPayrollEmployeeKey(workerId, workerName),
    workerId,
    workerName,
    orgRole: String(employee?.orgRole || "").trim().toUpperCase(),
    roleName,
    payType,
    bankName: resolveOptionalString(employee?.bankName, null),
    bankAccountNumber: resolveOptionalString(employee?.bankAccountNumber, null),
    factoryId: toPositiveIntOrNull(employee?.factoryId),
    gradeId: toPositiveIntOrNull(employee?.gradeId),
    currencyCode: resolveOptionalString(employee?.currencyCode, "VND") || "VND",
    salarySystemVersionId: toPositiveIntOrNull(employee?.salarySystemVersionId),
    salarySystemVersionNumber: toPositiveIntOrNull(employee?.salarySystemVersionNumber),
    parameters: employee?.parameters && typeof employee.parameters === "object" ? employee.parameters : {},
    salaryItems: ensureArray(employee?.salaryItems).map((item) => ({
      code: String(item?.code || ""),
      name: resolveOptionalString(item?.name, null) || String(item?.code || "-"),
      nameKo: resolveOptionalString(item?.nameKo, null),
      nameEn: resolveOptionalString(item?.nameEn, null),
      nameVi: resolveOptionalString(item?.nameVi, null),
      category: String(item?.category || "ALLOWANCE").toUpperCase(),
      sortOrder: Number.isFinite(Number(item?.sortOrder)) ? Number(item.sortOrder) : null,
      amount: toPayrollAmount(item?.amount, 0),
      formula: ensureArray(item?.formula).map(String),
      rate: toPayrollAmountOrNull(item?.rate),
      // 과거(이 필드 도입 전) 스냅샷의 항목은 애초에 지급 대상 월만 저장됐으므로
      // isPaymentMonth가 없으면 true로 취급한다. nextPaymentMonthKey는 그 시절
      // 계산되지 않았으므로 복구하지 않고 null로 둔다.
      isPaymentMonth: item?.isPaymentMonth !== false,
      nextPaymentMonthKey: resolveOptionalString(item?.nextPaymentMonthKey, null),
    })),
    grossSalary: toPayrollAmount(employee?.grossSalary ?? employee?.totalSalary, productionEarnings),
    deductions: toPayrollAmount(employee?.deductions, 0),
    netSalary: toPayrollAmount(employee?.netSalary ?? employee?.grossSalary ?? employee?.totalSalary, productionEarnings),
    calculationSignature: resolveOptionalString(employee?.calculationSignature, null),
    productionAllowance: productionEarnings,
    productionEarnings,
    productionStSeconds,
    totalEarnings: toPayrollAmount(employee?.totalEarnings ?? employee?.grossSalary, productionEarnings),
    rateOverridden: Boolean(employee?.rateOverridden),
    processes,
  };
};

const toDateKey = (value: unknown): string => {
  if (!value) return "";
  const date = new Date(value as any);
  return Number.isNaN(date.getTime()) ? "" : date.toISOString().slice(0, 10);
};

const enumerateMonthDateKeys = (month: string) => {
  const { start, endExclusive } = getPayrollMonthRange(month);
  const result: string[] = [];
  for (let cursor = new Date(start); cursor < endExclusive; cursor.setUTCDate(cursor.getUTCDate() + 1)) {
    const key = cursor.toISOString().slice(0, 10);
    result.push(key);
  }
  return result;
};

const isExpectedSalaryWorkDate = (dateKey: string, policy: any, holidayDateKeys: Set<string>) => {
  if (holidayDateKeys.has(dateKey)) return false;
  return isPolicyWorkday(dateKey, policy);
};

const employeeExpectedOnDate = (employee: any, dateKey: string) => {
  const joined = toDateKey(employee?.joinedAt ?? employee?.approvedAt ?? employee?.createdAt);
  const left = toDateKey(employee?.leftAt);
  const leaveStart = toDateKey(employee?.leaveStartAt);
  const leaveEnd = toDateKey(employee?.leaveEndAt);
  if (joined && dateKey < joined) return false;
  if (left && dateKey > left) return false;
  if (leaveStart && dateKey >= leaveStart && (!leaveEnd || dateKey <= leaveEnd)) return false;
  return true;
};

export const getPayrollMonthReadiness = async (orgId: number, monthInput: string, factoryIdInput: number, {timeZone=process.env.BUSINESS_TIME_ZONE||"Asia/Seoul"}: {timeZone?:string}={}) => {
  const month = String(monthInput || "");
  assertPayrollMonth(month);
  const factoryId = toPositiveIntOrNull(factoryIdInput);
  if (factoryId === null) {
    throw createHttpError(400, "factoryId is required");
  }
  const period = await loadManagementPeriod(prisma,orgId,factoryId);
  assertManagedDate(month,period.startDate,true);
  const currentMonth = resolveCurrentPayrollMonthKey({ timeZone });
  const completedMonth = month < currentMonth;
  const monthStart = [`${month}-01`,period.startDate].sort().at(-1)!;
  const monthEnd = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0))
    .toISOString().slice(0, 10);

  const [factories, holidays, attendanceEntries, workLogs, payrollEmployees, payrollFactories, snapshot, payTypePolicies] = await Promise.all([
    prisma.factory.findMany({ where: { orgId, id: factoryId }, include: {
      employees: { include: { role: true, payrollManagementVersions: payrollManagementInclude } },
      _count: { select: { productionAllowanceRates: true } },
      productionAllowanceRates: { where: { effectiveMonth: { lte: month } }, orderBy: [{ effectiveMonth: "desc" }, { versionNumber: "desc" }], take: 1, select: { wagePerSecond: true, targetMonthlyWage:true } },
    }}),
    prisma.organizationHoliday.findMany({
      where: { orgId, holidayDate: { gte: monthStart, lte: monthEnd } },
      select: { holidayDate: true, isPaid: true },
    }),
    prisma.attendanceEntry.findMany({
      where: { managementExcluded: false, orgId, factoryId, workDate: { gte: monthStart, lte: monthEnd } },
      select: { workerId: true, factoryId: true, workDate: true, createdAt: true, updatedAt: true },
    }),
    prisma.workLog.findMany({
      where: { orgId, factoryId, displayDate: { startsWith: month, gte: period.startDate } },
      select: {
        displayDate: true,
        createdAt: true,
        updatedAt: true,
        coverageStartDate: true,
        coverageEndDate: true,
        factoryId: true,
        factoryWagePerSecond: true,
        factory: {
          select: {
            wagePerSecond: true, targetMonthlyWage:true,
            _count: { select: { productionAllowanceRates: true } },
            productionAllowanceRates: {
              where: { effectiveMonth: { lte: month } }, orderBy: [{ effectiveMonth: "desc" }, { versionNumber: "desc" }], take: 1,
              select: { wagePerSecond: true, targetMonthlyWage:true },
            },
          },
        },
        workRecords: {
          select: {
            workerId: true, quantity: true, ctSeconds: true,
            createdAt: true, updatedAt: true,
            effectiveCoverageStartDate: true, effectiveCoverageEndDate: true,
            worker: { include: { role: true, payrollManagementVersions: payrollManagementInclude } },
          },
        },
      },
    }),
    prisma.employee.findMany({
      where: { orgId, factoryId, status: { notIn: ["PENDING", "REJECTED"] } },
      include: { role: true, payrollManagementVersions: payrollManagementInclude, factory: { select: { id: true, managementStartDate: true } } },
    }),
    prisma.factory.findMany({
      where: { orgId, id: factoryId },
      select: { id: true, managementStartDate: true },
      orderBy: { id: "asc" },
    }),
    prisma.payrollSnapshot.findUnique({
      where: { orgId_month_factoryId: { orgId, month, factoryId } },
      select: {
        id: true,
        isProvisional: true,
        recalculationRequested: true,
        lockedAt: true,
        data: true,
      },
    }),
    loadEmployeePayTypePolicies(orgId),
  ]);
  const leaveDays=await loadPayrollLeaves(prisma,orgId,month);
  const leavePortions=new Map<string,number>();for(const row of leaveDays){const key=row.employeeId+':'+row.leaveDate;leavePortions.set(key,(leavePortions.get(key)||0)+(row.portion??1));}
  const excusedKeys=new Set([...leavePortions].filter(([,portion])=>portion>=1).map(([key])=>key));
  const expectsAttendance=(employee:any,dateKey:string)=>employeeExpectedOnDate(employee,dateKey)&&!excusedKeys.has(employee.id+':'+dateKey);
  const payTypePolicyByType = employeePayTypePolicyMap(payTypePolicies);

  const holidayDateKeys = new Set(holidays.map((row) => String(row.holidayDate)));
  const outputPolicy = payTypePolicyByType.get(EMPLOYEE_PAY_TYPE.OUTPUT)!;
  const monthlyCalendar=salaryMonthCalendar(month,outputPolicy,holidays);
  const monthWorkingDates = enumerateMonthDateKeys(month).filter((dateKey) => isExpectedSalaryWorkDate(dateKey, outputPolicy, holidayDateKeys));
  const attendanceKeys = new Set(
    attendanceEntries.map((row) => `${row.factoryId}:${row.workerId}:${row.workDate}`)
  );
  const payrollMonthRange = getPayrollMonthRange(month);
  const soleFactory = payrollFactories.length === 1 ? payrollFactories[0] : null;
  const relevantPayrollEmployees = payrollEmployees.map(employee => resolvePayrollManagement(employee, month)).filter((employee) =>
    isPayrollEmployeeRelevantForMonth(employee, payrollMonthRange)
  );
  const payrollEmployeeById = new Map(relevantPayrollEmployees.map((employee) => [employee.id, employee]));
  const invalidPayrollAttendance = attendanceEntries.flatMap((entry) => {
    const employee = payrollEmployeeById.get(entry.workerId);
    const expectedFactoryId = employee?.factoryId || soleFactory?.id || null;
    if (!expectedFactoryId || Number(expectedFactoryId) === Number(entry.factoryId)) return [];
    return [{
      workerId: entry.workerId,
      workerName: resolvePayrollEmployeeName(employee),
      date: entry.workDate,
      expectedFactoryId,
      recordedFactoryId: entry.factoryId,
    }];
  });
  const allMonthDates = enumerateMonthDateKeys(month);
  const requiredAttendance = relevantPayrollEmployees.flatMap((employee) => {
    if (employee.alwaysFullAttendance || employee.payrollExcluded) return [];
    const payrollFactory = employee.factory || soleFactory;
    const payrollFactoryId = employee.factoryId || soleFactory?.id || null;
    if (!payrollFactoryId || !payrollFactory) return [];
    const payType = resolveEmployeeEffectivePayType(employee);
    const payTypePolicy = payTypePolicyByType.get(payType)!;
    const factoryStart = normalizeFactoryManagementStartDateKey(payrollFactory?.managementStartDate) || period.startDate;
    return allMonthDates
      .filter((dateKey) =>
        dateKey >= factoryStart &&
        expectsAttendance(employee, dateKey) &&
        isExpectedSalaryWorkDate(dateKey, payTypePolicy, holidayDateKeys)
      )
      .map((dateKey) => ({
        factoryId: payrollFactoryId,
        workerId: employee.id,
        workerName: resolvePayrollEmployeeName(employee),
        payType,
        date: dateKey,
      }));
  });
  const missingPayrollAttendance = requiredAttendance.filter((row) =>
    !attendanceKeys.has(`${row.factoryId}:${row.workerId}:${row.date}`)
  );
  const employeeById = new Map<number, any>();
  for (const factory of factories) for (const employee of factory.employees) employeeById.set(employee.id, resolvePayrollManagement(employee, month));
  for (const workLog of workLogs) {
    for (const record of workLog.workRecords) {
      if (record.worker) employeeById.set(record.worker.id, resolvePayrollManagement(record.worker, month));
    }
  }

  const groups = factories
    .map((factory) => {
      const employeesForFactory = new Map(factory.employees.map((employee) => [employee.id, resolvePayrollManagement(employee, month)]));
      for (const workLog of workLogs) {
        for (const record of workLog.workRecords) {
          if (workLog.factoryId === factory.id && record.worker) {
            employeesForFactory.set(record.worker.id, resolvePayrollManagement(record.worker, month));
          }
        }
      }
      const employees = Array.from(employeesForFactory.values()).filter(
        (employee) =>
          isPayrollEmployeeRelevantForMonth(employee, getPayrollMonthRange(month)) &&
          resolveEmployeeEffectivePayType(employee) === EMPLOYEE_PAY_TYPE.OUTPUT
      );
      if (employees.length === 0) return null;
      const factoryStart = normalizeFactoryManagementStartDateKey(factory?.managementStartDate) || period.startDate;
      const expectedDates = monthWorkingDates.filter((dateKey) => dateKey >= factoryStart);
      const workDateKeys = new Set<string>();
      let productionAllowance = 0;
      let invalidCalculationBasisCount = 0;
      for (const workLog of workLogs) {
        for (const record of workLog.workRecords) {
          if (workLog.factoryId !== factory.id) continue;
          const coverageStart = String(record.effectiveCoverageStartDate || workLog.coverageStartDate || workLog.displayDate || "");
          const coverageEnd = String(record.effectiveCoverageEndDate || workLog.coverageEndDate || workLog.displayDate || coverageStart);
          expectedDates.forEach((dateKey) => {
            if (dateKey >= coverageStart && dateKey <= coverageEnd) workDateKeys.add(dateKey);
          });
          const employee = record.workerId ? employeeById.get(record.workerId) : null;
          if (
            employee &&
            isPayrollEmployeeRelevantForMonth(employee, payrollMonthRange) &&
            resolveEmployeeEffectivePayType(employee) === EMPLOYEE_PAY_TYPE.OUTPUT
          ) {
            const quantity = Number(record.quantity);
            const ctSeconds = Number(record.ctSeconds);
            const rate = resolveFactoryProductionAllowanceRate(workLog.factory,monthlyCalendar);
            if (quantity > 0 && ctSeconds > 0 && rate > 0) {
              productionAllowance += quantity * ctSeconds * rate;
            } else {
              invalidCalculationBasisCount += 1;
            }
          }
        }
      }
      const missingWorkDates = expectedDates.filter((dateKey) => !workDateKeys.has(dateKey));
      const attendanceEmployees = employees.filter((employee) => !employee.alwaysFullAttendance && !employee.payrollExcluded);
      const missingAttendance = attendanceEmployees.flatMap((employee) =>
        expectedDates
          .filter((dateKey) => expectsAttendance(employee, dateKey))
          .filter((dateKey) => !attendanceKeys.has(`${factory.id}:${employee.id}:${dateKey}`))
          .map((dateKey) => ({ workerId: employee.id, workerName: resolvePayrollEmployeeName(employee), date: dateKey }))
      );
      return {
        factoryId: factory.id,
        factoryName: factory.name,
        factoryNameKo: factory.nameKo,
        factoryNameVi: factory.nameVi,
        configuredWagePerSecond: resolveFactoryProductionAllowanceRate(factory,monthlyCalendar),
        employeeCount: employees.length,
        expectedWorkingDayCount: expectedDates.length,
        workRecordedDayCount: workDateKeys.size,
        attendanceRequiredCount: attendanceEmployees.reduce(
          (sum, employee) => sum + expectedDates.filter((dateKey) => expectsAttendance(employee, dateKey)).length, 0
        ),
        attendanceRecordedCount: attendanceEmployees.reduce(
          (sum, employee) => sum + expectedDates.filter(
            (dateKey) => expectsAttendance(employee, dateKey) && attendanceKeys.has(`${factory.id}:${employee.id}:${dateKey}`)
          ).length, 0
        ),
        missingWorkDates,
        missingAttendance,
        invalidCalculationBasisCount,
        productionAllowance: toPayrollAmount(productionAllowance, 0),
        ready: !employees.some(employee=>expectedDates.some(dateKey=>expectsAttendance(employee,dateKey))) ||
          expectedDates.length > 0 &&
          workDateKeys.size > 0 &&
          invalidCalculationBasisCount === 0,
      };
    })
    .filter((group): group is NonNullable<typeof group> => group !== null);

  const hasOutputEmployees = relevantPayrollEmployees.some(
    (employee) => resolveEmployeeEffectivePayType(employee) === EMPLOYEE_PAY_TYPE.OUTPUT&&monthWorkingDates.some(dateKey=>expectsAttendance(employee,dateKey))
  );
  const groupsComplete = groups.every((group) => group.ready) && (!hasOutputEmployees || groups.length > 0);
  // A date without a punch may be a day off. Missing dates are informational;
  // only a whole month without the required source records blocks calculation.
  const attendanceWorkerIds = new Set(requiredAttendance.map(row => row.workerId));
  const hasAttendanceData = attendanceWorkerIds.size === 0 || attendanceEntries.some(row => attendanceWorkerIds.has(row.workerId));
  const hasWorkData = !hasOutputEmployees || groups.length > 0 && groups.every(group => group.workRecordedDayCount > 0);
  const attendanceComplete = relevantPayrollEmployees.length > 0 && hasAttendanceData && invalidPayrollAttendance.length === 0;
  const hasCoverageGaps = missingPayrollAttendance.length > 0 || groups.some(group => group.missingWorkDates.length > 0);
  const snapshotEmployees = snapshot
    ? ensureArray(snapshot.data).map(normalizePayrollSnapshotEmployee)
    : [];
  let currentCalculatedEmployees: any[] = [];
  let salaryCalculationError: string | null = null;
  if (snapshot) {
    try {
      currentCalculatedEmployees = (await getPayrollByMonth(orgId, month, factoryId, { ignoreSnapshot: true, timeZone })).employees;
    } catch (error: any) {
      salaryCalculationError = String(error?.message || "salary calculation prerequisites are incomplete");
    }
  }
  const currentCalculatedByWorkerId = new Map(
    currentCalculatedEmployees.map((employee) => [employee.workerId, employee])
  );
  const groupTotal = (employee: any, factoryId: number) =>
    ensureArray(employee?.processes)
      .filter((process) =>
        Number(process?.factoryId) === factoryId
      )
      .reduce((sum, process) => sum + toPayrollAmount(process?.totalEarnings, 0), 0);
  const snapshotByWorkerId = new Map(
    snapshotEmployees.map((employee) => [employee.workerId, employee])
  );
  const currentSignatureByWorkerId = new Map(
    currentCalculatedEmployees.map((employee) => [employee.workerId, employee.calculationSignature || null])
  );
  const salaryCalculationChanged = Boolean(snapshot && (salaryCalculationError ||
    snapshotEmployees.length !== currentCalculatedEmployees.length ||
    snapshotEmployees.some((employee) => currentSignatureByWorkerId.get(employee.workerId) !== (employee.calculationSignature || null))
  ));
  const groupsWithRecalculation = groups.map((group) => {
    const sourceChangedAfterCalculation = Boolean(snapshot && workLogs.some((workLog) => {
      const records = workLog.factoryId === group.factoryId ? workLog.workRecords : [];
      if (records.length === 0) return false;
      return [
        workLog.createdAt,
        workLog.updatedAt,
        ...records.flatMap((record) => [record.createdAt, record.updatedAt]),
      ].some((changedAt) => new Date(changedAt).getTime() > snapshot.lockedAt.getTime());
    }));
    const snapshotTotal = snapshotEmployees.reduce(
      (sum, employee) => sum + groupTotal(employee, group.factoryId),
      0
    );
    const workerIds = new Set([
      ...snapshotEmployees.map((employee) => employee.workerId),
      ...currentCalculatedEmployees.map((employee) => employee.workerId),
    ]);
    const expectedTotal = Array.from(workerIds).reduce<number>((sum, workerId) => {
      const stored = snapshotByWorkerId.get(workerId);
      const current = currentCalculatedByWorkerId.get(workerId);
      const source = stored?.rateOverridden ? stored : current;
      return sum + groupTotal(source, group.factoryId);
    }, 0);
    const calculatedBasisChanged = Boolean(
      snapshot && Math.abs(expectedTotal - snapshotTotal) > 0.000001
    );
    const configuredRateChanged = Boolean(snapshot && snapshotEmployees.some((employee) =>
      !employee.rateOverridden && ensureArray(employee.processes).some((process) =>
        Number(process?.factoryId) === group.factoryId &&
        Math.abs(
          toPayrollAmount(process?.wagePerSecond, 0) -
          toPayrollAmount(group.configuredWagePerSecond, 0)
        ) > 0.000001
      )
    ));
    return {
      ...group,
      recalculationReasons: [sourceChangedAfterCalculation&&'WORK_CHANGED',configuredRateChanged&&'RATE_CHANGED',calculatedBasisChanged&&'AMOUNT_CHANGED'].filter(Boolean),
      needsRecalculation: Boolean(
        snapshot && snapshot.isProvisional &&
        (salaryCalculationChanged || sourceChangedAfterCalculation || configuredRateChanged || calculatedBasisChanged)
      ),
    };
  });
  const needsRecalculation = Boolean(snapshot?.isProvisional && (
    snapshot?.recalculationRequested ||
    salaryCalculationChanged ||
    snapshot && attendanceEntries.some(entry => [entry.createdAt, entry.updatedAt].some(changedAt => new Date(changedAt).getTime() > snapshot.lockedAt.getTime())) ||
    groupsWithRecalculation.some((group) => group.needsRecalculation)
  ));

  return {
    month,
    completedMonth,
    snapshotExists: Boolean(snapshot && !snapshot.isProvisional),
    needsRecalculation,
    lockedBasisChanged:Boolean(snapshot&&!snapshot.isProvisional&&salaryCalculationChanged),
    salaryCalculationError,
    recalculationReasons: needsRecalculation ? [...new Set([snapshot?.recalculationRequested&&'REQUESTED',salaryCalculationError&&'CALCULATION_ERROR',salaryCalculationChanged&&'SALARY_BASIS_CHANGED',snapshot&&attendanceEntries.some(entry=>[entry.createdAt,entry.updatedAt].some(value=>new Date(value).getTime()>snapshot.lockedAt.getTime()))&&'ATTENDANCE_CHANGED',...groupsWithRecalculation.flatMap(group=>group.recalculationReasons)].filter(Boolean))] : [],
    attendanceRequiredCount: requiredAttendance.length,
    attendanceRecordedCount: requiredAttendance.length - missingPayrollAttendance.length,
    missingPayrollAttendance,
    invalidPayrollAttendance,
    ready: completedMonth && groupsComplete && attendanceComplete,
    hasAttendanceData,
    hasWorkData,
    hasCoverageGaps,
    groups: groupsWithRecalculation,
  };
};

const buildIntegratedPayrollEmployees = async (
  orgId: number,
  month: string,
  productionEmployeesInput: any[],
  factoryId: number
) => {
  const period = await loadManagementPeriod(prisma,orgId,factoryId);
  const range = getPayrollMonthRange(month);
  const monthEndDate = new Date(range.endExclusive.getTime() - 1);
  const monthNumber = Number(month.slice(5, 7));
  const monthStartKey = [`${month}-01`,period.startDate].sort().at(-1)!;
  const monthEndKey = monthEndDate.toISOString().slice(0, 10);
  const [employees, attendance, holidays, factories, payTypePolicies] = await Promise.all([
    prisma.employee.findMany({
      where: { orgId, factoryId, status: { notIn: ["PENDING", "REJECTED"] } },
      include: { role: true, payrollManagementVersions: payrollManagementInclude, tenureRecognitions: tenureRecognitionInclude },
    }),
    // Intentionally org-wide (not scoped to factoryId): the foreignFactoryAttendance
    // check below needs to see attendance recorded under a *different* factory than
    // the employee's assigned one, to fail closed instead of silently ignoring it.
    prisma.attendanceEntry.findMany({
      where: { managementExcluded: false, orgId, workDate: { gte: monthStartKey, lte: monthEndKey } },
      orderBy: { workDate: "asc" },
    }),
    prisma.organizationHoliday.findMany({
      where: { orgId, holidayDate: { gte: monthStartKey, lte: monthEndKey } },
      select: { holidayDate: true, isPaid: true },
    }),
    prisma.factory.findMany({
      where: { orgId, id: factoryId },
      include: {
        salaryCurrency: { select: { code: true } },
        organization: { select: { salaryCurrency: { select: { code: true } } } },
        salarySystemVersions: {
          where: { effectiveMonth: { lte: month } },
          orderBy: [{ effectiveMonth: "desc" }, { versionNumber: "desc" }],
          take: 1,
        },
        salaryItems: { where: { isActive: true }, orderBy: [{ sortOrder: "asc" }, { id: "asc" }], include: { rates: true } },
      },
    }),
    loadEmployeePayTypePolicies(orgId),
  ]);
  const approvals=await approvedWorkTime(prisma,orgId,month);
  const leaveEntries=approvals.filter((row:any)=>!['OVERTIME','SPECIAL','BUSINESS_TRIP'].includes(row.kind)).map((row:any)=>({...row,leaveDate:row.workDate}));
  const payTypePolicyByType = employeePayTypePolicyMap(payTypePolicies);
  const holidayDateKeys = new Set(holidays.map((row) => String(row.holidayDate)));
  const attendanceByWorker = new Map<number, any[]>();
  for (const row of attendance) {
    const rows = attendanceByWorker.get(row.workerId) || [];
    rows.push(row);
    attendanceByWorker.set(row.workerId, rows);
  }
  const productionByWorkerId = new Map(
    productionEmployeesInput.map((employee) => [Number(employee?.workerId), normalizePayrollSnapshotEmployee(employee)])
  );
  const factoryById = new Map(factories.map((factory) => [factory.id, factory]));
  const soleFactory = factories.length === 1 ? factories[0] : null;

  return employees
    .map(employee => resolvePayrollManagement(employee, month))
    .filter((employee) => isPayrollEmployeeRelevantForMonth(employee, range))
    .map((employee) => {
      const payType = resolveEmployeeEffectivePayType(employee);
      const payTypePolicy = payTypePolicyByType.get(payType)!;
      const payrollFactoryId = employee.factoryId || soleFactory?.id || null;
      const factory = payrollFactoryId ? factoryById.get(payrollFactoryId) : null;
      if (!factory) {
        throw createHttpError(409, factories.length > 1
          ? `employee ${employee.id} has no payroll factory in a multi-factory organization`
          : `employee ${employee.id} has no payroll factory`);
      }
      const version = factory?.salarySystemVersions?.[0] || null;
      if (!version) {
        throw createHttpError(409, `factory ${factory.id} has no salary system version for ${month}`);
      }
      const versionSnapshot = version?.snapshot && typeof version.snapshot === "object" && !Array.isArray(version.snapshot)
        ? version.snapshot as any
        : null;
      if (!versionSnapshot || !Array.isArray(versionSnapshot.items) || !Array.isArray(versionSnapshot.rates)) {
        throw createHttpError(409, `factory ${factory.id} salary system version ${version.id} is invalid`);
      }
      const items = versionSnapshot.items;
      const rates = versionSnapshot.rates;
      const currencyCode = resolveOptionalString(versionSnapshot?.currencyCode, null)
        || factory?.salaryCurrency?.code
        || factory?.organization?.salaryCurrency?.code
        || "VND";
      const allWorkerAttendance = attendanceByWorker.get(employee.id) || [];
      const foreignFactoryAttendance = allWorkerAttendance.find((entry) => Number(entry.factoryId) !== Number(payrollFactoryId));
      if (foreignFactoryAttendance) {
        throw createHttpError(409, `employee ${employee.id} has attendance in multiple factories on ${foreignFactoryAttendance.workDate}`);
      }
      const workerAttendance = allWorkerAttendance;
      const alwaysFullAttendance = Boolean(employee.alwaysFullAttendance);
      const workerApprovals=approvals.filter((row:any)=>row.employeeId===employee.id);
      const attendanceParameters = resolveSalaryAttendanceParameters({ approvedWork:workerApprovals, month, payType, holidayDateKeys: holidays, attendanceEntries: workerAttendance, policy: payTypePolicy, alwaysFullAttendance, employmentStart: employee.joinedAt ? new Date(employee.joinedAt).toISOString().slice(0,10) : null, employmentEnd: employee.leftAt ? new Date(employee.leftAt).toISOString().slice(0,10) : null, leaveEntries:leaveEntries.filter((row:any)=>row.employeeId===employee.id) });
      if(attendanceParameters.LEAVE_CONFLICT_DAYS)throw createHttpError(409,`LEAVE_ATTENDANCE_CONFLICT: employee ${employee.id}`);
      const regularSeconds=attendanceParameters.ACTUAL_WORKDAYS*payTypePolicy.standardWorkMinutes*60;
      const overtimeSeconds=workerApprovals.filter((row:any)=>row.kind==='OVERTIME').reduce((sum:number,row:any)=>sum+row.approvedMinutes*60,0);
      const holidaySeconds=workerApprovals.filter((row:any)=>row.kind==='SPECIAL').reduce((sum:number,row:any)=>sum+row.approvedMinutes*60,0);
      // 근속수당 항목이 소수 연차로 일부 지급되지 않도록 절사한다. 예: 11개월째는 0년,
      // 만 1년을 채우면 1년이다.
      const production = productionByWorkerId.get(employee.id);
      const productionAllowance = payType === EMPLOYEE_PAY_TYPE.OUTPUT
        ? toPayrollAmount(production?.productionAllowance, 0)
        : 0;
      // PRODUCTION_ST_EXCESS_PERCENT: 그 직원이 그 달 실제로 생산한 수량의 ST초 합계가
      // 공장 공통 기준 근무시간(생산 급여 타입의 그 달 기준 근무일수 × 1일 기준
      // 근무시간, 개인 출퇴근 실적과 무관한 값)을 초과한 정도를 "퍼센트 포인트" 숫자로
      // 나타낸다 (10% 초과면 10, 비율 0.10이 아니다). 미달이면 0으로 클램프한다
      // (초과분에 대한 보너스이지 페널티가 아니다). 이 값을 GRADE_RATE에 곱하면
      // "초과 1%포인트당 지급액 × 초과 퍼센트"가 되어, 직급별 단가에 "1% 초과 시
      // 지급액"을 그대로 입력하는 용도로 쓸 수 있다.
      const productionStSeconds = payType === EMPLOYEE_PAY_TYPE.OUTPUT
        ? Number(production?.productionStSeconds) || 0
        : 0;
      const productionStBaselineSeconds = payType === EMPLOYEE_PAY_TYPE.OUTPUT
        ? attendanceParameters.REGULAR_WORKDAYS * payTypePolicy.standardWorkMinutes * 60
        : 0;
      const productionStExcessPercent = productionStBaselineSeconds > 0
        ? (Math.max(0, productionStSeconds - productionStBaselineSeconds) / productionStBaselineSeconds) * 100
        : 0;
      const parameters: Record<string, number> = {
        GRADE_RATE: 0,
        ...recognizedTenureParameters(employee,month),
        SENIORITY_PREVIOUS_YEAR_ELIGIBLE: hasPreviousYearSixMonthsService(employee, month) ? 1 : 0,
        ...attendanceParameters,
        WORK_HOURS: regularSeconds / 3600,
        PAYABLE_WORK_HOURS: regularSeconds / 3600 + (attendanceParameters.PAID_HOLIDAY_WORKDAYS+attendanceParameters.PAID_LEAVE_WORKDAYS) * payTypePolicy.standardWorkMinutes / 60,
        OVERTIME_HOURS: overtimeSeconds / 3600,
        HOLIDAY_HOURS: holidaySeconds / 3600,
        PRODUCTION_ALLOWANCE: productionAllowance,
        PRODUCTION_ST_EXCESS_PERCENT: productionStExcessPercent,
        // 급여명세서 기본 정보에 표시하는 참고값. 계산식에서 직접 쓸 수 있는 공식
        // 파라미터가 아니므로 SALARY_FORMULA_PARAMETERS에는 등록하지 않는다 -
        // 초과율(%) 하나로 이미 계산식 표현이 가능하고, 이 두 값은 그 초과율이
        // 어떻게 나왔는지 사람이 확인하기 위한 분자/분모 원본일 뿐이다.
        PRODUCTION_ST_BASELINE_HOURS: productionStBaselineSeconds / 3600,
        PRODUCTION_ST_HOURS: productionStSeconds / 3600,
      };
      const monthYearNumber = Number(month.slice(0, 4));
      // paymentMonths no longer gates membership in this list - an item that doesn't
      // support this employee's pay type at all is still excluded here, but a
      // quarterly/semiannual/annual item that simply isn't due this month stays in
      // the list (amount 0, isPaymentMonth false) so the payslip can show when it's
      // next due instead of silently disappearing.
      const applicableItems = ensureArray(items).filter((item) => {
        const payTypes = ensureArray(item?.payTypes).map((value) => String(value).toUpperCase());
        return payTypes.includes(payType) || (
          payType === EMPLOYEE_PAY_TYPE.OUTPUT_FIXED &&
          String(item?.category || "").toUpperCase() !== "INCENTIVE" &&
          payTypes.includes(EMPLOYEE_PAY_TYPE.OUTPUT)
        );
      });
      const salaryItems = applicableItems.map((item) => {
        const code = String(item?.code || item?.id || "");
        const itemPaymentMonths = ensureArray(item?.paymentMonths).map(Number);
        const isPaymentMonth = itemPaymentMonths.length === 0 || itemPaymentMonths.includes(monthNumber);
        const formula = calendarSalaryFormula(item?.formula,item?.category,item?.payCycle);
        let amount = 0;
        let rate: number | null = null;
        const tenureEligible = !isTenureSalaryItem(item) || parameters.SENIORITY_PREVIOUS_YEAR_ELIGIBLE === 1;
        if (isPaymentMonth && tenureEligible) {
          const matchingRates = ensureArray(rates).filter((row) =>
            String(row?.salaryItemCode || "") === code &&
            Number(row?.gradeId) === employee.gradeId
          );
          const matchedRate = matchingRates.find((row) => String(row?.payType || "").toUpperCase() === payType)
            || (payType === EMPLOYEE_PAY_TYPE.OUTPUT_FIXED
              ? matchingRates.find((row) => String(row?.payType || "").toUpperCase() === EMPLOYEE_PAY_TYPE.OUTPUT)
              : null);
          // Only formulas that reference GRADE_RATE need their own configured rate row.
          // The fixed production-allowance passthrough item (formula === [PRODUCTION_ALLOWANCE])
          // never has a rate; a custom INCENTIVE item that starts with GRADE_RATE (e.g. a
          // production-ST-excess bonus) does, exactly like a normal BASE/ALLOWANCE item.
          if (formula.includes("GRADE_RATE") && !matchedRate) {
            throw createHttpError(409, `salary rate is missing for employee ${employee.id}, item ${code}`);
          }
          if (formula.includes('BASE_SALARY')) {
            try { parameters.BASE_SALARY = resolveConfiguredBaseSalary(items,rates,payType,employee.gradeId); }
            catch { throw createHttpError(409,`salary rate is missing for employee ${employee.id}, item BASE_SALARY`); }
          }
          rate = formula.includes('GRADE_RATE') && matchedRate ? toPayrollAmount(matchedRate.amount, 0) : null;
          const itemParameters = { ...parameters, GRADE_RATE: toPayrollAmount(matchedRate?.amount, 0) };
          amount = Number(evaluateSalaryFormula(formula, itemParameters) ?? 0);
          const capValue = toPayrollAmountOrNull(item?.capValue);
          if (capValue !== null) amount = Math.min(amount, capValue);
          amount = Math.max(0, Math.round(amount));
        }
        return {
          code,
          name: resolveOptionalString(item?.name, null) || code,
          nameKo: resolveOptionalString(item?.nameKo, null),
          nameEn: resolveOptionalString(item?.nameEn, null),
          nameVi: resolveOptionalString(item?.nameVi, null),
          category: String(item?.category || "ALLOWANCE").toUpperCase(),
          sortOrder: Number.isFinite(Number(item?.sortOrder)) ? Number(item.sortOrder) : null,
          formula,
          amount,
          rate,
          isPaymentMonth,
          nextPaymentMonthKey: isPaymentMonth ? null : resolveNextPaymentMonthKey(itemPaymentMonths, monthYearNumber, monthNumber),
        };
      });
      const grossSalary = salaryItems.reduce((sum, item) => sum + item.amount, 0);
      const calculationSignature = JSON.stringify({
        workerId: employee.id,
        factoryId: payrollFactoryId,
        gradeId: employee.gradeId,
        payType,
        versionId: version?.id || null,
        items: salaryItems.map((item) => [item.code, item.amount]),
        parameters,
        payTypePolicy,
        approvedWork:workerApprovals,
      });
      return normalizePayrollSnapshotEmployee({
        ...(production || {}),
        employeeKey: buildPayrollEmployeeKey(employee.id, employee.name),
        workerId: employee.id,
        workerName: resolvePayrollEmployeeName(employee),
        orgRole: employee.orgRole,
        roleName: resolvePayrollRoleName(employee),
        payType,
        bankName: employee.bankName,
        bankAccountNumber: employee.bankAccountNumber,
        factoryId: payrollFactoryId,
        gradeId: employee.gradeId,
        currencyCode,
        salarySystemVersionId: version?.id || null,
        salarySystemVersionNumber: version?.versionNumber || null,
        parameters,
        salaryItems,
        productionAllowance,
        productionEarnings: productionAllowance,
        grossSalary,
        deductions: 0,
        netSalary: grossSalary,
        totalEarnings: grossSalary,
        calculationSignature,
        processes: production?.processes || [],
      });
    })
    .sort((left, right) => left.workerName.localeCompare(right.workerName));
};

export const listPayrollSnapshots = async (orgId: number) => {
  const period = await loadManagementPeriod(prisma,orgId);
  const snapshots = await prisma.payrollSnapshot.findMany({
    where: { orgId, month: { gte: period.startDate.slice(0,7) }, OR: period.factories.map(factory => ({ factoryId: factory.id, month: { gte: factory.startDate.slice(0,7) } })) },
    orderBy: { month: "desc" },
    select: {
      id: true,
      month: true,
      factoryId: true,
      data: true,
      lockedAt: true,
      lockedBy: true,
      isProvisional: true,
      createdAt: true,
      payableManagementExcluded:true,
      evidenceManagementExcluded:true,
      managementRevision:true,
      payableDocument:{select:{managementNumber:true}},
    },
  });
  const paymentStates=await prisma.$queryRaw<any[]>`SELECT id,baro_payroll_all_paid(id) AS complete FROM "PayrollSnapshot" WHERE "orgId"=${orgId}`;
  return snapshots.map((snapshot) => ({
    ...snapshot,
    paymentComplete:paymentStates.find(row=>row.id===snapshot.id)?.complete===true,
    data: ensureArray(snapshot.data).map(normalizePayrollSnapshotEmployee),
  }));
};

export const getPayrollPaymentSource=async(orgId:number,month:string,factoryId:number,documentId:string,revision:number)=>{
 if(typeof documentId!=='string'||documentId.length>100||!Number.isSafeInteger(revision)||revision<0)throw createHttpError(400,'PAYROLL_PAYABLE_SOURCE_CHANGED');
 const [source]=await prisma.$queryRaw<any[]>`SELECT * FROM baro_payroll_payment_snapshot(${documentId}::text,${revision}::integer) WHERE "orgId"=${orgId} AND month=${month} AND "factoryId"=${factoryId}`;
 if(!source)throw createHttpError(404,'PAYROLL_PAYABLE_SOURCE_CHANGED');
 return {snapshotExists:true,snapshotId:source.id,snapshotRevision:revision,month,factoryId,monthReady:true,isProvisional:false,sourceReadOnly:true,lockedAt:source.lockedAt,lockedBy:source.lockedBy,employees:ensureArray(source.data).map(normalizePayrollSnapshotEmployee)};
}

export const getPayrollSettings = async (orgId: number, monthInput?: unknown, timeZone=process.env.BUSINESS_TIME_ZONE||"Asia/Seoul") => {
  const month = String(monthInput || resolveCurrentPayrollMonthKey({ timeZone }));
  assertPayrollMonth(month);
  const employees = await prisma.employee.findMany({
    where: { orgId, status: { notIn: ["PENDING", "REJECTED"] } },
    include: { payrollManagementVersions: payrollManagementInclude, factory: { select: { id: true, name: true, nameKo: true, nameVi: true } }, role: { select: { name: true } } },
    orderBy: [{ factoryId: "asc" }, { employeeNo: "asc" }, { name: "asc" }],
  });
  return {
    month,
    defaultVersionStartMonth: defaultVersionStartMonth(),
    revision: employees.map(employee => `${employee.id}:${employee.payrollManagementVersions.map(version => version.id).sort((a,b) => a-b).join(',')}`).sort().join(';'),
    employees: employees.map(employee => {
      const resolved = resolvePayrollManagement(employee, month);
      return { id: employee.id, employeeNo: employee.employeeNo, name: employee.name, email: employee.email, factoryId: employee.factoryId,
        orgRole: employee.orgRole, status: employee.status, leftAt: employee.leftAt, factory: employee.factory, role: employee.role,
        alwaysFullAttendance: resolved.alwaysFullAttendance, payrollExcluded: resolved.payrollExcluded,
        payrollManagementVersions: employee.payrollManagementVersions };
    }),
  };
};

export const updatePayrollSettings = async (
  orgId: number,
  alwaysFullAttendanceEmployeeIds: unknown,
  payrollExcludedEmployeeIds: unknown,
  effectiveMonthInput: unknown,
  revision: unknown
) => {
  const effectiveMonth = String(effectiveMonthInput || '');
  assertPayrollMonth(effectiveMonth);
  if (!Array.isArray(alwaysFullAttendanceEmployeeIds)) {
    throw createHttpError(400, "alwaysFullAttendanceEmployeeIds must be an array");
  }
  if (!Array.isArray(payrollExcludedEmployeeIds)) {
    throw createHttpError(400, "payrollExcludedEmployeeIds must be an array");
  }
  const ids = Array.from(new Set(alwaysFullAttendanceEmployeeIds.map(toPositiveIntOrNull)));
  if (ids.some((id) => id === null)) {
    throw createHttpError(400, "alwaysFullAttendanceEmployeeIds contains an invalid employee id");
  }
  const employeeIds = ids as number[];
  const excludedIds = Array.from(new Set(payrollExcludedEmployeeIds.map(toPositiveIntOrNull)));
  if (excludedIds.some((id) => id === null)) {
    throw createHttpError(400, "payrollExcludedEmployeeIds contains an invalid employee id");
  }
  const payrollExcludedIds = excludedIds as number[];
  if (employeeIds.some((id) => payrollExcludedIds.includes(id))) {
    throw createHttpError(400, "an employee cannot be both an attendance exception and a payroll exception");
  }

  await prisma.$transaction(async tx => {
    // Serialize full-board edits and reject stale clients instead of silently losing changes.
    await tx.$queryRaw`SELECT id FROM "Organization" WHERE id=${orgId} FOR UPDATE`;
    const employees = await tx.employee.findMany({ where: { orgId, status: { notIn: ["PENDING", "REJECTED"] } }, include: { payrollManagementVersions: payrollManagementInclude } });
    const currentRevision = employees.map(employee => `${employee.id}:${employee.payrollManagementVersions.map(version => version.id).sort((a,b) => a-b).join(',')}`).sort().join(';');
    if (revision !== currentRevision) throw createHttpError(409, 'Payroll management settings changed. Reload before saving.');
    const knownIds = new Set(employees.map(employee => employee.id));
    if ([...employeeIds, ...payrollExcludedIds].some(id => !knownIds.has(id))) throw createHttpError(400, 'employee does not belong to the organization');
    for (const employee of employees) {
      const current = resolvePayrollManagement(employee, effectiveMonth);
      const alwaysFullAttendance = employeeIds.includes(employee.id);
      const payrollExcluded = payrollExcludedIds.includes(employee.id);
      if (current.alwaysFullAttendance === alwaysFullAttendance && current.payrollExcluded === payrollExcluded) continue;
      const nextMonth = employee.payrollManagementVersions.filter(version => version.effectiveMonth > effectiveMonth)
        .map(version => version.effectiveMonth).sort()[0];
      const lockedSnapshot = await tx.payrollSnapshot.findFirst({ where: { orgId, ...(employee.factoryId ? { factoryId: employee.factoryId } : {}), isProvisional: false,
        month: { gte: effectiveMonth, ...(nextMonth ? { lt: nextMonth } : {}) } }, select: { id: true } });
      if (lockedSnapshot) throw createHttpError(409, 'Unlock affected payroll before changing its management policy.');
      await tx.employeePayrollManagementVersion.create({ data: { orgId, employeeId: employee.id, effectiveMonth, alwaysFullAttendance, payrollExcluded } });
    }
  });
  return getPayrollSettings(orgId, effectiveMonth);
};

export const getPayrollByMonth = async (
  orgId: number,
  monthInput: string,
  factoryIdInput: number,
  { ignoreSnapshot = false, timeZone=process.env.BUSINESS_TIME_ZONE||"Asia/Seoul" }: { ignoreSnapshot?: boolean; timeZone?:string } = {}
) => {
  const month = String(monthInput || "");
  assertPayrollMonth(month);
  const factoryId = toPositiveIntOrNull(factoryIdInput);
  if (factoryId === null) {
    throw createHttpError(400, "factoryId is required");
  }
  const period = await loadManagementPeriod(prisma,orgId,factoryId);
  assertManagedDate(month,period.startDate,true);
  const monthReady = isPayrollMonthReady(month, {
    timeZone,
  });

  const snapshot = ignoreSnapshot
    ? null
    : await prisma.payrollSnapshot.findUnique({
        where: { orgId_month_factoryId: { orgId, month, factoryId } },
      });
  if (snapshot) {
    const [paymentState]=await prisma.$queryRaw<any[]>`SELECT baro_payroll_all_paid(${snapshot.id}::integer) AS complete`;
    return {
      locked: false,
      snapshotExists: true,
      snapshotId:snapshot.id,
      snapshotRevision:snapshot.revision,
      payableManagementExcluded:snapshot.payableManagementExcluded||snapshot.evidenceManagementExcluded===true,
      evidenceManagementExcluded:snapshot.payableManagementExcluded||snapshot.evidenceManagementExcluded===true,
      managementRevision:snapshot.managementRevision,
      monthReady,
      lockedAt: snapshot.lockedAt,
      lockedBy: snapshot.lockedBy,
      isProvisional: snapshot.isProvisional,
      paymentBasis:await payrollPaymentBasis(prisma,orgId,snapshot.id),
      paymentComplete:paymentState?.complete===true,
      month,
      factoryId,
      employees: ensureArray(snapshot.data).map(normalizePayrollSnapshotEmployee),
    };
  }

  const monthlyCalendar=(await companySalaryCalendar(prisma,orgId,month)).find(row=>row.payType==='OUTPUT')!;
  const workLogRows = await prisma.workLog.findMany(
    {
      where: { orgId, factoryId, displayDate: { startsWith: month, gte: period.startDate } },
      include: {
        factory: {
          select: {
            id: true, name: true, managementStartDate: true, wagePerSecond: true, targetMonthlyWage:true,
            _count: { select: { productionAllowanceRates: true } },
            productionAllowanceRates: {
              where: { effectiveMonth: { lte: month } }, orderBy: [{ effectiveMonth: "desc" }, { versionNumber: "desc" }], take: 1,
              select: { wagePerSecond: true, targetMonthlyWage:true },
            },
          },
        },
        workRecords: WORK_RECORD_WITH_REFS_INCLUDE,
      },
    });
  const workLogs = workLogRows.filter(
    (workLog) =>
      String(workLog.displayDate || "") >= period.startDate
  );
  // Assignment ST snapshots are fetched separately (not via WORK_RECORD_WITH_REFS_INCLUDE,
  // which is shared with plain work-record listing screens) because they are only needed
  // here to compute each employee's monthly production ST for PRODUCTION_ST_EXCESS_PERCENT.
  const assignmentPlanIdsForSt = Array.from(
    new Set(
      workLogs
        .flatMap((workLog) => workLog.workRecords)
        .map((record) => toPositiveIntOrNull(record?.assignmentPlan?.id))
        .filter((id): id is number => id !== null)
    )
  );
  const assignmentStSnapshotByPlanId = new Map(
    assignmentPlanIdsForSt.length
      ? (
          await prisma.assignmentPlan.findMany({
            where: { id: { in: assignmentPlanIdsForSt } },
            select: { id: true, assignmentStSnapshot: true },
          })
        ).map((plan) => [plan.id, plan.assignmentStSnapshot as any])
      : []
  );
  const payrollMonthRange = getPayrollMonthRange(month);
  const workerIds = Array.from(
    new Set(
      workLogs
        .flatMap((workLog) => workLog.workRecords)
        .map((record) => Number(record.workerId))
        .filter((workerId) => Number.isSafeInteger(workerId) && workerId > 0)
    )
  );
  const employeeRows = await prisma.employee.findMany({
    where: {
      orgId,
      factoryId,
      ...(workerIds.length > 0
        ? {
            OR: [
              { status: { notIn: ["PENDING", "REJECTED"] } },
              { id: { in: workerIds } },
            ],
          }
        : { status: { notIn: ["PENDING", "REJECTED"] } }),
    },
    include: {
      role: true,
      payrollManagementVersions: payrollManagementInclude,
    },
  });
  const resolvedEmployeeRows = employeeRows.map(employee => resolvePayrollManagement(employee, month));
  const employeesById = new Map(resolvedEmployeeRows.map((employee) => [employee.id, employee]));
  const payrollEmployees = resolvedEmployeeRows.filter(
    (employee) =>
      isPayrollEmployeeRelevantForMonth(employee, payrollMonthRange) &&
      resolveEmployeeEffectivePayType(employee) === EMPLOYEE_PAY_TYPE.OUTPUT
  );

  const employeeMap = new Map<
    string,
    {
      employeeKey: string;
      workerId: number | null;
      workerName: string;
      orgRole: string;
      roleName: string;
      payType: "OUTPUT";
      bankName: string | null;
      bankAccountNumber: string | null;
      productionEarnings: number;
      productionStSeconds: number;
      processes: Map<
        string,
        {
          factoryId: number | null;
          factoryName: string | null;
          styleId: number | null;
          styleName: string | null;
          styleCode: string | null;
          styleProcessId: number | null;
          processCode: string;
          processName: string;
          unresolved: boolean;
          totalQuantity: number;
          totalCtSeconds: number;
          totalEarnings: number;
        }
      >;
    }
  >();

  payrollEmployees.forEach((employee) => {
    const workerName = resolvePayrollEmployeeName(employee);
    const employeeKey = buildPayrollEmployeeKey(employee?.id, workerName);
    employeeMap.set(employeeKey, {
      employeeKey,
      workerId: employee?.id ?? null,
      workerName,
      orgRole: String(employee?.orgRole || "").trim().toUpperCase(),
      roleName: resolvePayrollRoleName(employee),
      payType: EMPLOYEE_PAY_TYPE.OUTPUT,
      bankName: resolveOptionalString(employee?.bankName, null),
      bankAccountNumber: resolveOptionalString(employee?.bankAccountNumber, null),
      productionEarnings: 0,
      productionStSeconds: 0,
      processes: new Map(),
    });
  });

  let payrollBreakdownMissingStyleProcessCount = 0;
  let payrollProductionStUnresolvedCount = 0;
  for (const workLog of workLogs) {
    const wagePerSecond = resolveFactoryProductionAllowanceRate(workLog.factory,monthlyCalendar);
    const validWage = Number.isFinite(wagePerSecond) && wagePerSecond > 0;

    for (const record of workLog.workRecords) {
      const employee =
        record.workerId != null ? employeesById.get(Number(record.workerId)) ?? null : null;
      const workerName = resolvePayrollEmployeeName(
        employee,
        record.worker?.name
      );
      const key = buildPayrollEmployeeKey(record.workerId, workerName);
      const effectivePayType = employee
        ? resolveEmployeeEffectivePayType(employee)
        : EMPLOYEE_PAY_TYPE.OUTPUT;
      if (employee?.payrollExcluded) continue;
      if (effectivePayType !== EMPLOYEE_PAY_TYPE.OUTPUT) continue;
      const ctSeconds = Number(record.ctSeconds);
      const quantity = Number(record.quantity);
      const totalCtSeconds = ctSeconds > 0 && quantity > 0 ? ctSeconds * quantity : 0;
      const earnings =
        effectivePayType === EMPLOYEE_PAY_TYPE.OUTPUT &&
        validWage &&
        ctSeconds > 0 &&
        quantity > 0
          ? ctSeconds * quantity * wagePerSecond
          : 0;

      if (!employeeMap.has(key)) {
        employeeMap.set(key, {
          employeeKey: key,
          workerId: record.workerId ?? null,
          workerName,
          orgRole: String(employee?.orgRole || "").trim().toUpperCase(),
          roleName: resolvePayrollRoleName(employee),
          payType: EMPLOYEE_PAY_TYPE.OUTPUT,
          bankName: resolveOptionalString(employee?.bankName, null),
          bankAccountNumber: resolveOptionalString(employee?.bankAccountNumber, null),
          productionEarnings: 0,
          productionStSeconds: 0,
          processes: new Map(),
        });
      }

      const emp = employeeMap.get(key)!;
      emp.productionEarnings += earnings;

      const styleProcessId = toPositiveIntOrNull(
        record?.styleProcess?.id ?? record?.styleProcessId
      );
      const hasStyleProcess = styleProcessId !== null;
      // 생산 ST 초과율(PRODUCTION_ST_EXCESS_PERCENT)의 분자: 그 직원이 그 달 실제로
      // 작업한 수량 × 배정 시점에 동결된 ST초(assignmentStSnapshot). CT와 무관한
      // 별도 합계이며, 스냅샷/공정 매칭에 실패한 행은 조용히 대체하지 않고 0으로
      // 남긴다(§정확 계산 원칙) - 카운트만 진단용으로 남긴다.
      if (hasStyleProcess && quantity > 0) {
        const assignmentPlanId = toPositiveIntOrNull(record?.assignmentPlan?.id);
        const stSnapshot = assignmentPlanId !== null ? assignmentStSnapshotByPlanId.get(assignmentPlanId) : null;
        const snapshotProcess = stSnapshot
          ? ensureArray((stSnapshot as any)?.processes).find(
              (process: any) => toPositiveIntOrNull(process?.styleProcessId) === styleProcessId
            )
          : null;
        const stSecondsPerPiece = Number(snapshotProcess?.stSeconds);
        if (Number.isFinite(stSecondsPerPiece) && stSecondsPerPiece >= 0) {
          emp.productionStSeconds += stSecondsPerPiece * quantity;
        } else {
          payrollProductionStUnresolvedCount += 1;
        }
      }
      const processName = hasStyleProcess ? resolveWorkRecordProcessName(record) ?? "" : "";
      const processCode = hasStyleProcess ? resolveWorkRecordProcessCode(record) ?? "" : "";
      const styleId = resolveWorkRecordStyleRefId(record);
      const styleName = resolveWorkRecordStyleName(record);
      const styleCode = resolveWorkRecordStyleCode(record);
      const processKey = hasStyleProcess
        ? `factory:${workLog.factoryId ?? "none"}:style-process:${styleProcessId}`
        : `factory:${workLog.factoryId ?? "none"}:missing-style-process`;
      if (!hasStyleProcess) {
        payrollBreakdownMissingStyleProcessCount += 1;
      }
      if (!emp.processes.has(processKey)) {
        emp.processes.set(processKey, {
          factoryId: workLog.factoryId ?? null,
          factoryName: resolveOptionalString(workLog.factory?.name, null),
          styleId,
          styleName,
          styleCode,
          styleProcessId,
          processCode,
          processName: hasStyleProcess
            ? processName || `StyleProcess#${styleProcessId}`
            : "미계산 공정",
          unresolved: !hasStyleProcess,
          totalQuantity: 0,
          totalCtSeconds: 0,
          totalEarnings: 0,
        });
      }
      const proc = emp.processes.get(processKey)!;
      proc.totalQuantity += quantity;
      proc.totalCtSeconds += totalCtSeconds;
      proc.totalEarnings += earnings;
    }
  }
  if (payrollBreakdownMissingStyleProcessCount > 0) {
    console.warn(
      `[payroll] orgId=${orgId} month=${month} grouped ${payrollBreakdownMissingStyleProcessCount} work records without WorkRecord.styleProcessId into unresolved payroll breakdown`
    );
  }
  if (payrollProductionStUnresolvedCount > 0) {
    console.warn(
      `[payroll] orgId=${orgId} month=${month} could not resolve assignment ST snapshot for ${payrollProductionStUnresolvedCount} work records; excluded from PRODUCTION_ST_EXCESS_PERCENT`
    );
  }

  const employees = Array.from(employeeMap.values())
    .map((emp) => {
      const productionAllowance = toPayrollAmount(emp.productionEarnings, 0);
      return {
        employeeKey: emp.employeeKey,
        workerId: emp.workerId,
        workerName: emp.workerName,
        orgRole: emp.orgRole,
        roleName: emp.roleName,
        payType: emp.payType,
        bankName: emp.bankName,
        bankAccountNumber: emp.bankAccountNumber,
        productionAllowance,
        productionEarnings: productionAllowance,
        productionStSeconds: Math.max(0, Math.round(Number(emp.productionStSeconds) || 0)),
        totalEarnings: productionAllowance,
        processes: Array.from(emp.processes.values()).map((process) => ({
          factoryId: process.factoryId,
          factoryName: process.factoryName,
          styleId: process.styleId,
          styleName: process.styleName,
          styleCode: process.styleCode,
          styleProcessId: process.styleProcessId,
          processCode: process.processCode,
          processName: process.processName,
          unresolved: process.unresolved,
          totalQuantity: process.totalQuantity,
          totalCtSeconds: process.totalCtSeconds,
          wagePerSecond:
            process.totalCtSeconds > 0
              ? process.totalEarnings / process.totalCtSeconds
              : 0,
          totalEarnings: process.totalEarnings,
        })),
      };
    })
    .sort((a, b) => b.productionAllowance - a.productionAllowance);

  const integratedEmployees = await buildIntegratedPayrollEmployees(orgId, month, employees, factoryId);
  return {
    locked: false,
    snapshotExists: false,
    isProvisional: !monthReady,
    monthReady,
    factoryId,
    month,
    employees: integratedEmployees,
  };
};

const savePayrollSnapshotInTransaction = async ({
  orgId,
  month: monthInput,
  factoryId: factoryIdInput,
  savedBy,
  actorId:providedActorId,
  employees: _employees,
  timeZone=process.env.BUSINESS_TIME_ZONE||"Asia/Seoul",
}: {
  orgId: number;
  month: string;
  factoryId: number;
  savedBy: string;
  actorId?:number;
  employees?: any;
  timeZone?: string;
}) => {
  const month = String(monthInput || "");
  assertPayrollMonth(month);
  const factoryId = toPositiveIntOrNull(factoryIdInput);
  if (factoryId === null) {
    throw createHttpError(400, "factoryId is required");
  }
  const actorId=providedActorId??getCurrentRequestActorEmployeeId()??0;
  await requirePayrollActor(prisma,orgId,actorId);
  await prisma.$queryRawUnsafe('SELECT id FROM "Organization" WHERE id=$1 FOR UPDATE',orgId);
  const currentMonth = resolveCurrentPayrollMonthKey({ timeZone });
  if (month >= currentMonth) {
    throw createHttpError(409, "production allowance can only be calculated through the previous month");
  }
  const existingSnapshot = await prisma.payrollSnapshot.findUnique({
    where: { orgId_month_factoryId: { orgId, month, factoryId } },
  });
  if (existingSnapshot && !existingSnapshot.isProvisional) {
    throw createHttpError(409, "unlock payroll before recalculation");
  }
  const readiness = await getPayrollMonthReadiness(orgId, month, factoryId,{timeZone});
  if (readiness.invalidPayrollAttendance.length > 0) {
    throw createHttpError(409, "attendance records must belong to each employee's assigned factory");
  }
  if (!readiness.hasAttendanceData || !readiness.hasWorkData || !existingSnapshot && !readiness.ready) {
    throw createHttpError(409, "attendance and work records are incomplete for this payroll month");
  }
  const monthReady = isPayrollMonthReady(month, { timeZone });
  const unreviewedCtPlans = monthReady ? await prisma.assignmentPlan.findMany({
    where: {
      orgId,
      ctReviewRequired: true,
      ctReviewedAt: null,
      workRecords: {
        some: {
          workLog: {
            factoryId,
            displayDate: { startsWith: month },
          },
        },
      },
    },
    select: { externalId: true },
    take: 20,
  }) : [];
  if (unreviewedCtPlans.length > 0) {
    throw createHttpError(
      409,
      `CT review required before payroll lock: ${unreviewedCtPlans
        .map((plan) => plan.externalId)
        .join(", ")}`
    );
  }

  void _employees;
  const calculated = await getPayrollByMonth(orgId, month, factoryId, { ignoreSnapshot: true });
  const storedByWorkerId = new Map(
    ensureArray(existingSnapshot?.data).map(normalizePayrollSnapshotEmployee).map((employee) => [employee.workerId, employee])
  );
  const snapshotEmployees = calculated.employees
    .map(normalizePayrollSnapshotEmployee)
    .map((employee) => preserveManualProductionRate(employee, storedByWorkerId.get(employee.workerId)));
  const savedAt = new Date();
  const savedByText = String(savedBy || "unknown");

  if (!existingSnapshot) {
    try {
      const created=await prisma.payrollSnapshot.create({ data: {
        orgId,
        month,
        factoryId,
        data: snapshotEmployees,
        lockedAt: savedAt,
        lockedBy: savedByText,
        isProvisional: true,
        createdByEmployeeId:actorId,
        updatedByEmployeeId:actorId,
        recalculationRequested: false,
      } });
      await ensurePayrollPayables(prisma,created,actorId);
      return created;
    } catch (error: any) {
      if (error?.code === "P2002") throw createHttpError(409, "payroll was created by another request");
      throw error;
    }
  }
  const updated = await prisma.payrollSnapshot.updateMany({
    where: { id: existingSnapshot.id, isProvisional: true, revision: existingSnapshot.revision },
    data: {
      data: snapshotEmployees,
      lockedAt: savedAt,
      lockedBy: savedByText,
      isProvisional: true,
      recalculationRequested: false,
      revision: { increment: 1 },
      updatedByEmployeeId:actorId,
    },
  });
  if (updated.count !== 1) throw createHttpError(409, "payroll was locked or changed while recalculating");
  const saved=await prisma.payrollSnapshot.findUniqueOrThrow({ where: { id: existingSnapshot.id } });
  await ensurePayrollPayables(prisma,saved,actorId);
  return saved;
};

const applyProductionProcessesToPayrollEmployee = (employee: any, processInput: any[], rateOverridden: boolean) => {
  const processes = ensureArray(processInput).map(normalizePayrollProcessSnapshot);
  const productionAllowance = processes.reduce(
    (sum, process) => sum + toPayrollAmount(process.totalEarnings, 0),
    0
  );
  const salaryItems = ensureArray(employee?.salaryItems).map((item) => {
    const formula = ensureArray(item?.formula).map(String);
    return String(item?.category || "").toUpperCase() === "INCENTIVE" || formula.includes("PRODUCTION_ALLOWANCE")
      ? { ...item, amount: Math.max(0, Math.round(productionAllowance)) }
      : item;
  });
  const grossSalary = salaryItems.reduce((sum, item) => sum + toPayrollAmount(item?.amount, 0), 0);
  return {
    ...normalizePayrollSnapshotEmployee(employee),
    processes,
    salaryItems,
    productionAllowance,
    productionEarnings: productionAllowance,
    grossSalary,
    netSalary: grossSalary - toPayrollAmount(employee?.deductions, 0),
    totalEarnings: grossSalary,
    rateOverridden,
  };
};

const preserveManualProductionRate = (fresh: any, stored: any) => {
  if (!stored?.rateOverridden) return fresh;
  const storedProcesses = ensureArray(stored.processes).map(normalizePayrollProcessSnapshot);
  const storedSeconds = storedProcesses.reduce((sum, process) => sum + toPayrollAmount(process.totalCtSeconds, 0), 0);
  const storedEarnings = storedProcesses.reduce((sum, process) => sum + toPayrollAmount(process.totalEarnings, 0), 0);
  const manualRate = storedSeconds > 0
    ? storedEarnings / storedSeconds
    : toPayrollAmount(storedProcesses.find((process) => Number.isFinite(Number(process?.wagePerSecond)))?.wagePerSecond, 0);
  const processes = ensureArray(fresh?.processes).map((process) => ({
    ...process,
    wagePerSecond: manualRate,
    totalEarnings: toPayrollAmount(process?.totalCtSeconds, 0) * manualRate,
  }));
  return applyProductionProcessesToPayrollEmployee(fresh, processes, true);
};

const updatePayrollEmployeeRatesInTransaction = async ({
  orgId,
  month: monthInput,
  factoryId: factoryIdInput,
  overrides,
  updatedBy,
  actorId:providedActorId,
}: {
  orgId: number;
  month: string;
  factoryId: number;
  overrides: unknown;
  updatedBy: string;
  actorId?:number;
}) => {
  const month = String(monthInput || "");
  assertPayrollMonth(month);
  const factoryId = toPositiveIntOrNull(factoryIdInput);
  if (factoryId === null) {
    throw createHttpError(400, "factoryId is required");
  }
  const actorId=providedActorId??getCurrentRequestActorEmployeeId()??0;
  await requirePayrollActor(prisma,orgId,actorId);
  await prisma.$queryRawUnsafe('SELECT id FROM "Organization" WHERE id=$1 FOR UPDATE',orgId);
  const snapshot = await prisma.payrollSnapshot.findUnique({
    where: { orgId_month_factoryId: { orgId, month, factoryId } },
  });
  if (!snapshot) throw createHttpError(404, "snapshot not found");
  if (!snapshot.isProvisional) {
    throw createHttpError(409, "unlock production allowance before editing rates");
  }

  const rateByWorkerId = new Map<number, number>();
  for (const row of ensureArray(overrides)) {
    const workerId = toPositiveIntOrNull(row?.workerId);
    const rate = Number(row?.wagePerSecond);
    if (workerId === null || !Number.isFinite(rate) || rate < 0) {
      throw createHttpError(400, "valid workerId and non-negative wagePerSecond are required");
    }
    rateByWorkerId.set(workerId, rate);
  }
  if (rateByWorkerId.size === 0) {
    throw createHttpError(400, "employee rate overrides are required");
  }

  const employees = ensureArray(snapshot.data).map(normalizePayrollSnapshotEmployee);
  const knownWorkerIds = new Set(
    employees
      .map((employee) => employee.workerId)
      .filter((workerId): workerId is number => workerId !== null)
  );
  for (const workerId of rateByWorkerId.keys()) {
    if (!knownWorkerIds.has(workerId)) {
      throw createHttpError(400, `worker ${workerId} is not in the payroll snapshot`);
    }
  }

  const updatedEmployees = employees.map((employee) => {
    const overrideRate = employee.workerId === null
      ? undefined
      : rateByWorkerId.get(employee.workerId);
    if (overrideRate === undefined) return employee;
    const processes = employee.processes.map((process) => ({
      ...process,
      wagePerSecond: overrideRate,
      totalEarnings: toPayrollAmount(process.totalCtSeconds, 0) * overrideRate,
    }));
    const productionAllowance = processes.reduce(
      (sum, process) => sum + toPayrollAmount(process.totalEarnings, 0),
      0
    );
    const salaryItems = ensureArray(employee.salaryItems).map((item) => {
      const formula = ensureArray(item?.formula).map(String);
      return item?.category === "INCENTIVE" || formula.includes("PRODUCTION_ALLOWANCE")
        ? { ...item, amount: Math.round(productionAllowance) }
        : item;
    });
    const grossSalary = salaryItems.reduce((sum, item) => sum + toPayrollAmount(item?.amount, 0), 0);
    return {
      ...employee,
      salaryItems,
      productionAllowance,
      productionEarnings: productionAllowance,
      grossSalary,
      netSalary: grossSalary - toPayrollAmount(employee.deductions, 0),
      totalEarnings: grossSalary,
      rateOverridden: true,
      processes,
    };
  });

  const updated = await prisma.payrollSnapshot.updateMany({
    where: { id: snapshot.id, isProvisional: true, revision: snapshot.revision },
    data: {
      data: updatedEmployees,
      lockedAt: new Date(),
      lockedBy: String(updatedBy || "unknown"),
      revision: { increment: 1 },
      updatedByEmployeeId:actorId,
    },
  });
  if (updated.count !== 1) throw createHttpError(409, "payroll was locked or changed while editing rates");
  const saved=await prisma.payrollSnapshot.findUniqueOrThrow({ where: { id: snapshot.id } });
  await ensurePayrollPayables(prisma,saved,actorId);
  return saved;
};

export const updatePayrollEmployeeRates = (input:Parameters<typeof updatePayrollEmployeeRatesInTransaction>[0]) =>
 retryEditTransaction(applicationPrisma,tx=>payrollTransaction.run(tx,()=>updatePayrollEmployeeRatesInTransaction(input)),60000);

export const savePayrollSnapshot = (input:Parameters<typeof savePayrollSnapshotInTransaction>[0]) =>
 retryEditTransaction(applicationPrisma,tx=>payrollTransaction.run(tx,()=>savePayrollSnapshotInTransaction(input)),60000);

export const deletePayrollSnapshot = async (orgId: number, monthInput: string, factoryIdInput: number) => {
  const month = String(monthInput || "");
  assertPayrollMonth(month);
  const factoryId = toPositiveIntOrNull(factoryIdInput);
  if (factoryId === null) {
    throw createHttpError(400, "factoryId is required");
  }

  return retryEditTransaction(applicationPrisma,async tx=>{
    const existing=await tx.payrollSnapshot.findUnique({where:{orgId_month_factoryId:{orgId,month,factoryId}},select:{id:true,isProvisional:true,revision:true}});
    if(!existing)throw createHttpError(404,'snapshot not found');
    if(!existing.isProvisional)throw createHttpError(409,'RECORD_DELETE_IN_USE');
    await assertUnusedRecord(tx,'PayrollSnapshot',existing.id,orgId);
    const deleted=await tx.payrollSnapshot.deleteMany({where:{id:existing.id,isProvisional:true,revision:existing.revision}});
    if(deleted.count!==1)throw createHttpError(409,'payroll was locked while deleting');
    return {ok:true,month};
  });
};

export const unlockPayrollSnapshot = async (orgId:number,monthInput:string,factoryIdInput:number,actorId:number) => {
 const month=String(monthInput||'');assertPayrollMonth(month);const factoryId=toPositiveIntOrNull(factoryIdInput);if(factoryId===null)throw createHttpError(400,'factoryId is required');
 return retryEditTransaction(applicationPrisma,tx=>payrollTransaction.run(tx,async()=>{
  const actor=await requirePayrollActor(tx,orgId,actorId);await requirePayrollUnlockOwner(tx,orgId,actor);
  await tx.$queryRawUnsafe('SELECT id FROM "Organization" WHERE id=$1 FOR UPDATE',orgId);
  const existing=await tx.payrollSnapshot.findUnique({where:{orgId_month_factoryId:{orgId,month,factoryId}}});
  if(!existing)throw createHttpError(404,'snapshot not found');
  if(existing.isProvisional)return {ok:true,month,isProvisional:true,snapshotRevision:existing.revision};
  if(!await payrollHasPayments(tx,orgId,existing.id))await voidPayrollPayables(tx,orgId,existing.id,actorId);
  const result=await tx.payrollSnapshot.updateMany({where:{id:existing.id,isProvisional:false,revision:existing.revision},data:{isProvisional:true,recalculationRequested:true,revision:{increment:1},updatedByEmployeeId:actorId}});
  if(result.count!==1)throw createHttpError(409,'payroll state changed while unlocking');return {ok:true,month,isProvisional:true,snapshotRevision:existing.revision+1};
 }),120000);
};
export const lockPayrollSnapshot = async ({orgId,month:monthInput,factoryId:factoryIdInput,lockedBy,actorId,timeZone=process.env.BUSINESS_TIME_ZONE||'Asia/Seoul'}:{orgId:number;month:string;factoryId:number;lockedBy:string;actorId:number;timeZone?:string}) => {
 const month=String(monthInput||'');assertPayrollMonth(month);const factoryId=toPositiveIntOrNull(factoryIdInput);if(factoryId===null)throw createHttpError(400,'factoryId is required');
 return retryEditTransaction(applicationPrisma,tx=>payrollTransaction.run(tx,async()=>{
  const actor=await requirePayrollActor(tx,orgId,actorId);await requirePayrollUnlockOwner(tx,orgId,actor);
  await tx.$queryRawUnsafe('SELECT id FROM "Organization" WHERE id=$1 FOR UPDATE',orgId);
  let existing=await tx.payrollSnapshot.findUnique({where:{orgId_month_factoryId:{orgId,month,factoryId}}});
  if(!existing)throw createHttpError(404,'calculate production allowance before locking');
  if(existing.isProvisional){
   const [payment]=await tx.$queryRaw<any[]>`SELECT baro_payroll_all_paid(${existing.id}::integer) AS complete`;
   if(!payment?.complete)throw createHttpError(409,'PAYROLL_PAYMENTS_INCOMPLETE');
   const readiness=await getPayrollMonthReadiness(orgId,month,factoryId,{timeZone});
   if(readiness.invalidPayrollAttendance.length)throw createHttpError(409,"attendance records must belong to each employee's assigned factory");
   if(readiness.needsRecalculation)throw createHttpError(409,'payroll must be recalculated before locking');
   existing=await tx.payrollSnapshot.update({where:{id:existing.id,revision:existing.revision},data:{isProvisional:false,lockedAt:new Date(),lockedBy,revision:{increment:1},updatedByEmployeeId:actorId}});
  }
  const payable=await ensurePayrollPayables(tx,existing,actorId);
  return {ok:true,month,isProvisional:false,snapshotRevision:existing.revision,managementNumber:payable.document.managementNumber};
 }),120000);
};
