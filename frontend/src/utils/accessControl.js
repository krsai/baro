import {codeDefinedMenuFeatures} from './industryMenuFeatures.mjs';
import {
  getAllowedFeaturesForRole,
  sanitizeRoleAccessPolicy,
} from './roleAccessPolicyCore.mjs';

const ORG_TYPES = {
  MANUFACTURER: 'MANUFACTURER',
  BRAND: 'BRAND',
  SERVICE: 'SERVICE',
};

const ORG_ROLES = {
  ADMIN: 'ADMIN',
  OPERATOR: 'OPERATOR',
  ACCOUNTANT: 'ACCOUNTANT',
  WORKER: 'WORKER',
};

const FEATURE_KEYS = {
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
  SALARY_SYSTEM: 'SALARY_SYSTEM',
  APPROVAL_SETTINGS: 'APPROVAL_SETTINGS',
  CUSTOMER: 'CUSTOMER',
  OUTSOURCING_PARTNER: 'OUTSOURCING_PARTNER',
  MATERIAL_SUPPLIER: 'MATERIAL_SUPPLIER',
  LOGISTICS_PARTNER: 'LOGISTICS_PARTNER',
  ATTRIBUTE: 'ATTRIBUTE',
  PERMISSION: 'PERMISSION',
  HOLIDAY: 'HOLIDAY',
  SUBSCRIPTION: 'SUBSCRIPTION',
  SYSTEM_SETTING: 'SYSTEM_SETTING',
  SYSTEM_ONBOARDING: 'SYSTEM_ONBOARDING',
  PROFILE: 'PROFILE',
};

const normalizeUpper = (value) =>
  typeof value === 'string' ? value.trim().toUpperCase() : '';

const normalizePathname = (value) => {
  const raw = String(value || '').trim();
  if (!raw) return '/';
  const withoutHash = raw.split('#')[0];
  const pathname = withoutHash.split('?')[0];
  return pathname.toLowerCase().replace(/\/+$/, '') || '/';
};

const hasOrgRole = (context, ...roles) =>
  context.entryType === 'ORG' && (roles.includes(context.orgRole)||context.orgRole==='ADMIN'&&roles.length>0);

const hasOrgType = (context, ...orgTypes) =>
  context.entryType === 'ORG' && orgTypes.includes(context.orgType);

const resolveFeatureSetForContext = (context) => {
  if (!context || context.entryType !== 'ORG') return new Set();
  return new Set(
    getAllowedFeaturesForRole({
      orgType: context.orgType,
      orgRole: context.orgRole,
      policy: context.accessPolicy,
    })
  );
};

const buildAccessContext = ({
  isAuthenticated,
  devBypass,
  devProfile,
  accessProfile,
}) => {
  if (!isAuthenticated) return null;
  const baseProfile = devBypass ? (accessProfile || devProfile) : accessProfile;
  if (!baseProfile || typeof baseProfile !== 'object') return null;

  const entryType = normalizeUpper(baseProfile?.entryType || 'ORG');
  const systemRole = normalizeUpper(baseProfile?.systemRole || 'USER');
  const orgType = normalizeUpper(baseProfile?.orgType);
  const orgRole = normalizeUpper(baseProfile?.orgRole);

  if (entryType === 'ONBOARDING') {
    return null;
  }

  if (entryType === 'SYSTEM') {
    return {
      allowAll: false,
      entryType: 'SYSTEM',
      systemRole,
    };
  }

  return {
    allowAll: false,
    entryType: 'ORG',
    orgType,
    orgRole,
    accessPolicy: sanitizeRoleAccessPolicy(baseProfile?.accessPolicy),
    industryMenuFeatures: baseProfile?.industryMenuFeatures,
  };
};

