import type { OrgUserRole } from '@prisma/client';
import { SERVICE_FEATURES, SERVICE_ROLE_DEFAULTS } from './serviceCompany';
import { companyRoleFeatures } from '../utils/companyRoleAccess';
import { ensureArray } from '../utils/common';
import { prisma } from '../db';
import { upgradeIndependentMenuPolicy } from './independentMenuAccess';

const ORG_ACCESS_ROLES: OrgUserRole[] = [
  "ADMIN",
  "OPERATOR",
  "ACCOUNTANT",
  "WORKER",
];

export const ORGANIZATION_TYPE_KEYS = {
  MANUFACTURER: "MANUFACTURER",
  BRAND: "BRAND",
  SERVICE: "SERVICE",
} as const;

export type OrganizationTypeKey =
  (typeof ORGANIZATION_TYPE_KEYS)[keyof typeof ORGANIZATION_TYPE_KEYS];

export const ROLE_ACCESS_POLICY_SETTING_KEY = "ROLE_ACCESS_POLICY";

// 2026-08-20: must stay in lockstep with frontend/src/utils/roleAccessPolicyCore.mjs's
// own independent copy of this schema (two separate implementations, no
// shared import - see AGENTS.md "접근 제어"). Letting the two versions drift
// makes the frontend treat every backend response as permanently stale and
// re-apply ALL legacy defaults (including outsourcing-
// record/etc auto-add) on every load, silently reverting saved toggles -
// this is exactly the bug that motivated this comment.
const ROLE_ACCESS_POLICY_SCHEMA_VERSION = 22;

const ROLE_ACCESS_POLICY_SCHEMA_VERSION_KEY = "__schemaVersion";

const ROLE_ACCESS_POLICY_FEATURES = [
  "LABOR_QUOTATION", "FREIGHT_QUOTATION",
  "PROFILE", "EMPLOYEE_FEEDBACK", "FEEDBACK_INBOX",
  "INVENTORY_MATERIALS",
  "INVENTORY_STOCK",
  "INVENTORY_MOVEMENTS",
  "INVENTORY_SETTINGS",
  "PRODUCTION_STATUS",
  "ORDER_SHIPMENTS",
  "SHIPPING_REQUEST",
  "WORK_TIME",
  "FREIGHT",
  "ACCOUNT_OVERVIEW",
  "BANK_LEDGER",
  "INVOICE",
  "DASHBOARD",
  "ORDER",
  "STYLE",
  "ST_REVIEW",
  "SHIPMENT_REVIEW",
  "ASSIGNMENT",
  "PRODUCTION_PLAN",
  "INVENTORY",
  "ATTENDANCE",
  "WORK_HISTORY",
  "OUTSOURCING_RECORD",
  "PAYROLL",
  "REVENUE_FORECAST",
  "REVENUE_ANALYSIS",
  "BUSINESS",
  "EMPLOYEE",
  "EMPLOYEE_SYSTEM",
  "SALARY_SYSTEM",
  "APPROVAL_SETTINGS",
  "CUSTOMER",
  "OUTSOURCING_PARTNER",
  "MATERIAL_SUPPLIER", "LOGISTICS_PARTNER",
  "PERMISSION",
  "HOLIDAY",
] as const;

type RoleAccessPolicyFeature = (typeof ROLE_ACCESS_POLICY_FEATURES)[number];

type RoleAccessPolicy = Record<
  OrganizationTypeKey,
  Record<OrgUserRole, RoleAccessPolicyFeature[]>
>;

type SerializedRoleAccessPolicy = RoleAccessPolicy & {
  [ROLE_ACCESS_POLICY_SCHEMA_VERSION_KEY]: number;
};

const ROLE_ACCESS_POLICY_FEATURE_SET = new Set<string>(
  ROLE_ACCESS_POLICY_FEATURES
);

