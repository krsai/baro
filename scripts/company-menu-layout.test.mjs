import {compactCompanyMenu,workspaceViews,sidebarPath} from '../frontend/src/utils/workspaceViews.mjs';
import {filterVisibleCompanyMenu} from '../frontend/src/utils/companyMenuContract.mjs';
import {personalWorkspaceText} from '../frontend/src/constants/personalWorkspace.js';
import {canAccessPath} from '../frontend/src/utils/accessControl.js';
import {ROLE_ACCESS_POLICY_SCHEMA_VERSION} from '../frontend/src/utils/roleAccessPolicyCore.mjs';
import {companyMenuBlueprint} from '../frontend/src/utils/companyMenuContract.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import vm from 'node:vm';
import {shippingNames} from '../frontend/src/constants/shippingNames.js';
import { organizeCompanyMenu,resolveMergedMenuAccess } from '../frontend/src/utils/companyMenuLayout.mjs';
import { applyPageMenuNames,resolvePageNaming } from '../frontend/src/utils/pageNaming.mjs';
import { organizeSystemMenu, findMenuGroupForPath } from '../frontend/src/utils/systemMenuLayout.mjs';

const require = createRequire(import.meta.url);
const ts = require('../backend/node_modules/typescript');
const layout = readFileSync('frontend/src/layouts/MainLayout.jsx', 'utf8');

test('personal work and profile remain personal while leave management requires an actual manager role',()=>{
 for(const role of ['ADMIN','ACCOUNTANT','OPERATOR','WORKER']){
  const accessPolicy={__schemaVersion:ROLE_ACCESS_POLICY_SCHEMA_VERSION,SERVICE:Object.fromEntries(['ADMIN','ACCOUNTANT','OPERATOR','WORKER'].map(value=>[value,['WORK_TIME','DASHBOARD']]))};
  const auth={isAuthenticated:true,accessProfile:{entryType:'ORG',orgType:'SERVICE',orgRole:role,accessPolicy}};
  assert.equal(canAccessPath('/work-time',auth),true);
  assert.equal(canAccessPath('/approval-inbox',auth),true);
  assert.equal(canAccessPath('/review-inbox',auth),canAccessPath('/dashboard',auth));
  assert.equal(canAccessPath('/personal-settings',auth),true);
  assert.equal(canAccessPath('/leave-management',auth),['ADMIN','ACCOUNTANT'].includes(role));
 }
 assert.equal(canAccessPath('/approval-inbox',{isAuthenticated:true,accessProfile:{entryType:'SYSTEM',systemRole:'SYSTEM_ADMIN'}}),false);
 const menu=organizeCompanyMenu(source(false),key=>key,'MANUFACTURER');
 assert.deepEqual(menu.find(node=>node.menuGroupKey==='MY_WORK').children.map(node=>node.path),['/review-inbox','/approval-inbox','/work-time']);
 assert.ok(menu.find(node=>node.menuGroupKey==='ADMIN').children.some(node=>node.path==='/leave-management'));
 assert.equal(flatten(menu).some(node=>node.path==='/personal-settings'),false);
});
const start = layout.indexOf('return applyPageMenuNames([');
const end = layout.indexOf('\n  }, [', start);
const body = layout.slice(start, end);
const code = ts.transpileModule(`function blueprint(){${body}}`, {
  compilerOptions: { jsx: ts.JsxEmit.React, target: ts.ScriptTarget.ES2022 },
}).outputText;
function source(system,profile={}) {
  const context = {
    React: { createElement: () => null }, languageCode: 'ko',
    isSystemAdminProfile: system, isSystemProfile: system,activeProfile:{entryType:system?'SYSTEM':'ORG',orgType:system?'SYSTEM':'MANUFACTURER',...profile},pendingApprovalCount:1,
    pendingEmployeeCount: 1, missingSalesPriceCustomerCount: 1, pendingOnboardingCount: 1,
    getUiMessage: key => key, applyPageMenuNames: items => items,
    MENU_GROUP_KEYS: new Proxy({}, { get: (_, key) => key }),
  };
  for (const name of body.matchAll(/<([A-Z]\w*)/g)) context[name[1]] = name[1];
  for (const name of body.matchAll(/isOpen:\s*(\w+)/g)) context[name[1]] = false;
  return vm.runInNewContext(`${code}; blueprint()`, context);
}
const flatten = items => items.flatMap(item => item.isParent ? flatten(item.children || []) : item.mergedEntry?flatten(item.accessChildren):[item]);

