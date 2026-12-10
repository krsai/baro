import {setPayrollManagement} from '../services/payrollManagement';
import {canUnlockPayroll} from '../services/payrollPaymentLock';
import {companyBusinessTimeZone} from '../services/serviceCompany';
import { type Request, type Response } from "express";
import { requireOrgRole } from "../middleware/access";
import { resolveOptionalString } from "../utils/common";
import {
  deletePayrollSnapshot,
  getPayrollByMonth,
  getPayrollPaymentSource,
  getPayrollMonthReadiness,
  getPayrollSettings,
  listPayrollSnapshots,
  lockPayrollSnapshot,
  savePayrollSnapshot,
  unlockPayrollSnapshot,
  updatePayrollEmployeeRates,
  updatePayrollSettings,
} from "./payroll.service";

const PAYROLL_ROLES = ["ADMIN", "OPERATOR", "ACCOUNTANT"] as const;

export const getPayrollSettingsController = async (req: Request, res: Response) => {
  const accessContext = await requireOrgRole(req, res, { allowedRoles: ["ADMIN"] });
  if (!accessContext) return;
  return res.json(await getPayrollSettings(accessContext.organization.id, req.query.month,companyBusinessTimeZone(accessContext.organization)));
};

export const updatePayrollSettingsController = async (req: Request, res: Response) => {
  const accessContext = await requireOrgRole(req, res, { allowedRoles: ["ADMIN"] });
  if (!accessContext) return;
  return res.json(await updatePayrollSettings(
    accessContext.organization.id,
    req.body?.alwaysFullAttendanceEmployeeIds,
    req.body?.payrollExcludedEmployeeIds,
    req.body?.effectiveMonth,
    req.body?.revision
  ));
};
import {
  resolveCurrentPayrollMonthKey,
  resolveLatestCompletedPayrollMonthKey,
} from "../utils/payrollMonth";
import { prisma } from "../db";
import {
  resolveOrganizationManagementPeriod,
  loadManagementPeriod,
  assertManagedDate,
} from "../factories/factoryManagementStart";

export const getPayrollCalendarController = async (req: Request, res: Response) => {
  const accessContext = await requireOrgRole(req, res, { allowedRoles: [...PAYROLL_ROLES] });
  if (!accessContext) return;
  const { organization } = accessContext;

  const timeZone = companyBusinessTimeZone(organization);
  const factories = await prisma.factory.findMany({
    where: { orgId: organization.id },
    select: { id: true, name: true, nameKo: true, nameVi: true, managementStartDate: true },
    orderBy: { id: "asc" },
  });
  const period = resolveOrganizationManagementPeriod(factories);
  const managementStartDateKey = period.startDate;
  const currentMonthKey = resolveCurrentPayrollMonthKey({ timeZone });
  const availableMonthKeys: string[] = [];
  const startMonthKey = managementStartDateKey.slice(0, 7);
  const startYear = Number(startMonthKey.slice(0, 4));
  const startMonth = Number(startMonthKey.slice(5, 7));
  const endYear = Number(currentMonthKey.slice(0, 4));
  const endMonth = Number(currentMonthKey.slice(5, 7));
  for (let year = startYear, month = startMonth; year < endYear || (year === endYear && month <= endMonth);) {
    availableMonthKeys.push(`${year}-${String(month).padStart(2, "0")}`);
    month += 1;
    if (month > 12) { year += 1; month = 1; }
  }
  availableMonthKeys.sort((a, b) => b.localeCompare(a));
  return res.json({
    currentMonthKey,
    latestCompletedMonthKey: resolveLatestCompletedPayrollMonthKey({ timeZone }),
    managementStartDateKey,
    managementStartMonthKey: managementStartDateKey.slice(0, 7),
    availableMonthKeys,
    timeZone,
    factories: factories.map((factory) => ({
      id: factory.id,
      name: factory.name,
      nameKo: factory.nameKo,
      nameVi: factory.nameVi,
      managementStartDateKey: period.factories.find(row => row.id === factory.id)!.startDate,
    })),
  });
};

export const listPayrollSnapshotsController = async (req: Request, res: Response) => {
  const accessContext = await requireOrgRole(req, res, { allowedRoles: [...PAYROLL_ROLES] });
  if (!accessContext) return;
  const { organization } = accessContext;

  const snapshots = await listPayrollSnapshots(organization.id);
  return res.json(snapshots.map(snapshot=>({...snapshot,canUnlockPayroll:canUnlockPayroll(accessContext.requesterEmail)})));
};

export const getPayrollController = async (req: Request, res: Response) => {
  const accessContext = await requireOrgRole(req, res, { allowedRoles: [...PAYROLL_ROLES] });
  if (!accessContext) return;
  const { organization } = accessContext;

  const payroll = req.query.basisDocumentId?await getPayrollPaymentSource(organization.id,String(req.query.month||''),Number(req.query.factoryId),String(req.query.basisDocumentId),Number(req.query.basisRevision)):await getPayrollByMonth(
    organization.id,
    String(req.query.month || ""),
    Number(req.query.factoryId),
    {timeZone:companyBusinessTimeZone(organization)}
  );
  return res.json({...payroll,canUnlockPayroll:!('sourceReadOnly' in payroll)&&canUnlockPayroll(accessContext.requesterEmail),canManagePayables:!('sourceReadOnly' in payroll)&&Boolean(accessContext.employee?.status==='ACTIVE'&&accessContext.employee?.orgRole==='ADMIN')});
};

