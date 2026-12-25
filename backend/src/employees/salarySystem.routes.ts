import {loadPayrollLeaves} from './employeeLeave';
import {companySalaryCalendar} from './companySalaryCalendar';
import {calendarSalaryFormula} from './calendarSalaryFormula';
import {tenureRecognitionInclude} from './tenureRecognition';
import { normalizeLocalizedName, validLocalizedName } from '../utils/localizedName';
import { defaultVersionStartMonth, compareVersionStarts } from "../utils/versionApplication";
import { createHttpError } from "../utils/http";
import { editRevision, assertEditRevision, editTransaction } from "../utils/editRevision";
import { Router } from "express";
import { prisma } from "../db";
import { getOrganizationByQuery, getRequesterEmail, requireOrgRole } from "../middleware/access";
import { validateSalaryFormula } from "./salaryFormula";
import { normalizeCurrencyCode } from "../currency";
import { buildSalaryPreview } from './salaryPreview';
import { loadEmployeePayTypePolicies } from './employeePayTypePolicy';
import { payrollManagementInclude } from './payrollManagement';

type Args = { requireSalarySystemManager: (req: any, res: any, orgId: number) => Promise<boolean> };
const PAY_TYPES = ["GENERAL", "OUTPUT_FIXED", "OUTPUT"];
const PAYMENT_MONTHS_BY_CYCLE = {
  MONTHLY: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12],
  QUARTERLY: [3, 6, 9, 12],
  SEMIANNUAL: [6, 12],
  ANNUAL: [12],
} as const;
const toJsonSnapshot = (value: unknown) => JSON.parse(JSON.stringify(value));

