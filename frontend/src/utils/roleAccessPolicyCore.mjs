import {upgradeIndependentMenuPolicy} from './independentMenuAccess.mjs';
import { SERVICE_FEATURES, SERVICE_ROLE_DEFAULTS } from './serviceCompany.mjs';
export const ORG_TYPE_KEYS = {
  MANUFACTURER: 'MANUFACTURER',
  BRAND: 'BRAND',
  SERVICE: 'SERVICE',
};

export const ORG_ROLE_KEYS = {
  ADMIN: 'ADMIN',
  OPERATOR: 'OPERATOR',
  ACCOUNTANT: 'ACCOUNTANT',
  WORKER: 'WORKER',
};

export const ACCESS_FEATURE_KEYS = {
  LABOR_QUOTATION: 'LABOR_QUOTATION',
  FREIGHT_QUOTATION: 'FREIGHT_QUOTATION',
  INVENTORY_MATERIALS: 'INVENTORY_MATERIALS',
  INVENTORY_STOCK: 'INVENTORY_STOCK',
  INVENTORY_MOVEMENTS: 'INVENTORY_MOVEMENTS',
  INVENTORY_SETTINGS: 'INVENTORY_SETTINGS',
  PRODUCTION_STATUS: 'PRODUCTION_STATUS',
  ORDER_SHIPMENTS: 'ORDER_SHIPMENTS',
  SHIPPING_REQUEST: 'SHIPPING_REQUEST',
  FREIGHT: 'FREIGHT',
  DASHBOARD: 'DASHBOARD',
  ORDER: 'ORDER',
  INVOICE: 'INVOICE',
  BANK_LEDGER: 'BANK_LEDGER',
  ACCOUNT_OVERVIEW: 'ACCOUNT_OVERVIEW',
  STYLE: 'STYLE',
  ST_REVIEW: 'ST_REVIEW',
  SHIPMENT_REVIEW: 'SHIPMENT_REVIEW',
  ASSIGNMENT: 'ASSIGNMENT',
  PRODUCTION_PLAN: 'PRODUCTION_PLAN',
  INVENTORY: 'INVENTORY',
  WORK_TIME: 'WORK_TIME',
  ATTENDANCE: 'ATTENDANCE',
  WORK_HISTORY: 'WORK_HISTORY',
  OUTSOURCING_RECORD: 'OUTSOURCING_RECORD',
  PAYROLL: 'PAYROLL',
  REVENUE_FORECAST: 'REVENUE_FORECAST',
  REVENUE_ANALYSIS: 'REVENUE_ANALYSIS',
  BUSINESS: 'BUSINESS',
  EMPLOYEE: 'EMPLOYEE',
  EMPLOYEE_SYSTEM: 'EMPLOYEE_SYSTEM',
  EMPLOYEE_FEEDBACK: 'EMPLOYEE_FEEDBACK',
  FEEDBACK_INBOX: 'FEEDBACK_INBOX',
  PROFILE: 'PROFILE',
  SALARY_SYSTEM: 'SALARY_SYSTEM',
  APPROVAL_SETTINGS: 'APPROVAL_SETTINGS',
  CUSTOMER: 'CUSTOMER',
  OUTSOURCING_PARTNER: 'OUTSOURCING_PARTNER',
  MATERIAL_SUPPLIER: 'MATERIAL_SUPPLIER',
  LOGISTICS_PARTNER: 'LOGISTICS_PARTNER',
  PERMISSION: 'PERMISSION',
  HOLIDAY: 'HOLIDAY',
  SUBSCRIPTION: 'SUBSCRIPTION',
};

export const ROLE_ACCESS_POLICY_SCHEMA_VERSION = 22;
const ROLE_ACCESS_POLICY_SCHEMA_VERSION_KEY = '__schemaVersion';
const POLICY_ORG_TYPES = [ORG_TYPE_KEYS.MANUFACTURER, ORG_TYPE_KEYS.BRAND, ORG_TYPE_KEYS.SERVICE];
const POLICY_ORG_ROLES = [
  ORG_ROLE_KEYS.ADMIN,
  ORG_ROLE_KEYS.OPERATOR,
  ORG_ROLE_KEYS.ACCOUNTANT,
  ORG_ROLE_KEYS.WORKER,
];
const POLICY_FEATURES = Object.values(ACCESS_FEATURE_KEYS).filter(
  (featureKey) => featureKey !== ACCESS_FEATURE_KEYS.SUBSCRIPTION
);