test('factory shipment history lives in logistics and preserves shipment company/role access',()=>{
 const menus=organizeCompanyMenu(source(false),key=>key,'MANUFACTURER');
 assert.equal(findMenuGroupForPath(menus,'/shipment-history'),'LOGISTICS');
 assert.equal(findMenuGroupForPath(menus,'/shipment-management'),'LOGISTICS');
 for(const type of ['MANUFACTURER','SERVICE','BRAND'])for(const role of ['ADMIN','ACCOUNTANT','OPERATOR','WORKER']){
  const accessPolicy={__schemaVersion:ROLE_ACCESS_POLICY_SCHEMA_VERSION,[type]:{[role]:['ORDER']}};
  assert.equal(canAccessPath('/shipment-history',{isAuthenticated:true,accessProfile:{entryType:'ORG',orgType:type,orgRole:role,accessPolicy}}),type==='MANUFACTURER'&&role!=='WORKER');
  assert.equal(canAccessPath('/shipment-management',{isAuthenticated:true,accessProfile:{entryType:'ORG',orgType:type,orgRole:role,accessPolicy}}),type==='MANUFACTURER'&&role!=='WORKER');
 }
 assert.equal(canAccessPath('/shipment-history',{isAuthenticated:false}),false);
 assert.equal(canAccessPath('/shipment-management',{isAuthenticated:false}),false);
});

test('business contains employee structure in one menu while retaining independent grants',()=>{
 const menus=organizeCompanyMenu(source(false),key=>key,'MANUFACTURER');
 const nodes=menus.flatMap(group=>group.children||[group]);
 assert.equal(nodes.filter(node=>node.path==='/employee-system').length,0);
 const business=nodes.find(node=>node.path==='/business');assert.ok(business.mergedEntry);
 assert.equal(nodes.filter(node=>node.path==='/salary-system').length,0);
 for(const allowed of ['/business','/employee-system','/salary-system']){
  const visible=resolveMergedMenuAccess(business,path=>path===allowed);assert.equal(visible.path,allowed);assert.equal(visible.accessChildren.length,1);
 }
 assert.equal(resolveMergedMenuAccess(business,()=>false),null);
 for(const language of ['ko','en','vi'])for(const path of ['/business','/business?tab=employees','/employee-system','/salary-system']){
  const naming=resolvePageNaming(path,language,()=> 'Business');assert.equal(naming.title,'Business');assert.equal(naming.menuLabel,'Business');assert.equal(naming.mode,'page');
 }
});

test('shared partner menu keeps the page identity across industries and languages',()=>{
 const messages=readFileSync('frontend/src/constants/uiMessages.js','utf8');
 const dictionary=vm.runInNewContext(messages.slice(messages.indexOf('export const UI_MESSAGES =')).replace('export const UI_MESSAGES =','const UI_MESSAGES =').split('\nexport ')[0]+'\nUI_MESSAGES.menu;', {rowActionsText:{},shippingNames,personalWorkspaceText});
 for(const language of ['ko','en','vi']){
  const translate=key=>dictionary[key.replace('menu.','')]?.[language]||key;
  const menus=['MANUFACTURER','SERVICE'].map(type=>organizeCompanyMenu(applyPageMenuNames(source(false),language,translate),translate,type));
  const partners=menus.map(menu=>menu.find(group=>group.menuGroupKey==='ORDER').children.find(row=>row.path==='/business-partner'));
  assert.equal(partners[0].label,dictionary.partners[language]);
  assert.equal(partners[1].label,partners[0].label);
  assert.equal(partners[1].label,resolvePageNaming('/business-partner',language,translate).menuLabel);
  assert.equal(partners[1].accessChildren.length,4);
 }
});