export const createSalarySystemRouter = ({ requireSalarySystemManager }: Args) => {
  const router = Router();
  router.get('/salary-system/month-calendar',async(req,res)=>{
   const access=await requireOrgRole(req,res,{allowedRoles:['ADMIN','ACCOUNTANT','OPERATOR'],allowSystemAdmin:false});if(!access)return;
   const org=access.organization;
   const month=String(req.query.month||'');if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(month))return res.status(400).json({error:'month must be YYYY-MM'});
   return res.json({month,calendars:await companySalaryCalendar(prisma,org.id,month)});
  });
  router.get('/salary-system/employee-preview', async (req, res) => {
    const org = await getOrganizationByQuery(req);
    if (!org) return res.status(404).json({ok:false,error:'organization not found'});
    if (!(await requireSalarySystemManager(req, res, org.id))) return;
    const month = String(req.query.month || '');
    if (!/^[1-9]\d{3}-(0[1-9]|1[0-2])$/.test(month)) return res.status(400).json({ok:false,error:'month must be YYYY-MM'});
    const [employees, factories, policies, holidays] = await Promise.all([
      prisma.employee.findMany({where:{orgId:org.id,status:{in:['ACTIVE','SUSPENDED','TERMINATED']}},include:{role:true,grade:true,payrollManagementVersions:payrollManagementInclude,tenureRecognitions:tenureRecognitionInclude},orderBy:[{name:'asc'},{id:'asc'}]}),
      prisma.factory.findMany({where:{orgId:org.id},include:{
        salaryCurrency:{select:{code:true}},organization:{select:{salaryCurrency:{select:{code:true}}}},
        salarySystemVersions:{where:{effectiveMonth:{lte:month}},orderBy:[{effectiveMonth:'desc'},{versionNumber:'desc'}],take:1},
        productionAllowanceRates:{where:{effectiveMonth:{lte:month}},orderBy:[{effectiveMonth:'desc'},{versionNumber:'desc'}],take:1},
        _count:{select:{productionAllowanceRates:true}},
      },orderBy:{id:'asc'}}),
      loadEmployeePayTypePolicies(org.id),
      prisma.organizationHoliday.findMany({where:{orgId:org.id,holidayDate:{gte:`${month}-01`,lt:`${month}-32`}},select:{holidayDate:true,isPaid:true}}),
    ]);
    const leaves=await loadPayrollLeaves(prisma,org.id,month);
    return res.json(buildSalaryPreview({month,employees,factories,policies,holidays,leaves,includeInactive:req.query.includeInactive==='1'}));
  });
  const resolveFactory = async (orgId: number, rawFactoryId: unknown) => {
    const requestedId = Number(rawFactoryId);
    if (Number.isSafeInteger(requestedId) && requestedId > 0) return prisma.factory.findFirst({ where: { id: requestedId, orgId } });
    return prisma.factory.findFirst({ where: { orgId }, orderBy: { id: "asc" } });
  };
  const state = async (orgId: number, factoryId: number, db: typeof prisma | import("@prisma/client").Prisma.TransactionClient = prisma) => {
    const [factory, items, rates, versions] = await Promise.all([
      db.factory.findFirst({ where: { id: factoryId, orgId }, select: { salaryCurrency: { select: { code: true } }, organization: { select: { salaryCurrency: { select: { code: true } } } } } }),
      db.salaryItem.findMany({ where: { orgId, factoryId, isActive: true }, orderBy: [{ sortOrder: "asc" }, { id: "asc" }] }),
      db.salaryItemRate.findMany({ where: { orgId, factoryId }, orderBy: [{ payType: "asc" }, { gradeId: "asc" }, { salaryItemId: "asc" }] }),
      db.salarySystemVersion.findMany({ where: { orgId, factoryId }, orderBy: { versionNumber: "desc" } }),
    ]);
    const result = {
      factoryId,
      currencyCode: factory?.salaryCurrency?.code || factory?.organization.salaryCurrency?.code || "VND",
      items: items.map(({ id, ...item }) => ({ ...item, id: item.code, databaseId: id })),
      rates: rates.map((rate) => ({ ...rate, salaryItemCode: items.find((item) => item.id === rate.salaryItemId)?.code })),
      versions: versions.map((version) => {
        const snapshot = version.snapshot && typeof version.snapshot === "object" && !Array.isArray(version.snapshot) ? version.snapshot as any : {};
        return { ...version, confirmedAt: version.confirmedDate.toISOString().slice(0, 10), currencyCode: normalizeCurrencyCode(snapshot.currencyCode) || "VND", items: Array.isArray(snapshot.items) ? snapshot.items : [], rates: Array.isArray(snapshot.rates) ? snapshot.rates : [] };
      }),
    };
    return { ...result, defaultVersionStartMonth: defaultVersionStartMonth(), editRevision: editRevision(result) };
  };
  const ensureInitialDraft = async (orgId: number, factoryId: number, service=false) => {
    if (await prisma.salaryItem.findFirst({ where: { orgId, factoryId }, select: { id: true } })) return;
    const legacy = await prisma.employeeCompensationPolicy.findMany({ where: { orgId } });
    const definitions = [
      { code: "baseSalary", name: "Base Salary", nameKo: "기본급", nameEn: "Base Salary", nameVi: "Lương cơ bản", category: "BASE", payTypes: PAY_TYPES, formula: ["GRADE_RATE"], required: true },
      { code: "allowanceTotal", name: "Allowance", nameKo: "수당", nameEn: "Allowance", nameVi: "Phụ cấp", category: "ALLOWANCE", payTypes: PAY_TYPES, formula: ["GRADE_RATE"], required: false },
      { code: "incentiveTotal", name: "Production Allowance", nameKo: "생산수당", nameEn: "Production Allowance", nameVi: "Phụ cấp sản lượng", category: "INCENTIVE", payTypes: ["OUTPUT"], formula: ["PRODUCTION_ALLOWANCE"], required: true },
    ];
    await prisma.$transaction(async (tx) => {
      for (const [sortOrder, definition] of definitions.filter(row=>!service||row.category!=='INCENTIVE').entries()) {
        const item = await tx.salaryItem.create({ data: { orgId, factoryId, ...definition, ...(service?{payTypes:['GENERAL']}:{}), payCycle: "MONTHLY", paymentMonths: PAYMENT_MONTHS_BY_CYCLE.MONTHLY, sortOrder } });
        const field = definition.code === "baseSalary" ? "baseSalary" : definition.code === "allowanceTotal" ? "allowance" : "incentive";
        const rows = definition.category === "INCENTIVE" ? [] : legacy.map((row) => ({ orgId, factoryId, payType: row.payType, gradeId: row.gradeId, salaryItemId: item.id, amount: row[field] }));
        if (rows.length) await tx.salaryItemRate.createMany({ data: rows });
      }
    });
  };
  // Only the single item coded "incentiveTotal" is the fixed production-allowance
  // passthrough. Other INCENTIVE-category items (e.g. a production-ST-excess bonus)
  // are ordinary user-managed items and must not be touched here.
  const ensureFixedIncentiveItem = async (orgId: number, factoryId: number, service=false) => {
    if(service)return;
    const fixedItem = await prisma.salaryItem.findFirst({ where: { orgId, factoryId, code: "incentiveTotal" } });
    const names = { name: "Production Allowance", nameKo: "생산수당", nameEn: "Production Allowance", nameVi: "Phụ cấp sản lượng" };
    const data = { category: "INCENTIVE", payTypes: ["OUTPUT"], formula: ["PRODUCTION_ALLOWANCE"], payCycle: "MONTHLY", paymentMonths: PAYMENT_MONTHS_BY_CYCLE.MONTHLY, capValue: null, required: true, isActive: true };
    if (!fixedItem) {
      const last = await prisma.salaryItem.findFirst({ where: { orgId, factoryId, isActive: true }, orderBy: { sortOrder: "desc" }, select: { sortOrder: true } });
      await prisma.salaryItem.upsert({ where: { factoryId_code: { factoryId, code: "incentiveTotal" } }, create: { orgId, factoryId, code: "incentiveTotal", ...names, ...data, sortOrder: (last?.sortOrder || 0) + 1 }, update: data });
      return;
    }
    const isCanonical = fixedItem.category === data.category && JSON.stringify(fixedItem.payTypes) === JSON.stringify(data.payTypes)
      && JSON.stringify(fixedItem.formula) === JSON.stringify(data.formula) && fixedItem.payCycle === data.payCycle
      && JSON.stringify(fixedItem.paymentMonths) === JSON.stringify(data.paymentMonths) && fixedItem.capValue === null
      && fixedItem.required && fixedItem.isActive;
    if (!isCanonical) await prisma.salaryItem.update({ where: { id: fixedItem.id }, data });
  };
  const ensureV1 = async (orgId: number, factoryId: number, actor: string) => {
    if (await prisma.salarySystemVersion.findFirst({ where: { orgId, factoryId }, select: { id: true } })) return;
    const current = await state(orgId, factoryId);
    await prisma.salarySystemVersion.create({ data: { orgId, factoryId, versionNumber: 1, effectiveMonth: "1900-01", confirmedBy: actor, snapshot: toJsonSnapshot({ currencyCode: current.currencyCode, items: current.items, rates: current.rates }) } });
  };

  router.get("/salary-system", async (req, res) => {
    const org = await getOrganizationByQuery(req);
    if (!org) return res.status(404).json({ ok: false, error: "organization not found" });
    if (!(await requireSalarySystemManager(req, res, org.id))) return;
    const factory = await resolveFactory(org.id, req.query.factoryId);
    if (!factory) return res.status(404).json({ ok: false, error: "factory not found" });
    await ensureInitialDraft(org.id, factory.id,org.type==='SERVICE');
    await ensureFixedIncentiveItem(org.id, factory.id,org.type==='SERVICE');
    await ensureV1(org.id, factory.id, getRequesterEmail(req) || "system@baro.local");
    const result=await state(org.id,factory.id);res.json({...result,items:result.items.map((item:any)=>({...item,formula:calendarSalaryFormula(item.formula,item.category,item.payCycle)}))});
  });

  router.get("/salary-system/revision", async (req, res) => {
    const org = await getOrganizationByQuery(req);
    if (!org) return res.status(404).json({ ok: false, error: "organization not found" });
    if (!(await requireSalarySystemManager(req, res, org.id))) return;
    const factory = await resolveFactory(org.id, req.query.factoryId);
    if (!factory) return res.status(404).json({ ok: false, error: "factory not found" });
    res.json({ editRevision: (await state(org.id, factory.id)).editRevision });
  });

  router.put("/salary-system", async (req, res) => {
    const org = await getOrganizationByQuery(req);
    if (!org) return res.status(404).json({ ok: false, error: "organization not found" });
    if (!(await requireSalarySystemManager(req, res, org.id))) return;
    const factory = await resolveFactory(org.id, req.query.factoryId);
    if (!factory) return res.status(404).json({ ok: false, error: "factory not found" });
    const items: any[] = Array.isArray(req.body?.items) ? req.body.items : [];
    const rates: any[] = Array.isArray(req.body?.rates) ? req.body.rates : [];
    const currencyCode = normalizeCurrencyCode(req.body?.currencyCode);
    if (!currencyCode) return res.status(400).json({ ok: false, error: "invalid salary currency" });
    const codes = new Set<string>();
    const payTypesByCode = new Map<string, string[]>();
    for (const raw of items) {
      const code = String(raw?.code || raw?.id || "").trim();
      const category = String(raw?.category || "").toUpperCase();
      if (raw?.allowanceGroup != null && (category !== "ALLOWANCE" || !["REGULAR","ADDITIONAL"].includes(raw.allowanceGroup))) {
        return res.status(400).json({ ok: false, error: "invalid allowance group" });
      }
      const payCycle = String(raw?.payCycle || "").toUpperCase();
      const payTypes: string[] = Array.isArray(raw?.payTypes) ? raw.payTypes.map((value: unknown) => String(value).toUpperCase()) : [];
      const paymentMonths: number[] = Array.isArray(raw?.paymentMonths) ? raw.paymentMonths.map(Number).sort((a: number, b: number) => a - b) : [];
      const capValue = raw?.capValue === "" || raw?.capValue == null ? null : Number(raw.capValue);
      const expectedMonthCount = PAYMENT_MONTHS_BY_CYCLE[payCycle as keyof typeof PAYMENT_MONTHS_BY_CYCLE]?.length;
      if (!code || codes.has(code) || !validLocalizedName(raw) || !["BASE", "ALLOWANCE", "INCENTIVE"].includes(category) || payTypes.length < 1 || new Set(payTypes).size !== payTypes.length || payTypes.some((value) => !PAY_TYPES.includes(value)) || (category === "INCENTIVE" && (payTypes.length !== 1 || payTypes[0] !== "OUTPUT")) || !expectedMonthCount || paymentMonths.length !== expectedMonthCount || new Set(paymentMonths).size !== paymentMonths.length || paymentMonths.some((month) => !Number.isInteger(month) || month < 1 || month > 12) || (category === "INCENTIVE" && paymentMonths.some((month, index) => month !== PAYMENT_MONTHS_BY_CYCLE.MONTHLY[index])) || (capValue !== null && (!Number.isSafeInteger(capValue) || capValue < 0)) || !validateSalaryFormula(raw?.formula, category)) return res.status(400).json({ ok: false, error: "invalid salary item" });
      if(org.type==='SERVICE'&&(category==='INCENTIVE'||payTypes.some(type=>type!=='GENERAL')||JSON.stringify(raw.formula).includes('PRODUCTION_')))return res.status(400).json({ok:false,error:'invalid salary item'});
      codes.add(code);
      payTypesByCode.set(code, payTypes);
    }
    // Exactly one item must be the fixed production-allowance passthrough (code
    // "incentiveTotal"); other INCENTIVE-category items are optional and user-defined
    // (e.g. a production-ST-excess bonus), so they are not counted here.
    if (org.type!=='SERVICE' && items.filter((raw) => String(raw?.code || raw?.id || "").trim() === "incentiveTotal").length !== 1) return res.status(400).json({ ok: false, error: "exactly one fixed incentive item is required" });
    const gradeIds = new Set((await prisma.employeeGrade.findMany({ where: { orgId: org.id, isActive: true }, select: { id: true } })).map((row) => row.id));
    const rateKeys = rates.map((r) => `${r.payType}:${Number(r.gradeId)}:${String(r.salaryItemCode)}`);
    if (new Set(rateKeys).size !== rateKeys.length || rates.some((r) => !codes.has(String(r.salaryItemCode)) || String(r.salaryItemCode) === "incentiveTotal" || !PAY_TYPES.includes(r.payType) || !payTypesByCode.get(String(r.salaryItemCode))?.includes(r.payType) || !gradeIds.has(Number(r.gradeId)) || !Number.isSafeInteger(Number(r.amount)) || Number(r.amount) < 0)) return res.status(400).json({ ok: false, error: "invalid salary rate" });
    const result = await editTransaction(prisma, async (tx) => {
      assertEditRevision(req.body?.expectedRevision, (await state(org.id, factory.id, tx)).editRevision);
      const currency = await tx.currency.findUnique({ where: { code: currencyCode }, select: { id: true } });
      if (!currency) throw new Error(`currency ${currencyCode} is not configured`);
      await tx.factory.update({ where: { id: factory.id }, data: { salaryCurrencyId: currency.id } });
      const ids = new Map<string, number>();
      for (const [sortOrder, raw] of items.entries()) {
        const code = String(raw.code || raw.id).trim(); const category = String(raw.category).toUpperCase();
        // Only the fixed passthrough item (code "incentiveTotal") is forced to the
        // canonical formula/cap. Names remain user-editable for every item. Other INCENTIVE-category items (e.g. a
        // production-ST-excess bonus) keep the user's own name/formula/cap, same as
        // BASE/ALLOWANCE items - only their payTypes/payCycle/paymentMonths are still
        // forced to the INCENTIVE-wide rule (output-only, monthly).
        const isFixedIncentiveTotal = code === "incentiveTotal";
        const { nameKo, nameEn, nameVi } = normalizeLocalizedName(raw);
        const data = { name: nameEn, nameKo, nameEn, nameVi, category, allowanceGroup: category === "ALLOWANCE" ? raw.allowanceGroup ?? undefined : null, payTypes: category === "INCENTIVE" ? ["OUTPUT"] : payTypesByCode.get(code)!, formula: isFixedIncentiveTotal ? ["PRODUCTION_ALLOWANCE"] : calendarSalaryFormula(raw.formula,category,raw.payCycle), payCycle: category === "INCENTIVE" ? "MONTHLY" : raw.payCycle, paymentMonths: category === "INCENTIVE" ? PAYMENT_MONTHS_BY_CYCLE.MONTHLY : raw.paymentMonths, capValue: isFixedIncentiveTotal ? null : raw.capValue === "" || raw.capValue == null ? null : Number(raw.capValue), required: isFixedIncentiveTotal || raw.required === true, sortOrder, isActive: true };
        const saved = await tx.salaryItem.upsert({ where: { factoryId_code: { factoryId: factory.id, code } }, create: { orgId: org.id, factoryId: factory.id, code, ...data }, update: data }); ids.set(code, saved.id);
      }
      await tx.salaryItem.updateMany({ where: { orgId: org.id, factoryId: factory.id, code: { notIn: [...codes] }, required: false }, data: { isActive: false } });
      const retainedRates:number[]=[];
      for(const r of rates){
        const key={factoryId:factory.id,payType:r.payType,gradeId:Number(r.gradeId),salaryItemId:ids.get(String(r.salaryItemCode))!};
        const rate=await tx.salaryItemRate.upsert({where:{factoryId_payType_gradeId_salaryItemId:key},create:{orgId:org.id,...key,amount:Number(r.amount)},update:{amount:Number(r.amount)}});
        retainedRates.push(rate.id);
      }
      await tx.salaryItemRate.deleteMany({where:{orgId:org.id,factoryId:factory.id,id:{notIn:retainedRates}}});
      if (req.body?.createVersion === true) {
        const current = await state(org.id, factory.id, tx);
        // Creation only stores a snapshot. The boundary endpoint exclusively
        // controls application, including requests from older clients.
        await tx.salarySystemVersion.create({ data: { orgId: org.id, factoryId: factory.id, versionNumber: (current.versions[0]?.versionNumber || 0) + 1, effectiveMonth: null, confirmedBy: getRequesterEmail(req) || "system@baro.local", snapshot: toJsonSnapshot({ currencyCode: current.currencyCode, items: current.items, rates: current.rates }) } });
      }
      return state(org.id, factory.id, tx);
    });
    res.json(result);
  });

  router.post("/salary-system/versions", async (req, res) => {
    const org = await getOrganizationByQuery(req); if (!org) return res.status(404).json({ ok: false, error: "organization not found" });
    if (!(await requireSalarySystemManager(req, res, org.id))) return;
    const factory = await resolveFactory(org.id, req.query.factoryId); if (!factory) return res.status(404).json({ ok: false, error: "factory not found" });
    const created = await editTransaction(prisma, async (tx) => {
      const current = await state(org.id, factory.id, tx);
      assertEditRevision(req.body?.expectedRevision, current.editRevision);
      return tx.salarySystemVersion.create({ data: { orgId: org.id, factoryId: factory.id, versionNumber: (current.versions[0]?.versionNumber || 0) + 1, effectiveMonth: null, confirmedBy: getRequesterEmail(req) || "system@baro.local", snapshot: toJsonSnapshot({ currencyCode: current.currencyCode, items: current.items, rates: current.rates }) } });
    });
    res.status(201).json(created);
  });

  router.put("/salary-system/version-boundaries", async (req, res) => {
    const org = await getOrganizationByQuery(req); if (!org) return res.status(404).json({ ok: false, error: "organization not found" });
    if (!(await requireSalarySystemManager(req, res, org.id))) return;
    const factory = await resolveFactory(org.id, req.query.factoryId); if (!factory) return res.status(404).json({ ok: false, error: "factory not found" });
    const boundaries: any[] = Array.isArray(req.body?.boundaries) ? req.body.boundaries : [];
    const result = await editTransaction(prisma, async (tx) => {
      assertEditRevision(req.body?.expectedRevision, (await state(org.id, factory.id, tx)).editRevision);
      const versions = await tx.salarySystemVersion.findMany({ where: { orgId: org.id, factoryId: factory.id }, orderBy: { versionNumber: "asc" } });
      const editableVersions = versions.filter((version) => version.versionNumber > 1);
      const versionById = new Map(editableVersions.map((version) => [version.id, version]));
      const seenVersionIds = new Set<number>();
      for (const row of boundaries) {
        const versionId = Number(row?.versionId); const startMonth = String(row?.startMonth || "");
        if (!versionById.has(versionId) || seenVersionIds.has(versionId) || !/^\d{4}-(0[1-9]|1[0-2])$/.test(startMonth)) throw createHttpError(400, "invalid salary version boundaries");
        seenVersionIds.add(versionId);
      }
      const ordered = [...boundaries].sort((a, b) => compareVersionStarts(a, b, versionById));
      for (let index = 1; index < ordered.length; index += 1) {
        if (versionById.get(Number(ordered[index - 1].versionId))!.versionNumber >= versionById.get(Number(ordered[index].versionId))!.versionNumber) throw createHttpError(400, "salary version boundaries must follow version order");
      }

      if (editableVersions.length) await tx.salarySystemVersion.updateMany({ where: { orgId: org.id, factoryId: factory.id, versionNumber: { gt: 1 } }, data: { effectiveMonth: null } });
      for (const row of boundaries) await tx.salarySystemVersion.update({ where: { id: Number(row.versionId) }, data: { effectiveMonth: String(row.startMonth) } });
      return state(org.id, factory.id, tx);
    });
    res.json(result);
  });
  return router;
};
