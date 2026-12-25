import {canAccessPath,approvalSections} from './accessControl.js';
export const dashboardRole=auth=>auth.activeOrgRole||auth.activeProfile?.orgRole||auth.accessProfile?.orgRole||auth.devProfile?.orgRole;
const financeMenu=auth=>['/outsourcing-record','/bank-ledger','/invoices'].some(path=>canAccessPath(path,auth));
export const canShowAccountingAlerts=auth=>dashboardRole(auth)==='ADMIN'&&financeMenu(auth);
export const canShowApprovals=auth=>Boolean(approvalSections(auth).finance);

export const canShowInventoryAlerts=auth=>auth.activeOrgId!=='SYSTEM'&&auth.activeProfile?.entryType!=='SYSTEM'&&['ADMIN','ACCOUNTANT','OPERATOR'].includes(dashboardRole(auth))&&canAccessPath('/dashboard',auth)&&canAccessPath('/inventory/stock',auth);
