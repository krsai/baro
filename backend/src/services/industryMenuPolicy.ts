import {SERVICE_FEATURES} from './serviceCompany';
import {createHttpError} from '../utils/http';

export const INDUSTRY_MENU_KEY='INDUSTRY_MENU_POLICY:1';
export const INDUSTRY_MENU_FEATURES=['LABOR_QUOTATION','FREIGHT_QUOTATION','PROFILE','EMPLOYEE_FEEDBACK','FEEDBACK_INBOX','INVENTORY_MATERIALS','INVENTORY_STOCK','INVENTORY_MOVEMENTS','INVENTORY_SETTINGS','PRODUCTION_STATUS','ORDER_SHIPMENTS','SHIPPING_REQUEST','APPROVAL_SETTINGS','WORK_TIME','FREIGHT','DASHBOARD','ORDER','INVOICE','BANK_LEDGER','ACCOUNT_OVERVIEW','STYLE','ST_REVIEW','SHIPMENT_REVIEW','ASSIGNMENT','PRODUCTION_PLAN','INVENTORY','ATTENDANCE','WORK_HISTORY','OUTSOURCING_RECORD','PAYROLL','REVENUE_FORECAST','REVENUE_ANALYSIS','BUSINESS','EMPLOYEE','EMPLOYEE_SYSTEM','SALARY_SYSTEM','CUSTOMER','OUTSOURCING_PARTNER','MATERIAL_SUPPLIER','LOGISTICS_PARTNER','PERMISSION','HOLIDAY'];
export const SUBSCRIBER_TYPES=['MANUFACTURER','SERVICE'];
export const INDUSTRY_SPECIFIC_FEATURES=['LABOR_QUOTATION','FREIGHT_QUOTATION','INVENTORY_MATERIALS','INVENTORY_STOCK','INVENTORY_MOVEMENTS','INVENTORY_SETTINGS','PRODUCTION_STATUS','ORDER_SHIPMENTS','SHIPPING_REQUEST','FREIGHT','ORDER','STYLE','ST_REVIEW','SHIPMENT_REVIEW','ASSIGNMENT','PRODUCTION_PLAN','INVENTORY','WORK_HISTORY','REVENUE_FORECAST','REVENUE_ANALYSIS'];
export const COMMON_MENU_FEATURES=INDUSTRY_MENU_FEATURES.filter(feature=>!INDUSTRY_SPECIFIC_FEATURES.includes(feature));
const MENU_SPLIT_SOURCES={INVENTORY_MATERIALS:'INVENTORY',INVENTORY_STOCK:'INVENTORY',INVENTORY_MOVEMENTS:'INVENTORY',INVENTORY_SETTINGS:'INVENTORY',PRODUCTION_STATUS:'ORDER',ORDER_SHIPMENTS:'ORDER',SHIPPING_REQUEST:'CUSTOMER',REVENUE_FORECAST:'REVENUE_ANALYSIS'};
const required=['DASHBOARD','BUSINESS'];
export async function readIndustryMenuPolicy(db:any){
 const row=await db.systemSetting.findUnique({where:{key:INDUSTRY_MENU_KEY}});
 const subscribers=row?.value?.subscribers?Object.fromEntries(Object.entries(row.value.subscribers).map(([type,features]:any)=>[type,[...new Set([...features,...(!row.value.approvalSettingsSplit&&features.includes('OUTSOURCING_RECORD')?['APPROVAL_SETTINGS']:[])])]])):undefined;
 if(subscribers&&!row?.value?.menuSplitVersion)for(const [type,features] of Object.entries(subscribers) as [string,string[]][])for(const [target,source] of Object.entries(MENU_SPLIT_SOURCES)){const original=target==='SHIPPING_REQUEST'?(type==='SERVICE'?'FREIGHT':type==='BRAND'?'ORDER':'CUSTOMER'):source;const allowed=features.includes(original)||!row.value.fullScopeTypes?.includes(type)&&COMMON_MENU_FEATURES.includes(original);const index=features.indexOf(target);if(index>=0)features.splice(index,1);if(allowed)features.push(target);}
 if(subscribers?.SERVICE&&!row?.value?.freightStatusSplit){const features=subscribers.SERVICE;if(features.includes('FREIGHT')&&!features.includes('PRODUCTION_STATUS'))features.push('PRODUCTION_STATUS');}
 return {...(row?.value?.freightStatusSplit?{freightStatusSplit:true}:{}),revision:row?.value?.revision??0,industries:row?.value?.industries??{},...(row?.value?.menuSplitVersion?{menuSplitVersion:row.value.menuSplitVersion}:{}),...(row?.value?.approvalSettingsSplit?{approvalSettingsSplit:true}:{}),...(row?.value?.fullScopeTypes?{fullScopeTypes:row.value.fullScopeTypes}:{}),...(row?.value?.subscribers?{subscribers}:{})};
}
// Availability is developed in code. Archived SYSTEM toggles never override it.
export async function companyIndustryMenuFeatures(_db:any,_orgId:number,orgType:string){
 if(orgType==='SERVICE')return [...new Set(SERVICE_FEATURES)];
 if(orgType==='MANUFACTURER')return INDUSTRY_MENU_FEATURES.filter(feature=>!['FREIGHT','FREIGHT_QUOTATION'].includes(feature));
 if(orgType==='BRAND')return ['STYLE','ORDER','PRODUCTION_STATUS','SHIPPING_REQUEST','PROFILE'];
 return [];
}
export function industryMenuMiddleware(db:any,requireOrgRole:any,canAccess?:any){
 return async(req:any,res:any,next:any)=>{
  const settingsRequest=(req.path.startsWith('/approval-action-settings')||req.path==='/expense-approval-settings')&&(req.method==='PUT'||req.query?.accessSettings==='1');
  const feature=settingsRequest?'APPROVAL_SETTINGS':industryMenuApiFeature(req.path);if(!feature)return next();
  const standaloneCosts=/^\/(?:partner-transaction-costs|outsourcing-requests|transaction-request-options)(?:\/|$)/i.test(req.path);
  try{
   const context=await requireOrgRole(req,res,{allowedRoles:['ADMIN','OPERATOR','ACCOUNTANT','WORKER'],allowSystemAdmin:false});if(!context)return;
   // Date-only reads also supply the assignment and attendance calendars.
   // Paid status and all changes belong to holiday management.
   const calendarDates=feature==='HOLIDAY'&&req.method==='GET'&&req.query?.details!=='1';
   const management=feature==='ATTENDANCE'||(feature==='HOLIDAY'&&!calendarDates);
   if(management&&(!canAccess||!['ADMIN','ACCOUNTANT','OPERATOR'].includes(context.employee?.orgRole)))return res.status(403).json({error:'FEATURE_ACCESS_DENIED'});
   if((management||settingsRequest||standaloneCosts||['ORDER','INVENTORY_MATERIALS','INVENTORY_STOCK','INVENTORY_MOVEMENTS','INVENTORY_SETTINGS','PRODUCTION_STATUS','ORDER_SHIPMENTS','SHIPPING_REQUEST','REVENUE_FORECAST'].includes(feature))&&canAccess&&!await canAccess({orgType:context.organization.type,orgRole:context.employee?.orgRole,feature}))return res.status(403).json({error:'FEATURE_ACCESS_DENIED'});
   const allowed=await companyIndustryMenuFeatures(db,context.organization.id,context.organization.type);
   if(!allowed.includes(feature))return res.status(403).json({error:'INDUSTRY_MENU_UNAVAILABLE'});
   return next();
  }catch(error){return next(error);}
 };
}
// Retain the old setting and export for compatibility; writes are retired.
export async function saveIndustryMenuPolicy(_db:any,_input:any,_email:string):Promise<never>{
 throw createHttpError(410,'INDUSTRY_MENU_POLICY_RETIRED');
}