const DEFAULT_ROLE_ACCESS_POLICY: RoleAccessPolicy = {
  SERVICE: JSON.parse(JSON.stringify(SERVICE_ROLE_DEFAULTS)),
  MANUFACTURER: {
    ADMIN: [...ROLE_ACCESS_POLICY_FEATURES],
    OPERATOR: [
      "DASHBOARD",
      "ORDER",
      "PRODUCTION_STATUS",
      "ORDER_SHIPMENTS",
      "SHIPPING_REQUEST",
      "OUTSOURCING_PARTNER",
      "MATERIAL_SUPPLIER", "LOGISTICS_PARTNER",
      "STYLE",
      "ST_REVIEW",
      "SHIPMENT_REVIEW",
      "ASSIGNMENT",
      "PRODUCTION_PLAN",
      "INVENTORY",
      "INVENTORY_MATERIALS",
      "INVENTORY_STOCK",
      "INVENTORY_MOVEMENTS",
      "INVENTORY_SETTINGS",
      "WORK_TIME",
      "ATTENDANCE",
      "WORK_HISTORY",
      "OUTSOURCING_RECORD",
      "APPROVAL_SETTINGS",
      "EMPLOYEE",
      "CUSTOMER",
    ],
    ACCOUNTANT: [
      "BANK_LEDGER",
      "INVOICE",
      "DASHBOARD",
      "WORK_TIME",
      "PAYROLL",
      "REVENUE_FORECAST",
      "REVENUE_ANALYSIS",
      "BUSINESS",
      "EMPLOYEE",
      "HOLIDAY",
    ],
    WORKER: ["WORK_TIME","DASHBOARD"],
  },
  BRAND: {
    ADMIN: [
      "ACCOUNT_OVERVIEW",
      "BANK_LEDGER",
      "DASHBOARD",
      "ORDER",
      "OUTSOURCING_PARTNER",
      "MATERIAL_SUPPLIER", "LOGISTICS_PARTNER",
      "STYLE",
      "EMPLOYEE_SYSTEM",
      "SALARY_SYSTEM",
    ],
    OPERATOR: ["DASHBOARD", "ORDER", "OUTSOURCING_PARTNER", "MATERIAL_SUPPLIER", "LOGISTICS_PARTNER", "STYLE"],
    ACCOUNTANT: ["BANK_LEDGER","DASHBOARD"],
    WORKER: ["DASHBOARD"],
  },
};

const cloneRoleAccessPolicy = (value: RoleAccessPolicy): RoleAccessPolicy =>
  JSON.parse(JSON.stringify(value));

const sanitizeRoleAccessPolicyFeatureList = (
  value: unknown
): RoleAccessPolicyFeature[] => {
  const featureSet = new Set<RoleAccessPolicyFeature>();
  ensureArray(value).forEach((feature) => {
    const normalized = String(feature || "").trim().toUpperCase();
    if (!ROLE_ACCESS_POLICY_FEATURE_SET.has(normalized)) return;
    featureSet.add(normalized as RoleAccessPolicyFeature);
  });
  return Array.from(featureSet);
};

const getRoleAccessPolicySchemaVersion = (value: unknown): number => {
  if (!value || typeof value !== "object" || Array.isArray(value)) return 0;
  const schemaVersion = Number(
    (value as any)?.[ROLE_ACCESS_POLICY_SCHEMA_VERSION_KEY] ??
      (value as any)?.schemaVersion ??
      0
  );
  return Number.isFinite(schemaVersion) ? schemaVersion : 0;
};

const applyLegacyDashboardDefault = (policy: RoleAccessPolicy): void => {
  (Object.values(ORGANIZATION_TYPE_KEYS) as OrganizationTypeKey[]).forEach(
    (orgType) => {
      ORG_ACCESS_ROLES.forEach((role) => {
        const features = policy[orgType][role];
        if (features.includes("DASHBOARD")) return;
        features.unshift("DASHBOARD");
      });
    }
  );
};