const canAccessFeatureByContext = (featureKey, context) => {
  if (!featureKey) return true;
  if (!context) return false;
  if (context.allowAll) return true;

  if (context.entryType === 'SYSTEM') {
    return (
      context.systemRole === 'SYSTEM_ADMIN' &&
      (featureKey === FEATURE_KEYS.DASHBOARD ||
        featureKey === FEATURE_KEYS.ATTRIBUTE ||
        featureKey === FEATURE_KEYS.SUBSCRIPTION ||
        featureKey === FEATURE_KEYS.SYSTEM_SETTING ||
        featureKey === FEATURE_KEYS.SYSTEM_ONBOARDING ||
        featureKey === FEATURE_KEYS.EMPLOYEE ||
        featureKey === FEATURE_KEYS.EMPLOYEE_SYSTEM ||
        featureKey === FEATURE_KEYS.SALARY_SYSTEM)
    );
  }

  if(!codeDefinedMenuFeatures(context.orgType).includes(featureKey))return false;
  const isOrgMember = hasOrgType(context, ORG_TYPES.MANUFACTURER, ORG_TYPES.BRAND, ORG_TYPES.SERVICE);
  const featureSet = resolveFeatureSetForContext(context);

  switch (featureKey) {
    case FEATURE_KEYS.PRODUCTION_STATUS:
      return isOrgMember&&featureSet.has(featureKey)&&(context.orgType!=='SERVICE'||hasOrgRole(context,'ADMIN','ACCOUNTANT','OPERATOR'));
    case FEATURE_KEYS.LABOR_QUOTATION:
    case FEATURE_KEYS.FREIGHT_QUOTATION:
    case FEATURE_KEYS.FREIGHT:
      return isOrgMember&&hasOrgRole(context,'ADMIN','ACCOUNTANT','OPERATOR')&&featureSet.has(featureKey);
    case FEATURE_KEYS.ACCOUNT_OVERVIEW:
      return isOrgMember&&hasOrgRole(context,'ADMIN','ACCOUNTANT','OPERATOR','WORKER')&&featureSet.has(featureKey);
    case FEATURE_KEYS.BANK_LEDGER:
      return isOrgMember&&hasOrgRole(context,'ADMIN','ACCOUNTANT')&&featureSet.has(featureKey);
    // These pages load management-only APIs even when an old saved policy
    // contains a worker grant. Keep the menu and direct URL at that same limit.
    case FEATURE_KEYS.OUTSOURCING_RECORD:
    case FEATURE_KEYS.APPROVAL_SETTINGS:
    case FEATURE_KEYS.INVENTORY_STOCK:
    case FEATURE_KEYS.INVENTORY_MOVEMENTS:
    case FEATURE_KEYS.REVENUE_ANALYSIS:
    case FEATURE_KEYS.ATTENDANCE:
    case FEATURE_KEYS.EMPLOYEE:
    case FEATURE_KEYS.HOLIDAY:
      return isOrgMember&&hasOrgRole(context,'ADMIN','ACCOUNTANT','OPERATOR')&&featureSet.has(featureKey);
    case FEATURE_KEYS.INVOICE:
      return isOrgMember&&hasOrgRole(context,'ADMIN','ACCOUNTANT','OPERATOR')&&[ORG_TYPES.MANUFACTURER,'SERVICE'].includes(context.orgType)&&featureSet.has(featureKey);
    case FEATURE_KEYS.PROFILE:
      return isOrgMember;
    case FEATURE_KEYS.SUBSCRIPTION:
    case FEATURE_KEYS.SYSTEM_SETTING:
    case FEATURE_KEYS.SYSTEM_ONBOARDING:
    case FEATURE_KEYS.ATTRIBUTE:
      return false;
    default:
      return isOrgMember && featureSet.has(featureKey);
  }
};

