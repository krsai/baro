import {canAccessFeature} from './accessControl';

const MENU_FEATURES = {
  EXPENSE: 'OUTSOURCING_RECORD',
  BANK_LEDGER: 'BANK_LEDGER',
  INVOICE: 'INVOICE',
  WORK_TIME: 'WORK_TIME',
  INVENTORY: 'INVENTORY_MOVEMENTS',
  MATERIAL: 'INVENTORY_MATERIALS',
  SHIPPING:'FREIGHT',
};

const MENU_PATHS={EXPENSE:'/outsourcing-record',BANK_LEDGER:'/bank-ledger',INVOICE:'/invoices',WORK_TIME:'/work-time',INVENTORY:'/inventory/movements',MATERIAL:'/inventory/materials',SHIPPING:'/shipping'};

export const approvalMenuOptions = (authState, systemDefaults = false, navigation = []) => {
  const allowed=Object.keys(MENU_FEATURES).filter(menu => systemDefaults || canAccessFeature(menu==='SHIPPING'&&(authState.accessProfile?.orgType||authState.activeOrgType)!=='SERVICE'?'SHIPPING_REQUEST':MENU_FEATURES[menu], authState));
  const ranks=new Map();
  const visit=nodes=>{for(const node of nodes){if(node.path&&!ranks.has(node.path))ranks.set(node.path,ranks.size);if(node.children)visit(node.children);}};
  visit(navigation);
  return allowed.sort((a,b)=>(ranks.get(MENU_PATHS[a])??Infinity)-(ranks.get(MENU_PATHS[b])??Infinity));
};