const applyLegacyOutsourcingRecordDefault = (policy: RoleAccessPolicy): void => {
  (Object.values(ORGANIZATION_TYPE_KEYS) as OrganizationTypeKey[]).forEach(
    (orgType) => {
      ORG_ACCESS_ROLES.forEach((role) => {
        const features = policy[orgType][role];
        if (!features.includes("WORK_HISTORY")) return;
        if (features.includes("OUTSOURCING_RECORD")) return;
        const workHistoryIndex = features.indexOf("WORK_HISTORY");
        features.splice(
          workHistoryIndex >= 0 ? workHistoryIndex + 1 : features.length,
          0,
          "OUTSOURCING_RECORD"
        );
      });
    }
  );
};

const applyLegacyBusinessPartnerSplitDefault = (policy: RoleAccessPolicy): void => {
  (Object.values(ORGANIZATION_TYPE_KEYS) as OrganizationTypeKey[]).forEach(
    (orgType) => {
      ORG_ACCESS_ROLES.forEach((role) => {
        const features = policy[orgType][role];
        if (!features.includes("ORDER")) return;
        const orderIndex = features.indexOf("ORDER");
        const insertAt = orderIndex >= 0 ? orderIndex + 1 : features.length;
        if (!features.includes("OUTSOURCING_PARTNER")) {
          features.splice(insertAt, 0, "OUTSOURCING_PARTNER");
        }
        if (!features.includes("MATERIAL_SUPPLIER")) {
          features.splice(insertAt, 0, "MATERIAL_SUPPLIER");
        }
      });
    }
  );
};

const applyLegacyRevenueAnalysisDefault = (policy: RoleAccessPolicy): void => {
  (Object.values(ORGANIZATION_TYPE_KEYS) as OrganizationTypeKey[]).forEach(
    (orgType) => {
      ORG_ACCESS_ROLES.forEach((role) => {
        const features = policy[orgType][role];
        if (!features.includes("BUSINESS")) return;
        if (features.includes("REVENUE_ANALYSIS")) return;
        const businessIndex = features.indexOf("BUSINESS");
        features.splice(Math.max(0, businessIndex), 0, "REVENUE_ANALYSIS");
      });
    }
  );
};

const applyLegacyRevenueForecastSplitDefault = (policy: RoleAccessPolicy): void => {
  (Object.values(ORGANIZATION_TYPE_KEYS) as OrganizationTypeKey[]).forEach(
    (orgType) => {
      ORG_ACCESS_ROLES.forEach((role) => {
        const features = policy[orgType][role];
        if (!features.includes("REVENUE_ANALYSIS")) return;
        if (features.includes("REVENUE_FORECAST")) return;
        const analysisIndex = features.indexOf("REVENUE_ANALYSIS");
        features.splice(Math.max(0, analysisIndex), 0, "REVENUE_FORECAST");
      });
    }
  );
};

const applyLegacyEmployeeFactoryScopeAccessDefault = (policy: RoleAccessPolicy): void => {
  const operatorFeatures = policy.MANUFACTURER.OPERATOR;
  if (!operatorFeatures.includes("EMPLOYEE")) {
    operatorFeatures.push("EMPLOYEE");
  }
};

const applyLegacyEmployeeSystemDefault = (policy: RoleAccessPolicy): void => {
  (Object.values(ORGANIZATION_TYPE_KEYS) as OrganizationTypeKey[]).forEach((orgType) => {
    const adminFeatures = policy[orgType].ADMIN;
    if (!adminFeatures.includes("EMPLOYEE_SYSTEM")) adminFeatures.push("EMPLOYEE_SYSTEM");
  });
};

const applyLegacySalarySystemDefault = (policy: RoleAccessPolicy): void => {
  (Object.values(ORGANIZATION_TYPE_KEYS) as OrganizationTypeKey[]).forEach((orgType) => {
    const features = policy[orgType].ADMIN;
    if (!features.includes("SALARY_SYSTEM")) features.push("SALARY_SYSTEM");
  });
};