const MENU_SPLIT_SOURCES={INVENTORY_MATERIALS:'INVENTORY',INVENTORY_STOCK:'INVENTORY',INVENTORY_MOVEMENTS:'INVENTORY',INVENTORY_SETTINGS:'INVENTORY',PRODUCTION_STATUS:'ORDER',ORDER_SHIPMENTS:'ORDER',SHIPPING_REQUEST:'CUSTOMER',REVENUE_FORECAST:'REVENUE_ANALYSIS'};
const DEFAULT_ROLE_ACCESS_POLICY = Object.freeze({
  [ORG_TYPE_KEYS.SERVICE]: Object.freeze(SERVICE_ROLE_DEFAULTS),
  [ORG_TYPE_KEYS.MANUFACTURER]: Object.freeze({
    [ORG_ROLE_KEYS.ADMIN]: Object.freeze([...POLICY_FEATURES]),
    [ORG_ROLE_KEYS.OPERATOR]: Object.freeze([
      ACCESS_FEATURE_KEYS.DASHBOARD,
      ACCESS_FEATURE_KEYS.ORDER,
      ACCESS_FEATURE_KEYS.OUTSOURCING_PARTNER,
      ACCESS_FEATURE_KEYS.MATERIAL_SUPPLIER,
      ACCESS_FEATURE_KEYS.LOGISTICS_PARTNER,
      ACCESS_FEATURE_KEYS.STYLE,
      ACCESS_FEATURE_KEYS.ST_REVIEW,
      ACCESS_FEATURE_KEYS.SHIPMENT_REVIEW,
      ACCESS_FEATURE_KEYS.ASSIGNMENT,
      ACCESS_FEATURE_KEYS.PRODUCTION_PLAN,
      ACCESS_FEATURE_KEYS.INVENTORY,
      ACCESS_FEATURE_KEYS.WORK_TIME,
      ACCESS_FEATURE_KEYS.ATTENDANCE,
      ACCESS_FEATURE_KEYS.WORK_HISTORY,
      ACCESS_FEATURE_KEYS.OUTSOURCING_RECORD,
      ACCESS_FEATURE_KEYS.APPROVAL_SETTINGS,
      ACCESS_FEATURE_KEYS.EMPLOYEE,
      ACCESS_FEATURE_KEYS.CUSTOMER,
    ]),
    [ORG_ROLE_KEYS.ACCOUNTANT]: Object.freeze([
      ACCESS_FEATURE_KEYS.BANK_LEDGER,
      ACCESS_FEATURE_KEYS.INVOICE,
      ACCESS_FEATURE_KEYS.DASHBOARD,
      ACCESS_FEATURE_KEYS.WORK_TIME,
      ACCESS_FEATURE_KEYS.PAYROLL,
      ACCESS_FEATURE_KEYS.REVENUE_FORECAST,
      ACCESS_FEATURE_KEYS.REVENUE_ANALYSIS,
      ACCESS_FEATURE_KEYS.BUSINESS,
      ACCESS_FEATURE_KEYS.EMPLOYEE,
      ACCESS_FEATURE_KEYS.HOLIDAY,
    ]),
    [ORG_ROLE_KEYS.WORKER]: Object.freeze([ACCESS_FEATURE_KEYS.WORK_TIME,ACCESS_FEATURE_KEYS.DASHBOARD]),
  }),
  [ORG_TYPE_KEYS.BRAND]: Object.freeze({
    [ORG_ROLE_KEYS.ADMIN]: Object.freeze([
      ACCESS_FEATURE_KEYS.ACCOUNT_OVERVIEW,
      ACCESS_FEATURE_KEYS.BANK_LEDGER,
      ACCESS_FEATURE_KEYS.DASHBOARD,
      ACCESS_FEATURE_KEYS.ORDER,
      ACCESS_FEATURE_KEYS.OUTSOURCING_PARTNER,
      ACCESS_FEATURE_KEYS.MATERIAL_SUPPLIER,
      ACCESS_FEATURE_KEYS.LOGISTICS_PARTNER,
      ACCESS_FEATURE_KEYS.STYLE,
      ACCESS_FEATURE_KEYS.EMPLOYEE_SYSTEM,
      ACCESS_FEATURE_KEYS.SALARY_SYSTEM,
    ]),
    [ORG_ROLE_KEYS.OPERATOR]: Object.freeze([
      ACCESS_FEATURE_KEYS.DASHBOARD,
      ACCESS_FEATURE_KEYS.ORDER,
      ACCESS_FEATURE_KEYS.OUTSOURCING_PARTNER,
      ACCESS_FEATURE_KEYS.MATERIAL_SUPPLIER,
      ACCESS_FEATURE_KEYS.LOGISTICS_PARTNER,
      ACCESS_FEATURE_KEYS.STYLE,
    ]),
    [ORG_ROLE_KEYS.ACCOUNTANT]: Object.freeze([ACCESS_FEATURE_KEYS.BANK_LEDGER,ACCESS_FEATURE_KEYS.DASHBOARD]),
    [ORG_ROLE_KEYS.WORKER]: Object.freeze([ACCESS_FEATURE_KEYS.DASHBOARD]),
  }),
});