test('access policy preserves each industry menu name and merged navigation entry',()=>{
 const board=readFileSync('frontend/src/pages/App/system/AccessPolicyBoard.jsx','utf8');
 const treeCode=board.slice(board.indexOf('const buildMenuTree ='),board.indexOf('const flattenMenuTree ='));
 const mergeCode=board.slice(board.indexOf('const mergeMenus='),board.indexOf('function ReorderRow'));
 const context={NON_EDITABLE_FEATURE_KEYS:new Set(),resolveFeatureByPath:path=>path};
 const {build,merge}=vm.runInNewContext(`${treeCode}\n${mergeCode}\n({build:buildMenuTree,merge:mergeMenus})`,context);
 const trees=['MANUFACTURER','SERVICE'].map(type=>build(organizeCompanyMenu(source(false),key=>key,type),'root',type));
 const merged=merge(...trees);
 const industries=['MANUFACTURER','SERVICE'];
 const menus=industries.map(type=>build(companyMenuBlueprint(source(false),key=>key,type),'root',type));
 const combined=merge(...menus);
 for(const [index,type] of industries.entries()){
  const salesPaths=tree=>Array.from(tree.find(group=>group.menuGroupKey==='ORDER').children)
   .filter(child=>child.industryNodes[type]).map(child=>child.path);
  assert.deepEqual(salesPaths(combined),salesPaths(menus[index]));
 }
 const sales=merged.find(node=>node.menuGroupKey==='ORDER');
 assert.equal(sales.industryLabels.MANUFACTURER,'menu.salesWorkflow');
 assert.equal(sales.industryLabels.SERVICE,'menu.sales');
 const partner=sales.children.find(node=>node.path==='/business-partner');
 assert.equal(partner.industryLabels.SERVICE,partner.industryLabels.MANUFACTURER);
 assert.equal(partner.industryLabels.MANUFACTURER,trees[0].find(node=>node.menuGroupKey==='ORDER').children.find(node=>node.path==='/business-partner').label);
 const inventory=merged.find(node=>node.menuGroupKey==='INVENTORY');
 assert.equal(inventory.industryLabels.SERVICE,undefined);
 assert.equal(inventory.children.some(node=>node.path==='/inventory/settings'),false);
 assert.ok(inventory.children.find(node=>node.path==='/inventory/materials').featureKeys.includes('/inventory/settings'));
});