export const sanitizeRoleAccessPolicy = (value: unknown): RoleAccessPolicy => {
  const policy = upgradeIndependentMenuPolicy(cloneRoleAccessPolicy(DEFAULT_ROLE_ACCESS_POLICY),20) as RoleAccessPolicy;
  if (!value || typeof value !== "object" || Array.isArray(value)) return policy;
  (Object.values(ORGANIZATION_TYPE_KEYS) as OrganizationTypeKey[]).forEach(
    (orgType) => {
      const sourceByRole = (value as any)?.[orgType];
      if (!sourceByRole || typeof sourceByRole !== "object" || Array.isArray(sourceByRole)) {
        return;
      }
      ORG_ACCESS_ROLES.forEach((role) => {
        if (sourceByRole[role] === undefined) return;
        policy[orgType][role] = sanitizeRoleAccessPolicyFeatureList(
          sourceByRole[role]
        );
      });
    }
  );
  const sourceSchemaVersion = getRoleAccessPolicySchemaVersion(value);
  if(sourceSchemaVersion<17)for(const type of ["MANUFACTURER","SERVICE"] as const)for(const role of ORG_ACCESS_ROLES)if(!policy[type][role].includes("WORK_TIME"))policy[type][role].push("WORK_TIME");
  if (sourceSchemaVersion < 11) {
    for (const role of ["ADMIN", "ACCOUNTANT"] as const) {
      const features = policy.MANUFACTURER[role];
      if (!features.includes("INVOICE")) features.push("INVOICE");
    }
  }
  if (sourceSchemaVersion < 9) {
    applyLegacyDashboardDefault(policy);
    applyLegacyOutsourcingRecordDefault(policy);
    applyLegacyBusinessPartnerSplitDefault(policy);
    applyLegacyRevenueAnalysisDefault(policy);
    applyLegacyEmployeeFactoryScopeAccessDefault(policy);
    applyLegacyEmployeeSystemDefault(policy);
    applyLegacySalarySystemDefault(policy);
  }
  if (sourceSchemaVersion < 10) {
    applyLegacyRevenueForecastSplitDefault(policy);
  }
  if (sourceSchemaVersion < 12) {
    for (const roles of Object.values(policy)) for (const features of Object.values(roles)) {
      if ((features.includes('OUTSOURCING_PARTNER') || features.includes('MATERIAL_SUPPLIER')) && !features.includes('LOGISTICS_PARTNER')) features.push('LOGISTICS_PARTNER');
    }
  }
  if (sourceSchemaVersion < 13) for (const roles of Object.values(policy)) for (const role of ["ADMIN","ACCOUNTANT"] as const) {if (!roles[role].includes("BANK_LEDGER")) roles[role].push("BANK_LEDGER");}
  const service=(value as any)?.SERVICE;
  if(sourceSchemaVersion<14&&service&&['ADMIN','ACCOUNTANT','OPERATOR','WORKER'].every(role=>JSON.stringify(service[role])===JSON.stringify(['ADMIN','ACCOUNTANT'].includes(role)?['BANK_LEDGER']:[])))policy.SERVICE=JSON.parse(JSON.stringify(DEFAULT_ROLE_ACCESS_POLICY.SERVICE));
  if (!(value as any)?.SERVICE) policy.SERVICE=JSON.parse(JSON.stringify(DEFAULT_ROLE_ACCESS_POLICY.SERVICE));
  for(const roles of Object.values(policy)){
    if(sourceSchemaVersion<15&&!roles.ADMIN.includes('ACCOUNT_OVERVIEW'))roles.ADMIN.push('ACCOUNT_OVERVIEW');
    if(sourceSchemaVersion<16&&!roles.ADMIN.includes('FREIGHT'))roles.ADMIN.push('FREIGHT');
  }
  if(sourceSchemaVersion<18)for(const roles of Object.values(policy))for(const features of Object.values(roles)){const index=features.indexOf('APPROVAL_SETTINGS');if(index>=0)features.splice(index,1);if(features.includes('OUTSOURCING_RECORD'))features.push('APPROVAL_SETTINGS');}
  if(sourceSchemaVersion<19)for(const [type,roles] of Object.entries(policy))for(const features of Object.values(roles))for(const [target,source] of Object.entries({INVENTORY_MATERIALS:'INVENTORY',INVENTORY_STOCK:'INVENTORY',INVENTORY_MOVEMENTS:'INVENTORY',INVENTORY_SETTINGS:'INVENTORY',PRODUCTION_STATUS:'ORDER',ORDER_SHIPMENTS:'ORDER',SHIPPING_REQUEST:'CUSTOMER',REVENUE_FORECAST:'REVENUE_ANALYSIS'})){const feature=target as RoleAccessPolicyFeature,old=features.indexOf(feature),granted=features.includes((target==='SHIPPING_REQUEST'?(type==='SERVICE'?'FREIGHT':type==='BRAND'?'ORDER':'CUSTOMER'):source) as RoleAccessPolicyFeature);if(old>=0)features.splice(old,1);if(granted)features.push(feature);}
  if(sourceSchemaVersion<20)for(const features of Object.values(policy.SERVICE)){const index=features.indexOf('PRODUCTION_STATUS');if(index>=0)features.splice(index,1);if(features.includes('FREIGHT'))features.push('PRODUCTION_STATUS');}
  return upgradeIndependentMenuPolicy(policy,sourceSchemaVersion) as RoleAccessPolicy;
};