const cloneDeepJson = (value) => JSON.parse(JSON.stringify(value));

const normalizeFeatureKey = (value) => {
  const upper = typeof value === 'string' ? value.trim().toUpperCase() : '';
  return POLICY_FEATURES.includes(upper) ? upper : '';
};

const normalizeRoleKey = (value) => {
  const upper = typeof value === 'string' ? value.trim().toUpperCase() : '';
  return POLICY_ORG_ROLES.includes(upper) ? upper : '';
};

const normalizeOrgTypeKey = (value) => {
  const upper = typeof value === 'string' ? value.trim().toUpperCase() : '';
  return POLICY_ORG_TYPES.includes(upper) ? upper : '';
};

const sanitizeFeatureArray = (value) => {
  const rows = Array.isArray(value) ? value : [];
  return Array.from(
    new Set(rows.map((item) => normalizeFeatureKey(item)).filter(Boolean))
  );
};

const getPolicySchemaVersion = (value) => {
  const schemaVersion = Number(
    value?.[ROLE_ACCESS_POLICY_SCHEMA_VERSION_KEY] ?? value?.schemaVersion ?? 0
  );
  return Number.isFinite(schemaVersion) ? schemaVersion : 0;
};

const applyLegacyDashboardDefault = (policy) => {
  POLICY_ORG_TYPES.forEach((orgType) => {
    POLICY_ORG_ROLES.forEach((role) => {
      const features = policy?.[orgType]?.[role];
      if (!Array.isArray(features)) return;
      if (features.includes(ACCESS_FEATURE_KEYS.DASHBOARD)) return;
      features.unshift(ACCESS_FEATURE_KEYS.DASHBOARD);
    });
  });
};

const applyLegacyOutsourcingRecordDefault = (policy) => {
  POLICY_ORG_TYPES.forEach((orgType) => {
    POLICY_ORG_ROLES.forEach((role) => {
      const features = policy?.[orgType]?.[role];
      if (!Array.isArray(features)) return;
      if (!features.includes(ACCESS_FEATURE_KEYS.WORK_HISTORY)) return;
      if (features.includes(ACCESS_FEATURE_KEYS.OUTSOURCING_RECORD)) return;
      const workHistoryIndex = features.indexOf(ACCESS_FEATURE_KEYS.WORK_HISTORY);
      features.splice(
        workHistoryIndex >= 0 ? workHistoryIndex + 1 : features.length,
        0,
        ACCESS_FEATURE_KEYS.OUTSOURCING_RECORD
      );
    });
  });
};