// Only business endpoints are gated. Shared catalogues and company identity
// lookups keep their existing permissions so permitted forms can still resolve FKs.
export function industryMenuApiFeature(path:string){
 const rules:[RegExp,string][]=[
  [/^\/freight-quotations(?:\/|$)/,'FREIGHT_QUOTATION'],
  [/^\/logistics-status-reports(?:\/|$)/,'PRODUCTION_STATUS'],
  [/^\/customer-production-reports(?:\/|$)/,'PRODUCTION_STATUS'],
  [/^\/shipping-requests(?:\/|$)/,'SHIPPING_REQUEST'],
  [/^\/orders\/(?:shipments(?:\/|$)|\d+\/(?:shipments|shipping-policy)(?:\/|$))/,'ORDER'],
  [/^\/employees\/\d+\/tenure-recognition\/?$/,'EMPLOYEE'],
  [/^\/employees\/\d+\/annual-leave\/?$/,'EMPLOYEE'],
  [/^\/employees\/?$/,'EMPLOYEE'],[/^\/holidays(?:\/|$)/,'HOLIDAY'],
  [/^\/(?:work-time-requests|employee-leaves)(?:\/|$)/,'WORK_TIME'],
  [/^\/(?:employee-grades|employee-roles|employee-departments)(?:\/|$)/,'EMPLOYEE_SYSTEM'],
  [/^\/freight(?:\/|$)/,'FREIGHT'],[/^\/bank-ledger\/(?:overview|exchange-rates)(?:\/|$)/,'ACCOUNT_OVERVIEW'],
  [/^\/shipping-financial-documents\/invoices(?:\/|$)/,'INVOICE'],[/^\/shipping-financial-documents\/expenses(?:\/|$)/,'OUTSOURCING_RECORD'],
  [/^\/bank-ledger(?:\/|$)/,'BANK_LEDGER'],[/^\/invoices(?:\/|$)/,'INVOICE'],
  [/^\/(?:orders|order-items)(?:\/|$)/,'ORDER'],[/^\/(?:styles|style-processes|style-products)(?:\/|$)/,'STYLE'],
  [/^\/(?:assignment-board(?:-state|-view|-versions|-revision)?|assignment-plan-progress|assignment-plans|assignment-cards|factory-month-capacity)(?:\/|$)/,'ASSIGNMENT'],
  [/^\/inventory(?:\/|$)/,'INVENTORY'],[/^\/attendance-entries(?:\/|$)/,'ATTENDANCE'],
  [/^\/work-logs(?:\/|$)/,'WORK_HISTORY'],
  [/^\/(?:transaction-requests|expense-requests|outsourcing-records|expense-request-editor|partner-transaction-costs|outsourcing-requests|transaction-request-options|expense-approval-settings|expense-approval-preview)(?:\/|$)/,'OUTSOURCING_RECORD'],
  [/^\/payroll(?:\/|$)/,'PAYROLL'],[/^\/revenue-analysis(?:\/|$)/,'REVENUE_ANALYSIS'],
  [/^\/revenue-forecast(?:\/|$)/,'REVENUE_FORECAST'],
 ];
 return rules.find(([pattern])=>pattern.test(path.toLowerCase()))?.[1]??null;
}
export function registerIndustryMenuRoutes(app:any,db:any,gates:any){
 app.get('/system/industry-menu-policy',async(req:any,res:any)=>{
  if(!await gates.requireSystemAdmin(req,res))return;
  res.json({mode:'CODE_DEFINED',readOnly:true,features:INDUSTRY_MENU_FEATURES,subscriberTypes:SUBSCRIBER_TYPES,subscribers:Object.fromEntries(await Promise.all(SUBSCRIBER_TYPES.map(async type=>[type,await companyIndustryMenuFeatures(db,0,type)])))});
 });
 app.put('/system/industry-menu-policy',async(req:any,res:any)=>{
  const actor=await gates.requireSystemAdmin(req,res);if(!actor)return;
  res.json(await saveIndustryMenuPolicy(db,req.body,actor.requesterEmail));
 });
}
