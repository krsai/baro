import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {actualCompanyMenuBlueprint} from './helpers/company-menu-fixture.mjs';
import {companyMenuBlueprint,filterVisibleCompanyMenu} from '../frontend/src/utils/companyMenuContract.mjs';
import {canAccessPath} from '../frontend/src/utils/accessControl.js';
import {getDefaultRoleAccessPolicy} from '../frontend/src/utils/roleAccessPolicyCore.mjs';

// A review inventory, not a claim that every scenario in these pages passed.
// Failed suites and PostgreSQL environment requirements remain separate results.
const coverage={
 '/dashboard':['dashboard-document-load','dashboard-widgets'],
 '/business-partner':['business-partner'],
 '/labor-quotation':['labor-quotation-customers'],
 '/customer-production-report':['completion-filter','keyboard-actions'],
 '/style':['style-packaging','process-version-protection'],
 '/order':['order-read','order-shipments'],
 '/shipment-management':['shipment-management'],
 '/shipment-history':['order-shipment-history'],
 '/assignment':['assignment-page','keyboard-actions'],
 '/work-history':['work-entry-save','work-log-ct-loading'],
 '/inventory/movements':['inventory-movements','inventory-approval'],
 '/inventory/stock':['inventory-variant-management'],
 '/inventory/materials':['material-registration-settings','material-variants','code-item-attributes'],
 '/shipping':['shipping-requests'],
 '/invoices':['invoice-workflow','order-invoice-entry','general-invoice'],
 '/outsourcing-record':['expense-editor','expense-payment-schedule'],
 '/payroll':['payroll-management','payroll-payables'],
 '/bank-ledger':['ledger-registration','ledger-workspace','linked-ledger-evidence'],
 '/employee':['employee-validation'],
 '/attendance':['attendance-file-import'],
 '/work-time':['work-time-requests'],
 '/leave-management':['work-time-requests'],
 '/approval-inbox':['approval-inbox','main-layout-approval-badge'],
 '/review-inbox':['dashboard-alerts'],
 '/holiday':['holiday-leave'],
 '/account-overview':['account-overview-layout','cash-plan'],
 '/revenue-analysis':['revenue-analysis'],
 '/business':['factory-lifecycle','company-industries','employee-grade-deletion','salary-rate-matrix','version-lifecycle','business-employee-structure'],
 '/approval-settings':['approval-settings','menu-permission-parity'],
 '/app-settings':['setting-inheritance','reference-settings-refresh'],
};

test('every actual manufacturer company menu has an explicit review suite',()=>{
 const auth={isAuthenticated:true,accessProfile:{entryType:'ORG',orgType:'MANUFACTURER',orgRole:'ADMIN',accessPolicy:getDefaultRoleAccessPolicy()}};
 const visible=filterVisibleCompanyMenu(companyMenuBlueprint(actualCompanyMenuBlueprint(false),key=>key,'MANUFACTURER'),path=>canAccessPath(path,auth));
 const flatten=nodes=>nodes.flatMap(node=>node.children?.length?flatten(node.children):[node.path]);
 assert.deepEqual([...new Set(flatten(visible))].sort(),Object.keys(coverage).sort(),'Review added/removed company pages and update the verification inventory.');
 const planned=new Set(['--browser','--browser-extra'].flatMap(mode=>execFileSync(process.execPath,['scripts/run-sewing-flow-review.mjs',mode,'--list'],{encoding:'utf8',windowsHide:true}).split(/\s+/)));
 for(const [route,suites] of Object.entries(coverage))for(const suite of suites){const file=`scripts/${suite}-browser.test.mjs`;assert.ok(existsSync(file),route+': missing browser review '+suite);assert.ok(planned.has(file),route+': review is not registered in the full runner: '+suite);}
});

test('assignment and personal settings reviews render the actual pages',()=>{
 for(const [suite,page] of [['assignment-page','Assign'],['personal-settings','PersonalSettings']])assert.ok(readFileSync(`scripts/${suite}-browser.test.mjs`,'utf8').includes(`/src/pages/App/${page}`),suite+' must cover the page, not only a shared field');
});