test('status board is declared once under sales for every company type and orders stay in production',()=>{
 for(const type of ['MANUFACTURER','SERVICE','BRAND']){
  const menu=organizeCompanyMenu(source(false),key=>key,type);
  assert.equal(flatten(menu).filter(row=>row.path==='/customer-production-report').length,1);
  assert.equal(findMenuGroupForPath(menu,'/customer-production-report'),'ORDER');
  assert.equal(findMenuGroupForPath(menu,'/order'),'RECORDS');
  assert.ok(!menu.find(row=>row.menuGroupKey==='LOGISTICS').children.some(row=>row.path==='/customer-production-report'));
 }
});
test('canonical company menus omit withdrawn feedback under every profile',()=>{
 const companyPaths=nodes=>Array.from(flatten(nodes),row=>row.path).filter(path=>!/^\/(system-setting|system-onboarding|attribute)(\/|$)/.test(path)).sort();
 const expected=companyPaths(source(false,{orgRole:'ADMIN'}));
 for(const [system,profile]of [[true,{}],[false,{orgRole:'ADMIN'}],[false,{orgRole:'WORKER'}]]){
  const original=source(system,profile);
  assert.deepEqual(companyPaths(original),expected,'new company menus must be declared before profile filtering');
  for(const type of ['MANUFACTURER','SERVICE']){
   const paths=flatten(organizeCompanyMenu(original,key=>key,type)).map(row=>row.path);
   for(const path of ['/my-feedback','/employee-system/feedback'])assert.equal(paths.filter(p=>p===path).length,0,`${type} ${JSON.stringify(profile)} ${path}`);
  }
 }
 const provider=layout.slice(layout.indexOf('const accessPolicyMenuBlueprint'),layout.indexOf('const menuItems ='));
 assert.ok(provider.includes('baseMenuBlueprint'));assert.equal(provider.includes('menuStructureBlueprint'),false,'permission catalog is derived before company regrouping and role filtering');
});
test('sewing brands expose their existing business menus and shipping without manufacturer or accounting entries',()=>{
 const menu=organizeCompanyMenu(source(false),key=>key,'BRAND');
 assert.deepEqual(flatten(menu).map(row=>row.path),['/review-inbox','/approval-inbox','/work-time','/style','/order','/customer-production-report','/shipping','/business','/employee-system','/salary-system','/approval-settings','/app-settings']);
 assert.equal(findMenuGroupForPath(menu,'/shipping'),'LOGISTICS');
 assert.equal(menu.find(row=>row.menuGroupKey==='LOGISTICS').label,'menu.logistics');
});
test('service transport has a separate logistics group without inventory while partners stay in sales',()=>{
 const menu=organizeCompanyMenu(source(false),key=>key,'SERVICE');
 const group=menu.find(item=>item.menuGroupKey==='ORDER');
 assert.equal(group.label,'menu.sales');
 assert.equal(group.children[0].path,'/business-partner');
 assert.equal(group.children[0].label,organizeCompanyMenu(source(false),key=>key,'MANUFACTURER').find(item=>item.menuGroupKey==='ORDER').children[0].label);
 assert.equal(menu.some(item=>item.menuGroupKey==='INVENTORY'),false);
 assert.equal(flatten(menu).some(row=>row.path.startsWith('/inventory')),false);
 assert.equal(menu.find(item=>item.menuGroupKey==='LOGISTICS').label,'menu.logistics');
 assert.equal(flatten(menu).filter(row=>row.path==='/shipping').length,1);
 assert.equal(findMenuGroupForPath(menu,'/shipping'),'LOGISTICS');
 assert.equal(group.children[0].accessChildren.length,4);
});
for (const system of [false, true]) {
  test(`actual canonical menus survive regrouping exactly once (SYSTEM=${system})`, () => {
    const original = source(system);
    const before = JSON.stringify(original);
    const menu = organizeCompanyMenu(original, key => key);
    const leaves = flatten(menu);
    assert.equal(leaves.length, flatten(original).length);
    assert.equal(new Set(leaves.map(node => node.path)).size, leaves.length);
    for (const node of flatten(original)) assert.equal(leaves.find(item => item.path === node.path), node);
    assert.equal(JSON.stringify(original), before);
    if (system) {
      const systemLeaves = flatten(organizeSystemMenu(menu));
      for (const leaf of leaves) assert.equal(systemLeaves.find(item => item.path === leaf.path), leaf);
    }
  });
}
test('company groups, direct entry, partner scopes and notifications follow the new workflow', () => {
  const menu = organizeCompanyMenu(source(false), key => key);
  assert.deepEqual(menu.filter(item => item.isParent).map(item => item.menuGroupKey),
    ['MY_WORK','ORDER', 'RECORDS', 'INVENTORY', 'LOGISTICS', 'ACCOUNTING', 'ADMIN', 'OPERATIONS', 'SETTINGS', 'SYSTEM']);
  for (const [path, group] of [
    ['/account-overview', 'ACCOUNTING'], ['/bank-ledger/new', 'ACCOUNTING'], ['/approval-settings', 'SETTINGS'],
    ['/attendance', 'ADMIN'], ['/payroll', 'ACCOUNTING'], ['/payroll/2026-11', 'ACCOUNTING'], ['/employee-system', 'SETTINGS'],
    ['/salary-system', 'SETTINGS'],
    ['/business', 'SETTINGS'], ['/inventory/stock', 'INVENTORY'],
    ['/shipping', 'LOGISTICS'], ['/order/12/shipments', 'LOGISTICS'], ['/inventory/settings','INVENTORY'],
    ['/style', 'RECORDS'], ['/style/4', 'RECORDS'], ['/order', 'RECORDS'], ['/order/4', 'RECORDS'],
    ['/business-partner', 'ORDER'], ['/customer/4', 'ORDER'],
    ['/outsourcing-partner/4', 'ORDER'], ['/system-setting/access-policy', 'SETTINGS'],
  ]) assert.equal(findMenuGroupForPath(menu, path), group);
  assert.deepEqual(menu.find(item => item.menuGroupKey === 'ACCOUNTING').children.map(item => item.path), ['/invoices', '/outsourcing-record', '/payroll', '/bank-ledger', '/account-overview']);
  assert.deepEqual(menu.find(item=>item.menuGroupKey==='INVENTORY').children.map(item=>item.path),['/inventory/movements','/inventory/stock','/inventory/materials']);
  assert.deepEqual(menu.find(item=>item.menuGroupKey==='LOGISTICS').children.map(item=>item.path),['/shipment-management','/shipment-history','/shipping']);
  assert.ok(menu.find(item=>item.menuGroupKey==='LOGISTICS').children.some(item=>item.path==='/shipment-history'));
  assert.equal(findMenuGroupForPath(menu,'/shipment-history'),'LOGISTICS');
  assert.equal(findMenuGroupForPath(menu,'/shipment-management'),'LOGISTICS');
  assert.equal(menu.find(item=>item.menuGroupKey==='INVENTORY').label,'menu.inventoryMaterials');
  assert.deepEqual(menu.find(item=>item.menuGroupKey==='RECORDS').children.map(item=>item.path), ['/style','/order','/assignment','/work-history']);
  const partner = menu.find(item => item.menuGroupKey === 'ORDER').children[0];
  assert.equal(partner.path, '/business-partner');
  assert.equal(partner.notificationActive, undefined);
  assert.equal(menu.find(item => item.menuGroupKey === 'ORDER').children.find(item=>item.path==='/labor-quotation').notificationActive,true);
  assert.equal(partner.accessChildren.length, 4);
  assert.doesNotMatch(layout, /setExpandedMenuGroup\(currentMenuGroup\)/);
});

