export const INDEPENDENT_MENU_FEATURES=['PROFILE','EMPLOYEE_FEEDBACK','FEEDBACK_INBOX'];
// Profile grants upgrade before v21; quotation grants upgrade before v22. Preserve later explicit denials.
export function upgradeIndependentMenuPolicy(policy,version){
 if(version<22)for(const [type,roles] of Object.entries(policy))for(const [role,features] of Object.entries(roles)){
  if(!Array.isArray(features)||role==='WORKER')continue;
  const feature=type==='MANUFACTURER'&&features.includes('CUSTOMER')?'LABOR_QUOTATION':type==='SERVICE'&&features.includes('FREIGHT')?'FREIGHT_QUOTATION':null;
  if(feature&&!features.includes(feature))features.push(feature);
 }
 if(version>=21)return policy;
 for(const [type,roles] of Object.entries(policy)){
  if(!['MANUFACTURER','SERVICE','BRAND'].includes(type))continue;
  for(const [role,features] of Object.entries(roles)){
   if(!Array.isArray(features))continue;
   const add=feature=>{if(!features.includes(feature))features.push(feature);};
   add('PROFILE');
   if(type==='BRAND')continue;
   if(features.includes('DASHBOARD'))add('FEEDBACK_INBOX');
   if(role==='ADMIN'&&features.includes('EMPLOYEE_SYSTEM'))add('EMPLOYEE_FEEDBACK');
  }
 }
 return policy;
}
