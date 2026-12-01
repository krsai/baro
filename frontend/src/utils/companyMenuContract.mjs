import {organizeCompanyMenu,resolveMergedMenuAccess} from './companyMenuLayout.mjs';
import {subscriberMenuBlueprint} from './subscriberMenus.mjs';
import {canAccessPath} from './accessControl.js';
import {ROLE_ACCESS_POLICY_SCHEMA_VERSION} from './roleAccessPolicyCore.mjs';

// Regroup canonical nodes before filtering capabilities. Filtering first can
// remove a source group that receives a supported menu from another group.
export const companyMenuBlueprint=(nodes,translate,type)=>
 subscriberMenuBlueprint(organizeCompanyMenu(nodes,translate,type),type);

export function filterVisibleCompanyMenu(nodes,hasAccess){
 return nodes.flatMap(node=>{
  if(Array.isArray(node.children)&&node.children.length){const children=filterVisibleCompanyMenu(node.children,hasAccess);return children.length?[{...node,children}]:[];}
  const visible=resolveMergedMenuAccess(node,hasAccess);return visible?[visible]:[];
 });
}

const roles=['ADMIN','OPERATOR','ACCOUNTANT','WORKER'];
export function companyMenuRoleState(node,type,role,policy){
 if(!node)return {supported:false,allowed:false,eligible:false,inherited:false,partial:false};
 const paths=node.permissionOptions?.length?node.permissionOptions.map(option=>option.path):[node.path];
 const permitted=input=>paths.map(path=>!node.disabled&&canAccessPath(path,{isAuthenticated:true,accessProfile:{entryType:'ORG',orgType:type,orgRole:role,accessPolicy:input}}));
 const actual=policy?permitted(policy):paths.map(()=>false),allowed=actual.some(Boolean);
 const capabilityPolicy={__schemaVersion:ROLE_ACCESS_POLICY_SCHEMA_VERSION,[type]:Object.fromEntries(roles.map(key=>[key,key===role?node.featureKeys:[]]))};
 const inherited=!!policy&&role==='ADMIN'&&permitted({...policy,[type]:{...policy?.[type],ADMIN:[]}}).some(Boolean);
 return {supported:true,allowed,eligible:permitted(capabilityPolicy).some(Boolean),inherited,partial:allowed&&!actual.every(Boolean)};
}