// 2026-08-20: /business-partner (reused FEATURE_KEYS.ORDER) was split into
// /outsourcing-partner and /material-supplier with dedicated feature keys
// (BusinessPartner merged into Organization - see AGENTS.md). Any role that
// already had ORDER access previously reached the combined business-partner
// screen, so backfill both new keys for those roles to preserve access.
const applyLegacyBusinessPartnerSplitDefault = (policy) => {
  POLICY_ORG_TYPES.forEach((orgType) => {
    POLICY_ORG_ROLES.forEach((role) => {
      const features = policy?.[orgType]?.[role];
      if (!Array.isArray(features)) return;
      if (!features.includes(ACCESS_FEATURE_KEYS.ORDER)) return;
      const orderIndex = features.indexOf(ACCESS_FEATURE_KEYS.ORDER);
      const insertAt = orderIndex >= 0 ? orderIndex + 1 : features.length;
      if (!features.includes(ACCESS_FEATURE_KEYS.OUTSOURCING_PARTNER)) {
        features.splice(insertAt, 0, ACCESS_FEATURE_KEYS.OUTSOURCING_PARTNER);
      }
      if (!features.includes(ACCESS_FEATURE_KEYS.MATERIAL_SUPPLIER)) {
        features.splice(insertAt, 0, ACCESS_FEATURE_KEYS.MATERIAL_SUPPLIER);
      }
    });
  });
};

const applyLegacyRevenueAnalysisDefault = (policy) => {
  POLICY_ORG_TYPES.forEach((orgType) => {
    POLICY_ORG_ROLES.forEach((role) => {
      const features = policy?.[orgType]?.[role];
      if (!Array.isArray(features)) return;
      if (!features.includes(ACCESS_FEATURE_KEYS.BUSINESS)) return;
      if (features.includes(ACCESS_FEATURE_KEYS.REVENUE_ANALYSIS)) return;
      const businessIndex = features.indexOf(ACCESS_FEATURE_KEYS.BUSINESS);
      features.splice(
        Math.max(0, businessIndex),
        0,
        ACCESS_FEATURE_KEYS.REVENUE_ANALYSIS
      );
    });
  });
};

const applyLegacyRevenueForecastSplitDefault = (policy) => {
  POLICY_ORG_TYPES.forEach((orgType) => {
    POLICY_ORG_ROLES.forEach((role) => {
      const features = policy?.[orgType]?.[role];
      if (!Array.isArray(features)) return;
      if (!features.includes(ACCESS_FEATURE_KEYS.REVENUE_ANALYSIS)) return;
      if (features.includes(ACCESS_FEATURE_KEYS.REVENUE_FORECAST)) return;
      const analysisIndex = features.indexOf(ACCESS_FEATURE_KEYS.REVENUE_ANALYSIS);
      features.splice(Math.max(0, analysisIndex), 0, ACCESS_FEATURE_KEYS.REVENUE_FORECAST);
    });
  });
};

const applyLegacyEmployeeAccessDefault = (policy) => {
  const operatorFeatures = policy?.[ORG_TYPE_KEYS.MANUFACTURER]?.[ORG_ROLE_KEYS.OPERATOR];
  if (Array.isArray(operatorFeatures) && !operatorFeatures.includes(ACCESS_FEATURE_KEYS.EMPLOYEE)) {
    operatorFeatures.push(ACCESS_FEATURE_KEYS.EMPLOYEE);
  }
};

const applyLegacyEmployeeSystemDefault = (policy) => {
  POLICY_ORG_TYPES.forEach((orgType) => {
    const adminFeatures = policy?.[orgType]?.[ORG_ROLE_KEYS.ADMIN];
    if (!Array.isArray(adminFeatures)) return;
    if (!adminFeatures.includes(ACCESS_FEATURE_KEYS.EMPLOYEE_SYSTEM)) {
      adminFeatures.push(ACCESS_FEATURE_KEYS.EMPLOYEE_SYSTEM);
    }
  });
};
const applyLegacySalarySystemDefault = (policy) => {
  POLICY_ORG_TYPES.forEach((orgType) => {
    const features = policy?.[orgType]?.[ORG_ROLE_KEYS.ADMIN];
    if (Array.isArray(features) && !features.includes(ACCESS_FEATURE_KEYS.SALARY_SYSTEM)) features.push(ACCESS_FEATURE_KEYS.SALARY_SYSTEM);
  });
};

