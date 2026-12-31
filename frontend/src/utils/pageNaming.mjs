// One screen identity for menus, workspace tabs and page headings. Route modes
// describe the screen's purpose; dirty state and record IDs never rename it.
export const PAGE_ROUTES = [
  ['/my-feedback','myFeedback','page'],
  ['/employee-system/feedback','employeeFeedback','page'],
  ['/system-setting/industry-menus','accessPolicy','page'],
  ['/shipping','transportList','list'],
  ['/transport-exchange','transportList','list'],
  ['/freight','freight','list'],
  ['/account-overview','accountOverview','page'],
  ['/bank-ledger','bankLedger','list'],
  ['/dashboard','dashboard','page'], ['/business','business','page'],
  ['/employee','employee','list'], ['/employee-system','business','page'],
  ['/salary-system','business','page'], ['/permission','permission','page'],
  ['/system-setting/entities','systemEntities','page'],
  ['/system-setting/shipping-ports','shippingPorts','page'],
  ['/system-setting/text-acronyms','textAcronyms','page'],
  ['/system-setting/local-ai/queue','aiQueue','page'],
  ['/system-setting/local-ai','localAi','page'],
  ['/system-setting/shipping-airports','shippingPorts','page'],
  ['/system-setting','subscription','page'],
  ['/app-settings/transaction-codes','transactionCodes','page'],
  ['/app-settings','appSettings','page'],
  ['/review-inbox','reviewInbox','page'],
  ['/approval-inbox','approvalInbox','page'],
  ['/approval-settings','approvalSettings','page'],
  ['/system-setting/app-defaults','appDefaults','page'],
  ['/system-setting/approval-defaults','approvalDefaults','page'],
  ['/system-setting/expense-units','expenseUnits','page'],
  ['/system-setting/expense-types','transactionMasters','page'],
  ['/system-setting/partner-industries','partnerIndustries','page'],
  ['/system-setting/transaction-codes','transactionMasters','page'],
  ['/system-setting/static-options','staticOptions','page'],
  ['/system-setting/access-policy','accessPolicy','page'],
  ['/system-onboarding','onboardingApproval','list'],
  ['/business-partner','partners','list'], ['/customer','partners','list'],
  ['/outsourcing-partner','partners','list'], ['/material-supplier','partners','list'], ['/logistics-partner','partners','list'],
  ['/customer-pricing','laborQuotation','page'],
  ['/labor-quotation','laborQuotation','page'], ['/freight-quotations','freightQuotation','page'],
  ['/shipment-management','shipmentManagement','page'],
  ['/shipment-history','orderShipmentHistory','page'],
  ['/order/shipment-history','orderShipmentHistory','page'],
  ['/order','order','list','detail'], ['/style','style','list','detail'],
  ['/customer-production-report','customerProductionReport','page'],
  ['/st-review','standardReview','page'], ['/shipment-review','shipmentReview','page'],
  ['/assignment','assignment','page','detail'],
  ['/work-history','workHistory','list','detail'],
  ['/outsourcing-record','outsourcingRecord','list','detail'],
  ['/attendance','attendance','list','detail'],
  ['/work-time','workTime','page'], ['/leave-management','leaveManagement','page'],
  ['/inventory/stock','inventoryStock','page'],
  ['/inventory/movements','inventoryHistory','list'],
  ['/inventory/materials','materials','list'], ['/inventory/settings','materialSettings','page'],
  ['/payroll','payroll','list','detail'], ['/revenue-forecast','revenueForecast','page'],
  ['/invoices','invoice','list'], ['/revenue-analysis','revenueAnalysis','page'],
  ['/attribute/colors','attributeColors','page'],
  ['/attribute/categories','attributeCategories','page'],
  ['/attribute/processes/targets','processTargets','page'],
  ['/attribute/processes/actions','processActions','page'],
  ['/attribute/processes/specs','processSpecs','page'],
  ['/attribute/processes','attributeProcesses','page'], ['/attribute','attribute','page'],
  ['/holiday','holiday','page'], ['/profile','personalSettings','page'],
  ['/personal-settings','personalSettings','page'],
];
const ACTIONS = {
  ko: {list:'목록',create:'등록',edit:'수정',detail:'상세',revise:'개정'},
  en: {list:'List',create:'Create',edit:'Edit',detail:'Details',revise:'Revise'},
  vi: {list:'Danh sách',create:'Tạo',edit:'Sửa',detail:'Chi tiết',revise:'Điều chỉnh'},
};
export function formatPageTitle(name, mode, languageCode = 'ko') {
  // Editing is a capability of a detail screen, never a navigation level.
  if (mode === 'edit') mode = 'detail';
  const language = ACTIONS[languageCode] ? languageCode : 'en';
  const action = ACTIONS[language][mode];
  if (!action) return name;
  return language === 'ko' || language === 'en' && ['list','detail'].includes(mode)
    ? `${name} ${action}` : `${action} ${name}`;
}
export function resolvePageNaming(path, languageCode, translate) {
  const url = new URL(path || '/', 'https://baro.local');
  const pathname = url.pathname.replace(/\/$/,'') || '/';
  if(/^\/order\/[^/]+\/shipment-status$/.test(pathname)){const label=translate('menu.orderShipmentStatus');return {path:pathname,key:'orderShipmentStatus',mode:'page',menuLabel:label,title:label};}
  if(/^\/order\/[^/]+\/shipments$/.test(pathname)){const label=translate('menu.orderShipments');return {path:pathname,key:'orderShipments',mode:'page',menuLabel:label,title:label};}
  const row = PAGE_ROUTES.filter(([base]) => pathname === base || pathname.startsWith(`${base}/`))
    .sort((a,b) => b[0].length - a[0].length)[0];
  if (!row) return null;
  const [base,key,baseMode,childMode] = row;
  const rest = pathname.slice(base.length);
  let mode = rest ? childMode || 'detail' : baseMode;
  if (rest === '/new') mode = 'create';
  if (base === '/invoices' && rest.startsWith('/new/order/')) mode = 'create';
  if (['/shipping','/transport-exchange'].includes(base) && !rest && url.searchParams.has('id')) mode = 'detail';
  if (base === '/freight' && !rest && url.searchParams.has('id')) mode = 'detail';
  if(base==='/bank-ledger'&&rest.startsWith('/edit/'))mode='detail';
  if (base === '/customer' && rest) mode = rest === '/new' ? 'create' : 'detail';
  if (base === '/invoices' && rest === '/new' && url.searchParams.has('revision')) mode = 'revise';
  if(base==='/shipping'&&rest)mode='page';
  const nameKey = base==='/shipping'&&rest?'shippingOperations':base==='/shipping'&&url.searchParams.has('id')&&(!url.searchParams.get('stage')||url.searchParams.get('stage')==='basic')?'shippingRequest':base === '/customer' && rest ? 'customer'
    : base === '/inventory/movements' && rest === '/new' ? 'inventoryEntry' : key;
  const menuLabel = translate(`menu.${nameKey}`);
  const screenLabel=base==='/inventory/settings'?translate('menu.materials'):menuLabel;
  return {path:pathname, key:nameKey, mode, menuLabel, title:mode==='list'&&['materials','inventoryHistory'].includes(nameKey)?screenLabel:formatPageTitle(screenLabel,mode,languageCode)};
}

export function applyPageMenuNames(items, languageCode, translate) {
  return items.map(item => ({
    ...item,
    label: item.path ? resolvePageNaming(item.path,languageCode,translate)?.menuLabel || item.label : item.label,
    ...(item.children ? {children:applyPageMenuNames(item.children,languageCode,translate)} : {}),
  }));
}
