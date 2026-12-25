import { attendanceFinding } from './dailyPayrollAttendance';
import { normalizeEmployeePayTypePolicy, isPolicyWorkday } from './employeePayTypePolicy';
import { resolveEmployeeEffectivePayType } from './employeeCompensation';
import { payrollManagementInclude, resolvePayrollManagement } from './payrollManagement';
import { employmentDateKey } from './salaryTenure';
import { loadAppSettings } from '../services/applicationSettings';

export async function attendanceReview(db: any, orgId: number, factoryId: number, date: string, start: string, today: string) {
  const month = date.slice(0,7);
  const range = { gte: start > month+'-01' ? start : month+'-01', lte: date < today ? date : today };
  const [workers, punches, holidays, policies, settings, requests, legacy] = await Promise.all([
    db.employee.findMany({ where: { orgId, factoryId, status: { in: ['ACTIVE','TERMINATED','SUSPENDED'] } },
      include: { role: true, payrollManagementVersions: payrollManagementInclude } }),
    db.attendanceEntry.findMany({ where: { orgId, factoryId, managementExcluded: false, workDate: range } }),
    db.organizationHoliday.findMany({ where: { orgId, holidayDate: range } }),
    db.employeePayTypePolicy.findMany({ where: { orgId } }),
    loadAppSettings(db, orgId),
    db.workTimeDay.findMany({ where: { orgId, workDate: range, request: { status: { in: ['APPROVED','PENDING'] }, cancelsRequestId: null,
      kind: { notIn: ['OVERTIME','SPECIAL'] } } }, include: { request: { select: { employeeId: true, kind: true, status: true } } } }),
    db.$queryRawUnsafe('SELECT "employeeId","leaveDate",kind FROM "EmployeeLeaveDay" WHERE "orgId"=$1 AND "leaveDate" BETWEEN $2 AND $3 AND "cancelledAt" IS NULL', orgId, range.gte, range.lte)
  ]);
  // Only assess dates for which the workplace has submitted attendance.
  const dates = new Set<string>(punches.map((p:any) => p.workDate));
  for (const day of holidays) dates.delete(day.holidayDate);
  const byWorker = new Map<number, Map<string, any[]>>();
  for (const row of punches) {
    const days = byWorker.get(row.workerId) ?? new Map();
    days.set(row.workDate, [row]);
    byWorker.set(row.workerId, days);
  }
  const excuses = new Map<string,string[]>();
  function add(id:number, day:string, kind:string) {
    const key = id + ':' + day;
    excuses.set(key, [...(excuses.get(key) ?? []), kind]);
  }
  for (const r of requests) add(r.request.employeeId, r.workDate, r.request.status === 'PENDING' ? 'PENDING' : r.request.kind);
  for (const r of legacy) add(r.employeeId, r.leaveDate, r.kind);
  const result: Record<number,unknown> = {};
  for (const worker of workers) {
    const management = resolvePayrollManagement(worker,month);
    if (management.alwaysFullAttendance || management.payrollExcluded) continue;
    const type = resolveEmployeeEffectivePayType(worker);
    const policy = normalizeEmployeePayTypePolicy(policies.find((p:any) => p.payType === type),type);
    const joined = employmentDateKey(worker.joinedAt), left = employmentDateKey(worker.leftAt);
    if (worker.status === 'TERMINATED' && !left) continue;
    let lateCount = 0, absenceCount = 0, automaticLeaveDays = 0, current = {};
    for (const day of dates) {
      if (!byWorker.get(worker.id)?.has(day)) continue;
      if (day < joined || left && day > left || !isPolicyWorkday(day,policy)) continue;
      const kinds = excuses.get(worker.id+':'+day) ?? [];
      const finding = attendanceFinding(byWorker.get(worker.id)?.get(day) ?? [], kinds.filter(k=>k!=='PENDING'), policy, settings.latenessGraceMinutes);
      if (finding.absent && kinds.includes('PENDING')) continue;
      if (finding.absent && day >= today) continue;
      if (finding.absent) absenceCount++;
      if (finding.late) lateCount++;
      if (finding.half) automaticLeaveDays += 0.5;
      if (day === date) current = finding;
    }
    result[worker.id] = { ...current, lateCount, absenceCount, automaticLeaveDays };
  }
  return result;
}
