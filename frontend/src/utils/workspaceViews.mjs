// Only combine routes after company, role and industry filtering. The original
// nodes remain independent for access settings, approvals and direct links.
const sections=[
 {paths:['/shipment-management','/shipment-history']},
 {paths:['/inventory/stock','/inventory/movements'],label:'stockManagement'},
 {paths:['/bank-ledger','/account-overview']},
 {paths:['/dashboard','/revenue-analysis']},
 {paths:['/attendance','/holiday']},
];

export function workspaceViews(nodes,path){
 const section=sections.find(item=>item.paths.includes(path));
 if(!section)return [];
 const available=new Map(nodes.flatMap(node=>node.isParent?node.children:[node]).map(item=>[item.path,item]));
 return section.paths.map(key=>available.get(key)).filter(Boolean);
}

export function compactCompanyMenu(nodes,translate){
 const replacements=new Map();
 for(const section of sections){
  const views=workspaceViews(nodes,section.paths[0]);
  if(views.length<2)continue;
  const [primary,...others]=views;
  replacements.set(primary.path,{...primary,label:section.label?translate('menu.'+section.label):primary.label,
   viewPaths:views.map(item=>item.path),notificationActive:views.some(item=>item.notificationActive)});
  for(const item of others)replacements.set(item.path,null);
 }
 function render(items){
  return items.flatMap(node=>{
   if(node.isParent){
    const children=render(node.children);
    return children.length?[{...node,children}]:[];
   }
   return replacements.has(node.path)?replacements.get(node.path)||[]:[node];
  });
 }
 return render(nodes);
}

export function sidebarPath(path){
 if(/^\/order\/[^/]+\/(shipments|shipment-status)$/.test(path)||path==='/order/shipment-history')return '/shipment-management';
 return path;
}