export const getPayrollReadinessController = async (req: Request, res: Response) => {
  const accessContext = await requireOrgRole(req, res, { allowedRoles: [...PAYROLL_ROLES] });
  if (!accessContext) return;
  const { organization } = accessContext;
  const readiness = await getPayrollMonthReadiness(
    organization.id,
    String(req.query.month || ""),
    Number(req.query.factoryId),
    {timeZone:companyBusinessTimeZone(organization)}
  );
  return res.json(readiness);
};

export const savePayrollSnapshotController = async (req: Request, res: Response) => {
  const accessContext = await requireOrgRole(req, res, { allowedRoles: [...PAYROLL_ROLES] });
  if (!accessContext) return;
  const period = await loadManagementPeriod(prisma,accessContext.organization.id,Number(req.query.factoryId ?? req.body?.factoryId) || null);
  assertManagedDate(req.query.month ?? req.body?.month ?? req.params.month,period.startDate,true);

  const snapshot = await savePayrollSnapshot({
    actorId:accessContext.employee!.id,
    orgId: accessContext.organization.id,
    month: String(req.body?.month || ""),
    factoryId: Number(req.body?.factoryId),
    savedBy:
      resolveOptionalString(req.body?.savedBy, null) ??
      resolveOptionalString(req.body?.lockedBy, null) ??
      accessContext.requesterEmail ??
      "unknown",
    employees: req.body?.employees,
    timeZone:companyBusinessTimeZone(accessContext.organization),
  });

  return res.json(snapshot);
};

export const deletePayrollSnapshotController = async (req: Request, res: Response) => {
  const accessContext = await requireOrgRole(req, res, { allowedRoles: [...PAYROLL_ROLES] });
  if (!accessContext) return;
  const period = await loadManagementPeriod(prisma,accessContext.organization.id,Number(req.query.factoryId ?? req.body?.factoryId) || null);
  assertManagedDate(req.query.month ?? req.body?.month ?? req.params.month,period.startDate,true);

  const result = await deletePayrollSnapshot(
    accessContext.organization.id,
    String(req.params.month || ""),
    Number(req.query.factoryId ?? req.body?.factoryId)
  );
  return res.json(result);
};

export const updatePayrollEmployeeRatesController = async (req: Request, res: Response) => {
  const accessContext = await requireOrgRole(req, res, { allowedRoles: [...PAYROLL_ROLES] });
  if (!accessContext) return;
  const period = await loadManagementPeriod(prisma,accessContext.organization.id,Number(req.query.factoryId ?? req.body?.factoryId) || null);
  assertManagedDate(req.query.month ?? req.body?.month ?? req.params.month,period.startDate,true);
  const result = await updatePayrollEmployeeRates({
    actorId:accessContext.employee!.id,
    orgId: accessContext.organization.id,
    month: String(req.params.month || ""),
    factoryId: Number(req.body?.factoryId),
    overrides: req.body?.overrides,
    updatedBy: accessContext.requesterEmail ?? "unknown",
  });
  return res.json(result);
};

export const unlockPayrollSnapshotController = async (req: Request, res: Response) => {
  const accessContext = await requireOrgRole(req, res, { allowedRoles: [...PAYROLL_ROLES], allowSystemAdmin:false });
  if (!accessContext) return;
  const period = await loadManagementPeriod(prisma,accessContext.organization.id,Number(req.query.factoryId ?? req.body?.factoryId) || null);
  assertManagedDate(req.query.month ?? req.body?.month ?? req.params.month,period.startDate,true);

  const result = await unlockPayrollSnapshot(
    accessContext.organization.id,
    String(req.params.month || ""),
    Number(req.query.factoryId ?? req.body?.factoryId),
    accessContext.employee!.id
  );
  return res.json(result);
};

export const lockPayrollSnapshotController = async (req: Request, res: Response) => {
  const accessContext = await requireOrgRole(req, res, { allowedRoles: [...PAYROLL_ROLES], allowSystemAdmin:false });
  if (!accessContext) return;
  const period = await loadManagementPeriod(prisma,accessContext.organization.id,Number(req.query.factoryId ?? req.body?.factoryId) || null);
  assertManagedDate(req.query.month ?? req.body?.month ?? req.params.month,period.startDate,true);
  const result = await lockPayrollSnapshot({
    actorId:accessContext.employee!.id,
    timeZone:companyBusinessTimeZone(accessContext.organization),
    orgId: accessContext.organization.id,
    month: String(req.params.month || ""),
    factoryId: Number(req.body?.factoryId),
    lockedBy: accessContext.requesterEmail || String(accessContext.employee!.id),
  });
  return res.json(result);
};

export const setPayrollManagementController=async(req:Request,res:Response)=>{
 const access=await requireOrgRole(req,res,{allowedRoles:["ADMIN"],allowSystemAdmin:false});if(!access)return;
 res.json(await setPayrollManagement(prisma,access.organization.id,access.employee?.id??0,String(req.params.month),Number(req.query.factoryId??req.body?.factoryId),req.body));
};