export const getDefaultRoleAccessPolicy = () => {
  const policy=cloneDeepJson(DEFAULT_ROLE_ACCESS_POLICY);
  for(const [type,roles] of Object.entries(policy))for(const features of Object.values(roles)){
    for(const [target,source] of Object.entries(MENU_SPLIT_SOURCES)){
      const original=target==='SHIPPING_REQUEST'?(type==='SERVICE'?'FREIGHT':type==='BRAND'?'ORDER':'CUSTOMER'):source;
      if(features.includes(original)&&!features.includes(target))features.push(target);
    }
  }
  return upgradeIndependentMenuPolicy(policy,20);
};

export const sanitizeRoleAccessPolicy = (candidate) => {
  const base = getDefaultRoleAccessPolicy();
  if (!candidate || typeof candidate !== 'object' || Array.isArray(candidate)) {
    return base;
  }

  POLICY_ORG_TYPES.forEach((orgType) => {
    const requestedRoles =
      candidate[orgType] &&
      typeof candidate[orgType] === 'object' &&
      !Array.isArray(candidate[orgType])
        ? candidate[orgType]
        : {};
    POLICY_ORG_ROLES.forEach((role) => {
      if (requestedRoles[role] === undefined) return;
      base[orgType][role] = sanitizeFeatureArray(requestedRoles[role]);
    });
  });

  const sourceSchemaVersion = getPolicySchemaVersion(candidate);
  if(sourceSchemaVersion<17)for(const type of ['MANUFACTURER','SERVICE'])for(const role of POLICY_ORG_ROLES)if(!base[type][role].includes('WORK_TIME'))base[type][role].push('WORK_TIME');
  if (sourceSchemaVersion < 11) {
    for (const role of ['ADMIN', 'ACCOUNTANT']) {
      const features = base.MANUFACTURER[role];
      if (!features.includes(ACCESS_FEATURE_KEYS.INVOICE)) features.push(ACCESS_FEATURE_KEYS.INVOICE);
    }
  }
  if (sourceSchemaVersion < 9) {
    applyLegacyDashboardDefault(base);
    applyLegacyOutsourcingRecordDefault(base);
    applyLegacyBusinessPartnerSplitDefault(base);
    applyLegacyRevenueAnalysisDefault(base);
    applyLegacyEmployeeAccessDefault(base);
    applyLegacyEmployeeSystemDefault(base);
    applyLegacySalarySystemDefault(base);
  }
  if (sourceSchemaVersion < 10) {
    applyLegacyRevenueForecastSplitDefault(base);
  }
  if (sourceSchemaVersion < 12) {
    for (const roles of Object.values(base)) for (const features of Object.values(roles)) {
      if ((features.includes('OUTSOURCING_PARTNER') || features.includes('MATERIAL_SUPPLIER')) && !features.includes('LOGISTICS_PARTNER')) features.push('LOGISTICS_PARTNER');
    }
  }

  if (sourceSchemaVersion < 13) for (const roles of Object.values(base)) for (const role of ['ADMIN','ACCOUNTANT']) {if (!roles[role].includes('BANK_LEDGER')) roles[role].push('BANK_LEDGER');}
  if(sourceSchemaVersion<14&&candidate.SERVICE&&['ADMIN','ACCOUNTANT','OPERATOR','WORKER'].every(role=>JSON.stringify(candidate.SERVICE[role])===JSON.stringify(['ADMIN','ACCOUNTANT'].includes(role)?['BANK_LEDGER']:[])))base.SERVICE=cloneDeepJson(DEFAULT_ROLE_ACCESS_POLICY.SERVICE);
  if (!candidate.SERVICE) base.SERVICE=cloneDeepJson(DEFAULT_ROLE_ACCESS_POLICY.SERVICE);
  for(const roles of Object.values(base)){
    if(sourceSchemaVersion<15&&!roles.ADMIN.includes('ACCOUNT_OVERVIEW'))roles.ADMIN.push('ACCOUNT_OVERVIEW');
    if(sourceSchemaVersion<16&&!roles.ADMIN.includes('FREIGHT'))roles.ADMIN.push('FREIGHT');
  }
  if(sourceSchemaVersion<18)for(const roles of Object.values(base))for(const features of Object.values(roles)){const index=features.indexOf('APPROVAL_SETTINGS');if(index>=0)features.splice(index,1);if(features.includes('OUTSOURCING_RECORD'))features.push('APPROVAL_SETTINGS');}
  if(sourceSchemaVersion<19)for(const [type,roles] of Object.entries(base))for(const features of Object.values(roles))for(const [target,source] of Object.entries(MENU_SPLIT_SOURCES)){const old=features.indexOf(target);const granted=features.includes(target==='SHIPPING_REQUEST'?(type==='SERVICE'?'FREIGHT':type==='BRAND'?'ORDER':'CUSTOMER'):source);if(old>=0)features.splice(old,1);if(granted)features.push(target);}
  if(sourceSchemaVersion<20)for(const features of Object.values(base.SERVICE)){const index=features.indexOf('PRODUCTION_STATUS');if(index>=0)features.splice(index,1);if(features.includes('FREIGHT'))features.push('PRODUCTION_STATUS');}
  // AuthContext and route checks both normalize the policy. Migrate only once.
  return {
    [ROLE_ACCESS_POLICY_SCHEMA_VERSION_KEY]: ROLE_ACCESS_POLICY_SCHEMA_VERSION,
    ...upgradeIndependentMenuPolicy(base,sourceSchemaVersion),
  };
};