test('merged material navigation preserves independent list/reference grants',()=>{
 const node=organizeCompanyMenu(source(false),key=>key).find(group=>group.menuGroupKey==='INVENTORY').children[2];
 for(const grants of [[],['/inventory/materials'],['/inventory/settings'],['/inventory/materials','/inventory/settings']]){
  const visible=resolveMergedMenuAccess(node,path=>grants.includes(path));
  assert.equal(visible?.path||null,grants[0]||null);
  if(visible)assert.deepEqual(visible.accessChildren.map(child=>child.path),grants);
 }
});

test('only visible sibling pages collapse, with one reachable link for every granted path',()=>{
 const original=companyMenuBlueprint(source(false),key=>key,'MANUFACTURER');
 const pairs=[['/shipment-management','/shipment-history'],['/inventory/stock','/inventory/movements'],['/bank-ledger','/account-overview'],['/dashboard','/revenue-analysis'],['/attendance','/holiday']];
 for(const [a,b] of pairs){
  for(const allowed of [[],[a],[b],[a,b]]){
   const visible=filterVisibleCompanyMenu(original,path=>allowed.includes(path));
   const sidebar=compactCompanyMenu(visible,key=>key);
   const leaves=sidebar.flatMap(item=>item.children||[item]);
   assert.deepEqual(leaves.map(item=>item.path),allowed.slice(0,1));
   assert.deepEqual(leaves.flatMap(item=>item.viewPaths||[item.path]),allowed);
   for(const path of allowed)assert.deepEqual(workspaceViews(visible,path).map(item=>item.path),allowed);
   assert.ok(!sidebar.some(item=>item.isParent&&!item.children.length));
  }
 }
 const full=compactCompanyMenu(original,key=>key);
 assert.equal(full.some(item=>item.menuGroupKey==='OPERATIONS'),false);
 assert.deepEqual(full.find(item=>item.menuGroupKey==='LOGISTICS').children.map(item=>item.path),['/shipment-management','/shipping']);
 assert.equal(sidebarPath('/order/53/shipment-status'),'/shipment-management');
 assert.equal(sidebarPath('/order/53/shipments'),'/shipment-management');
 assert.equal(sidebarPath('/order/53'),'/order/53');
 assert.equal(workspaceViews(original,'/inventory/movements/new').length,0);
 const orders=readFileSync('frontend/src/pages/App/order/OrderList.jsx','utf8');
 assert.doesNotMatch(orders,/\/shipment-management|\/shipment-status|\/shipments\b/);
});