export const serializeRoleAccessPolicy = (
  policy: RoleAccessPolicy
): SerializedRoleAccessPolicy =>
  ({
    ...policy,
    [ROLE_ACCESS_POLICY_SCHEMA_VERSION_KEY]: ROLE_ACCESS_POLICY_SCHEMA_VERSION,
  } as SerializedRoleAccessPolicy);

let systemSettingStorageReadyPromise: Promise<void> | null = null;

let systemSettingStorageReady = false;

export const ensureSystemSettingStorageReady = async () => {
  if (systemSettingStorageReady) return;
  if (systemSettingStorageReadyPromise) {
    await systemSettingStorageReadyPromise;
    return;
  }
  systemSettingStorageReadyPromise = prisma
    .$executeRawUnsafe(`
      CREATE TABLE IF NOT EXISTS "SystemSetting" (
        "key" TEXT NOT NULL,
        "value" JSONB NOT NULL,
        "updatedBy" TEXT,
        "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
        "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
        CONSTRAINT "SystemSetting_pkey" PRIMARY KEY ("key")
      )
    `)
    .then(() => {
      systemSettingStorageReady = true;
    });
  try {
    await systemSettingStorageReadyPromise;
  } finally {
    systemSettingStorageReadyPromise = null;
  }
};

export const loadRoleAccessPolicySetting = async () => {
  await ensureSystemSettingStorageReady();
  const stored = await prisma.systemSetting.findUnique({
    where: { key: ROLE_ACCESS_POLICY_SETTING_KEY },
    select: { value: true, updatedAt: true, updatedBy: true },
  });
  const policy = sanitizeRoleAccessPolicy(stored?.value);
  return {
    policy: serializeRoleAccessPolicy(policy),
    stored: Boolean(stored),
    updatedAt: stored?.updatedAt ?? null,
    updatedBy: stored?.updatedBy ?? null,
  };
};

export const hasRoleAccessPolicyFeature = async ({
  orgType,
  orgRole,
  feature,
}: {
  orgType: unknown;
  orgRole: OrgUserRole;
  feature: RoleAccessPolicyFeature;
}) => {
  const normalizedOrgType = String(orgType ?? "")
    .trim()
    .toUpperCase() as OrganizationTypeKey;
  if (
    normalizedOrgType !== ORGANIZATION_TYPE_KEYS.MANUFACTURER &&
    normalizedOrgType !== ORGANIZATION_TYPE_KEYS.BRAND &&
    normalizedOrgType !== ORGANIZATION_TYPE_KEYS.SERVICE
  ) {
    return false;
  }

  const { policy } = await loadRoleAccessPolicySetting();
  return (normalizedOrgType !== 'SERVICE' || SERVICE_FEATURES.includes(feature)) && companyRoleFeatures(policy,normalizedOrgType,orgRole).includes(feature);
};