export const resolveFeatureByPath = (pathname, orgType = 'SERVICE') => {
  const path = normalizePathname(pathname);
  if(path==='/shipment-management'||path==='/shipment-history'||path==='/order/shipment-history')return FEATURE_KEYS.ORDER;
  if(path==='/shipping'||path.startsWith('/shipping/'))return FEATURE_KEYS.SHIPPING_REQUEST;
  if (path.replace(/\/+$/,'') === '/business-partner') return null; // Composite of existing partner permissions.
  if (path.startsWith('/transport-exchange')) return FEATURE_KEYS.CUSTOMER;
  if (path.startsWith('/freight-quotations')) return FEATURE_KEYS.FREIGHT_QUOTATION;
  if (path.startsWith('/freight')) return FEATURE_KEYS.FREIGHT;
  if (path.startsWith('/account-overview')) return FEATURE_KEYS.ACCOUNT_OVERVIEW;
  if (path.startsWith('/bank-ledger')) return FEATURE_KEYS.BANK_LEDGER;
  if (path.startsWith('/approval-inbox')) return FEATURE_KEYS.DASHBOARD;
  if (path.startsWith('/approval-settings')) return FEATURE_KEYS.APPROVAL_SETTINGS;
  if (path === '/invoices' || path.startsWith('/invoices/')) return FEATURE_KEYS.INVOICE;
  if (path === '/') return null;
  if (path.startsWith('/review-inbox')) return FEATURE_KEYS.DASHBOARD;
  if (path.startsWith('/dashboard')) return FEATURE_KEYS.DASHBOARD;
  if (path.startsWith('/order')) return FEATURE_KEYS.ORDER;
  if (path.startsWith('/customer-production-report')) return FEATURE_KEYS.PRODUCTION_STATUS;
  if (path.startsWith('/outsourcing-partner')) return FEATURE_KEYS.OUTSOURCING_PARTNER;
  if (path.startsWith('/logistics-partner')) return FEATURE_KEYS.LOGISTICS_PARTNER;
  if (path.startsWith('/material-supplier')) return FEATURE_KEYS.MATERIAL_SUPPLIER;
  if (path.startsWith('/style')) return FEATURE_KEYS.STYLE;
  if (path.startsWith('/st-review')) return FEATURE_KEYS.ST_REVIEW;
  if (path.startsWith('/shipment-review')) return FEATURE_KEYS.SHIPMENT_REVIEW;
  if (path.startsWith('/assignment')) return FEATURE_KEYS.ASSIGNMENT;
  if (path.startsWith('/inventory/materials')) return FEATURE_KEYS.INVENTORY_MATERIALS;
  if (path.startsWith('/inventory/stock')) return FEATURE_KEYS.INVENTORY_STOCK;
  if (path.startsWith('/inventory/movements')) return FEATURE_KEYS.INVENTORY_MOVEMENTS;
  if (path.startsWith('/inventory/settings')) return FEATURE_KEYS.INVENTORY_SETTINGS;
  if (path.startsWith('/inventory')) return FEATURE_KEYS.INVENTORY_STOCK;
  if (path.startsWith('/leave-management')) return FEATURE_KEYS.WORK_TIME;
  if (path.startsWith('/work-time')) return FEATURE_KEYS.WORK_TIME;
  if (path.startsWith('/attendance')) return FEATURE_KEYS.ATTENDANCE;
  if (path.startsWith('/work-history')) return FEATURE_KEYS.WORK_HISTORY;
  if (path.startsWith('/outsourcing-record')) return FEATURE_KEYS.OUTSOURCING_RECORD;
  if (path.startsWith('/payroll')) return FEATURE_KEYS.PAYROLL;
  if (path.startsWith('/revenue-analysis')) return FEATURE_KEYS.REVENUE_ANALYSIS;
  if (path.startsWith('/revenue-forecast')) return FEATURE_KEYS.REVENUE_FORECAST;
  if (path.startsWith('/business')) return FEATURE_KEYS.BUSINESS;
  if (path.startsWith('/employee-system/feedback')) return FEATURE_KEYS.EMPLOYEE_FEEDBACK;
  if (path.startsWith('/employee-system')) return FEATURE_KEYS.EMPLOYEE_SYSTEM;
  if (path.startsWith('/my-feedback')) return FEATURE_KEYS.FEEDBACK_INBOX;
  if (path.startsWith('/salary-system')) return FEATURE_KEYS.SALARY_SYSTEM;
  if (path.startsWith('/employee')) return FEATURE_KEYS.EMPLOYEE;
  if (path.startsWith('/labor-quotation')||path.startsWith('/customer-pricing')) return FEATURE_KEYS.LABOR_QUOTATION;
  if (path.startsWith('/customer')) return FEATURE_KEYS.CUSTOMER;
  if (path.startsWith('/attribute')) return FEATURE_KEYS.ATTRIBUTE;
  if (path.startsWith('/app-settings')) return FEATURE_KEYS.PERMISSION;
  if (path.startsWith('/permission')) return FEATURE_KEYS.PERMISSION;
  if (path.startsWith('/holiday')) return FEATURE_KEYS.HOLIDAY;
  if (path === '/system-setting' || path === '/system-setting/') return FEATURE_KEYS.SUBSCRIPTION;
  if (path.startsWith('/system-setting')) return FEATURE_KEYS.SYSTEM_SETTING;
  if (path.startsWith('/system-onboarding')) return FEATURE_KEYS.SYSTEM_ONBOARDING;
  if (path.startsWith('/profile') || path.startsWith('/personal-settings')) return FEATURE_KEYS.PROFILE;
  return null;
};

// The inbox is a composite destination, never a grant to underlying documents.
export function approvalSections(authState) {
  const context = buildAccessContext(authState || {});
  if (context?.entryType !== 'ORG') return {};
  const allowed = path => canAccessPath(path, authState);
  const manager = hasOrgRole(context, 'ADMIN', 'ACCOUNTANT', 'OPERATOR');
  return {
    finance: manager && ['/outsourcing-record', '/invoices', '/bank-ledger', '/shipping'].some(allowed),
    leave: allowed('/work-time'),
    inventory: manager && allowed('/inventory/movements'),
    material: manager && allowed('/inventory/materials'),
  };
}