test('combined pages respect role, industry and independent grants on direct entry and in both navigation layers',()=>{
 const roles=['ADMIN','OPERATOR','ACCOUNTANT','WORKER'];
 const managers=roles.slice(0,3),finance=['ADMIN','ACCOUNTANT'];
 const pairs=[
  [['/shipment-management','ORDER',managers,true],['/shipment-history','ORDER',managers,true]],
  [['/inventory/stock','INVENTORY_STOCK',managers,true],['/inventory/movements','INVENTORY_MOVEMENTS',managers,true]],
  [['/bank-ledger','BANK_LEDGER',finance],['/account-overview','ACCOUNT_OVERVIEW',roles]],
  [['/dashboard','DASHBOARD',roles],['/revenue-analysis','REVENUE_ANALYSIS',managers,true]],
  [['/attendance','ATTENDANCE',managers],['/holiday','HOLIDAY',managers]]
 ];
 for(const orgType of ['MANUFACTURER','SERVICE','BRAND']){
  const blueprint=companyMenuBlueprint(source(false,{orgType}),key=>key,orgType);
  for(const orgRole of roles)for(const pair of pairs)for(const mask of [0,1,2,3]){
   const features=pair.filter((_,i)=>mask&(1<<i)).map(item=>item[1]);
   const accessPolicy={__schemaVersion:ROLE_ACCESS_POLICY_SCHEMA_VERSION,[orgType]:Object.fromEntries(roles.map(role=>[role,role===orgRole?features:[]]))};
   const auth={isAuthenticated:true,accessProfile:{entryType:'ORG',orgType,orgRole,accessPolicy}};
   const allowed=path=>canAccessPath(path,auth);
   const visible=filterVisibleCompanyMenu(blueprint,allowed);
   const sidebar=compactCompanyMenu(visible,key=>key).flatMap(node=>node.children||[node]);
   const expected=pair.filter(([,feature,eligible,factory])=>features.includes(feature)&&eligible.includes(orgRole)&&orgType!=='BRAND'&&(!factory||orgType==='MANUFACTURER')).map(item=>item[0]);
   const message=[orgType,orgRole,pair[0][0],mask].join(' ');
   for(const [path] of pair){
    assert.equal(allowed(path+'/?source=test'),expected.includes(path),message+' '+path);
    if(expected.includes(path))assert.deepEqual(workspaceViews(visible,path).map(item=>item.path),expected,message);
   }
   assert.deepEqual(sidebar.filter(node=>pair.some(([path])=>node.path===path)).map(node=>node.path),expected.slice(0,1),message);
  }
 }
});