export const serializeRoleAccessPolicy = (policy) => {
  const versionedPolicy = {
    [ROLE_ACCESS_POLICY_SCHEMA_VERSION_KEY]: ROLE_ACCESS_POLICY_SCHEMA_VERSION,
    ...(policy && typeof policy === 'object' && !Array.isArray(policy) ? policy : {}),
  };
  return {
    [ROLE_ACCESS_POLICY_SCHEMA_VERSION_KEY]: ROLE_ACCESS_POLICY_SCHEMA_VERSION,
    ...sanitizeRoleAccessPolicy(versionedPolicy),
  };
};

export const getAllowedFeaturesForRole = ({ orgType, orgRole, policy = null }) => {
  const resolvedPolicy = sanitizeRoleAccessPolicy(
    policy
      ? {
          [ROLE_ACCESS_POLICY_SCHEMA_VERSION_KEY]: ROLE_ACCESS_POLICY_SCHEMA_VERSION,
          ...policy,
        }
      : getDefaultRoleAccessPolicy()
  );
  const normalizedOrgType = normalizeOrgTypeKey(orgType);
  const normalizedOrgRole = normalizeRoleKey(orgRole);
  if (!normalizedOrgType || !normalizedOrgRole) return [];
  const features=sanitizeFeatureArray((normalizedOrgRole==='ADMIN'?POLICY_ORG_ROLES:[normalizedOrgRole]).flatMap(role=>resolvedPolicy?.[normalizedOrgType]?.[role]||[]));
  if(normalizedOrgType==='BRAND')return features.filter(key=>['STYLE','ORDER','PRODUCTION_STATUS','SHIPPING_REQUEST','PROFILE'].includes(key));
  return normalizedOrgType==='SERVICE'?features.filter(key=>SERVICE_FEATURES.includes(key)):features;
};

export const getPolicyOrgTypes = () => [...POLICY_ORG_TYPES];
export const getPolicyOrgRoles = () => [...POLICY_ORG_ROLES];
export const getPolicyFeatures = () => [...POLICY_FEATURES];