// Match the same manufacturer and management scope as shippingActor.
const isOrderShipmentPath = path =>
  path === '/shipment-management' || path === '/shipment-history' || path === '/order/shipment-history' ||
  /^\/order\/[^/]+\/(shipments|shipment-status)$/.test(path);

export const canAccessPath = (pathname, authState) => {
  const context = buildAccessContext(authState || {});
  const path = normalizePathname(pathname);
  if(isOrderShipmentPath(path))return context?.entryType==='ORG'&&context.orgType==='MANUFACTURER'&&['ADMIN','ACCOUNTANT','OPERATOR'].includes(context.orgRole)&&canAccessFeatureByContext(FEATURE_KEYS.ORDER,context);
  if(path.startsWith('/review-inbox'))return context?.entryType==='ORG'&&canAccessFeatureByContext(FEATURE_KEYS.DASHBOARD,context);
  if(path.startsWith('/approval-inbox'))return context?.entryType==='ORG'&&(canAccessFeatureByContext(FEATURE_KEYS.DASHBOARD,context)||Object.values(approvalSections(authState)).some(Boolean));
  if(path.startsWith('/leave-management'))return context?.entryType==='ORG'&&hasOrgRole(context,'ADMIN','ACCOUNTANT')&&canAccessFeatureByContext(FEATURE_KEYS.WORK_TIME,context);
  // Temporarily withdrawn menus: also reject restored tabs and direct URLs.
  if (['/my-feedback', '/employee-system/feedback'].some(base => path === base || path.startsWith(`${base}/`))) return false;
  if(path==='/shipping'||path.startsWith('/shipping/'))return context?.entryType==='ORG'&&['SERVICE','MANUFACTURER','BRAND'].includes(context.orgType)&&hasOrgRole(context,'ADMIN','OPERATOR','ACCOUNTANT')&&canAccessFeatureByContext(FEATURE_KEYS.SHIPPING_REQUEST,context);
  if(path.startsWith('/system-setting/local-ai'))return context?.entryType==='SYSTEM'&&context?.systemRole==='SYSTEM_ADMIN';
  if(path.startsWith('/system-setting/approval-defaults'))return context?.entryType==='SYSTEM'&&context?.systemRole==='SYSTEM_ADMIN';
  if(path.startsWith('/system-setting/entities'))return context?.entryType==='SYSTEM'&&context?.systemRole==='SYSTEM_ADMIN';
  if(path.startsWith('/system-setting/shipping-ports'))return context?.entryType==='SYSTEM'&&context?.systemRole==='SYSTEM_ADMIN';
  if(path.startsWith('/system-setting/text-acronyms'))return context?.entryType==='SYSTEM'&&context?.systemRole==='SYSTEM_ADMIN';
  // The root route is a redirect-only shell. Allow authenticated users to enter it.
  if (path === '/') return Boolean(context);
  if (path.replace(/\/+$/,'') === '/business-partner') return [FEATURE_KEYS.CUSTOMER,FEATURE_KEYS.OUTSOURCING_PARTNER,FEATURE_KEYS.MATERIAL_SUPPLIER,FEATURE_KEYS.LOGISTICS_PARTNER].some(feature=>canAccessFeatureByContext(feature,context));
  const featureKey = resolveFeatureByPath(path);
  if (!featureKey) return true;
  return canAccessFeatureByContext(featureKey, context);
};

export const canAccessFeature = (featureKey, authState) => {
  const context = buildAccessContext(authState || {});
  return canAccessFeatureByContext(featureKey, context);
};

const ACCESS_PATH_PRIORITY = [
  '/workspace',
  '/dashboard',
  '/bank-ledger',
  '/order',
  '/invoices',
  '/style',
  '/st-review',
  '/shipment-review',
  '/assignment',
  '/inventory',
  '/work-history',
  '/work-time',
  '/attendance',
  '/payroll',
  '/business',
  '/employee',
  '/business-partner',
  '/personal-settings',
  '/permission',
  '/holiday',
  '/system-onboarding',
  '/system-setting',
  '/attribute',
];

export const resolveFirstAccessiblePath = (authState, options = {}) => {
  const excludedPaths = new Set(
    (Array.isArray(options.excludePaths) ? options.excludePaths : [])
      .map((path) => normalizePathname(path))
      .filter((path) => path !== '/')
  );

  for (const path of ACCESS_PATH_PRIORITY) {
    if (excludedPaths.has(path)) continue;
    if (canAccessPath(path, authState)) return path;
  }
  if (excludedPaths.size > 0) {
    for (const path of ACCESS_PATH_PRIORITY) {
      if (canAccessPath(path, authState)) return path;
    }
  }
  return '/login';
};

export { FEATURE_KEYS, ORG_ROLES, ORG_TYPES };
