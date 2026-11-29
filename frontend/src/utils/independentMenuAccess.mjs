export const INDEPENDENT_MENU_FEATURES=['PROFILE','EMPLOYEE_FEEDBACK','FEEDBACK_INBOX'];
// Upgrade only old policies. Once saved at v21, an unchecked box stays unchecked.
export function upgradeIndependentMenuPolicy(policy,version){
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
