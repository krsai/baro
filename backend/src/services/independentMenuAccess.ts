import {createHttpError} from '../utils/http';
export const INDEPENDENT_MENU_FEATURES=['PROFILE','EMPLOYEE_FEEDBACK','FEEDBACK_INBOX'];
export function upgradeIndependentMenuPolicy(policy:any,version:number){
 if(version<22)for(const [type,roles] of Object.entries(policy) as [string,any][])for(const [role,features] of Object.entries(roles) as [string,any][]){
  if(!Array.isArray(features)||role==='WORKER')continue;
  const feature=type==='MANUFACTURER'&&features.includes('CUSTOMER')?'LABOR_QUOTATION':type==='SERVICE'&&features.includes('FREIGHT')?'FREIGHT_QUOTATION':null;
  if(feature&&!features.includes(feature))features.push(feature);
 }
 if(version>=21)return policy;
 for(const [type,roles] of Object.entries(policy) as [string,any][]){
  if(!['MANUFACTURER','SERVICE','BRAND'].includes(type))continue;
  for(const [role,features] of Object.entries(roles) as [string,any][]){
   if(!Array.isArray(features))continue;
   const add=(feature:string)=>{if(!features.includes(feature))features.push(feature);};
   add('PROFILE');
   if(type==='BRAND')continue;
   if(features.includes('DASHBOARD'))add('FEEDBACK_INBOX');
   if(role==='ADMIN'&&features.includes('EMPLOYEE_SYSTEM'))add('EMPLOYEE_FEEDBACK');
  }
 }
 return policy;
}
export async function independentMenuActor(db:any,orgId:number,actorId:number,feature:string){
 const row=await db.employee.findFirst({where:{id:actorId,orgId,status:'ACTIVE',organization:{isActive:true,ownerOrgId:null}},select:{id:true,orgId:true,orgRole:true,status:true,organization:{select:{type:true}}}});
 if(!row)throw createHttpError(403,'MENU_ACCESS_DENIED');
 const type=row.organization.type,role=row.orgRole;
 if(!['MANUFACTURER','SERVICE','BRAND'].includes(type)||type==='BRAND'&&feature!=='PROFILE')throw createHttpError(403,'MENU_ACCESS_DENIED');
 if(!['ADMIN','ACCOUNTANT','OPERATOR','WORKER'].includes(role))throw createHttpError(403,'MENU_ACCESS_DENIED');
 // Personal settings are fixed for active members. The caller resolves only the authenticated employee.
 if(feature==='PROFILE')return row;
 const setting=await db.systemSetting.findUnique({where:{key:'ROLE_ACCESS_POLICY'},select:{value:true}});
 const raw=setting?.value;
 const features=Array.isArray(raw?.[type]?.[role])?raw[type][role].filter((key:any)=>typeof key==='string').map((key:string)=>key.trim().toUpperCase()):['PROFILE',...(type==='BRAND'?[]:['FEEDBACK_INBOX',...(role==='ADMIN'?['EMPLOYEE_FEEDBACK']:[])])];
 const effective=upgradeIndependentMenuPolicy({[type]:{[role]:features}},Number(raw?.__schemaVersion??raw?.schemaVersion??0));
 if(!effective[type][role].includes(feature))throw createHttpError(403,'MENU_ACCESS_DENIED');
 return row;
}
